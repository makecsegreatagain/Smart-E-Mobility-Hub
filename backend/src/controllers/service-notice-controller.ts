import type { RequestHandler } from "express";
import { currentAccount } from "../http/account-middleware.js";
import { parseResourceId } from "../http/booking-validation.js";
import {
  parseNoticeInput, parseNoticeKey, parseNoticeStatus, parseNoticeTargets, parseNoticeTransition, parseNoticeUpdate,
} from "../http/service-notice-validation.js";
import type { ServiceNoticeService } from "../services/service-notice-service.js";

export function createServiceNoticeController(service: ServiceNoticeService) {
  const list: RequestHandler = async (request, response) => {
    response.json({ data: await service.list(parseNoticeStatus(request.query)) });
  };
  const targets: RequestHandler = async (request, response) => {
    response.json({ data: await service.targets(parseNoticeTargets(request.query)) });
  };
  const get: RequestHandler = async (request, response) => {
    response.json({ data: await service.get(parseResourceId(request.params.id, "Mã thông báo")) });
  };
  const create: RequestHandler = async (request, response) => {
    const result = await service.create(currentAccount(response).id, parseNoticeKey(request.get("Idempotency-Key")), parseNoticeInput(request.body));
    if (result.created) response.location(`/api/operator/notices/${result.notice.id}`);
    response.status(result.created ? 201 : 200).json({ data: result.notice });
  };
  const update: RequestHandler = async (request, response) => {
    const { content, expectedVersion } = parseNoticeUpdate(request.body);
    response.json({ data: await service.update(currentAccount(response).id, parseResourceId(request.params.id, "Mã thông báo"), expectedVersion, content) });
  };
  function transition(status: "PUBLISHED" | "WITHDRAWN"): RequestHandler {
    return async (request, response) => {
      const id = parseResourceId(request.params.id, "Mã thông báo");
      response.json({ data: await service.transition(currentAccount(response).id, id, parseNoticeTransition(request.body), status) });
    };
  }
  return { list, targets, get, create, update, publish: transition("PUBLISHED"), withdraw: transition("WITHDRAWN") };
}
