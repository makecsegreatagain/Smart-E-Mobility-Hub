import type { VehicleType } from "@prisma/client";
import { distanceKm, type Point } from "../domain/geography.js";
import { assessVehicleDistance, isInServiceArea, planJourney } from "../domain/journey.js";
import { HttpError } from "../http/errors.js";
import type { JourneyRepository } from "../repositories/journey-repository.js";

export function createJourneyService(repository: JourneyRepository) {
  return {
    async plan(input: { origin: Point; destination: Point; vehicleType?: VehicleType }) {
      const hubs = await repository.listPlanningHubs(input.vehicleType);
      return planJourney(input.origin, input.destination, hubs);
    },
    async assess(input: { hubSlug: string } & ({ destination: Point } | { tripKm: number })) {
      const hub = await repository.findAssessmentHub(input.hubSlug);
      if (!hub) throw new HttpError(404, "HUB_NOT_FOUND", "Không tìm thấy Hub.");
      if (hub.rentalStatus !== "AVAILABLE" || !hub.vehicles.length) return [];

      if ("destination" in input && !isInServiceArea(input.destination, await repository.listHubPositions())) {
        return [];
      }
      const travelKm = "destination" in input ? distanceKm(hub, input.destination) : input.tripKm;
      return hub.vehicles.map((vehicle) => assessVehicleDistance(vehicle, travelKm));
    },
  };
}

export type JourneyService = ReturnType<typeof createJourneyService>;
