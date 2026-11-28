import { distanceKm, isPoint } from "./geography.js";
import { acceptsNewCommitment } from "./hub-service-availability.js";
import { rideSpeedKmH } from "./journey.js";
import { historicalWindowDays, minimumHistoricalSamples, simulationRandom } from "./simulation-demand.js";
import type { ScenarioDemand, ScenarioTransfer, SimulationPeriod, SimulationSnapshot } from "./simulation-types.js";

export const minuteMs = 60_000;
export const scenarioLimits = { minMinutes: 1, maxMinutes: 2880, maxDemands: 500, maxTransfers: 80 } as const;
export const scenarioDefaults = { horizonMinutes: 60, intensity: "NORMAL", requestsPerHubHour: 2, seed: 2026 } as const;

export interface ScenarioSettings {
  horizonMinutes: number;
  intensity: "LOW" | "NORMAL" | "HIGH" | "CUSTOM";
  requestsPerHubHour: number;
  seed: number;
}

export interface EditedScenario {
  settings: ScenarioSettings;
  demands: ScenarioDemand[];
  transfers: ScenarioTransfer[];
}

export function scenarioPeriod(snapshot: SimulationSnapshot, settings: ScenarioSettings): SimulationPeriod {
  return { startsAt: snapshot.capturedAt, endsAt: snapshot.capturedAt + settings.horizonMinutes * minuteMs };
}

export function existingScenarioDemands(snapshot: SimulationSnapshot, period: SimulationPeriod) {
  const vehicles = new Map(snapshot.vehicles.map((vehicle) => [vehicle.id, vehicle]));
  return snapshot.bookings
    .filter(({ startsAt, status, pickupExpiresAt }) => status === "ACTIVE"
      || (startsAt < period.endsAt && pickupExpiresAt > period.startsAt))
    .map((booking) => {
      const vehicle = vehicles.get(booking.vehicleId);
      const departure = booking.actualStartAt ?? booking.startsAt;
      return {
        id: booking.id, pickupHubId: booking.pickupHubId, returnHubId: booking.returnHubId, at: departure,
        arrivesAt: booking.endsAt, durationMinutes: (booking.endsAt - departure) / minuteMs,
        status: booking.status, source: "EXISTING_BOOKING" as const,
        vehicleType: vehicle?.type ?? null, vehicleId: booking.vehicleId, vehicleCode: vehicle?.code,
      };
    })
    .sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

function chooseWeighted<T>(rows: readonly T[], weight: (item: T) => number, draw: number) {
  const weights = rows.map(weight);
  let threshold = draw * weights.reduce((sum, value) => sum + value, 0);
  return rows.find((_row, index) => (threshold -= weights[index]) < 0) ?? rows[rows.length - 1];
}

function hourInVietnam(at: number) {
  return new Date(at + 7 * 60 * minuteMs).getUTCHours();
}

export function generateEditableScenario(snapshot: SimulationSnapshot, settings: ScenarioSettings) {
  const period = scenarioPeriod(snapshot, settings);
  const hubs = snapshot.hubs.filter(isPoint).slice().sort((a, b) => a.id.localeCompare(b.id));
  const destinations = hubs.filter((hub) => acceptsNewCommitment(hub.parkingStatus));
  const origins = hubs.filter((hub) => acceptsNewCommitment(hub.rentalStatus)
    && destinations.some(({ id }) => id !== hub.id));
  const hubsById = new Map(hubs.map((hub) => [hub.id, hub]));
  const originIds = new Set(origins.map(({ id }) => id));
  const destinationIds = new Set(destinations.map(({ id }) => id));
  const history = snapshot.history.filter((trip) =>
    trip.at >= period.startsAt - historicalWindowDays * 24 * 60 * minuteMs && trip.at < period.startsAt
    && trip.pickupHubId !== trip.returnHubId && originIds.has(trip.pickupHubId) && destinationIds.has(trip.returnHubId))
    .sort((a, b) => a.at - b.at || a.pickupHubId.localeCompare(b.pickupHubId)
      || a.returnHubId.localeCompare(b.returnHubId) || a.vehicleType.localeCompare(b.vehicleType));
  const useHistory = history.length >= minimumHistoricalSamples;
  const intensity = settings.intensity === "CUSTOM" ? settings.requestsPerHubHour : { LOW: 1, NORMAL: 2, HIGH: 6 }[settings.intensity];
  const expectedCount = origins.length * intensity * settings.horizonMinutes / 60;
  const generatedCount = Math.min(Math.round(expectedCount), scenarioLimits.maxDemands);
  const locked = new Set([
    ...snapshot.bookings.filter(({ status, pickupExpiresAt }) => status === "ACTIVE" || pickupExpiresAt > snapshot.capturedAt).map(({ vehicleId }) => vehicleId),
    ...snapshot.transfers.map(({ vehicleId }) => vehicleId),
  ]);
  const supply = new Map(origins.map((hub) => [hub.id, snapshot.vehicles.filter((vehicle) =>
    vehicle.hubId === hub.id && vehicle.status === "AVAILABLE" && !locked.has(vehicle.id))]));
  const freeParking = new Map(destinations.map((hub) => [hub.id, snapshot.bays.filter((bay) =>
    bay.hubId === hub.id && bay.status === "AVAILABLE").length]));

  const firstMinute = Math.ceil(period.startsAt / minuteMs) * minuteMs;
  const ticks = Math.ceil((period.endsAt - firstMinute) / minuteMs);

  const demands: ScenarioDemand[] = [];
  for (let index = 0; index < generatedCount; index++) {
    const id = `generated-${index + 1}`;
    const draw = (field: string) => simulationRandom(settings.seed, `${id}:${field}`);
    // Calendar minutes remain editable in the UI, including when capture occurs mid-minute.
    const at = firstMinute + Math.floor(draw("departure") * ticks) * minuteMs;
    const observed = useHistory
      ? chooseWeighted(history, (trip) => hourInVietnam(trip.at) === hourInVietnam(at) ? 4 : 1, draw("history"))
      : undefined;
    const origin = observed ? hubsById.get(observed.pickupHubId)!
      : chooseWeighted(origins, (hub) => 1 + Math.sqrt(supply.get(hub.id)?.length ?? 0), draw("origin"));
    const destination = observed ? hubsById.get(observed.returnHubId)!
      : chooseWeighted(destinations.filter((hub) => hub.id !== origin.id),
        (hub) => (1 + Math.sqrt(freeParking.get(hub.id) ?? 0)) / (0.5 + distanceKm(origin, hub)), draw("destination"));
    const localVehicles = supply.get(origin.id) ?? [];
    const vehicleType = observed?.vehicleType ?? localVehicles[Math.floor(draw("type") * localVehicles.length)]?.type
      ?? (draw("type") < 0.5 ? "ELECTRIC_BICYCLE" : "ELECTRIC_MOTORCYCLE");
    demands.push({
      id, at, pickupHubId: origin.id, returnHubId: destination.id, vehicleType, source: "GENERATED",
      durationMinutes: Math.max(1, Math.ceil(distanceKm(origin, destination) / rideSpeedKmH[vehicleType] * 60)),
    });
  }
  return {
    settings, period, demands: demands.sort((a, b) => a.at - b.at || a.id.localeCompare(b.id)),
    existing: existingScenarioDemands(snapshot, period), source: useHistory ? "HISTORICAL_PROFILE" as const : "SYNTHETIC" as const,
    historicalSamples: history.length, capped: Math.round(expectedCount) > generatedCount,
  };
}
