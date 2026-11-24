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

const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const password = randomBytes(18).toString("hex");
const csrf = { "X-CSRF-Protection": "1" };
const origin = { latitude: 10.87, longitude: 106.80 };
const destination = { latitude: 10.87, longitude: 106.81 };
const proof = (hubId: string, vehicleCode = "EV-01") => ({ hubId, vehicleCode, confirmed: true });
const timestamp = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

let temporaryDirectory: string | undefined;
let prisma: PrismaClient;
let otherConnection: PrismaClient;
let app: ReturnType<typeof createApp>;
let otherApp: ReturnType<typeof createApp>;
let memberCookie: string;
let secondCookie: string;
let operatorCookie: string;

async function signIn(email: string) {
  const result = await request(app).post("/api/auth/login").set(csrf).send({ email, password }).expect(200);
  return (result.headers["set-cookie"] as string[])[0].split(";", 1)[0];
}

function bookingInput(overrides: Record<string, unknown> = {}) {
  return { vehicleId: "ev-01", pickupHubId: "origin", returnHubId: "destination", endsAt: timestamp(60), ...overrides };
}

function createBooking(input = bookingInput(), key = randomUUID(), cookie = memberCookie, application = app) {
  return request(application).post("/api/bookings").set(csrf).set("Cookie", cookie).set("Idempotency-Key", key).send({ ...initialRentalQuote, ...input });
}

function action(id: string, name: "cancel" | "pickup" | "extend" | "return", payload?: object, cookie = memberCookie) {
  const operation = request(app)[name === "extend" ? "patch" : "post"](`/api/bookings/${id}/${name}`)
    .set(csrf).set("Cookie", cookie);
  if (payload) operation.send(payload);
  return operation;
}

async function beginRental(input = bookingInput()) {
  const { body } = await createBooking(input).expect(201);
  const pickup = await action(body.data.id, "pickup", proof(String(input.pickupHubId))).expect(200);
  return pickup.body.data;
}

beforeAll(async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), "emobility-rental-api-"));
  const databaseUrl = `file:${join(temporaryDirectory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });
  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  otherConnection = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);
  otherApp = createApp(otherConnection);
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { id: "member", email: "renter@example.test", displayName: "Renter", role: "USER", passwordHash },
    { id: "second", email: "second@example.test", displayName: "Second user", role: "USER", passwordHash },
    { id: "operator", email: "operator@example.test", displayName: "Operator", role: "OPERATOR", passwordHash },
  ] });
  memberCookie = await signIn("renter@example.test");
  secondCookie = await signIn("second@example.test");
  operatorCookie = await signIn("operator@example.test");
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.paymentTransaction.deleteMany(), prisma.paymentCharge.deleteMany(), prisma.rental.deleteMany(), prisma.booking.deleteMany(),
    prisma.tariffVersion.deleteMany({ where: { version: { gt: 1 } } }),
    prisma.vehicle.deleteMany(), prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
  ]);
  await prisma.hub.createMany({ data: [
    { id: "origin", slug: "origin", name: "Hub nhận xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", ...origin },
    { id: "destination", slug: "destination", name: "Hub trả xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", ...destination },
  ] });
  await prisma.vehicle.create({ data: {
    id: "ev-01", code: "EV-01", hubId: "origin", type: "ELECTRIC_BICYCLE", batteryLevel: 92,
  } });
  await prisma.parkingBay.createMany({ data: [
    { id: "origin-bay-1", hubId: "origin", code: "P1" },
    { id: "origin-bay-2", hubId: "origin", code: "P2" },
    { id: "destination-bay-1", hubId: "destination", code: "P1" },
  ] });
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), otherConnection?.$disconnect()]);
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

describe("Vehicle booking and resource commitments", () => {
  it("creates a confirmed booking and returns owned history with an assigned return bay", async () => {
    const confirmation = await createBooking().expect(201);
    expect(confirmation.body.data).toMatchObject({
      id: expect.any(String), status: "CONFIRMED", vehicle: { id: "ev-01", code: "EV-01" },
      pickupHub: { id: "origin" }, returnHub: { id: "destination" }, returnBay: { id: "destination-bay-1" },
      rental: null, actions: { cancel: true, pickup: true, extend: false, return: false },
    });
    const id = confirmation.body.data.id;
    const list = await request(app).get("/api/bookings").set("Cookie", memberCookie).expect(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].id).toBe(id);
    const detail = await request(app).get(`/api/bookings/${id}`).set("Cookie", memberCookie).expect(200);
    expect(detail.body.data.id).toBe(id);
  });

  it("requires a current quote, preserves the accepted amount after repricing and replays the original acceptance", async () => {
    const input = bookingInput();
    const key = randomUUID();
    const preview = () => request(app).post("/api/bookings/preview").set(csrf).set("Cookie", memberCookie).send(input);
    const missing = await request(app).post("/api/bookings").set(csrf).set("Cookie", memberCookie).set("Idempotency-Key", key).send(input).expect(400);
    expect(missing.body.error.code).toBe("BOOKING_QUOTE_REQUIRED");
    expect((await preview().expect(200)).body.data.quote).toEqual({ tariffCode: "DEMO_RENTAL_V1", amountVnd: 30_000 });

    const publishTariff = (version: number, amountVnd: number) => request(app).post("/api/operator/tariffs")
      .set(csrf).set("Cookie", operatorCookie).send({ service: "RENTAL", expectedVersion: version - 1, amountVnd }).expect(201);
    await publishTariff(2, 32_000);
    expect((await createBooking(input, key).expect(409)).body.error.code).toBe("BOOKING_QUOTE_CHANGED");
    expect(await prisma.booking.count()).toBe(0);
    const { quote } = (await preview().expect(200)).body.data;
    expect(quote).toEqual({ tariffCode: "DEMO_RENTAL_V2", amountVnd: 32_000 });
    const acceptance = { ...input, expectedTariffCode: quote.tariffCode, expectedAmountVnd: quote.amountVnd };
    const booked = (await createBooking(acceptance, key).expect(201)).body.data;
    expect(booked.quote).toEqual(quote);

    await publishTariff(3, 36_000);
    expect((await createBooking(acceptance, key).expect(200)).body.data.id).toBe(booked.id);
    await action(booked.id, "pickup", proof("origin")).expect(200);
    expect((await action(booked.id, "return", proof("destination")).expect(200)).body.data.quote).toEqual(quote);
    const reference = { service: "RENTAL", referenceId: booked.id };
    const charge = await request(app).get("/api/payments/quote").set("Cookie", memberCookie).query(reference).expect(200);
    expect(charge.body.data).toMatchObject(quote);
    const payment = await request(app).post("/api/payments").set(csrf).set("Cookie", memberCookie).set("Idempotency-Key", key).send(reference).expect(201);
    expect(payment.body.data).toMatchObject(quote);
  });

  it("rejects an unavailable vehicle, a closed pickup hub and invalid rental periods", async () => {
    await createBooking(bookingInput({ endsAt: timestamp(-1) })).expect(400);
    await createBooking(bookingInput({ endsAt: "2026-11-24T10:00:00" })).expect(400);
    await prisma.vehicle.update({ where: { id: "ev-01" }, data: { status: "UNAVAILABLE" } });
    await createBooking().expect(409);
    await prisma.vehicle.update({ where: { id: "ev-01" }, data: { status: "AVAILABLE", batteryLevel: 1 } });
    await createBooking().expect(409);
    await prisma.vehicle.update({ where: { id: "ev-01" }, data: { batteryLevel: 92 } });
    await prisma.hub.update({ where: { id: "origin" }, data: { rentalStatus: "SUSPENDED" } });
    await createBooking().expect(409);
    expect(await prisma.booking.count()).toBe(0);
  });

  it("previews a scheduled booking without holding resources and rechecks at confirmation", async () => {
    const input = bookingInput({ startsAt: timestamp(30) });
    const preview = (cookie: string) => request(app).post("/api/bookings/preview")
      .set(csrf).set("Cookie", cookie).send(input);
    await preview("").expect(401);
    await preview(operatorCookie).expect(403);
    const estimate = await preview(memberCookie).expect(200);
    expect(estimate.body.data).toEqual({
      startsAt: input.startsAt, endsAt: input.endsAt, pickupExpiresAt: input.endsAt,
      quote: { tariffCode: initialRentalQuote.expectedTariffCode, amountVnd: initialRentalQuote.expectedAmountVnd },
    });
    expect(await prisma.booking.count()).toBe(0);

    await createBooking(input, randomUUID(), secondCookie).expect(201);
    const conflict = await preview(memberCookie).expect(409);
    expect(conflict.body.error.code).toBe("BOOKING_CONFLICT");
    await createBooking(input).expect(409);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("serializes two users competing for the same vehicle across separate SQLite connections", async () => {
    const input = bookingInput();
    const results = await Promise.all([
      createBooking(input),
      createBooking(input, randomUUID(), secondCookie, otherApp),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("serializes different vehicles competing for the same last return bay", async () => {
    await prisma.vehicle.create({ data: { id: "ev-02", code: "EV-02", hubId: "origin", type: "ELECTRIC_BICYCLE", batteryLevel: 91 } });
    const results = await Promise.all([
      createBooking(),
      createBooking(bookingInput({ vehicleId: "ev-02" }), randomUUID(), secondCookie, otherApp),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("replays one immediate booking under simultaneous retry and rejects reusing the key for a changed request", async () => {
    const key = randomUUID();
    const input = bookingInput();
    const [first, second] = await Promise.all([createBooking(input, key), createBooking(input, key, memberCookie, otherApp)]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.data.id).toBe(second.body.data.id);
    expect(first.body.data.startsAt).toBe(second.body.data.startsAt);
    await createBooking({ ...input, endsAt: timestamp(90) }, key).expect(409);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("requires a User session and a valid idempotency key on creation", async () => {
    await request(app).get("/api/bookings").expect(401);
    await request(app).post("/api/bookings").set(csrf).set("Idempotency-Key", randomUUID()).send(bookingInput()).expect(401);
    await request(app).get("/api/bookings").set("Cookie", operatorCookie).expect(403);
    await request(app).post("/api/bookings").set(csrf).set("Cookie", memberCookie).send(bookingInput()).expect(400);
  });

  it("does not expose or mutate another User's booking", async () => {
    const { body } = await createBooking().expect(201);
    const id = body.data.id;
    await request(app).get(`/api/bookings/${id}`).set("Cookie", secondCookie).expect(404);
    await request(app).get(`/api/bookings/${id}/rental`).set("Cookie", secondCookie).expect(404);
    for (const name of ["cancel", "pickup", "extend", "return"] as const) {
      const payload = name === "extend" ? { endsAt: timestamp(90) } : name === "pickup" ? proof("origin") : name === "return" ? proof("destination") : undefined;
      await action(id, name, payload, secondCookie).expect(404);
    }
    const other = await request(app).get("/api/bookings").set("Cookie", secondCookie).expect(200);
    expect(other.body.data).toEqual([]);
    expect(await prisma.booking.count({ where: { status: "CONFIRMED" } })).toBe(1);
  });

  it("cancels an unused booking and releases both holds", async () => {
    const { body } = await createBooking().expect(201);
    const cancelled = await action(body.data.id, "cancel").expect(200);
    expect(cancelled.body.data.status).toBe("CANCELLED");
    await action(body.data.id, "pickup", proof("origin")).expect(409);
    await createBooking().expect(201);
  });

  it("expires missed pickup windows without retaining public holds or allowing pickup", async () => {
    const { body } = await createBooking().expect(201);
    const id = body.data.id;
    const deadline = new Date(body.data.pickupExpiresAt);
    const details = () => request(app).get(`/api/bookings/${id}`).set("Cookie", memberCookie).expect(200);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(deadline.getTime() - 1));
      expect((await details()).body.data).toMatchObject({ status: "CONFIRMED", actions: { pickup: true } });
      vi.setSystemTime(deadline);
      const result = await details();
      expect(result.body.data.status).toBe("EXPIRED");
      expect(Object.values(result.body.data.actions)).toEqual([false, false, false, false]);
      await action(id, "pickup", proof("origin")).expect(409);
      const available = await request(app).get("/api/vehicles?status=AVAILABLE").expect(200);
      expect(available.body.data).toEqual([expect.objectContaining({ id: "ev-01" })]);
      await createBooking().expect(201);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("Pickup, extension and return", () => {
  it("verifies pickup proof and the pickup window, then creates exactly one active rental", async () => {
    const early = await createBooking(bookingInput({ startsAt: timestamp(30), endsAt: timestamp(60) })).expect(201);
    await action(early.body.data.id, "pickup", proof("origin")).expect(409);
    await action(early.body.data.id, "cancel").expect(200);
    const { body } = await createBooking().expect(201);
    const id = body.data.id;
    await action(id, "pickup", proof("destination")).expect(409);
    await action(id, "pickup", proof("origin", "WRONG")).expect(409);
    const pickup = await action(id, "pickup", proof("origin")).expect(200);
    expect(pickup.body.data).toMatchObject({ status: "ACTIVE", rental: { id: expect.any(String), startedAt: expect.any(String), returnedAt: null } });
    expect(await prisma.vehicle.findUnique({ where: { id: "ev-01" } })).toMatchObject({ status: "IN_USE" });
    await action(id, "pickup", proof("origin")).expect(409);
    await action(id, "cancel").expect(409);
    expect(await prisma.rental.count()).toBe(1);
    const rental = await request(app).get(`/api/bookings/${id}/rental`).set("Cookie", memberCookie).expect(200);
    expect(rental.body.data.rental).toEqual(pickup.body.data.rental);
  });

  it("allows adjacent bookings and a valid extension, while preserving the previous end if extension overlaps", async () => {
    const firstEnd = timestamp(30);
    const futureStart = timestamp(50);
    const first = await createBooking(bookingInput({ endsAt: firstEnd, returnHubId: "origin" })).expect(201);
    const id = first.body.data.id;
    const future = await createBooking(bookingInput({ startsAt: futureStart, endsAt: timestamp(80) })).expect(201);
    expect(future.body.data.id).not.toBe(id);
    await action(id, "pickup", proof("origin")).expect(200);
    const extension = await action(id, "extend", { endsAt: futureStart }).expect(200);
    expect(extension.body.data.endsAt).toBe(futureStart);
    await action(id, "extend", { endsAt: timestamp(60) }).expect(409);
    await action(id, "extend", { endsAt: futureStart }).expect(400);
    const notices = (await request(app).get("/api/notifications").set("Cookie", memberCookie).expect(200)).body.data;
    expect(notices.filter(({ title }: { title: string }) => title === "Đã gia hạn lượt thuê"))
      .toEqual([expect.objectContaining({ href: `/user/bookings/${id}` })]);
    expect(await prisma.booking.findUnique({ where: { id } })).toMatchObject({ endsAt: new Date(futureStart) });
    expect(await prisma.booking.count()).toBe(2);
    expect(await prisma.rental.count()).toBe(1);
  });

  it("returns a vehicle once to the agreed hub and releases its assigned bay on the next pickup", async () => {
    const rental = await beginRental();
    const result = await action(rental.id, "return", proof("destination")).expect(200);
    expect(result.body.data).toMatchObject({ status: "COMPLETED", rental: { returnedAt: expect.any(String) } });
    expect(await prisma.vehicle.findUnique({ where: { id: "ev-01" } })).toMatchObject({ hubId: "destination", parkingBayId: "destination-bay-1", status: "AVAILABLE" });
    expect(await prisma.parkingBay.findUnique({ where: { id: "destination-bay-1" } })).toMatchObject({ status: "OCCUPIED" });
    await action(rental.id, "return", proof("destination")).expect(409);

    await beginRental(bookingInput({ pickupHubId: "destination", returnHubId: "origin" }));
    expect(await prisma.vehicle.findUnique({ where: { id: "ev-01" } })).toMatchObject({ status: "IN_USE", parkingBayId: null });
    expect(await prisma.parkingBay.findUnique({ where: { id: "destination-bay-1" } })).toMatchObject({ status: "AVAILABLE" });
  });

  it("keeps a rental active if the agreed hub or held bay cannot receive the vehicle", async () => {
    const rental = await beginRental();
    await action(rental.id, "return", proof("origin")).expect(409);
    await prisma.hub.update({ where: { id: "destination" }, data: { parkingStatus: "SUSPENDED" } });
    await action(rental.id, "return", proof("destination")).expect(409);
    await prisma.hub.update({ where: { id: "destination" }, data: { parkingStatus: "AVAILABLE" } });
    await prisma.parkingBay.update({ where: { id: "destination-bay-1" }, data: { status: "OCCUPIED" } });
    await action(rental.id, "return", proof("destination")).expect(409);
    expect(await prisma.booking.findUnique({ where: { id: rental.id } })).toMatchObject({ status: "ACTIVE" });
    expect(await prisma.rental.findUnique({ where: { bookingId: rental.id } })).toMatchObject({ returnedAt: null });
  });

  it("rolls back all resource updates when the final return write fails", async () => {
    const rental = await beginRental();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER test_abort_final_return BEFORE UPDATE OF status ON Booking
      WHEN NEW.status = 'COMPLETED' BEGIN SELECT RAISE(ABORT, 'test return failure'); END`);
    try {
      await action(rental.id, "return", proof("destination")).expect(500);
      expect(await prisma.vehicle.findUnique({ where: { id: "ev-01" } })).toMatchObject({ hubId: "origin", parkingBayId: null, status: "IN_USE" });
      expect(await prisma.parkingBay.findUnique({ where: { id: "destination-bay-1" } })).toMatchObject({ status: "AVAILABLE" });
      expect(await prisma.rental.findUnique({ where: { bookingId: rental.id } })).toMatchObject({ returnedAt: null });
      expect(await prisma.booking.findUnique({ where: { id: rental.id } })).toMatchObject({ status: "ACTIVE" });
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER test_abort_final_return");
      log.mockRestore();
    }
    await action(rental.id, "return", proof("destination")).expect(200);
  });

  it("updates Find Vehicle, journey options and the Operator dashboard from the same commitments", async () => {
    const plan = () => request(app).post("/api/journeys/plan").send({ origin, destination }).expect(200);
    const dashboards = () => request(app).get("/api/operator/hubs").set("Cookie", operatorCookie).expect(200);
    expect((await plan()).body.data.options).toHaveLength(1);
    const { body } = await createBooking().expect(201);
    const id = body.data.id;
    expect((await request(app).get("/api/vehicles?status=AVAILABLE").expect(200)).body.data).toEqual([]);
    expect((await request(app).get("/api/vehicles?status=RESERVED").expect(200)).body.data).toEqual([
      expect.objectContaining({ id: "ev-01", status: "RESERVED", rentable: false }),
    ]);
    expect((await request(app).get("/api/hubs/destination").expect(200)).body.data.parkingBays[0]).toMatchObject({ status: "RESERVED" });
    expect((await plan()).body.data.options).toEqual([]);
    expect((await dashboards()).body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "origin", counts: expect.objectContaining({ availableVehicles: 0 }) }),
      expect.objectContaining({ id: "destination", counts: expect.objectContaining({ availableParkingBays: 0 }) }),
    ]));
    await action(id, "pickup", proof("origin")).expect(200);
    expect((await request(app).get("/api/vehicles?status=IN_USE").expect(200)).body.data).toHaveLength(1);
    expect((await plan()).body.data.options).toEqual([]);
    await action(id, "return", proof("destination")).expect(200);
    expect((await request(app).get("/api/vehicles?status=AVAILABLE").expect(200)).body.data[0]).toMatchObject({ id: "ev-01", hub: { slug: "destination" } });
    expect((await dashboards()).body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "origin", counts: expect.objectContaining({ vehicles: 0 }) }),
      expect.objectContaining({ id: "destination", counts: expect.objectContaining({ availableVehicles: 1, availableParkingBays: 0 }) }),
    ]));
  });
});
