import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/domain/password.js";

const csrf = { "X-CSRF-Protection": "1" };
const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const password = randomUUID();
const minutes = (offset: number) => new Date(Date.now() + offset * 60_000);
const base = "/api/operator/charging";
const kind = "ELECTRIC_BICYCLE";

let directory: string | undefined;
let prisma: PrismaClient;
let peer: PrismaClient;
let app: ReturnType<typeof createApp>;
let peerApp: ReturnType<typeof createApp>;
let operator: string;
let owner: string;
let other: string;

type RouteAction = "start" | "stop" | "interrupt" | "release";

function period(start = 10, end = 70) {
  return { hubId: "hub", startsAt: minutes(start).toISOString(), endsAt: minutes(end).toISOString() };
}

function preview(input: object, session = operator) {
  return request(app).post(`${base}/plan/preview`).set(csrf).set("Cookie", session).send(input);
}

function save(input: object, application = app) {
  return request(application).post(`${base}/plan`).set(csrf).set("Cookie", operator).send(input);
}

function action(reservationId: string, name: RouteAction, body: object = { confirmed: true }, application = app) {
  return request(application).post(`${base}/sessions/${reservationId}/${name}`).set(csrf).set("Cookie", operator).send(body);
}

function track(reservationId: string, session = owner) {
  return request(app).get(`/api/charging/${reservationId}/session`).set("Cookie", session);
}

function config(input: object) {
  return request(app).patch(`${base}/hubs/hub/config`).set(csrf).set("Cookie", operator).send(input);
}

async function reserve(suffix: string, startsAt: Date, endsAt: Date) {
  return prisma.facilityReservation.create({ data: {
    id: `reservation-${suffix}`, userId: "owner", kind: "CHARGING", status: "CONFIRMED", vehicleType: kind, hubId: "hub",
    parkingBayId: `bay-${suffix}`, chargerId: `charger-${suffix}`, startsAt, endsAt,
    idempotencyKey: randomUUID(), requestFingerprint: randomUUID(),
  } });
}

async function signIn(name: string) {
  const result = await request(app).post("/api/auth/login").set(csrf).send({ email: `${name}@example.test`, password }).expect(200);
  return (result.headers["set-cookie"] as string[])[0].split(";", 1)[0];
}

async function readySession(suffix = "a") {
  const reservation = await reserve(suffix, minutes(-30), minutes(90));
  const result = await save({ ...period(-30, 90), expectedVersion: 1 }).expect(200);
  expect(result.body.data.allocations[0].reservationId).toBe(reservation.id);
  return reservation;
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-charging-"));
  const databaseUrl = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });
  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  peer = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);
  peerApp = createApp(peer);
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { id: "owner", email: "owner@example.test", displayName: "Owner", role: "USER", passwordHash },
    { id: "other", email: "other@example.test", displayName: "Other", role: "USER", passwordHash },
    { id: "operator", email: "operator@example.test", displayName: "Operator", role: "OPERATOR", passwordHash },
  ] });
  [operator, owner, other] = await Promise.all([signIn("operator"), signIn("owner"), signIn("other")]);
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.chargingSession.deleteMany(), prisma.chargingAllocation.deleteMany(), prisma.facilityReservation.deleteMany(),
    prisma.charger.deleteMany(), prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
  ]);
  await prisma.hub.create({ data: {
    id: "hub", slug: "hub", name: "Hub", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.81,
  } });
  for (const suffix of ["a", "b"]) {
    await prisma.parkingBay.create({ data: { id: `bay-${suffix}`, hubId: "hub", code: `Bay-${suffix}` } });
    await prisma.charger.create({ data: {
      id: `charger-${suffix}`, hubId: "hub", parkingBayId: `bay-${suffix}`, code: `Charger-${suffix}`, vehicleType: kind,
    } });
  }
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), peer?.$disconnect()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("charging configuration and scheduling", () => {
  it("rejects invalid capacities, foreign devices and mixed-role access", async () => {
    await preview(period(), owner).expect(403);
    await preview(period(), "").expect(401);
    await config({ expectedVersion: 1, hubMaxWatts: -1, chargers: [] }).expect(400);
    await config({ expectedVersion: 1, hubMaxWatts: 1800, chargers: [{ chargerId: "charger-a", maxPowerWatts: 0 }] }).expect(400);
    await config({ expectedVersion: 1, hubMaxWatts: 1800, chargers: [{ chargerId: "foreign", maxPowerWatts: 1000 }] }).expect(400);
    const updated = await config({ expectedVersion: 1, hubMaxWatts: 1800, chargers: [{ chargerId: "charger-a", maxPowerWatts: 1000 }] }).expect(200);
    expect(updated.body.data.hub).toMatchObject({ chargingMaxWatts: 1800, chargingPlanVersion: 2 });
    expect(updated.body.data.chargers[0].maxPowerWatts).toBe(1000);
  });

  it("shows charger and bay failures as pending without mutating existing reservations", async () => {
    const first = await reserve("a", minutes(15), minutes(60));
    const second = await reserve("b", minutes(15), minutes(60));
    await prisma.charger.update({ where: { id: "charger-a" }, data: { status: "UNAVAILABLE" } });
    await prisma.parkingBay.update({ where: { id: "bay-b" }, data: { status: "OCCUPIED" } });
    const result = await preview(period()).expect(200);
    expect(result.body.data.allocations).toEqual([]);
    for (const reservationId of [first.id, second.id]) {
      expect(result.body.data.requests.find((item: { reservationId: string }) => item.reservationId === reservationId))
        .toMatchObject({ status: "PENDING", reason: expect.any(String) });
    }
    expect(await prisma.facilityReservation.count({ where: { status: "CONFIRMED" } })).toBe(2);
  });

  it("plans, adjusts and commits priority within both ceilings, and rejects stale or unsafe updates", async () => {
    const startsAt = minutes(15);
    const endsAt = minutes(60);
    const first = await reserve("a", startsAt, endsAt);
    const second = await reserve("b", startsAt, endsAt);
    const input = { ...period(), adjustments: [{ reservationId: second.id, priority: 4, maxPowerWatts: 1_500 }] };
    const reviewed = await preview(input).expect(200);
    expect(reviewed.body.data.allocations).toEqual(expect.arrayContaining([
      expect.objectContaining({ reservationId: first.id, powerWatts: 500 }),
      expect.objectContaining({ reservationId: second.id, powerWatts: 1_500 }),
    ]));
    expect(await prisma.chargingAllocation.count()).toBe(0);
    const approved = { ...input, expectedVersion: 1, expectedFingerprint: reviewed.body.data.fingerprint };
    const results = await Promise.all([save(approved), save(approved, peerApp)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.chargingAllocation.count()).toBe(2);
    await config({ expectedVersion: 2, hubMaxWatts: 1999, chargers: [] }).expect(409);
    await preview({ ...input, adjustments: [{ reservationId: second.id, maxPowerWatts: 1501 }] }).expect(400);
  });

  it("detects changed availability between review and save", async () => {
    await reserve("a", minutes(15), minutes(60));
    const input = period();
    const reviewed = await preview(input).expect(200);
    await prisma.parkingBay.update({ where: { id: "bay-a" }, data: { status: "UNAVAILABLE" } });
    const result = await save({ ...input, expectedVersion: 1, expectedFingerprint: reviewed.body.data.fingerprint }).expect(409);
    expect(result.body.error.code).toBe("CHARGING_PLAN_CHANGED");
    expect(await prisma.chargingAllocation.count()).toBe(0);
  });

  it("preserves allocations outside an adjusted interval and rolls back a failed replacement", async () => {
    const reservation = await reserve("a", minutes(15), minutes(65));
    await save({ ...period(), expectedVersion: 1 }).expect(200);
    const input = { ...period(25, 45), expectedVersion: 2, adjustments: [{ reservationId: reservation.id, maxPowerWatts: 1000 }] };
    const before = await prisma.chargingAllocation.findMany();
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRaw`CREATE TRIGGER fail_charging_allocation BEFORE INSERT ON ChargingAllocation
      WHEN NEW.powerWatts = 1000 BEGIN SELECT RAISE(ABORT, 'charging rollback'); END`;
    try {
      await save(input).expect(500);
      expect(await prisma.chargingAllocation.findMany()).toEqual(before);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER fail_charging_allocation`;
      report.mockRestore();
    }
    await save(input).expect(200);
    const allocations = await prisma.chargingAllocation.findMany({ orderBy: { startsAt: "asc" } });
    expect(allocations.map(({ powerWatts }) => powerWatts)).toEqual([1500, 1000, 1500]);
    expect(allocations[0].startsAt).toEqual(before[0].startsAt);
    expect(allocations[2].endsAt).toEqual(before[0].endsAt);
    expect(allocations[0].endsAt).toEqual(allocations[1].startsAt);
    expect(allocations[1].endsAt).toEqual(allocations[2].startsAt);
  });
});

describe("charging session lifecycle", () => {
  it("allows start at the exact opening boundary and refuses it at the closing boundary", async () => {
    const opensAt = minutes(15);
    const closesAt = minutes(45);
    const first = await reserve("a", opensAt, closesAt);
    const second = await reserve("b", opensAt, closesAt);
    await save({ ...period(), expectedVersion: 1 }).expect(200);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(opensAt.getTime() - 1));
      await action(first.id, "start").expect(409);
      vi.setSystemTime(opensAt);
      await action(first.id, "start").expect(200);
      vi.setSystemTime(closesAt);
      expect((await track(first.id).expect(200)).body.data.currentPowerWatts).toBe(0);
      expect((await action(second.id, "start").expect(409)).body.error.code).toBe("CHARGING_START_NOT_ALLOWED");
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts once, computes simulated progress, and keeps the bay occupied until confirmed departure", async () => {
    const reservation = await readySession();
    await track(reservation.id, other).expect(404);
    const unstarted = await track(reservation.id).expect(200);
    expect(unstarted.body.data).toBeNull();
    await action(reservation.id, "start", {}).expect(400);
    const results = await Promise.all([action(reservation.id, "start"), action(reservation.id, "start", { confirmed: true }, peerApp)]);
    expect(results.map(({ status }) => status)).toEqual([200, 200]);
    expect(results[0].body.data.id).toBe(results[1].body.data.id);
    expect(await prisma.chargingSession.count()).toBe(1);
    const startedAt = minutes(-10);
    await prisma.chargingSession.update({ where: { reservationId: reservation.id }, data: { startedAt } });
    await prisma.chargingAllocation.updateMany({ where: { reservationId: reservation.id }, data: { startsAt: startedAt } });
    const tracked = await track(reservation.id).expect(200);
    expect(tracked.body.data).toMatchObject({ status: "CHARGING", currentPowerWatts: 1500, simulated: true });
    expect(tracked.body.data.energyKWh).toBeCloseTo(0.25, 2);
    await preview({ ...period(-10, 50), adjustments: [{ reservationId: reservation.id, maxPowerWatts: 1000 }] }).expect(409);
    const completed = await action(reservation.id, "stop", {}).expect(200);
    expect(completed.body.data).toMatchObject({ status: "COMPLETED", charger: { status: "AVAILABLE" }, parkingBay: { status: "OCCUPIED" } });
    expect((await track(reservation.id).expect(200)).body.data.energyKWh).toBe(completed.body.data.energyKWh);
    const startsAt = minutes(15).toISOString();
    const endsAt = minutes(45).toISOString();
    const availability = () => request(app).post("/api/charging/availability").set(csrf).set("Cookie", other).send({
      hubId: "hub", vehicleType: kind, startsAt, endsAt,
    });
    const parking = () => request(app).post("/api/parking").set(csrf).set("Cookie", other).set("Idempotency-Key", randomUUID()).send({
      hubId: "hub", vehicleType: kind, parkingBayId: "bay-a", startsAt, endsAt,
    });
    await parking().expect(409);
    expect((await availability().expect(200)).body.data).toContainEqual(expect.objectContaining({
      charger: expect.objectContaining({ id: "charger-a" }), available: false,
    }));
    const departure = await action(reservation.id, "release").expect(200);
    expect(departure.body.data).toMatchObject({ releasedAt: expect.any(String), parkingBay: { status: "AVAILABLE" } });
    expect((await action(reservation.id, "release").expect(200)).body.data.releasedAt).toEqual(departure.body.data.releasedAt);
    expect((await request(app).get(`/api/charging/${reservation.id}`).set("Cookie", owner).expect(200)).body.data)
      .toMatchObject({ parkingBay: { status: "AVAILABLE" }, charger: { status: "AVAILABLE" } });
    expect((await availability().expect(200)).body.data).toContainEqual(expect.objectContaining({
      charger: expect.objectContaining({ id: "charger-a", status: "AVAILABLE" }), available: true,
    }));
    await parking().expect(201);
    expect((await prisma.facilityReservation.findUniqueOrThrow({ where: { id: reservation.id } })).status).toBe("CONFIRMED");
    expect(await prisma.paymentCharge.count()).toBe(0);
  });

  it("respects a suspension at start and keeps interrupted equipment unavailable after a car departs", async () => {
    const reservation = await readySession();
    await prisma.hub.update({ where: { id: "hub" }, data: { chargingStatus: "SUSPENDED" } });
    await action(reservation.id, "start").expect(409);
    await prisma.hub.update({ where: { id: "hub" }, data: { chargingStatus: "RESTRICTED" } });
    await action(reservation.id, "start").expect(200);
    const interrupted = await action(reservation.id, "interrupt", {}).expect(200);
    expect(interrupted.body.data).toMatchObject({ status: "INTERRUPTED", charger: { status: "UNAVAILABLE" }, parkingBay: { status: "OCCUPIED" } });
    await action(reservation.id, "stop", {}).expect(409);
    const released = await action(reservation.id, "release").expect(200);
    expect(released.body.data).toMatchObject({ charger: { status: "UNAVAILABLE" }, parkingBay: { status: "AVAILABLE" } });
    await prisma.hub.update({ where: { id: "hub" }, data: { chargingStatus: "AVAILABLE" } });
    const rejected = await request(app).post("/api/charging").set(csrf).set("Cookie", other).set("Idempotency-Key", randomUUID())
      .send({ hubId: "hub", chargerId: "charger-a", vehicleType: kind,
        startsAt: minutes(15).toISOString(), endsAt: minutes(45).toISOString() }).expect(409);
    expect(rejected.body.error.code).toBe("CHARGER_UNAVAILABLE");
  });

  it("fails an unplanned start, validates equipment at start, and rolls back both resource updates on failure", async () => {
    const reservation = await reserve("a", minutes(-5), minutes(75));
    await action(reservation.id, "start").expect(409);
    await save({ ...period(-5, 70), expectedVersion: 1 }).expect(200);
    await prisma.parkingBay.update({ where: { id: "bay-a" }, data: { status: "OCCUPIED" } });
    await action(reservation.id, "start").expect(409);
    await prisma.parkingBay.update({ where: { id: "bay-a" }, data: { status: "AVAILABLE" } });
    const report = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRaw`CREATE TRIGGER fail_charging_session BEFORE INSERT ON ChargingSession BEGIN SELECT RAISE(ABORT, 'session rollback'); END`;
    try {
      await action(reservation.id, "start").expect(500);
      expect((await prisma.charger.findUniqueOrThrow({ where: { id: "charger-a" } })).status).toBe("AVAILABLE");
      expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "bay-a" } })).status).toBe("AVAILABLE");
      expect(await prisma.chargingSession.count()).toBe(0);
    } finally {
      await prisma.$executeRaw`DROP TRIGGER fail_charging_session`;
      report.mockRestore();
    }
  });
});
