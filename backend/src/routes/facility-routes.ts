import type { FacilityKind } from "@prisma/client";
import { json, Router, type RequestHandler } from "express";
import { createFacilityController } from "../controllers/facility-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { FacilityService } from "../services/facility-service.js";

export function createFacilityRoutes(service: FacilityService, requireSession: RequestHandler, kind: FacilityKind) {
  const router = Router();
  const controller = createFacilityController(service, kind);
  const readJson = json({ limit: "4kb", inflate: false });

  router.use(noStore, requireSession, requireRole("USER"));
  router.post("/availability", protectMutation, requireJson, readJson, controller.availability);
  router.post("/preview", protectMutation, requireJson, readJson, controller.preview);
  router.post("/", protectMutation, requireJson, readJson, controller.create);
  router.get("/", controller.list);
  router.get("/:id", controller.get);
  router.post("/:id/cancel", protectMutation, controller.cancel);
  if (kind === "PARKING") {
    router.post("/:id/check-in", protectMutation, controller.checkIn);
    router.post("/:id/check-out", protectMutation, controller.checkOut);
  }

  return router;
}
