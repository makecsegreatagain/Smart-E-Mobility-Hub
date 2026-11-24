import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseNewTariff, parseTariffQuery } from "../http/tariff-validation.js";
import type { TariffManagementService } from "../services/tariff-service.js";

export function createTariffController(service: TariffManagementService) {
  const list: RequestHandler = async (request, response) => {
    response.json({ data: await service.list(parseTariffQuery(request.query)) });
  };

  const current: RequestHandler = async (request, response) => {
    response.json({ data: await service.current(parseTariffQuery(request.query)) });
  };

  const create: RequestHandler = async (request, response) => {
    const tariff = await service.create(currentAccount(response).id, parseNewTariff(request.body));
    response.status(201).json({ data: tariff });
  };

  return { list, current, create };
}
