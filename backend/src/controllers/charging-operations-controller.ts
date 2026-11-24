import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import {
  parseChargingConfig, parseChargingHub, parseChargingOverviewQuery, parseChargingPlan, parseChargingReservation, validateChargingAction,
} from "../http/charging-operations-validation.js";
import type { ChargingAction, ChargingOperationsService } from "../services/charging-operations-service.js";

export function createChargingOperationsController(service: ChargingOperationsService) {
  const index: RequestHandler = async (request, response) => {
    const hubId = parseChargingOverviewQuery(request.query);
    response.json({ data: hubId ? await service.overview(hubId) : await service.allHubs() });
  };
  const overview: RequestHandler = async (request, response) => {
    response.json({ data: await service.overview(parseChargingHub(request.params.hubId)) });
  };
  const configure: RequestHandler = async (request, response) => {
    response.json({ data: await service.configure(parseChargingHub(request.params.hubId), parseChargingConfig(request.body)) });
  };
  const preview: RequestHandler = async (request, response) => {
    response.json({ data: await service.preview(parseChargingPlan(request.body, false)) });
  };
  const save: RequestHandler = async (request, response) => {
    response.json({ data: await service.save(parseChargingPlan(request.body, true)) });
  };
  const sessions: RequestHandler = async (request, response) => {
    response.json({ data: await service.sessions(parseChargingOverviewQuery(request.query)) });
  };
  const userSession: RequestHandler = async (request, response) => {
    response.json({ data: await service.userSession(currentAccount(response).id, parseChargingReservation(request.params.id)) });
  };

  function sessionAction(action: ChargingAction): RequestHandler {
    return async (request, response) => {
      validateChargingAction(action, request.body);
      response.json({ data: await service.action(parseChargingReservation(request.params.reservationId), action) });
    };
  }

  return { index, overview, configure, preview, save, sessions, userSession, sessionAction };
}
