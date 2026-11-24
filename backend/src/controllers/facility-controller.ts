import type { FacilityKind } from "@prisma/client";
import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseIdempotencyKey, parseResourceId } from "../http/booking-validation.js";
import { parseFacilityAvailability, parseFacilitySelection } from "../http/facility-validation.js";
import type { FacilityService } from "../services/facility-service.js";

function reservationId(value: unknown) {
  return parseResourceId(value, "Mã lượt đặt");
}

export function createFacilityController(service: FacilityService, kind: FacilityKind) {
  const availability: RequestHandler = async (request, response) => {
    response.json({ data: await service.availability(kind, parseFacilityAvailability(kind, request.body)) });
  };

  const preview: RequestHandler = async (request, response) => {
    response.json({ data: await service.preview(kind, parseFacilitySelection(kind, request.body)) });
  };

  const create: RequestHandler = async (request, response) => {
    const { created, reservation } = await service.create(
      currentAccount(response).id, kind, parseIdempotencyKey(request.get("Idempotency-Key")), parseFacilitySelection(kind, request.body),
    );
    if (created) response.location(`/api/${kind === "PARKING" ? "parking" : "charging"}/${reservation.id}`);
    response.status(created ? 201 : 200).json({ data: reservation });
  };

  const list: RequestHandler = async (_request, response) => {
    response.json({ data: await service.list(currentAccount(response).id, kind) });
  };

  const get: RequestHandler = async (request, response) => {
    response.json({ data: await service.get(currentAccount(response).id, kind, reservationId(request.params.id)) });
  };

  const cancel: RequestHandler = async (request, response) => {
    response.json({ data: await service.cancel(currentAccount(response).id, kind, reservationId(request.params.id)) });
  };

  const checkIn: RequestHandler = async (request, response) => {
    response.json({ data: await service.checkIn(currentAccount(response).id, reservationId(request.params.id)) });
  };

  const checkOut: RequestHandler = async (request, response) => {
    response.json({ data: await service.checkOut(currentAccount(response).id, reservationId(request.params.id)) });
  };

  return { availability, preview, create, list, get, cancel, checkIn, checkOut };
}
