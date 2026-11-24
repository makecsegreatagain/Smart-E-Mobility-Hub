import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { distanceKm } from "../src/domain/geography.js";

const origin = { latitude: 10.870, longitude: 106.800 };
const destination = { latitude: 10.870, longitude: 106.820 };
const remote = { latitude: 21.02, longitude: 105.83 };
const address = "Khu đô thị ĐHQG-HCM";
const hubs = [
  { id: "closed-pickup", slug: "closed-pickup", name: "Ga Bến Đông", longitude: 106.800, rentalStatus: "SUSPENDED" },
  { id: "available-pickup", slug: "available-pickup", name: "Trường Kỹ thuật", longitude: 106.804, rentalStatus: "AVAILABLE" },
  { id: "occupied-return", slug: "occupied-return", name: "Trường Phía Đông", longitude: 106.820, rentalStatus: "AVAILABLE" },
  { id: "available-return", slug: "available-return", name: "Trường Gần Đích", longitude: 106.818, rentalStatus: "AVAILABLE" },
] as const;

let directory: string | undefined;
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-discovery-"));
  const databaseUrl = `file:${join(directory, "test.db")}`;
  const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });

  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);
  await prisma.hub.createMany({ data: hubs.map((hub) => ({ ...hub, latitude: origin.latitude, address, kind: "UNIVERSITY" })) });
  await prisma.vehicle.createMany({ data: [
    { id: "closed-bike", hubId: "closed-pickup", code: "CLOSED", type: "ELECTRIC_BICYCLE", batteryLevel: 100 },
    { id: "bike-available", hubId: "available-pickup", code: "READY", type: "ELECTRIC_BICYCLE", batteryLevel: 67 },
    { id: "bike-reserved", hubId: "available-pickup", code: "RESERVED", type: "ELECTRIC_BICYCLE", batteryLevel: 90, status: "RESERVED" },
    { id: "moto-low", hubId: "available-pickup", code: "LOW", type: "ELECTRIC_MOTORCYCLE", batteryLevel: 8 },
  ] });
  await prisma.parkingBay.createMany({ data: [
    { hubId: "occupied-return", code: "P1", status: "OCCUPIED" },
    { hubId: "available-return", code: "P1", status: "AVAILABLE" },
  ] });
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Public mobility discovery", () => {
  it("returns real catalog coordinates with accent-insensitive location suggestions", async () => {
    const response = await request(app).get("/api/locations").query({ q: "ga ben dong" }).expect(200);
    expect(response.body.data).toEqual([expect.objectContaining({
      hubSlug: "closed-pickup", name: "Ga Bến Đông", address, ...origin,
    })]);
    expect(response.get("Cache-Control")).toBe("no-store");
    const missing = await request(app).get("/api/locations").query({ q: "địa điểm ngoài danh mục" }).expect(200);
    expect(missing.body.data).toEqual([]);
  });

  it("validates location search filters while keeping the unfiltered catalog available", async () => {
    await request(app).get("/api/locations?q=one&q=two").expect(400);
    await request(app).get("/api/locations").query({ q: "a".repeat(161) }).expect(400);
    const fallback = await request(app).get("/api/locations").expect(200);
    expect(fallback.body.data).toHaveLength(hubs.length);
    await request(app).get("/api/hubs").expect(200);
  });

  it("computes and orders distances from the selected coordinate and excludes points beyond the service radius", async () => {
    const response = await request(app).post("/api/hubs/nearby").send(origin).expect(200);
    const nearby: { slug: string; distanceKm: number }[] = response.body.data;
    expect(nearby.map(({ slug }) => slug)).toEqual(["closed-pickup", "available-pickup", "available-return", "occupied-return"]);
    expect(nearby[0].distanceKm).toBe(0);
    expect(nearby[1].distanceKm).toBeCloseTo(distanceKm(origin, { ...origin, longitude: 106.804 }), 2);
    expect(response.get("Cache-Control")).toBe("no-store");
    const outOfArea = await request(app).post("/api/hubs/nearby").send(remote).expect(200);
    expect(outOfArea.body.data).toEqual([]);
    const rentable = await request(app).post("/api/hubs/nearby").send({ ...origin, onlyRentable: true }).expect(200);
    expect(rentable.body.data).toEqual([expect.objectContaining({ slug: "available-pickup" })]);
  });

  it.each([
    { latitude: 95, longitude: 106.8 },
    { latitude: 10.8, longitude: -181 },
    { latitude: "10.8", longitude: 106.8 },
    { longitude: 106.8 },
  ])("rejects invalid coordinates on discovery and planning APIs", async (point) => {
    await request(app).post("/api/hubs/nearby").send(point).expect(400);
    await request(app).post("/api/journeys/plan").send({ origin: point, destination }).expect(400);
  });

  it("filters by Hub, type, inclusive minimum battery and true rental availability", async () => {
    const ready = await request(app).get("/api/vehicles").query({ type: "ELECTRIC_BICYCLE", minBattery: 67, status: "AVAILABLE" }).expect(200);
    expect(ready.body.data).toEqual([expect.objectContaining({ id: "bike-available", rentable: true })]);
    const reserved = await request(app).get("/api/vehicles").query({ hub: "available-pickup", status: "RESERVED" }).expect(200);
    expect(reserved.body.data).toEqual([expect.objectContaining({ id: "bike-reserved", rentable: false })]);
    const closed = await request(app).get("/api/hubs/closed-pickup").expect(200);
    expect(closed.body.data.counts.availableVehicles).toBe(0);
    expect(closed.body.data.vehicles[0].rentable).toBe(false);
  });
});

describe("Journey estimates", () => {
  it("skips nearer unsuitable Hubs and returns three legs with current battery and estimates", async () => {
    const response = await request(app).post("/api/journeys/plan").send({ origin, destination }).expect(200);
    expect(response.body.data.distanceBasis).toBe("STRAIGHT_LINE");
    expect(response.body.data.options).toHaveLength(1);
    const [option] = response.body.data.options;
    expect(option.pickupHub.slug).toBe("available-pickup");
    expect(option.returnHub.slug).toBe("available-return");
    expect(option.vehicle).toMatchObject({ id: "bike-available", batteryLevel: 67, type: "ELECTRIC_BICYCLE" });
    expect(option.segments.map((segment: { mode: string }) => segment.mode)).toEqual(["WALK", "RIDE", "WALK"]);
    expect(option.segments[0].from).toEqual(origin);
    expect(option.segments[2].to).toEqual(destination);
    expect(option.segments[1].distanceKm).toBeCloseTo(distanceKm(option.pickupHub, option.returnHub), 2);
    expect(option.durationMinutes).toBeGreaterThan(0);
    expect(option.assessment.requiredBatteryPercent).toBeGreaterThan(10);
    expect(option.assessment.requiredBatteryPercent).toBeLessThan(option.vehicle.batteryLevel);
    expect(option.assessment.estimatedRangeKm).toBeGreaterThan(option.segments[1].distanceKm);
    expect(response.get("Cache-Control")).toBe("no-store");
    expect(await prisma.vehicle.findUnique({ where: { id: "bike-available" } })).toMatchObject({ status: "AVAILABLE", batteryLevel: 67 });
  });

  it("returns an empty explanation for insufficient charge, unavailable receiving capacity or an out-of-area destination", async () => {
    const depleted = await request(app).post("/api/journeys/plan").send({ origin, destination, vehicleType: "ELECTRIC_MOTORCYCLE" }).expect(200);
    expect(depleted.body.data).toMatchObject({ options: [], reason: expect.any(String) });

    const distant = await request(app).post("/api/journeys/plan").send({ origin, destination: remote }).expect(200);
    expect(distant.body.data).toMatchObject({ options: [], reason: expect.any(String) });

    await prisma.parkingBay.updateMany({ where: { hubId: "available-return" }, data: { status: "OCCUPIED" } });
    try {
      const full = await request(app).post("/api/journeys/plan").send({ origin, destination }).expect(200);
      expect(full.body.data).toMatchObject({ options: [], reason: expect.any(String) });
    } finally {
      await prisma.parkingBay.updateMany({ where: { hubId: "available-return" }, data: { status: "AVAILABLE" } });
    }
  });

  it("evaluates the available vehicles against a destination or a stated riding distance", async () => {
    const nearby = await request(app).post("/api/journeys/assess").send({ hubSlug: "available-pickup", destination }).expect(200);
    expect(nearby.body.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ vehicleId: "bike-available", canComplete: true }),
      expect.objectContaining({ vehicleId: "moto-low", canComplete: false }),
    ]));
    expect(nearby.body.data).toHaveLength(2);
    const longRide = await request(app).post("/api/journeys/assess").send({ hubSlug: "available-pickup", tripKm: 50 }).expect(200);
    expect(longRide.body.data.every((result: { canComplete: boolean }) => !result.canComplete)).toBe(true);
    await request(app).post("/api/journeys/assess").send({ hubSlug: "available-pickup", tripKm: -3 }).expect(400);
    await request(app).post("/api/journeys/assess").send({ hubSlug: "available-pickup", tripKm: 1, destination }).expect(400);
  });

  it("returns a structured failure when local search or planning data is unavailable", async () => {
    const noTables = new PrismaClient({ datasourceUrl: `file:${join(directory!, "uninitialized.db")}` });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const broken = createApp(noTables);
      const suggestions = await request(broken).get("/api/locations").expect(500);
      const planning = await request(broken).post("/api/journeys/plan").send({ origin, destination }).expect(500);
      expect(suggestions.body.error.code).toBe("INTERNAL_ERROR");
      expect(planning.body.error.code).toBe("INTERNAL_ERROR");
    } finally {
      log.mockRestore();
      await noTables.$disconnect();
    }
  });
});
