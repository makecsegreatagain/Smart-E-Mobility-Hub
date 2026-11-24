import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseIdempotencyKey, parseResourceId } from "../http/booking-validation.js";
import { parseIncidentCreate, parseIncidentFilters, parseIncidentResourceQuery, parseIncidentUpdate } from "../http/incident-validation.js";
import type { IncidentService } from "../services/incident-service.js";

function incidentId(value: unknown) {
  return parseResourceId(value, "Mã sự cố");
}

export function createIncidentController(service: IncidentService) {
  const resources: RequestHandler = async (request, response) => {
    const { kind, hubId } = parseIncidentResourceQuery(request.query);
    response.json({ data: await service.listResources(currentAccount(response).id, kind, hubId) });
  };

  const create: RequestHandler = async (request, response) => {
    const { created, incident } = await service.create(
      currentAccount(response).id, parseIdempotencyKey(request.get("Idempotency-Key")), parseIncidentCreate(request.body),
    );
    if (created) response.location(`/api/incidents/${incident.id}`);
    response.status(created ? 201 : 200).json({ data: incident });
  };

  const list: RequestHandler = async (_request, response) => {
    response.json({ data: await service.listOwned(currentAccount(response).id) });
  };

  const get: RequestHandler = async (request, response) => {
    response.json({ data: await service.getOwned(currentAccount(response).id, incidentId(request.params.id)) });
  };

  const listForOperator: RequestHandler = async (request, response) => {
    response.json({ data: await service.listForOperator(parseIncidentFilters(request.query)) });
  };

  const getForOperator: RequestHandler = async (request, response) => {
    response.json({ data: await service.getForOperator(incidentId(request.params.id)) });
  };

  const update: RequestHandler = async (request, response) => {
    response.json({ data: await service.update(
      currentAccount(response).id, incidentId(request.params.id),
      parseIdempotencyKey(request.get("Idempotency-Key")), parseIncidentUpdate(request.body),
    ) });
  };

  return { resources, create, list, get, listForOperator, getForOperator, update };
}
