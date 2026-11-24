import { json, Router, type RequestHandler } from "express";
import { createTariffController } from "../controllers/tariff-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { TariffManagementService } from "../services/tariff-service.js";

export function createTariffRoutes(service: TariffManagementService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createTariffController(service);
  const readJson = json({ limit: "4kb", inflate: false });

  router.use(noStore, requireSession, requireRole("OPERATOR"));
  router.get("/", controller.list);
  router.get("/current", controller.current);
  router.post("/", protectMutation, requireJson, readJson, controller.create);
  return router;
}
