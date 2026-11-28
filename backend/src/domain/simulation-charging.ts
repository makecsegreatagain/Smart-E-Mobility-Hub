import { allocationEnergyKWh, buildChargingPlan, intersectInterval, type ChargingDemand, type PowerAllocation } from "./charging-planner.js";
import { honorsExistingCommitment } from "./hub-service-availability.js";
import {
  SimulationInfeasibleError,
  type ChargingChange, type ChargingResult, type SimulationCharger, type SimulationHub,
  type SimulationPeriod, type SimulationReservation, type SimulationScenario, type SimulationSnapshot,
} from "./simulation-types.js";

function watts(value: number | undefined, fallback: number) {
  if (value === undefined) return fallback;
  const converted = Math.round(value * 1000);
  if (!Number.isSafeInteger(converted) || value < 0 || Math.abs(converted / 1000 - value) > Number.EPSILON * Math.max(1, value)) {
    throw new SimulationInfeasibleError("Công suất phải không âm và dùng tối đa ba chữ số thập phân ở đơn vị kW.");
  }
  return converted;
}

function isLiveCharging(reservation: SimulationReservation, now: number) {
  return reservation.kind === "CHARGING"
    && ((reservation.status === "CONFIRMED" && reservation.endsAt > now)
      || (reservation.session !== null && reservation.session.releasedAt === null));
}

function facilityBlocks(reservation: SimulationReservation, period: SimulationPeriod, now: number) {
  if (reservation.status === "CHECKED_IN"
    || (reservation.kind === "CHARGING" && reservation.session && reservation.session.releasedAt === null)) return true;
  if (reservation.status !== "CONFIRMED" || !intersectInterval(reservation, period)) return false;
  return reservation.kind === "PARKING" ? (reservation.arrivalExpiresAt ?? 0) > now : reservation.endsAt > now;
}

function chargingLimits(snapshot: SimulationSnapshot, hub: SimulationHub, period: SimulationPeriod, change?: ChargingChange) {
  const chargers = snapshot.chargers.filter((charger) => charger.hubId === hub.id)
    .sort((first, second) => first.id.localeCompare(second.id));
  const protectedChargers = new Set(snapshot.reservations
    .filter((reservation) => reservation.hubId === hub.id && isLiveCharging(reservation, snapshot.capturedAt))
    .map(({ chargerId }) => chargerId));
  const candidates = chargers.filter((charger) => charger.status === "AVAILABLE" && !protectedChargers.has(charger.id));
  const disabledCount = change?.disabledChargers ?? 0;
  if (!Number.isSafeInteger(disabledCount) || disabledCount < 0 || disabledCount > candidates.length) {
    throw new SimulationInfeasibleError(
      `Hub ${hub.name} chỉ có ${candidates.length} bộ sạc khả dụng chưa có cam kết để mô phỏng ngừng hoạt động.`,
    );
  }
  const disabled = new Set(candidates.slice(0, disabledCount).map(({ id }) => id));
  const byId = new Map(chargers.map((charger) => [charger.id, charger]));
  const hubMaxWatts = watts(change?.hubPowerKw, hub.chargingMaxWatts);
  const maximums = new Map(chargers.map((charger) => [charger.id, watts(change?.chargerPowerKw, charger.maxPowerWatts)]));
  const immutable: PowerAllocation[] = [];
  for (const reservation of snapshot.reservations) {
    if (reservation.hubId !== hub.id || reservation.kind !== "CHARGING" || reservation.session?.status !== "CHARGING"
      || reservation.chargerId === null) continue;
    const { chargerId, parkingBayId, id: reservationId } = reservation;
    for (const allocation of reservation.allocations) {
      const committed = intersectInterval(allocation, {
        startsAt: Math.max(reservation.startsAt, reservation.session.startedAt, period.startsAt),
        endsAt: Math.min(reservation.endsAt, period.endsAt),
      });
      if (!committed) continue;
      if (byId.get(chargerId)?.status === "UNAVAILABLE" || allocation.powerWatts > (maximums.get(chargerId) ?? 0)) {
        throw new SimulationInfeasibleError(`Giới hạn bộ sạc tại Hub ${hub.name} thấp hơn công suất đã phân bổ cho phiên đang sạc.`);
      }
      immutable.push({ ...committed, reservationId, chargerId, parkingBayId, powerWatts: allocation.powerWatts });
    }
  }
  return { byId, disabled, maximums, hubMaxWatts, immutable };
}

function blockingReason(
  snapshot: SimulationSnapshot, hub: SimulationHub, reservation: SimulationReservation,
  charger: SimulationCharger | undefined, disabled: Set<string>, window: SimulationPeriod,
) {
  if (!honorsExistingCommitment(hub.chargingStatus) || !honorsExistingCommitment(hub.parkingStatus)) {
    return "Dịch vụ sạc hoặc đỗ tại Hub đang tạm ngưng.";
  }
  if (!charger || disabled.has(charger.id) || charger.status !== "AVAILABLE"
    || charger.parkingBayId !== reservation.parkingBayId || charger.vehicleType !== reservation.vehicleType) {
    return "Bộ sạc chưa khả dụng hoặc không tương thích.";
  }
  const bayId = reservation.parkingBayId;
  const bay = snapshot.bays.find(({ id }) => id === bayId);
  const blockedBay = !bay || bay.hubId !== hub.id || bay.status !== "AVAILABLE"
    || snapshot.vehicles.some(({ parkingBayId }) => parkingBayId === bayId)
    || snapshot.transfers.some(({ destinationBayId }) => destinationBayId === bayId)
    || snapshot.bookings.some((booking) => booking.returnBayId === bayId
      && (booking.status === "ACTIVE" || booking.pickupExpiresAt > snapshot.capturedAt))
    || snapshot.chargers.some((asset) => asset.parkingBayId === bayId && asset.status === "IN_USE")
    || snapshot.reservations.some((commitment) => commitment.id !== reservation.id
      && (commitment.parkingBayId === bayId || commitment.chargerId === charger.id)
      && facilityBlocks(commitment, window, snapshot.capturedAt));
  return blockedBay ? "Chỗ đỗ hoặc bộ sạc liên kết đang bị chiếm dụng hoặc có cam kết khác." : undefined;
}

function demandsForHub(
  snapshot: SimulationSnapshot, hub: SimulationHub, period: SimulationPeriod,
  limits: ReturnType<typeof chargingLimits>,
) {
  return snapshot.reservations.flatMap((reservation) => {
    const window = intersectInterval(reservation, period);
    if (!window || reservation.hubId !== hub.id || reservation.kind !== "CHARGING" || reservation.status !== "CONFIRMED"
      || (reservation.session && reservation.session.status !== "CHARGING") || reservation.chargerId === null) return [];
    const { chargerId, id: reservationId, parkingBayId } = reservation;
    const charger = limits.byId.get(chargerId);
    const locked = reservation.session?.status === "CHARGING";
    const demand: ChargingDemand = {
      ...window, reservationId, chargerId, parkingBayId, priority: 0, locked, maxPowerWatts: limits.maximums.get(chargerId) ?? 0,
      blockedReason: locked ? undefined : blockingReason(snapshot, hub, reservation, charger, limits.disabled, window),
    };
    return [demand];
  }).sort((first, second) => first.reservationId.localeCompare(second.reservationId));
}

function notFeasible(hub: SimulationHub): never {
  throw new SimulationInfeasibleError(
    `Công suất hoặc tài nguyên tại Hub ${hub.name} không đủ để giữ phân bổ của các phiên đang sạc.`,
  );
}

function changesByHub(snapshot: SimulationSnapshot, scenario: SimulationScenario) {
  const changes = new Map(scenario.charging.map((change) => [change.hubId, change]));
  if (changes.size !== scenario.charging.length || scenario.charging.some(({ hubId }) => !snapshot.hubs.some(({ id }) => id === hubId))) {
    throw new SimulationInfeasibleError("Mỗi Hub hợp lệ chỉ nhận một cấu hình thay đổi công suất.");
  }
  return changes;
}

export function validateChargingChanges(snapshot: SimulationSnapshot, scenario: SimulationScenario, period: SimulationPeriod) {
  const changes = changesByHub(snapshot, scenario);
  for (const hub of snapshot.hubs) {
    const change = changes.get(hub.id);
    if (!change) continue;
    const { immutable, hubMaxWatts } = chargingLimits(snapshot, hub, period, change);
    if (!buildChargingPlan(period, hubMaxWatts, [], immutable).feasible) notFeasible(hub);
  }
}

export function simulateCharging(snapshot: SimulationSnapshot, scenario: SimulationScenario, period: SimulationPeriod, capture = false): ChargingResult {
  const changes = changesByHub(snapshot, scenario);
  const conflicts: NonNullable<ChargingResult["conflicts"]> = [];
  const poweredReservations = new Set<string>();
  const hubs = snapshot.hubs.map((hub) => {
    const limits = chargingLimits(snapshot, hub, period, changes.get(hub.id));
    const { hubMaxWatts, immutable, byId } = limits;
    const demands = demandsForHub(snapshot, hub, period, limits);
    const plan = buildChargingPlan(period, hubMaxWatts, demands, immutable);
    if (!plan.feasible) return notFeasible(hub);
    const poweredMs = plan.allocations.reduce((total, allocation) => total + allocation.endsAt - allocation.startsAt, 0);
    const energyByRequest = new Map<string, number>();
    const allocationsByRequest = new Map<string, PowerAllocation[]>();
    for (const allocation of plan.allocations) {
      const previous = energyByRequest.get(allocation.reservationId) ?? 0;
      energyByRequest.set(allocation.reservationId, previous + allocation.powerWatts * (allocation.endsAt - allocation.startsAt));
      if (capture) {
        poweredReservations.add(allocation.reservationId);
        const owned = allocationsByRequest.get(allocation.reservationId) ?? [];
        owned.push(allocation);
        allocationsByRequest.set(allocation.reservationId, owned);
      }
    }
    let unallocated = 0;
    let limited = 0;
    for (const demand of demands) {
      const energy = energyByRequest.get(demand.reservationId) ?? 0;
      const originalPower = byId.get(demand.chargerId)?.maxPowerWatts ?? 0;
      if (energy === 0) unallocated++;
      else if (energy < originalPower * (demand.endsAt - demand.startsAt)) limited++;
      if (capture && (energy === 0 || energy < originalPower * (demand.endsAt - demand.startsAt))) {
        let constrainedAt = demand.startsAt;
        const owned = (allocationsByRequest.get(demand.reservationId) ?? []).sort((a, b) => a.startsAt - b.startsAt);
        for (const allocation of owned) {
          if (allocation.startsAt > constrainedAt || allocation.powerWatts < originalPower) break;
          constrainedAt = Math.max(constrainedAt, allocation.endsAt);
        }
        conflicts.push({
          at: constrainedAt, hubId: hub.id, reservationId: demand.reservationId, partial: energy > 0,
          reason: demand.blockedReason ?? (energy === 0 ? "Không có công suất sạc cho khung giờ đã đặt."
            : "Công suất sạc dự kiến thấp hơn giới hạn của bộ sạc trong khung đã đặt."),
        });
      }
    }
    return {
      hubId: hub.id,
      energyKWh: allocationEnergyKWh(plan.allocations, period),
      chargerBusyMs: poweredMs,
      chargerCapacityMs: [...byId.values()].filter(({ id, status }) => !limits.disabled.has(id) && status !== "UNAVAILABLE").length
        * (period.endsAt - period.startsAt),
      requests: demands.length,
      unallocated,
      limited,
      peakWatts: plan.timeline.reduce((peak, slot) => Math.max(peak, slot.powerWatts), 0),
      hubMaxWatts,
    };
  });
  return { hubs, ...(capture ? { conflicts, poweredReservations: [...poweredReservations] } : {}) };
}
