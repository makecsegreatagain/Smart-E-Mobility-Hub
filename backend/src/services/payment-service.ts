import type { PrismaClient } from "@prisma/client";
import {
  mockPaymentOutcomes,
  type MockPaymentOutcome,
  type PaymentQuoteExpectation,
  type PaymentReference,
} from "../domain/mock-payment.js";
import { priceOfTariff, type TariffPrice, type VersionedTariffPrice } from "../domain/tariff.js";
import { HttpError } from "../http/errors.js";
import {
  createPaymentRepository,
  type BookingSourceRecord,
  type ChargeLink,
  type ChargeRecord,
  type FacilitySourceRecord,
  type OwnedTransactionRecord,
  type PaymentQueries,
  type RentalSourceRecord,
  type TransactionRecord,
} from "../repositories/payment-repository.js";

type PaymentSource = PaymentReference & {
  description: string;
  link: ChargeLink | null;
  eligible: boolean;
  expiresAt?: Date;
  acceptedPrice?: VersionedTariffPrice;
};

function rentalSource(booking: BookingSourceRecord, rental: RentalSourceRecord | null): PaymentSource {
  return {
    service: "RENTAL",
    referenceId: booking.id,
    description: `Thuê xe · ${booking.vehicle.code} · ${booking.returnHub.name}`,
    link: rental ? { rentalId: rental.id } : null,
    eligible: booking.status === "COMPLETED" && !!rental?.returnedAt,
    acceptedPrice: booking.acceptedTariffVersion ? priceOfTariff(booking.acceptedTariffVersion) : undefined,
  };
}

function facilitySource(facility: FacilitySourceRecord): PaymentSource {
  const common = { referenceId: facility.id, link: { facilityReservationId: facility.id } };
  if (facility.kind === "PARKING") {
    return {
      ...common,
      service: "PARKING",
      description: `Đỗ xe · ${facility.hub.name} · ${facility.parkingBay.code}`,
      eligible: facility.status === "COMPLETED" && !!facility.checkedOutAt,
    };
  }
  return {
    ...common,
    service: "CHARGING",
    description: `Đặt lịch sạc · ${facility.hub.name} · ${facility.charger?.code ?? facility.parkingBay.code}`,
    eligible: facility.status === "CONFIRMED",
    expiresAt: facility.endsAt,
  };
}

async function findOwnedSource(database: PaymentQueries, userId: string, reference: PaymentReference) {
  const record = await database.findSource(userId, reference);
  if (!record) throw new HttpError(404, "PAYMENT_SOURCE_NOT_FOUND", "Không tìm thấy dịch vụ của bạn.");
  return record.booking
    ? { source: rentalSource(record.booking, record.booking.rental), charge: record.booking.rental?.paymentCharge ?? null }
    : { source: facilitySource(record.facility), charge: record.facility.paymentCharge };
}

function transactionSource({ charge }: OwnedTransactionRecord): PaymentSource {
  if (charge.rental) return rentalSource(charge.rental.booking, charge.rental);
  if (charge.facilityReservation) return facilitySource(charge.facilityReservation);
  throw new Error("Payment charge has no service.");
}

function canPay(source: PaymentSource, now: Date): boolean {
  return source.eligible && (!source.expiresAt || source.expiresAt > now);
}

function sourceUnavailable(): never {
  throw new HttpError(409, "PAYMENT_SOURCE_UNAVAILABLE", "Dịch vụ này hiện chưa thể thanh toán mô phỏng.");
}

function payableLink(source: PaymentSource, now: Date) {
  if (!source.link || !canPay(source, now)) sourceUnavailable();
  return source.link;
}

function describeCharge(source: PaymentSource, price: TariffPrice) {
  return {
    service: source.service,
    referenceId: source.referenceId,
    description: source.description,
    amountVnd: price.amountVnd,
    tariffCode: price.tariffCode,
    mode: "MOCK" as const,
  };
}

async function configuredPrice(database: PaymentQueries, service: PaymentReference["service"], now: Date) {
  const tariff = await database.findApplicableTariff(service, now);
  if (!tariff) throw new HttpError(503, "TARIFF_UNAVAILABLE", "Dịch vụ đang thiếu biểu giá mô phỏng. Vui lòng thử lại sau.");
  return priceOfTariff(tariff);
}

function checkExpectedQuote(price: TariffPrice, expected?: PaymentQuoteExpectation) {
  if (expected && (price.tariffCode !== expected.expectedTariffCode || price.amountVnd !== expected.expectedAmountVnd)) {
    throw new HttpError(409, "PAYMENT_QUOTE_CHANGED", "Báo giá đã thay đổi. Kiểm tra mức giá mới trước khi khởi tạo giao dịch.");
  }
}

function effectiveCancellation(source: PaymentSource, now: Date) {
  return source.expiresAt && source.expiresAt <= now ? source.expiresAt : null;
}

function transactionView(record: TransactionRecord, source: PaymentSource, charge: ChargeRecord, now: Date) {
  const expired = record.status === "PENDING" && !canPay(source, now);
  return {
    id: record.id,
    chargeId: record.chargeId,
    status: expired ? "CANCELLED" as const : record.status,
    createdAt: record.createdAt,
    resolvedAt: expired ? effectiveCancellation(source, now) : record.resolvedAt,
    ...describeCharge(source, charge),
  };
}

export function createPaymentService(prisma: PrismaClient) {
  const repository = createPaymentRepository(prisma);
  return {
    quote(userId: string, reference: PaymentReference) {
      return repository.read(async (database) => {
        const { source, charge } = await findOwnedSource(database, userId, reference);
        const now = new Date();
        const eligible = canPay(source, now);
        if (!charge && !eligible) sourceUnavailable();
        const current = charge && (await database.currentTransaction(charge.id) ?? await database.lastTransaction(charge.id));
        const status = current?.status === "PAID" ? "PAID" : eligible ? current?.status ?? "UNPAID" : "CANCELLED";
        return {
          ...describeCharge(source, charge ?? source.acceptedPrice ?? await configuredPrice(database, source.service, now)),
          chargeId: charge?.id ?? null,
          status,
          pendingTransactionId: eligible && current?.status === "PENDING" ? current.id : null,
          payable: eligible && status !== "PAID",
        };
      });
    },
    async list(userId: string) {
      const records = await repository.listHistory(userId);
      const now = new Date();
      return records.map((record) => transactionView(record, transactionSource(record), record.charge, now));
    },
    initiate(userId: string, reference: PaymentReference, idempotencyKey: string, expected?: PaymentQuoteExpectation) {
      return repository.write({ userId }, async (database) => {
        const { source, charge } = await findOwnedSource(database, userId, reference);
        const now = new Date();
        if (charge) {
          checkExpectedQuote(charge, expected);
          const previous = await database.findByKey(charge.id, idempotencyKey);
          if (previous) return { created: false, transaction: transactionView(previous, source, charge, now) };
        }
        const link = payableLink(source, now);
        if (charge) {
          const current = await database.currentTransaction(charge.id);
          if (current?.status === "PAID") {
            throw new HttpError(409, "PAYMENT_ALREADY_PAID", "Khoản thu mô phỏng này đã được thanh toán.");
          }
          if (current?.status === "PENDING") {
            throw new HttpError(409, "PAYMENT_PENDING", "Giao dịch đang chờ xác nhận. Tải lại khoản thu để tiếp tục.");
          }
        }
        let snapshot = charge;
        if (!snapshot) {
          const price = source.acceptedPrice ?? await configuredPrice(database, source.service, now);
          checkExpectedQuote(price, expected);
          snapshot = await database.createCharge({ ...link, userId, ...price });
        }
        const record = await database.createTransaction(snapshot.id, idempotencyKey, source);
        return { created: true, transaction: transactionView(record, source, snapshot, now) };
      });
    },
    confirm(userId: string, id: string, outcome: MockPaymentOutcome) {
      return repository.write({ id }, async (database) => {
        const transaction = await database.findOwnedTransaction(userId, id);
        if (!transaction) throw new HttpError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch của bạn.");
        const source = transactionSource(transaction);
        const now = new Date();
        const eligible = canPay(source, now);
        const requested = mockPaymentOutcomes[outcome];
        if (transaction.status !== "PENDING") {
          if (transaction.status === requested || (transaction.status === "CANCELLED" && !eligible)) {
            return transactionView(transaction, source, transaction.charge, now);
          }
          throw new HttpError(409, "PAYMENT_ALREADY_RESOLVED", "Giao dịch này đã có kết quả thanh toán mô phỏng.");
        }
        const resolvedAt = eligible ? now : effectiveCancellation(source, now) ?? now;
        const resolved = await database.resolveTransaction(id, eligible ? requested : "CANCELLED", resolvedAt, source);
        return transactionView(resolved, source, transaction.charge, now);
      });
    },
  };
}

export type PaymentService = ReturnType<typeof createPaymentService>;
