import { json, Router, type RequestHandler } from "express";
import { createIncidentController } from "../controllers/incident-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { IncidentService } from "../services/incident-service.js";

const readJson = json({ limit: "16kb", inflate: false });

export function createIncidentRoutes(service: IncidentService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createIncidentController(service);

  router.use(noStore, requireSession, requireRole("USER"));
  router.get("/resources", controller.resources);
  router.get("/", controller.list);
  router.get("/:id", controller.get);
  router.post("/", protectMutation, requireJson, readJson, controller.create);
  return router;
}

export function createOperatorIncidentRoutes(service: IncidentService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createIncidentController(service);

  router.use(noStore, requireSession, requireRole("OPERATOR"));
  router.get("/", controller.listForOperator);
  router.get("/:id", controller.getForOperator);
  router.patch("/:id", protectMutation, requireJson, readJson, controller.update);
  return router;
}
