import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient, type VehicleType } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { initialRentalQuote } from "./booking-quote-fixture.js";
import { hashPassword } from "../src/domain/password.js";
import { assessRedistribution, suggestRedistribution, type RedistributionHub } from "../src/domain/vehicle-redistribution.js";

const useBike = "ELECTRIC_BICYCLE";
const useMotorcycle = "ELECTRIC_MOTORCYCLE";

function candidate(id: string, type: VehicleType = useBike, batteryLevel = 80, eligible = true, hasProposal = false) {
  return { id, type, batteryLevel, eligible, hasProposal };
}

function assetHub(id: string, longitude: number, vehicles: RedistributionHub["vehicles"] = [], overrides: Partial<RedistributionHub> = {}) {
  return {
    id, latitude: 10.87, longitude, vehicles,
    canSend: true, canReceive: true, freeArrivalBays: 1,
    upcomingPickups: { ELECTRIC_BICYCLE: 0, ELECTRIC_MOTORCYCLE: 0 },
    recentPickups: { ELECTRIC_BICYCLE: 0, ELECTRIC_MOTORCYCLE: 0 },
    ...overrides,
  };
}

describe("Explainable redistribution algorithm", () => {
  it("uses observed bookings and eligible stock to identify shortages and surpluses", () => {
    const source = assetHub("source", 106.80, [candidate("a"), candidate("b"), candidate("committed", useBike, 60, false)]);
    const destination = assetHub("destination", 106.81, [], {
      upcomingPickups: { ELECTRIC_BICYCLE: 2, ELECTRIC_MOTORCYCLE: 0 },
    });
    const byHub = assessRedistribution([source, destination], 1);
    expect(byHub[0].types[0]).toMatchObject({ available: 0, target: 2, shortage: 2, upcomingPickups: 2 });
    expect(byHub[1].types[0]).toMatchObject({ total: 3, available: 2, target: 1, surplus: 1 });
    expect(suggestRedistribution([source, destination], 1)).toEqual([expect.objectContaining({
      sourceHubId: "source", destinationHubId: "destination", vehicleId: "a", priority: 210, distanceKm: expect.any(Number),
      reason: expect.stringContaining("2 lượt nhận đã đặt"),
    })]);
  });

  it("breaks ties deterministically by distance, battery and ID", () => {
    const near = assetHub("near", 106.80, [candidate("battery-90", useBike, 90), candidate("battery-85", useBike, 85)]);
    const far = assetHub("far", 106.77, [candidate("battery-100", useBike, 100), candidate("battery-70", useBike, 70)]);
    const target = assetHub("target", 106.81);
    const results = suggestRedistribution([near, far, target], 1);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ vehicleId: "battery-90", sourceHubId: "near", destinationHubId: "target" });
    expect(suggestRedistribution([target, far, { ...near, vehicles: near.vehicles.slice().reverse() }], 1)).toEqual(results);
  });

  it("shares parking capacity across vehicle types and chooses the largest actual need", () => {
    const source = assetHub("source", 106.80, [
      candidate("bike-1"), candidate("bike-2"), candidate("motorcycle-1", useMotorcycle), candidate("motorcycle-2", useMotorcycle),
    ]);
    const target = assetHub("target", 106.81, [], {
      upcomingPickups: { ELECTRIC_BICYCLE: 0, ELECTRIC_MOTORCYCLE: 3 },
    });
    expect(suggestRedistribution([source, target], 1)).toEqual([expect.objectContaining({ vehicleId: "motorcycle-1" })]);
    expect(suggestRedistribution([source, { ...target, freeArrivalBays: 0 }], 1)).toEqual([]);
    expect(suggestRedistribution([source, { ...target, canReceive: false }], 1)).toEqual([]);
  });

  it("accounts for unapproved proposals without suggesting the same vehicle or destination bay again", () => {
    const source = assetHub("source", 106.80, [candidate("suggested", useBike, 90, true, true), candidate("b"), candidate("c")]);
    const target = assetHub("target", 106.81, [], {
      upcomingPickups: { ELECTRIC_BICYCLE: 2, ELECTRIC_MOTORCYCLE: 0 },
    });
    expect(suggestRedistribution([source, target], 1, [{
      vehicleId: "suggested", vehicleType: useBike, state: "PROPOSED", sourceHubId: "source", destinationHubId: "target",
    }])).toEqual([]);
  });
});

const csrf = { "X-CSRF-Protection": "1" };
const migration = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const period = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const transferRoot = "/api/operator/transfers";

describe("Operator vehicle transfer lifecycle", () => {
  let temporary: string | undefined;
  let prisma: PrismaClient;
  let peerPrisma: PrismaClient;
  let app: ReturnType<typeof createApp>;
  let peerApp: ReturnType<typeof createApp>;
  let operator: string;
  let peerOperator: string;
  let user: string;

  const jsonPost = (application: ReturnType<typeof createApp>, path: string, cookie: string, body: object) =>
    request(application).post(path).set(csrf).set("Cookie", cookie).send(body);
  const mutate = (id: string, action: string, version: number, options: {
    app?: ReturnType<typeof createApp>; cookie?: string; confirmed?: boolean; note?: string;
  } = {}) => jsonPost(options.app ?? app, `${transferRoot}/${id}/${action}`, options.cookie ?? operator, {
    expectedVersion: version, confirmed: options.confirmed, note: options.note,
  });
  const suggest = async () => (await jsonPost(app, `${transferRoot}/suggestions`, operator, {}).expect(200)).body.data;
  const suggested = async () => {
    const proposals = await suggest();
    expect(proposals).toHaveLength(1);
    return proposals[0];
  };

  beforeAll(async () => {
    temporary = await mkdtemp(join(tmpdir(), "emobility-transfer-tests-"));
    const url = `file:${join(temporary, "test.db")}`;
    execFileSync(process.execPath, [migration], { env: { ...process.env, DATABASE_URL: url } });
    prisma = new PrismaClient({ datasourceUrl: url });
    peerPrisma = new PrismaClient({ datasourceUrl: url });
    app = createApp(prisma);
    peerApp = createApp(peerPrisma);
    const password = randomBytes(18).toString("hex");
    const passwordHash = await hashPassword(password);
    const users = [
      { id: "ops", role: "OPERATOR" }, { id: "ops2", role: "OPERATOR" }, { id: "member", role: "USER" },
    ] as const;
    await prisma.user.createMany({
      data: users.map(({ id, role }) => ({ id, role, email: `${id}@example.test`, displayName: id, passwordHash })),
    });
    [operator, peerOperator, user] = await Promise.all(users.map(async ({ id }) => {
      const response = await request(app).post("/api/auth/login").set(csrf).send({ email: `${id}@example.test`, password }).expect(200);
      return (response.headers["set-cookie"] as string[])[0].split(";")[0];
    }));
  }, 30_000);

  beforeEach(async () => {
    await prisma.$transaction([
      prisma.transferStatusHistory.deleteMany(), prisma.vehicleTransfer.deleteMany(),
      prisma.notification.deleteMany(), prisma.rental.deleteMany(), prisma.booking.deleteMany(),
      prisma.vehicle.deleteMany(), prisma.parkingBay.deleteMany(), prisma.hub.deleteMany(),
    ]);
    await prisma.hub.createMany({
      data: [
        { id: "origin", slug: "origin", name: "Hub nguồn", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.80 },
        { id: "destination", slug: "destination", name: "Hub đích", address: "ĐHQG-HCM", kind: "UNIVERSITY", latitude: 10.87, longitude: 106.81 },
      ],
    });
    await prisma.parkingBay.createMany({
      data: [
        { id: "origin-bay", hubId: "origin", code: "O1", status: "OCCUPIED" },
        { id: "arrival-bay", hubId: "destination", code: "P1" },
      ],
    });
    await prisma.vehicle.createMany({
      data: [
        { id: "moving", hubId: "origin", parkingBayId: "origin-bay", code: "EV-MOVE", type: useBike, batteryLevel: 95 },
        { id: "reserve", hubId: "origin", code: "EV-KEEP", type: useBike, batteryLevel: 90 },
        { id: "using", hubId: "origin", code: "EV-BUSY", type: useBike, batteryLevel: 98, status: "IN_USE" },
        { id: "low", hubId: "origin", code: "EV-LOW", type: useBike, batteryLevel: 18 },
      ],
    });
  });

  afterAll(async () => {
    await Promise.all([prisma?.$disconnect(), peerPrisma?.$disconnect()]);
    if (temporary) await rm(temporary, { recursive: true, force: true });
  });

  it("validates Operator permission and plans against the current SQLite distribution", async () => {
    await request(app).get(`${transferRoot}/distribution`).set("Cookie", user).expect(403);
    await request(app).get(`${transferRoot}/distribution`).expect(401);
    await request(app).get(`${transferRoot}/distribution?reserve=22`).set("Cookie", operator).expect(400);
    const distribution = (await request(app).get(`${transferRoot}/distribution`).set("Cookie", operator).expect(200)).body.data;
    expect(distribution).toMatchObject({ reserve: 1, hubs: [
      { hub: { id: "destination" }, types: [expect.objectContaining({ total: 0, shortage: 1 }), expect.any(Object)] },
      { hub: { id: "origin" }, types: [expect.objectContaining({ total: 4, available: 2, surplus: 1 }), expect.any(Object)] },
    ] });
    const proposal = await suggested();
    expect(proposal).toMatchObject({ status: "PROPOSED", vehicle: { id: "moving" }, destinationBay: null, version: 1 });
    expect((await suggest()).map(({ id }: { id: string }) => id)).toEqual([proposal.id]);
    expect(await prisma.vehicleTransfer.count()).toBe(1);
  });

  it("validates a manual proposal against roles, confirmation, unique vehicles, and live destination capacity", async () => {
    const payload = { sourceHubId: "origin", destinationHubId: "destination", count: 1, vehicleIds: ["moving"],
      plannedAt: period(10).toISOString(), confirmed: true };
    const manual = `${transferRoot}/manual`;
    await request(app).get(manual).expect(401);
    await jsonPost(app, manual, user, payload).expect(403);
    await request(app).post(manual).set("Cookie", operator).send(payload).expect(403);
    const options = (await request(app).get(manual).set("Cookie", operator).expect(200)).body.data;
    expect(options.find(({ id }: { id: string }) => id === "origin").vehicles.map(({ id }: { id: string }) => id)).toEqual(["reserve", "moving"]);
    await jsonPost(app, manual, operator, { ...payload, confirmed: false }).expect(400);
    await jsonPost(app, manual, operator, { ...payload, destinationHubId: "origin" }).expect(400);
    await jsonPost(app, manual, operator, { ...payload, count: 2, vehicleIds: ["moving", "moving"] }).expect(400);
    await jsonPost(app, manual, operator, { ...payload, plannedAt: "2026-02-30T07:00:00+07:00" }).expect(400);
    await jsonPost(app, manual, operator, { ...payload, vehicleIds: ["using"] }).expect(409);
    const capacity = await jsonPost(app, manual, operator, { ...payload, count: 2, vehicleIds: ["reserve", "moving"] }).expect(409);
    expect(capacity.body.error.code).toBe("TRANSFER_DESTINATION_FULL");
    expect(await prisma.vehicleTransfer.count()).toBe(0);
  });

  it("audits a planned operational transfer and moves the vehicle only after a confirmed completion", async () => {
    const plannedAt = period(4).toISOString();
    const payload = { sourceHubId: "origin", destinationHubId: "destination", count: 1, vehicleIds: ["moving"], plannedAt, confirmed: true };
    const manual = `${transferRoot}/manual`;
    const { body } = await jsonPost(app, manual, operator, payload).expect(201);
    const [proposal] = body.data;
    expect(proposal).toMatchObject({ status: "PROPOSED", plannedAt, destinationBay: null, history: [{ operator: { id: "ops" } }] });
    await jsonPost(app, manual, operator, payload).expect(409);
    await mutate(proposal.id, "approve", 1).expect(200);
    const early = await mutate(proposal.id, "start", 2).expect(409);
    expect(early.body.error.code).toBe("TRANSFER_TOO_EARLY");
    expect(await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } })).toMatchObject({ hubId: "origin", parkingBayId: "origin-bay" });
    await prisma.vehicleTransfer.update({ where: { id: proposal.id }, data: { plannedAt: period(-1) } });
    await mutate(proposal.id, "start", 2, { cookie: peerOperator }).expect(200);
    await mutate(proposal.id, "complete", 3).expect(400);
    expect(await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } })).toMatchObject({ hubId: "origin", parkingBayId: "origin-bay" });
    const complete = await mutate(proposal.id, "complete", 3, { confirmed: true }).expect(200);
    expect(complete.body.data.history.map(({ operator }: { operator: { id: string } }) => operator.id)).toEqual(["ops", "ops", "ops2", "ops"]);
    expect(await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } })).toMatchObject({ hubId: "destination", parkingBayId: "arrival-bay" });
  });

  it("rechecks future rental commitments and newly full destinations", async () => {
    const proposal = await suggested();
    await prisma.booking.create({
      data: { id: "future-booking", userId: "member", vehicleId: "moving", pickupHubId: "origin",
        returnHubId: "destination", returnBayId: "arrival-bay", startsAt: period(15), endsAt: period(75), pickupExpiresAt: period(30),
        idempotencyKey: randomUUID(), requestFingerprint: "fixture" },
    });
    const vehicleConflict = await mutate(proposal.id, "approve", 1).expect(409);
    expect(vehicleConflict.body.error.code).toBe("TRANSFER_VEHICLE_UNAVAILABLE");
    await prisma.booking.update({ where: { id: "future-booking" }, data: { status: "CANCELLED" } });
    await prisma.parkingBay.update({ where: { id: "arrival-bay" }, data: { status: "OCCUPIED" } });
    const capacityConflict = await mutate(proposal.id, "approve", 1).expect(409);
    expect(capacityConflict.body.error.code).toBe("TRANSFER_DESTINATION_FULL");
    expect(await prisma.vehicleTransfer.findUniqueOrThrow({ where: { id: proposal.id } }))
      .toMatchObject({ status: "PROPOSED", destinationBayId: null });
    expect(await prisma.transferStatusHistory.count()).toBe(1);
  });

  it("records rejection and its note without holding resources", async () => {
    const proposal = await suggested();
    const rejection = await mutate(proposal.id, "reject", 1, { note: "Xử lý theo phương án khác." }).expect(200);
    expect(rejection.body.data).toMatchObject({
      version: 2, status: "REJECTED", destinationBay: null, history: [
        expect.objectContaining({ version: 1, status: "PROPOSED" }),
        expect.objectContaining({ version: 2, status: "REJECTED", note: "Xử lý theo phương án khác." }),
      ],
    });
    await mutate(proposal.id, "start", 2).expect(409);
    expect(await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } }))
      .toMatchObject({ hubId: "origin", parkingBayId: "origin-bay" });
  });

  it("serializes distinct Operators and applies a same-Operator retry without a duplicate transition", async () => {
    const proposal = await suggested();
    const outcomes = await Promise.all([
      mutate(proposal.id, "approve", 1),
      mutate(proposal.id, "approve", 1, { app: peerApp, cookie: peerOperator }),
    ]);
    expect(outcomes.map(({ status }) => status).sort()).toEqual([200, 409]);
    const winner = outcomes[0].status === 200 ? operator : peerOperator;
    await mutate(proposal.id, "approve", 1, { cookie: winner }).expect(200);
    expect(await prisma.transferStatusHistory.count()).toBe(2);
    expect(await prisma.vehicleTransfer.findUniqueOrThrow({ where: { id: proposal.id } }))
      .toMatchObject({ version: 2, status: "APPROVED", destinationBayId: "arrival-bay" });
  });

  it("accepts either an approval or a competing future rental across separate SQLite connections", async () => {
    const proposal = await suggested();
    const [approval, booking] = await Promise.all([
      mutate(proposal.id, "approve", 1),
      request(peerApp).post("/api/bookings").set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID())
        .send({ ...initialRentalQuote, vehicleId: "moving", pickupHubId: "origin", returnHubId: "destination",
          startsAt: period(15).toISOString(), endsAt: period(50).toISOString() }),
    ]);
    const transfer = await prisma.vehicleTransfer.findUniqueOrThrow({ where: { id: proposal.id } });
    if (approval.status === 200) {
      expect(booking.status).toBe(409);
      expect(transfer).toMatchObject({ status: "APPROVED", destinationBayId: "arrival-bay" });
      expect(await prisma.booking.count()).toBe(0);
    } else {
      expect(approval.status).toBe(409);
      expect(booking.status).toBe(201);
      expect(transfer).toMatchObject({ status: "PROPOSED", destinationBayId: null });
      expect(await prisma.booking.count()).toBe(1);
    }
  });

  it("holds both resources and moves the vehicle only on confirmed completion", async () => {
    const proposal = await suggested();
    await mutate(proposal.id, "approve", 1).expect(200);
    const protectedHub = await request(app).get("/api/hubs/destination").expect(200);
    expect(protectedHub.body.data.parkingBays).toEqual([expect.objectContaining({ id: "arrival-bay", status: "RESERVED" })]);
    await request(app).post("/api/bookings").set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID())
      .send({ ...initialRentalQuote, vehicleId: "moving", pickupHubId: "origin", returnHubId: "destination", endsAt: period(50).toISOString() }).expect(409);
    await request(app).post("/api/parking").set(csrf).set("Cookie", user).set("Idempotency-Key", randomUUID())
      .send({ vehicleType: useBike, hubId: "destination", parkingBayId: "arrival-bay", endsAt: period(50).toISOString() }).expect(409);
    const started = await mutate(proposal.id, "start", 2).expect(200);
    expect(started.body.data).toMatchObject({ status: "IN_PROGRESS", vehicle: { hubId: "origin" } });
    await mutate(proposal.id, "complete", 3).expect(400);
    const completed = await mutate(proposal.id, "complete", 3, { confirmed: true }).expect(200);
    expect(completed.body.data).toMatchObject({ status: "COMPLETED", version: 4, vehicle: { hubId: "destination" } });
    expect((await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } })).parkingBayId).toBe("arrival-bay");
    expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "origin-bay" } })).status).toBe("AVAILABLE");
    expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "arrival-bay" } })).status).toBe("OCCUPIED");
  });

  it("rolls back destination occupancy when the actual resource move fails", async () => {
    const proposal = await suggested();
    await mutate(proposal.id, "approve", 1).expect(200);
    await mutate(proposal.id, "start", 2).expect(200);
    const logging = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER fail_transfer BEFORE UPDATE OF hubId ON Vehicle
      WHEN OLD.id = 'moving' AND OLD.hubId <> NEW.hubId BEGIN SELECT RAISE(ABORT, 'forced transfer failure'); END`);
    try {
      await mutate(proposal.id, "complete", 3, { confirmed: true }).expect(500);
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER fail_transfer");
      logging.mockRestore();
    }
    expect(await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } }))
      .toMatchObject({ hubId: "origin", parkingBayId: "origin-bay" });
    expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "arrival-bay" } })).status).toBe("AVAILABLE");
    expect((await prisma.parkingBay.findUniqueOrThrow({ where: { id: "origin-bay" } })).status).toBe("OCCUPIED");
    expect(await prisma.transferStatusHistory.count()).toBe(3);
    expect(await prisma.vehicleTransfer.findUniqueOrThrow({ where: { id: proposal.id } })).toMatchObject({
      status: "IN_PROGRESS", version: 3, destinationBayId: "arrival-bay",
    });
  });

  it("requires confirmation of the vehicle's return to source to cancel an in-progress transfer", async () => {
    const proposal = await suggested();
    await mutate(proposal.id, "approve", 1).expect(200);
    await mutate(proposal.id, "start", 2).expect(200);
    await mutate(proposal.id, "cancel", 3).expect(400);
    await mutate(proposal.id, "cancel", 3, { confirmed: true }).expect(200);
    expect((await prisma.vehicle.findUniqueOrThrow({ where: { id: "moving" } })).hubId).toBe("origin");
    expect((await request(app).get("/api/hubs/destination").expect(200)).body.data.parkingBays)
      .toEqual([expect.objectContaining({ status: "AVAILABLE" })]);
  });
});
