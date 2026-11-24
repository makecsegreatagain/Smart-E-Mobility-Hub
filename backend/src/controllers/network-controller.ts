import type { RequestHandler } from "express";
import { HttpError } from "../http/errors.js";
import { parseHubSlug, parseLocationSearch, parseNearbyPoint, parseVehicleFilters } from "../http/validation.js";
import type { NetworkService } from "../services/network-service.js";

export function createNetworkController(service: NetworkService) {
  const health: RequestHandler = async (_request, response) => {
    await service.checkConnection();
    response.json({ status: "ok" });
  };

  const listHubs: RequestHandler = async (_request, response) => {
    response.json({ data: await service.listHubs() });
  };

  const listLocations: RequestHandler = async (request, response) => {
    response.json({ data: await service.listLocations(parseLocationSearch(request.query)) });
  };

  const listNearbyHubs: RequestHandler = async (request, response) => {
    response.json({ data: await service.listNearbyHubs(parseNearbyPoint(request.body)) });
  };

  const getHub: RequestHandler<{ slug: string }> = async (request, response) => {
    const hub = await service.findHub(parseHubSlug(request.params.slug));
    if (!hub) {
      throw new HttpError(404, "HUB_NOT_FOUND", "Không tìm thấy Hub.");
    }
    response.json({ data: hub });
  };

  const listVehicles: RequestHandler = async (request, response) => {
    response.json({ data: await service.listVehicles(parseVehicleFilters(request.query)) });
  };

  return { health, listHubs, listLocations, listNearbyHubs, getHub, listVehicles };
}
