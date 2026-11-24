import { describe, expect, it } from "vitest";
import { simulateCharging, validateChargingChanges } from "../src/domain/simulation-charging.js";
import { generateSimulationDemand } from "../src/domain/simulation-demand.js";
import {
  SimulationInfeasibleError, type SimulationReservation, type SimulationScenario, type SimulationSnapshot,
} from "../src/domain/simulation-types.js";

const hour = 3_600_000;
const day = 24 * hour;
const now = Date.UTC(2025, 0, 29, 1); // 08:00 in Vietnam.
const period = { startsAt: now, endsAt: now + hour };
const bicycle = "ELECTRIC_BICYCLE";
const base: SimulationScenario = { durationHours: 1, seed: 42, syntheticRequestsPerHour: 8,
  vehicles: [], speed: [], parking: [], charging: [] };

function snapshot(): SimulationSnapshot {
  return {
    capturedAt: now,
    hubs: [
      { id: "origin", name: "Origin", latitude: 10.88, longitude: 106.80, rentalStatus: "AVAILABLE", parkingStatus: "AVAILABLE",
        chargingStatus: "AVAILABLE", chargingMaxWatts: 2000 },
      { id: "destination", name: "Destination", latitude: 10.88, longitude: 106.81, rentalStatus: "AVAILABLE", parkingStatus: "AVAILABLE",
        chargingStatus: "AVAILABLE", chargingMaxWatts: 2000 },
    ],
    vehicles: [], bookings: [], transfers: [], reservations: [], history: [],
    bays: Array.from({ length: 3 }, (_, index) => ({ id: `bay-${index}`, hubId: "origin", status: "AVAILABLE" })),
    chargers: Array.from({ length: 3 }, (_, index) => ({
      id: `charger-${index}`, hubId: "origin", parkingBayId: `bay-${index}`,
      vehicleType: bicycle, status: "AVAILABLE", maxPowerWatts: 1500,
    })),
  };
}

function charge(index: number, overrides: Partial<SimulationReservation> = {}): SimulationReservation {
  return {
    id: `charge-${index}`, hubId: "origin", kind: "CHARGING", status: "CONFIRMED", startsAt: now,
    endsAt: now + hour, vehicleType: bicycle, parkingBayId: `bay-${index}`, chargerId: `charger-${index}`,
    checkedInAt: null, arrivalExpiresAt: null, session: null, allocations: [],
    ...overrides,
  };
}

function originCharging(state: SimulationSnapshot, scenario: SimulationScenario = base) {
  return simulateCharging(state, scenario, period).hubs.find(({ hubId }) => hubId === "origin")!;
}

describe("seeded simulation demand", () => {
  it("uses observed origin/destination, type, local hour and rates with enough historical records", () => {
    const state = snapshot();
    state.history = Array.from({ length: 28 }, (_, index) => ({
      at: now - (index + 1) * day, pickupHubId: "origin", returnHubId: "destination", vehicleType: bicycle,
    }));
    state.history.push({ at: now - 29 * day, pickupHubId: "origin", returnHubId: "destination", vehicleType: "ELECTRIC_MOTORCYCLE" });
    state.history.push({ at: now - day, pickupHubId: "origin", returnHubId: "origin", vehicleType: bicycle });

    const result = generateSimulationDemand(state, { ...base, hubId: "origin" }, period);
    expect(result).toMatchObject({ source: "HISTORICAL", historicalSamples: 28, baseline: [
      { pickupHubId: "origin", returnHubId: "destination", vehicleType: bicycle },
    ] });
    expect(result.scenario).toEqual(result.baseline);
    expect(result.baseline[0].at).toBeGreaterThanOrEqual(now);
    expect(result.baseline[0].at).toBeLessThan(now + hour);
    expect(generateSimulationDemand(state, base, { startsAt: now + hour, endsAt: now + 2 * hour }).baseline).toEqual([]);
  });

  it("uses synthetic arrivals with too little history and reproduces arrivals with the same seed", () => {
    const state = snapshot();
    state.history = [{ at: now - day, pickupHubId: "origin", returnHubId: "destination", vehicleType: bicycle }];
    const result = generateSimulationDemand(state, { ...base, hubId: "origin" }, period);
    expect(result.source).toBe("SYNTHETIC");
    expect(result.historicalSamples).toBe(1);
    expect(result.baseline).toHaveLength(8);
    expect(result.baseline.every((event) => event.pickupHubId === "origin" && event.returnHubId === "destination")).toBe(true);
    expect(generateSimulationDemand(state, { ...base, hubId: "origin" }, period)).toEqual(result);
    expect(generateSimulationDemand(state, { ...base, hubId: "origin", seed: 43 }, period).baseline).not.toEqual(result.baseline);
  });

  it("adds events and retains the baseline arrivals when demand rises in one Hub's peak hour", () => {
    const state = snapshot();
    const result = generateSimulationDemand(state, {
      ...base, demand: { hubId: "origin", percent: 50, peak: { startHour: 8, endHour: 9 } },
    }, { startsAt: now, endsAt: now + 2 * hour });
    expect(result.baseline).toHaveLength(32);
    expect(result.scenario).toHaveLength(36);
    expect(result.scenario).toEqual(expect.arrayContaining(result.baseline));
    const extra = result.scenario.filter(({ id }) => id.startsWith("extra:"));
    expect(extra).toHaveLength(4);
    expect(extra.every((event) => event.pickupHubId === "origin" && event.at >= now && event.at < now + hour)).toBe(true);
  });

  it("thins existing events at -100%, permits zero demand and rejects unbounded runs", () => {
    const state = snapshot();
    const result = generateSimulationDemand(state, { ...base, demand: { hubId: "origin", percent: -100 } }, period);
    expect(result.scenario).toEqual(result.baseline.filter(({ pickupHubId }) => pickupHubId !== "origin"));
    expect(generateSimulationDemand(state, { ...base, syntheticRequestsPerHour: 0 }, period).baseline).toEqual([]);
    expect(() => generateSimulationDemand(state, { ...base, syntheticRequestsPerHour: 4097 }, period)).toThrow(SimulationInfeasibleError);
  });
});

describe("isolated charging simulation", () => {
  it("allocates competing chargers under both caps and preserves the same snapshot", () => {
    const state = snapshot();
    state.reservations = [charge(0), charge(1)];
    const before = structuredClone(state);
    expect(originCharging(state)).toMatchObject({ requests: 2, unallocated: 0, limited: 1, energyKWh: 2,
      chargerBusyMs: 2 * hour, chargerCapacityMs: 3 * hour, hubMaxWatts: 2000, peakWatts: 2000 });
    expect(originCharging(state, { ...base, charging: [{ hubId: "origin", hubPowerKw: 1.2 }] }))
      .toMatchObject({ requests: 2, unallocated: 1, limited: 1, energyKWh: 1.2, chargerBusyMs: hour,
        peakWatts: 1200, hubMaxWatts: 1200 });
    expect(originCharging(state, { ...base, charging: [{ hubId: "origin", chargerPowerKw: 0.75 }] }))
      .toMatchObject({ unallocated: 0, limited: 2, energyKWh: 1.5, peakWatts: 1500 });
    expect(state).toEqual(before);
  });

  it("rejects negative and sub-watt caps or outages of committed chargers", () => {
    const state = snapshot();
    state.reservations = [charge(0), charge(1)];
    for (const change of [{ hubPowerKw: -1 }, { chargerPowerKw: 0.0001 }, { disabledChargers: 2 }]) {
      expect(() => validateChargingChanges(state, { ...base, charging: [{ hubId: "origin", ...change }] }, period))
        .toThrow(SimulationInfeasibleError);
    }
    expect(originCharging(state, { ...base, charging: [{ hubId: "origin", disabledChargers: 1 }] }))
      .toMatchObject({ chargerCapacityMs: 2 * hour, energyKWh: 2 });
  });

  it("blocks physical occupancy, rental holds and unavailable or suspended chargers/services", () => {
    const state = snapshot();
    state.reservations = [charge(0), charge(1), charge(2)];
    state.bays[0].status = "OCCUPIED";
    state.bookings = [{
      id: "rental", status: "ACTIVE", pickupHubId: "destination", returnHubId: "origin", returnBayId: "bay-1",
      vehicleId: "vehicle", actualStartAt: now - 10_000, startsAt: now - 10_000, endsAt: now + hour,
      pickupExpiresAt: now,
    }];
    state.chargers[2].status = "UNAVAILABLE";
    expect(originCharging(state)).toMatchObject({ requests: 3, unallocated: 3, energyKWh: 0, peakWatts: 0 });
    const fresh = snapshot();
    fresh.hubs[0].chargingStatus = "SUSPENDED";
    fresh.reservations = [charge(0)];
    expect(originCharging(fresh)).toMatchObject({ requests: 1, unallocated: 1, energyKWh: 0 });
  });

  it("protects a started session and preserves its allocated power under scenarios", () => {
    const state = snapshot();
    state.chargers[0].status = "IN_USE";
    state.bays[0].status = "OCCUPIED";
    state.reservations = [
      charge(0, { startsAt: now - hour, session: { status: "CHARGING", startedAt: now - hour, endedAt: null, releasedAt: null },
        allocations: [{ startsAt: now - hour, endsAt: now + hour, powerWatts: 1250 }] }),
      charge(1),
    ];
    expect(originCharging(state)).toMatchObject({ requests: 2, limited: 2, energyKWh: 2, peakWatts: 2000 });
    expect(originCharging(state, { ...base, charging: [{ hubId: "origin", hubPowerKw: 1.25 }] }))
      .toMatchObject({ requests: 2, unallocated: 1, energyKWh: 1.25, peakWatts: 1250 });
    expect(() => validateChargingChanges(state, { ...base, charging: [{ hubId: "origin", hubPowerKw: 1.2 }] }, period))
      .toThrow(SimulationInfeasibleError);
    expect(() => validateChargingChanges(state, { ...base, charging: [{ hubId: "origin", chargerPowerKw: 1.2 }] }, period))
      .toThrow(SimulationInfeasibleError);
  });

  it("respects half-open appointments and leaves overdue unreleased charging occupancy intact", () => {
    const state = snapshot();
    state.reservations = [
      charge(0, { endsAt: now + hour / 2 }),
      charge(1, { startsAt: now + hour / 2, chargerId: "charger-0", parkingBayId: "bay-0" }),
    ];
    expect(originCharging(state)).toMatchObject({ requests: 2, unallocated: 0, energyKWh: 1.5, chargerBusyMs: hour });
    state.reservations[0] = charge(0, { startsAt: now - hour, endsAt: now, session: {
      status: "COMPLETED", startedAt: now - hour, endedAt: now, releasedAt: null,
    } });
    expect(originCharging(state)).toMatchObject({ requests: 1, unallocated: 1, energyKWh: 0 });
  });
});
