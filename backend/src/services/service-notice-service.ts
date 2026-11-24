import type { ServiceNoticeStatus } from "@prisma/client";
import { createHash } from "node:crypto";
import { HttpError } from "../http/errors.js";
import type { NoticeContent, ServiceNoticeRecord, ServiceNoticeRepository } from "../repositories/service-notice-repository.js";

function contentOf({ title, content, scope, targetUserId, targetHubId }: NoticeContent) {
  return { title, content, scope, targetUserId, targetHubId };
}

function fingerprint(content: NoticeContent) {
  return createHash("sha256").update(JSON.stringify(contentOf(content))).digest("hex");
}

function noticeView({ targetUser, targetHub, ...notice }: ServiceNoticeRecord) {
  const { id, status, version, createdAt, updatedAt, history } = notice;
  return {
    ...contentOf(notice), id, status, version, createdAt, updatedAt, history,
    targetName: targetUser?.displayName ?? targetHub?.name ?? null,
  };
}

function requireNotice(notice: ServiceNoticeRecord | null): ServiceNoticeRecord {
  if (!notice) throw new HttpError(404, "NOTICE_NOT_FOUND", "Không tìm thấy thông báo vận hành.");
  return notice;
}

function requireVersion(notice: ServiceNoticeRecord, expectedVersion: number) {
  if (notice.version !== expectedVersion) {
    throw new HttpError(409, "NOTICE_VERSION_CONFLICT", "Thông báo đã được cập nhật. Hãy tải lại trước khi lưu.");
  }
}

async function validateTarget(database: Pick<ServiceNoticeRepository, "findUser" | "findHub">, content: NoticeContent) {
  const valid = content.scope === "USER" ? content.targetUserId && await database.findUser(content.targetUserId)
    : content.scope === "HUB" ? content.targetHubId && await database.findHub(content.targetHubId)
      : true;
  if (!valid) {
    throw new HttpError(400, "NOTICE_TARGET_NOT_FOUND", "Chọn User hoặc Hub có trong danh sách.");
  }
}

export function createServiceNoticeService(repository: ServiceNoticeRepository) {
  return {
    async list(status?: ServiceNoticeStatus) {
      return (await repository.list(status)).map(noticeView);
    },
    async get(id: string) {
      return noticeView(requireNotice(await repository.find(id)));
    },
    targets(scope: "USER" | "HUB") {
      return repository.targets(scope);
    },
    create(operatorId: string, key: string, content: NoticeContent) {
      const requestFingerprint = fingerprint(content);
      return repository.write({ operatorId }, async (database) => {
        const previous = await database.findByKey(operatorId, key);
        if (previous) {
          if (previous.requestFingerprint !== requestFingerprint) {
            throw new HttpError(409, "IDEMPOTENCY_KEY_REUSED", "Mã yêu cầu đã dùng cho một nội dung khác.");
          }
          return { created: false, notice: noticeView(previous) };
        }
        await validateTarget(database, content);
        return { created: true, notice: noticeView(await database.create(operatorId, content, key, requestFingerprint)) };
      });
    },
    update(operatorId: string, id: string, expectedVersion: number, content: NoticeContent) {
      return repository.write({ noticeId: id }, async (database) => {
        const notice = requireNotice(await database.find(id));
        if (fingerprint(notice) === fingerprint(content)) return noticeView(notice);
        requireVersion(notice, expectedVersion);
        if (notice.status === "WITHDRAWN") {
          throw new HttpError(409, "NOTICE_WITHDRAWN", "Thông báo đã thu hồi và không thể sửa.");
        }
        await validateTarget(database, content);
        return noticeView(await database.update(id, operatorId, content, notice.status, notice.version + 1));
      });
    },
    transition(operatorId: string, id: string, expectedVersion: number, status: "PUBLISHED" | "WITHDRAWN") {
      return repository.write({ noticeId: id }, async (database) => {
        const notice = requireNotice(await database.find(id));
        if (notice.status === status) return noticeView(notice);
        requireVersion(notice, expectedVersion);
        if (status === "PUBLISHED" ? notice.status !== "DRAFT" : notice.status !== "PUBLISHED") {
          throw new HttpError(409, "NOTICE_STATUS_CONFLICT", "Thao tác không phù hợp với trạng thái hiện tại.");
        }
        const content = contentOf(notice);
        if (status === "PUBLISHED") await validateTarget(database, content);
        return noticeView(await database.update(id, operatorId, content, status, notice.version + 1));
      });
    },
  };
}

export type ServiceNoticeService = ReturnType<typeof createServiceNoticeService>;
