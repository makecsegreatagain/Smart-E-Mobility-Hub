import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/domain/password.js";

const password = randomBytes(18).toString("hex");
const member = { email: "student@example.test", displayName: "Sinh viên", role: "USER" } as const;
const operator = { email: "operator@example.test", displayName: "Điều phối viên", role: "OPERATOR" } as const;
const csrf = { "X-CSRF-Protection": "1" };
const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));

let databaseUrl: string;
let temporaryDirectory: string | undefined;
let prisma: PrismaClient;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  temporaryDirectory = await mkdtemp(join(tmpdir(), "emobility-account-api-"));
  databaseUrl = `file:${join(temporaryDirectory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: databaseUrl } });

  prisma = new PrismaClient({ datasourceUrl: databaseUrl });
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { ...member, passwordHash },
    { ...operator, passwordHash },
    { email: "phase-one@example.test", displayName: "Hồ sơ cũ", role: "USER" },
  ] });
  await prisma.hub.create({ data: {
    slug: "metro-dhqg",
    name: "Ga Metro ĐHQG",
    address: "Khu đô thị ĐHQG-HCM",
    latitude: 10.867,
    longitude: 106.804,
    kind: "METRO",
  } });
  app = createApp(prisma);
}, 30_000);

afterAll(async () => {
  await prisma?.$disconnect();
  if (temporaryDirectory) await rm(temporaryDirectory, { recursive: true, force: true });
});

function login(email: string = member.email, application = app) {
  return request(application).post("/api/auth/login").set(csrf).send({ email, password }).expect(200);
}

function sessionCookie(response: Awaited<ReturnType<typeof login>>) {
  const header = response.headers["set-cookie"] as string[];
  expect(header[0]).toMatch(/^emobility_session=/);
  return { header: header[0], cookie: header[0].split(";", 1)[0] };
}

describe("Account API", () => {
  it("registers a User with a normalized email, stores only a password hash and asks the User to sign in", async () => {
    const response = await request(app).post("/api/auth/register").set(csrf).send({
      email: "  New.Student@EXAMPLE.Test ",
      displayName: "  Sinh viên mới  ",
      password,
    }).expect(201);

    expect(response.body).toEqual({ data: {
      id: expect.any(String), email: "new.student@example.test", displayName: "Sinh viên mới", role: "USER",
    } });
    expect(response.get("Set-Cookie")).toBeUndefined();
    const stored = await prisma.user.findUniqueOrThrow({ where: { id: response.body.data.id } });
    expect(stored.passwordHash).toMatch(/^scrypt\$/);
    expect(stored.passwordHash).not.toBe(password);
    await login(stored.email);
  });

  it("rejects duplicate email addresses regardless of letter case", async () => {
    const { body } = await request(app).post("/api/auth/register").set(csrf).send({
      email: "STUDENT@example.test", displayName: "Người mới", password,
    }).expect(409);
    expect(body.error.code).toBe("EMAIL_ALREADY_EXISTS");
  });

  it.each([
    { email: "not-an-email", password },
    { email: "valid@example.test", password: "short" },
    { email: "valid@example.test", password: 12345678 },
    { email: "valid@example.test", password: "a".repeat(129) },
  ])("rejects invalid email or password on registration and sign-in", async (credentials) => {
    await request(app).post("/api/auth/register").set(csrf).send({ ...credentials, displayName: "Tên" }).expect(400);
    await request(app).post("/api/auth/login").set(csrf).send(credentials).expect(400);
  });

  it("rejects role or identity fields during self-registration", async () => {
    const { body } = await request(app).post("/api/auth/register").set(csrf).send({
      email: "escalation@example.test", displayName: "User", password, role: "OPERATOR",
    }).expect(400);
    expect(body.error.code).toBe("INVALID_INPUT");
    expect(await prisma.user.findUnique({ where: { email: "escalation@example.test" } })).toBeNull();
  });

  it("authenticates via a host-only HttpOnly cookie and keeps only the token digest in SQLite", async () => {
    const response = await login("  STUDENT@example.test ");
    const { header, cookie } = sessionCookie(response);
    expect(response.body).toEqual({ data: { id: expect.any(String), ...member } });
    expect(response.get("Cache-Control")).toBe("no-store");
    expect(header).toContain("HttpOnly");
    expect(header).toContain("SameSite=Lax");
    expect(header).toContain("Path=/");
    expect(header).not.toMatch(/; Domain=/i);

    const token = cookie.slice(cookie.indexOf("=") + 1);
    const digest = createHash("sha256").update(token).digest("hex");
    const session = await prisma.session.findUnique({ where: { tokenHash: digest } });
    expect(session).toMatchObject({ userId: response.body.data.id });
    expect(session?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(await prisma.session.findUnique({ where: { tokenHash: token } })).toBeNull();
  });

  it("sets Secure on the session cookie when HTTPS cookies are configured", async () => {
    vi.stubEnv("SESSION_COOKIE_SECURE", "true");
    try {
      const response = await login(member.email, createApp(prisma));
      expect(sessionCookie(response).header).toMatch(/; Secure(?:;|$)/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("uses the same credential error for a wrong password, unknown email and a pre-existing uncredentialed row", async () => {
    const results = await Promise.all([
      request(app).post("/api/auth/login").set(csrf).send({ email: member.email, password: `${password}!` }).expect(401),
      request(app).post("/api/auth/login").set(csrf).send({ email: "unknown@example.test", password }).expect(401),
      request(app).post("/api/auth/login").set(csrf).send({ email: "phase-one@example.test", password }).expect(401),
    ]);
    for (const response of results) {
      expect(response.body).toEqual(results[0].body);
      expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
      expect(response.get("Set-Cookie")).toBeUndefined();
    }
  });

  it("checks a session on each new request, including a refresh or a restarted application", async () => {
    const { cookie } = sessionCookie(await login());
    const restarted = new PrismaClient({ datasourceUrl: databaseUrl });
    try {
      const first = await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
      const refreshed = await request(createApp(restarted)).get("/api/auth/me").set("Cookie", cookie).expect(200);
      expect(refreshed.body).toEqual(first.body);
      expect(refreshed.body.data).toEqual({ id: expect.any(String), ...member });
      expect(refreshed.get("Cache-Control")).toBe("no-store");
    } finally {
      await restarted.$disconnect();
    }
  });

  it("rejects absent or expired sessions on private APIs", async () => {
    await request(app).get("/api/auth/me").expect(401);
    await request(app).get("/api/operator/hubs").expect(401);
    await request(app).patch("/api/auth/me").set(csrf).send({ displayName: "Alice" }).expect(401);

    const response = await login();
    const { cookie } = sessionCookie(response);
    await prisma.session.updateMany({ where: { userId: response.body.data.id }, data: { expiresAt: new Date(0) } });
    await request(app).get("/api/auth/me").set("Cookie", cookie).expect(401);
  });

  it("prevents User access to the operator API and allows an assigned Operator", async () => {
    const userSession = sessionCookie(await login()).cookie;
    const { body } = await request(app).get("/api/operator/hubs").set("Cookie", userSession).expect(403);
    expect(body.error.code).toBe("FORBIDDEN");

    const operatorLogin = await login(operator.email);
    expect(operatorLogin.body.data.role).toBe("OPERATOR");
    const response = await request(app).get("/api/operator/hubs")
      .set("Cookie", sessionCookie(operatorLogin).cookie).expect(200);
    expect(response.body.data).toEqual([expect.objectContaining({ slug: "metro-dhqg" })]);
    expect(response.get("Cache-Control")).toBe("no-store");
    await request(app).get("/api/hubs").expect(200);
  });

  it("requires an Operator session at every protected API entry point", async () => {
    const { cookie } = sessionCookie(await login());
    const scopes = ["overview", "statistics", "hubs", "resources", "incidents", "tariffs",
      "transfers", "charging", "notices", "simulation/config"];
    for (const scope of scopes) {
      const endpoint = `/api/operator/${scope}`;
      await request(app).get(endpoint).expect(401);
      const denied = await request(app).get(endpoint).set("Cookie", cookie).expect(403);
      expect(denied.body.error.code).toBe("FORBIDDEN");
    }
    await request(app).patch("/api/operator/hubs/metro-dhqg/services/rental")
      .set(csrf).set("Cookie", cookie).send({ status: "SUSPENDED", expectedVersion: 1 }).expect(403);
    await request(app).post("/api/operator/tariffs")
      .set(csrf).set("Cookie", cookie).send({ service: "RENTAL", amountVnd: 1, expectedVersion: 1 }).expect(403);
  });

  it("updates only the current account's permitted display name", async () => {
    const { cookie } = sessionCookie(await login());
    const response = await request(app).patch("/api/auth/me").set(csrf).set("Cookie", cookie)
      .send({ displayName: "  Sinh viên cập nhật  " }).expect(200);
    expect(response.body.data).toEqual({ id: expect.any(String), ...member, displayName: "Sinh viên cập nhật" });
    const refreshed = await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
    expect(refreshed.body).toEqual(response.body);
  });

  it.each([
    { displayName: "  " },
    { displayName: "a".repeat(81) },
    { displayName: "Tên", role: "OPERATOR" },
    { displayName: "Tên", email: "another@example.test" },
    { displayName: "Tên", passwordHash: "invalid" },
  ])("rejects invalid or non-editable profile fields", async (input) => {
    const { cookie } = sessionCookie(await login());
    const previous = await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
    await request(app).patch("/api/auth/me").set(csrf).set("Cookie", cookie).send(input).expect(400);
    const latest = await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
    expect(latest.body).toEqual(previous.body);
  });

  it("rejects state changes without the CSRF header or initiated cross-site", async () => {
    await request(app).post("/api/auth/login").send({ email: member.email, password }).expect(403);
    await request(app).post("/api/auth/register").set(csrf).set("Sec-Fetch-Site", "cross-site")
      .send({ email: "cross-site@example.test", password, displayName: "Mẫu" }).expect(403);

    const { cookie } = sessionCookie(await login());
    await request(app).patch("/api/auth/me").set("Cookie", cookie).send({ displayName: "Mẫu" }).expect(403);
    await request(app).post("/api/auth/logout").set("Cookie", cookie).expect(403);
    await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
  });

  it("rejects malformed JSON without leaking request contents", async () => {
    const response = await request(app).post("/api/auth/login").set(csrf).type("json")
      .send('{"password":"sensitive-input"').expect(400);
    expect(response.text).not.toContain("sensitive-input");
  });

  it("replaces the presented session when signing in again", async () => {
    const first = sessionCookie(await login()).cookie;
    const second = await request(app).post("/api/auth/login").set(csrf).set("Cookie", first)
      .send({ email: member.email, password }).expect(200);
    const { cookie } = sessionCookie(second);
    expect(cookie).not.toBe(first);
    await request(app).get("/api/auth/me").set("Cookie", first).expect(401);
    await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
  });

  it("signs out by clearing the cookie and revoking the server-side session", async () => {
    const { cookie } = sessionCookie(await login());
    const response = await request(app).post("/api/auth/logout").set(csrf).set("Cookie", cookie).expect(204);
    expect(sessionCookie(response).header).toContain("Expires=");
    await request(app).get("/api/auth/me").set("Cookie", cookie).expect(401);
  });
});
