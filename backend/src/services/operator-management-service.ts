import type { HubService, ServiceStatus } from "@prisma/client";
import { commitmentViews, lowBatteryThreshold, operatorAlerts, operatorHub, operatorResources, resourceBreakdown } from "../domain/operator-monitoring.js";
import { summarizeStatistics } from "../domain/operator-statistics.js";
import { HttpError } from "../http/errors.js";
import {
  resourceHubFilter, serviceStatusFields, type MonitoredKind, type OperatorManagementQueries, type OperatorManagementRepository,
} from "../repositories/operator-management-repository.js";

interface HubUpdate {
  expectedVersion: number;
  name?: string;
  address?: string;
}

interface ServiceUpdate {
  expectedVersion: number;
  status: ServiceStatus;
  reason?: string;
}

interface ResourceFilters {
  hubId?: string;
  kind?: MonitoredKind;
  status?: string;
}

interface ReportingPeriod {
  hubId?: string;
  startsAt: Date;
  endsAt: Date;
}

function requireHub<T>(hub: T | undefined | null): T {
  if (!hub) throw new HttpError(404, "HUB_NOT_FOUND", "Không tìm thấy Hub trong mạng lưới.");
  return hub;
}

function checkVersion(current: number, expected: number) {
  if (current !== expected) {
    throw new HttpError(409, "HUB_VERSION_CONFLICT", "Hub đã được cập nhật. Hãy tải lại thông tin trước khi lưu.");
  }
}

async function readHubDetail(database: OperatorManagementQueries, slug: string, asOf: Date) {
  const inventory = requireHub((await database.listInventory(asOf, { slug }))[0]);
  const incidents = await database.openIncidents();
  const resources = operatorResources(inventory);
  const serviceChanges = await database.serviceChanges(inventory.id);
  return { ...operatorHub(inventory, resources, incidents), asOf, resources, serviceChanges };
}

async function getAffected(
  database: OperatorManagementQueries,
  hubId: string,
  service: HubService,
  currentStatus: ServiceStatus,
  proposedStatus: ServiceStatus,
  now: Date,
) {
  if (proposedStatus === "AVAILABLE" || proposedStatus === currentStatus) return [];
  const { bookings, reservations } = await database.affectedCommitments(hubId, service, now);
  return commitmentViews(bookings, reservations, now);
}

export function createOperatorManagementService(repository: OperatorManagementRepository) {
  return {
    overview() {
      return repository.read(async (database) => {
        const asOf = new Date();
        const inventories = await database.listInventory(asOf);
        const incidents = await database.openIncidents();
        const resourcesByHub = inventories.map(operatorResources);
        const hubs = inventories.map((inventory, index) => operatorHub(inventory, resourcesByHub[index], incidents));
        return {
          asOf,
          hubs,
          totals: { hubs: hubs.length, ...resourceBreakdown(resourcesByHub.flat(), incidents) },
          alerts: hubs.flatMap((hub, index) => operatorAlerts(hub, resourcesByHub[index])),
          lowBatteryThreshold,
          coverage: { source: "SQLITE_SNAPSHOT" as const, telemetryAvailable: false },
        };
      });
    },
    getHub(slug: string) {
      return repository.read((database) => readHubDetail(database, slug, new Date()));
    },
    updateHub(slug: string, { expectedVersion, name, address }: HubUpdate) {
      return repository.write(slug, async (database) => {
        const hub = requireHub(await database.findHub(slug));
        checkVersion(hub.managementVersion, expectedVersion);
        if ((name !== undefined && name !== hub.name) || (address !== undefined && address !== hub.address)) {
          await database.updateHub(hub.id, { name, address });
        }
        return readHubDetail(database, slug, new Date());
      });
    },
    previewAffected(slug: string, service: HubService, proposedStatus: ServiceStatus) {
      return repository.read(async (database) => {
        const now = new Date();
        const hub = requireHub(await database.findHub(slug));
        const currentStatus = hub[serviceStatusFields[service]];
        return {
          hub: { id: hub.id, slug: hub.slug, name: hub.name },
          service,
          currentStatus,
          proposedStatus,
          managementVersion: hub.managementVersion,
          affected: await getAffected(database, hub.id, service, currentStatus, proposedStatus, now),
        };
      });
    },
    updateService(operatorId: string, slug: string, service: HubService, { expectedVersion, status, reason }: ServiceUpdate) {
      return repository.write(slug, async (database) => {
        const hub = requireHub(await database.findHub(slug));
        checkVersion(hub.managementVersion, expectedVersion);
        const field = serviceStatusFields[service];
        const asOf = new Date();
        const affected = await getAffected(database, hub.id, service, hub[field], status, asOf);
        if (hub[field] !== status) {
          await database.updateHub(hub.id, { [field]: status });
          await database.logServiceChange({ hubId: hub.id, operatorId, service, fromStatus: hub[field], toStatus: status, reason });
        }
        return { hub: await readHubDetail(database, slug, new Date()), affected };
      });
    },
    resources({ hubId, kind, status }: ResourceFilters) {
      return repository.read(async (database) => {
        const asOf = new Date();
        const hubs = await database.listInventory(asOf, hubId ? { id: hubId } : undefined);
        if (hubId) requireHub(hubs[0]);
        const resources = hubs.flatMap(operatorResources)
          .filter((resource) => (!kind || kind === resource.kind) && (!status || status === resource.status));
        return { asOf, resources };
      });
    },
    resource(kind: MonitoredKind, id: string) {
      return repository.read(async (database) => {
        const asOf = new Date();
        const hubs = await database.listInventory(asOf, resourceHubFilter(kind, id));
        const resource = hubs.flatMap(operatorResources).find((item) => item.kind === kind && item.id === id);
        if (!resource) throw new HttpError(404, "RESOURCE_NOT_FOUND", "Không tìm thấy tài nguyên đang theo dõi.");
        const { bookings, reservations, incidents } = await database.resourceRelations(kind, id);
        return { ...resource, asOf, commitments: commitmentViews(bookings, reservations, asOf), incidents };
      });
    },
    statistics({ hubId, startsAt, endsAt }: ReportingPeriod) {
      return repository.read(async (database) => {
        const asOf = new Date();
        const dataThrough = endsAt < asOf ? endsAt : asOf;
        const sources = await database.statisticsSources(hubId, startsAt, dataThrough);
        if (hubId) requireHub(sources.hubs[0]);
        return summarizeStatistics(sources, startsAt, endsAt, asOf, dataThrough);
      });
    },
  };
}

export type OperatorManagementService = ReturnType<typeof createOperatorManagementService>;
