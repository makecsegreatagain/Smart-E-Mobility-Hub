export interface PowerInterval {
  startsAt: number;
  endsAt: number;
}

export interface ChargingDemand extends PowerInterval {
  reservationId: string;
  chargerId: string;
  parkingBayId: string;
  maxPowerWatts: number;
  priority: number;
  blockedReason?: string;
  locked?: boolean;
}

export interface PowerAllocation extends PowerInterval {
  reservationId: string;
  chargerId: string;
  parkingBayId: string;
  powerWatts: number;
}

export const wattMillisecondsPerKWh = 3_600_000_000;

export function allocationEnergyKWh(allocations: PowerAllocation[], period: PowerInterval): number {
  return allocations.reduce((total, allocation) => {
    const ms = Math.max(0, Math.min(allocation.endsAt, period.endsAt) - Math.max(allocation.startsAt, period.startsAt));
    return total + ms * allocation.powerWatts / wattMillisecondsPerKWh;
  }, 0);
}

export function intersectInterval(first: PowerInterval, second: PowerInterval): PowerInterval | null {
  const startsAt = Math.max(first.startsAt, second.startsAt);
  const endsAt = Math.min(first.endsAt, second.endsAt);
  return startsAt < endsAt ? { startsAt, endsAt } : null;
}

function allocationOrder(first: PowerAllocation, second: PowerAllocation) {
  return first.startsAt - second.startsAt || first.reservationId.localeCompare(second.reservationId);
}

function validInterval({ startsAt, endsAt }: PowerInterval) {
  return Number.isFinite(startsAt) && Number.isFinite(endsAt) && startsAt < endsAt;
}

function combineAdjacent(allocations: PowerAllocation[]) {
  const latestByReservation = new Map<string, PowerAllocation>();
  const output: PowerAllocation[] = [];
  for (const allocation of [...allocations].sort(allocationOrder)) {
    const previous = latestByReservation.get(allocation.reservationId);
    if (previous?.endsAt === allocation.startsAt && previous.powerWatts === allocation.powerWatts
      && previous.chargerId === allocation.chargerId && previous.parkingBayId === allocation.parkingBayId) {
      previous.endsAt = allocation.endsAt;
    } else {
      const current = { ...allocation };
      latestByReservation.set(current.reservationId, current);
      output.push(current);
    }
  }
  return output;
}

export function buildChargingPlan(period: PowerInterval, hubMaxWatts: number, demands: ChargingDemand[], immutable: PowerAllocation[]) {
  if (!validInterval(period) || !Number.isSafeInteger(hubMaxWatts) || hubMaxWatts < 0
    || demands.some((item) => !validInterval(item) || !Number.isSafeInteger(item.maxPowerWatts) || item.maxPowerWatts < 0)
    || immutable.some((item) => !validInterval(item) || !Number.isSafeInteger(item.powerWatts) || item.powerWatts <= 0)) {
    return { feasible: false as const };
  }
  const eligible = demands.filter((demand) => !demand.blockedReason && !demand.locked);
  const locked = immutable.flatMap((allocation) => {
    const interval = intersectInterval(allocation, period);
    return interval ? [{ ...allocation, ...interval }] : [];
  });
  const boundaries = new Set([period.startsAt, period.endsAt]);
  for (const item of [...eligible, ...locked]) {
    const inside = intersectInterval(item, period);
    if (inside) {
      boundaries.add(inside.startsAt);
      boundaries.add(inside.endsAt);
    }
  }
  const timestamps = [...boundaries].sort((a, b) => a - b);
  const priorityOrder = eligible.sort((a, b) => b.priority - a.priority || a.endsAt - b.endsAt
    || a.startsAt - b.startsAt || a.reservationId.localeCompare(b.reservationId));
  const newAllocations: PowerAllocation[] = [];
  const timeline = [];

  for (let index = 0; index + 1 < timestamps.length; index++) {
    const startsAt = timestamps[index];
    const endsAt = timestamps[index + 1];
    const covers = (item: PowerInterval) => item.startsAt <= startsAt && item.endsAt >= endsAt;
    const active = locked.filter(covers);
    const usedChargers = new Set(active.map(({ chargerId }) => chargerId));
    const usedBays = new Set(active.map(({ parkingBayId }) => parkingBayId));
    let used = active.reduce((power, item) => power + item.powerWatts, 0);
    if (used > hubMaxWatts || usedChargers.size !== active.length || usedBays.size !== active.length) {
      return { feasible: false as const };
    }
    for (const demand of priorityOrder) {
      if (!covers(demand) || usedChargers.has(demand.chargerId) || usedBays.has(demand.parkingBayId)) continue;
      const powerWatts = Math.min(hubMaxWatts - used, demand.maxPowerWatts);
      if (powerWatts <= 0) continue;
      const { reservationId, chargerId, parkingBayId } = demand;
      newAllocations.push({ reservationId, chargerId, parkingBayId, startsAt, endsAt, powerWatts });
      usedChargers.add(chargerId);
      usedBays.add(parkingBayId);
      used += powerWatts;
      if (used === hubMaxWatts) break;
    }
    timeline.push({ startsAt, endsAt, powerWatts: used, remainingWatts: hubMaxWatts - used });
  }

  const allocations = combineAdjacent([...locked, ...newAllocations]);
  const requests = demands.map((demand) => {
    const { reservationId, chargerId, blockedReason } = demand;
    const owned = allocations.filter((allocation) => allocation.reservationId === reservationId);
    const energyKWh = allocationEnergyKWh(owned, period);
    const usable = intersectInterval(demand, period);
    const availableMs = usable ? usable.endsAt - usable.startsAt : 0;
    const full = availableMs > 0 && owned.reduce((total, item) => {
      return total + (item.endsAt - item.startsAt) * item.powerWatts;
    }, 0) >= availableMs * demand.maxPowerWatts;
    const status = energyKWh === 0 ? "PENDING" as const : full ? "ALLOCATED" as const : "PARTIAL" as const;
    const reason = blockedReason ?? (status === "PENDING" && demand.maxPowerWatts === 0
      ? "Operator đặt giới hạn của lượt này ở 0 W."
      : status === "PENDING" || status === "PARTIAL"
        ? "Công suất còn lại chưa đủ cho toàn bộ khoảng yêu cầu."
        : null);
    return { reservationId, chargerId, energyKWh, requestedKWh: null, estimatedCompletionAt: null, status, reason };
  });
  return { feasible: true as const, allocations, newAllocations: combineAdjacent(newAllocations), timeline, requests };
}
