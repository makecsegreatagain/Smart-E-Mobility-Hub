import { isTariffAmount } from "../domain/tariff.js";
import { HttpError } from "./errors.js";

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_INPUT", message);
}

export function reservationFields(
  body: unknown,
  allowed: readonly string[],
  message = "Dữ liệu đặt xe không hợp lệ.",
): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some((name) => !allowed.includes(name))) {
    return invalid(message);
  }
  return body as Record<string, unknown>;
}

export function parseResourceId(value: unknown, label: string): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{1,120}$/.test(value)) {
    return invalid(`${label} không hợp lệ.`);
  }
  return value;
}

export function parseReservationTime(value: unknown, label: string): Date {
  const pattern = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?(Z|[+-]\d{2}:\d{2})$/;
  const match = typeof value === "string" ? pattern.exec(value) : null;
  if (!match) return invalid(`${label} phải kèm múi giờ (ví dụ +07:00).`);

  const [, year, month, day, hour, minute, second = "0", fraction = "0", offset] = match;
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  const h = Number(hour);
  const min = Number(minute);
  const sec = Number(second);
  const ms = Number(fraction.padEnd(3, "0"));
  const local = new Date(0);
  local.setUTCFullYear(y, m - 1, d);
  local.setUTCHours(h, min, sec, ms);
  if (local.getUTCFullYear() !== y || local.getUTCMonth() !== m - 1 || local.getUTCDate() !== d
    || h > 23 || min > 59 || sec > 59) {
    return invalid(`${label} không hợp lệ.`);
  }
  if (offset === "Z") return local;

  const offsetHours = Number(offset.slice(1, 3));
  const offsetMinutes = Number(offset.slice(4));
  if (offsetHours > 23 || offsetMinutes > 59) return invalid(`${label} có múi giờ không hợp lệ.`);
  const offsetMs = (offsetHours * 60 + offsetMinutes) * 60_000;
  return new Date(local.getTime() + (offset[0] === "+" ? -offsetMs : offsetMs));
}

export function parseBookingId(value: unknown) {
  return parseResourceId(value, "Mã lượt đặt");
}

export function parseIdempotencyKey(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)) {
    return invalid("Yêu cầu cần Idempotency-Key hợp lệ.");
  }
  return value;
}

const selectionFields = ["vehicleId", "pickupHubId", "returnHubId", "startsAt", "endsAt"];

function bookingSelection(input: Record<string, unknown>) {
  return {
    vehicleId: parseResourceId(input.vehicleId, "Mã xe"),
    pickupHubId: parseResourceId(input.pickupHubId, "Hub lấy xe"),
    returnHubId: parseResourceId(input.returnHubId, "Hub trả xe"),
    startsAt: input.startsAt === undefined ? undefined : parseReservationTime(input.startsAt, "Thời điểm bắt đầu"),
    endsAt: parseReservationTime(input.endsAt, "Thời điểm kết thúc"),
  };
}

export function parseBookingPreview(body: unknown) {
  return bookingSelection(reservationFields(body, selectionFields));
}

export function parseCreateBooking(body: unknown) {
  const input = reservationFields(body, [...selectionFields, "expectedTariffCode", "expectedAmountVnd"]);
  const { expectedTariffCode, expectedAmountVnd } = input;
  if (expectedTariffCode === undefined && expectedAmountVnd === undefined) {
    return { ...bookingSelection(input), expected: undefined };
  }
  if (typeof expectedTariffCode !== "string" || !/^DEMO_RENTAL_V[1-9]\d{0,9}$/.test(expectedTariffCode)
    || !isTariffAmount(expectedAmountVnd)) return invalid("Xác nhận mã biểu giá và số tiền đang hiển thị.");
  return { ...bookingSelection(input), expected: { tariffCode: expectedTariffCode, amountVnd: expectedAmountVnd } };
}

export function parseVehicleConfirmation(body: unknown) {
  const { hubId, vehicleCode, confirmed } = reservationFields(body, ["hubId", "vehicleCode", "confirmed"]);
  if (confirmed !== true || typeof vehicleCode !== "string" || vehicleCode.trim().length < 1
    || vehicleCode.length > 120 || /[\p{Cc}]/u.test(vehicleCode)) {
    return invalid("Xác nhận thao tác và nhập mã phương tiện hợp lệ.");
  }
  return { hubId: parseResourceId(hubId, "Hub thực hiện"), vehicleCode: vehicleCode.trim() };
}

export function parseExtendBooking(body: unknown) {
  const input = reservationFields(body, ["endsAt"]);
  return parseReservationTime(input.endsAt, "Thời điểm kết thúc mới");
}
