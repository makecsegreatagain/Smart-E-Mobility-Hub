import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { hashPassword } from "../src/domain/password.js";

const csrf = { "X-CSRF-Protection": "1" };
const base = "/api/operator/notices";
const migrationScript = fileURLToPath(new URL("../scripts/migrate.mjs", import.meta.url));
const input = {
  title: "Kiểm tra điểm sạc",
  content: "Kiểm tra thiết bị trong buổi sáng.\nXem lại lịch vận hành trước khi xử lý.",
  scope: "HUB",
  targetHubId: "metro",
};

let directory: string | undefined;
let prisma: PrismaClient;
let peerPrisma: PrismaClient;
let app: ReturnType<typeof createApp>;
let peerApp: ReturnType<typeof createApp>;
let operator: string;
let otherOperator: string;
let user: string;

function create(body: object = input, key = randomUUID(), cookie = operator, application = app) {
  return request(application).post(base).set(csrf).set("Cookie", cookie).set("Idempotency-Key", key).send(body);
}

function update(id: string, body: object, cookie = operator, application = app) {
  return request(application).patch(`${base}/${id}`).set(csrf).set("Cookie", cookie).send(body);
}

function transition(id: string, action: "publish" | "withdraw", expectedVersion: number, cookie = operator) {
  return request(app).post(`${base}/${id}/${action}`).set(csrf).set("Cookie", cookie).send({ expectedVersion });
}

function get(path = "", cookie = operator) {
  return request(app).get(`${base}${path}`).set("Cookie", cookie);
}

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "emobility-notices-"));
  const url = `file:${join(directory, "test.db")}`;
  execFileSync(process.execPath, [migrationScript], { env: { ...process.env, DATABASE_URL: url } });
  prisma = new PrismaClient({ datasourceUrl: url });
  peerPrisma = new PrismaClient({ datasourceUrl: url });
  app = createApp(prisma);
  peerApp = createApp(peerPrisma);
  const password = randomBytes(18).toString("hex");
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: [
    { id: "operator", email: "operator@example.test", role: "OPERATOR", displayName: "Operator", passwordHash },
    { id: "other-op", email: "other-op@example.test", role: "OPERATOR", displayName: "Other Operator", passwordHash },
    { id: "member", email: "member@example.test", role: "USER", displayName: "Member", passwordHash },
  ] });
  await prisma.hub.create({ data: {
    id: "metro", slug: "metro", name: "Ga Metro ĐHQG", address: "ĐHQG-HCM",
    kind: "METRO", latitude: 10.87, longitude: 106.8,
  } });
  [operator, otherOperator, user] = await Promise.all(["operator", "other-op", "member"].map(async (account) => {
    const response = await request(app).post("/api/auth/login").set(csrf).send({ email: `${account}@example.test`, password }).expect(200);
    return (response.headers["set-cookie"] as string[])[0].split(";", 1)[0];
  }));
}, 30_000);

beforeEach(async () => {
  await prisma.serviceNotice.deleteMany();
  await prisma.notification.deleteMany();
});

afterAll(async () => {
  await Promise.all([prisma?.$disconnect(), peerPrisma?.$disconnect()]);
  if (directory) await rm(directory, { recursive: true, force: true });
});

describe("Operator Service Notices", () => {
  it("requires Operator privileges and CSRF and leaves the User inbox private", async () => {
    await get("", "").expect(401);
    await get("", user).expect(403);
    await get("/targets?scope=USER", user).expect(403);
    await create(input, randomUUID(), user).expect(403);
    await request(app).post(base).set("Cookie", operator).send(input).expect(403);
    await request(app).get("/api/notices").set("Cookie", user).expect(404);
    expect((await request(app).get("/api/notifications").set("Cookie", user).expect(200)).body.data).toEqual([]);
  });

  it("checks complete content, rejects incompatible scopes, and validates real targets", async () => {
    await create({ ...input, title: " " }).expect(400);
    await create({ ...input, content: "" }).expect(400);
    await create({ ...input, scope: "ALL_USERS" }).expect(400);
    await create({ ...input, targetHubId: "missing" }).expect(400);
    await create({ title: input.title, content: input.content, scope: "USER", targetUserId: "operator" }).expect(400);
    const scopedUsers = (await get("/targets?scope=USER").expect(200)).body.data;
    expect(scopedUsers).toEqual([{ id: "member", name: "Member" }]);
    const scopedHubs = (await get("/targets?scope=HUB").expect(200)).body.data;
    expect(scopedHubs).toEqual([{ id: "metro", name: "Ga Metro ĐHQG" }]);
    await get("/targets?scope=ALL_USERS").expect(400);
    expect(await prisma.serviceNotice.count()).toBe(0);
  });

  it("records one draft and initial history on concurrent retries", async () => {
    const key = randomUUID();
    const results = await Promise.all([create(input, key), create(input, key, operator, peerApp)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 201]);
    const { id } = results[0].body.data;
    expect(results[1].body.data.id).toBe(id);
    expect((await get(`/${id}`).expect(200)).body.data).toMatchObject({
      ...input, targetName: "Ga Metro ĐHQG", status: "DRAFT", version: 1,
      history: [{ status: "DRAFT", version: 1 }],
    });
    await create({ ...input, title: "Nội dung khác" }, key).expect(409);
    expect(await prisma.serviceNoticeHistory.count()).toBe(1);
  });

  it("publishes, edits and withdraws a notice without sending any Personal Notification", async () => {
    const { id } = (await create().expect(201)).body.data;
    await transition(id, "withdraw", 1).expect(409);
    await transition(id, "publish", 1).expect(200);
    await transition(id, "publish", 1).expect(200);
    const edited = (await update(id, {
      title: "Kiểm tra điểm sạc, bản cập nhật", content: input.content, scope: "USER", targetUserId: "member", expectedVersion: 2,
    }, otherOperator).expect(200)).body.data;
    expect(edited).toMatchObject({ status: "PUBLISHED", version: 3, targetName: "Member" });
    const withdrawn = (await transition(id, "withdraw", 3).expect(200)).body.data;
    expect(withdrawn.status).toBe("WITHDRAWN");
    expect(withdrawn.history.map(({ version, status }: { version: number; status: string }) => ({ version, status }))).toEqual([
      { version: 1, status: "DRAFT" }, { version: 2, status: "PUBLISHED" },
      { version: 3, status: "PUBLISHED" }, { version: 4, status: "WITHDRAWN" },
    ]);
    await transition(id, "withdraw", 3).expect(200);
    await transition(id, "publish", 4).expect(409);
    await update(id, { ...input, expectedVersion: 4 }).expect(409);
    expect((await get("?status=PUBLISHED").expect(200)).body.data).toEqual([]);
    expect((await get("?status=WITHDRAWN").expect(200)).body.data).toHaveLength(1);
    expect(await prisma.notification.count()).toBe(0);
    expect((await request(app).get("/api/notifications").set("Cookie", user).expect(200)).body.data).toEqual([]);
  });

  it("rejects stale edits from competing sessions and preserves the new content", async () => {
    const id = (await create({ title: input.title, content: input.content, scope: "ALL_USERS" }).expect(201)).body.data.id;
    const first = { ...input, title: "Phương án đầu", expectedVersion: 1 };
    const second = { ...input, title: "Phương án sau", expectedVersion: 1 };
    const responses = await Promise.all([update(id, first), update(id, second, otherOperator, peerApp)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const latest = (await get(`/${id}`).expect(200)).body.data;
    expect(latest.history).toHaveLength(2);
    expect(latest.version).toBe(2);
    expect(latest.title).toBe(responses.find(({ status }) => status === 200)?.body.data.title);
  });

  it("rolls back publication and revision when writing status history fails", async () => {
    const id = (await create().expect(201)).body.data.id;
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    await prisma.$executeRawUnsafe(`CREATE TRIGGER fail_notice_history BEFORE INSERT ON ServiceNoticeHistory
      WHEN NEW.status = 'PUBLISHED' BEGIN SELECT RAISE(ABORT, 'notice history unavailable'); END`);
    try {
      await transition(id, "publish", 1).expect(500);
      expect((await get(`/${id}`).expect(200)).body.data).toMatchObject({ version: 1, status: "DRAFT" });
      expect(await prisma.serviceNoticeHistory.count()).toBe(1);
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER fail_notice_history");
      errors.mockRestore();
    }
    await transition(id, "publish", 1).expect(200);
  });
});
