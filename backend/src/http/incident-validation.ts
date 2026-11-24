import { IncidentCategory, IncidentResourceKind, IncidentStatus } from "@prisma/client";
import { parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_INPUT", message);
}

function enumMember<T extends string>(allowed: readonly T[], value: unknown, label: string): T {
  return allowed.find((item) => item === value) ?? invalid(`${label} không hợp lệ.`);
}

function optionalEnum<T extends string>(allowed: readonly T[], value: unknown, label: string) {
  return value === undefined ? undefined : enumMember(allowed, value, label);
}

function text(value: unknown, label: string, maximum: number) {
  if (typeof value !== "string") return invalid(`${label} là bắt buộc.`);
  const cleaned = value.replace(/\r\n?/g, "\n").trim();
  if (!cleaned || cleaned.length > maximum || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/u.test(cleaned)) {
    return invalid(`${label} cần từ 1 đến ${maximum} ký tự hợp lệ.`);
  }
  return cleaned;
}

const resourceKinds = Object.values(IncidentResourceKind);
const statuses = Object.values(IncidentStatus);
const categories = Object.values(IncidentCategory);

export function parseIncidentResourceQuery(query: unknown) {
  const { kind, hubId } = reservationFields(query, ["kind", "hubId"], "Bộ lọc tài nguyên không hợp lệ.");
  return {
    kind: enumMember(resourceKinds, kind, "Loại tài nguyên"),
    hubId: hubId === undefined ? undefined : parseResourceId(hubId, "Mã Hub"),
  };
}

export function parseIncidentFilters(query: unknown) {
  const { status, resourceKind, category } = reservationFields(query, ["status", "resourceKind", "category"], "Bộ lọc sự cố không hợp lệ.");
  return {
    status: optionalEnum(statuses, status, "Trạng thái"),
    resourceKind: optionalEnum(resourceKinds, resourceKind, "Loại tài nguyên"),
    category: optionalEnum(categories, category, "Phân loại"),
  };
}

export function parseIncidentCreate(body: unknown) {
  const { resourceKind, resourceId, description } = reservationFields(
    body, ["resourceKind", "resourceId", "description"], "Dữ liệu báo cáo không hợp lệ.",
  );
  return {
    resourceKind: enumMember(resourceKinds, resourceKind, "Loại tài nguyên"),
    resourceId: parseResourceId(resourceId, "Mã tài nguyên"),
    description: text(description, "Mô tả sự cố", 2000),
  };
}

export function parseIncidentUpdate(body: unknown) {
  const { expectedVersion, status, category, note, resolution } = reservationFields(
    body, ["expectedVersion", "status", "category", "note", "resolution"], "Dữ liệu cập nhật sự cố không hợp lệ.",
  );
  if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion > 2_147_483_647) {
    return invalid("Phiên bản sự cố không hợp lệ. Hãy tải lại chi tiết.");
  }
  return {
    expectedVersion,
    status: optionalEnum(statuses, status, "Trạng thái"),
    category: category === null ? null : optionalEnum(categories, category, "Phân loại"),
    note: note === undefined ? undefined : text(note, "Ghi chú tiến độ", 1000),
    resolution: resolution === undefined ? undefined : text(resolution, "Kết quả xử lý", 1000),
  };
}
