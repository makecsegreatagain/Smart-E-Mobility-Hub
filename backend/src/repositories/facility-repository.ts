import type { FacilityKind, Prisma, PrismaClient } from "@prisma/client";
import { facilityNotification, paymentNotification } from "../domain/notification-events.js";
import { parkingAvailabilityFields, releasableFacilityBay, type ResourceInterval } from "../domain/rental-availability.js";
import { recordNotification } from "./notification-repository.js";
import { withSqliteWriter } from "./sqlite-writer.js";

const hubReference = { id: true, slug: true, name: true } as const;
const bayFields = { id: true, code: true, status: true } satisfies Prisma.ParkingBaySelect;
const chargerFields = { id: true, code: true, status: true, vehicleType: true } satisfies Prisma.ChargerSelect;

const reservationFields = {
  id: true,
  userId: true,
  kind: true,
  status: true,
  vehicleType: true,
  startsAt: true,
  endsAt: true,
  arrivalExpiresAt: true,
  checkedInAt: true,
  checkedOutAt: true,
  hub: { select: { ...hubReference, parkingStatus: true } },
  parkingBay: { select: bayFields },
  charger: { select: chargerFields },
  chargingSession: { select: { releasedAt: true } },
} satisfies Prisma.FacilityReservationSelect;

export type FacilityReservationRecord = Prisma.FacilityReservationGetPayload<{ select: typeof reservationFields }>;

function readInventory(database: Prisma.TransactionClient, hubId: string, now: Date, interval: ResourceInterval, excludedId?: string) {
  return database.hub.findUnique({
    where: { id: hubId },
    select: {
      ...hubReference,
      parkingStatus: true,
      chargingStatus: true,
      parkingBays: {
        orderBy: [{ code: "asc" }, { id: "asc" }],
        select: {
          ...bayFields,
          ...parkingAvailabilityFields(now, interval, excludedId),
          chargers: { orderBy: [{ code: "asc" }, { id: "asc" }], select: chargerFields },
        },
      },
    },
  });
}

export type FacilityInventory = NonNullable<Awaited<ReturnType<typeof readInventory>>>;

function readReservations(database: Prisma.TransactionClient) {
  return {
    list(userId: string, kind: FacilityKind) {
      return database.facilityReservation.findMany({
        where: { userId, kind }, select: reservationFields, orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      });
    },
    find(id: string, userId: string, kind: FacilityKind) {
      return database.facilityReservation.findUnique({ where: { id, userId, kind }, select: reservationFields });
    },
  };
}

function writeReservations(database: Prisma.TransactionClient) {
  async function withNotification(reservation: FacilityReservationRecord) {
    const event = facilityNotification(reservation);
    if (event) await recordNotification(database, event);
    return reservation;
  }

  return {
    ...readReservations(database),
    readInventory: (hubId: string, now: Date, interval: ResourceInterval, excludedId?: string) =>
      readInventory(database, hubId, now, interval, excludedId),
    findReplay(userId: string, kind: FacilityKind, idempotencyKey: string) {
      return database.facilityReservation.findUnique({
        where: { userId_kind_idempotencyKey: { userId, kind, idempotencyKey } },
        select: { ...reservationFields, requestFingerprint: true },
      });
    },
    async create(input: Prisma.FacilityReservationUncheckedCreateInput) {
      return withNotification(await database.facilityReservation.create({ data: input, select: reservationFields }));
    },
    async cancel(id: string, now: Date) {
      const cancelledPayments = await database.paymentTransaction.updateManyAndReturn({
        where: { status: "PENDING", charge: { facilityReservationId: id } },
        data: { status: "CANCELLED", resolvedAt: now },
        select: { id: true, status: true, charge: { select: { userId: true } } },
      });
      const reservation = await database.facilityReservation.update({
        where: { id }, data: { status: "CANCELLED" }, select: reservationFields,
      });
      for (const payment of cancelledPayments) {
        const reference = { service: reservation.kind, referenceId: reservation.id };
        await recordNotification(database, paymentNotification(payment.charge.userId, reference, payment));
      }
      return withNotification(reservation);
    },
    async checkIn(reservation: FacilityReservationRecord, now: Date) {
      await database.parkingBay.update({ where: { id: reservation.parkingBay.id }, data: { status: "OCCUPIED" } });
      return database.facilityReservation.update({
        where: { id: reservation.id },
        data: { status: "CHECKED_IN", checkedInAt: now },
        select: reservationFields,
      });
    },
    async checkOut(reservation: FacilityReservationRecord, now: Date) {
      await database.parkingBay.updateMany({
        where: releasableFacilityBay(reservation.parkingBay.id, reservation.id),
        data: { status: "AVAILABLE" },
      });
      return withNotification(await database.facilityReservation.update({
        where: { id: reservation.id },
        data: { status: "COMPLETED", checkedOutAt: now },
        select: reservationFields,
      }));
    },
  };
}

export function createFacilityRepository(prisma: PrismaClient) {
  return {
    ...readReservations(prisma),
    readInventory(hubId: string, now: Date, interval: ResourceInterval) {
      return prisma.$transaction((database) => readInventory(database, hubId, now, interval));
    },
    write<T>(
      target: { hubId: string } | { reservationId: string },
      work: (repository: ReturnType<typeof writeReservations>) => Promise<T>,
    ): Promise<T> {
      return withSqliteWriter(
        prisma,
        (database) => "hubId" in target
          ? database.$executeRaw`UPDATE "Hub" SET "parkingStatus" = "parkingStatus" WHERE "id" = ${target.hubId}`
          : database.$executeRaw`UPDATE "FacilityReservation" SET "status" = "status" WHERE "id" = ${target.reservationId}`,
        (database) => work(writeReservations(database)),
      );
    },
  };
}

export type FacilityRepository = ReturnType<typeof createFacilityRepository>;
