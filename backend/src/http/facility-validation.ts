import { VehicleType, type FacilityKind } from "@prisma/client";
import { parseReservationTime, parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

const criteriaFields = ["hubId", "vehicleType", "startsAt", "endsAt"];

function readCriteria(kind: FacilityKind, input: Record<string, unknown>) {
  const vehicleType = Object.values(VehicleType).find((type) => type === input.vehicleType);
  if (!vehicleType) throw new HttpError(400, "INVALID_INPUT", "Chọn loại xe điện hợp lệ.");
  return {
    hubId: parseResourceId(input.hubId, "Mã Hub"),
    vehicleType,
    startsAt: input.startsAt === undefined && kind === "PARKING"
      ? undefined : parseReservationTime(input.startsAt, "Thời điểm bắt đầu"),
    endsAt: parseReservationTime(input.endsAt, "Thời điểm kết thúc"),
  };
}

export function parseFacilityAvailability(kind: FacilityKind, body: unknown) {
  return readCriteria(kind, reservationFields(body, criteriaFields, "Dữ liệu tìm tài nguyên không hợp lệ."));
}

export function parseFacilitySelection(kind: FacilityKind, body: unknown) {
  const resourceField = kind === "PARKING" ? "parkingBayId" : "chargerId";
  const input = reservationFields(body, [...criteriaFields, resourceField], "Dữ liệu đặt tài nguyên không hợp lệ.");
  return {
    ...readCriteria(kind, input),
    resourceId: parseResourceId(input[resourceField], kind === "PARKING" ? "Mã chỗ đỗ" : "Mã bộ sạc"),
  };
}
