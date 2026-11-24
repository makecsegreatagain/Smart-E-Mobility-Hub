import type { HubService, Prisma, PrismaClient, ServiceStatus } from "@prisma/client";
import { liveFacilityHold, liveReturnHold, parkingAvailabilityFields, vehicleAvailabilityFields } from "../domain/rental-availability.js";
import { withSqliteWriter } from "./sqlite-writer.js";

export const monitoredKinds = ["VEHICLE", "PARKING_BAY", "CHARGER"] as const;
export type MonitoredKind = (typeof monitoredKinds)[number];

export const serviceStatusFields = {
  RENTAL: "rentalStatus",
  PARKING: "parkingStatus",
  CHARGING: "chargingStatus",
} as const satisfies Record<HubService, string>;

const hubRef = { id: true, slug: true, name: true } satisfies Prisma.HubSelect;
const hubFields = {
  ...hubRef, address: true, latitude: true, longitude: true, kind: true, managementVersion: true, updatedAt: true,
  rentalStatus: true, parkingStatus: true, chargingStatus: true,
} satisfies Prisma.HubSelect;
const asset = { id: true, code: true, status: true, updatedAt: true } as const;
const incidentFields = { id: true, status: true, description: true, createdAt: true } satisfies Prisma.IncidentSelect;
const serviceChangeFields = { id: true, service: true, fromStatus: true, toStatus: true, reason: true, createdAt: true } satisfies Prisma.HubServiceChangeSelect;
const commitmentFields = { id: true, status: true, startsAt: true, endsAt: true } as const;

const bookingFields = {
  ...commitmentFields,
  pickupExpiresAt: true,
  vehicle: { select: { code: true } },
  pickupHub: { select: hubRef },
  returnHub: { select: hubRef },
  returnBay: { select: { code: true } },
  rental: { select: { startedAt: true, returnedAt: true } },
} satisfies Prisma.BookingSelect;

const reservationFields = {
  ...commitmentFields,
  kind: true,
  arrivalExpiresAt: true,
  checkedInAt: true,
  checkedOutAt: true,
  parkingBay: { select: { code: true } },
  charger: { select: { code: true } },
} satisfies Prisma.FacilityReservationSelect;

function inventoryFields(now: Date) {
  return {
    ...hubFields,
    vehicles: { orderBy: { code: "asc" }, select: {
      ...asset, type: true, batteryLevel: true, parkingBayId: true,
      ...vehicleAvailabilityFields(now),
      _count: { select: { bookings: { where: { status: "ACTIVE", rental: { is: { returnedAt: null } } } } } },
    } },
    parkingBays: { orderBy: { code: "asc" }, select: { ...asset, ...parkingAvailabilityFields(now) } },
    chargers: { orderBy: { code: "asc" }, select: { ...asset, vehicleType: true, parkingBayId: true } },
  } satisfies Prisma.HubSelect;
}

export type OperatorInventory = Prisma.HubGetPayload<{ select: ReturnType<typeof inventoryFields> }>;
export type AffectedBooking = Prisma.BookingGetPayload<{ select: typeof bookingFields }>;
export type AffectedReservation = Prisma.FacilityReservationGetPayload<{ select: typeof reservationFields }>;

const incidentHubFields = {
  id: true, status: true, hubId: true,
  vehicle: { select: { hubId: true } },
  parkingBay: { select: { hubId: true } },
  charger: { select: { hubId: true } },
  booking: { select: { pickupHubId: true, returnHubId: true } },
  reservation: { select: { hubId: true } },
} satisfies Prisma.IncidentSelect;

export type OpenIncident = Prisma.IncidentGetPayload<{ select: typeof incidentHubFields }>;

export function resourceHubFilter(kind: MonitoredKind, id: string): Prisma.HubWhereInput {
  switch (kind) {
    case "VEHICLE": return { vehicles: { some: { id } } };
    case "PARKING_BAY": return { parkingBays: { some: { id } } };
    case "CHARGER": return { chargers: { some: { id } } };
  }
}

function resourceIncidentFilter(kind: MonitoredKind, id: string): Prisma.IncidentWhereInput {
  switch (kind) {
    case "VEHICLE": return { OR: [{ vehicleId: id }, { booking: { vehicleId: id } }] };
    case "PARKING_BAY": return { OR: [{ parkingBayId: id }, { booking: { returnBayId: id } }, { reservation: { parkingBayId: id } }] };
    case "CHARGER": return { OR: [{ chargerId: id }, { reservation: { chargerId: id } }] };
  }
}

function queries(database: Prisma.TransactionClient) {
  return {
    listInventory(now: Date, where?: Prisma.HubWhereInput) {
      return database.hub.findMany({ where, select: inventoryFields(now), orderBy: [{ name: "asc" }, { id: "asc" }] });
    },
    findHub(slug: string) {
      return database.hub.findUnique({ where: { slug }, select: hubFields });
    },
    openIncidents() {
      return database.incident.findMany({
        where: { status: { in: ["OPEN", "IN_PROGRESS"] } },
        select: incidentHubFields,
      });
    },
    serviceChanges(hubId: string) {
      return database.hubServiceChange.findMany({
        where: { hubId }, select: serviceChangeFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
    },
    updateHub(id: string, data: Prisma.HubUpdateInput) {
      return database.hub.update({ where: { id }, data: { ...data, managementVersion: { increment: 1 } } });
    },
    logServiceChange(data: {
      hubId: string; operatorId: string; service: HubService; fromStatus: ServiceStatus; toStatus: ServiceStatus; reason?: string;
    }) {
      return database.hubServiceChange.create({ data, select: serviceChangeFields });
    },
    async affectedCommitments(hubId: string, service: HubService, now: Date) {
      const bookings = service === "CHARGING" ? [] : await database.booking.findMany({
        where: { ...liveReturnHold(now), [service === "RENTAL" ? "pickupHubId" : "returnHubId"]: hubId },
        select: bookingFields,
      });
      const reservations = service === "RENTAL" ? [] : await database.facilityReservation.findMany({
        where: { ...liveFacilityHold(now), hubId, kind: service === "CHARGING" ? "CHARGING" : undefined },
        select: reservationFields,
      });
      return { bookings, reservations };
    },
    async resourceRelations(kind: MonitoredKind, id: string) {
      const bookings = kind === "CHARGER" ? [] : await database.booking.findMany({
        where: kind === "VEHICLE" ? { vehicleId: id } : { returnBayId: id },
        select: bookingFields,
      });
      const reservations = kind === "VEHICLE" ? [] : await database.facilityReservation.findMany({
        where: kind === "CHARGER" ? { chargerId: id } : { parkingBayId: id },
        select: reservationFields,
      });
      const incidents = await database.incident.findMany({
        where: resourceIncidentFilter(kind, id), select: incidentFields,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      return { bookings, reservations, incidents };
    },
    async statisticsSources(hubId: string | undefined, startsAt: Date, dataThrough: Date) {
      const hubs = await database.hub.findMany({ where: { id: hubId }, select: hubRef, orderBy: [{ name: "asc" }, { id: "asc" }] });
      const firstBooking = await database.booking.aggregate({ where: { pickupHubId: hubId }, _min: { createdAt: true } });
      const firstReservation = await database.facilityReservation.aggregate({ where: { hubId }, _min: { createdAt: true } });
      const bookings = await database.booking.findMany({
        where: { pickupHubId: hubId, createdAt: { gte: startsAt, lt: dataThrough } },
        select: { pickupHubId: true },
      });
      const rentals = await database.rental.findMany({
        where: { booking: { pickupHubId: hubId }, startedAt: { lt: dataThrough }, OR: [
          { returnedAt: null }, { returnedAt: { gte: startsAt } },
        ] },
        select: { startedAt: true, returnedAt: true, booking: { select: { pickupHubId: true } } },
      });
      const reservations = await database.facilityReservation.findMany({
        where: { hubId, OR: [
          { createdAt: { gte: startsAt, lt: dataThrough } },
          { kind: "PARKING", checkedInAt: { lt: dataThrough }, OR: [{ checkedOutAt: null }, { checkedOutAt: { gte: startsAt } }] },
        ] },
        select: { hubId: true, kind: true, createdAt: true, checkedInAt: true, checkedOutAt: true },
      });
      const chargingSessions = await database.chargingSession.findMany({
        where: { reservation: { hubId }, startedAt: { lt: dataThrough }, OR: [
          { endedAt: null }, { endedAt: { gte: startsAt } },
        ] },
        select: { startedAt: true, endedAt: true, reservation: { select: { hubId: true } } },
      });
      const earliest = [firstBooking._min.createdAt, firstReservation._min.createdAt]
        .filter((date): date is Date => date !== null).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
      return { hubs, bookings, rentals, reservations, chargingSessions, earliest };
    },
  };
}

export type OperatorManagementQueries = ReturnType<typeof queries>;

export function createOperatorManagementRepository(prisma: PrismaClient) {
  return {
    read<T>(work: (database: OperatorManagementQueries) => Promise<T>) {
      return prisma.$transaction((database) => work(queries(database)));
    },
    write<T>(slug: string, work: (database: OperatorManagementQueries) => Promise<T>) {
      return withSqliteWriter(
        prisma,
        (database) => database.$executeRaw`UPDATE "Hub" SET "managementVersion" = "managementVersion" WHERE "slug" = ${slug}`,
        (database) => work(queries(database)),
      );
    },
  };
}

export type OperatorManagementRepository = ReturnType<typeof createOperatorManagementRepository>;
