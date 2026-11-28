import { VehicleType } from "@prisma/client";
import { scenarioDefaults, scenarioLimits, type EditedScenario, type ScenarioSettings } from "../domain/simulation-scenario.js";
import { parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function fields(input: unknown, allowed: readonly string[]) {
  return reservationFields(input, allowed, "Dữ liệu bản nháp mô phỏng không hợp lệ.");
}

function integer(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new HttpError(400, "SCENARIO_INVALID_INPUT", `${label} phải là số nguyên từ ${min} đến ${max}.`);
  }
  return value;
}

export function parseScenarioSettings(input: unknown): ScenarioSettings {
  const defaults = scenarioDefaults;
  const { horizonMinutes, intensity, requestsPerHubHour, seed } = fields(input, Object.keys(defaults));
  const mode = intensity === undefined ? defaults.intensity : intensity;
  if (mode !== "LOW" && mode !== "NORMAL" && mode !== "HIGH" && mode !== "CUSTOM") {
    throw new HttpError(400, "SCENARIO_INVALID_INPUT", "Chọn mức nhu cầu hợp lệ.");
  }
  return {
    horizonMinutes: integer(horizonMinutes ?? defaults.horizonMinutes, scenarioLimits.minMinutes, scenarioLimits.maxMinutes, "Kỳ mô phỏng (phút)"),
    intensity: mode,
    requestsPerHubHour: integer(requestsPerHubHour ?? defaults.requestsPerHubHour, 0, 24, "Số lượt mỗi Hub mỗi giờ"),
    seed: integer(seed ?? defaults.seed, 0, 4_294_967_295, "Seed"),
  };
}

function requireList(value: unknown, limit: number, label: string) {
  if (!Array.isArray(value) || value.length > limit) {
    throw new HttpError(400, "SCENARIO_INVALID_INPUT", `${label} phải là danh sách, tối đa ${limit} mục.`);
  }
  return value as unknown[];
}

const movementFields = ["id", "pickupHubId", "returnHubId", "at", "durationMinutes"] as const;

function parseMovement(input: Record<string, unknown>) {
  return {
    id: parseResourceId(input.id, "Mã kịch bản"),
    pickupHubId: parseResourceId(input.pickupHubId, "Hub nguồn"),
    returnHubId: parseResourceId(input.returnHubId, "Hub đích"),
    at: integer(input.at, 0, 8_640_000_000_000_000, "Thời điểm xuất phát"),
    durationMinutes: integer(input.durationMinutes, 1, scenarioLimits.maxMinutes, "Thời lượng (phút)"),
  };
}

export function parseEditedScenario(input: unknown): EditedScenario {
  const row = fields(input, ["settings", "demands", "transfers"]);
  return {
    settings: parseScenarioSettings(row.settings),
    demands: requireList(row.demands, scenarioLimits.maxDemands, "Nhu cầu").map((item) => {
      const demand = fields(item, [...movementFields, "vehicleType", "source"]);
      const vehicleType = Object.values(VehicleType).find((value) => value === demand.vehicleType);
      const source = demand.source;
      if (!vehicleType || (source !== "GENERATED" && source !== "MANUAL")) {
        throw new HttpError(400, "SCENARIO_INVALID_INPUT", "Loại xe hoặc nguồn nhu cầu không hợp lệ. Đặt xe thật là dữ liệu chỉ đọc.");
      }
      return { ...parseMovement(demand), vehicleType, source };
    }),
    transfers: requireList(row.transfers ?? [], scenarioLimits.maxTransfers, "Điều chuyển").map((item) => {
      const move = fields(item, [...movementFields, "vehicleId"]);
      return { ...parseMovement(move), vehicleId: parseResourceId(move.vehicleId, "Mã xe điều chuyển") };
    }),
  };
}
