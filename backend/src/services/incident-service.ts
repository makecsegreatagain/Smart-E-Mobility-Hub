import type { IncidentCategory, IncidentResourceKind, IncidentStatus } from "@prisma/client";
import { createHash } from "node:crypto";
import { HttpError } from "../http/errors.js";
import {
  bookingLabel, equipmentLabel, reservationLabel, type IncidentRecord, type IncidentRepository,
} from "../repositories/incident-repository.js";

interface IncidentInput {
  resourceKind: IncidentResourceKind;
  resourceId: string;
  description: string;
}

interface OperatorFilters {
  status?: IncidentStatus;
  resourceKind?: IncidentResourceKind;
  category?: IncidentCategory;
}

interface OperatorUpdate {
  expectedVersion: number;
  status?: IncidentStatus;
  category?: IncidentCategory | null;
  note?: string;
  resolution?: string;
}

const resourceFields = {
  VEHICLE: "vehicleId",
  HUB: "hubId",
  PARKING_BAY: "parkingBayId",
  CHARGER: "chargerId",
  BOOKING: "bookingId",
  RESERVATION: "reservationId",
} as const satisfies Record<IncidentResourceKind, string>;

const nextStatus = { OPEN: "IN_PROGRESS", IN_PROGRESS: "RESOLVED", RESOLVED: null } satisfies Record<IncidentStatus, IncidentStatus | null>;

const notificationText = {
  OPEN: {
    title: "Đã ghi nhận báo cáo sự cố",
    summary: "Báo cáo của bạn đã được tiếp nhận.",
    body: "Báo cáo của bạn đã được tiếp nhận. Bạn có thể mở chi tiết sự cố để theo dõi tiến độ xử lý.",
  },
  IN_PROGRESS: {
    title: "Sự cố đang được xử lý",
    summary: "Operator đã bắt đầu xử lý báo cáo của bạn.",
    body: "Operator đã bắt đầu xử lý báo cáo của bạn. Mở chi tiết sự cố để xem tiến độ được ghi nhận.",
  },
  RESOLVED: {
    title: "Sự cố đã có kết quả",
    summary: "Operator đã ghi nhận kết quả xử lý.",
    body: "Operator đã ghi nhận kết quả xử lý báo cáo của bạn. Mở chi tiết sự cố để xem kết quả.",
  },
} satisfies Record<IncidentStatus, { title: string; summary: string; body: string }>;

function resourceView(incident: IncidentRecord) {
  const kind = incident.resourceKind;
  const equipment = kind === "VEHICLE" ? incident.vehicle : kind === "CHARGER" ? incident.charger : incident.parkingBay;
  if (equipment && (kind === "VEHICLE" || kind === "PARKING_BAY" || kind === "CHARGER")) {
    return { kind, id: equipment.id, label: equipmentLabel(equipment) };
  }
  if (kind === "HUB" && incident.hub) return { kind, id: incident.hub.id, label: incident.hub.name };
  if (kind === "BOOKING" && incident.booking) return { kind, id: incident.booking.id, label: bookingLabel(incident.booking) };
  if (kind === "RESERVATION" && incident.reservation) {
    return { kind, id: incident.reservation.id, label: reservationLabel(incident.reservation) };
  }
  throw new Error("Incident has no matching resource.");
}

function incidentView(incident: IncidentRecord, operator = false) {
  const { id, description, status, category, resolution, version, createdAt, updatedAt, updates, reporter } = incident;
  return {
    id, description, status, category, resolution, version, createdAt, updatedAt, resource: resourceView(incident), history: updates,
    ...(operator ? { reporter } : {}),
  };
}

function requireIncident(incident: IncidentRecord | null): IncidentRecord {
  if (!incident) throw new HttpError(404, "INCIDENT_NOT_FOUND", "Không tìm thấy báo cáo sự cố.");
  return incident;
}

function fingerprint(fields: readonly unknown[]) {
  return createHash("sha256").update(JSON.stringify(fields)).digest("hex");
}

function assertReplay(previous: string | null, request: string) {
  if (previous !== request) {
    throw new HttpError(409, "IDEMPOTENCY_KEY_REUSED", "Mã yêu cầu đã được dùng với nội dung khác.");
  }
}

function notification(incident: IncidentRecord) {
  const entry = incident.updates.at(-1);
  if (!entry) throw new Error("Incident has no recorded progress.");
  return {
    userId: incident.reporter.id,
    topic: "INCIDENT" as const,
    eventKey: `incident:${incident.id}:${entry.id}`,
    referenceId: incident.id,
    ...notificationText[incident.status],
    href: `/user/incidents/${encodeURIComponent(incident.id)}`,
  };
}

export function createIncidentService(repository: IncidentRepository) {
  return {
    listResources(reporterId: string, resourceKind: IncidentResourceKind, hubId?: string) {
      return repository.listResources(reporterId, resourceKind, hubId);
    },
    async listOwned(reporterId: string) {
      return (await repository.list({ reporterId })).map((incident) => incidentView(incident));
    },
    async getOwned(reporterId: string, id: string) {
      return incidentView(requireIncident(await repository.find(id, reporterId)));
    },
    async listForOperator(filters: OperatorFilters) {
      return (await repository.list(filters)).map((incident) => incidentView(incident, true));
    },
    async getForOperator(id: string) {
      return incidentView(requireIncident(await repository.find(id)), true);
    },
    create(reporterId: string, key: string, input: IncidentInput) {
      const requestFingerprint = fingerprint([input.resourceKind, input.resourceId, input.description]);
      return repository.write({ reporterId }, async (database) => {
        const replay = await database.findReportReplay(reporterId, key);
        if (replay) {
          assertReplay(replay.requestFingerprint, requestFingerprint);
          return { created: false, incident: incidentView(replay) };
        }
        const resources = await database.listResources(reporterId, input.resourceKind, undefined, input.resourceId);
        if (!resources.length) {
          throw new HttpError(404, "INCIDENT_RESOURCE_NOT_FOUND", "Không tìm thấy tài nguyên hợp lệ cho báo cáo này.");
        }
        const saved = await database.create({
          reporterId, description: input.description, resourceKind: input.resourceKind,
          [resourceFields[input.resourceKind]]: input.resourceId,
          idempotencyKey: key, requestFingerprint,
        });
        await database.notify(notification(saved));
        return { created: true, incident: incidentView(saved) };
      });
    },
    update(operatorId: string, incidentId: string, key: string, input: OperatorUpdate) {
      // The explicit null category means "unclassified", which differs from leaving it unchanged.
      const requestFingerprint = fingerprint([
        input.expectedVersion, input.status, input.category === undefined ? [] : [input.category], input.note, input.resolution,
      ]);
      return repository.write({ incidentId }, async (database) => {
        const incident = requireIncident(await database.find(incidentId));
        const replay = await database.findUpdateReplay(incidentId, operatorId, key);
        if (replay) {
          assertReplay(replay.requestFingerprint, requestFingerprint);
          return incidentView(incident, true);
        }
        if (input.expectedVersion !== incident.version) {
          throw new HttpError(409, "INCIDENT_VERSION_CONFLICT", "Sự cố đã được cập nhật. Hãy tải lại chi tiết rồi thử lại.");
        }
        const status = input.status ?? incident.status;
        const category = input.category === undefined ? incident.category : input.category;
        const resolution = input.resolution ?? incident.resolution;
        const latestNote = incident.updates.reduce<string | null>((note, entry) => entry.note ?? note, null);
        const note = input.note !== undefined && input.note !== latestNote ? input.note : null;
        const changedOutcome = status !== incident.status || resolution !== incident.resolution;
        if (!changedOutcome && category === incident.category && note === null) return incidentView(incident, true);

        if (incident.status === "RESOLVED" || (status !== incident.status && status !== nextStatus[incident.status])) {
          throw new HttpError(409, "INCIDENT_STATUS_CONFLICT", "Không thể thực hiện cập nhật này ở trạng thái hiện tại.");
        }
        if ((status === "RESOLVED") !== (resolution !== null)) {
          throw new HttpError(400, "INVALID_INCIDENT_RESOLUTION", "Chỉ nhập kết quả xử lý khi chuyển sự cố sang đã giải quyết.");
        }
        const saved = await database.update(incidentId, { status, category, resolution }, {
          version: incident.version + 1, status, category, note, resolution, operatorId, idempotencyKey: key, requestFingerprint,
        });
        if (changedOutcome) await database.notify(notification(saved));
        return incidentView(saved, true);
      });
    },
  };
}

export type IncidentService = ReturnType<typeof createIncidentService>;
