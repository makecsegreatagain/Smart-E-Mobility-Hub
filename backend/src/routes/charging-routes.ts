import type { PrismaClient } from "@prisma/client";
import { json, Router, type RequestHandler } from "express";
import { createChargingOperationsController } from "../controllers/charging-operations-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import { createChargingOperationsRepository } from "../repositories/charging-operations-repository.js";
import { createChargingOperationsService } from "../services/charging-operations-service.js";

function controllerFor(prisma: PrismaClient) {
  return createChargingOperationsController(createChargingOperationsService(createChargingOperationsRepository(prisma)));
}

export function createChargingOperatorRoutes(prisma: PrismaClient, requireSession: RequestHandler) {
  const router = Router();
  const controller = controllerFor(prisma);
  const access = [noStore, requireSession, requireRole("OPERATOR")];
  const inputJson = json({ limit: "32kb", inflate: false });
  const mutation = [...access, protectMutation, requireJson, inputJson];

  router.get("/", ...access, controller.index);
  router.get("/hubs/:hubId", ...access, controller.overview);
  router.patch("/hubs/:hubId/config", ...mutation, controller.configure);
  router.post("/plan/preview", ...mutation, controller.preview);
  router.post("/plan", ...mutation, controller.save);
  router.get("/sessions", ...access, controller.sessions);
  for (const action of ["start", "stop", "interrupt", "release"] as const) {
    router.post(`/sessions/:reservationId/${action}`, ...access, protectMutation, inputJson, controller.sessionAction(action));
  }

  return router;
}

export function createChargingUserRoutes(prisma: PrismaClient, requireSession: RequestHandler) {
  const router = Router();
  router.get("/:id/session", noStore, requireSession, requireRole("USER"), controllerFor(prisma).userSession);
  return router;
}
