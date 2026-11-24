import type { PaymentStatus, Prisma, PrismaClient } from "@prisma/client";
import type { PaymentReference } from "../domain/mock-payment.js";
import { tariffPriceFields, type VersionedTariffPrice } from "../domain/tariff.js";
import { paymentNotification } from "../domain/notification-events.js";
import { recordNotification } from "./notification-repository.js";
import { withSqliteWriter } from "./sqlite-writer.js";
import { findApplicableTariff } from "./tariff-repository.js";

const chargeFields = { id: true, amountVnd: true, tariffCode: true } satisfies Prisma.PaymentChargeSelect;
const transactionFields = { id: true, chargeId: true, status: true, createdAt: true, resolvedAt: true } satisfies Prisma.PaymentTransactionSelect;
const notificationTransactionFields = {
  ...transactionFields,
  charge: { select: { userId: true } },
} satisfies Prisma.PaymentTransactionSelect;
const facilityFields = {
  id: true, kind: true, status: true, endsAt: true, checkedOutAt: true,
  hub: { select: { name: true } },
  parkingBay: { select: { code: true } },
  charger: { select: { code: true } },
} satisfies Prisma.FacilityReservationSelect;
const bookingFields = {
  id: true, status: true,
  acceptedTariffVersion: { select: tariffPriceFields },
  vehicle: { select: { code: true } },
  returnHub: { select: { name: true } },
} satisfies Prisma.BookingSelect;
const rentalFields = { id: true, returnedAt: true } satisfies Prisma.RentalSelect;
const ownedTransactionFields = {
  ...transactionFields,
  charge: { select: {
    ...chargeFields,
    facilityReservation: { select: facilityFields },
    rental: { select: { ...rentalFields, booking: { select: bookingFields } } },
  } },
} satisfies Prisma.PaymentTransactionSelect;

export type ChargeRecord = Prisma.PaymentChargeGetPayload<{ select: typeof chargeFields }>;
export type TransactionRecord = Prisma.PaymentTransactionGetPayload<{ select: typeof transactionFields }>;
export type FacilitySourceRecord = Prisma.FacilityReservationGetPayload<{ select: typeof facilityFields }>;
export type BookingSourceRecord = Prisma.BookingGetPayload<{ select: typeof bookingFields }>;
export type RentalSourceRecord = Prisma.RentalGetPayload<{ select: typeof rentalFields }>;
export type OwnedTransactionRecord = Prisma.PaymentTransactionGetPayload<{ select: typeof ownedTransactionFields }>;

export type ChargeLink = { facilityReservationId: string } | { rentalId: string };
type ChargeInput = ChargeLink & VersionedTariffPrice & { userId: string };
type TransactionTarget = { id: string } | { userId: string };

function paymentQueries(database: Prisma.TransactionClient) {
  async function withNotification(
    reference: PaymentReference,
    { charge, ...record }: Prisma.PaymentTransactionGetPayload<{ select: typeof notificationTransactionFields }>,
  ) {
    await recordNotification(database, paymentNotification(charge.userId, reference, record));
    return record;
  }

  return {
    findApplicableTariff: (service: PaymentReference["service"], at: Date) => findApplicableTariff(database, service, at),
    async findSource(userId: string, { service, referenceId }: PaymentReference) {
      if (service === "RENTAL") {
        const booking = await database.booking.findUnique({
          where: { id: referenceId, userId },
          select: { ...bookingFields, rental: { select: { ...rentalFields, paymentCharge: { select: chargeFields } } } },
        });
        return booking ? { booking } : null;
      }
      const facility = await database.facilityReservation.findUnique({
        where: { id: referenceId, userId, kind: service },
        select: { ...facilityFields, paymentCharge: { select: chargeFields } },
      });
      return facility ? { facility } : null;
    },
    listHistory(userId: string) {
      return database.paymentTransaction.findMany({
        where: { charge: { userId } },
        select: ownedTransactionFields,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
    },
    findOwnedTransaction(userId: string, id: string) {
      return database.paymentTransaction.findFirst({
        where: { id, charge: { userId } },
        select: ownedTransactionFields,
      });
    },
    findByKey(chargeId: string, idempotencyKey: string) {
      return database.paymentTransaction.findUnique({
        where: { chargeId_idempotencyKey: { chargeId, idempotencyKey } },
        select: transactionFields,
      });
    },
    currentTransaction(chargeId: string) {
      return database.paymentTransaction.findFirst({
        where: { chargeId, status: { in: ["PAID", "PENDING"] } },
        select: transactionFields,
      });
    },
    lastTransaction(chargeId: string) {
      return database.paymentTransaction.findFirst({
        where: { chargeId },
        select: transactionFields,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
    },
    createCharge(data: ChargeInput) {
      return database.paymentCharge.create({ data, select: chargeFields });
    },
    async createTransaction(chargeId: string, idempotencyKey: string, reference: PaymentReference) {
      const transaction = await database.paymentTransaction.create({
        data: { chargeId, idempotencyKey }, select: notificationTransactionFields,
      });
      return withNotification(reference, transaction);
    },
    async resolveTransaction(id: string, status: Exclude<PaymentStatus, "PENDING">, resolvedAt: Date, reference: PaymentReference) {
      const transaction = await database.paymentTransaction.update({
        where: { id }, data: { status, resolvedAt }, select: notificationTransactionFields,
      });
      return withNotification(reference, transaction);
    },
  };
}

export type PaymentQueries = ReturnType<typeof paymentQueries>;

export function createPaymentRepository(prisma: PrismaClient) {
  return {
    read<T>(work: (database: PaymentQueries) => Promise<T>) {
      return prisma.$transaction((database) => work(paymentQueries(database)));
    },
    listHistory: paymentQueries(prisma).listHistory,
    write<T>(target: TransactionTarget, work: (database: PaymentQueries) => Promise<T>) {
      return withSqliteWriter(
        prisma,
        (database) => "id" in target
          ? database.$executeRaw`UPDATE "PaymentTransaction" SET "id" = "id" WHERE "id" = ${target.id}`
          : database.$executeRaw`UPDATE "User" SET "role" = "role" WHERE "id" = ${target.userId}`,
        (database) => work(paymentQueries(database)),
      );
    },
  };
}
