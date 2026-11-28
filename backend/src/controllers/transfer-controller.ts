import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseResourceId } from "../http/booking-validation.js";
import {
  parseDistributionQuery, parseManualTransfer, parseSuggestionRequest, parseTransferAction, parseTransferFilter, parseTransferUpdate,
} from "../http/transfer-validation.js";
import type { TransferService } from "../services/transfer-service.js";

export function createTransferController(service: TransferService) {
  const list: RequestHandler = async (request, response) => {
    response.json({ data: await service.list(parseTransferFilter(request.query)) });
  };
  const get: RequestHandler = async (request, response) => {
    response.json({ data: await service.get(parseResourceId(request.params.id, "Mã lượt điều chuyển")) });
  };
  const distribution: RequestHandler = async (request, response) => {
    response.json({ data: await service.distribution(parseDistributionQuery(request.query)) });
  };
  const generate: RequestHandler = async (request, response) => {
    response.json({ data: await service.generate(parseSuggestionRequest(request.body), currentAccount(response).id) });
  };
  const manualOptions: RequestHandler = async (_request, response) => {
    response.json({ data: await service.manualOptions() });
  };
  const manual: RequestHandler = async (request, response) => {
    response.status(201).json({ data: await service.createManual(parseManualTransfer(request.body), currentAccount(response).id) });
  };
  const update: RequestHandler = async (request, response) => {
    response.json({
      data: await service.update(
        parseResourceId(request.params.id, "Mã lượt điều chuyển"), parseTransferAction(request.params.action),
        parseTransferUpdate(request.body), currentAccount(response).id,
      ),
    });
  };
  return { list, get, distribution, generate, manualOptions, manual, update };
}
