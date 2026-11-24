import { isTariffAmount, tariffServices } from "../domain/tariff.js";
import { parseReservationTime, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function readService(value: unknown) {
  const service = tariffServices.find((candidate) => candidate === value);
  if (!service) throw new HttpError(400, "INVALID_INPUT", "Chọn dịch vụ áp dụng biểu giá hợp lệ.");
  return service;
}

export function parseTariffQuery(query: unknown) {
  const { service } = reservationFields(query, ["service"], "Bộ lọc biểu giá không hợp lệ.");
  return readService(service);
}

export function parseNewTariff(body: unknown) {
  const { service, amountVnd, expectedVersion, effectiveAt } = reservationFields(
    body, ["service", "amountVnd", "expectedVersion", "effectiveAt"], "Dữ liệu biểu giá không hợp lệ.",
  );
  if (!isTariffAmount(amountVnd)) {
    throw new HttpError(400, "INVALID_INPUT", "Giá phải là số nguyên VND từ 0 đến 2.147.483.647.");
  }
  if (typeof expectedVersion !== "number" || !Number.isInteger(expectedVersion) || expectedVersion < 0 || expectedVersion >= 2_147_483_647) {
    throw new HttpError(400, "INVALID_INPUT", "Phiên bản biểu giá hiện tại không hợp lệ.");
  }
  return {
    service: readService(service),
    amountVnd,
    expectedVersion,
    effectiveAt: effectiveAt === undefined ? undefined : parseReservationTime(effectiveAt, "Thời điểm hiệu lực"),
  };
}
