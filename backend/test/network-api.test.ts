import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";

const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));

let temporaryDirectory: string | undefined;
let prisma: PrismaClient | undefined;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), "smart-emobility-api-"));
  const databaseUrl = `file:${join(temporaryDirectory, "test.db")}`;

  execFileSync(process.execPath, [migrationScript], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
  });

  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  app = createApp(prisma);

  await prisma.hub.createMany({
    data: [
      {
        id: "test-hub-metro",
        slug: "metro-dhqg",
        name: "Ga Metro ĐHQG",
        address: "Khu đô thị ĐHQG-HCM",
        latitude: 10.879,
        longitude: 106.807,
        kind: "METRO",
      },
      {
        id: "test-hub-university",
        slug: "dai-hoc-bach-khoa",
        name: "Đại học Bách khoa",
        address: "Khu đô thị ĐHQG-HCM",
        latitude: 10.880,
        longitude: 106.806,
        kind: "UNIVERSITY",
        chargingStatus: "RESTRICTED",
      },
    ],
  });

  await prisma.vehicle.createMany({
    data: [
      { hubId: "test-hub-metro", code: "EV-01", type: "ELECTRIC_BICYCLE", batteryLevel: 75 },
      { hubId: "test-hub-metro", code: "EV-02", type: "ELECTRIC_MOTORCYCLE", batteryLevel: 90 },
      { hubId: "test-hub-metro", code: "EV-03", type: "ELECTRIC_BICYCLE", batteryLevel: 22 },
      { hubId: "test-hub-metro", code: "EV-04", type: "ELECTRIC_BICYCLE", batteryLevel: 88, status: "IN_USE" },
      { hubId: "test-hub-university", code: "EV-05", type: "ELECTRIC_BICYCLE", batteryLevel: 95 },
    ],
  });

  await prisma.parkingBay.createMany({
    data: [
      { id: "test-bay-free", hubId: "test-hub-metro", code: "P-01" },
      { id: "test-bay-occupied", hubId: "test-hub-metro", code: "P-02", status: "OCCUPIED" },
    ],
  });

  await prisma.charger.createMany({
    data: [
      { hubId: "test-hub-metro", parkingBayId: "test-bay-free", code: "C-01", vehicleType: "ELECTRIC_BICYCLE" },
      { hubId: "test-hub-metro", parkingBayId: "test-bay-occupied", code: "C-02", vehicleType: "ELECTRIC_MOTORCYCLE", status: "IN_USE" },
    ],
  });
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  if (temporaryDirectory) {
    await rm(temporaryDirectory, { recursive: true, force: true });
  }
});

describe("Network API", () => {
  it("reports that the API and database are ready", async () => {
    const response = await request(app).get("/api/health").expect(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("lists Hub metadata and counts for each resource type", async () => {
    const { body } = await request(app).get("/api/hubs").expect(200);

    expect(body.data).toHaveLength(2);
    expect(body.data[0]).toMatchObject({
      slug: "metro-dhqg",
      kind: "METRO",
      rentalStatus: "AVAILABLE",
      counts: {
        vehicles: 4,
        availableVehicles: 3,
        parkingBays: 2,
        availableParkingBays: 1,
        chargers: 2,
        availableChargers: 1,
      },
    });
    expect(body.data[0]).not.toHaveProperty("vehicles");
    expect(body.data[1]).toMatchObject({ slug: "dai-hoc-bach-khoa", chargingStatus: "RESTRICTED" });
  });

  it("returns a Hub's related vehicles, parking bays and chargers", async () => {
    const { body } = await request(app).get("/api/hubs/metro-dhqg").expect(200);

    expect(body.data.vehicles[0]).toMatchObject({ code: "EV-01", hub: { slug: "metro-dhqg" } });
    expect(body.data.parkingBays.map(({ code }: { code: string }) => code)).toEqual(["P-01", "P-02"]);
    expect(body.data.chargers[0]).toMatchObject({ code: "C-01", parkingBayId: body.data.parkingBays[0].id });
  });

  it("returns a structured 404 for an unknown Hub", async () => {
    const { body } = await request(app).get("/api/hubs/missing-hub").expect(404);
    expect(body.error.code).toBe("HUB_NOT_FOUND");
  });

  it("rejects a malformed Hub slug", async () => {
    const { body } = await request(app).get("/api/hubs/invalid%20slug").expect(400);
    expect(body.error.code).toBe("INVALID_HUB_SLUG");
  });

  it("lists vehicles across all Hubs when filters are omitted", async () => {
    const { body } = await request(app).get("/api/vehicles").expect(200);
    expect(body.data.map(({ code }: { code: string }) => code)).toEqual(["EV-01", "EV-02", "EV-03", "EV-04", "EV-05"]);
  });

  it("filters vehicles by Hub, type, status and inclusive minimum battery level", async () => {
    const { body } = await request(app).get("/api/vehicles").query({
      hub: "metro-dhqg",
      type: "ELECTRIC_BICYCLE",
      status: "AVAILABLE",
      minBattery: 75,
    }).expect(200);

    expect(body.data).toEqual([
      expect.objectContaining({ code: "EV-01", batteryLevel: 75, hub: { slug: "metro-dhqg", name: "Ga Metro ĐHQG" } }),
    ]);
  });

  it("returns an empty list for filters with no matches", async () => {
    const { body } = await request(app).get("/api/vehicles?minBattery=100").expect(200);
    expect(body).toEqual({ data: [] });
  });

  it.each([
    "minBattery=-1",
    "minBattery=101",
    "minBattery=50.5",
    "minBattery=abc",
    "minBattery=",
    "hub=metro-dhqg&hub=dai-hoc-bach-khoa",
    "hub=InvalidSlug",
    "type=SCOOTER",
    "status=UNKNOWN",
    "sort=battery",
  ])("rejects invalid vehicle input %s", async (query) => {
    const { body } = await request(app).get(`/api/vehicles?${query}`).expect(400);
    expect(body.error.code).toBe("INVALID_QUERY");
    expect(body.error.message).toEqual(expect.any(String));
  });

  it("returns a structured 404 for an unknown endpoint", async () => {
    const { body } = await request(app).get("/api/missing").expect(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("keeps internal database errors out of API responses", async () => {
    const uninitializedClient = new PrismaClient({ datasourceUrl: `file:${join(temporaryDirectory!, "uninitialized.db")}` });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});

    try {
      const { body } = await request(createApp(uninitializedClient)).get("/api/hubs").expect(500);
      expect(body).toEqual({ error: { code: "INTERNAL_ERROR", message: "Máy chủ chưa thể xử lý yêu cầu." } });
      expect(log).toHaveBeenCalledOnce();
    } finally {
      log.mockRestore();
      await uninitializedClient.$disconnect();
    }
  });
});
