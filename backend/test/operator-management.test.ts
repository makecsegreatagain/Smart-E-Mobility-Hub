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
const executable = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const type = "ELECTRIC_BICYCLE";
const offset = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const historicalDate = (minutes: number) => new Date(Date.UTC(2024, 0, 1, 0, minutes));
type Service = "RENTAL" | "PARKING" | "CHARGING";
type ServiceStatus = "AVAILABLE" | "RESTRICTED" | "SUSPENDED";

let directory: string | undefined;
let prisma: PrismaClient;
let peerPrisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let peerApp: ReturnType<typeof createApp>;
let operator: string;
let user: string;

function operatorGet(path: string, cookie = operator) {
  return request(app).get(`/api/operator${path}`).set("Cookie", cookie);
}

function serviceChange(slug: string, service: Service, status: ServiceStatus, expectedVersion = 1, application = app) {
  return request(application).patch(`/api/operator/hubs/${slug}/services/${service}`)
    .set(csrf).set("Cookie", operator).send({ status, expectedVersion, reason: "Kiểm tra thiết bị tại Hub." });
}

const bookingInput = (vehicleId = "ev") => ({ vehicleId, pickupHubId: "origin", returnHubId: "destination", endsAt: offset(70) });
function book(input = bookingInput()) {
  return request(app).post("/api/bookings").set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID()).send({ ...initialRentalQuote, ...input });
}

function handover(id: string, action: "pickup" | "return") {
  return request(app).post(`/api/bookings/${id}/${action}`).set(csrf).set("Cookie", user)
    .send({ hubId: action === "pickup" ? "origin" : "destination", vehicleCode: "EV-1", confirmed: true });
}

const parkingInput = () => ({ hubId: "destination", parkingBayId: "bay-2", vehicleType: type, endsAt: offset(80) });
const chargingInput = () => ({ hubId: "destination", chargerId: "charger", vehicleType: type, startsAt: offset(30), endsAt: offset(80) });

function facility(kind: "parking" | "charging", input = kind === "parking" ? parkingInput() : chargingInput()) {
  return request(app).post(`/api/${kind}`).set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID()).send(input);
}

function facilityAction(id: string, action: string) {
  return request(app).post(`/api/parking/${id}/${action}`).set(csrf).set("Cookie", user);
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-operator-"));
  const url = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [executable], { env: { ...process.env, DATABASE_URL: url } });
  prisma = new PrismaClient({ datasourceUrl: url });
  peerPrisma = new PrismaClient({ datasourceUrl: url });
  app = createApp(prisma);
  peerApp = createApp(peerPrisma);
  const password = randomBytes(18).toString("hex");
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({
    data: [
      { id: "operator", email: "operator@example.test", role: "OPERATOR", displayName: "Operator", passwordHash },
      { id: "member", email: "member@example.test", role: "USER", displayName: "Member", passwordHash },
    ],
  });
  [operator, user] = await Promise.all(["operator", "member"].map(async (name) => {
    const response = await request(app).post("/api/auth/login").set(csrf).send({ email: `${name}@example.test`, password }).expect(200);
    return (response.headers["set-cookie"] as string[])[0].split(";", 1)[0];
  }));
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.hubServiceChange.deleteMany(), prisma.notification.deleteMany(), prisma.incident.deleteMany(),
    prisma.paymentTransaction.deleteMany(), prisma.paymentCharge.deleteMany(), prisma.chargingSession.deleteMany(),
    prisma.facilityReservation.deleteMany(),
    prisma.rental.deleteMany(), prisma.booking.deleteMany(), prisma.vehicle.deleteMany(),
    prisma.charger.deleteMany(), prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
  ]);
  await prisma.hub.createMany({ data: [
    { id: "origin", slug: "origin", name: "Hub lấy xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.80 },
    { id: "destination", slug: "destination", name: "Hub trả xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.81 },
  ] });
  await prisma.vehicle.createMany({ data: [
    { id: "ev", hubId: "origin", code: "EV-1", type, batteryLevel: 92 },
    { id: "low", hubId: "origin", code: "EV-2", type, batteryLevel: 15 },
  ] });
  await prisma.parkingBay.createMany({ data: [
    { id: "bay-1", hubId: "destination", code: "P1" }, { id: "bay-2", hubId: "destination", code: "P2" },
    { id: "bay-3", hubId: "destination", code: "P3" }, { id: "origin-bay", hubId: "origin", code: "P1" },
  ] });
  await prisma.charger.create({ data: { id: "charger", hubId: "destination", parkingBayId: "bay-3", code: "C1", vehicleType: type } });
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), peerPrisma?.$disconnect()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Operator overview and resource monitoring", () => {
  it("protects all monitoring views and updates with Operator role and CSRF", async () => {
    for (const path of ["/overview", "/hubs/origin", "/resources", "/resources/VEHICLE/ev", "/statistics",
      "/hubs/origin/services/RENTAL/affected?status=SUSPENDED"]) {
      await operatorGet(path, user).expect(403);
      await operatorGet(path, "").expect(401);
    }
    await request(app).patch("/api/operator/hubs/origin").set(csrf).set("Cookie", user).send({}).expect(403);
    await request(app).patch("/api/operator/hubs/origin").set("Cookie", operator).send({}).expect(403);
  });

  it("aggregates live booking, occupancy, charger reservations, battery and incidents", async () => {
    const { id: bookingId } = (await book().expect(201)).body.data;
    const parking = (await facility("parking").expect(201)).body.data;
    await facilityAction(parking.id, "check-in").expect(200);
    await facility("charging").expect(201);
    const incident = await request(app).post("/api/incidents").set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID())
      .send({ resourceKind: "VEHICLE", resourceId: "ev", description: "Xe phát tiếng động khi sử dụng." }).expect(201);
    const first = (await operatorGet("/overview").expect(200)).body.data;
    expect(first).toMatchObject({
      asOf: expect.any(String),
      totals: {
        hubs: 2,
        vehicles: { total: 2, available: 1, reserved: 1, inUse: 0, unavailable: 0, activeRentals: 0 },
        parking: { total: 4, available: 1, reserved: 2, occupied: 1, unavailable: 0 },
        charging: { total: 1, available: 0, reserved: 1, inUse: 0 },
        incidents: { open: 1, inProgress: 0 },
        battery: { low: 1, sampleSize: 2 },
      },
    });
    expect(first.alerts).toContainEqual(expect.objectContaining({ kind: "LOW_BATTERY" }));
    await request(app).patch(`/api/operator/incidents/${incident.body.data.id}`).set(csrf).set("Cookie", operator)
      .set("Idempotency-Key", randomUUID()).send({ expectedVersion: 1, status: "IN_PROGRESS" }).expect(200);
    await handover(bookingId, "pickup").expect(200);
    await prisma.vehicle.update({ where: { id: "low" }, data: { status: "IN_USE" } });
    const next = (await operatorGet("/overview").expect(200)).body.data;
    expect(next.totals.incidents).toEqual({ open: 0, inProgress: 1 });
    expect(next.totals.vehicles).toMatchObject({ inUse: 2, activeRentals: 1, reserved: 0 });
  });

  it("filters resources and gets recorded bookings and incidents for the resource", async () => {
    const { id: bookingId } = (await book().expect(201)).body.data;
    const incident = await request(app).post("/api/incidents").set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID())
      .send({ resourceKind: "VEHICLE", resourceId: "ev", description: "Xe phát tiếng động khi sử dụng." }).expect(201);
    const list = (await operatorGet("/resources").query({ hubId: "origin", kind: "VEHICLE", status: "RESERVED" }).expect(200)).body.data.resources;
    expect(list).toEqual([expect.objectContaining({ id: "ev", kind: "VEHICLE", status: "RESERVED" })]);
    const detail = (await operatorGet("/resources/VEHICLE/ev").expect(200)).body.data;
    expect(detail).toMatchObject({
      id: "ev", physicalStatus: "AVAILABLE", status: "RESERVED", batteryLevel: 92, availableForNewRequests: false,
      commitments: [expect.objectContaining({ id: bookingId })],
      incidents: [expect.objectContaining({ id: incident.body.data.id })],
    });
    await operatorGet("/resources/CHARGER/missing").expect(404);
    await operatorGet("/resources/VEHICLE/charger").expect(404);
    await operatorGet("/resources").query({ kind: "WIDGET" }).expect(400);
  });
});

describe("Hub editing and service availability", () => {
  it("edits the allowed fields, preserves identity and coordinates, and rejects stale or invalid updates", async () => {
    const patch = (body: object) => request(app).patch("/api/operator/hubs/origin").set(csrf).set("Cookie", operator).send(body);
    const original = (await operatorGet("/hubs/origin").expect(200)).body.data;
    expect(original).toMatchObject({ id: "origin", slug: "origin", latitude: 10.87, longitude: 106.8, managementVersion: 1 });
    await patch({ expectedVersion: 1, name: "  ", address: "Khu nội khu" }).expect(400);
    await patch({ expectedVersion: 1, name: "Tên hợp lệ", address: "Khu nội khu", latitude: 0 }).expect(400);
    await patch({ expectedVersion: 1, name: "Tên hợp lệ", address: "Khu nội khu", slug: "other" }).expect(400);
    const saved = (await patch({ expectedVersion: 1, name: "Ga nội khu", address: "ĐHQG-HCM, Cổng 2" }).expect(200)).body.data;
    expect(saved).toMatchObject({ id: original.id, slug: original.slug, name: "Ga nội khu", address: "ĐHQG-HCM, Cổng 2", managementVersion: 2 });
    await patch({ expectedVersion: 1, name: "Bản ghi cũ", address: "Cổng 1" }).expect(409);
    const publicHub = (await request(app).get("/api/hubs/origin").expect(200)).body.data;
    expect(publicHub).toMatchObject({ name: "Ga nội khu", latitude: original.latitude, longitude: original.longitude });
  });

  it("previews and applies a rental suspension without cancelling or releasing a confirmed booking", async () => {
    const { id } = (await book().expect(201)).body.data;
    const proposed = (await operatorGet("/hubs/origin/services/RENTAL/affected").query({ status: "SUSPENDED" }).expect(200)).body.data;
    expect(proposed).toMatchObject({
      managementVersion: 1, currentStatus: "AVAILABLE", proposedStatus: "SUSPENDED",
      affected: [expect.objectContaining({ id, kind: "BOOKING", status: "CONFIRMED" })],
    });
    const result = (await serviceChange("origin", "RENTAL", "SUSPENDED").expect(200)).body.data;
    expect(result).toMatchObject({
      hub: { rentalStatus: "SUSPENDED", managementVersion: 2, breakdown: { vehicles: { acceptingNew: 0, available: 1, reserved: 1 } } },
      affected: [expect.objectContaining({ id })],
    });
    expect(await prisma.booking.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: "CONFIRMED", returnBayId: "bay-1" });
    expect(await prisma.notification.count({ where: { topic: "BOOKING" } })).toBe(1);
    const vehicles = await request(app).get("/api/vehicles?hub=origin&status=AVAILABLE").expect(200);
    expect(vehicles.body.data).toEqual([]);
    const journey = await request(app).post("/api/journeys/plan").send({
      origin: { latitude: 10.87, longitude: 106.80 }, destination: { latitude: 10.87, longitude: 106.81 },
    }).expect(200);
    expect(journey.body.data.options).toEqual([]);
    await book(bookingInput("low")).expect(409);
    await handover(id, "pickup").expect(409);
    await serviceChange("origin", "RENTAL", "RESTRICTED", 2).expect(200);
    await book(bookingInput("low")).expect(409);
    await handover(id, "pickup").expect(200);
    await serviceChange("origin", "RENTAL", "SUSPENDED", 3).expect(200);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe("ACTIVE");
    await handover(id, "return").expect(200);
  });

  it("rechecks service state after preview and lists charging and return holds when parking closes", async () => {
    const { id: bookingId } = (await book().expect(201)).body.data;
    const { id: chargingId } = (await facility("charging").expect(201)).body.data;
    const input = parkingInput();
    await request(app).post("/api/parking/preview").set(csrf).set("Cookie", user).send(input).expect(200);
    const preview = (await operatorGet("/hubs/destination/services/PARKING/affected").query({ status: "SUSPENDED" }).expect(200)).body.data;
    expect(preview.affected).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: bookingId, kind: "BOOKING" }), expect.objectContaining({ id: chargingId, kind: "CHARGING" }),
    ]));
    const chargerImpact = (await operatorGet("/hubs/destination/services/CHARGING/affected").query({ status: "SUSPENDED" }).expect(200)).body.data;
    expect(chargerImpact.affected).toEqual([expect.objectContaining({ id: chargingId })]);
    await serviceChange("destination", "PARKING", "SUSPENDED").expect(200);
    await facility("parking", input).expect(409);
    await facility("charging").expect(409);
    expect((await prisma.facilityReservation.findUniqueOrThrow({ where: { id: chargingId } })).status).toBe("CONFIRMED");
    const hub = (await request(app).get("/api/hubs/destination").expect(200)).body.data;
    expect(hub.counts).toMatchObject({ availableParkingBays: 0, availableChargers: 0 });
    expect(hub.parkingBays).toContainEqual(expect.objectContaining({ id: "bay-1", status: "RESERVED" }));
    await handover(bookingId, "pickup").expect(200);
    await handover(bookingId, "return").expect(409);
    await serviceChange("destination", "PARKING", "RESTRICTED", 2).expect(200);
    await handover(bookingId, "return").expect(200);
  });

  it("keeps parking checkout possible and honors confirmed parking only when limited service permits it", async () => {
    const { id } = (await facility("parking").expect(201)).body.data;
    await serviceChange("destination", "PARKING", "SUSPENDED").expect(200);
    await facilityAction(id, "check-in").expect(409);
    expect((await prisma.facilityReservation.findUniqueOrThrow({ where: { id } })).status).toBe("CONFIRMED");
    await serviceChange("destination", "PARKING", "RESTRICTED", 2).expect(200);
    await facility("parking", { ...parkingInput(), parkingBayId: "bay-1" }).expect(409);
    await facilityAction(id, "check-in").expect(200);
    await serviceChange("destination", "PARKING", "SUSPENDED", 3).expect(200);
    await facilityAction(id, "check-out").expect(200);
    expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "bay-2" } })).status).toBe("AVAILABLE");
    const restored = await serviceChange("destination", "PARKING", "AVAILABLE", 4).expect(200);
    expect(restored.body.data.hub.parkingStatus).toBe("AVAILABLE");
    await facility("parking").expect(201);
  });

  it("serializes conflicting changes and rolls back the Hub status if the audit write fails", async () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER test_fail_service_change BEFORE INSERT ON HubServiceChange
      BEGIN SELECT RAISE(ABORT, 'injected service log failure'); END`);
    try {
      await serviceChange("origin", "RENTAL", "SUSPENDED").expect(500);
      expect((await prisma.hub.findUniqueOrThrow({ where: { id: "origin" } })))
        .toMatchObject({ rentalStatus: "AVAILABLE", managementVersion: 1 });
      expect(await prisma.hubServiceChange.count()).toBe(0);
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER test_fail_service_change");
      errors.mockRestore();
    }
    const wins = await Promise.all([
      serviceChange("origin", "RENTAL", "SUSPENDED"),
      serviceChange("origin", "RENTAL", "RESTRICTED", 1, peerApp),
    ]);
    expect(wins.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.hubServiceChange.count()).toBe(1);
    const [{ toStatus, reason }] = await prisma.hubServiceChange.findMany();
    expect(reason).toBe("Kiểm tra thiết bị tại Hub.");
    expect((await prisma.hub.findUniqueOrThrow({ where: { id: "origin" } }))).toMatchObject({ rentalStatus: toStatus, managementVersion: 2 });
  });
});

describe("Historical statistics", () => {
  it("reports only persisted operations and sums overlapping actual time by Hub and period", async () => {
    await prisma.booking.create({ data: {
      id: "historic-booking", userId: "member", vehicleId: "ev", pickupHubId: "origin", returnHubId: "destination",
      returnBayId: "bay-1", startsAt: historicalDate(10), endsAt: historicalDate(150), pickupExpiresAt: historicalDate(30),
      createdAt: historicalDate(0), status: "COMPLETED", idempotencyKey: "past-rent", requestFingerprint: "past-rent",
      rental: { create: { startedAt: historicalDate(10), returnedAt: historicalDate(110) } },
    } });
    await prisma.facilityReservation.createMany({ data: [
      { userId: "member", kind: "PARKING", vehicleType: type, status: "COMPLETED", hubId: "destination", parkingBayId: "bay-2",
        startsAt: historicalDate(45), endsAt: historicalDate(115), arrivalExpiresAt: historicalDate(70),
        checkedInAt: historicalDate(50), checkedOutAt: historicalDate(130), createdAt: historicalDate(20),
        idempotencyKey: "past-parking", requestFingerprint: "past-parking" },
      { id: "historic-charging", userId: "member", kind: "CHARGING", vehicleType: type, hubId: "destination", parkingBayId: "bay-3", chargerId: "charger",
        startsAt: historicalDate(85), endsAt: historicalDate(180), createdAt: historicalDate(80),
        idempotencyKey: "past-charging", requestFingerprint: "past-charging" },
    ] });
    await prisma.chargingSession.create({ data: {
      reservationId: "historic-charging", status: "COMPLETED",
      startedAt: historicalDate(85), endedAt: historicalDate(115), releasedAt: historicalDate(125),
    } });
    const interval = { startsAt: historicalDate(0).toISOString(), endsAt: historicalDate(120).toISOString() };
    const result = (await operatorGet("/statistics").query(interval).expect(200)).body.data;
    expect(result).toMatchObject({ period: interval, totals: {
      vehicleBookings: 1, rentalsCompleted: 1, parkingReservations: 1, parkingCheckIns: 1, chargingReservations: 1,
      rentalMinutes: 100, parkingMinutes: 70, chargingSessionsStarted: 1, chargingMinutes: 30,
    }, coverage: { chargingSessions: "RECORDED", historicalCapacity: "UNAVAILABLE" } });
    const scoped = (await operatorGet("/statistics").query({ ...interval, hubId: "origin" }).expect(200)).body.data;
    expect(scoped.hubs).toEqual([expect.objectContaining({ hub: expect.objectContaining({ id: "origin" }), parkingReservations: 0 })]);
    expect(scoped.totals).toMatchObject({
      vehicleBookings: 1, rentalsCompleted: 1, rentalMinutes: 100,
      chargingReservations: 0, chargingSessionsStarted: 0, chargingMinutes: 0,
    });
    const clipped = (await operatorGet("/statistics").query({
      startsAt: historicalDate(30).toISOString(), endsAt: historicalDate(90).toISOString(),
    }).expect(200)).body.data;
    expect(clipped.totals).toMatchObject({
      vehicleBookings: 0, rentalsCompleted: 0, parkingReservations: 0, parkingCheckIns: 1, chargingReservations: 1,
      rentalMinutes: 60, parkingMinutes: 40, chargingSessionsStarted: 1, chargingMinutes: 5,
    });
    const overlap = (await operatorGet("/statistics").query({
      startsAt: historicalDate(90).toISOString(), endsAt: historicalDate(120).toISOString(), hubId: "destination",
    }).expect(200)).body.data;
    expect(overlap.totals).toMatchObject({ chargingSessionsStarted: 0, chargingMinutes: 25 });
  });

  it("identifies unavailable history and rejects malformed periods or invalid Hub IDs", async () => {
    const interval = { startsAt: historicalDate(0).toISOString(), endsAt: historicalDate(120).toISOString() };
    const result = (await operatorGet("/statistics").query(interval).expect(200)).body.data;
    expect(result.coverage).toMatchObject({ state: "NO_DATA", chargingSessions: "NO_DATA", historicalCapacity: "UNAVAILABLE" });
    expect(Object.values(result.totals).every((value) => value === 0)).toBe(true);
    await operatorGet("/statistics").query({ ...interval, hubId: "unlisted" }).expect(404);
    await operatorGet("/statistics").query({ startsAt: interval.endsAt, endsAt: interval.startsAt }).expect(400);
    await operatorGet("/statistics").query({ ...interval, startsAt: "2024-01-01T00:00:00" }).expect(400);
  });
});
