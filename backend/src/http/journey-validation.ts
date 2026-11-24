import { VehicleType } from "@prisma/client";
import { isPoint } from "../domain/geography.js";
import { HttpError } from "./errors.js";
import { parseHubSlug } from "./validation.js";

function inputFields(value: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new HttpError(400, "INVALID_INPUT", "Dữ liệu hành trình không hợp lệ.");
  }
  return value as Record<string, unknown>;
}

function readPoint(value: unknown, label: string) {
  if (!isPoint(value)) {
    throw new HttpError(400, "INVALID_COORDINATES", `Tọa độ ${label} không hợp lệ.`);
  }
  return { latitude: value.latitude, longitude: value.longitude };
}

export function parseJourneyPlan(body: unknown) {
  const { origin, destination, vehicleType } = inputFields(body, ["origin", "destination", "vehicleType"]);
  const type = Object.values(VehicleType).find((candidate) => candidate === vehicleType);
  if (vehicleType !== undefined && type === undefined) {
    throw new HttpError(400, "INVALID_INPUT", "Loại xe không hợp lệ.");
  }

  return { origin: readPoint(origin, "điểm xuất phát"), destination: readPoint(destination, "điểm đến"), vehicleType: type };
}

export function parseJourneyAssessment(body: unknown) {
  const { hubSlug, destination, tripKm } = inputFields(body, ["hubSlug", "destination", "tripKm"]);
  const slug = parseHubSlug(typeof hubSlug === "string" ? hubSlug : "");
  if ((destination === undefined) === (tripKm === undefined)) {
    throw new HttpError(400, "INVALID_INPUT", "Chọn điểm đến hoặc nhập một quãng đường dự kiến.");
  }
  if (tripKm !== undefined) {
    if (typeof tripKm !== "number" || !Number.isFinite(tripKm) || tripKm <= 0 || tripKm > 100) {
      throw new HttpError(400, "INVALID_INPUT", "Quãng đường dự kiến phải lớn hơn 0 và tối đa 100 km.");
    }
    return { hubSlug: slug, tripKm };
  }
  return { hubSlug: slug, destination: readPoint(destination, "điểm đến") };
}
