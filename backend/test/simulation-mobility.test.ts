import { describe, expect, it } from "vitest";
import { distanceKm } from "../src/domain/geography.js";
import { simulateMobility, validateMobilityChanges } from "../src/domain/simulation-mobility.js";
import { SimulationInfeasibleError, type DemandEvent, type SimulationScenario, type SimulationSnapshot } from "../src/domain/simulation-types.js";
import { replayThrough } from "../../frontend/src/scenario-playback.js";

const now = Date.parse("2026-11-24T00:00:00Z");
const minute = 60_000;
const hour = 60 * minute;
const period = { startsAt: now, endsAt: now + hour };
const vehicleType = "ELECTRIC_BICYCLE";
const baseline: SimulationScenario = {
  durationHours: 1, seed: 123, syntheticRequestsPerHour: 0,
  vehicles: [], parking: [], speed: [], charging: [],
};

function network(): SimulationSnapshot {
  return {
    capturedAt: now,
    hubs: [
      { id: "a", name: "Hub A", latitude: 10.87, longitude: 106.80, rentalStatus: "AVAILABLE", parkingStatus: "AVAILABLE",
        chargingStatus: "AVAILABLE", chargingMaxWatts: 2000 },
      { id: "b", name: "Hub B", latitude: 10.87, longitude: 106.818, rentalStatus: "AVAILABLE", parkingStatus: "AVAILABLE",
        chargingStatus: "AVAILABLE", chargingMaxWatts: 2000 },
    ],
    vehicles: [{ id: "bike", hubId: "a", type: vehicleType, status: "AVAILABLE", batteryLevel: 100, parkingBayId: "a1" }],
    bays: [
      { id: "a1", hubId: "a", status: "OCCUPIED" },
      { id: "a2", hubId: "a", status: "AVAILABLE" },
      { id: "b1", hubId: "b", status: "AVAILABLE" },
    ],
    chargers: [], bookings: [], reservations: [], transfers: [], history: [],
  };
}

function request(id: string, minutes: number, pickupHubId = "a", returnHubId = "b"): DemandEvent {
  return { id, at: now + minutes * minute, pickupHubId, returnHubId, vehicleType };
}

describe("Discrete-event mobility model", () => {
  it("processes an arrival before a same-time request and reconstructs both sequence positions", () => {
    const snapshot = network();
    const results = simulateMobility(snapshot, baseline, [
      { ...request("return-now", 5, "b", "a"), durationMinutes: 4 },
      { ...request("leave-first", 1), durationMinutes: 4 },
    ], period, { transfers: [] }).playback!;
    const simultaneous = results.events.filter(({ at }) => at === now + 5 * minute);
    expect(simultaneous.map(({ type }) => type)).toEqual(["TRIP_ARRIVAL", "TRIP_REQUEST", "TRIP_DEPARTURE"]);
    expect(replayThrough(results, simultaneous[0].sequence).hubs.find(({ hubId }) => hubId === "b")).toMatchObject({ availableVehicles: 1, parkingOccupied: 1 });
    expect(replayThrough(results, simultaneous[2].sequence).inTransit).toMatchObject([{ vehicleId: "bike", pickupHubId: "b", returnHubId: "a" }]);
    expect(replayThrough(results, results.events.length - 1).inTransit).toEqual([]);
  });

  it("isolates state and produces the same metrics for identical inputs", () => {
    const snapshot = network();
    const original = structuredClone(snapshot);
    const demand = [request("first", 1), request("second", 10, "b", "a")];
    const result = simulateMobility(snapshot, baseline, demand, period);
    expect(result).toEqual(simulateMobility(snapshot, baseline, demand.slice().reverse(), period));
    expect(snapshot).toEqual(original);
    expect(result.totals).toMatchObject({ totalDemand: 2, servedRequests: 2, unservedRequests: 0, vehicleCapacityMs: hour, parkingCapacityMs: 3 * hour });
    expect(result.totals.vehicleBusyMs).toBe(result.totals.tripDurationMs);
    expect(result.totals.parkingOccupiedMs + result.totals.vehicleBusyMs).toBe(hour);
    expect(result.hubs.find((hub) => hub.hubId === "a")?.availableVehiclesAtEnd).toBe(1);
  });

  it("rejects simultaneous use and models speed as both duration and turnover", () => {
    const snapshot = network();
    const demand = [request("outbound", 0), request("simultaneous", 0), request("inbound", 9, "b", "a")];
    const usual = simulateMobility(snapshot, baseline, demand, period);
    const slow = simulateMobility(snapshot, { ...baseline, speed: [{ vehicleType, percent: -50 }] }, demand, period);
    expect(usual.totals).toMatchObject({ servedRequests: 2, unservedRequests: 1, shortages: { NO_VEHICLE: 1 } });
    expect(slow.totals).toMatchObject({ servedRequests: 1, unservedRequests: 2, shortages: { NO_VEHICLE: 2 } });
    const expectedMinutes = distanceKm(snapshot.hubs[0], snapshot.hubs[1]) / 9 * 60;
    expect(slow.totals.tripDurationMs / minute).toBeCloseTo(expectedMinutes, 4);
    expect(slow.totals.tripDurationMs).toBeGreaterThan(usual.totals.tripDurationMs / usual.totals.servedRequests);
  });

  it("models battery drain and the shared operational reserve", () => {
    const snapshot = network();
    snapshot.vehicles[0].batteryLevel = 22;
    const result = simulateMobility(snapshot, baseline, [request("one", 0), request("two", 30, "b", "a")], period);
    expect(result.totals.servedRequests).toBe(1);
    expect(result.totals.shortages.LOW_BATTERY).toBe(1);
    expect(result.hubs.find((hub) => hub.hubId === "b")?.shortages.LOW_BATTERY).toBe(1);
  });

  it("holds a concrete return bay throughout travel and distinguishes vehicle from parking bottlenecks", () => {
    const snapshot = network();
    const demand = [request("one", 1), request("two", 1)];
    const result = simulateMobility(snapshot, baseline, demand, period);
    expect(result.totals).toMatchObject({ servedRequests: 1, shortages: { NO_VEHICLE: 1 } });
    const moreVehicles: SimulationScenario = { ...baseline, vehicles: [{ hubId: "a", vehicleType, delta: 1 }] };
    const full = simulateMobility(snapshot, moreVehicles, demand, period);
    expect(full.totals).toMatchObject({ servedRequests: 1, shortages: { NO_PARKING: 1 } });
    expect(full.hubs.find((hub) => hub.hubId === "b")?.shortages.NO_PARKING).toBe(1);
    expect(full.totals.parkingOccupiedMs).toBeLessThanOrEqual(full.totals.parkingCapacityMs);

    const expanded = simulateMobility(snapshot, { ...moreVehicles, parking: [{ hubId: "b", delta: 1 }] }, demand, period);
    expect(expanded.totals.servedRequests).toBe(2);
    const reduced = simulateMobility(snapshot, { ...baseline, vehicles: [{ hubId: "a", vehicleType, delta: -1 }] }, demand, period);
    expect(reduced.totals).toMatchObject({ servedRequests: 0, shortages: { NO_VEHICLE: 2 } });
  });

  it("honors confirmed rentals before hypothetical demand and releases a completed known vehicle", () => {
    const snapshot = network();
    snapshot.bookings.push({
      id: "known", vehicleId: "bike", pickupHubId: "a", returnHubId: "b", returnBayId: "b1",
      startsAt: now + 5 * minute, endsAt: now + 15 * minute, pickupExpiresAt: now + 8 * minute,
      status: "CONFIRMED", actualStartAt: null,
    });
    const result = simulateMobility(snapshot, baseline, [request("before", 1), request("after", 15, "b", "a")], period);
    expect(result.totals).toMatchObject({ totalDemand: 2, servedRequests: 1, shortages: { NO_VEHICLE: 1 } });
    expect(result.totals.vehicleBusyMs).toBe(result.totals.tripDurationMs + 10 * minute);
    expect(() => validateMobilityChanges(snapshot, { ...baseline, vehicles: [{ hubId: "a", vehicleType, delta: -1 }] }))
      .toThrow(SimulationInfeasibleError);
    expect(() => validateMobilityChanges(snapshot, { ...baseline, parking: [{ hubId: "b", delta: -1 }] }))
      .toThrow(SimulationInfeasibleError);
  });

  it("keeps overdue rentals and vehicles assigned to transfers locked", () => {
    const snapshot = network();
    snapshot.vehicles[0].status = "IN_USE";
    snapshot.vehicles[0].parkingBayId = null;
    snapshot.bays[0].status = "AVAILABLE";
    snapshot.vehicles.push({ id: "committed", hubId: "a", type: vehicleType, status: "AVAILABLE", batteryLevel: 100, parkingBayId: null });
    snapshot.transfers.push({ vehicleId: "committed", destinationBayId: "b1" });
    snapshot.bookings.push({
      id: "overdue", vehicleId: "bike", pickupHubId: "a", returnHubId: "b", returnBayId: "b1",
      startsAt: now - hour, endsAt: now - minute, pickupExpiresAt: now - 30 * minute,
      status: "ACTIVE", actualStartAt: now - hour,
    });
    const result = simulateMobility(snapshot, baseline, [request("no-car", 40)], period);
    expect(result.totals).toMatchObject({ servedRequests: 0, shortages: { NO_VEHICLE: 1 }, vehicleBusyMs: hour });
    expect(() => validateMobilityChanges(snapshot, { ...baseline, vehicles: [{ hubId: "a", vehicleType, delta: -1 }] }))
      .toThrow(SimulationInfeasibleError);
  });

  it("keeps planned bays for confirmed parking and reopens the interval at its end", () => {
    const snapshot = network();
    snapshot.reservations.push({
      id: "parking", hubId: "b", parkingBayId: "b1", vehicleType, chargerId: null, kind: "PARKING",
      status: "CONFIRMED", startsAt: now + 20 * minute, endsAt: now + 40 * minute, arrivalExpiresAt: now + 30 * minute,
      checkedInAt: null, session: null, allocations: [],
    });
    const result = simulateMobility(snapshot, baseline, [request("before", 1), request("after", 40)], period);
    expect(result.totals).toMatchObject({ servedRequests: 1, shortages: { NO_PARKING: 1 } });
    expect(result.totals.parkingOccupiedMs).toBe(hour + 20 * minute - result.totals.tripDurationMs);
  });

  it("preserves checked-in parking and charging occupancy without a recorded departure", () => {
    const snapshot = network();
    snapshot.reservations.push({
      id: "charging", hubId: "b", parkingBayId: "b1", vehicleType, chargerId: "c", kind: "CHARGING",
      status: "CONFIRMED", startsAt: now - 30 * minute, endsAt: now + 5 * minute, arrivalExpiresAt: null,
      checkedInAt: null, session: { status: "COMPLETED", startedAt: now - 15 * minute, endedAt: now - minute, releasedAt: null }, allocations: [],
    });
    const blocked = simulateMobility(snapshot, baseline, [request("after-reservation", 30)], period);
    expect(blocked.totals).toMatchObject({ servedRequests: 0, shortages: { NO_PARKING: 1 }, parkingOccupiedMs: 2 * hour });
    expect(() => validateMobilityChanges(snapshot, { ...baseline, parking: [{ hubId: "b", delta: -1 }] }))
      .toThrow(SimulationInfeasibleError);
  });

  it("rejects over-capacity vehicle additions and protects linked charger bays", () => {
    const snapshot = network();
    snapshot.chargers.push({ id: "c", hubId: "b", parkingBayId: "b1", status: "AVAILABLE", vehicleType, maxPowerWatts: 1500 });
    expect(() => validateMobilityChanges(snapshot, { ...baseline, vehicles: [{ hubId: "a", vehicleType, delta: 2 }] }))
      .toThrow(SimulationInfeasibleError);
    expect(() => validateMobilityChanges(snapshot, { ...baseline, parking: [{ hubId: "b", delta: -1 }] }))
      .toThrow(SimulationInfeasibleError);
    expect(() => validateMobilityChanges(snapshot, {
      ...baseline, vehicles: [{ hubId: "a", vehicleType, delta: 2 }], parking: [{ hubId: "a", delta: 1 }],
    })).not.toThrow();
  });

  it("tracks service suspension, filters demand scope, and handles empty periods", () => {
    const snapshot = network();
    snapshot.hubs[0].rentalStatus = "SUSPENDED";
    const result = simulateMobility(snapshot, { ...baseline, hubId: "a" }, [request("blocked", 0), request("outside", 0, "b", "a")], period);
    expect(result.timeline).toEqual([{ at: now, totalDemand: 1, servedRequests: 0, unservedRequests: 1 }]);
    expect(result.totals).toMatchObject({ totalDemand: 1, shortages: { SERVICE_UNAVAILABLE: 1 } });
    const empty = simulateMobility({ capturedAt: now, hubs: [], bays: [], vehicles: [], chargers: [], reservations: [], bookings: [], transfers: [], history: [] },
      baseline, [], period);
    expect(empty.totals).toMatchObject({ totalDemand: 0, vehicleCapacityMs: 0, parkingCapacityMs: 0 });
  });
});
