import { NotificationTopic } from "@prisma/client";
import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseResourceId } from "../http/booking-validation.js";
import { HttpError } from "../http/errors.js";
import type { NotificationService } from "../services/notification-service.js";

export function createNotificationController(service: NotificationService) {
  const list: RequestHandler = async (request, response) => {
    const filter = request.query.topic;
    const topic = Object.values(NotificationTopic).find((candidate) => candidate === filter);
    if (filter !== undefined && !topic) {
      throw new HttpError(400, "INVALID_INPUT", "Chọn chủ đề thông báo hợp lệ.");
    }
    response.json({ data: await service.list(currentAccount(response).id, topic) });
  };
  const get: RequestHandler = async (request, response) => {
    const id = parseResourceId(request.params.id, "Mã thông báo");
    response.json({ data: await service.get(currentAccount(response).id, id) });
  };

  return { list, get };
}
