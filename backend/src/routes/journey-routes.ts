import { json, Router } from "express";
import { createJourneyController } from "../controllers/journey-controller.js";
import { noStore, requireJson } from "../http/account-middleware.js";
import type { JourneyService } from "../services/journey-service.js";

export function createJourneyRoutes(service: JourneyService) {
  const router = Router();
  const controller = createJourneyController(service);
  const readJson = json({ limit: "4kb", inflate: false });
  router.use(noStore);
  router.post("/plan", requireJson, readJson, controller.plan);
  router.post("/assess", requireJson, readJson, controller.assess);
  return router;
}
