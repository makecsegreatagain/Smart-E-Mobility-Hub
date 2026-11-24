import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseResourceId } from "../http/booking-validation.js";
import {
  parseAffectedQuery, parseHubService, parseHubUpdate, parseMonitoredKind, parseResourceFilters, parseServiceUpdate, parseStatisticsQuery,
} from "../http/operator-management-validation.js";
import { parseHubSlug } from "../http/validation.js";
import type { OperatorManagementService } from "../services/operator-management-service.js";

export function createOperatorManagementController(service: OperatorManagementService) {
  const overview: RequestHandler = async (_request, response) => {
    response.json({ data: await service.overview() });
  };
  const statistics: RequestHandler = async (request, response) => {
    response.json({ data: await service.statistics(parseStatisticsQuery(request.query)) });
  };
  const hub: RequestHandler<{ slug: string }> = async (request, response) => {
    response.json({ data: await service.getHub(parseHubSlug(request.params.slug)) });
  };
  const updateHub: RequestHandler<{ slug: string }> = async (request, response) => {
    response.json({ data: await service.updateHub(parseHubSlug(request.params.slug), parseHubUpdate(request.body)) });
  };
  const affected: RequestHandler<{ slug: string; service: string }> = async (request, response) => {
    response.json({ data: await service.previewAffected(
      parseHubSlug(request.params.slug), parseHubService(request.params.service), parseAffectedQuery(request.query),
    ) });
  };
  const updateService: RequestHandler<{ slug: string; service: string }> = async (request, response) => {
    response.json({ data: await service.updateService(
      currentAccount(response).id, parseHubSlug(request.params.slug), parseHubService(request.params.service), parseServiceUpdate(request.body),
    ) });
  };
  const resources: RequestHandler = async (request, response) => {
    response.json({ data: await service.resources(parseResourceFilters(request.query)) });
  };
  const resource: RequestHandler = async (request, response) => {
    response.json({ data: await service.resource(parseMonitoredKind(request.params.kind), parseResourceId(request.params.id, "Mã tài nguyên")) });
  };
  return { overview, statistics, hub, updateHub, affected, updateService, resources, resource };
}
