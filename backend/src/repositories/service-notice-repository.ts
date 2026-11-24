import type { Prisma, PrismaClient, ServiceNoticeScope, ServiceNoticeStatus } from "@prisma/client";
import { withSqliteWriter } from "./sqlite-writer.js";

const revisionFields = {
  version: true, status: true, title: true, content: true, scope: true, targetUserId: true, targetHubId: true, createdAt: true,
} satisfies Prisma.ServiceNoticeHistorySelect;

const noticeFields = {
  ...revisionFields,
  id: true,
  updatedAt: true,
  targetUser: { select: { displayName: true } },
  targetHub: { select: { name: true } },
  history: { select: revisionFields, orderBy: { version: "asc" } },
} satisfies Prisma.ServiceNoticeSelect;

export type ServiceNoticeRecord = Prisma.ServiceNoticeGetPayload<{ select: typeof noticeFields }>;

export interface NoticeContent {
  title: string;
  content: string;
  scope: ServiceNoticeScope;
  targetUserId: string | null;
  targetHubId: string | null;
}

function noticeQueries(database: Prisma.TransactionClient) {
  return {
    list(status?: ServiceNoticeStatus) {
      return database.serviceNotice.findMany({
        where: { status },
        select: noticeFields,
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
      });
    },
    find(id: string) {
      return database.serviceNotice.findUnique({ where: { id }, select: noticeFields });
    },
    async targets(scope: "USER" | "HUB") {
      if (scope === "HUB") {
        return database.hub.findMany({ select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }] });
      }
      const users = await database.user.findMany({
        where: { role: "USER" }, select: { id: true, displayName: true }, orderBy: [{ displayName: "asc" }, { id: "asc" }],
      });
      return users.map(({ id, displayName }) => ({ id, name: displayName }));
    },
    findUser(id: string) {
      return database.user.findUnique({ where: { id, role: "USER" }, select: { id: true } });
    },
    findHub(id: string) {
      return database.hub.findUnique({ where: { id }, select: { id: true } });
    },
    findByKey(authorId: string, idempotencyKey: string) {
      return database.serviceNotice.findUnique({
        where: { authorId_idempotencyKey: { authorId, idempotencyKey } },
        select: { ...noticeFields, requestFingerprint: true },
      });
    },
    create(authorId: string, content: NoticeContent, idempotencyKey: string, requestFingerprint: string) {
      return database.serviceNotice.create({
        data: {
          authorId, ...content, idempotencyKey, requestFingerprint,
          history: { create: { ...content, operatorId: authorId, status: "DRAFT", version: 1 } },
        },
        select: noticeFields,
      });
    },
    update(id: string, operatorId: string, content: NoticeContent, status: ServiceNoticeStatus, version: number) {
      return database.serviceNotice.update({
        where: { id },
        data: {
          ...content, status, version,
          history: { create: { ...content, status, version, operatorId } },
        },
        select: noticeFields,
      });
    },
  };
}

export function createServiceNoticeRepository(prisma: PrismaClient) {
  return {
    ...noticeQueries(prisma),
    write<T>(target: { operatorId: string } | { noticeId: string }, work: (queries: ReturnType<typeof noticeQueries>) => Promise<T>) {
      return withSqliteWriter(
        prisma,
        (database) => "noticeId" in target
          ? database.$executeRaw`UPDATE "ServiceNotice" SET "version" = "version" WHERE "id" = ${target.noticeId}`
          : database.$executeRaw`UPDATE "User" SET "role" = "role" WHERE "id" = ${target.operatorId}`,
        (database) => work(noticeQueries(database)),
      );
    },
  };
}

export type ServiceNoticeRepository = ReturnType<typeof createServiceNoticeRepository>;
