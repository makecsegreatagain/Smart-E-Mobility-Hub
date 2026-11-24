import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { initialRentalQuote } from "./booking-quote-fixture.js";
import { hashPassword } from "../src/domain/password.js";

const csrf = { "X-CSRF-Protection": "1" };
const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const password = randomBytes(18).toString("hex");
const minutes = (offset: number) => new Date(Date.now() + offset * 60_000);
const type = "ELECTRIC_BICYCLE";
type Facility = "parking" | "charging";
type PaymentService = "PARKING" | "CHARGING" | "RENTAL";

let directory: string | undefined;
let prisma: PrismaClient;
let otherPrisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let otherApp: ReturnType<typeof createApp>;
let user: string;
let otherUser: string;
let operator: string;

function parking(overrides: Record<string, unknown> = {}) {
  return { hubId: "destination", parkingBayId: "shared", vehicleType: type, endsAt: minutes(60).toISOString(), ...overrides };
}

function charging(overrides: Record<string, unknown> = {}) {
  return { hubId: "destination", chargerId: "charger", vehicleType: type,
    startsAt: minutes(30).toISOString(), endsAt: minutes(90).toISOString(), ...overrides };
}

function create(kind: Facility, input = kind === "parking" ? parking() : charging(), cookie = user, key = randomUUID(), application = app) {
  return request(application).post(`/api/${kind}`).set(csrf).set("Cookie", cookie).set("Idempotency-Key", key).send(input);
}

function facilityAction(kind: Facility, id: string, action: string, cookie = user) {
  return request(app).post(`/api/${kind}/${id}/${action}`).set(csrf).set("Cookie", cookie);
}

function detail(kind: Facility, id: string, cookie = user) {
  return request(app).get(`/api/${kind}/${id}`).set("Cookie", cookie);
}

function estimate(kind: Facility, operation: "availability" | "preview", input: object, cookie = user) {
  return request(app).post(`/api/${kind}/${operation}`).set(csrf).set("Cookie", cookie).send(input);
}

function rent(cookie = user, application = app) {
  return request(application).post("/api/bookings").set(csrf).set("Cookie", cookie).set("Idempotency-Key", randomUUID())
    .send({ ...initialRentalQuote, vehicleId: "ev", pickupHubId: "origin", returnHubId: "destination", endsAt: minutes(60).toISOString() });
}

function rentalAction(id: string, action: "pickup" | "return" | "cancel", hubId?: string) {
  const operation = request(app).post(`/api/bookings/${id}/${action}`).set(csrf).set("Cookie", user);
  return hubId ? operation.send({ hubId, vehicleCode: "EV-1", confirmed: true }) : operation;
}

function quote(service: PaymentService, referenceId: string, cookie = user) {
  return request(app).get("/api/payments/quote").set("Cookie", cookie).query({ service, referenceId });
}

function pay(service: PaymentService, referenceId: string, key = randomUUID(), cookie = user, application = app) {
  return request(application).post("/api/payments").set(csrf).set("Cookie", cookie).set("Idempotency-Key", key).send({ service, referenceId });
}

function confirm(id: string, outcome: "SUCCESS" | "FAILURE" | "CANCEL", cookie = user, application = app) {
  return request(application).post(`/api/payments/${id}/confirm`).set(csrf).set("Cookie", cookie).send({ outcome });
}

async function signIn(email: string) {
  const loggedIn = await request(app).post("/api/auth/login").set(csrf).send({ email, password }).expect(200);
  return (loggedIn.headers["set-cookie"] as string[])[0].split(";", 1)[0];
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-facilities-payment-"));
  const databaseUrl = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });
  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  otherPrisma = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);
  otherApp = createApp(otherPrisma);
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({
    data: [
      { id: "member", email: "member@example.test", role: "USER", displayName: "Member", passwordHash },
      { id: "other", email: "other@example.test", role: "USER", displayName: "Other", passwordHash },
      { id: "operator", email: "operator@example.test", role: "OPERATOR", displayName: "Operator", passwordHash },
    ],
  });
  [user, otherUser, operator] = await Promise.all([signIn("member@example.test"), signIn("other@example.test"), signIn("operator@example.test")]);
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.paymentTransaction.deleteMany(), prisma.paymentCharge.deleteMany(), prisma.chargingSession.deleteMany(),
    prisma.facilityReservation.deleteMany(),
    prisma.rental.deleteMany(), prisma.booking.deleteMany(), prisma.vehicle.deleteMany(), prisma.charger.deleteMany(),
    prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
  ]);
  await prisma.hub.createMany({
    data: [
      { id: "origin", slug: "origin", name: "Hub lấy xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.80 },
      { id: "destination", slug: "destination", name: "Hub trả xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.81 },
    ],
  });
  await prisma.parkingBay.createMany({
    data: [{ id: "origin-bay", hubId: "origin", code: "P1" }, { id: "shared", hubId: "destination", code: "P1" }],
  });
  await prisma.vehicle.create({ data: { id: "ev", hubId: "origin", code: "EV-1", type, batteryLevel: 95 } });
  await prisma.charger.create({
    data: { id: "charger", hubId: "destination", parkingBayId: "shared", code: "C1", vehicleType: type },
  });
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), otherPrisma?.$disconnect()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Parking and charging share one resource calendar", () => {
  it("previews without a hold, creates an owned parking reservation, and rejects a conflicting interval", async () => {
    const input = parking({ startsAt: minutes(10).toISOString() });
    const { parkingBayId, ...criteria } = input;
    const available = await estimate("parking", "availability", criteria).expect(200);
    expect(available.body.data).toContainEqual(expect.objectContaining({ available: true, parkingBay: expect.objectContaining({ id: parkingBayId }) }));
    await estimate("parking", "preview", input).expect(200);
    expect(await prisma.facilityReservation.count()).toBe(0);

    const response = await create("parking", input).expect(201);
    const { id } = response.body.data;
    expect(response.body.data).toMatchObject({ status: "CONFIRMED", kind: "PARKING", parkingBay: { id: parkingBayId } });
    await detail("parking", id).expect(200);
    await detail("charging", id).expect(404);
    await detail("parking", id, otherUser).expect(404);
    await facilityAction("parking", id, "cancel", otherUser).expect(404);
    const list = await request(app).get("/api/parking").set("Cookie", user).expect(200);
    expect(list.body.data).toEqual([expect.objectContaining({ id })]);
    await estimate("parking", "preview", input, otherUser).expect(409);
    await create("parking", input, otherUser).expect(409);
    expect(await prisma.facilityReservation.count()).toBe(1);
    const cancelled = await facilityAction("parking", id, "cancel").expect(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");
    await facilityAction("parking", id, "cancel").expect(200);
    await create("parking", input, otherUser).expect(201);
  });

  it("requires role, CSRF, trustworthy identifiers and timezone-aware times", async () => {
    await create("parking", parking(), "").expect(401);
    await create("charging", charging(), operator).expect(403);
    await request(app).post("/api/parking").set("Cookie", user).send(parking()).expect(403);
    await create("parking", parking({ endsAt: "2026-11-24T10:00:00" })).expect(400);
    await create("parking", parking({ userId: "other" })).expect(400);
    await create("charging", charging({ parkingBayId: "origin-bay" })).expect(400);
    await create("charging", charging({ startsAt: minutes(-1).toISOString() })).expect(400);
  });

  it("serializes competing users, retries the winning request, and rejects a changed idempotent input", async () => {
    const input = parking();
    const firstKey = randomUUID();
    const secondKey = randomUUID();
    const [first, second] = await Promise.all([
      create("parking", input, user, firstKey),
      create("parking", input, otherUser, secondKey, otherApp),
    ]);
    expect([first.status, second.status].sort()).toEqual([201, 409]);
    const wonFirst = first.status === 201;
    const id = (wonFirst ? first : second).body.data.id;
    const cookie = wonFirst ? user : otherUser;
    const key = wonFirst ? firstKey : secondKey;
    const replay = await create("parking", input, cookie, key).expect(200);
    expect(replay.body.data.id).toBe(id);
    await create("parking", { ...input, endsAt: minutes(90).toISOString() }, cookie, key).expect(409);
    expect(await prisma.facilityReservation.count()).toBe(1);
  });

  it("blocks a rental return hold in both directions and uses one writer across modules", async () => {
    const [rental, scheduled] = await Promise.all([rent(), create("charging", charging(), otherUser, randomUUID(), otherApp)]);
    expect([rental.status, scheduled.status].sort()).toEqual([201, 409]);
    if (rental.status === 201) {
      await create("parking").expect(409);
      await rentalAction(rental.body.data.id, "cancel").expect(200);
      await create("charging").expect(201);
    } else {
      await create("parking").expect(409);
      await facilityAction("charging", scheduled.body.data.id, "cancel", otherUser).expect(200);
      await rent().expect(201);
      await create("parking").expect(409);
    }
  });

  it("allows adjacent scheduled reservations but rejects overlapping parking and charging", async () => {
    const input = charging();
    const response = await create("charging", input).expect(201);
    expect(response.body.data).toMatchObject({ status: "CONFIRMED", parkingBay: { id: "shared" }, charger: { id: "charger" } });
    await create("charging", input, otherUser).expect(409);
    await create("parking", parking({ startsAt: input.startsAt, endsAt: input.endsAt }), otherUser).expect(409);
    await create("parking", parking({ startsAt: input.endsAt, endsAt: minutes(130).toISOString() }), otherUser).expect(201);
    const cancelled = await facilityAction("charging", response.body.data.id, "cancel").expect(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");
    await create("charging", input).expect(201);
  });

  it("rejects incompatible, disabled or occupied chargers and unavailable linked parking", async () => {
    await create("charging", charging({ vehicleType: "ELECTRIC_MOTORCYCLE" })).expect(409);
    await prisma.charger.update({ where: { id: "charger" }, data: { status: "IN_USE" } });
    await create("charging").expect(409);
    await create("parking").expect(409);
    await rent().expect(409);
    await prisma.charger.update({ where: { id: "charger" }, data: { status: "AVAILABLE" } });
    await prisma.parkingBay.update({ where: { id: "shared" }, data: { status: "UNAVAILABLE" } });
    await create("charging").expect(409);
    expect(await prisma.facilityReservation.count()).toBe(0);
  });

  it("distinguishes reservation, arrival, departure and retry, and synchronizes dashboard availability", async () => {
    const reservation = await create("parking").expect(201);
    const { id } = reservation.body.data;
    const status = async (expected: string, available: number) => {
      const [dashboard, detail] = await Promise.all([
        request(app).get("/api/operator/hubs").set("Cookie", operator).expect(200),
        request(app).get("/api/hubs/destination").expect(200),
      ]);
      const destination = dashboard.body.data.find((hub: { slug: string }) => hub.slug === "destination");
      expect(destination.counts.availableParkingBays).toBe(available);
      expect(detail.body.data.parkingBays[0].status).toBe(expected);
    };
    await status("RESERVED", 0);
    await facilityAction("parking", id, "check-out").expect(409);
    const checkedIn = await facilityAction("parking", id, "check-in").expect(200);
    expect(checkedIn.body.data).toMatchObject({ status: "CHECKED_IN", checkedInAt: expect.any(String) });
    await facilityAction("parking", id, "check-in").expect(200);
    await facilityAction("parking", id, "cancel").expect(409);
    await status("OCCUPIED", 0);
    const checkedOut = await facilityAction("parking", id, "check-out").expect(200);
    expect(checkedOut.body.data).toMatchObject({ status: "COMPLETED", checkedOutAt: expect.any(String) });
    await facilityAction("parking", id, "check-out").expect(200);
    await status("AVAILABLE", 1);
  });

  it("releases no-shows but never releases an overstaying vehicle until checkout", async () => {
    const { body } = await create("parking").expect(201);
    const missed = body.data.id;
    const past = { startsAt: minutes(-45), endsAt: minutes(-5), arrivalExpiresAt: minutes(-15) };
    await prisma.facilityReservation.update({ where: { id: missed }, data: past });
    expect((await detail("parking", missed).expect(200)).body.data.status).toBe("NO_SHOW");
    await facilityAction("parking", missed, "check-in").expect(409);
    const late = await create("parking").expect(201);
    const id = late.body.data.id;
    await facilityAction("parking", id, "check-in").expect(200);
    await prisma.facilityReservation.update({ where: { id }, data: { ...past, checkedInAt: minutes(-30) } });
    expect((await detail("parking", id).expect(200)).body.data).toMatchObject({ status: "CHECKED_IN", overdue: true });
    await create("parking", parking(), otherUser).expect(409);
    await create("charging", charging(), otherUser).expect(409);
    await facilityAction("parking", id, "check-out").expect(200);
    await create("charging", charging(), otherUser).expect(201);
  });

  it("accepts parking arrivals within the window and rejects arrivals before the slot", async () => {
    const response = await create("parking", parking({ startsAt: minutes(20).toISOString() })).expect(201);
    const id = response.body.data.id;
    await facilityAction("parking", id, "check-in").expect(409);
    await prisma.facilityReservation.update({ where: { id }, data: { startsAt: minutes(-10), arrivalExpiresAt: minutes(20) } });
    await facilityAction("parking", id, "check-in").expect(200);
  });

  it("records parking departure without releasing a bay still held by an unreleased charging session", async () => {
    const boundary = minutes(20).toISOString();
    const charge = await create("charging", charging({ startsAt: boundary }), otherUser).expect(201);
    const parked = await create("parking", parking({ endsAt: boundary })).expect(201);
    await facilityAction("parking", parked.body.data.id, "check-in").expect(200);
    // Model imported occupancy from a completed session that still has a vehicle at the bay.
    const startedAt = new Date(boundary);
    await prisma.chargingSession.create({ data: {
      reservationId: charge.body.data.id, status: "COMPLETED", startedAt, endedAt: minutes(25),
    } });
    const departed = await facilityAction("parking", parked.body.data.id, "check-out").expect(200);
    expect(departed.body.data).toMatchObject({ status: "COMPLETED", parkingBay: { status: "OCCUPIED" } });
    expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "shared" } })).status).toBe("OCCUPIED");
    await create("parking", parking(), otherUser).expect(409);
  });

  it("projects ended charging without claiming a session and releases charger and parking", async () => {
    const created = await create("charging").expect(201);
    const id = created.body.data.id;
    const hubBefore = await request(app).get("/api/hubs/destination").expect(200);
    expect(hubBefore.body.data.chargers[0].status).toBe("RESERVED");
    expect(hubBefore.body.data.parkingBays[0].status).toBe("RESERVED");
    await prisma.facilityReservation.update({ where: { id }, data: { startsAt: minutes(-45), endsAt: minutes(-5) } });
    expect((await detail("charging", id).expect(200)).body.data.status).toBe("ENDED");
    await facilityAction("charging", id, "cancel").expect(409);
    const hubAfter = await request(app).get("/api/hubs/destination").expect(200);
    expect(hubAfter.body.data.chargers[0].status).toBe("AVAILABLE");
    await create("parking").expect(201);
  });

  it("rolls back charging creation and physical occupancy on injected write errors", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER test_fail_charging BEFORE INSERT ON FacilityReservation
      WHEN NEW.kind = 'CHARGING' BEGIN SELECT RAISE(ABORT, 'injected charging failure'); END`);
    try {
      await create("charging").expect(500);
      expect(await prisma.facilityReservation.count()).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER test_fail_charging");
      consoleError.mockRestore();
    }
    const { body } = await create("parking").expect(201);
    const id = body.data.id;
    await prisma.$executeRawUnsafe(`CREATE TRIGGER test_fail_checkin BEFORE UPDATE OF status ON FacilityReservation
      WHEN NEW.status = 'CHECKED_IN' BEGIN SELECT RAISE(ABORT, 'injected check-in failure'); END`);
    const checkInError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await facilityAction("parking", id, "check-in").expect(500);
      expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "shared" } })).status).toBe("AVAILABLE");
      expect((await detail("parking", id).expect(200)).body.data.status).toBe("CONFIRMED");
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER test_fail_checkin");
      checkInError.mockRestore();
    }
  });
});

describe("Mock payment", () => {
  it("quotes and settles a completed parking reservation, preserving an owned payment history", async () => {
    const parkingReservation = await create("parking").expect(201);
    const { id } = parkingReservation.body.data;
    await facilityAction("parking", id, "check-in").expect(200);
    await facilityAction("parking", id, "check-out").expect(200);
    const price = await quote("PARKING", id).expect(200);
    expect(price.body.data).toMatchObject({ amountVnd: expect.any(Number), service: "PARKING", referenceId: id, status: "UNPAID" });
    expect(price.body.data.amountVnd).toBeGreaterThan(0);
    const attempt = await pay("PARKING", id).expect(201);
    expect(attempt.body.data.status).toBe("PENDING");
    const paid = await confirm(attempt.body.data.id, "SUCCESS").expect(200);
    expect(paid.body.data).toMatchObject({ status: "PAID", amountVnd: price.body.data.amountVnd });
    const history = await request(app).get("/api/payments").set("Cookie", user).expect(200);
    expect(history.body.data).toEqual([expect.objectContaining({ id: attempt.body.data.id, status: "PAID" })]);
    const otherHistory = await request(app).get("/api/payments").set("Cookie", otherUser).expect(200);
    expect(otherHistory.body.data).toEqual([]);
  });

  it("rejects mismatched sources, unsigned requests, Operator and other owners", async () => {
    const created = await create("charging").expect(201);
    const id = created.body.data.id;
    await quote("PARKING", id).expect(404);
    await quote("CHARGING", id, otherUser).expect(404);
    await pay("CHARGING", id, randomUUID(), otherUser).expect(404);
    await pay("CHARGING", id, randomUUID(), "").expect(401);
    await pay("CHARGING", id, randomUUID(), operator).expect(403);
    const attempt = await pay("CHARGING", id).expect(201);
    await confirm(attempt.body.data.id, "SUCCESS", otherUser).expect(404);
    expect(await prisma.paymentTransaction.count({ where: { status: "PENDING" } })).toBe(1);
  });

  it("records failure, replays the same request, then permits a distinct attempt for the same charge", async () => {
    const created = await create("charging").expect(201);
    const { id } = created.body.data;
    const key = randomUUID();
    const pending = await pay("CHARGING", id, key).expect(201);
    const failed = await confirm(pending.body.data.id, "FAILURE").expect(200);
    expect(failed.body.data.status).toBe("FAILED");
    const replay = await pay("CHARGING", id, key).expect(200);
    expect(replay.body.data).toMatchObject({ id: pending.body.data.id, status: "FAILED" });
    const retry = await pay("CHARGING", id).expect(201);
    expect(retry.body.data.id).not.toBe(pending.body.data.id);
    await confirm(retry.body.data.id, "SUCCESS").expect(200);
    expect(await prisma.paymentCharge.count()).toBe(1);
    expect(await prisma.paymentTransaction.count()).toBe(2);
  });

  it("handles same-key races and accepts at most one successful transaction for a charge", async () => {
    const id = (await create("charging").expect(201)).body.data.id;
    const key = randomUUID();
    const results = await Promise.all([pay("CHARGING", id, key), pay("CHARGING", id, key, user, otherApp)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 201]);
    const attemptId = results[0].body.data.id;
    expect(results[1].body.data.id).toBe(attemptId);
    await pay("CHARGING", id).expect(409);
    const confirmations = await Promise.all([confirm(attemptId, "SUCCESS"), confirm(attemptId, "SUCCESS", user, otherApp)]);
    expect(confirmations.map(({ status }) => status)).toEqual([200, 200]);
    expect(await prisma.paymentTransaction.count({ where: { status: "PAID" } })).toBe(1);
    await confirm(attemptId, "FAILURE").expect(409);
    await pay("CHARGING", id).expect(409);
  });

  it("cancels pending charging payment with the booking and prevents subsequent settlement", async () => {
    const id = (await create("charging").expect(201)).body.data.id;
    const attemptId = (await pay("CHARGING", id).expect(201)).body.data.id;
    await facilityAction("charging", id, "cancel").expect(200);
    const payment = await prisma.paymentTransaction.findUniqueOrThrow({ where: { id: attemptId } });
    expect(payment).toMatchObject({ status: "CANCELLED", resolvedAt: expect.any(Date) });
    expect((await confirm(attemptId, "SUCCESS").expect(200)).body.data.status).toBe("CANCELLED");
    await pay("CHARGING", id).expect(409);
    await create("parking").expect(201);
  });

  it("leaves rental state independent of mock payment and links the charge after return", async () => {
    const id = (await rent().expect(201)).body.data.id;
    await rentalAction(id, "pickup", "origin").expect(200);
    await rentalAction(id, "return", "destination").expect(200);
    const price = await quote("RENTAL", id).expect(200);
    expect(price.body.data).toMatchObject({ service: "RENTAL", referenceId: id, status: "UNPAID" });
    const attempt = await pay("RENTAL", id).expect(201);
    await confirm(attempt.body.data.id, "FAILURE").expect(200);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe("COMPLETED");
  });

  it("rolls back the new charge if writing the initial attempt fails", async () => {
    const id = (await create("charging").expect(201)).body.data.id;
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER test_fail_payment BEFORE INSERT ON PaymentTransaction
      BEGIN SELECT RAISE(ABORT, 'injected payment failure'); END`);
    try {
      await pay("CHARGING", id).expect(500);
      expect(await prisma.paymentCharge.count()).toBe(0);
      expect(await prisma.paymentTransaction.count()).toBe(0);
      expect((await detail("charging", id).expect(200)).body.data.status).toBe("CONFIRMED");
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER test_fail_payment");
      consoleError.mockRestore();
    }
    await pay("CHARGING", id).expect(201);
  });
});
