import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseIdempotencyKey } from "../http/booking-validation.js";
import { parseMockPaymentOutcome, parsePaymentId, parsePaymentInitiation, parsePaymentReference } from "../http/payment-validation.js";
import type { PaymentService } from "../services/payment-service.js";

export function createPaymentController(service: PaymentService) {
  const quote: RequestHandler = async (request, response) => {
    const reference = parsePaymentReference(request.query);
    response.json({ data: await service.quote(currentAccount(response).id, reference) });
  };

  const list: RequestHandler = async (_request, response) => {
    response.json({ data: await service.list(currentAccount(response).id) });
  };

  const initiate: RequestHandler = async (request, response) => {
    const { reference, expected } = parsePaymentInitiation(request.body);
    const { created, transaction } = await service.initiate(
      currentAccount(response).id,
      reference,
      parseIdempotencyKey(request.get("Idempotency-Key")),
      expected,
    );
    response.status(created ? 201 : 200).json({ data: transaction });
  };

  const confirm: RequestHandler = async (request, response) => {
    const transaction = await service.confirm(
      currentAccount(response).id,
      parsePaymentId(request.params.id),
      parseMockPaymentOutcome(request.body),
    );
    response.json({ data: transaction });
  };

  return { quote, list, initiate, confirm };
}
