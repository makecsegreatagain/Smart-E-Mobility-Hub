import { json, Router, type RequestHandler } from "express";
import { createNetworkController } from "../controllers/network-controller.js";
import { noStore, requireJson, requireRole } from "../http/account-middleware.js";
import type { NetworkService } from "../services/network-service.js";

export function createNetworkRoutes(service: NetworkService) {
  const router = Router();
  const controller = createNetworkController(service);

  router.get("/health", controller.health);
  router.get("/locations", noStore, controller.listLocations);
  router.get("/hubs", controller.listHubs);
  router.post("/hubs/nearby", noStore, requireJson, json({ limit: "4kb", inflate: false }), controller.listNearbyHubs);
  router.get("/hubs/:slug", controller.getHub);
  router.get("/vehicles", controller.listVehicles);

  return router;
}

export function createOperatorNetworkRoutes(service: NetworkService, requireSession: RequestHandler) {
  const router = Router();

  router.use(noStore);
  router.get("/hubs", requireSession, requireRole("OPERATOR"), createNetworkController(service).listHubs);

  return router;
}
