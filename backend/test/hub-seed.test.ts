import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import { expect, it } from "vitest";
import { hubs } from "../../database/prisma/hub-fixtures.js";

const migration = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const seed = fileURLToPath(new URL("../../database/prisma/seed.ts", import.meta.url));

it("seeds ten distinct locations, independent resource capacities, assigned parking and commitments idempotently", async () => {
  const directory = await mkdtemp(join(tmpdir(), "emobility-hub-seed-"));
  const url = `file:${join(directory, "test.db")}`;
  const env = { ...process.env, DATABASE_URL: url };
  const prisma = new PrismaClient({ datasourceUrl: url });
  const runSeed = () => execFileSync(process.execPath, ["--import", "tsx", seed], { env });
  try {
    execFileSync(process.execPath, [migration], { env });
    runSeed();
    const first = await prisma.hub.findMany({ orderBy: { id: "asc" }, include: { vehicles: true, parkingBays: true, chargers: true } });
    const bookings = await prisma.booking.findMany();
    const reservations = await prisma.facilityReservation.findMany({ orderBy: { id: "asc" }, include: { chargingAllocations: true } });
    expect(first).toHaveLength(10);
    expect(first.map(({ slug }) => slug).sort()).toEqual(hubs.map(({ slug }) => slug).sort());
    expect(new Set(first.map(({ latitude, longitude }) => `${latitude},${longitude}`)).size).toBe(10);
    for (const hub of first) {
      expect(hub.latitude).toBeGreaterThan(10.86);
      expect(hub.latitude).toBeLessThan(10.89);
      expect(hub.longitude).toBeGreaterThan(106.77);
      expect(hub.longitude).toBeLessThan(106.82);
      expect(hub.vehicles.length).toBeGreaterThanOrEqual(10);
      expect(hub.vehicles.length).toBeLessThanOrEqual(15);
      expect(hub.parkingBays).toHaveLength(20);
      expect(hub.chargers).toHaveLength(20);
      const vehicleBays = new Set(hub.vehicles.map(({ parkingBayId }) => parkingBayId));
      expect(vehicleBays.size).toBe(hub.vehicles.length);
      expect(hub.parkingBays.filter((bay) => bay.status === "OCCUPIED").every(({ id }) => vehicleBays.has(id))).toBe(true);
      expect(hub.parkingBays.filter((bay) => bay.status === "AVAILABLE")).toHaveLength(20 - hub.vehicles.length);
      expect(new Set(hub.chargers.map(({ parkingBayId }) => parkingBayId))).toEqual(new Set(hub.parkingBays.map(({ id }) => id)));
    }
    expect(bookings).toHaveLength(1);
    expect(reservations.map(({ kind }) => kind)).toEqual(["CHARGING", "PARKING"]);
    expect(reservations[0].chargingAllocations).toHaveLength(1);
    expect(await prisma.$queryRawUnsafe("PRAGMA foreign_key_check")).toEqual([]);
    runSeed();
    expect(await prisma.hub.findMany({ orderBy: { id: "asc" }, include: { vehicles: true, parkingBays: true, chargers: true } })).toEqual(first);
    expect(await prisma.booking.findMany()).toEqual(bookings);
    expect(await prisma.facilityReservation.findMany({ orderBy: { id: "asc" }, include: { chargingAllocations: true } })).toEqual(reservations);
  } finally {
    await prisma.$disconnect();
    await rm(directory, { recursive: true, force: true });
  }
}, 30_000);
