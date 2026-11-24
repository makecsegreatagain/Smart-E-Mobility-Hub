import type { RequestHandler } from "express";
import { parseJourneyAssessment, parseJourneyPlan } from "../http/journey-validation.js";
import type { JourneyService } from "../services/journey-service.js";

export function createJourneyController(service: JourneyService) {
  const plan: RequestHandler = async (request, response) => {
    response.json({ data: await service.plan(parseJourneyPlan(request.body)) });
  };
  const assess: RequestHandler = async (request, response) => {
    response.json({ data: await service.assess(parseJourneyAssessment(request.body)) });
  };
  return { plan, assess };
}
