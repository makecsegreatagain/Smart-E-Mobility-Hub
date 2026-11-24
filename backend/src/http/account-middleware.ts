import type { CookieOptions, Request, RequestHandler, Response } from "express";
import type { Role } from "@prisma/client";
import type { Account } from "../repositories/account-repository.js";
import type { AccountService } from "../services/account-service.js";
import { HttpError } from "./errors.js";

declare global {
  namespace Express {
    interface Locals {
      account?: Account;
    }
  }
}

export const sessionCookieName = "emobility_session";

export function sessionCookieOptions(request: Request, secureCookies: boolean): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: secureCookies || request.secure, path: "/" };
}

export function readSessionToken(request: Request): string | undefined {
  const prefix = `${sessionCookieName}=`;
  const cookies = request.headers.cookie?.split(";").map((part) => part.trim());
  const matches = cookies?.filter((cookie) => cookie.startsWith(prefix));
  const token = matches?.length === 1 ? matches[0].slice(prefix.length) : undefined;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : undefined;
}

function unauthenticated() {
  return new HttpError(401, "UNAUTHENTICATED", "Phiên đăng nhập đã hết hoặc bạn chưa đăng nhập.");
}

export function currentAccount(response: Response): Account {
  if (!response.locals.account) throw unauthenticated();
  return response.locals.account;
}

export function createRequireSession(service: AccountService): RequestHandler {
  return async (request, response, next) => {
    const token = readSessionToken(request);
    const account = token ? await service.findSessionAccount(token) : null;
    if (!account) throw unauthenticated();
    response.locals.account = account;
    next();
  };
}

export function requireRole(role: Role): RequestHandler {
  return (_request, response, next) => {
    if (currentAccount(response).role !== role) {
      throw new HttpError(403, "FORBIDDEN", "Tài khoản không có quyền truy cập tài nguyên này.");
    }
    next();
  };
}

export const noStore: RequestHandler = (_request, response, next) => {
  response.set("Cache-Control", "no-store");
  next();
};

export const protectMutation: RequestHandler = (request, _response, next) => {
  // Browser requests from another origin cannot set this header without a CORS grant.
  if (request.get("X-CSRF-Protection") !== "1" || request.get("Sec-Fetch-Site") === "cross-site") {
    throw new HttpError(403, "CSRF_FAILED", "Yêu cầu không vượt qua kiểm tra an toàn trình duyệt.");
  }
  next();
};

export const requireJson: RequestHandler = (request, _response, next) => {
  if (!request.is("application/json")) {
    throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Yêu cầu phải gửi dữ liệu JSON.");
  }
  next();
};

export function createCredentialRateLimit(): RequestHandler {
  const windowMs = 60_000;
  const buckets = new Map<string, { count: number; expiresAt: number }>();
  let nextCleanup = 0;

  return (request, response, next) => {
    const now = Date.now();
    if (now >= nextCleanup) {
      for (const [ip, bucket] of buckets) {
        if (bucket.expiresAt <= now) buckets.delete(ip);
      }
      nextCleanup = now + windowMs;
    }

    const ip = request.ip ?? request.socket.remoteAddress ?? "unknown";
    const existing = buckets.get(ip);
    const bucket = existing && existing.expiresAt > now ? existing : { count: 0, expiresAt: now + windowMs };
    if (bucket.count >= 40 || (!existing && buckets.size >= 1024)) {
      response.set("Retry-After", String(Math.ceil((bucket.expiresAt - now) / 1000)));
      throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Có quá nhiều yêu cầu. Vui lòng thử lại sau ít phút.");
    }

    bucket.count += 1;
    buckets.set(ip, bucket);
    next();
  };
}
