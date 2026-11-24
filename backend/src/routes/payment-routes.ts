import { json, Router, type RequestHandler } from "express";
import { createPaymentController } from "../controllers/payment-controller.js";
import { noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import type { PaymentService } from "../services/payment-service.js";

export function createPaymentRoutes(service: PaymentService, requireSession: RequestHandler) {
  const router = Router();
  const controller = createPaymentController(service);
  const readJson = json({ limit: "4kb", inflate: false });

  router.use(noStore, requireSession, requireRole("USER"));
  router.get("/quote", controller.quote);
  router.get("/", controller.list);
  router.post("/", protectMutation, requireJson, readJson, controller.initiate);
  router.post("/:id/confirm", protectMutation, requireJson, readJson, controller.confirm);

  return router;
}
