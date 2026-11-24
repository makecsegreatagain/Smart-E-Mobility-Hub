import { HttpError } from "./errors.js";

const localPartPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}$/;
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function readFields(body: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new HttpError(400, "INVALID_INPUT", "Thông tin tài khoản phải là một đối tượng JSON.");
  }
  if (Object.keys(body).some((field) => !allowed.includes(field))) {
    throw new HttpError(400, "INVALID_INPUT", "Yêu cầu chứa trường thông tin không được phép.");
  }
  return body as Record<string, unknown>;
}

export function parseEmail(value: unknown): string {
  const email = typeof value === "string" ? value.trim().toLowerCase() : "";
  const [local, domain, extra] = email.split("@");
  if (email.length > 254 || !local || !domain || extra !== undefined || !localPartPattern.test(local)
    || local.startsWith(".") || local.endsWith(".") || local.includes("..") || !domainPattern.test(domain)) {
    throw new HttpError(400, "INVALID_INPUT", "Địa chỉ email không hợp lệ.");
  }
  return email;
}

function parsePassword(value: unknown): string {
  if (typeof value !== "string" || value.length < 8 || value.length > 128) {
    throw new HttpError(400, "INVALID_INPUT", "Mật khẩu phải có từ 8 đến 128 ký tự.");
  }
  return value;
}

function parseDisplayName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (!name || name.length > 80 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new HttpError(400, "INVALID_INPUT", "Tên hiển thị phải có từ 1 đến 80 ký tự và nằm trên một dòng.");
  }
  return name;
}

export function parseRegistration(body: unknown) {
  const fields = readFields(body, ["email", "password", "displayName"]);
  return {
    email: parseEmail(fields.email),
    displayName: parseDisplayName(fields.displayName),
    password: parsePassword(fields.password),
  };
}

export function parseLogin(body: unknown) {
  const fields = readFields(body, ["email", "password"]);
  return { email: parseEmail(fields.email), password: parsePassword(fields.password) };
}

export function parseProfile(body: unknown) {
  const fields = readFields(body, ["displayName"]);
  return { displayName: parseDisplayName(fields.displayName) };
}
