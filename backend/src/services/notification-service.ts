import { HttpError } from "../http/errors.js";
import type { NotificationRepository } from "../repositories/notification-repository.js";

export function createNotificationService(repository: NotificationRepository) {
  return {
    list: repository.list,
    async get(userId: string, id: string) {
      const notification = await repository.findOwned(userId, id);
      if (!notification) {
        throw new HttpError(404, "NOTIFICATION_NOT_FOUND", "Không tìm thấy thông báo trong hộp thư của bạn.");
      }
      return notification;
    },
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
