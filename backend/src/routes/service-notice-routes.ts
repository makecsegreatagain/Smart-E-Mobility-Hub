import { json, Router, type RequestHandler } from "express";
import { createServiceNoticeController } from "../controllers/service-notice-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { ServiceNoticeService } from "../services/service-notice-service.js";

export function createServiceNoticeRoutes(service: ServiceNoticeService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createServiceNoticeController(service);
  const write = [protectMutation, requireJson, json({ limit: "24kb", inflate: false })];
  router.use(noStore, requireSession, requireRole("OPERATOR"));
  router.get("/", controller.list);
  router.get("/targets", controller.targets);
  router.get("/:id", controller.get);
  router.post("/", ...write, controller.create);
  router.patch("/:id", ...write, controller.update);
  router.post("/:id/publish", ...write, controller.publish);
  router.post("/:id/withdraw", ...write, controller.withdraw);
  return router;
}
