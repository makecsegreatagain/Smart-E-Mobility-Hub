import { createHash, randomUUID } from "node:crypto";
import { simulateCharging, validateChargingChanges } from "../domain/simulation-charging.js";
import { compareSimulation } from "../domain/simulation-comparison.js";
import { simulationAssumptions, simulationDefaults, simulationLimitations, simulationLimits } from "../domain/simulation-config.js";
import { generateSimulationDemand } from "../domain/simulation-demand.js";
import { describeVehicleSupply, simulateMobility, snapshotResources, validateMobilityChanges } from "../domain/simulation-mobility.js";
import {
  existingScenarioDemands, generateEditableScenario, scenarioDefaults, scenarioLimits, scenarioPeriod,
  type EditedScenario, type ScenarioSettings,
} from "../domain/simulation-scenario.js";
import { recommendSimulationTransfers } from "../domain/simulation-rebalancing.js";
import {
  SimulationInfeasibleError, type SimulationPlayback, type SimulationScenario, type SimulationSnapshot,
  type ScenarioTransfer,
} from "../domain/simulation-types.js";
import { minimumTransferBattery } from "../domain/vehicle-redistribution.js";
import { isPoint } from "../domain/geography.js";
import { HttpError } from "../http/errors.js";
import type { SimulationRepository } from "../repositories/simulation-repository.js";

const hourMs = 3_600_000;
const freshnessMs = 30 * 60_000;
const maxSnapshots = 32;
const vehicleTypes = ["ELECTRIC_BICYCLE", "ELECTRIC_MOTORCYCLE"] as const;

interface CachedSnapshot {
  id: string;
  snapshot: SimulationSnapshot;
}

function summary({ id, snapshot }: CachedSnapshot) {
  const { hubs, capturedAt, vehicles, bays, chargers, bookings, reservations, transfers, history } = snapshot;
  const resources = snapshotResources(snapshot);
  const moving = new Set(resources.inTransit.map(({ vehicleId }) => vehicleId));
  const held = new Set([...bookings, ...transfers].map(({ vehicleId }) => vehicleId));
  return {
    id, capturedAt: new Date(capturedAt).toISOString(), staleAt: new Date(capturedAt + freshnessMs).toISOString(),
    hubs: hubs.map(({ chargingMaxWatts: _chargingMaxWatts, ...hub }) => hub),
    resources,
    vehicles: vehicles.map(({ id, code, hubId, type, status, batteryLevel }) => ({
      id, code, hubId, type, batteryLevel,
      status: moving.has(id) ? "IN_USE" : status === "AVAILABLE" && held.has(id) ? "RESERVED" : status,
    })),
    transferMinimumBattery: minimumTransferBattery,
    commitments: {
      parking: reservations.filter(({ kind }) => kind === "PARKING").length,
      charging: reservations.filter(({ kind }) => kind === "CHARGING").length,
    },
    vehicleSupply: describeVehicleSupply(snapshot, vehicleTypes),
    counts: {
      hubs: hubs.length, vehicles: vehicles.length, parkingBays: bays.length, chargers: chargers.length,
      bookingCommitments: bookings.length, facilityCommitments: reservations.length, transfers: transfers.length,
    },
    historicalCount: history.length,
  };
}

type TransferOutcome = ScenarioTransfer & {
  status: "NOT_STARTED" | "IN_TRANSIT" | "ARRIVED" | "WAITING" | "REJECTED";
  reason?: string;
};

function describeTransferOutcomes(transfers: ScenarioTransfer[], events: SimulationPlayback["events"]) {
  const outcomes = new Map<string, TransferOutcome>(transfers.map((move) => [move.id, { ...move, status: "NOT_STARTED" }]));
  for (const event of events) {
    const outcome = event.demandId ? outcomes.get(event.demandId) : undefined;
    if (!outcome) continue;
    if (event.type === "TRANSFER_DEPARTURE") outcome.status = "IN_TRANSIT";
    else if (event.type === "TRANSFER_ARRIVAL") outcome.status = "ARRIVED";
    else if (event.result === "WAITING" || event.result === "REJECTED") {
      outcome.status = event.result;
      outcome.reason = event.description;
    }
  }
  return [...outcomes.values()];
}

function runScenario(item: CachedSnapshot, input: EditedScenario) {
  const { snapshot, id } = item;
  const period = scenarioPeriod(snapshot, input.settings);
  const hubs = new Set(snapshot.hubs.filter(isPoint).map((hub) => hub.id));
  const vehicles = new Set(snapshot.vehicles.map((vehicle) => vehicle.id));
  const ids = new Set([
    ...snapshot.bookings.map(({ id }) => id), ...snapshot.reservations.map(({ id }) => id),
    ...snapshot.transfers.flatMap(({ id }) => id ? [id] : []),
  ]);
  for (const row of [...input.demands, ...input.transfers]) {
    const transfer = "vehicleId" in row;
    const label = transfer ? "điều chuyển" : "nhu cầu";
    let issue: string | undefined;
    if (ids.has(row.id)) issue = "Mã lượt bị trùng.";
    else if (row.pickupHubId === row.returnHubId) issue = "Hub nguồn và Hub đích phải khác nhau.";
    else if (!hubs.has(row.pickupHubId) || !hubs.has(row.returnHubId)) issue = "Hub không có tọa độ hợp lệ trong snapshot.";
    else if (row.at < period.startsAt || row.at >= period.endsAt) issue = "Giờ đi nằm ngoài kỳ mô phỏng. Chỉnh giờ đi hoặc tăng thời lượng kỳ.";
    else if (transfer && !vehicles.has(row.vehicleId)) issue = "Xe được chọn không có trong snapshot.";
    if (issue) throw new HttpError(422, "SCENARIO_INVALID_DEMAND", `Lượt ${label} ${row.id} cần chỉnh sửa. ${issue}`);
    ids.add(row.id);
  }
  const approved = structuredClone(input);
  const sort = (a: { at: number; id: string }, b: { at: number; id: string }) => a.at - b.at || a.id.localeCompare(b.id);
  approved.demands.sort(sort);
  approved.transfers.sort(sort);
  const version = createHash("sha256").update(JSON.stringify([id, approved])).digest("hex").slice(0, 16);
  const settings: SimulationScenario = {
    durationHours: approved.settings.horizonMinutes / 60, seed: approved.settings.seed, syntheticRequestsPerHour: 0,
    vehicles: [], speed: [], parking: [], charging: [],
  };
  try {
    const charging = simulateCharging(snapshot, settings, period, true);
    const { playback } = simulateMobility(snapshot, settings, approved.demands, period, {
      transfers: approved.transfers, chargingConflicts: charging.conflicts, poweredReservations: charging.poweredReservations,
    });
    if (!playback) throw new Error("Expected event log for edited scenario.");
    const existing = existingScenarioDemands(snapshot, period);
    return {
      snapshotId: id, version, seed: approved.settings.seed, period,
      initial: playback.initial, events: playback.events,
      transferOutcomes: describeTransferOutcomes(approved.transfers, playback.events),
      ...summarizeRun(playback, [...existing, ...approved.demands]),
      recommendations: recommendSimulationTransfers(snapshot, playback, period.endsAt),
    };
  } catch (error) {
    if (error instanceof SimulationInfeasibleError) throw new HttpError(422, "SIMULATION_INFEASIBLE", error.message);
    throw error;
  }
}

function summarizeRun(playback: SimulationPlayback, demands: { id: string; pickupHubId: string; source: "EXISTING_BOOKING" | "MANUAL" | "GENERATED" }[]) {
  const stats = new Map(playback.initial.hubs.map(({ hubId, totalVehicles }) => [hubId, {
    initialVehicles: totalVehicles, departures: 0, arrivals: 0, rejected: 0, unmet: 0,
  }]));
  const requests = new Map(demands.map((row) => [row.id, row]));
  const finished = new Set<string>();
  const refused = new Set<string>();
  let incidents = 0;
  for (const event of playback.events) {
    if (event.severity === "WARNING") incidents++;
    const demand = event.demandId && requests.get(event.demandId);
    if (!demand) continue;
    const origin = stats.get(demand.pickupHubId);
    if (event.type === "TRIP_DEPARTURE" && origin) origin.departures++;
    if (event.type === "TRIP_ARRIVAL") {
      finished.add(demand.id);
      const destination = event.hubId && stats.get(event.hubId);
      if (destination) destination.arrivals++;
    }
    if (event.result === "REJECTED" && !refused.has(demand.id)) {
      refused.add(demand.id);
      if (origin) origin.rejected++;
    }
  }
  for (const row of demands) {
    const origin = stats.get(row.pickupHubId);
    if (origin && !finished.has(row.id)) origin.unmet++;
  }
  return {
    totals: {
      demands: demands.length,
      existing: demands.filter(({ source }) => source === "EXISTING_BOOKING").length,
      generated: demands.filter(({ source }) => source === "GENERATED").length,
      manual: demands.filter(({ source }) => source === "MANUAL").length,
      successful: finished.size, rejected: refused.size, inTransit: playback.final.inTransit.length,
      serviceRate: demands.length ? finished.size / demands.length : null, incidents,
    },
    hubs: playback.final.hubs.map((row) => ({ ...row, ...stats.get(row.hubId)! })),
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
  // One retained snapshot per Operator. When full, do not evict another Operator's editor.
  const cache = new Map<string, CachedSnapshot>();

  function owned(ownerId: string, id: string) {
    const item = cache.get(ownerId);
    if (!item || item.id !== id) {
      throw new HttpError(404, "SIMULATION_SNAPSHOT_NOT_FOUND", "Snapshot không còn lưu. Hãy chọn snapshot mới nhất hoặc chụp lại.");
    }
    return item;
  }

  return {
    async config() {
      return {
        hubs: await repository.listHubs(), vehicleTypes, defaults: simulationDefaults, limits: simulationLimits,
        assumptions: simulationAssumptions, limitations: simulationLimitations, scenarioDefaults, scenarioLimits,
      };
    },
    async capture(ownerId: string) {
      const snapshot = await repository.capture();
      if (!snapshot.hubs.length) throw new HttpError(422, "SIMULATION_DATA_MISSING", "Chưa có Hub để chụp snapshot.");
      if (!cache.has(ownerId) && cache.size >= maxSnapshots) {
        throw new HttpError(503, "SIMULATION_SNAPSHOT_LIMIT", "Bộ nhớ snapshot đã đầy. Cần giải phóng một phiên đã lưu.");
      }
      const item = { id: randomUUID(), snapshot };
      cache.set(ownerId, item);
      return summary(item);
    },
    latest(ownerId: string) {
      const item = cache.get(ownerId);
      return item ? summary(item) : null;
    },
    remove(ownerId: string, id: string) {
      owned(ownerId, id);
      cache.delete(ownerId);
    },
    get(ownerId: string, id: string) {
      return summary(owned(ownerId, id));
    },
    draft(ownerId: string, id: string, settings: ScenarioSettings = scenarioDefaults) {
      return generateEditableScenario(owned(ownerId, id).snapshot, settings);
    },
    runEdited(ownerId: string, id: string, input: EditedScenario) {
      return runScenario(owned(ownerId, id), input);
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
