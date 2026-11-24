import {
  mockPaymentOutcomes,
  type MockPaymentOutcome,
  type PaymentQuoteExpectation,
  type PaymentReference,
} from "../domain/mock-payment.js";
import { isTariffAmount, tariffServices } from "../domain/tariff.js";
import { HttpError } from "./errors.js";

function fields(body: unknown, allowed: string[]): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((key) => !allowed.includes(key))) {
    throw new HttpError(400, "INVALID_INPUT", "Dữ liệu thanh toán mô phỏng không hợp lệ.");
  }
  return body as Record<string, unknown>;
}

export function parsePaymentId(value: unknown, label = "Mã giao dịch"): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(value)) {
    throw new HttpError(400, "INVALID_INPUT", `${label} không hợp lệ.`);
  }
  return value;
}

function readReference(input: Record<string, unknown>): PaymentReference {
  const service = tariffServices.find((item) => item === input.service);
  if (!service) {
    throw new HttpError(400, "INVALID_INPUT", "Dịch vụ thanh toán không hợp lệ.");
  }
  return { service, referenceId: parsePaymentId(input.referenceId, "Mã lượt dịch vụ") };
}

export function parsePaymentReference(body: unknown): PaymentReference {
  return readReference(fields(body, ["service", "referenceId"]));
}

export function parsePaymentInitiation(body: unknown): { reference: PaymentReference; expected?: PaymentQuoteExpectation } {
  const input = fields(body, ["service", "referenceId", "expectedTariffCode", "expectedAmountVnd"]);
  const reference = readReference(input);
  const { expectedTariffCode, expectedAmountVnd } = input;
  if (expectedTariffCode === undefined && expectedAmountVnd === undefined) return { reference };
  if (typeof expectedTariffCode !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(expectedTariffCode) || !isTariffAmount(expectedAmountVnd)) {
    throw new HttpError(400, "INVALID_INPUT", "Xác nhận cả mã biểu giá và số tiền đang hiển thị.");
  }
  return { reference, expected: { expectedTariffCode, expectedAmountVnd } };
}

export function parseMockPaymentOutcome(body: unknown): MockPaymentOutcome {
  const { outcome } = fields(body, ["outcome"]);
  if (typeof outcome !== "string" || !Object.hasOwn(mockPaymentOutcomes, outcome)) {
    throw new HttpError(400, "INVALID_INPUT", "Chọn kết quả thanh toán mô phỏng hợp lệ.");
  }
  return outcome as MockPaymentOutcome;
}
