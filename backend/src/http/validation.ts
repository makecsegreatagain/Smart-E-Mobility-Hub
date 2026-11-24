import { VehicleStatus, VehicleType } from "@prisma/client";
import type { Request } from "express";
import { isPoint, type Point } from "../domain/geography.js";
import type { VehicleFilters } from "../domain/vehicle-filters.js";
import { HttpError } from "./errors.js";

const hubSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const allowedVehicleParameters = new Set(["hub", "type", "minBattery", "status"]);

function isHubSlug(value: string): boolean {
  return value.length <= 80 && hubSlugPattern.test(value);
}

export function parseHubSlug(value: string): string {
  if (!isHubSlug(value)) {
    throw new HttpError(400, "INVALID_HUB_SLUG", "Mã Hub không hợp lệ.");
  }
  return value;
}

function readQueryValue(query: Request["query"], key: string): string | undefined {
  const value = query[key];
  if (value === undefined || typeof value === "string") {
    return value;
  }
  throw new HttpError(400, "INVALID_QUERY", `Tham số ${key} chỉ nhận một giá trị.`);
}

export function parseLocationSearch(query: Request["query"]): string {
  if (Object.keys(query).some((key) => key !== "q")) {
    throw new HttpError(400, "INVALID_QUERY", "Tham số tìm địa điểm không được hỗ trợ.");
  }

  const value = (readQueryValue(query, "q") ?? "").trim();
  if (value.length > 160 || /[\p{Cc}]/u.test(value)) {
    throw new HttpError(400, "INVALID_QUERY", "Địa điểm tìm kiếm phải nằm trên một dòng và tối đa 160 ký tự.");
  }
  return value;
}

export function parseNearbyPoint(body: unknown): Point & { onlyRentable?: boolean } {
  if (!isPoint(body) || Object.keys(body).some((key) => !["latitude", "longitude", "onlyRentable"].includes(key))) {
    throw new HttpError(400, "INVALID_COORDINATES", "Tọa độ phải gồm vĩ độ từ -90 đến 90 và kinh độ từ -180 đến 180.");
  }
  const onlyRentable = "onlyRentable" in body ? body.onlyRentable : undefined;
  if (onlyRentable !== undefined && typeof onlyRentable !== "boolean") {
    throw new HttpError(400, "INVALID_INPUT", "Bộ lọc Hub có xe thuê được phải là giá trị đúng hoặc sai.");
  }
  return { latitude: body.latitude, longitude: body.longitude, onlyRentable };
}

function readEnum<Value extends string>(value: string | undefined, values: readonly Value[], key: string) {
  if (value === undefined) {
    return undefined;
  }
  const result = values.find((candidate) => candidate === value);
  if (result === undefined) {
    throw new HttpError(400, "INVALID_QUERY", `Tham số ${key} không hợp lệ.`);
  }
  return result;
}

function readMinBattery(value: string | undefined): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!/^\d+$/.test(value) || Number(value) > 100) {
    throw new HttpError(400, "INVALID_QUERY", "Mức pin tối thiểu phải là số nguyên từ 0 đến 100.");
  }
  return Number(value);
}

export function parseVehicleFilters(query: Request["query"]): VehicleFilters {
  for (const key of Object.keys(query)) {
    if (!allowedVehicleParameters.has(key)) {
      throw new HttpError(400, "INVALID_QUERY", "Tham số lọc phương tiện không được hỗ trợ.");
    }
  }

  const hub = readQueryValue(query, "hub");
  if (hub !== undefined && !isHubSlug(hub)) {
    throw new HttpError(400, "INVALID_QUERY", "Mã Hub dùng để lọc phương tiện không hợp lệ.");
  }

  return {
    hub,
    type: readEnum(readQueryValue(query, "type"), Object.values(VehicleType), "type"),
    minBattery: readMinBattery(readQueryValue(query, "minBattery")),
    status: readEnum(readQueryValue(query, "status"), Object.values(VehicleStatus), "status"),
  };
}
