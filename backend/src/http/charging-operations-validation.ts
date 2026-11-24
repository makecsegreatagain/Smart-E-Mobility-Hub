import { parseReservationTime, parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";
import type { ChargingAction, ChargingConfigurationInput, ChargingPlanInput } from "../services/charging-operations-service.js";

const maxPlanningMs = 7 * 24 * 60 * 60 * 1000;

function integer(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new HttpError(400, "INVALID_INPUT", `${name} phải là số nguyên từ ${min} đến ${max}.`);
  }
  return value;
}

function optionalArray(value: unknown, label: string) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 250) throw new HttpError(400, "INVALID_INPUT", `${label} không hợp lệ.`);
  return value;
}

function enforceUnique(ids: string[]) {
  if (new Set(ids).size !== ids.length) throw new HttpError(400, "INVALID_INPUT", "Mỗi tài nguyên chỉ xuất hiện một lần.");
}

const version = (value: unknown) => integer(value, "Phiên bản lịch", 1, 2_147_483_647);
const devicePower = (value: unknown, min = 1) => integer(value, "Công suất bộ sạc (W)", min, 100_000);

export function parseChargingHub(value: unknown) {
  return parseResourceId(value, "Mã Hub");
}

export function parseChargingOverviewQuery(query: unknown) {
  const { hubId } = reservationFields(query, ["hubId"], "Bộ lọc vận hành sạc không hợp lệ.");
  return hubId === undefined ? undefined : parseChargingHub(hubId);
}

export function parseChargingPlan(body: unknown, saved: boolean): ChargingPlanInput {
  const input = reservationFields(body, ["hubId", "startsAt", "endsAt", "expectedVersion", "expectedFingerprint", "adjustments"], "Kỳ lập lịch sạc không hợp lệ.");
  const startsAt = parseReservationTime(input.startsAt, "Thời điểm bắt đầu").getTime();
  const endsAt = parseReservationTime(input.endsAt, "Thời điểm kết thúc").getTime();
  if (endsAt <= startsAt || endsAt - startsAt > maxPlanningMs) {
    throw new HttpError(400, "INVALID_CHARGING_PERIOD", "Chọn kỳ lập lịch lớn hơn 0 và không quá 7 ngày.");
  }
  const adjustments = optionalArray(input.adjustments, "Danh sách điều chỉnh").map((value) => {
    const item = reservationFields(value, ["reservationId", "maxPowerWatts", "priority"], "Điều chỉnh lịch sạc không hợp lệ.");
    return {
      reservationId: parseResourceId(item.reservationId, "Mã lượt đặt sạc"),
      maxPowerWatts: item.maxPowerWatts === undefined ? undefined : devicePower(item.maxPowerWatts, 0),
      priority: item.priority === undefined ? undefined : integer(item.priority, "Mức ưu tiên", 0, 100),
    };
  });
  enforceUnique(adjustments.map((item) => item.reservationId));
  const expectedFingerprint = input.expectedFingerprint;
  if (expectedFingerprint !== undefined && (typeof expectedFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(expectedFingerprint))) {
    throw new HttpError(400, "INVALID_INPUT", "Mã phương án không hợp lệ.");
  }
  return {
    hubId: parseChargingHub(input.hubId), startsAt, endsAt, adjustments, expectedFingerprint,
    expectedVersion: saved || input.expectedVersion !== undefined ? version(input.expectedVersion) : undefined,
  };
}

export function parseChargingConfig(body: unknown): ChargingConfigurationInput {
  const input = reservationFields(body, ["expectedVersion", "hubMaxWatts", "chargers"], "Cấu hình công suất không hợp lệ.");
  const chargers = optionalArray(input.chargers, "Danh sách bộ sạc").map((value) => {
    const item = reservationFields(value, ["chargerId", "maxPowerWatts"], "Cấu hình bộ sạc không hợp lệ.");
    return { chargerId: parseResourceId(item.chargerId, "Mã bộ sạc"), maxPowerWatts: devicePower(item.maxPowerWatts) };
  });
  enforceUnique(chargers.map((item) => item.chargerId));
  return { expectedVersion: version(input.expectedVersion), hubMaxWatts: integer(input.hubMaxWatts, "Công suất Hub (W)", 1, 1_000_000), chargers };
}

export function validateChargingAction(action: ChargingAction, body: unknown) {
  const input = reservationFields(body ?? {}, ["confirmed"], "Xác nhận vận hành sạc không hợp lệ.");
  if ((action === "start" || action === "release" || input.confirmed !== undefined) && input.confirmed !== true) {
    throw new HttpError(400, "CHARGING_CONFIRMATION_REQUIRED", "Hãy xác nhận thao tác mô phỏng trước khi tiếp tục.");
  }
}

export function parseChargingReservation(value: unknown) {
  return parseResourceId(value, "Mã lượt đặt sạc");
}
