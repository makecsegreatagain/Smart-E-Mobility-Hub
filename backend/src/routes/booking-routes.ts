import { json, Router, type RequestHandler } from "express";
import { createBookingController } from "../controllers/booking-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { BookingService } from "../services/booking-service.js";

export function createBookingRoutes(service: BookingService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createBookingController(service);
  const readJson = json({ limit: "4kb", inflate: false });

  router.use(noStore, requireSession, requireRole("USER"));
  router.get("/", controller.list);
  router.post("/preview", protectMutation, requireJson, readJson, controller.preview);
  router.post("/", protectMutation, requireJson, readJson, controller.create);
  router.get("/:id", controller.get);
  router.get("/:id/rental", controller.get);
  router.post("/:id/cancel", protectMutation, controller.cancel);
  router.post("/:id/pickup", protectMutation, requireJson, readJson, controller.pickup);
  router.patch("/:id/extend", protectMutation, requireJson, readJson, controller.extend);
  router.post("/:id/return", protectMutation, requireJson, readJson, controller.returnVehicle);

  return router;
}
