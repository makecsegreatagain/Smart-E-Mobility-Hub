import { describe, expect, it } from "vitest";
import { allocationEnergyKWh, buildChargingPlan, type ChargingDemand, type PowerAllocation } from "../src/domain/charging-planner.js";

const minute = 60_000;
const hour = 60 * minute;
const period = { startsAt: 0, endsAt: hour };

function demand(reservationId: string, overrides: Partial<ChargingDemand> = {}): ChargingDemand {
  return { reservationId, chargerId: `charger-${reservationId}`, parkingBayId: `bay-${reservationId}`, ...period,
    maxPowerWatts: 1_500, priority: 0, ...overrides };
}

describe("deterministic charging allocator", () => {
  it("respects Hub, charger and half-open interval limits under competition", () => {
    const input = [demand("a", { endsAt: 30 * minute }), demand("b")];
    const result = buildChargingPlan(period, 2_000, input, []);
    expect(result.feasible).toBe(true);
    if (!result.feasible) return;
    expect(result.timeline.map(({ powerWatts }) => powerWatts)).toEqual([2_000, 1_500]);
    expect(result.allocations.map(({ reservationId, powerWatts }) => [reservationId, powerWatts]))
      .toEqual([["a", 1_500], ["b", 500], ["b", 1_500]]);
    expect(result.requests.map(({ status, requestedKWh, estimatedCompletionAt }) => [status, requestedKWh, estimatedCompletionAt]))
      .toEqual([["ALLOCATED", null, null], ["PARTIAL", null, null]]);
    expect(buildChargingPlan(period, 2_000, input, [])).toEqual(result);
  });

  it("preserves started allocations, respects priority and never double books a charger or bay", () => {
    const established: PowerAllocation = { ...demand("active", { endsAt: 30 * minute }), powerWatts: 900 };
    const input = [
      demand("active", { locked: true }),
      demand("same-bay", { parkingBayId: established.parkingBayId }),
      demand("same-charger", { chargerId: established.chargerId }),
      demand("priority", { priority: 9 }),
      demand("blocked", { blockedReason: "Chỗ đỗ đang bận." }),
    ];
    const result = buildChargingPlan(period, 2_000, input, [established]);
    expect(result.feasible).toBe(true);
    if (!result.feasible) return;
    expect(result.allocations.find(({ reservationId }) => reservationId === "active")).toMatchObject(established);
    expect(result.allocations.find(({ reservationId }) => reservationId === "priority")).toMatchObject({ powerWatts: 1_100 });
    for (const row of result.allocations.filter(({ reservationId }) => ["same-bay", "same-charger"].includes(reservationId))) {
      expect(row.startsAt).toBe(30 * minute);
    }
    expect(result.requests.find(({ reservationId }) => reservationId === "blocked")).toMatchObject({ status: "PENDING", reason: "Chỗ đỗ đang bận." });
    expect(buildChargingPlan(period, 800, input, [established])).toEqual({ feasible: false });
    expect(buildChargingPlan(period, 2_000, input, [established, { ...established, reservationId: "collision" }])).toEqual({ feasible: false });
    expect(buildChargingPlan(period, 2_000, input, [{ ...established, powerWatts: -900 }])).toEqual({ feasible: false });
  });

  it("integrates watts by the precise overlap with actual time", () => {
    const rows = [
      { ...demand("session", { endsAt: 30 * minute }), powerWatts: 1_500 },
      { ...demand("session", { startsAt: 30 * minute }), powerWatts: 700 },
    ];
    expect(allocationEnergyKWh(rows, { startsAt: 15 * minute, endsAt: 45 * minute })).toBeCloseTo(0.55);
    expect(allocationEnergyKWh(rows, { startsAt: hour, endsAt: hour + minute })).toBe(0);
  });
});
