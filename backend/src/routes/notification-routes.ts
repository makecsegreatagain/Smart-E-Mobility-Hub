import { Router, type RequestHandler } from "express";
import { createNotificationController } from "../controllers/notification-controller.js";
import { noStore, requireRole } from "../http/account-middleware.js";
import type { NotificationService } from "../services/notification-service.js";

export function createNotificationRoutes(service: NotificationService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createNotificationController(service);
  router.use(noStore, requireSession, requireRole("USER"));
  router.get("/", controller.list);
  router.get("/:id", controller.get);
  return router;
}
