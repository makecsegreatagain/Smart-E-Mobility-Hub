import type { TariffService } from "@prisma/client";

export type PaymentServiceKind = TariffService;

export type PaymentReference = {
  service: PaymentServiceKind;
  referenceId: string;
};

export const mockPaymentOutcomes = {
  SUCCESS: "PAID",
  FAILURE: "FAILED",
  CANCEL: "CANCELLED",
} as const;

export type MockPaymentOutcome = keyof typeof mockPaymentOutcomes;

export interface PaymentQuoteExpectation {
  expectedTariffCode: string;
  expectedAmountVnd: number;
}
