import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/domain/password.js";
import { metricDifference } from "../src/domain/simulation-comparison.js";
import { lastEventAt, replayThrough } from "../../frontend/src/scenario-playback.js";
import type { ScenarioDraft, ScenarioResult } from "../../frontend/src/scenario-api.js";

const csrf = { "X-CSRF-Protection": "1" };
const base = "/api/operator/simulation";
const migration = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const bike = "ELECTRIC_BICYCLE";
const time = (minutes: number) => new Date(Date.now() + minutes * 60_000);
let directory: string | undefined;
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let user: string;
let operator: string;
let secondOperator: string;

function capture(cookie = operator) {
  return request(app).post(`${base}/snapshots`).set(csrf).set("Cookie", cookie).send({});
}

function run(snapshotId: string, scenario: object, cookie = operator, endpoint: "run" | "validate" = "run") {
  return request(app).post(`${base}/${endpoint}`).set(csrf).set("Cookie", cookie).send({ snapshotId, scenario });
}

async function takeSnapshot() {
  return (await capture().expect(201)).body.data;
}

function scenarioPost(id: string, action: "draft" | "run", body: object, cookie = operator) {
  return request(app).post(`${base}/snapshots/${id}/${action}`).set(csrf).set("Cookie", cookie).send(body);
}

async function draftOf(id: string, settings = {}): Promise<ScenarioDraft> {
  return (await scenarioPost(id, "draft", settings).expect(200)).body.data;
}

const demand = (at: number, id: string, overrides = {}) => ({
  id, at, pickupHubId: "origin", returnHubId: "destination", vehicleType: bike, durationMinutes: 4, source: "MANUAL", ...overrides,
});

async function databaseDigest() {
  return prisma.$transaction(async (database) => {
    const tables = await database.$queryRaw<{ name: string; sql: string }[]>
      `SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`;
    const hash = createHash("sha256");
    for (const table of tables) {
      if (!/^[A-Za-z0-9_]+$/.test(table.name)) throw new Error("Unexpected SQLite table name in this test fixture.");
      const rows = await database.$queryRawUnsafe(`SELECT * FROM "${table.name}" ORDER BY rowid`);
      hash.update(JSON.stringify({ table, rows }, (_key, value) => typeof value === "bigint" ? value.toString() : value));
    }
    return { tables: tables.map(({ name }) => name), digest: hash.digest("hex") };
  });
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-simulation-"));
  const url = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [migration], { env: { ...process.env, DATABASE_URL: url } });
  prisma = new PrismaClient({ datasourceUrl: url });
  app = createApp(prisma);
  const password = randomBytes(18).toString("hex");
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { id: "operator", email: "operator@example.test", role: "OPERATOR", displayName: "Operator", passwordHash },
    { id: "operator-two", email: "operator-two@example.test", role: "OPERATOR", displayName: "Second", passwordHash },
    { id: "member", email: "member@example.test", role: "USER", displayName: "Member", passwordHash },
  ] });
  [user, operator, secondOperator] = await Promise.all(["member", "operator", "operator-two"].map(async (account) => {
    const response = await request(app).post("/api/auth/login").set(csrf).send({ email: `${account}@example.test`, password }).expect(200);
    return (response.headers["set-cookie"] as string[])[0].split(";", 1)[0];
  }));
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.chargingAllocation.deleteMany(), prisma.chargingSession.deleteMany(), prisma.vehicleTransfer.deleteMany(),
    prisma.paymentTransaction.deleteMany(), prisma.paymentCharge.deleteMany(), prisma.facilityReservation.deleteMany(),
    prisma.rental.deleteMany(), prisma.booking.deleteMany(), prisma.vehicle.deleteMany(), prisma.charger.deleteMany(),
    prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
  ]);
  await prisma.hub.createMany({ data: [
    { id: "origin", slug: "origin", name: "Hub nguồn", address: "Nội khu", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.80 },
    { id: "destination", slug: "destination", name: "Hub đích", address: "Nội khu", kind: "METRO", latitude: 10.87, longitude: 106.82 },
  ] });
  await prisma.parkingBay.createMany({ data: [
    { id: "source-1", hubId: "origin", code: "P1" },
    { id: "source-2", hubId: "origin", code: "P2" },
    { id: "arrival", hubId: "destination", code: "P1" },
    { id: "charge-bay", hubId: "destination", code: "P2" },
  ] });
  await prisma.vehicle.createMany({ data: [
    { id: "ev", code: "EV-1", type: bike, status: "AVAILABLE", hubId: "origin", batteryLevel: 100 },
    { id: "motor", code: "EV-2", type: "ELECTRIC_MOTORCYCLE", status: "AVAILABLE", hubId: "destination", batteryLevel: 100 },
  ] });
  await prisma.charger.create({
    data: { id: "charger", hubId: "destination", parkingBayId: "charge-bay", code: "C1", vehicleType: bike },
  });
});

afterAll(async () => {
  await prisma?.$disconnect();
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Operator What-if API", () => {
  it("keeps an owned snapshot after 30 minutes and removes it only on replacement or deletion", async () => {
    const snapshot = await takeSnapshot();
    try {
      vi.spyOn(Date, "now").mockReturnValue(Date.parse(snapshot.staleAt) + 1);
      await request(app).get(`${base}/snapshots/${snapshot.id}`).set("Cookie", operator).expect(200);
      const draft = await draftOf(snapshot.id);
      await scenarioPost(snapshot.id, "run", { settings: draft.settings, demands: [] }).expect(200);
    } finally {
      vi.restoreAllMocks();
    }
    const next = await takeSnapshot();
    await request(app).get(`${base}/snapshots/${snapshot.id}`).set("Cookie", operator).expect(404);
    expect((await request(app).get(`${base}/snapshots/latest`).set("Cookie", operator).expect(200)).body.data.id).toBe(next.id);
    await request(app).delete(`${base}/snapshots/${next.id}`).set(csrf).set("Cookie", secondOperator).expect(404);
    await request(app).delete(`${base}/snapshots/${next.id}`).set(csrf).set("Cookie", operator).expect(204);
    expect((await request(app).get(`${base}/snapshots/latest`).set("Cookie", operator).expect(200)).body.data).toBeNull();
  });

  it("protects configuration, snapshot ownership, CSRF, validation, and execution", async () => {
    await request(app).get(`${base}/config`).expect(401);
    await request(app).get(`${base}/config`).set("Cookie", user).expect(403);
    const { body } = await request(app).get(`${base}/config`).set("Cookie", operator).expect(200);
    expect(body.data.defaults).toMatchObject({ durationHours: 12, seed: 2026, syntheticRequestsPerHour: 2 });
    await capture(user).expect(403);
    await request(app).post(`${base}/snapshots`).set("Cookie", operator).send({}).expect(403);
    const snapshot = await takeSnapshot();
    await request(app).get(`${base}/snapshots/${snapshot.id}`).set("Cookie", operator).expect(200);
    await request(app).get(`${base}/snapshots/${snapshot.id}`).set("Cookie", secondOperator).expect(404);
    await run(snapshot.id, {}, user).expect(403);
    await run(snapshot.id, {}, secondOperator).expect(404);
    await scenarioPost(snapshot.id, "draft", {}, secondOperator).expect(404);
    await scenarioPost(snapshot.id, "run", {}, user).expect(403);
  });

  it("generates an editable 60-minute draft deterministically, with read-only confirmed bookings and no run or database writes", async () => {
    await prisma.booking.create({ data: {
      id: "fixed-booking", userId: "member", vehicleId: "ev", pickupHubId: "origin", returnHubId: "destination",
      returnBayId: "arrival", startsAt: time(20), endsAt: time(48), pickupExpiresAt: time(30),
      idempotencyKey: "fixed", requestFingerprint: "fixture",
    } });
    const before = await databaseDigest();
    const snapshot = await takeSnapshot();
    const draft = await draftOf(snapshot.id);
    expect(draft.settings).toMatchObject({ horizonMinutes: 60, intensity: "NORMAL", seed: 2026 });
    expect(draft.existing).toMatchObject([{ id: "fixed-booking", pickupHubId: "origin", returnHubId: "destination", source: "EXISTING_BOOKING", status: "CONFIRMED" }]);
    expect(draft).not.toHaveProperty("events");
    expect(draft.demands).toHaveLength(4);
    expect(draft.demands.every((row) => row.source === "GENERATED" && row.pickupHubId !== row.returnHubId)).toBe(true);
    expect(await draftOf(snapshot.id)).toEqual(draft);
    expect((await draftOf(snapshot.id, { seed: 4 })).demands).not.toEqual(draft.demands);
    expect((await draftOf(snapshot.id, { horizonMinutes: 120, intensity: "HIGH" })).demands).toHaveLength(24);
    expect(await databaseDigest()).toEqual(before);
  });

  it("executes the frozen edited list, replays exact departures and arrivals, and leaves SQLite intact", async () => {
    await prisma.vehicle.update({ where: { id: "ev" }, data: { parkingBayId: "source-1" } });
    await prisma.parkingBay.update({ where: { id: "source-1" }, data: { status: "OCCUPIED" } });
    const snapshot = await takeSnapshot();
    const draft = await draftOf(snapshot.id);
    const { startsAt, endsAt } = draft.period;
    const edit = demand(startsAt + 60_000, draft.demands[0].id, { durationMinutes: 9, source: "GENERATED" });
    const simultaneous = demand(edit.at, "manual-a");
    const late = demand(endsAt - 60_000, "manual-late", { pickupHubId: "destination", returnHubId: "origin", vehicleType: "ELECTRIC_MOTORCYCLE", durationMinutes: 8 });
    const payload = { settings: draft.settings, demands: [edit, simultaneous, late] };
    const before = await databaseDigest();
    const result: ScenarioResult = (await scenarioPost(snapshot.id, "run", payload).expect(200)).body.data;
    expect(result.snapshotId).toBe(snapshot.id);
    expect(result.totals).toMatchObject({ demands: 3, generated: 1, manual: 2, successful: 1, rejected: 1, inTransit: 1, incidents: 1 });
    expect(result.events.every((event, index) => event.sequence === index && event.at >= (result.events[index - 1]?.at ?? startsAt))).toBe(true);
    expect(result.events.filter(({ type }) => type === "TRIP_REQUEST").map(({ demandId }) => demandId)).toEqual([edit.id, simultaneous.id, late.id]);
    expect(result.events.at(-1)?.type).toBe("SIMULATION_END");
    const leaving = result.events.find(({ type }) => type === "TRIP_DEPARTURE")!;
    const arriving = result.events.find(({ type }) => type === "TRIP_ARRIVAL")!;
    expect(arriving.at - leaving.at).toBe(9 * 60_000);
    expect(replayThrough(result, leaving.sequence).hubs).toContainEqual(expect.objectContaining({ hubId: "origin", availableVehicles: 0, parkingOccupied: 0 }));
    expect(replayThrough(result, lastEventAt(result.events, arriving.at)).hubs).toContainEqual(expect.objectContaining({ hubId: "destination", availableVehicles: 2, parkingOccupied: 1 }));
    for (const event of result.events) {
      const frame = replayThrough(result, event.sequence);
      expect(frame.hubs.reduce((sum, hub) => sum + hub.totalVehicles, frame.inTransit.length)).toBe(snapshot.counts.vehicles);
      expect(new Set(frame.inTransit.map(({ vehicleId }) => vehicleId)).size).toBe(frame.inTransit.length);
      expect(frame.hubs.every((hub) => hub.availableVehicles >= 0 && hub.parkingOccupied <= hub.parkingCapacity)).toBe(true);
    }
    expect(replayThrough(result, -1)).toEqual(result.initial);
    expect((await scenarioPost(snapshot.id, "run", { ...payload, demands: payload.demands.slice().reverse() }).expect(200)).body.data).toEqual(result);
    expect((await scenarioPost(snapshot.id, "run", { ...payload, demands: [late] }).expect(200)).body.data.version).not.toBe(result.version);
    expect(await databaseDigest()).toEqual(before);
  });

  it.each([
    ["same Hub", { returnHubId: "origin" }, 422], ["missing Hub", { returnHubId: "unknown" }, 422],
    ["nonpositive duration", { durationMinutes: 0 }, 400], ["invalid timestamp", { at: "tomorrow" }, 400],
    ["read-only source", { source: "EXISTING_BOOKING" }, 400],
  ])("rejects an edited demand with %s", async (_label, patch, responseStatus) => {
    const snapshot = await takeSnapshot();
    const { settings, period } = await draftOf(snapshot.id);
    await scenarioPost(snapshot.id, "run", { settings, demands: [demand(period.startsAt, "manual-1", patch)] }).expect(responseStatus);
  });

  it("rejects departures at the exclusive horizon and unknown transfer vehicle IDs", async () => {
    const snapshot = await takeSnapshot();
    const { settings, period } = await draftOf(snapshot.id, { horizonMinutes: 30 });
    await scenarioPost(snapshot.id, "run", { settings, demands: [demand(period.endsAt, "end")] }).expect(422);
    const late = await scenarioPost(snapshot.id, "run", { settings, demands: [], transfers: [{
      id: "late-transfer", at: period.endsAt, pickupHubId: "origin", returnHubId: "destination", vehicleId: "ev", durationMinutes: 5,
    }] }).expect(422);
    expect(late.body.error.message).toContain("Lượt điều chuyển late-transfer cần chỉnh sửa. Giờ đi nằm ngoài kỳ mô phỏng");
    await scenarioPost(snapshot.id, "run", { settings, demands: [], transfers: [{ id: "transfer-1", at: period.startsAt,
      pickupHubId: "origin", returnHubId: "destination", vehicleId: "missing", durationMinutes: 5 }] }).expect(422);
  });

  it("logs simulated transfers separately from rental totals and never creates a real transfer", async () => {
    const snapshot = await takeSnapshot();
    const { settings, period } = await draftOf(snapshot.id);
    const before = await databaseDigest();
    const run: ScenarioResult = (await scenarioPost(snapshot.id, "run", { settings, demands: [], transfers: [{
      id: "move-test", at: period.startsAt, pickupHubId: "origin", returnHubId: "destination", vehicleId: "ev", durationMinutes: 5,
    }] }).expect(200)).body.data;
    expect(run.totals.demands).toBe(0);
    expect(run.transferOutcomes).toMatchObject([{ id: "move-test", status: "ARRIVED" }]);
    expect(run.events.map(({ type }) => type)).toEqual(["TRANSFER_DEPARTURE", "TRANSFER_ARRIVAL", "SIMULATION_END"]);
    expect(replayThrough(run, 0).inTransit).toMatchObject([{ id: "move-test", vehicleId: "ev", kind: "TRANSFER" }]);
    expect(await databaseDigest()).toEqual(before);
  });

  it("completes a mixed run and explains refused transfers without changing their operational vehicles", async () => {
    await prisma.vehicle.update({ where: { id: "motor" }, data: { batteryLevel: 18 } });
    const snapshot = await takeSnapshot();
    const { settings, period } = await draftOf(snapshot.id);
    const start = period.startsAt + 60_000;
    const move = { pickupHubId: "origin", returnHubId: "destination", vehicleId: "ev", at: start, durationMinutes: 5 };
    const before = await databaseDigest();
    const run: ScenarioResult = (await scenarioPost(snapshot.id, "run", {
      settings, demands: [], transfers: [
        { ...move, id: "first-leg" },
        { ...move, id: "wrong-source", at: start + 6 * 60_000 },
        { ...move, id: "low-battery", vehicleId: "motor", pickupHubId: "destination", returnHubId: "origin" },
      ],
    }).expect(200)).body.data;
    expect(run.transferOutcomes).toMatchObject([
      { id: "first-leg", status: "ARRIVED" },
      { id: "low-battery", status: "REJECTED", reason: expect.stringContaining("Pin xe thấp") },
      { id: "wrong-source", status: "REJECTED", reason: expect.stringContaining("Xe không ở Hub nguồn") },
    ]);
    expect(run.events.at(-1)?.type).toBe("SIMULATION_END");
    expect(await databaseDigest()).toEqual(before);
  });

  it("replays a powered charge as a port and a linked bay, and reports a charger without power separately", async () => {
    await prisma.hub.update({ where: { id: "destination" }, data: { chargingMaxWatts: 800 } });
    await prisma.charger.create({ data: { id: "priority-charger", hubId: "destination", parkingBayId: "arrival", code: "C2", vehicleType: bike } });
    const startsAt = time(3);
    const endsAt = time(16);
    await prisma.facilityReservation.createMany({ data: [
      { id: "a-charge", chargerId: "charger", parkingBayId: "charge-bay" },
      { id: "b-charge", chargerId: "priority-charger", parkingBayId: "arrival" },
    ].map((row) => ({ ...row, userId: "member", kind: "CHARGING", vehicleType: bike, hubId: "destination", startsAt, endsAt,
      idempotencyKey: row.id, requestFingerprint: "fixture" })) });
    const snapshot = await takeSnapshot();
    const { settings, period } = await draftOf(snapshot.id);
    const run: ScenarioResult = (await scenarioPost(snapshot.id, "run", {
      settings, demands: [demand(startsAt.getTime() + 60_000, "parking-full")],
    }).expect(200)).body.data;
    expect(run.events.filter(({ type }) => type === "CHARGER_CAPACITY_CONFLICT")).toMatchObject([
      { demandId: "a-charge", result: "RECORDED" }, { demandId: "b-charge", result: "REJECTED" },
    ]);
    expect(run.events).toContainEqual(expect.objectContaining({ type: "NO_PARKING_CAPACITY", demandId: "parking-full", result: "REJECTED" }));
    const resources = (at: number) => replayThrough(run, lastEventAt(run.events, at)).hubs.find(({ hubId }) => hubId === "destination");
    expect(resources(period.startsAt)).toMatchObject({ parkingOccupied: 0, parkingCapacity: 2, chargingOccupied: 0, chargingCapacity: 2 });
    expect(resources(startsAt.getTime())).toMatchObject({ parkingOccupied: 1, chargingOccupied: 1 });
    expect(resources(endsAt.getTime())).toMatchObject({ parkingOccupied: 0, chargingOccupied: 0 });
  });

  it("recommends only feasible vehicles after shortage events and respects a held arrival bay", async () => {
    await prisma.vehicle.create({ data: { id: "spare", hubId: "destination", code: "M-2", type: "ELECTRIC_MOTORCYCLE", batteryLevel: 92 } });
    await prisma.vehicle.create({ data: { id: "held", hubId: "destination", code: "M-3", type: "ELECTRIC_MOTORCYCLE", batteryLevel: 99 } });
    await prisma.booking.create({ data: { id: "future", userId: "member", vehicleId: "held", pickupHubId: "destination", returnHubId: "origin",
      returnBayId: "source-2", startsAt: time(70), endsAt: time(90), pickupExpiresAt: time(75), idempotencyKey: "future", requestFingerprint: "future" } });
    const snapshot = await takeSnapshot();
    const { settings, period } = await draftOf(snapshot.id);
    const demandRows = [1, 4].map((minute) => demand(period.startsAt + minute * 60_000, `shortage-${minute}`, { vehicleType: "ELECTRIC_MOTORCYCLE" }));
    const run: ScenarioResult = (await scenarioPost(snapshot.id, "run", { settings, demands: demandRows }).expect(200)).body.data;
    expect(run.recommendations.items).toMatchObject([{ sourceHubId: "destination", destinationHubId: "origin", vehicleIds: ["motor"],
      departAt: period.endsAt, availableAfter: 1 }]);
    await prisma.parkingBay.update({ where: { id: "source-1" }, data: { status: "UNAVAILABLE" } });
    const closed = await takeSnapshot();
    const changed = (await scenarioPost(closed.id, "run", { settings, demands: [demand(Date.parse(closed.capturedAt), "new-shortage", { vehicleType: "ELECTRIC_MOTORCYCLE" })] }).expect(200)).body.data;
    expect(changed.recommendations).toMatchObject({ items: [], emptyReason: expect.stringContaining("chỗ đỗ") });
  });

  it("generates positive and changed demand from one seeded snapshot and returns a reproducible run", async () => {
    const snapshot = await takeSnapshot();
    expect(snapshot.counts).toMatchObject({ hubs: 2, vehicles: 2, parkingBays: 4, chargers: 1 });
    expect(snapshot.vehicleSupply).toContainEqual({ hubId: "origin", vehicleType: bike, total: 1, available: 1 });
    const parameters = { durationHours: 2, seed: 27, syntheticRequestsPerHour: 4 };
    const ready = (await run(snapshot.id, parameters, operator, "validate").expect(200)).body.data;
    expect(ready.valid).toBe(true);
    const result = (await run(snapshot.id, parameters).expect(200)).body.data;
    expect(result.baseline).toEqual(result.scenario);
    expect(result.demand).toMatchObject({ kind: "SYNTHETIC", historicalSamples: 0 });
    expect(result.baseline.totalDemand).toBeGreaterThan(0);
    expect(result.baseline.servedRequests + result.baseline.unservedRequests).toBe(result.baseline.totalDemand);
    const scenario = { ...parameters, demand: { percent: 50 } };
    const changed = (await run(snapshot.id, scenario).expect(200)).body.data;
    expect(changed.baseline).toEqual(result.baseline);
    expect(changed.scenario.totalDemand).toBeGreaterThan(result.baseline.totalDemand);
    expect((await run(snapshot.id, scenario).expect(200)).body.data).toEqual(changed);
    for (const metrics of [changed.baseline, changed.scenario, ...changed.hubs.map(({ scenario }: { scenario: object }) => scenario)]) {
      for (const key of ["successRate", "parkingUtilizationPercent", "vehicleUtilizationPercent", "chargerUtilizationPercent"]) {
        const value = metrics[key];
        if (value === null) continue;
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
    }
  });

  it("reports no demand with a null rate or travel duration and validates infeasible settings", async () => {
    const snapshot = await takeSnapshot();
    const { body } = await run(snapshot.id, { syntheticRequestsPerHour: 0 }).expect(200);
    expect(body.data.baseline).toMatchObject({ totalDemand: 0, servedRequests: 0, unservedRequests: 0, successRate: null, averageTravelMinutes: null });
    expect(body.data.changes.successRate).toEqual({ absolute: null, relativePercent: null, percentagePoints: null });
    await run(snapshot.id, { durationHours: 49 }).expect(400);
    await run(snapshot.id, { charging: [{ hubId: "origin", hubPowerKw: -1 }] }).expect(400);
    await run(snapshot.id, { parking: [{ hubId: "destination", delta: -10 }] }).expect(422);
    await run(snapshot.id, { vehicles: [{ hubId: "origin", vehicleType: bike, delta: -10 }] }).expect(422);
    await run(snapshot.id, { speed: [{ vehicleType: bike, percent: -100 }] }).expect(400);
    await run(snapshot.id, { hubId: "missing" }).expect(400);
  });

  it("keeps all operational tables unchanged across capture, validation and repeated comparisons", async () => {
    await prisma.facilityReservation.create({ data: {
      id: "charge", userId: "member", kind: "CHARGING", vehicleType: bike, hubId: "destination",
      chargerId: "charger", parkingBayId: "charge-bay", startsAt: time(5), endsAt: time(80),
      idempotencyKey: "charge", requestFingerprint: "charge",
    } });
    await prisma.booking.create({ data: {
      id: "confirmed", userId: "member", vehicleId: "ev", pickupHubId: "origin", returnHubId: "destination",
      returnBayId: "arrival", startsAt: time(20), endsAt: time(65), pickupExpiresAt: time(40),
      idempotencyKey: "booking", requestFingerprint: "booking",
    } });
    const before = await databaseDigest();
    expect(before.tables).toEqual(expect.arrayContaining([
      "Vehicle", "Hub", "Booking", "Rental", "ParkingBay", "Charger", "FacilityReservation", "ChargingAllocation",
      "ChargingSession", "VehicleTransfer", "PaymentCharge", "Incident", "ServiceNotice", "Notification",
    ]));
    const snapshot = await takeSnapshot();
    expect(snapshot.counts).toMatchObject({ bookingCommitments: 1, facilityCommitments: 1 });
    const parameters = { durationHours: 2, parking: [{ hubId: "origin", delta: 1 }], charging: [{ hubId: "destination", hubPowerKw: 0.5 }] };
    await run(snapshot.id, parameters, operator, "validate").expect(200);
    const first = (await run(snapshot.id, parameters).expect(200)).body.data;
    expect(first.baseline.estimatedChargingEnergyKWh).toBeGreaterThan(first.scenario.estimatedChargingEnergyKWh);
    const impacted = first.hubs.find(({ hubId }: { hubId: string }) => hubId === "destination");
    expect(impacted.resources.scenario.peakChargingWatts).toBeLessThanOrEqual(500);
    expect(first.recommendations).toContainEqual(expect.objectContaining({ hubId: "destination", reason: expect.stringContaining("500") }));
    expect((await run(snapshot.id, parameters).expect(200)).body.data).toEqual(first);
    await run(snapshot.id, { vehicles: [{ hubId: "origin", vehicleType: bike, delta: -1 }] }).expect(422);
    expect(await databaseDigest()).toEqual(before);
    expect(await prisma.$queryRawUnsafe("PRAGMA foreign_key_check")).toEqual([]);
  });

  it("uses a pinned operational state for reruns and a fresh state when recaptured", async () => {
    const snapshot = await takeSnapshot();
    const params = { durationHours: 1, seed: 7, syntheticRequestsPerHour: 6, hubId: "origin" };
    const fresh = (await run(snapshot.id, params).expect(200)).body.data;
    await prisma.hub.update({ where: { id: "origin" }, data: { rentalStatus: "SUSPENDED" } });
    expect((await run(snapshot.id, params).expect(200)).body.data).toEqual(fresh);
    const newSnapshot = await takeSnapshot();
    const closed = (await run(newSnapshot.id, params).expect(200)).body.data;
    const origin = closed.hubs.find(({ hubId }: { hubId: string }) => hubId === "origin");
    expect(closed.baseline.totalDemand).toBeGreaterThan(0);
    expect(closed.baseline.servedRequests).toBe(0);
    expect(origin.baselineShortages.SERVICE_UNAVAILABLE).toBe(closed.baseline.totalDemand);
  });
});

it("calculates absolute, relative and percentage-point changes independently", () => {
  const before = {
    totalDemand: 100, servedRequests: 80, unservedRequests: 20, successRate: 80, averageTravelMinutes: 4,
    vehicleUtilizationPercent: 60, parkingUtilizationPercent: 50, chargerUtilizationPercent: null,
    estimatedChargingEnergyKWh: 0, chargingRequests: 0, chargingUnallocated: 0, chargingLimited: 0,
  };
  const changes = metricDifference(before, { ...before, servedRequests: 90, successRate: 90, estimatedChargingEnergyKWh: 1 });
  expect(changes.successRate).toEqual({ absolute: 10, relativePercent: 12.5, percentagePoints: 10 });
  expect(changes.servedRequests).toEqual({ absolute: 10, relativePercent: 12.5, percentagePoints: null });
  expect(changes.estimatedChargingEnergyKWh).toEqual({ absolute: 1, relativePercent: null, percentagePoints: null });
});
