import type { IncidentResourceKind, Prisma, PrismaClient } from "@prisma/client";
import { recordNotification } from "./notification-repository.js";
import { withSqliteWriter } from "./sqlite-writer.js";

const hubFields = { id: true, name: true } as const;
const equipmentFields = { id: true, code: true, hub: { select: hubFields } } as const;
const bookingFields = { id: true, vehicle: { select: { code: true } } } as const;
const reservationFields = {
  id: true, kind: true, hub: { select: hubFields }, parkingBay: { select: { code: true } }, charger: { select: { code: true } },
} as const;

const updateFields = {
  id: true, status: true, category: true, note: true, resolution: true, createdAt: true,
} satisfies Prisma.IncidentUpdateSelect;

const incidentFields = {
  id: true,
  status: true,
  category: true,
  resolution: true,
  version: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  resourceKind: true,
  reporter: { select: { id: true, displayName: true, email: true } },
  vehicle: { select: equipmentFields },
  hub: { select: hubFields },
  parkingBay: { select: equipmentFields },
  charger: { select: equipmentFields },
  booking: { select: bookingFields },
  reservation: { select: reservationFields },
  updates: { select: updateFields, orderBy: { version: "asc" } },
} satisfies Prisma.IncidentSelect;

export type IncidentRecord = Prisma.IncidentGetPayload<{ select: typeof incidentFields }>;

export function equipmentLabel(asset: { code: string; hub: { name: string } }) {
  return `${asset.code} · ${asset.hub.name}`;
}

export function bookingLabel(booking: { id: string; vehicle: { code: string } }) {
  return `Thuê xe ${booking.vehicle.code} · ${booking.id}`;
}

export function reservationLabel(reservation: NonNullable<IncidentRecord["reservation"]>) {
  const service = reservation.kind === "CHARGING" ? "Lịch sạc" : "Đặt chỗ đỗ";
  return `${service} ${reservation.charger?.code ?? reservation.parkingBay.code} · ${reservation.hub.name} · ${reservation.id}`;
}

function readIncidents(database: Prisma.TransactionClient) {
  return {
    list(where: Prisma.IncidentWhereInput) {
      return database.incident.findMany({ where, orderBy: [{ updatedAt: "desc" }, { id: "desc" }], select: incidentFields });
    },
    find(id: string, reporterId?: string) {
      return database.incident.findUnique({ where: { id, reporterId }, select: incidentFields });
    },
    async listResources(reporterId: string, kind: IncidentResourceKind, hubId?: string, id?: string) {
      switch (kind) {
        case "VEHICLE": {
          const vehicles = await database.vehicle.findMany({
            where: { id, hubId }, select: equipmentFields, orderBy: [{ hub: { name: "asc" } }, { code: "asc" }],
          });
          return vehicles.map((item) => ({ id: item.id, label: equipmentLabel(item) }));
        }
        case "HUB": {
          const hubs = await database.hub.findMany({
            where: { id: id ?? hubId }, select: hubFields, orderBy: [{ name: "asc" }, { id: "asc" }],
          });
          return hubs.map((item) => ({ id: item.id, label: item.name }));
        }
        case "PARKING_BAY": {
          const bays = await database.parkingBay.findMany({
            where: { id, hubId }, select: equipmentFields, orderBy: [{ hub: { name: "asc" } }, { code: "asc" }],
          });
          return bays.map((item) => ({ id: item.id, label: equipmentLabel(item) }));
        }
        case "CHARGER": {
          const chargers = await database.charger.findMany({
            where: { id, hubId }, select: equipmentFields, orderBy: [{ hub: { name: "asc" } }, { code: "asc" }],
          });
          return chargers.map((item) => ({ id: item.id, label: equipmentLabel(item) }));
        }
        case "BOOKING": {
          const bookings = await database.booking.findMany({
            where: { id, userId: reporterId, OR: hubId ? [{ pickupHubId: hubId }, { returnHubId: hubId }] : undefined },
            select: bookingFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          });
          return bookings.map((item) => ({ id: item.id, label: bookingLabel(item) }));
        }
        case "RESERVATION": {
          const reservations = await database.facilityReservation.findMany({
            where: { id, hubId, userId: reporterId },
            select: reservationFields, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          });
          return reservations.map((item) => ({ id: item.id, label: reservationLabel(item) }));
        }
      }
    },
  };
}

function writeIncidents(database: Prisma.TransactionClient) {
  return {
    ...readIncidents(database),
    findReportReplay(reporterId: string, idempotencyKey: string) {
      return database.incident.findUnique({
        where: { reporterId_idempotencyKey: { reporterId, idempotencyKey } },
        select: { ...incidentFields, requestFingerprint: true },
      });
    },
    findUpdateReplay(incidentId: string, operatorId: string, idempotencyKey: string) {
      return database.incidentUpdate.findUnique({
        where: { incidentId_operatorId_idempotencyKey: { incidentId, operatorId, idempotencyKey } },
        select: { requestFingerprint: true },
      });
    },
    create(data: Prisma.IncidentUncheckedCreateInput) {
      return database.incident.create({
        data: { ...data, updates: { create: { status: "OPEN", version: 1 } } },
        select: incidentFields,
      });
    },
    update(id: string, data: Prisma.IncidentUncheckedUpdateInput, history: Prisma.IncidentUpdateUncheckedCreateWithoutIncidentInput) {
      return database.incident.update({
        where: { id },
        data: { ...data, version: { increment: 1 }, updates: { create: history } },
        select: incidentFields,
      });
    },
    notify(event: Parameters<typeof recordNotification>[1]) {
      return recordNotification(database, event);
    },
  };
}

export function createIncidentRepository(prisma: PrismaClient) {
  return {
    ...readIncidents(prisma),
    write<T>(
      target: { reporterId: string } | { incidentId: string },
      work: (repository: ReturnType<typeof writeIncidents>) => Promise<T>,
    ) {
      return withSqliteWriter(
        prisma,
        (database) => "reporterId" in target
          ? database.$executeRaw`UPDATE "User" SET "id" = "id" WHERE "id" = ${target.reporterId}`
          : database.$executeRaw`UPDATE "Incident" SET "version" = "version" WHERE "id" = ${target.incidentId}`,
        (database) => work(writeIncidents(database)),
      );
    },
  };
}

export type IncidentRepository = ReturnType<typeof createIncidentRepository>;
