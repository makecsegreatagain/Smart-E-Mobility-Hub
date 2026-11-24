import { randomUUID } from "node:crypto";
import { simulateCharging, validateChargingChanges } from "../domain/simulation-charging.js";
import { compareSimulation } from "../domain/simulation-comparison.js";
import { simulationAssumptions, simulationDefaults, simulationLimitations, simulationLimits } from "../domain/simulation-config.js";
import { generateSimulationDemand } from "../domain/simulation-demand.js";
import { describeVehicleSupply, simulateMobility, validateMobilityChanges } from "../domain/simulation-mobility.js";
import { SimulationInfeasibleError, type SimulationScenario, type SimulationSnapshot } from "../domain/simulation-types.js";
import { HttpError } from "../http/errors.js";
import type { SimulationRepository } from "../repositories/simulation-repository.js";

const hourMs = 3_600_000;
const lifetimeMs = 30 * 60_000;
const maxSnapshots = 12;
const vehicleTypes = ["ELECTRIC_BICYCLE", "ELECTRIC_MOTORCYCLE"] as const;

interface CachedSnapshot {
  id: string;
  ownerId: string;
  expiresAt: number;
  snapshot: SimulationSnapshot;
}

function summary({ id, expiresAt, snapshot }: CachedSnapshot) {
  const { hubs, capturedAt, vehicles, bays, chargers, bookings, reservations, transfers, history } = snapshot;
  return {
    id, capturedAt: new Date(capturedAt).toISOString(), expiresAt: new Date(expiresAt).toISOString(),
    hubs: hubs.map(({ id: hubId, name, latitude, longitude }) => ({ id: hubId, name, latitude, longitude })),
    vehicleSupply: describeVehicleSupply(snapshot, vehicleTypes),
    counts: {
      hubs: hubs.length, vehicles: vehicles.length, parkingBays: bays.length, chargers: chargers.length,
      bookingCommitments: bookings.length, facilityCommitments: reservations.length, transfers: transfers.length,
    },
    historicalCount: history.length,
  };
}

function asDates({ startsAt, endsAt }: { startsAt: number; endsAt: number }) {
  return { startsAt: new Date(startsAt).toISOString(), endsAt: new Date(endsAt).toISOString() };
}

function validateHubIds(snapshot: SimulationSnapshot, config: SimulationScenario) {
  const hubs = new Set(snapshot.hubs.map(({ id }) => id));
  const relevant = [config.hubId, config.demand?.hubId, ...[...config.vehicles, ...config.parking, ...config.charging].map(({ hubId }) => hubId)];
  if (relevant.some((id) => id !== undefined && !hubs.has(id))) {
    throw new HttpError(400, "SIMULATION_UNKNOWN_HUB", "Có Hub trong cấu hình không tồn tại ở snapshot đã chọn.");
  }
  if (config.hubId && config.demand?.hubId && config.hubId !== config.demand.hubId) {
    throw new HttpError(400, "SIMULATION_DEMAND_SCOPE", "Hub thay đổi nhu cầu phải nằm trong phạm vi xuất phát đã chọn.");
  }
}

function validate(snapshot: SimulationSnapshot, config: SimulationScenario) {
  validateHubIds(snapshot, config);
  const period = { startsAt: snapshot.capturedAt, endsAt: snapshot.capturedAt + config.durationHours * hourMs };
  try {
    validateMobilityChanges(snapshot, config);
    validateChargingChanges(snapshot, config, period);
    const demand = generateSimulationDemand(snapshot, config, period);
    if (Math.max(demand.baseline.length, demand.scenario.length) > simulationLimits.maxEvents) {
      throw new SimulationInfeasibleError("Số lượt sinh vượt giới hạn. Giảm kỳ mô phỏng hoặc nhu cầu mỗi giờ.");
    }
    const warnings = [];
    if (demand.source === "SYNTHETIC") warnings.push("Chưa đủ lịch sử phù hợp. Hệ thống dùng nhu cầu tổng hợp theo seed.");
    if (!demand.baseline.length && !demand.scenario.length) warnings.push("Kỳ đã chọn không có lượt thuê mới để mô phỏng.");
    if (config.charging.length && !snapshot.reservations.some((row) =>
      row.kind === "CHARGING" && row.status === "CONFIRMED" && row.startsAt < period.endsAt && row.endsAt > period.startsAt
      && config.charging.some(({ hubId }) => hubId === row.hubId))) {
      warnings.push("Hub điều chỉnh chưa có lịch sạc hợp lệ giao với kỳ mô phỏng.");
    }
    return { period, demand, warnings };
  } catch (error) {
    if (error instanceof SimulationInfeasibleError) throw new HttpError(422, "SIMULATION_INFEASIBLE", error.message);
    throw error;
  }
}

export function createSimulationService(repository: SimulationRepository) {
  const cache = new Map<string, CachedSnapshot>();

  function prune() {
    const now = Date.now();
    for (const [id, item] of cache) if (item.expiresAt <= now) cache.delete(id);
  }

  function owned(ownerId: string, id: string) {
    prune();
    const item = cache.get(id);
    if (!item || item.ownerId !== ownerId) {
      throw new HttpError(404, "SIMULATION_SNAPSHOT_NOT_FOUND", "Snapshot chưa có hoặc đã hết hạn. Hãy chụp lại.");
    }
    return item;
  }

  return {
    async config() {
      return {
        hubs: await repository.listHubs(), vehicleTypes, defaults: simulationDefaults, limits: simulationLimits,
        assumptions: simulationAssumptions, limitations: simulationLimitations,
      };
    },
    async capture(ownerId: string) {
      const snapshot = await repository.capture();
      if (!snapshot.hubs.length) throw new HttpError(422, "SIMULATION_DATA_MISSING", "Chưa có Hub để chụp snapshot.");
      const item = { id: randomUUID(), ownerId, expiresAt: Date.now() + lifetimeMs, snapshot };
      prune();
      if (cache.size >= maxSnapshots) {
        const oldest = cache.keys().next().value;
        if (oldest) cache.delete(oldest);
      }
      cache.set(item.id, item);
      return summary(item);
    },
    get(ownerId: string, id: string) {
      return summary(owned(ownerId, id));
    },
    validate(ownerId: string, id: string, config: SimulationScenario) {
      const { period, warnings } = validate(owned(ownerId, id).snapshot, config);
      return { valid: true, period: asDates(period), warnings };
    },
    run(ownerId: string, id: string, config: SimulationScenario) {
      const item = owned(ownerId, id);
      const { snapshot } = item;
      const { period, demand, warnings } = validate(snapshot, config);
      const baselineConfig = { ...config, vehicles: [], speed: [], demand: undefined, parking: [], charging: [] };
      const baselineSnapshot = structuredClone(snapshot);
      const scenarioSnapshot = structuredClone(snapshot);
      try {
        const baselineMobility = simulateMobility(baselineSnapshot, baselineConfig, demand.baseline, period);
        const scenarioMobility = simulateMobility(scenarioSnapshot, config, demand.scenario, period);
        const baselineCharging = simulateCharging(baselineSnapshot, baselineConfig, period);
        const scenarioCharging = simulateCharging(scenarioSnapshot, config, period);
        const comparison = compareSimulation(snapshot, config, baselineMobility, scenarioMobility, baselineCharging, scenarioCharging);
        return {
          ...comparison, snapshot: summary(item), period: asDates(period), seed: config.seed, assumptions: simulationAssumptions,
          limitations: simulationLimitations, warnings,
          demand: {
            kind: demand.source, historicalSamples: demand.historicalSamples,
            baselineEvents: demand.baseline.length, scenarioEvents: demand.scenario.length,
          },
        };
      } catch (error) {
        if (error instanceof SimulationInfeasibleError) throw new HttpError(422, "SIMULATION_INFEASIBLE", error.message);
        throw error;
      }
    },
  };
}

export type SimulationService = ReturnType<typeof createSimulationService>;
