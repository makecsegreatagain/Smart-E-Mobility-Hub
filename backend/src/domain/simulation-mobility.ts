import { distanceKm } from "./geography.js";
import { acceptsNewCommitment, honorsExistingCommitment } from "./hub-service-availability.js";
import { assessVehicleDistance, fullChargeRangeKm, rideSpeedKmH } from "./journey.js";
import { minimumTransferBattery } from "./vehicle-redistribution.js";
import {
  SimulationInfeasibleError,
  type ChargingResult, type DemandEvent, type MobilityResult, type MobilityShortage, type MobilityTotals, type ScenarioTransfer,
  type SimulationBay, type SimulationBooking, type SimulationEventEntry, type SimulationHubResources, type SimulationPeriod,
  type SimulationPlayback, type SimulationScenario, type SimulationSnapshot, type SimulationTransit, type SimulationVehicle,
} from "./simulation-types.js";

const hourMs = 3_600_000;
const minuteMs = 60_000;

interface VehicleState extends SimulationVehicle {
  bookingIds: Set<string>;
  transferHeld: boolean;
  tripId: string | null;
}

interface BayState extends SimulationBay {
  vehicleId: string | null;
  physicallyBlocked: boolean;
  transferHeld: boolean;
  chargerLinked: boolean;
  commitmentIds: Set<string>;
  facilityThrough: number;
  anticipatedOccupancy: number;
  scenarioRemovable: boolean;
}

type Event =
  | { at: number; id: string; kind: "PICKUP" | "COMMITTED_RETURN"; booking: SimulationBooking }
  | { at: number; id: string; kind: "FACILITY_START" | "FACILITY_END"; bayId: string; chargerId: string | null }
  | { at: number; id: string; kind: "DEMAND"; request: DemandEvent }
  | { at: number; id: string; kind: "TRANSFER"; move: ScenarioTransfer }
  | { at: number; id: string; kind: "CHARGING_CONFLICT"; hubId: string; reason: string; partial: boolean }
  | { at: number; id: string; kind: "RETURN"; trip: SimulationTransit; destinationBayId: string; consumption: number };

const eventPriority: Record<Event["kind"], number> = {
  FACILITY_END: 0, COMMITTED_RETURN: 1, RETURN: 2, FACILITY_START: 3, CHARGING_CONFLICT: 4, PICKUP: 5, TRANSFER: 6, DEMAND: 7,
};

function orderEvents(first: Event, second: Event) {
  return first.at - second.at || eventPriority[first.kind] - eventPriority[second.kind] || first.id.localeCompare(second.id);
}

function vacant(bay: BayState, at: number, releasingVehicleId?: string, owningCommitmentId?: string) {
  const physical = bay.status === "AVAILABLE" || (releasingVehicleId !== undefined && bay.vehicleId === releasingVehicleId);
  const committed = bay.commitmentIds.size > (owningCommitmentId && bay.commitmentIds.has(owningCommitmentId) ? 1 : 0);
  return physical && !bay.physicallyBlocked && (!bay.vehicleId || bay.vehicleId === releasingVehicleId)
    && !bay.transferHeld && !committed && bay.facilityThrough <= at && bay.anticipatedOccupancy === 0;
}

function dispatchable(vehicle: VehicleState) {
  return vehicle.status === "AVAILABLE" && !vehicle.tripId && vehicle.bookingIds.size === 0 && !vehicle.transferHeld;
}

function sorted<T extends { id: string }>(rows: readonly T[]) {
  return [...rows].sort((first, second) => first.id.localeCompare(second.id));
}

function makeState(snapshot: SimulationSnapshot, poweredReservations?: Set<string>) {
  const hubs = new Map(sorted(snapshot.hubs).map((hub) => [hub.id, hub]));
  const vehicles = new Map(sorted(snapshot.vehicles).map((vehicle) => [vehicle.id, {
    ...vehicle, bookingIds: new Set<string>(), transferHeld: false, tripId: null,
  } as VehicleState]));
  const bays = new Map(sorted(snapshot.bays).map((bay) => [bay.id, {
    ...bay, vehicleId: null, physicallyBlocked: false, transferHeld: false, chargerLinked: false,
    commitmentIds: new Set<string>(), facilityThrough: snapshot.capturedAt, anticipatedOccupancy: 0,
    scenarioRemovable: false,
  } as BayState]));
  const events: Event[] = [];
  const inTransit = new Map<string, SimulationTransit>();
  const occupiedChargers = new Map<string, Set<string>>();
  const state = { hubs, vehicles, bays, events, inTransit, occupiedChargers, chargers: snapshot.chargers };
  for (const vehicle of vehicles.values()) {
    const bay = vehicle.parkingBayId ? bays.get(vehicle.parkingBayId) : undefined;
    if (bay) bay.vehicleId = vehicle.id;
  }
  for (const charger of snapshot.chargers) {
    const bay = bays.get(charger.parkingBayId);
    if (!bay) continue;
    bay.chargerLinked = true;
    if (charger.status === "IN_USE") {
      bay.physicallyBlocked = true;
      occupiedChargers.set(charger.id, new Set(["physical"]));
    }
  }
  for (const bay of bays.values()) {
    if (bay.status === "OCCUPIED" && !bay.vehicleId) bay.physicallyBlocked = true;
  }
  for (const transfer of snapshot.transfers) {
    const vehicle = vehicles.get(transfer.vehicleId);
    const bay = transfer.destinationBayId ? bays.get(transfer.destinationBayId) : undefined;
    if (vehicle) vehicle.transferHeld = true;
    if (bay) bay.transferHeld = true;
    if (vehicle && transfer.status === "IN_PROGRESS" && transfer.sourceHubId && transfer.destinationHubId) {
      const trip: SimulationTransit = {
        id: transfer.id ?? `transfer-${vehicle.id}`, vehicleId: vehicle.id, kind: "TRANSFER",
        pickupHubId: transfer.sourceHubId, returnHubId: transfer.destinationHubId,
        departedAt: transfer.startedAt ?? snapshot.capturedAt, arrivesAt: null,
      };
      depart(vehicle, state, trip);
    }
  }
  for (const booking of sorted(snapshot.bookings)) {
    if (booking.status === "CONFIRMED" && booking.pickupExpiresAt <= snapshot.capturedAt) continue;
    const vehicle = vehicles.get(booking.vehicleId);
    const bay = bays.get(booking.returnBayId);
    if (vehicle) vehicle.bookingIds.add(booking.id);
    if (bay) bay.commitmentIds.add(booking.id);
    if (booking.status === "ACTIVE" && vehicle) {
      const departedAt = booking.actualStartAt ?? booking.startsAt;
      depart(vehicle, state, {
        id: booking.id, vehicleId: vehicle.id, kind: "TRIP", pickupHubId: booking.pickupHubId,
        returnHubId: booking.returnHubId, departedAt, arrivesAt: booking.endsAt > snapshot.capturedAt ? booking.endsAt : null,
      });
    }
    if (booking.endsAt <= snapshot.capturedAt) continue;
    if (booking.status === "CONFIRMED") {
      const pickupAt = Math.max(booking.startsAt, snapshot.capturedAt);
      if (pickupAt < Math.min(booking.endsAt, booking.pickupExpiresAt)) {
        events.push({ kind: "PICKUP", at: pickupAt, id: booking.id, booking });
      }
    }
    events.push({ kind: "COMMITTED_RETURN", at: booking.endsAt, id: booking.id, booking });
  }
  for (const reservation of snapshot.reservations) {
    const bay = bays.get(reservation.parkingBayId);
    if (!bay) continue;
    if (reservation.status === "CHECKED_IN" || (reservation.session && reservation.session.releasedAt === null)) {
      bay.physicallyBlocked = true;
      if (reservation.chargerId) occupiedChargers.set(reservation.chargerId, new Set(["physical"]));
      continue;
    }
    if (reservation.status !== "CONFIRMED" || reservation.endsAt <= snapshot.capturedAt
      || (reservation.kind === "PARKING" && (reservation.arrivalExpiresAt ?? reservation.endsAt) <= snapshot.capturedAt)) continue;
    // A hypothetical returned vehicle has no promised departure, so it must not take a bay with later commitments.
    bay.facilityThrough = Math.max(bay.facilityThrough, reservation.endsAt);
    const hub = hubs.get(reservation.hubId);
    const canArrive = hub && honorsExistingCommitment(hub.parkingStatus)
      && (reservation.kind === "PARKING" || honorsExistingCommitment(hub.chargingStatus));
    const canCharge = reservation.kind !== "CHARGING" || !poweredReservations || poweredReservations.has(reservation.id);
    if (canArrive && canCharge && !reservation.session) {
      const chargerId = reservation.chargerId;
      events.push({ kind: "FACILITY_START", at: Math.max(snapshot.capturedAt, reservation.startsAt), id: reservation.id, bayId: bay.id, chargerId });
      events.push({ kind: "FACILITY_END", at: reservation.endsAt, id: reservation.id, bayId: bay.id, chargerId });
    }
  }
  for (const bay of bays.values()) {
    bay.scenarioRemovable = vacant(bay, snapshot.capturedAt) && !bay.chargerLinked;
  }
  return state;
}

type State = ReturnType<typeof makeState>;

function vacateBay(vehicle: VehicleState, state: State) {
  if (!vehicle.parkingBayId) return;
  const bay = state.bays.get(vehicle.parkingBayId);
  if (bay?.vehicleId === vehicle.id) {
    bay.vehicleId = null;
    if (bay.status === "OCCUPIED") bay.status = "AVAILABLE";
  }
  vehicle.parkingBayId = null;
}

function depart(vehicle: VehicleState, state: State, trip: SimulationTransit) {
  vacateBay(vehicle, state);
  vehicle.tripId = trip.id;
  vehicle.status = "IN_USE";
  state.inTransit.set(vehicle.id, trip);
}

function arrive(vehicle: VehicleState, bay: BayState, consumption: number) {
  vehicle.status = "AVAILABLE";
  vehicle.tripId = null;
  vehicle.batteryLevel = Math.max(0, vehicle.batteryLevel - consumption);
  vehicle.hubId = bay.hubId;
  vehicle.parkingBayId = bay.id;
  bay.status = "OCCUPIED";
  bay.vehicleId = vehicle.id;
}

function canLeaveSource(vehicle: VehicleState, state: State) {
  const bay = vehicle.parkingBayId ? state.bays.get(vehicle.parkingBayId) : undefined;
  return !bay || (bay.status !== "UNAVAILABLE" && !bay.physicallyBlocked && bay.anticipatedOccupancy === 0);
}

function occupied(bay: BayState) {
  return bay.status === "OCCUPIED" || Boolean(bay.vehicleId) || bay.physicallyBlocked || bay.anticipatedOccupancy > 0;
}

function resourceView(state: State, hubIds: Iterable<string> = state.hubs.keys()) {
  const rows = new Map<string, SimulationHubResources>();
  for (const hubId of hubIds) rows.set(hubId, {
    hubId, availableVehicles: 0, totalVehicles: 0, reservedVehicles: 0,
    parkingOccupied: 0, parkingCapacity: 0, chargingOccupied: 0, chargingCapacity: 0,
  });
  if (!rows.size) return [];
  for (const vehicle of state.vehicles.values()) {
    const row = rows.get(vehicle.hubId);
    if (!row || state.inTransit.has(vehicle.id)) continue;
    row.totalVehicles++;
    if (vehicle.status === "RESERVED" || vehicle.bookingIds.size || vehicle.transferHeld) row.reservedVehicles++;
    if (acceptsNewCommitment(state.hubs.get(row.hubId)!.rentalStatus) && dispatchable(vehicle) && canLeaveSource(vehicle, state)) {
      row.availableVehicles++;
    }
  }
  for (const bay of state.bays.values()) {
    const row = rows.get(bay.hubId);
    if (!row) continue;
    row.parkingCapacity++;
    if (occupied(bay)) row.parkingOccupied++;
  }
  for (const charger of state.chargers) {
    const row = rows.get(charger.hubId);
    if (!row) continue;
    row.chargingCapacity++;
    if (state.occupiedChargers.get(charger.id)?.size) row.chargingOccupied++;
  }
  return [...rows.values()];
}

export function snapshotResources(snapshot: SimulationSnapshot): SimulationPlayback["initial"] {
  const state = makeState(snapshot);
  return { hubs: resourceView(state), inTransit: [...state.inTransit.values()] };
}

export function describeVehicleSupply(snapshot: SimulationSnapshot, vehicleTypes: readonly SimulationVehicle["type"][]) {
  const state = makeState(snapshot);
  const vehiclesByHub = new Map<string, VehicleState[]>();
  for (const vehicle of state.vehicles.values()) {
    const vehicles = vehiclesByHub.get(vehicle.hubId) ?? [];
    vehicles.push(vehicle);
    vehiclesByHub.set(vehicle.hubId, vehicles);
  }
  return snapshot.hubs.flatMap((hub) => vehicleTypes.map((vehicleType) => {
    const vehicles = (vehiclesByHub.get(hub.id) ?? []).filter((vehicle) => vehicle.type === vehicleType);
    const available = acceptsNewCommitment(hub.rentalStatus)
      ? vehicles.filter((vehicle) => dispatchable(vehicle) && canLeaveSource(vehicle, state)).length
      : 0;
    return { hubId: hub.id, vehicleType, total: vehicles.length, available };
  }));
}

function changesFor(snapshot: SimulationSnapshot, scenario: SimulationScenario, poweredReservations?: Set<string>) {
  const state = makeState(snapshot, poweredReservations);
  const knownHub = (hubId: string) => {
    const hub = state.hubs.get(hubId);
    if (!hub) throw new SimulationInfeasibleError("Hub không có trong ảnh chụp.");
    return hub;
  };
  for (const change of scenario.vehicles) {
    const hub = knownHub(change.hubId);
    if (!Number.isSafeInteger(change.delta)) throw new SimulationInfeasibleError("Số xe thay đổi phải là số nguyên.");
    if (change.delta >= 0) continue;
    const removable = [...state.vehicles.values()].filter((vehicle) =>
      vehicle.hubId === change.hubId && vehicle.type === change.vehicleType && dispatchable(vehicle) && canLeaveSource(vehicle, state))
      .sort((first, second) => first.batteryLevel - second.batteryLevel || first.id.localeCompare(second.id));
    if (removable.length < -change.delta) {
      throw new SimulationInfeasibleError(`${hub.name} chỉ có ${removable.length} xe cùng loại có thể loại khỏi kịch bản. Xe đang dùng hoặc đã cam kết được giữ lại.`);
    }
    for (const vehicle of removable.slice(0, -change.delta)) {
      vacateBay(vehicle, state);
      state.vehicles.delete(vehicle.id);
    }
  }
  for (const change of scenario.parking) {
    const hub = knownHub(change.hubId);
    if (!Number.isSafeInteger(change.delta)) throw new SimulationInfeasibleError("Số chỗ đỗ thay đổi phải là số nguyên.");
    if (change.delta < 0) {
      const removable = [...state.bays.values()].filter((bay) => bay.hubId === change.hubId && bay.scenarioRemovable);
      if (removable.length < -change.delta) {
        throw new SimulationInfeasibleError(`${hub.name} chỉ có ${removable.length} chỗ trống không gắn bộ sạc và chưa được giữ. Sức chứa không thể giảm tới mức đã chọn.`);
      }
      for (const bay of removable.slice(0, -change.delta)) state.bays.delete(bay.id);
    } else {
      for (let index = 0; index < change.delta; index++) {
        const id = `simulation:bay:${change.hubId}:${index}`;
        state.bays.set(id, {
          id, hubId: change.hubId, status: "AVAILABLE", vehicleId: null, physicallyBlocked: false,
          transferHeld: false, chargerLinked: false, commitmentIds: new Set(), facilityThrough: snapshot.capturedAt,
          anticipatedOccupancy: 0, scenarioRemovable: true,
        });
      }
    }
  }
  for (const change of scenario.vehicles) {
    if (change.delta <= 0) continue;
    const hub = knownHub(change.hubId);
    const spaces = [...state.bays.values()].filter((bay) => bay.hubId === hub.id && vacant(bay, snapshot.capturedAt));
    if (spaces.length < change.delta) {
      throw new SimulationInfeasibleError(`${hub.name} chỉ có ${spaces.length} chỗ để tiếp nhận ${change.delta} xe giả định. Hãy giảm số xe hoặc bổ sung sức chứa.`);
    }
    for (let index = 0; index < change.delta; index++) {
      const id = `simulation:vehicle:${hub.id}:${change.vehicleType}:${index}`;
      const bay = spaces[index];
      const vehicle: VehicleState = {
        id, hubId: hub.id, type: change.vehicleType, status: "AVAILABLE", batteryLevel: 100,
        parkingBayId: null, bookingIds: new Set(), transferHeld: false, tripId: null,
      };
      arrive(vehicle, bay, 0);
      state.vehicles.set(id, vehicle);
    }
  }
  for (const { percent } of scenario.speed) {
    if (!Number.isFinite(percent) || percent <= -100) throw new SimulationInfeasibleError("Tốc độ mô phỏng phải lớn hơn 0.");
  }
  return state;
}

export function validateMobilityChanges(snapshot: SimulationSnapshot, scenario: SimulationScenario): void {
  changesFor(snapshot, scenario);
}

function totals(): MobilityTotals {
  return {
    totalDemand: 0, servedRequests: 0, unservedRequests: 0, tripDurationMs: 0,
    vehicleBusyMs: 0, vehicleCapacityMs: 0, parkingOccupiedMs: 0, parkingCapacityMs: 0,
    shortages: { SERVICE_UNAVAILABLE: 0, NO_VEHICLE: 0, LOW_BATTERY: 0, NO_PARKING: 0 },
  };
}

function meetsBattery(vehicle: VehicleState, distance: number) {
  return assessVehicleDistance({ id: vehicle.id, code: vehicle.id, type: vehicle.type, batteryLevel: vehicle.batteryLevel }, distance).canComplete;
}

function durationOfTrip(distance: number, vehicleType: SimulationVehicle["type"], percent: number) {
  return Math.ceil(distance / (rideSpeedKmH[vehicleType] * (1 + percent / 100)) * hourMs);
}

function consumptionFor(vehicle: VehicleState, distance: number) {
  return distance / fullChargeRangeKm[vehicle.type] * 100;
}

export function simulateMobility(
  snapshot: SimulationSnapshot,
  scenario: SimulationScenario,
  demand: DemandEvent[],
  period: SimulationPeriod,
  capture?: { transfers: ScenarioTransfer[]; chargingConflicts?: NonNullable<ChargingResult["conflicts"]>; poweredReservations?: string[] },
): MobilityResult & { playback?: SimulationPlayback } {
  const state = changesFor(snapshot, scenario, capture?.poweredReservations && new Set(capture.poweredReservations));
  const { hubs, vehicles, bays, events } = state;
  const initial = capture && { hubs: resourceView(state), inTransit: [...state.inTransit.values()] };
  const recorded: SimulationPlayback["events"] = [];
  function emit(event: SimulationEventEntry, changed: string[] = []) {
    if (capture) recorded.push({ ...event, sequence: recorded.length, resources: resourceView(state, changed) });
  }
  const network = totals();
  const byHub = new Map([...hubs.keys()].map((hubId) => [hubId, totals()]));
  const timeline: MobilityResult["timeline"] = [];
  for (let start = period.startsAt; start < period.endsAt; start += hourMs) {
    timeline.push({ at: start, totalDemand: 0, servedRequests: 0, unservedRequests: 0 });
  }
  const speedChanges = new Map(scenario.speed.map(({ vehicleType, percent }) => [vehicleType, percent]));
  for (const request of demand) {
    if (request.at < period.startsAt || request.at >= period.endsAt) continue;
    if (scenario.hubId && request.pickupHubId !== scenario.hubId) continue;
    events.push({ at: request.at, id: request.id, kind: "DEMAND", request });
  }
  for (const move of capture?.transfers ?? []) events.push({ at: move.at, id: move.id, kind: "TRANSFER", move });
  for (const row of capture?.chargingConflicts ?? []) {
    events.push({ at: row.at, id: row.reservationId, kind: "CHARGING_CONFLICT", hubId: row.hubId, reason: row.reason, partial: row.partial });
  }
  events.sort((first, second) => orderEvents(second, first));

  function addEvent(event: Event) {
    let low = 0;
    let high = events.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (orderEvents(events[middle], event) > 0) low = middle + 1;
      else high = middle;
    }
    events.splice(low, 0, event);
  }

  function integrate(duration: number) {
    if (duration <= 0) return;
    for (const vehicle of vehicles.values()) {
      const metric = byHub.get(vehicle.hubId)!;
      metric.vehicleCapacityMs += duration;
      network.vehicleCapacityMs += duration;
      if (vehicle.status === "IN_USE") {
        metric.vehicleBusyMs += duration;
        network.vehicleBusyMs += duration;
      }
    }
    for (const bay of bays.values()) {
      const metric = byHub.get(bay.hubId)!;
      metric.parkingCapacityMs += duration;
      network.parkingCapacityMs += duration;
      if (occupied(bay)) {
        metric.parkingOccupiedMs += duration;
        network.parkingOccupiedMs += duration;
      }
    }
  }

  function movementDetails(movement: { id: string; pickupHubId: string; returnHubId: string; vehicleId?: string }, at: number) {
    return {
      at, demandId: movement.id, vehicleId: movement.vehicleId, pickupHubId: movement.pickupHubId, returnHubId: movement.returnHubId,
    };
  }

  function useExistingBooking(event: Extract<Event, { booking: SimulationBooking }>) {
    const { booking } = event;
    const vehicle = vehicles.get(booking.vehicleId);
    const pickupHub = hubs.get(booking.pickupHubId);
    const returnHub = hubs.get(booking.returnHubId);
    if (!vehicle || !pickupHub || !returnHub) return;
    const details = { ...movementDetails(booking, event.at), vehicleType: vehicle.type };
    if (event.kind === "PICKUP") {
      emit({ ...details, type: "TRIP_REQUEST", hubId: pickupHub.id, severity: "INFO", result: "RECORDED", description: "Đến giờ nhận xe của lượt đã xác nhận." });
      if (vehicle.hubId === pickupHub.id && vehicle.status === "AVAILABLE" && !vehicle.transferHeld && !vehicle.tripId
        && honorsExistingCommitment(pickupHub.rentalStatus) && canLeaveSource(vehicle, state)
        && meetsBattery(vehicle, distanceKm(pickupHub, returnHub))) {
        const departure: SimulationTransit = {
          id: booking.id, vehicleId: vehicle.id, pickupHubId: pickupHub.id, returnHubId: returnHub.id,
          kind: "TRIP", departedAt: event.at, arrivesAt: booking.endsAt,
        };
        depart(vehicle, state, departure);
        emit({ ...details, type: "TRIP_DEPARTURE", hubId: pickupHub.id, severity: "INFO", result: "RECORDED", description: "Xe đã nhận theo booking.", departure }, [pickupHub.id]);
      } else {
        emit({ ...details, type: "VEHICLE_UNAVAILABLE", hubId: pickupHub.id, severity: "WARNING", result: "REJECTED", description: "Booking không thể nhận xe đã cam kết trong snapshot." });
      }
      return;
    }
    const bay = bays.get(booking.returnBayId);
    if (vehicle.tripId !== booking.id) {
      vehicle.bookingIds.delete(booking.id);
      bay?.commitmentIds.delete(booking.id);
      emit({ ...details, type: "FACILITY_END", hubId: returnHub.id, severity: "INFO", result: "RECORDED", description: "Kết thúc cam kết của booking chưa nhận xe." }, [pickupHub.id, returnHub.id]);
      return;
    }
    if (bay?.hubId === returnHub.id && bay.commitmentIds.has(booking.id)
      && honorsExistingCommitment(returnHub.parkingStatus) && vacant(bay, event.at, undefined, booking.id)) {
      // The current battery reading for an already active rental may include travel before the snapshot.
      const consumption = booking.status === "CONFIRMED" ? consumptionFor(vehicle, distanceKm(pickupHub, returnHub)) : 0;
      arrive(vehicle, bay, consumption);
      state.inTransit.delete(vehicle.id);
      vehicle.bookingIds.delete(booking.id);
      bay.commitmentIds.delete(booking.id);
      emit({ ...details, type: "TRIP_ARRIVAL", hubId: returnHub.id, severity: "INFO", result: "RECORDED", description: "Xe đã trả theo booking.", arrivalVehicleId: vehicle.id }, [returnHub.id]);
    } else {
      emit({ ...details, type: "NO_PARKING_CAPACITY", hubId: returnHub.id, severity: "WARNING", result: "WAITING", description: "Chưa thể tiếp nhận xe đã đi. Xe tiếp tục ở trạng thái đang di chuyển." });
    }
  }

  function startMovement(
    movement: { id: string; at: number; pickupHubId: string; returnHubId: string },
    vehicle: VehicleState, bay: BayState, duration: number, consumption: number, kind: SimulationTransit["kind"],
  ) {
    const trip = {
      id: movement.id, vehicleId: vehicle.id, pickupHubId: movement.pickupHubId, returnHubId: movement.returnHubId,
      kind, departedAt: movement.at, arrivesAt: movement.at + duration,
    };
    depart(vehicle, state, trip);
    bay.commitmentIds.add(trip.id);
    addEvent({ kind: "RETURN", at: trip.arrivesAt, id: trip.id, trip, destinationBayId: bay.id, consumption });
    emit({
      ...movementDetails(trip, movement.at), vehicleType: vehicle.type, hubId: trip.pickupHubId, departure: trip,
      severity: "INFO", result: "RECORDED", type: kind === "TRANSFER" ? "TRANSFER_DEPARTURE" : "TRIP_DEPARTURE",
      description: kind === "TRANSFER" ? "Điều chuyển mô phỏng đã xuất phát." : "Đã cấp xe và giữ chỗ ở Hub đích.",
    }, [trip.pickupHubId, trip.returnHubId]);
  }

  function runTransfer(move: ScenarioTransfer) {
    const source = hubs.get(move.pickupHubId);
    const destination = hubs.get(move.returnHubId);
    const vehicle = vehicles.get(move.vehicleId);
    const details = movementDetails(move, move.at);
    function reject(hubId: string, description: string) {
      emit({ ...details, hubId, type: "VEHICLE_UNAVAILABLE", severity: "WARNING", result: "REJECTED", description });
    }
    if (!source || !destination) return reject(move.pickupHubId, "Hub nguồn hoặc Hub đích không có trong snapshot.");
    if (!acceptsNewCommitment(source.rentalStatus)) return reject(source.id, "Dịch vụ thuê tại Hub nguồn không tiếp nhận điều chuyển.");
    if (!acceptsNewCommitment(destination.rentalStatus)) return reject(destination.id, "Dịch vụ thuê tại Hub đích không tiếp nhận điều chuyển.");
    if (!vehicle || vehicle.hubId !== source.id) return reject(source.id, "Xe không ở Hub nguồn vào giờ điều chuyển.");
    if (!dispatchable(vehicle) || !canLeaveSource(vehicle, state)) {
      reject(source.id, "Xe đang được sử dụng, bị giữ cho cam kết khác hoặc không thể rời chỗ đỗ vào giờ điều chuyển.");
      return;
    }
    if (vehicle.batteryLevel < minimumTransferBattery) return reject(source.id, `Pin xe thấp hơn mức điều chuyển tối thiểu ${minimumTransferBattery}%.`);
    const bay = acceptsNewCommitment(destination.parkingStatus) && [...bays.values()]
      .find((row) => row.hubId === destination.id && vacant(row, move.at));
    if (!bay) {
      emit({ ...details, hubId: move.returnHubId, type: "NO_PARKING_CAPACITY", severity: "WARNING", result: "REJECTED",
        description: "Hub đích không có chỗ nhận xe điều chuyển." });
      return;
    }
    startMovement(move, vehicle, bay, move.durationMinutes * minuteMs, 0, "TRANSFER");
  }

  function dispatch(request: DemandEvent): { duration: number } | { reason: MobilityShortage; bottleneckHubId: string } {
    const pickupHub = hubs.get(request.pickupHubId);
    const returnHub = hubs.get(request.returnHubId);
    if (!pickupHub || !acceptsNewCommitment(pickupHub.rentalStatus)) {
      return { reason: "SERVICE_UNAVAILABLE", bottleneckHubId: request.pickupHubId };
    }
    if (!returnHub || !acceptsNewCommitment(returnHub.parkingStatus)) {
      return { reason: "SERVICE_UNAVAILABLE", bottleneckHubId: request.returnHubId };
    }
    const candidates = [...vehicles.values()].filter((vehicle) =>
      vehicle.hubId === pickupHub.id && vehicle.type === request.vehicleType && dispatchable(vehicle) && canLeaveSource(vehicle, state));
    if (!candidates.length) return { reason: "NO_VEHICLE", bottleneckHubId: pickupHub.id };
    const distance = distanceKm(pickupHub, returnHub);
    const batteryReady = candidates.filter((vehicle) => meetsBattery(vehicle, distance))
      .sort((first, second) => second.batteryLevel - first.batteryLevel || first.id.localeCompare(second.id));
    if (!batteryReady.length) return { reason: "LOW_BATTERY", bottleneckHubId: pickupHub.id };
    const targetBays = [...bays.values()].filter((bay) => bay.hubId === returnHub.id);
    const freeBay = pickupHub.id !== returnHub.id ? targetBays.find((row) => vacant(row, request.at)) : undefined;
    if (pickupHub.id !== returnHub.id && !freeBay) return { reason: "NO_PARKING", bottleneckHubId: returnHub.id };
    for (const vehicle of batteryReady) {
      const bay = freeBay ?? targetBays.find((row) => vacant(row, request.at, vehicle.id));
      if (!bay) continue;
      const duration = request.durationMinutes === undefined
        ? durationOfTrip(distance, vehicle.type, speedChanges.get(vehicle.type) ?? 0) : request.durationMinutes * minuteMs;
      startMovement(request, vehicle, bay, duration, consumptionFor(vehicle, distance), "TRIP");
      return { duration };
    }
    return { reason: "NO_PARKING", bottleneckHubId: returnHub.id };
  }

  let cursor = snapshot.capturedAt;
  const occupiedFacilities = new Set<string>();
  for (;;) {
    const event = events.pop();
    if (!event || event.at > period.endsAt) break;
    integrate(event.at - Math.max(cursor, period.startsAt));
    cursor = event.at;
    if ("booking" in event) {
      if (event.kind === "PICKUP" && event.at >= period.endsAt) continue;
      useExistingBooking(event);
      continue;
    }
    if ("bayId" in event) {
      const bay = bays.get(event.bayId);
      if (bay) {
        if (event.kind === "FACILITY_START") {
          if (occupied(bay) || bay.status === "UNAVAILABLE") {
            emit({ at: event.at, type: "NO_PARKING_CAPACITY", hubId: bay.hubId, demandId: event.id, severity: "WARNING", result: "REJECTED",
              description: "Không thể tiếp nhận cam kết đỗ hoặc sạc vì chỗ đỗ liên kết chưa trống." });
            continue;
          }
          occupiedFacilities.add(event.id);
        } else if (!occupiedFacilities.delete(event.id)) continue;
        bay.anticipatedOccupancy += event.kind === "FACILITY_START" ? 1 : -1;
        if (event.chargerId) {
          const holds = state.occupiedChargers.get(event.chargerId) ?? new Set<string>();
          if (event.kind === "FACILITY_START") holds.add(event.id);
          else holds.delete(event.id);
          state.occupiedChargers.set(event.chargerId, holds);
        }
        emit({ at: event.at, type: event.kind, hubId: bay.hubId, demandId: event.id, severity: "INFO", result: "RECORDED",
          description: event.kind === "FACILITY_START" ? "Bắt đầu khung giữ chỗ đã xác nhận." : "Kết thúc khung giữ chỗ đã xác nhận." }, [bay.hubId]);
      }
      continue;
    }
    if (event.kind === "CHARGING_CONFLICT") {
      emit({ at: event.at, type: "CHARGER_CAPACITY_CONFLICT", hubId: event.hubId, demandId: event.id,
        severity: "WARNING", result: event.partial ? "RECORDED" : "REJECTED", description: event.reason });
      continue;
    }
    if (event.kind === "TRANSFER") {
      runTransfer(event.move);
      continue;
    }
    if (event.kind === "RETURN") {
      const vehicle = vehicles.get(event.trip.vehicleId)!;
      const bay = bays.get(event.destinationBayId)!;
      const details = { ...movementDetails(event.trip, event.at), vehicleType: vehicle.type, hubId: bay.hubId };
      if (!vacant(bay, event.at, undefined, event.id)) {
        emit({ ...details, type: "NO_PARKING_CAPACITY", severity: "WARNING", result: "WAITING",
          description: "Chỗ trả bị chiếm. Xe chờ tiếp nhận và vẫn được tính đang di chuyển." });
        continue;
      }
      arrive(vehicle, bay, event.consumption);
      state.inTransit.delete(vehicle.id);
      bay.commitmentIds.delete(event.id);
      emit({ ...details, type: event.trip.kind === "TRANSFER" ? "TRANSFER_ARRIVAL" : "TRIP_ARRIVAL",
        severity: "INFO", result: "RECORDED", description: "Đã cập nhật xe và chỗ đỗ tại Hub đích.",
        arrivalVehicleId: vehicle.id }, [bay.hubId]);
      continue;
    }
    const request = event.request;
    const origin = byHub.get(request.pickupHubId);
    network.totalDemand++;
    if (origin) origin.totalDemand++;
    const bucket = timeline[Math.floor((event.at - period.startsAt) / hourMs)];
    bucket.totalDemand++;
    const details = { ...movementDetails(request, event.at), vehicleType: request.vehicleType };
    emit({ ...details, type: "TRIP_REQUEST", hubId: request.pickupHubId, severity: "INFO", result: "RECORDED", description: "Có yêu cầu lấy xe." });
    const result = dispatch(request);
    if ("reason" in result) {
      network.unservedRequests++;
      network.shortages[result.reason]++;
      const bottleneck = byHub.get(result.bottleneckHubId);
      if (bottleneck) bottleneck.shortages[result.reason]++;
      if (origin) origin.unservedRequests++;
      bucket.unservedRequests++;
      const issue = {
        SERVICE_UNAVAILABLE: { type: "VEHICLE_UNAVAILABLE", description: "Dịch vụ tại Hub không tiếp nhận lượt mới." },
        LOW_BATTERY: { type: "VEHICLE_UNAVAILABLE", description: "Xe khả dụng chưa đủ pin cho hành trình." },
        NO_VEHICLE: { type: "NO_AVAILABLE_VEHICLE", description: "Không còn xe khả dụng đúng loại tại Hub lấy." },
        NO_PARKING: { type: "NO_PARKING_CAPACITY", description: "Không giữ được chỗ trả tại Hub đích." },
      } as const;
      emit({ ...details, ...issue[result.reason], hubId: result.bottleneckHubId, severity: "WARNING", result: "REJECTED" });
    } else {
      network.servedRequests++;
      network.tripDurationMs += result.duration;
      if (origin) {
        origin.servedRequests++;
        origin.tripDurationMs += result.duration;
      }
      bucket.servedRequests++;
    }
  }
  integrate(period.endsAt - Math.max(cursor, period.startsAt));
  emit({ at: period.endsAt, type: "SIMULATION_END", severity: "INFO", result: "RECORDED", description: "Kết thúc kỳ mô phỏng." });
  const playback = initial && { initial, events: recorded, final: {
    hubs: resourceView(state), inTransit: [...state.inTransit.values()],
    eligibleVehicles: [...vehicles.values()].filter((vehicle) => dispatchable(vehicle) && canLeaveSource(vehicle, state)
      && vehicle.batteryLevel >= minimumTransferBattery)
      .map(({ id, hubId, type: vehicleType, batteryLevel }) => ({ id, hubId, vehicleType, batteryLevel })),
    freeParking: [...hubs.keys()].map((hubId) => ({
      hubId, count: [...bays.values()].filter((bay) => bay.hubId === hubId && vacant(bay, period.endsAt)).length,
    })),
  } };
  return {
    totals: network,
    hubs: [...hubs.values()].map((hub) => ({
      ...byHub.get(hub.id)!, hubId: hub.id,
      availableVehiclesAtEnd: acceptsNewCommitment(hub.rentalStatus)
        ? [...vehicles.values()].filter((vehicle) => vehicle.hubId === hub.id && dispatchable(vehicle) && canLeaveSource(vehicle, state)).length : 0,
      freeBaysAtEnd: acceptsNewCommitment(hub.parkingStatus)
        ? [...bays.values()].filter((bay) => bay.hubId === hub.id && vacant(bay, period.endsAt)).length : 0,
    })),
    timeline, ...(playback ? { playback } : {}),
  };
}
