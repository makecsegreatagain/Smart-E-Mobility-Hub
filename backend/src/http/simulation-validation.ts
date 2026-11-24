import { VehicleType } from "@prisma/client";
import { simulationDefaults as defaults, simulationLimits as limits } from "../domain/simulation-config.js";
import type { DemandChange, SimulationScenario } from "../domain/simulation-types.js";
import { parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function invalid(message: string): never {
  throw new HttpError(400, "SIMULATION_INVALID_INPUT", message);
}

function fields(input: unknown, allowed: readonly string[]) {
  return reservationFields(input, allowed, "Dữ liệu cấu hình mô phỏng không hợp lệ.");
}

function int(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    return invalid(`${label} phải là số nguyên từ ${min} đến ${max}.`);
  }
  return value;
}

function power(value: unknown, max: number, label: string) {
  if (value === undefined) return;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > max
    || Math.abs(value * 1000 - Math.round(value * 1000)) > 1e-7) {
    return invalid(`${label} phải từ 0 đến ${max} kW, với tối đa 3 chữ số thập phân.`);
  }
  return value;
}

function vehicleType(value: unknown) {
  return Object.values(VehicleType).find((item) => item === value) ?? invalid("Loại xe không hợp lệ.");
}

function list<T>(value: unknown, label: string, max: number, parse: (row: unknown) => T, key: (item: T) => string): T[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) return invalid(`${label} có tối đa ${max} dòng.`);
  const parsed = value.map(parse);
  if (new Set(parsed.map(key)).size !== parsed.length) return invalid(`${label} có phạm vi bị trùng.`);
  return parsed;
}

function demand(value: unknown): DemandChange | undefined {
  if (value === undefined) return;
  const row = fields(value, ["percent", "hubId", "peak"]);
  let peak: DemandChange["peak"];
  if (row.peak !== undefined) {
    const { startHour, endHour } = fields(row.peak, ["startHour", "endHour"]);
    const starts = int(startHour, 0, 23, "Giờ bắt đầu cao điểm");
    const ends = int(endHour, 1, 24, "Giờ kết thúc cao điểm");
    if (starts >= ends) return invalid("Giờ cao điểm cần kết thúc sau giờ bắt đầu trong cùng ngày.");
    peak = { startHour: starts, endHour: ends };
  }
  return {
    percent: int(row.percent, limits.minDemandPercent, limits.maxDemandPercent, "Thay đổi nhu cầu (%)"),
    hubId: row.hubId === undefined ? undefined : parseResourceId(row.hubId, "Mã Hub áp dụng nhu cầu"),
    peak,
  };
}

export function parseSimulationRequest(body: unknown) {
  const input = fields(body, ["snapshotId", "scenario"]);
  const scenario = fields(input.scenario, ["hubId", "durationHours", "seed", "syntheticRequestsPerHour", "vehicles", "speed", "demand", "parking", "charging"]);
  const parsed: SimulationScenario = {
    hubId: scenario.hubId === undefined ? undefined : parseResourceId(scenario.hubId, "Mã Hub"),
    durationHours: int(scenario.durationHours ?? defaults.durationHours, limits.minDurationHours, limits.maxDurationHours, "Số giờ mô phỏng"),
    seed: int(scenario.seed ?? defaults.seed, 0, 4_294_967_295, "Seed"),
    syntheticRequestsPerHour: int(scenario.syntheticRequestsPerHour ?? defaults.syntheticRequestsPerHour, 0, limits.maxSyntheticRequestsPerHour, "Nhu cầu tổng hợp mỗi giờ mỗi Hub"),
    demand: demand(scenario.demand),
    vehicles: list(scenario.vehicles, "Thay đổi xe", 32, (value) => {
      const row = fields(value, ["hubId", "vehicleType", "delta"]);
      return {
        hubId: parseResourceId(row.hubId, "Mã Hub"),
        vehicleType: vehicleType(row.vehicleType),
        delta: int(row.delta, -limits.maxVehicleDelta, limits.maxVehicleDelta, "Số xe thay đổi"),
      };
    }, (item) => `${item.hubId}:${item.vehicleType}`),
    speed: list(scenario.speed, "Thay đổi tốc độ", 2, (value) => {
      const row = fields(value, ["vehicleType", "percent"]);
      return {
        vehicleType: vehicleType(row.vehicleType),
        percent: int(row.percent, limits.minSpeedPercent, limits.maxSpeedPercent, "Thay đổi tốc độ (%)"),
      };
    }, (item) => item.vehicleType),
    parking: list(scenario.parking, "Thay đổi chỗ đỗ", 16, (value) => {
      const row = fields(value, ["hubId", "delta"]);
      return {
        hubId: parseResourceId(row.hubId, "Mã Hub"),
        delta: int(row.delta, -limits.maxParkingDelta, limits.maxParkingDelta, "Số chỗ đỗ thay đổi"),
      };
    }, (item) => item.hubId),
    charging: list(scenario.charging, "Thay đổi sạc", 16, (value) => {
      const row = fields(value, ["hubId", "hubPowerKw", "chargerPowerKw", "disabledChargers"]);
      return {
        hubId: parseResourceId(row.hubId, "Mã Hub"),
        hubPowerKw: power(row.hubPowerKw, limits.maxHubPowerKw, "Giới hạn công suất Hub"),
        chargerPowerKw: power(row.chargerPowerKw, limits.maxChargerPowerKw, "Giới hạn mỗi bộ sạc"),
        disabledChargers: row.disabledChargers === undefined ? undefined
          : int(row.disabledChargers, 0, limits.maxDisabledChargers, "Số bộ sạc tạm ngưng"),
      };
    }, (item) => item.hubId),
  };
  return { snapshotId: parseResourceId(input.snapshotId, "Mã snapshot"), scenario: parsed };
}
