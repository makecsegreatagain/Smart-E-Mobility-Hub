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
import { hashPassword } from "../src/domain/password.js";

const csrf = { "X-CSRF-Protection": "1" };
const tariffsPath = "/api/operator/tariffs";
const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const service = "CHARGING";
const toDate = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const password = randomBytes(18).toString("hex");

let directory: string | undefined;
let prisma: PrismaClient;
let otherPrisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let otherApp: ReturnType<typeof createApp>;
let member: string;
let operator: string;

function createTariff(body: Record<string, unknown> = {}, cookie = operator, application = app) {
  return request(application).post(tariffsPath).set(csrf).set("Cookie", cookie)
    .send({ service, amountVnd: 24_000, expectedVersion: 1, ...body });
}

function listTariffs(cookie = operator, tariffService = service) {
  return request(app).get(tariffsPath).set("Cookie", cookie).query({ service: tariffService });
}

function currentTariff(tariffService = service) {
  return request(app).get(`${tariffsPath}/current`).set("Cookie", operator).query({ service: tariffService });
}

async function reserveCharging(startsIn = 30) {
  const response = await request(app).post("/api/charging").set(csrf).set("Cookie", member).set("Idempotency-Key", randomUUID())
    .send({
      hubId: "tariff-hub", chargerId: "tariff-charger", vehicleType: "ELECTRIC_BICYCLE",
      startsAt: toDate(startsIn).toISOString(), endsAt: toDate(startsIn + 10).toISOString(),
    }).expect(201);
  return response.body.data.id as string;
}

function quote(referenceId: string) {
  return request(app).get("/api/payments/quote").set("Cookie", member).query({ service, referenceId });
}

function pay(referenceId: string, expected: Record<string, unknown> = {}, key = randomUUID(), application = app) {
  return request(application).post("/api/payments").set(csrf).set("Cookie", member).set("Idempotency-Key", key)
    .send({ service, referenceId, ...expected });
}

function confirm(id: string, outcome: "SUCCESS" | "FAILURE") {
  return request(app).post(`/api/payments/${id}/confirm`).set(csrf).set("Cookie", member).send({ outcome });
}

function expectedPrice(price: { tariffCode: string; amountVnd: number }) {
  return { expectedTariffCode: price.tariffCode, expectedAmountVnd: price.amountVnd };
}

async function signIn(email: string) {
  const response = await request(app).post("/api/auth/login").set(csrf).send({ email, password }).expect(200);
  return (response.headers["set-cookie"] as string[])[0].split(";", 1)[0];
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-tariffs-"));
  const databaseUrl = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });
  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  otherPrisma = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);
  otherApp = createApp(otherPrisma);
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { id: "tariff-member", email: "tariff-member@example.test", displayName: "User", role: "USER", passwordHash },
    { id: "tariff-operator", email: "tariff-operator@example.test", displayName: "Operator", role: "OPERATOR", passwordHash },
  ] });
  await prisma.hub.create({
    data: {
      id: "tariff-hub", slug: "tariff-hub", name: "Tariff Hub", address: "ĐHQG-HCM",
      kind: "UNIVERSITY", latitude: 10.87, longitude: 106.80,
    },
  });
  await prisma.parkingBay.create({ data: { id: "tariff-bay", hubId: "tariff-hub", code: "P1" } });
  await prisma.charger.create({ data: {
    id: "tariff-charger", hubId: "tariff-hub", parkingBayId: "tariff-bay", code: "C1", vehicleType: "ELECTRIC_BICYCLE",
  } });
  [member, operator] = await Promise.all([signIn("tariff-member@example.test"), signIn("tariff-operator@example.test")]);
}, 30_000);

beforeEach(async () => {
  await prisma.$transaction([
    prisma.notification.deleteMany(), prisma.paymentTransaction.deleteMany(), prisma.paymentCharge.deleteMany(),
    prisma.facilityReservation.deleteMany(), prisma.tariffVersion.deleteMany({ where: { version: { gt: 1 } } }),
  ]);
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), otherPrisma?.$disconnect()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Prototype tariff versions", () => {
  it("exposes the three seeded demo tariffs only to Operators", async () => {
    await listTariffs("").expect(401);
    await listTariffs(member).expect(403);
    await createTariff({}, member).expect(403);
    const invalid = await listTariffs(operator, "UNKNOWN").expect(400);
    expect(invalid.body.error.code).toBe("INVALID_INPUT");
    for (const [name, amountVnd] of [["PARKING", 10_000], ["CHARGING", 20_000], ["RENTAL", 30_000]] as const) {
      const response = await currentTariff(name).expect(200);
      expect(response.body.data).toMatchObject({ service: name, amountVnd, version: 1, tariffCode: `DEMO_${name}_V1` });
    }
  });

  it("rejects invalid amounts, malformed times and timestamps in the past", async () => {
    await request(app).post(tariffsPath).set("Cookie", operator).send({ service, amountVnd: 1, expectedVersion: 1 }).expect(403);
    await createTariff({ service: "OTHER" }).expect(400);
    for (const amountVnd of [-1, 1.2, 2_147_483_648, "100"]) await createTariff({ amountVnd }).expect(400);
    await createTariff({ effectiveAt: toDate(-1).toISOString() }).expect(400);
    await createTariff({ effectiveAt: "2050-02-30T08:30:00+07:00" }).expect(400);
    await createTariff({ effectiveAt: "2050-02-01T08:30" }).expect(400);
    await createTariff({ effectiveAt: null }).expect(400);
    await createTariff({ expectedVersion: -1 }).expect(400);
    expect(await prisma.tariffVersion.count({ where: { service } })).toBe(1);
  });

  it("carries future versions without changing the current price until their effective time", async () => {
    const reservation = await reserveCharging();
    const originalTime = Date.now();
    const later = new Date(originalTime + 10 * 60_000);
    const sooner = new Date(originalTime + 5 * 60_000);
    const scheduled = await createTariff({ effectiveAt: later.toISOString() }).expect(201);
    expect(scheduled.body.data).toMatchObject({ amountVnd: 24_000, version: 2, effectiveAt: later.toISOString() });
    await createTariff({ amountVnd: 21_000, expectedVersion: 2, effectiveAt: sooner.toISOString() }).expect(201);
    const history = await listTariffs().expect(200);
    expect(history.body.data.versions.map(({ version }: { version: number }) => version)).toEqual([3, 2, 1]);
    expect(history.body.data.current.version).toBe(1);
    expect((await quote(reservation).expect(200)).body.data.amountVnd).toBe(20_000);

    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(sooner);
      expect((await currentTariff().expect(200)).body.data.version).toBe(3);
      expect((await quote(reservation).expect(200)).body.data.amountVnd).toBe(21_000);
      vi.setSystemTime(later);
      expect((await currentTariff().expect(200)).body.data.version).toBe(2);
      expect((await quote(reservation).expect(200)).body.data.amountVnd).toBe(24_000);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects duplicate effective dates and serializes concurrent version creation", async () => {
    const scheduledFor = toDate(60).toISOString();
    const created = await createTariff({ effectiveAt: scheduledFor }).expect(201);
    expect(created.body.data.version).toBe(2);
    const duplicate = await createTariff({ expectedVersion: 2, effectiveAt: scheduledFor }).expect(409);
    expect(duplicate.body.error.code).toBe("TARIFF_EFFECTIVE_TIME_CONFLICT");
    const results = await Promise.all([
      createTariff({ expectedVersion: 2, effectiveAt: toDate(120).toISOString() }),
      createTariff({ expectedVersion: 2, effectiveAt: toDate(150).toISOString() }, operator, otherApp),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([201, 409]);
    const conflict = results.find(({ status }) => status === 409);
    expect(conflict?.body.error.code).toBe("TARIFF_VERSION_CONFLICT");
    expect(await prisma.tariffVersion.count({ where: { service } })).toBe(3);
  });
});

describe("Tariff-backed mock payments", () => {
  it("protects previous pending and paid charges and retries a failed attempt at the accepted amount", async () => {
    const pendingReference = await reserveCharging(20);
    const paidReference = await reserveCharging(40);
    const newReference = await reserveCharging(60);
    const originalQuote = (await quote(pendingReference).expect(200)).body.data;
    const pending = (await pay(pendingReference, expectedPrice(originalQuote)).expect(201)).body.data;
    const paid = (await pay(paidReference).expect(201)).body.data;
    await confirm(paid.id, "SUCCESS").expect(200);
    const newTariff = (await createTariff().expect(201)).body.data;

    const payable = (await quote(pendingReference).expect(200)).body.data;
    expect(payable).toMatchObject({ status: "PENDING", amountVnd: 20_000, tariffCode: "DEMO_CHARGING_V1" });
    expect((await quote(paidReference).expect(200)).body.data).toMatchObject({
      status: "PAID", amountVnd: 20_000, tariffCode: "DEMO_CHARGING_V1",
    });
    await confirm(pending.id, "FAILURE").expect(200);
    expect((await pay(pendingReference, expectedPrice(originalQuote)).expect(201)).body.data).toMatchObject({
      amountVnd: 20_000, tariffCode: "DEMO_CHARGING_V1",
    });
    const latestQuote = (await quote(newReference).expect(200)).body.data;
    expect(latestQuote).toMatchObject({ amountVnd: 24_000, tariffCode: "DEMO_CHARGING_V2", chargeId: null });
    const latestPayment = (await pay(newReference, expectedPrice(latestQuote)).expect(201)).body.data;
    expect(await prisma.paymentCharge.findUnique({ where: { id: latestPayment.chargeId } })).toMatchObject({
      amountVnd: 24_000, tariffCode: "DEMO_CHARGING_V2", tariffVersionId: newTariff.id,
    });
  });

  it("keeps legacy charge snapshots usable and can settle a zero-VND demo version", async () => {
    const legacyReference = await reserveCharging(20);
    const newReference = await reserveCharging(40);
    const legacy = await prisma.paymentCharge.create({
      data: { userId: "tariff-member", facilityReservationId: legacyReference, amountVnd: 17_500, tariffCode: "DEMO_FLAT_V1" },
    });
    const free = (await createTariff({ amountVnd: 0 }).expect(201)).body.data;
    const legacyQuote = (await quote(legacyReference).expect(200)).body.data;
    expect(legacyQuote).toMatchObject({ amountVnd: 17_500, tariffCode: "DEMO_FLAT_V1", chargeId: legacy.id });
    expect((await pay(legacyReference, expectedPrice(legacyQuote)).expect(201)).body.data).toMatchObject({ amountVnd: 17_500 });
    expect(await prisma.paymentCharge.findUnique({ where: { id: legacy.id } })).toMatchObject({ tariffVersionId: null });

    const freeQuote = (await quote(newReference).expect(200)).body.data;
    const freePayment = (await pay(newReference, expectedPrice(freeQuote)).expect(201)).body.data;
    expect((await confirm(freePayment.id, "SUCCESS").expect(200)).body.data).toMatchObject({ amountVnd: 0, status: "PAID" });
    expect(await prisma.paymentCharge.findUnique({ where: { id: freePayment.chargeId } })).toMatchObject({ tariffVersionId: free.id });
  });

  it("rejects a changed unaccepted quote and protects the user's viewed amount when a tariff update races payment", async () => {
    const referenceId = await reserveCharging();
    const originalQuote = (await quote(referenceId).expect(200)).body.data;
    await pay(referenceId, { expectedAmountVnd: 20_000 }).expect(400);
    const [tariff, payment] = await Promise.all([
      createTariff(),
      pay(referenceId, expectedPrice(originalQuote), randomUUID(), otherApp),
    ]);
    expect(tariff.status).toBe(201);
    if (payment.status === 201) {
      expect(payment.body.data).toMatchObject({ amountVnd: 20_000, tariffCode: "DEMO_CHARGING_V1" });
      expect((await quote(referenceId).expect(200)).body.data.amountVnd).toBe(20_000);
    } else {
      expect(payment.status).toBe(409);
      expect(payment.body.error.code).toBe("PAYMENT_QUOTE_CHANGED");
      expect(await prisma.paymentCharge.count()).toBe(0);
    }
    const another = await reserveCharging(60);
    const stale = await pay(another, expectedPrice(originalQuote)).expect(409);
    expect(stale.body.error.code).toBe("PAYMENT_QUOTE_CHANGED");
    expect(await prisma.paymentCharge.findUnique({ where: { facilityReservationId: another } })).toBeNull();
  });

  it("rolls back version creation and snapshots when a database write fails", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER fail_tariff_insert BEFORE INSERT ON "TariffVersion"
      BEGIN SELECT RAISE(ABORT, 'injected tariff failure'); END`);
    try {
      await createTariff().expect(500);
      expect((await currentTariff().expect(200)).body.data.version).toBe(1);
      expect(await prisma.tariffVersion.count({ where: { service } })).toBe(1);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER fail_tariff_insert');
      consoleError.mockRestore();
    }

    await createTariff().expect(201);
    const referenceId = await reserveCharging();
    const quoteWithTariff = (await quote(referenceId).expect(200)).body.data;
    const logPaymentError = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER fail_tariff_payment BEFORE INSERT ON "PaymentTransaction"
      BEGIN SELECT RAISE(ABORT, 'injected mock payment failure'); END`);
    try {
      await pay(referenceId, expectedPrice(quoteWithTariff)).expect(500);
      expect(await prisma.paymentCharge.count()).toBe(0);
      expect(await prisma.paymentTransaction.count()).toBe(0);
      expect((await currentTariff().expect(200)).body.data.version).toBe(2);
    } finally {
      await prisma.$executeRawUnsafe('DROP TRIGGER fail_tariff_payment');
      logPaymentError.mockRestore();
    }
  });
});
