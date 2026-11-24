import { HubService, ServiceStatus } from "@prisma/client";
import { monitoredKinds } from "../repositories/operator-management-repository.js";
import { parseReservationTime, parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_INPUT", message);
}

function valueOf<T extends string>(values: readonly T[], value: unknown, label: string): T {
  return values.find((item) => item === value) ?? invalid(`${label} không hợp lệ.`);
}

function text(value: unknown, label: string, maxLength: number) {
  if (typeof value !== "string" || /[\p{Cc}]/u.test(value)) return invalid(`${label} không hợp lệ.`);
  const normalized = value.trim();
  if (!normalized || normalized.length > maxLength) return invalid(`${label} phải có từ 1 đến ${maxLength} ký tự.`);
  return normalized;
}

function version(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    return invalid("Phiên bản Hub không hợp lệ. Hãy tải lại thông tin.");
  }
  return value;
}

const serviceStatuses = Object.values(ServiceStatus);
const resourceStatuses = ["AVAILABLE", "RESERVED", "IN_USE", "OCCUPIED", "UNAVAILABLE"] as const;

export function parseHubService(value: unknown) {
  return valueOf(Object.values(HubService), value, "Loại dịch vụ");
}

export function parseMonitoredKind(value: unknown) {
  return valueOf(monitoredKinds, value, "Loại tài nguyên");
}

export function parseHubUpdate(body: unknown) {
  const { expectedVersion, name, address } = reservationFields(body, ["expectedVersion", "name", "address"], "Thông tin cập nhật Hub không hợp lệ.");
  if (name === undefined && address === undefined) invalid("Chọn tên hoặc địa chỉ để cập nhật.");
  return {
    expectedVersion: version(expectedVersion),
    name: name === undefined ? undefined : text(name, "Tên Hub", 120),
    address: address === undefined ? undefined : text(address, "Địa chỉ Hub", 240),
  };
}

export function parseServiceUpdate(body: unknown) {
  const { expectedVersion, status, reason } = reservationFields(body, ["expectedVersion", "status", "reason"], "Dữ liệu cập nhật dịch vụ không hợp lệ.");
  return {
    expectedVersion: version(expectedVersion),
    status: valueOf(serviceStatuses, status, "Trạng thái dịch vụ"),
    reason: reason === undefined ? undefined : text(reason, "Lý do", 500),
  };
}

export function parseAffectedQuery(query: unknown) {
  const { status } = reservationFields(query, ["status"], "Bộ lọc ảnh hưởng không hợp lệ.");
  return valueOf(serviceStatuses, status, "Trạng thái dự kiến");
}

export function parseResourceFilters(query: unknown) {
  const { hubId, kind, status } = reservationFields(query, ["hubId", "kind", "status"], "Bộ lọc tài nguyên không hợp lệ.");
  return {
    hubId: hubId === undefined ? undefined : parseResourceId(hubId, "Mã Hub"),
    kind: kind === undefined ? undefined : parseMonitoredKind(kind),
    status: status === undefined ? undefined : valueOf(resourceStatuses, status, "Trạng thái tài nguyên"),
  };
}

export function parseStatisticsQuery(query: unknown) {
  const { hubId, startsAt, endsAt } = reservationFields(query, ["hubId", "startsAt", "endsAt"], "Kỳ báo cáo không hợp lệ.");
  const start = parseReservationTime(startsAt, "Thời điểm bắt đầu");
  const end = parseReservationTime(endsAt, "Thời điểm kết thúc");
  if (start >= end) invalid("Thời điểm kết thúc phải sau thời điểm bắt đầu.");
  return { hubId: hubId === undefined ? undefined : parseResourceId(hubId, "Mã Hub"), startsAt: start, endsAt: end };
}
