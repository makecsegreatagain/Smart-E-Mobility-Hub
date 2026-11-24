import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseBookingId, parseBookingPreview, parseCreateBooking, parseExtendBooking, parseIdempotencyKey, parseVehicleConfirmation } from "../http/booking-validation.js";
import type { BookingService } from "../services/booking-service.js";

export function createBookingController(service: BookingService) {
  const list: RequestHandler = async (_request, response) => {
    response.json({ data: await service.list(currentAccount(response).id) });
  };

  const get: RequestHandler = async (request, response) => {
    response.json({ data: await service.get(currentAccount(response).id, parseBookingId(request.params.id)) });
  };

  const preview: RequestHandler = async (request, response) => {
    response.json({ data: await service.preview(parseBookingPreview(request.body)) });
  };

  const create: RequestHandler = async (request, response) => {
    const { booking, created } = await service.create(
      currentAccount(response).id,
      parseIdempotencyKey(request.get("Idempotency-Key")),
      parseCreateBooking(request.body),
    );
    if (created) response.location(`/api/bookings/${booking.id}`);
    response.status(created ? 201 : 200).json({ data: booking });
  };

  const cancel: RequestHandler = async (request, response) => {
    response.json({ data: await service.cancel(currentAccount(response).id, parseBookingId(request.params.id)) });
  };

  const pickup: RequestHandler = async (request, response) => {
    response.json({ data: await service.pickup(currentAccount(response).id, parseBookingId(request.params.id), parseVehicleConfirmation(request.body)) });
  };

  const extend: RequestHandler = async (request, response) => {
    response.json({ data: await service.extend(currentAccount(response).id, parseBookingId(request.params.id), parseExtendBooking(request.body)) });
  };

  const returnVehicle: RequestHandler = async (request, response) => {
    response.json({ data: await service.returnVehicle(currentAccount(response).id, parseBookingId(request.params.id), parseVehicleConfirmation(request.body)) });
  };

  return { list, get, preview, create, cancel, pickup, extend, returnVehicle };
}
