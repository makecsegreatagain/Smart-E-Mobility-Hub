import { isPoint } from "./geography.js";
import {
  SimulationInfeasibleError,
  type DemandChange, type DemandEvent, type SimulationHistoryTrip, type SimulationPeriod,
  type SimulationScenario, type SimulationSnapshot,
} from "./simulation-types.js";

export const historicalWindowDays = 28;
export const minimumHistoricalSamples = 8;
export const maxSimulationDemandEvents = 4096;
const hourMs = 3_600_000;
const vietnamOffsetMs = 7 * hourMs;

export function simulationRandom(seed: number, key: string) {
  let state = (seed ^ 2166136261) >>> 0;
  for (let index = 0; index < key.length; index++) {
    state = Math.imul(state ^ key.charCodeAt(index), 16777619);
  }
  state = Math.imul(state ^ state >>> 16, 2246822507);
  state = Math.imul(state ^ state >>> 13, 3266489909);
  return ((state ^ state >>> 16) >>> 0) / 4_294_967_296;
}

function vietnamHour(at: number) {
  return new Date(at + vietnamOffsetMs).getUTCHours();
}

function hourStart(at: number) {
  return Math.floor((at + vietnamOffsetMs) / hourMs) * hourMs - vietnamOffsetMs;
}

function eventTime(seed: number, key: string, startsAt: number, endsAt: number) {
  return startsAt + Math.floor(simulationRandom(seed, key) * (endsAt - startsAt));
}

function eventOrder(first: DemandEvent, second: DemandEvent) {
  return first.at - second.at || first.id.localeCompare(second.id);
}

function verifyCount(count: number) {
  if (count > maxSimulationDemandEvents) {
    throw new SimulationInfeasibleError(`Kỳ mô phỏng vượt giới hạn ${maxSimulationDemandEvents} lượt. Hãy giảm thời lượng hoặc nhu cầu.`);
  }
}

function historyKey(hubId: string, hour: number) {
  return `${hubId}:${hour}`;
}

function buildHistoryProfile(snapshot: SimulationSnapshot, hubs: Set<string>, originHubId?: string) {
  const limit = snapshot.capturedAt - historicalWindowDays * 24 * hourMs;
  const samples = snapshot.history.filter((trip) =>
    (!originHubId || trip.pickupHubId === originHubId) && hubs.has(trip.pickupHubId) && hubs.has(trip.returnHubId)
    && trip.pickupHubId !== trip.returnHubId
    && trip.at >= limit && trip.at < snapshot.capturedAt,
  ).slice().sort((first, second) => first.at - second.at || first.pickupHubId.localeCompare(second.pickupHubId)
    || first.returnHubId.localeCompare(second.returnHubId) || first.vehicleType.localeCompare(second.vehicleType));
  const profile = new Map<string, SimulationHistoryTrip[]>();
  for (const trip of samples) {
    const key = historyKey(trip.pickupHubId, vietnamHour(trip.at));
    const bucket = profile.get(key) ?? [];
    bucket.push(trip);
    profile.set(key, bucket);
  }
  return { profile, samples: samples.length };
}

function baseEvents(snapshot: SimulationSnapshot, scenario: SimulationScenario, period: SimulationPeriod) {
  const hubs = snapshot.hubs.filter(isPoint).map(({ id }) => id).sort();
  const origins = scenario.hubId ? hubs.filter((id) => id === scenario.hubId) : hubs;
  const { profile, samples } = buildHistoryProfile(snapshot, new Set(hubs), scenario.hubId);
  const source = samples >= minimumHistoricalSamples ? "HISTORICAL" as const : "SYNTHETIC" as const;
  const events: DemandEvent[] = [];

  for (let hour = hourStart(period.startsAt); hour < period.endsAt; hour += hourMs) {
    const startsAt = Math.max(period.startsAt, hour);
    const endsAt = Math.min(period.endsAt, hour + hourMs);
    for (const pickupHubId of origins) {
      const destinations = hubs.filter((id) => id !== pickupHubId);
      const history = profile.get(historyKey(pickupHubId, vietnamHour(hour))) ?? [];
      const rate = source === "HISTORICAL" ? history.length / historicalWindowDays
        : destinations.length ? scenario.syntheticRequestsPerHour : 0;
      const expected = rate * (endsAt - startsAt) / hourMs;
      const key = `${pickupHubId}:${hour}`;
      const count = Math.floor(expected) + Number(simulationRandom(scenario.seed, `${key}:count`) < expected % 1);
      verifyCount(events.length + count);

      for (let index = 0; index < count; index++) {
        const id = `base:${key}:${index}`;
        const routeDraw = simulationRandom(scenario.seed, `${id}:route`);
        const observed = source === "HISTORICAL" ? history[Math.floor(routeDraw * history.length)] : undefined;
        events.push({
          id, pickupHubId,
          returnHubId: observed?.returnHubId ?? destinations[Math.floor(routeDraw * destinations.length)],
          vehicleType: observed?.vehicleType ?? (simulationRandom(scenario.seed, `${id}:type`) < 0.5 ? "ELECTRIC_BICYCLE" : "ELECTRIC_MOTORCYCLE"),
          at: eventTime(scenario.seed, `${id}:time`, startsAt, endsAt),
        });
      }
    }
  }
  return { baseline: events.sort(eventOrder), source, historicalSamples: samples };
}

function matchesDemandChange(event: DemandEvent, change: DemandChange) {
  if (change.hubId && event.pickupHubId !== change.hubId) return false;
  if (!change.peak) return true;
  const hour = vietnamHour(event.at);
  const { startHour, endHour } = change.peak;
  return startHour < endHour ? hour >= startHour && hour < endHour : hour >= startHour || hour < endHour;
}

function adjustedEvents(baseline: DemandEvent[], configuration: SimulationScenario, period: SimulationPeriod) {
  const change = configuration.demand;
  if (!change || change.percent === 0) return baseline.map((event) => ({ ...event }));
  const eligible = baseline.filter((event) => matchesDemandChange(event, change));
  const ranked = eligible.map((event) => ({ event, rank: simulationRandom(configuration.seed, `demand-adjustment:${event.id}`) }))
    .sort((first, second) => first.rank - second.rank || first.event.id.localeCompare(second.event.id));
  const difference = Math.round(eligible.length * (1 + change.percent / 100)) - eligible.length;
  verifyCount(baseline.length + difference);

  if (difference < 0) {
    const removed = new Set(ranked.slice(0, -difference).map(({ event }) => event.id));
    return baseline.filter(({ id }) => !removed.has(id)).map((event) => ({ ...event }));
  }

  const events = baseline.map((event) => ({ ...event }));
  for (let index = 0; index < difference; index++) {
    const { event } = ranked[index % ranked.length];
    const id = `extra:${event.id}:${Math.floor(index / ranked.length)}`;
    const hour = hourStart(event.at);
    events.push({
      ...event, id,
      at: eventTime(configuration.seed, `${id}:time`, Math.max(period.startsAt, hour), Math.min(period.endsAt, hour + hourMs)),
    });
  }
  return events.sort(eventOrder);
}

export function generateSimulationDemand(snapshot: SimulationSnapshot, configuration: SimulationScenario, period: SimulationPeriod) {
  const result = baseEvents(snapshot, configuration, period);
  return { ...result, scenario: adjustedEvents(result.baseline, configuration, period) };
}
