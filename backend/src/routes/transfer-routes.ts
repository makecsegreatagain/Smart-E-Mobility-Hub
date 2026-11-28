import { json, Router, type RequestHandler } from "express";
import { createTransferController } from "../controllers/transfer-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { TransferService } from "../services/transfer-service.js";

export function createTransferRoutes(service: TransferService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createTransferController(service);
  const jsonBody = [protectMutation, requireJson, json({ limit: "4kb", inflate: false })];
  router.use(noStore, requireSession, requireRole("OPERATOR"));
  router.get("/distribution", controller.distribution);
  router.get("/manual", controller.manualOptions);
  router.get("/", controller.list);
  router.get("/:id", controller.get);
  router.post("/suggestions", ...jsonBody, controller.generate);
  router.post("/manual", ...jsonBody, controller.manual);
  router.post("/:id/:action", ...jsonBody, controller.update);
  return router;
}
