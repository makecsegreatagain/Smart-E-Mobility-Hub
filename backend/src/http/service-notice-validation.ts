import { ServiceNoticeScope, ServiceNoticeStatus } from "@prisma/client";
import { parseResourceId, reservationFields } from "./booking-validation.js";
import { HttpError } from "./errors.js";

function invalid(message: string): never {
  throw new HttpError(400, "INVALID_NOTICE_INPUT", message);
}

function readText(value: unknown, label: string, limit: number, multiline = false) {
  if (typeof value !== "string") return invalid(`${label} không hợp lệ.`);
  const normalized = value.replace(/\r\n?/g, "\n").trim();
  if (!normalized || normalized.length > limit || /[\p{Cc}]/u.test(multiline ? normalized.replace(/[\n\t]/g, "") : normalized)) {
    return invalid(`${label} phải có từ 1 đến ${limit} ký tự hợp lệ.`);
  }
  return normalized;
}

export function parseNoticeKey(value: string | undefined) {
  if (!value || !/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}$/.test(value)) {
    return invalid("Yêu cầu lưu bản nháp cần Idempotency-Key hợp lệ.");
  }
  return value;
}

function parseNoticeVersion(value: unknown) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 2_147_483_647) {
    return invalid("Phiên bản thông báo không hợp lệ.");
  }
  return value;
}

export function parseNoticeStatus(query: unknown) {
  const { status } = reservationFields(query, ["status"]);
  if (status === undefined) return;
  return Object.values(ServiceNoticeStatus).find((candidate) => candidate === status) ?? invalid("Trạng thái thông báo không hợp lệ.");
}

export function parseNoticeTargets(query: unknown) {
  const { scope } = reservationFields(query, ["scope"]);
  if (scope !== "USER" && scope !== "HUB") return invalid("Chọn phạm vi User hoặc Hub.");
  return scope;
}

const contentFields = ["title", "content", "scope", "targetUserId", "targetHubId"];

function contentFromFields(data: Record<string, unknown>) {
  const scope = Object.values(ServiceNoticeScope).find((candidate) => candidate === data.scope);
  if (!scope) return invalid("Phạm vi áp dụng không hợp lệ.");
  if ((scope !== "USER" && data.targetUserId != null) || (scope !== "HUB" && data.targetHubId != null)) {
    return invalid("Đối tượng phải khớp với phạm vi áp dụng.");
  }
  return {
    title: readText(data.title, "Tiêu đề", 120),
    content: readText(data.content, "Nội dung", 3000, true),
    scope,
    targetUserId: scope === "USER" ? parseResourceId(data.targetUserId, "Mã User") : null,
    targetHubId: scope === "HUB" ? parseResourceId(data.targetHubId, "Mã Hub") : null,
  };
}

export function parseNoticeInput(body: unknown) {
  return contentFromFields(reservationFields(body, contentFields));
}

export function parseNoticeUpdate(body: unknown) {
  const fields = reservationFields(body, [...contentFields, "expectedVersion"]);
  return { content: contentFromFields(fields), expectedVersion: parseNoticeVersion(fields.expectedVersion) };
}

export function parseNoticeTransition(body: unknown) {
  return parseNoticeVersion(reservationFields(body, ["expectedVersion"]).expectedVersion);
}
