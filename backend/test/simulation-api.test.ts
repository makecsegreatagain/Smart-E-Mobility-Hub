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
  it("expires a snapshot at the exact expiry boundary", async () => {
    const snapshot = await takeSnapshot();
    try {
      vi.spyOn(Date, "now").mockReturnValue(Date.parse(snapshot.expiresAt) - 1);
      await request(app).get(`${base}/snapshots/${snapshot.id}`).set("Cookie", operator).expect(200);
      vi.spyOn(Date, "now").mockReturnValue(Date.parse(snapshot.expiresAt));
      await run(snapshot.id, {}, operator, "validate").expect(404);
      await run(snapshot.id, {}).expect(404);
    } finally {
      vi.restoreAllMocks();
    }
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
