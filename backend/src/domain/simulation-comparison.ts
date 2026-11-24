import type { ChargingResult, MobilityResult, MobilityTotals, SimulationScenario, SimulationSnapshot } from "./simulation-types.js";

function round(value: number) {
  return Math.round(value * 10_000) / 10_000;
}

function rate(numerator: number, denominator: number) {
  return denominator > 0 ? round(numerator / denominator * 100) : null;
}

function sumCharging(hubs: ChargingResult["hubs"]) {
  return hubs.reduce((total, hub) => ({
    energyKWh: total.energyKWh + hub.energyKWh,
    chargerBusyMs: total.chargerBusyMs + hub.chargerBusyMs,
    chargerCapacityMs: total.chargerCapacityMs + hub.chargerCapacityMs,
    requests: total.requests + hub.requests,
    unallocated: total.unallocated + hub.unallocated,
    limited: total.limited + hub.limited,
  }), { energyKWh: 0, chargerBusyMs: 0, chargerCapacityMs: 0, requests: 0, unallocated: 0, limited: 0 });
}

function metrics(mobility: MobilityTotals, charging: ReturnType<typeof sumCharging>) {
  const {
    totalDemand, servedRequests, unservedRequests, tripDurationMs,
    vehicleBusyMs, vehicleCapacityMs, parkingOccupiedMs, parkingCapacityMs,
  } = mobility;
  return {
    totalDemand, servedRequests, unservedRequests,
    successRate: rate(servedRequests, totalDemand),
    averageTravelMinutes: servedRequests > 0 ? round(tripDurationMs / servedRequests / 60_000) : null,
    vehicleUtilizationPercent: rate(vehicleBusyMs, vehicleCapacityMs),
    parkingUtilizationPercent: rate(parkingOccupiedMs, parkingCapacityMs),
    chargerUtilizationPercent: rate(charging.chargerBusyMs, charging.chargerCapacityMs),
    estimatedChargingEnergyKWh: round(charging.energyKWh),
    chargingRequests: charging.requests,
    chargingUnallocated: charging.unallocated,
    chargingLimited: charging.limited,
  };
}

type Metrics = ReturnType<typeof metrics>;
const rates = new Set<keyof Metrics>(["successRate", "vehicleUtilizationPercent", "parkingUtilizationPercent", "chargerUtilizationPercent"]);

export function metricDifference(baseline: Metrics, scenario: Metrics) {
  const changes = {} as Record<keyof Metrics, { absolute: number | null; relativePercent: number | null; percentagePoints: number | null }>;
  for (const key of Object.keys(baseline) as (keyof Metrics)[]) {
    const first = baseline[key];
    const second = scenario[key];
    const absolute = first === null || second === null ? null : round(second - first);
    changes[key] = {
      absolute,
      relativePercent: first === null || first === 0 || absolute === null ? null : round(absolute / first * 100),
      percentagePoints: rates.has(key) ? absolute : null,
    };
  }
  return changes;
}

function metricsByHub(snapshot: SimulationSnapshot, a: MobilityResult, b: MobilityResult, chargeA: ChargingResult, chargeB: ChargingResult) {
  const aMobility = new Map(a.hubs.map((hub) => [hub.hubId, hub]));
  const bMobility = new Map(b.hubs.map((hub) => [hub.hubId, hub]));
  const aCharging = new Map(chargeA.hubs.map((hub) => [hub.hubId, hub]));
  const bCharging = new Map(chargeB.hubs.map((hub) => [hub.hubId, hub]));
  return snapshot.hubs.map(({ id: hubId, name, latitude, longitude }) => {
    const before = aMobility.get(hubId);
    const after = bMobility.get(hubId);
    if (!before || !after) throw new Error("Simulation per-Hub metrics missing.");
    const beforeCharge = aCharging.get(hubId);
    const afterCharge = bCharging.get(hubId);
    const baseline = metrics(before, sumCharging(beforeCharge ? [beforeCharge] : []));
    const scenario = metrics(after, sumCharging(afterCharge ? [afterCharge] : []));
    function resources(mobility: MobilityResult["hubs"][number], charge: ChargingResult["hubs"][number] | undefined) {
      return {
        availableVehicles: mobility.availableVehiclesAtEnd,
        freeBays: mobility.freeBaysAtEnd,
        peakChargingWatts: charge?.peakWatts ?? 0,
        hubMaxWatts: charge?.hubMaxWatts ?? 0,
      };
    }
    return {
      hubId, name, latitude, longitude, baseline, scenario,
      changes: metricDifference(baseline, scenario),
      baselineShortages: before.shortages,
      scenarioShortages: after.shortages,
      resources: { baseline: resources(before, beforeCharge), scenario: resources(after, afterCharge) },
    };
  });
}

type Impact = ReturnType<typeof metricsByHub>[number];

function recommendations(hubs: Impact[], config: SimulationScenario, baseline: Metrics, scenario: Metrics) {
  const suggestions: { hubId: string | null; title: string; reason: string; count: number }[] = [];
  for (const { hubId, name, scenarioShortages: shortages, scenario: result, resources } of hubs) {
    if (shortages.NO_VEHICLE) suggestions.push({
      hubId, title: `Kiểm tra nguồn xe tại ${name}`,
      reason: `${shortages.NO_VEHICLE} lượt xuất phát thiếu xe rảnh đúng loại. Đối chiếu khung giờ trước khi tăng xe hoặc điều chuyển.`,
      count: shortages.NO_VEHICLE,
    });
    if (shortages.NO_PARKING) suggestions.push({
      hubId, title: `Rà soát chỗ tiếp nhận tại ${name}`,
      reason: `${shortages.NO_PARKING} lượt có Hub trả này chưa được phục vụ vì thiếu chỗ. Xem khả năng tiếp nhận hoặc hướng sang Hub khác.`,
      count: shortages.NO_PARKING,
    });
    if (shortages.LOW_BATTERY) suggestions.push({
      hubId, title: `Rà soát mức pin xe tại ${name}`,
      reason: `${shortages.LOW_BATTERY} lượt gặp thiếu pin so với quãng đường và mức dự phòng.`,
      count: shortages.LOW_BATTERY,
    });
    if (shortages.SERVICE_UNAVAILABLE) suggestions.push({
      hubId, title: `Kiểm tra trạng thái dịch vụ tại ${name}`,
      reason: `${shortages.SERVICE_UNAVAILABLE} lượt bị chặn tại Hub này do dịch vụ thuê hoặc chỗ trả chưa nhận lượt mới.`,
      count: shortages.SERVICE_UNAVAILABLE,
    });
    const chargingGap = result.chargingLimited + result.chargingUnallocated;
    if (chargingGap) {
      const { peakChargingWatts, hubMaxWatts } = resources.scenario;
      const saturated = peakChargingWatts >= hubMaxWatts;
      suggestions.push({
        hubId,
        title: saturated ? `Xem lại giới hạn sạc tại ${name}` : `Kiểm tra bộ sạc và chỗ liên kết tại ${name}`,
        reason: `${chargingGap} lượt chưa được phân bổ đủ theo công suất áp dụng; đỉnh cấp ${peakChargingWatts} / ${hubMaxWatts} W.`,
        count: chargingGap,
      });
    }
  }
  if (baseline.successRate !== null && scenario.successRate !== null && scenario.successRate <= baseline.successRate
    && config.vehicles.some(({ delta }) => delta > 0)
    && hubs.some(({ scenarioShortages }) => scenarioShortages.NO_PARKING || scenarioShortages.LOW_BATTERY || scenarioShortages.SERVICE_UNAVAILABLE)) {
    suggestions.unshift({
      hubId: null, title: "Ưu tiên kiểm tra các nút thắt ngoài số xe",
      reason: `Tỷ lệ phục vụ từ ${baseline.successRate}% xuống hoặc giữ ở ${scenario.successRate}%. Kịch bản vẫn có lượt thiếu chỗ, thiếu pin hoặc gặp giới hạn dịch vụ.`,
      count: Number.MAX_SAFE_INTEGER,
    });
  }
  return suggestions.sort((a, b) => b.count - a.count || a.title.localeCompare(b.title)).slice(0, 16)
    .map(({ hubId, title, reason }) => ({ hubId, title, reason }));
}

function demandTimeline(first: MobilityResult["timeline"], second: MobilityResult["timeline"]) {
  const baseline = new Map(first.map(({ at, ...counts }) => [at, counts]));
  const scenario = new Map(second.map(({ at, ...counts }) => [at, counts]));
  const empty = { totalDemand: 0, servedRequests: 0, unservedRequests: 0 };
  return [...new Set([...baseline.keys(), ...scenario.keys()])].sort((a, b) => a - b).map((at) => ({
    at: new Date(at).toISOString(), baseline: baseline.get(at) ?? empty, scenario: scenario.get(at) ?? empty,
  }));
}

export function compareSimulation(
  snapshot: SimulationSnapshot, config: SimulationScenario, a: MobilityResult, b: MobilityResult,
  chargeA: ChargingResult, chargeB: ChargingResult,
) {
  const baseline = metrics(a.totals, sumCharging(chargeA.hubs));
  const scenario = metrics(b.totals, sumCharging(chargeB.hubs));
  const hubs = metricsByHub(snapshot, a, b, chargeA, chargeB);
  return {
    baseline, scenario, hubs, changes: metricDifference(baseline, scenario),
    timeline: demandTimeline(a.timeline, b.timeline),
    recommendations: recommendations(hubs, config, baseline, scenario),
  };
}
