import { join } from "node:path";
import { PrismaClient } from "@prisma/client";
import type {
  ChargerStatus,
  HubKind,
  ParkingBayStatus,
  ServiceStatus,
  VehicleStatus,
  VehicleType,
} from "@prisma/client";

type HubSeed = {
  slug: string;
  prefix: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  kind: HubKind;
  chargingStatus?: ServiceStatus;
  vehicles: readonly (readonly [VehicleType, number, VehicleStatus?])[];
  parkingBays: readonly ParkingBayStatus[];
  chargers: readonly (readonly [number, VehicleType, ChargerStatus])[];
};

// Approximate sample locations, pending the team's official hub catalog.
const hubs: readonly HubSeed[] = [
  {
    slug: "metro-dhqg",
    prefix: "METRO",
    name: "Ga Metro ĐHQG",
    address: "Ga Đại học Quốc gia, Khu đô thị ĐHQG-HCM",
    latitude: 10.8669,
    longitude: 106.8047,
    kind: "METRO",
    vehicles: [
      ["ELECTRIC_BICYCLE", 91],
      ["ELECTRIC_BICYCLE", 68],
      ["ELECTRIC_MOTORCYCLE", 82],
      ["ELECTRIC_MOTORCYCLE", 34, "IN_USE"],
    ],
    parkingBays: ["AVAILABLE", "OCCUPIED", "AVAILABLE", "AVAILABLE", "OCCUPIED"],
    chargers: [
      [1, "ELECTRIC_BICYCLE", "AVAILABLE"],
      [2, "ELECTRIC_MOTORCYCLE", "IN_USE"],
    ],
  },
  {
    slug: "dai-hoc-bach-khoa",
    prefix: "HCMUT",
    name: "Đại học Bách khoa",
    address: "Cơ sở Dĩ An, Khu đô thị ĐHQG-HCM",
    latitude: 10.8809,
    longitude: 106.8062,
    kind: "UNIVERSITY",
    vehicles: [
      ["ELECTRIC_BICYCLE", 84],
      ["ELECTRIC_BICYCLE", 53],
      ["ELECTRIC_MOTORCYCLE", 96],
      ["ELECTRIC_MOTORCYCLE", 71],
    ],
    parkingBays: ["AVAILABLE", "AVAILABLE", "AVAILABLE", "OCCUPIED", "AVAILABLE"],
    chargers: [
      [1, "ELECTRIC_BICYCLE", "AVAILABLE"],
      [2, "ELECTRIC_MOTORCYCLE", "AVAILABLE"],
    ],
  },
  {
    slug: "dai-hoc-cong-nghe-thong-tin",
    prefix: "UIT",
    name: "Đại học Công nghệ Thông tin",
    address: "Trường Đại học Công nghệ Thông tin, Khu đô thị ĐHQG-HCM",
    latitude: 10.8701,
    longitude: 106.8030,
    kind: "UNIVERSITY",
    chargingStatus: "RESTRICTED",
    vehicles: [
      ["ELECTRIC_BICYCLE", 78],
      ["ELECTRIC_BICYCLE", 18, "UNAVAILABLE"],
      ["ELECTRIC_MOTORCYCLE", 87],
      ["ELECTRIC_MOTORCYCLE", 61],
    ],
    parkingBays: ["AVAILABLE", "UNAVAILABLE", "AVAILABLE", "OCCUPIED", "AVAILABLE"],
    chargers: [
      [1, "ELECTRIC_BICYCLE", "AVAILABLE"],
      [2, "ELECTRIC_MOTORCYCLE", "UNAVAILABLE"],
    ],
  },
  {
    slug: "dai-hoc-khoa-hoc-tu-nhien",
    prefix: "HCMUS",
    name: "Đại học Khoa học Tự nhiên",
    address: "Cơ sở Khu đô thị ĐHQG-HCM, Trường Đại học Khoa học Tự nhiên",
    latitude: 10.8755,
    longitude: 106.7989,
    kind: "UNIVERSITY",
    vehicles: [
      ["ELECTRIC_BICYCLE", 94],
      ["ELECTRIC_BICYCLE", 56],
      ["ELECTRIC_MOTORCYCLE", 79],
      ["ELECTRIC_MOTORCYCLE", 27, "IN_USE"],
    ],
    parkingBays: ["AVAILABLE", "AVAILABLE", "OCCUPIED", "AVAILABLE", "OCCUPIED"],
    chargers: [
      [1, "ELECTRIC_BICYCLE", "AVAILABLE"],
      [2, "ELECTRIC_MOTORCYCLE", "AVAILABLE"],
    ],
  },
];

const people = [
  { id: "demo-user", email: "user@example.test", displayName: "Sinh viên mẫu", role: "USER" },
  { id: "demo-operator", email: "operator@example.test", displayName: "Điều phối viên mẫu", role: "OPERATOR" },
] as const;

const databaseUrl = process.env.DATABASE_URL ?? `file:${join(__dirname, "dev.db")}`;
const prisma = new PrismaClient({ datasourceUrl: databaseUrl });

async function seed() {
  await prisma.$transaction(async (transaction) => {
    for (const person of people) {
      await transaction.user.upsert({ where: { email: person.email }, create: person, update: {} });
    }

    for (const fixture of hubs) {
      const { prefix, vehicles, parkingBays, chargers, ...hubFields } = fixture;
      const hub = await transaction.hub.upsert({
        where: { slug: fixture.slug },
        create: { id: fixture.slug, ...hubFields },
        update: {},
      });

      for (const [index, [type, batteryLevel, status]] of vehicles.entries()) {
        const code = `${prefix}-V${index + 1}`;
        await transaction.vehicle.upsert({
          where: { code },
          create: { id: code, hubId: hub.id, code, type, batteryLevel, status },
          update: {},
        });
      }

      const bayIds: string[] = [];
      for (const [index, status] of parkingBays.entries()) {
        const code = `P${index + 1}`;
        const bay = await transaction.parkingBay.upsert({
          where: { hubId_code: { hubId: hub.id, code } },
          create: { id: `${prefix}-${code}`, hubId: hub.id, code, status },
          update: {},
        });
        bayIds.push(bay.id);
      }

      for (const [index, [bayNumber, vehicleType, status]] of chargers.entries()) {
        const code = `C${index + 1}`;
        const parkingBayId = bayIds[bayNumber - 1];
        if (parkingBayId === undefined) throw new Error(`Missing parking bay for ${prefix}-${code}`);

        await transaction.charger.upsert({
          where: { hubId_code: { hubId: hub.id, code } },
          create: { id: `${prefix}-${code}`, hubId: hub.id, parkingBayId, code, vehicleType, status },
          update: {},
        });
      }
    }
  });
}

seed()
  .then(() => console.log(`Seed data is ready for ${hubs.length} hubs.`))
  .catch((error: unknown) => {
    console.error("Could not seed the database.", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
