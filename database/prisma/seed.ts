import { join } from "node:path";
import { PrismaClient, type Prisma, type VehicleType } from "@prisma/client";
import { unheldParkingBay } from "../../backend/src/domain/rental-availability.js";
import { hubs } from "./hub-fixtures.js";

const people = [
  { id: "demo-user", email: "user@example.test", displayName: "Sinh viên mẫu", role: "USER" },
  { id: "demo-operator", email: "operator@example.test", displayName: "Điều phối viên mẫu", role: "OPERATOR" },
] as const;

const databaseUrl = process.env.DATABASE_URL ?? `file:${join(__dirname, "dev.db")}`;
const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
const slotCount = 20;
const minute = 60_000;
const bicycle: VehicleType = "ELECTRIC_BICYCLE";
const motorcycle: VehicleType = "ELECTRIC_MOTORCYCLE";

async function fillFleet(database: Prisma.TransactionClient, hubId: string, prefix: string, fleetSize: number) {
  let missing = fleetSize - await database.vehicle.count({ where: { hubId } });
  const bays = await database.parkingBay.findMany({ where: { hubId, ...unheldParkingBay(new Date()) }, select: { id: true, code: true } });
  bays.sort((a, b) => Number(b.code.slice(1)) - Number(a.code.slice(1)) || a.code.localeCompare(b.code));
  const existingCodes = new Set((await database.vehicle.findMany({
    where: { code: { startsWith: `${prefix}-V` } }, select: { code: true },
  })).map(({ code }) => code));

  const legacy = await database.vehicle.findMany({
    where: { hubId, code: { in: [1, 2, 3, 4].map((number) => `${prefix}-V${number}`) },
      parkingBayId: null, status: { in: ["AVAILABLE", "UNAVAILABLE"] },
      bookings: { none: { status: "ACTIVE" } }, transfers: { none: { status: { in: ["APPROVED", "IN_PROGRESS"] } } } },
    orderBy: { code: "asc" },
  });
  for (const vehicle of legacy) {
    const bay = bays.shift();
    if (!bay) break;
    await database.vehicle.update({ where: { id: vehicle.id }, data: { parkingBayId: bay.id } });
    await database.parkingBay.update({ where: { id: bay.id }, data: { status: "OCCUPIED" } });
  }

  for (let number = 1; number <= fleetSize && bays.length && missing > 0; number++) {
    const code = `${prefix}-V${number}`;
    if (existingCodes.has(code)) continue;
    const bay = bays.shift()!;
    const type = number % 3 === 0 || number % 4 === 0 ? motorcycle : bicycle;
    const batteryLevel = 46 + (number * 17 + fleetSize * 13) % 52;
    await database.vehicle.create({ data: { id: code, code, hubId, parkingBayId: bay.id, type, batteryLevel } });
    await database.parkingBay.update({ where: { id: bay.id }, data: { status: "OCCUPIED" } });
    missing--;
  }
}

async function fillSlots(database: Prisma.TransactionClient, hubId: string, prefix: string) {
  const existing = await database.parkingBay.findMany({
    where: { hubId }, select: { id: true, code: true, chargers: { select: { code: true } } },
  });
  const bayIds = new Map(existing.map((bay) => [bay.code, bay.id]));
  const chargerCodes = new Set(existing.flatMap((bay) => bay.chargers.map(({ code }) => code)));
  for (let number = 1; number <= slotCount; number++) {
    const code = `P${number}`;
    if (bayIds.has(code) || bayIds.size >= slotCount) continue;
    const bay = await database.parkingBay.create({ data: { id: `${prefix}-${code}`, hubId, code }, select: { id: true } });
    bayIds.set(code, bay.id);
  }
  const linkedBays = new Set(existing.filter(({ chargers }) => chargers.length).map(({ id }) => id));
  for (let number = 1; number <= slotCount && chargerCodes.size < slotCount; number++) {
    const code = `C${number}`;
    const preferredBay = bayIds.get(`P${number}`);
    const parkingBayId = preferredBay && !linkedBays.has(preferredBay) ? preferredBay
      : [...bayIds.values()].find((id) => !linkedBays.has(id));
    if (chargerCodes.has(code) || !parkingBayId) continue;
    await database.charger.create({ data: { id: `${prefix}-${code}`, hubId, code, parkingBayId, vehicleType: number % 2 ? bicycle : motorcycle } });
    chargerCodes.add(code);
    linkedBays.add(parkingBayId);
  }
}

async function sampleCommitments(database: Prisma.TransactionClient, userId: string) {
  const origin = Math.ceil(Date.now() / minute) * minute;
  const at = (offset: number) => new Date(origin + offset * minute);
  const pickup = at(18);
  const returnAt = at(42);
  await database.booking.create({ data: {
    id: "demo-rental-snapshot", userId, vehicleId: "HCMUS-V1", pickupHubId: "dai-hoc-khoa-hoc-tu-nhien",
    returnHubId: "dai-hoc-quoc-te", returnBayId: "IU-P5", startsAt: pickup, endsAt: returnAt, pickupExpiresAt: at(33),
    idempotencyKey: "demo-rental-snapshot", requestFingerprint: "seed-demo-rental-v1",
  } });
  await database.facilityReservation.create({ data: {
    id: "demo-parking-snapshot", userId, kind: "PARKING", vehicleType: bicycle, hubId: "dai-hoc-kinh-te-luat",
    parkingBayId: "UEL-P5", startsAt: at(14), endsAt: at(39), arrivalExpiresAt: at(39),
    idempotencyKey: "demo-parking-snapshot", requestFingerprint: "seed-demo-parking-v1",
  } });
  const startsAt = at(8);
  const endsAt = at(38);
  await database.facilityReservation.create({ data: {
    id: "demo-charging-snapshot", userId, kind: "CHARGING", vehicleType: motorcycle, hubId: "ky-tuc-xa-khu-b",
    parkingBayId: "KTXB-P2", chargerId: "KTXB-C2", startsAt, endsAt,
    idempotencyKey: "demo-charging-snapshot", requestFingerprint: "seed-demo-charging-v1",
    chargingAllocations: { create: { startsAt, endsAt, powerWatts: 1200 } },
  } });
}

async function seed() {
  const warnings = await prisma.$transaction(async (database) => {
    const warnings: string[] = [];
    const freshNetwork = await database.hub.count() === 0;
    let demoUserId = "";
    for (const person of people) {
      const user = await database.user.upsert({ where: { email: person.email }, create: person, update: {} });
      if (person.role === "USER" && user.role === "USER") demoUserId = user.id;
    }
    for (const { site: _site, prefix, fleetSize, previousCoordinates, ...fields } of hubs) {
      const existing = await database.hub.findUnique({ where: { slug: fields.slug } });
      if (!existing) {
        const collision = await database.hub.findFirst({ where: { OR: [
          { latitude: fields.latitude, longitude: fields.longitude }, { name: fields.name },
        ] }, select: { slug: true } });
        if (collision) throw new Error(`Hub ${fields.slug} conflicts with ${collision.slug}. Verify the location and reconcile its slug before seeding.`);
      }
      const hub = existing ?? await database.hub.create({ data: { id: fields.slug, ...fields } });
      if (previousCoordinates && hub.latitude === previousCoordinates[0] && hub.longitude === previousCoordinates[1]) {
        await database.hub.update({ where: { id: hub.id }, data: { latitude: fields.latitude, longitude: fields.longitude } });
      } else if (hub.latitude !== fields.latitude || hub.longitude !== fields.longitude) {
        warnings.push(`${hub.slug}: existing coordinates preserved. Review against the campus catalog.`);
      }
      await fillSlots(database, hub.id, prefix);
      await fillFleet(database, hub.id, prefix, fleetSize);
      const { _count } = await database.hub.findUniqueOrThrow({
        where: { id: hub.id }, select: { _count: { select: { vehicles: true, parkingBays: true, chargers: true } } },
      });
      if (_count.vehicles < 10 || _count.vehicles > 15 || _count.parkingBays !== slotCount || _count.chargers !== slotCount) {
        warnings.push(`${hub.slug}: ${_count.vehicles} vehicles, ${_count.parkingBays} bays, ${_count.chargers} chargers. Review existing resources before resetting demo data.`);
      }
    }
    // The initial commitments use real foreign keys and retain their original times on repeat runs.
    if (freshNetwork && demoUserId) await sampleCommitments(database, demoUserId);
    const extraHubs = await database.hub.findMany({ where: { slug: { notIn: hubs.map(({ slug }) => slug) } }, select: { slug: true } });
    for (const { slug } of extraHubs) warnings.push(`Extra Hub preserved: ${slug}`);
    return warnings;
  }, { timeout: 20_000 });
  for (const warning of warnings) console.warn(warning);
}

seed()
  .then(() => console.log(`Seed data is ready for ${hubs.length} campus locations.`))
  .catch((error: unknown) => {
    console.error("Could not seed the database.", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
