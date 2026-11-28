import { json, Router, type RequestHandler } from "express";
import { currentAccount, noStore, protectMutation, requireJson, requireRole } from "../http/account-middleware.js";
import { parseResourceId, reservationFields } from "../http/booking-validation.js";
import { parseSimulationRequest } from "../http/simulation-validation.js";
import { parseEditedScenario, parseScenarioSettings } from "../http/scenario-validation.js";
import type { SimulationService } from "../services/simulation-service.js";

export function createSimulationRoutes(service: SimulationService, requireSession: RequestHandler) {
  const router = Router();
  const write = [protectMutation, requireJson, json({ limit: "24kb", inflate: false })];
  router.use(noStore, requireSession, requireRole("OPERATOR"));
  router.get("/config", async (_request, response) => {
    response.json({ data: await service.config() });
  });
  router.post("/snapshots", ...write, async (request, response) => {
    reservationFields(request.body ?? {}, [], "Yêu cầu chụp snapshot không nhận tham số.");
    const item = await service.capture(currentAccount(response).id);
    response.status(201).location(`/api/operator/simulation/snapshots/${item.id}`).json({ data: item });
  });
  router.get("/snapshots/latest", (_request, response) => {
    response.json({ data: service.latest(currentAccount(response).id) });
  });
  router.get("/snapshots/:id", (request, response) => {
    response.json({ data: service.get(currentAccount(response).id, parseResourceId(request.params.id, "Mã snapshot")) });
  });
  router.delete("/snapshots/:id", protectMutation, (request, response) => {
    service.remove(currentAccount(response).id, parseResourceId(request.params.id, "Mã snapshot"));
    response.sendStatus(204);
  });
  router.post("/snapshots/:id/draft", ...write, (request, response) => {
    const id = parseResourceId(request.params.id, "Mã snapshot");
    response.json({ data: service.draft(currentAccount(response).id, id, parseScenarioSettings(request.body ?? {})) });
  });
  router.post("/snapshots/:id/run", protectMutation, requireJson, json({ limit: "180kb", inflate: false }), (request, response) => {
    const id = parseResourceId(request.params.id, "Mã snapshot");
    response.json({ data: service.runEdited(currentAccount(response).id, id, parseEditedScenario(request.body)) });
  });
  for (const command of ["validate", "run"] as const) {
    router.post(`/${command}`, ...write, (request, response) => {
      const { snapshotId, scenario } = parseSimulationRequest(request.body);
      response.json({ data: service[command](currentAccount(response).id, snapshotId, scenario) });
    });
  }
  return router;
}
