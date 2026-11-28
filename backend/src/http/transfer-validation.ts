import { TransferStatus } from "@prisma/client";
import { defaultVehicleReserve } from "../domain/vehicle-redistribution.js";
import type { ManualTransfer, TransferAction, TransferUpdate } from "../services/transfer-service.js";
import { parseReservationTime, parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_INPUT", message);
}

function reserve(value: unknown) {
  if (value === undefined) return defaultVehicleReserve;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 20) return value;
  return invalid("Mức dự trữ tối thiểu phải là số nguyên từ 0 đến 20.");
}

export function parseDistributionQuery(query: unknown) {
  const item = reservationFields(query, ["reserve"], "Bộ lọc phân bố xe không hợp lệ.");
  const value = item.reserve;
  if (typeof value === "string" && /^\d{1,2}$/.test(value)) return reserve(Number(value));
  return reserve(value);
}

export function parseSuggestionRequest(body: unknown) {
  return reserve(reservationFields(body, ["reserve"], "Cấu hình đề xuất điều chuyển không hợp lệ.").reserve);
}

export function parseManualTransfer(body: unknown): ManualTransfer {
  const { sourceHubId, destinationHubId, count, vehicleIds, plannedAt, confirmed } = reservationFields(body,
    ["sourceHubId", "destinationHubId", "count", "vehicleIds", "plannedAt", "confirmed"], "Dữ liệu điều chuyển thật không hợp lệ.");
  if (confirmed !== true) throw new HttpError(400, "TRANSFER_CONFIRMATION_REQUIRED", "Hãy xác nhận tạo đề xuất điều chuyển thật.");
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1 || count > 15
    || !Array.isArray(vehicleIds) || vehicleIds.length !== count) return invalid("Chọn đúng số xe cần chuyển, từ 1 đến 15 xe.");
  const vehicles = vehicleIds.map((id) => parseResourceId(id, "Mã xe"));
  if (new Set(vehicles).size !== vehicles.length) return invalid("Mỗi xe chỉ được chọn một lần.");
  return { sourceHubId: parseResourceId(sourceHubId, "Hub nguồn"), destinationHubId: parseResourceId(destinationHubId, "Hub đích"),
    vehicleIds: vehicles, plannedAt: parseReservationTime(plannedAt, "Thời điểm điều chuyển") };
}

export function parseTransferFilter(query: unknown) {
  const { status } = reservationFields(query, ["status"], "Bộ lọc lượt điều chuyển không hợp lệ.");
  if (status === undefined) return undefined;
  return Object.values(TransferStatus).find((value) => value === status) ?? invalid("Trạng thái điều chuyển không hợp lệ.");
}

const actions: readonly TransferAction[] = ["approve", "reject", "start", "complete", "cancel"];

export function parseTransferAction(value: unknown) {
  return actions.find((action) => action === value) ?? invalid("Thao tác điều chuyển không hợp lệ.");
}

export function parseTransferUpdate(body: unknown): TransferUpdate {
  const { expectedVersion, confirmed, note } = reservationFields(body, ["expectedVersion", "confirmed", "note"], "Dữ liệu điều chuyển không hợp lệ.");
  if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 1 || expectedVersion >= 2_147_483_647) {
    return invalid("Phiên bản điều chuyển không hợp lệ.");
  }
  if (confirmed !== undefined && typeof confirmed !== "boolean") return invalid("Xác nhận điều chuyển phải là true hoặc false.");
  if (note !== undefined && (typeof note !== "string" || note.trim().length > 500 || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(note))) {
    return invalid("Ghi chú điều chuyển không hợp lệ hoặc dài quá 500 ký tự.");
  }
  return { expectedVersion, confirmed, note: note?.trim() || undefined };
}
