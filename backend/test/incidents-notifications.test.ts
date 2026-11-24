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
const vehicleType = "ELECTRIC_BICYCLE";
const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const sampleReport = { resourceKind: "VEHICLE", resourceId: "ev", description: "Phanh trước phát tiếng động khi sử dụng." };
const time = (offset: number) => new Date(Date.now() + offset * 60_000).toISOString();

let directory: string | undefined;
let prisma: PrismaClient;
let peerPrisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let peerApp: ReturnType<typeof createApp>;
let member: string;
let other: string;
let operator: string;

function report(body = sampleReport, cookie = member, key = randomUUID(), application = app) {
  return request(application).post("/api/incidents").set(csrf).set("Cookie", cookie).set("Idempotency-Key", key).send(body);
}

function updateIncident(id: string, body: object, cookie = operator, key = randomUUID(), application = app) {
  return request(application).patch(`/api/operator/incidents/${id}`).set(csrf).set("Cookie", cookie).set("Idempotency-Key", key).send(body);
}

function inbox(cookie = member, topic?: string) {
  return request(app).get("/api/notifications").set("Cookie", cookie).query(topic ? { topic } : {});
}

function incidentDetail(id: string, cookie = member) {
  return request(app).get(`/api/incidents/${id}`).set("Cookie", cookie);
}

const bookingInput = () => ({ vehicleId: "ev", pickupHubId: "origin", returnHubId: "destination", endsAt: time(60) });
function book(body = bookingInput(), key = randomUUID(), application = app) {
  return request(application).post("/api/bookings").set(csrf).set("Cookie", member).set("Idempotency-Key", key).send({ ...initialRentalQuote, ...body });
}

function bookingAction(id: string, action: "cancel" | "pickup" | "return", hubId?: string) {
  const operation = request(app).post(`/api/bookings/${id}/${action}`).set(csrf).set("Cookie", member);
  return hubId ? operation.send({ hubId, vehicleCode: "EV-1", confirmed: true }) : operation;
}

function reserve(kind: "parking" | "charging") {
  const input = { hubId: "destination", vehicleType, endsAt: time(80) };
  return request(app).post(`/api/${kind}`).set(csrf).set("Cookie", member).set("Idempotency-Key", randomUUID())
    .send(kind === "parking" ? { ...input, parkingBayId: "bay" } : { ...input, chargerId: "charger", startsAt: time(20) });
}

function useFacility(kind: "parking" | "charging", id: string, action: string) {
  return request(app).post(`/api/${kind}/${id}/${action}`).set(csrf).set("Cookie", member);
}

function startPayment(service: "PARKING" | "CHARGING", referenceId: string, key = randomUUID()) {
  return request(app).post("/api/payments").set(csrf).set("Cookie", member).set("Idempotency-Key", key).send({ service, referenceId });
}

function finishPayment(id: string, outcome: "SUCCESS" | "FAILURE") {
  return request(app).post(`/api/payments/${id}/confirm`).set(csrf).set("Cookie", member).send({ outcome });
}

async function failNotification(topic: string, work: () => Promise<void>) {
  const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
  await prisma.$executeRawUnsafe(`CREATE TRIGGER test_fail_notification BEFORE INSERT ON Notification
    WHEN NEW.topic = '${topic}' BEGIN SELECT RAISE(ABORT, 'injected notification failure'); END`);
  try {
    await work();
  } finally {
    await prisma.$executeRawUnsafe("DROP TRIGGER test_fail_notification");
    consoleError.mockRestore();
  }
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-incidents-notifications-"));
  const databaseUrl = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });
  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  peerPrisma = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);
  peerApp = createApp(peerPrisma);
  const password = randomBytes(18).toString("hex");
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { id: "member", email: "member@example.test", role: "USER", displayName: "Reporter", passwordHash },
    { id: "other", email: "other@example.test", role: "USER", displayName: "Another User", passwordHash },
    { id: "operator", email: "operator@example.test", role: "OPERATOR", displayName: "Operator", passwordHash },
  ] });
  const cookies = await Promise.all(["member", "other", "operator"].map(async (name) => {
    const response = await request(app).post("/api/auth/login").set(csrf).send({ email: `${name}@example.test`, password }).expect(200);
    return (response.headers["set-cookie"] as string[])[0].split(";", 1)[0];
  }));
  [member, other, operator] = cookies;
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.notification.deleteMany(), prisma.incident.deleteMany(), prisma.paymentTransaction.deleteMany(), prisma.paymentCharge.deleteMany(),
    prisma.facilityReservation.deleteMany(), prisma.rental.deleteMany(), prisma.booking.deleteMany(), prisma.vehicle.deleteMany(),
    prisma.charger.deleteMany(), prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
  ]);
  await prisma.hub.createMany({ data: [
    { id: "origin", slug: "origin", name: "Hub lấy xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.80 },
    { id: "destination", slug: "destination", name: "Hub trả xe", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.81 },
  ] });
  await prisma.parkingBay.create({ data: { id: "bay", hubId: "destination", code: "P1" } });
  await prisma.charger.create({ data: { id: "charger", hubId: "destination", parkingBayId: "bay", code: "C1", vehicleType } });
  await prisma.vehicle.create({ data: { id: "ev", hubId: "origin", code: "EV-1", type: vehicleType, batteryLevel: 95 } });
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), peerPrisma?.$disconnect()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Personal notifications", () => {
  it("returns an empty inbox, validates filters, and requires a User session", async () => {
    expect((await inbox().expect(200)).body.data).toEqual([]);
    expect((await inbox(member, "INCIDENT").expect(200)).body.data).toEqual([]);
    await inbox(member, "UNKNOWN").expect(400);
    await inbox("").expect(401);
    await inbox(operator).expect(403);
  });

  it("returns a safe error when storage fails and accepts retry once restored", async () => {
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe("ALTER TABLE Notification RENAME TO OfflineNotification");
    try {
      const failure = await inbox().expect(500);
      expect(failure.body.error.code).toBe("INTERNAL_ERROR");
    } finally {
      await prisma.$executeRawUnsafe("ALTER TABLE OfflineNotification RENAME TO Notification");
      errorLog.mockRestore();
    }
    expect((await inbox().expect(200)).body.data).toEqual([]);
  });

  it("records actual booking confirmation, pickup and return once and keeps the inbox private", async () => {
    const key = randomUUID();
    const input = bookingInput();
    const results = await Promise.all([book(input, key), book(input, key, peerApp)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 201]);
    const { id } = results[0].body.data;
    const initial = (await inbox(member, "BOOKING").expect(200)).body.data;
    expect(initial).toEqual([expect.objectContaining({ title: expect.any(String), summary: expect.any(String), createdAt: expect.any(String) })]);
    const link = `/user/bookings/${id}`;
    const { body } = await request(app).get(`/api/notifications/${initial[0].id}`).set("Cookie", member).expect(200);
    expect(body.data).toMatchObject({ id: initial[0].id, topic: "BOOKING", body: expect.any(String), href: link });
    expect(body.data).not.toHaveProperty("userId");
    expect(body.data).not.toHaveProperty("eventKey");
    await request(app).get(`/api/notifications/${initial[0].id}`).set("Cookie", other).expect(404);
    expect((await inbox(other).expect(200)).body.data).toEqual([]);
    await bookingAction(id, "pickup", "origin").expect(200);
    await bookingAction(id, "pickup", "origin").expect(409);
    await bookingAction(id, "return", "destination").expect(200);
    await book(input, key).expect(200);
    const all = (await inbox(member, "BOOKING").expect(200)).body.data;
    expect(all).toHaveLength(3);
    expect(all.every(({ href }: { href: string }) => href === link)).toBe(true);
  });

  it("emits a cancellation from a booking and preserves event and rental atomicity on rollback", async () => {
    const key = randomUUID();
    const input = bookingInput();
    await failNotification("BOOKING", async () => {
      await book(input, key).expect(500);
      expect(await prisma.booking.count()).toBe(0);
      expect(await prisma.notification.count()).toBe(0);
    });
    const { id } = (await book(input, key).expect(201)).body.data;
    await bookingAction(id, "cancel").expect(200);
    expect((await inbox().expect(200)).body.data).toHaveLength(2);
  });

  it("writes notifications for parking confirmation, checkout and actual payment outcomes", async () => {
    const { id } = (await reserve("parking").expect(201)).body.data;
    await useFacility("parking", id, "check-in").expect(200);
    await useFacility("parking", id, "check-out").expect(200);
    await useFacility("parking", id, "check-out").expect(200);
    const parkingItems = (await inbox(member, "PARKING").expect(200)).body.data;
    expect(parkingItems.length).toBeGreaterThanOrEqual(2);
    expect(parkingItems.every(({ href }: { href: string }) => href === `/user/parking/reservations/${id}`)).toBe(true);

    const key = randomUUID();
    const first = (await startPayment("PARKING", id, key).expect(201)).body.data;
    await startPayment("PARKING", id, key).expect(200);
    await finishPayment(first.id, "FAILURE").expect(200);
    const second = (await startPayment("PARKING", id).expect(201)).body.data;
    await finishPayment(second.id, "SUCCESS").expect(200);
    await finishPayment(second.id, "SUCCESS").expect(200);
    const paymentItems = (await inbox(member, "PAYMENT").expect(200)).body.data;
    expect(paymentItems).toHaveLength(4);
    expect(paymentItems.every(({ href }: { href: string }) => href === `/user/payments/parking/${id}`)).toBe(true);
    expect((await inbox(other).expect(200)).body.data).toEqual([]);
  });

  it("records both charging cancellation and cancellation of its pending mock payment only once", async () => {
    const { id } = (await reserve("charging").expect(201)).body.data;
    await startPayment("CHARGING", id).expect(201);
    await useFacility("charging", id, "cancel").expect(200);
    await useFacility("charging", id, "cancel").expect(200);
    expect((await inbox(member, "CHARGING").expect(200)).body.data).toHaveLength(2);
    expect((await inbox(member, "PAYMENT").expect(200)).body.data).toHaveLength(2);
  });
});

describe("Incident reporting and tracking", () => {
  it("creates one report and receipt on concurrent retries, returns a private timeline, and leaves inventory alone", async () => {
    const key = randomUUID();
    const results = await Promise.all([report(sampleReport, member, key), report(sampleReport, member, key, peerApp)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 201]);
    const { id } = results[0].body.data;
    expect(results[1].body.data.id).toBe(id);
    expect((await incidentDetail(id).expect(200)).body.data).toMatchObject({
      id, status: "OPEN", version: 1, description: sampleReport.description,
      resource: { id: "ev", kind: "VEHICLE" }, history: [{ status: "OPEN" }],
    });
    expect((await inbox(member, "INCIDENT").expect(200)).body.data).toEqual([
      expect.objectContaining({ href: `/user/incidents/${id}` }),
    ]);
    expect((await request(app).get("/api/incidents").set("Cookie", member).expect(200)).body.data).toEqual([expect.objectContaining({ id })]);
    expect((await request(app).get("/api/incidents").set("Cookie", other).expect(200)).body.data).toEqual([]);
    await incidentDetail(id, other).expect(404);
    await report({ ...sampleReport, description: "Báo cáo thay đổi." }, member, key).expect(409);
    expect((await prisma.vehicle.findUniqueOrThrow({ where: { id: "ev" } })).status).toBe("AVAILABLE");
  });

  it("validates the report, authentication, resource existence and resource kind", async () => {
    await report(sampleReport, "").expect(401);
    await report(sampleReport, operator).expect(403);
    await report({ ...sampleReport, description: " " }).expect(400);
    await request(app).post("/api/incidents").set("Cookie", member).send(sampleReport).expect(403);
    const missing = await report({ ...sampleReport, resourceId: "absent" });
    expect([400, 404]).toContain(missing.status);
    const wrongKind = await report({ ...sampleReport, resourceKind: "HUB" });
    expect([400, 404]).toContain(wrongKind.status);
    await report({ ...sampleReport, resourceKind: "UNKNOWN" }).expect(400);
    expect(await prisma.incident.count()).toBe(0);
    expect(await prisma.notification.count()).toBe(0);
  });

  it("returns public inventory targets and restricts private booking and reservation targets to their owner", async () => {
    const catalog = async (kind: string, cookie: string) =>
      (await request(app).get("/api/incidents/resources").query({ kind }).set("Cookie", cookie).expect(200)).body.data;
    expect(await catalog("PARKING_BAY", other)).toContainEqual(expect.objectContaining({ id: "bay", label: expect.any(String) }));
    expect(await catalog("CHARGER", other)).toContainEqual(expect.objectContaining({ id: "charger" }));
    const { id: bookingId } = (await book().expect(201)).body.data;
    expect(await catalog("BOOKING", member)).toContainEqual(expect.objectContaining({ id: bookingId }));
    expect(await catalog("BOOKING", other)).toEqual([]);
    const privateBooking = { ...sampleReport, resourceKind: "BOOKING", resourceId: bookingId };
    const denied = await report(privateBooking, other);
    expect([400, 404]).toContain(denied.status);
    await report(privateBooking).expect(201);
    await bookingAction(bookingId, "cancel").expect(200);
    const { id: reservationId } = (await reserve("charging").expect(201)).body.data;
    expect(await catalog("RESERVATION", member)).toContainEqual(expect.objectContaining({ id: reservationId }));
    expect(await catalog("RESERVATION", other)).toEqual([]);
    await report({ ...sampleReport, resourceKind: "RESERVATION", resourceId: reservationId }).expect(201);
  });

  it("lets only Operators filter and classify reports, recording a timeline entry without notifying for classification alone", async () => {
    const { id } = (await report().expect(201)).body.data;
    const list = (cookie: string) => request(app).get("/api/operator/incidents").set("Cookie", cookie);
    await list(member).expect(403);
    await list("").expect(401);
    await updateIncident(id, { expectedVersion: 1, category: "EQUIPMENT" }, member).expect(403);
    const detail = await request(app).get(`/api/operator/incidents/${id}`).set("Cookie", operator).expect(200);
    expect(detail.body.data.reporter).toMatchObject({ id: "member", displayName: "Reporter" });
    const classified = await updateIncident(id, { expectedVersion: 1, category: "EQUIPMENT" }).expect(200);
    expect(classified.body.data).toMatchObject({ category: "EQUIPMENT", status: "OPEN", version: 2 });
    expect((await list(operator).query({ status: "OPEN", resourceKind: "VEHICLE", category: "EQUIPMENT" }).expect(200)).body.data)
      .toEqual([expect.objectContaining({ id })]);
    expect((await list(operator).query({ status: "RESOLVED" }).expect(200)).body.data).toEqual([]);
    await list(operator).query({ status: "BROKEN" }).expect(400);
    expect((await inbox(member, "INCIDENT").expect(200)).body.data).toHaveLength(1);
  });

  it("validates status transitions and the resolution and gives the reporter the progress and outcome", async () => {
    const id = (await report().expect(201)).body.data.id;
    const skip = await updateIncident(id, { expectedVersion: 1, status: "RESOLVED", resolution: "Đã kiểm tra." });
    expect([400, 409]).toContain(skip.status);
    const progress = await updateIncident(id, { expectedVersion: 1, status: "IN_PROGRESS", note: "Đang kiểm tra bộ phanh." }).expect(200);
    expect(progress.body.data).toMatchObject({ status: "IN_PROGRESS", version: 2 });
    const invalid = await updateIncident(id, { expectedVersion: 2, status: "RESOLVED" });
    expect([400, 409]).toContain(invalid.status);
    const resolved = await updateIncident(id, { expectedVersion: 2, status: "RESOLVED", resolution: "Đã điều chỉnh và thử lại bộ phanh." }).expect(200);
    expect(resolved.body.data).toMatchObject({ status: "RESOLVED", version: 3 });
    const reopen = await updateIncident(id, { expectedVersion: 3, status: "OPEN" });
    expect([400, 409]).toContain(reopen.status);
    const tracked = (await incidentDetail(id).expect(200)).body.data;
    expect(tracked).not.toHaveProperty("reporter");
    expect(tracked.resolution).toBe("Đã điều chỉnh và thử lại bộ phanh.");
    expect(tracked.history).toEqual([
      expect.objectContaining({ status: "OPEN" }),
      expect.objectContaining({ status: "IN_PROGRESS", note: "Đang kiểm tra bộ phanh." }),
      expect.objectContaining({ status: "RESOLVED", resolution: tracked.resolution }),
    ]);
    expect((await inbox(member, "INCIDENT").expect(200)).body.data).toHaveLength(3);
    expect((await inbox(other).expect(200)).body.data).toEqual([]);
  });

  it("serializes competing Operator updates and suppresses no-ops, duplicate requests and stale versions", async () => {
    const id = (await report().expect(201)).body.data.id;
    const key = randomUUID();
    const input = { expectedVersion: 1, status: "IN_PROGRESS", note: "Đang kiểm tra." };
    const results = await Promise.all([
      updateIncident(id, input, operator, key),
      updateIncident(id, input, operator, key, peerApp),
    ]);
    expect(results.map(({ status }) => status)).toEqual([200, 200]);
    expect(results.map(({ body }) => body.data.version)).toEqual([2, 2]);
    await updateIncident(id, { ...input, note: "Nội dung thay đổi." }, operator, key).expect(409);
    await updateIncident(id, { expectedVersion: 1, category: "OTHER" }).expect(409);
    const unchanged = await updateIncident(id, { expectedVersion: 2, status: "IN_PROGRESS", note: "Đang kiểm tra." }).expect(200);
    expect(unchanged.body.data).toMatchObject({ version: 2, status: "IN_PROGRESS" });
    expect(await prisma.incidentUpdate.count()).toBe(2);
    expect((await inbox(member, "INCIDENT").expect(200)).body.data).toHaveLength(2);
  });

  it("rolls back receipt, report or Operator progress if notification creation fails", async () => {
    const key = randomUUID();
    await failNotification("INCIDENT", async () => {
      await report(sampleReport, member, key).expect(500);
      expect(await prisma.incident.count()).toBe(0);
      expect(await prisma.incidentUpdate.count()).toBe(0);
    });
    const id = (await report(sampleReport, member, key).expect(201)).body.data.id;
    const progress = { expectedVersion: 1, status: "IN_PROGRESS" };
    const updateKey = randomUUID();
    await failNotification("INCIDENT", async () => {
      await updateIncident(id, progress, operator, updateKey).expect(500);
      expect((await incidentDetail(id).expect(200)).body.data).toMatchObject({ status: "OPEN", version: 1 });
      expect(await prisma.incidentUpdate.count()).toBe(1);
      expect(await prisma.notification.count()).toBe(1);
    });
    await updateIncident(id, progress, operator, updateKey).expect(200);
    expect(await prisma.incidentUpdate.count()).toBe(2);
    expect(await prisma.notification.count()).toBe(2);
  });
});
