import { json, Router, type RequestHandler } from "express";
import { createOperatorManagementController } from "../controllers/operator-management-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { OperatorManagementService } from "../services/operator-management-service.js";

export function createOperatorManagementRoutes(service: OperatorManagementService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createOperatorManagementController(service);
  const access = [noStore, requireSession, requireRole("OPERATOR")];
  const mutation = [...access, protectMutation, requireJson, json({ limit: "4kb", inflate: false })];

  router.get("/overview", ...access, controller.overview);
  router.get("/statistics", ...access, controller.statistics);
  router.get("/hubs/:slug", ...access, controller.hub);
  router.patch("/hubs/:slug", ...mutation, controller.updateHub);
  router.get("/hubs/:slug/services/:service/affected", ...access, controller.affected);
  router.patch("/hubs/:slug/services/:service", ...mutation, controller.updateService);
  router.get("/resources", ...access, controller.resources);
  router.get("/resources/:kind/:id", ...access, controller.resource);
  return router;
}
