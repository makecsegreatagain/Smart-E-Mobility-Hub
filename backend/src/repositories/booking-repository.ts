import type { Prisma, PrismaClient } from "@prisma/client";
import { bookingExtensionNotification, bookingNotification } from "../domain/notification-events.js";
import { liveReturnHold, liveTransferHold, unheldParkingBay } from "../domain/rental-availability.js";
import { tariffPriceFields } from "../domain/tariff.js";
import { HttpError } from "../http/errors.js";
import { recordNotification } from "./notification-repository.js";
import { withSqliteWriter } from "./sqlite-writer.js";
import { findApplicableTariff } from "./tariff-repository.js";

const hubFields = { id: true, slug: true, name: true } as const;
const bookingFields = {
  id: true,
  userId: true,
  status: true,
  startsAt: true,
  endsAt: true,
  pickupExpiresAt: true,
  acceptedTariffVersion: { select: tariffPriceFields },
  vehicle: { select: { id: true, code: true, type: true, batteryLevel: true, status: true, hubId: true, parkingBayId: true } },
  pickupHub: { select: { ...hubFields, rentalStatus: true } },
  returnHub: { select: { ...hubFields, parkingStatus: true } },
  returnBay: {
    select: {
      id: true,
      code: true,
      status: true,
      vehicle: { select: { id: true } },
      chargers: { where: { status: "IN_USE" }, take: 1, select: { id: true } },
    },
  },
  rental: { select: { id: true, startedAt: true, returnedAt: true } },
} satisfies Prisma.BookingSelect;

export type BookingRecord = Prisma.BookingGetPayload<{ select: typeof bookingFields }>;

function readBookings(database: Prisma.TransactionClient) {
  return {
    listOwned(userId: string) {
      return database.booking.findMany({ where: { userId }, select: bookingFields, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
    },
    findOwned(userId: string, id: string) {
      return database.booking.findUnique({ where: { id, userId }, select: bookingFields });
    },
  };
}

function reservationQueries(database: Prisma.TransactionClient) {
  return {
    findRentalTariff(now: Date) {
      return findApplicableTariff(database, "RENTAL", now);
    },
    findVehicle(id: string) {
      return database.vehicle.findUnique({
        where: { id },
        select: {
          id: true, code: true, type: true, batteryLevel: true, status: true,
          transfers: { where: liveTransferHold(), take: 1, select: { id: true } },
          hub: { select: { id: true, rentalStatus: true, latitude: true, longitude: true } },
        },
      });
    },
    findReturnHub(id: string) {
      return database.hub.findUnique({ where: { id }, select: { id: true, parkingStatus: true, latitude: true, longitude: true } });
    },
    listCommitments(vehicleId: string, now: Date) {
      return database.booking.findMany({
        where: { vehicleId, ...liveReturnHold(now) },
        select: { id: true, status: true, startsAt: true, endsAt: true, returnHubId: true },
      });
    },
    findReturnBay(hubId: string, now: Date) {
      return database.parkingBay.findFirst({
        where: { hubId, ...unheldParkingBay(now) },
        select: { id: true },
        orderBy: [{ code: "asc" }, { id: "asc" }],
      });
    },
  };
}

export type ReservationQueries = ReturnType<typeof reservationQueries>;

function writeBookings(database: Prisma.TransactionClient) {
  async function withNotification(booking: BookingRecord) {
    await recordNotification(database, bookingNotification(booking));
    return booking;
  }

  return {
    ...readBookings(database),
    ...reservationQueries(database),
    findByIdempotencyKey(userId: string, idempotencyKey: string) {
      return database.booking.findUnique({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        select: { ...bookingFields, requestFingerprint: true },
      });
    },
    async create(input: Prisma.BookingUncheckedCreateInput) {
      return withNotification(await database.booking.create({ data: input, select: bookingFields }));
    },
    async cancel(id: string) {
      return withNotification(await database.booking.update({ where: { id }, data: { status: "CANCELLED" }, select: bookingFields }));
    },
    async pickup(booking: BookingRecord, now: Date) {
      if (booking.vehicle.parkingBayId) {
        await database.parkingBay.updateMany({
          where: { id: booking.vehicle.parkingBayId, hubId: booking.pickupHub.id, status: "OCCUPIED" },
          data: { status: "AVAILABLE" },
        });
      }
      await database.vehicle.update({ where: { id: booking.vehicle.id }, data: { status: "IN_USE", parkingBayId: null } });
      await database.rental.create({ data: { bookingId: booking.id, startedAt: now } });
      return withNotification(await database.booking.update({ where: { id: booking.id }, data: { status: "ACTIVE" }, select: bookingFields }));
    },
    async extend(id: string, endsAt: Date) {
      const booking = await database.booking.update({ where: { id }, data: { endsAt }, select: bookingFields });
      await recordNotification(database, bookingExtensionNotification(booking));
      return booking;
    },
    async returnVehicle(booking: BookingRecord, now: Date) {
      await database.parkingBay.update({ where: { id: booking.returnBay.id }, data: { status: "OCCUPIED" } });
      await database.vehicle.update({
        where: { id: booking.vehicle.id },
        data: { hubId: booking.returnHub.id, parkingBayId: booking.returnBay.id, status: "AVAILABLE" },
      });
      await database.rental.update({ where: { bookingId: booking.id }, data: { returnedAt: now } });
      return withNotification(await database.booking.update({ where: { id: booking.id }, data: { status: "COMPLETED" }, select: bookingFields }));
    },
  };
}

export function createBookingRepository(prisma: PrismaClient) {
  return {
    ...readBookings(prisma),
    readReservation<T>(work: (repository: ReservationQueries) => Promise<T>): Promise<T> {
      return prisma.$transaction((database) => work(reservationQueries(database)));
    },
    write<T>(target: { vehicleId: string } | { bookingId: string }, work: (repository: ReturnType<typeof writeBookings>) => Promise<T>): Promise<T> {
      return withSqliteWriter(
        prisma,
        (database) => "vehicleId" in target
          ? database.$executeRaw`UPDATE "Vehicle" SET "status" = "status" WHERE "id" = ${target.vehicleId}`
          : database.$executeRaw`UPDATE "Booking" SET "status" = "status" WHERE "id" = ${target.bookingId}`,
        (database) => work(writeBookings(database)),
        new HttpError(503, "RENTAL_BUSY", "Hệ thống đang xử lý lượt thuê khác. Vui lòng thử lại."),
      );
    },
  };
}

export type BookingRepository = ReturnType<typeof createBookingRepository>;
