import type { ChargerStatus, ParkingBayStatus, ServiceStatus, VehicleStatus, VehicleType } from "@prisma/client";
import { acceptsNewCommitment } from "./hub-service-availability.js";
import { effectiveChargerStatus, effectiveParkingStatus, effectiveVehicleStatus } from "./rental-availability.js";
import type {
  AffectedBooking, AffectedReservation, MonitoredKind, OpenIncident, OperatorInventory,
} from "../repositories/operator-management-repository.js";

export const lowBatteryThreshold = 20;

type HubReference = Pick<OperatorInventory, "id" | "slug" | "name">;
type AssetStatus = VehicleStatus | ParkingBayStatus | ChargerStatus;

interface OperatorResource {
  id: string;
  kind: MonitoredKind;
  code: string;
  hub: HubReference;
  status: AssetStatus;
  physicalStatus: AssetStatus;
  availableForNewRequests: boolean;
  updatedAt: Date;
  batteryLevel: number | null;
  vehicleType: VehicleType | null;
  parkingBayId: string | null;
  activeRental: boolean;
}

export function operatorResources(inventory: OperatorInventory): OperatorResource[] {
  const { id, slug, name, vehicles, parkingBays, chargers, rentalStatus, parkingStatus, chargingStatus } = inventory;
  const hub = { id, slug, name };
  const parking = new Map(parkingBays.map((bay) => [bay.id, effectiveParkingStatus(bay)]));

  return [
    ...vehicles.map(({ id, code, status: physicalStatus, updatedAt, type, batteryLevel, parkingBayId, bookings, transfers, _count }): OperatorResource => {
      const status = effectiveVehicleStatus({ status: physicalStatus, bookings, transfers });
      return {
        id, kind: "VEHICLE", code, hub, status, physicalStatus, updatedAt, vehicleType: type, batteryLevel, parkingBayId,
        activeRental: _count.bookings > 0,
        availableForNewRequests: status === "AVAILABLE" && acceptsNewCommitment(rentalStatus),
      };
    }),
    ...parkingBays.map((bay): OperatorResource => {
      const status = parking.get(bay.id) ?? bay.status;
      return {
        id: bay.id, kind: "PARKING_BAY", code: bay.code, hub, status, physicalStatus: bay.status, updatedAt: bay.updatedAt,
        vehicleType: null, batteryLevel: null, parkingBayId: null, activeRental: false,
        availableForNewRequests: status === "AVAILABLE" && acceptsNewCommitment(parkingStatus),
      };
    }),
    ...chargers.map(({ id, code, status: physicalStatus, updatedAt, vehicleType, parkingBayId }): OperatorResource => {
      const status = effectiveChargerStatus({ status: physicalStatus }, parking.get(parkingBayId));
      return {
        id, kind: "CHARGER", code, hub, status, physicalStatus, updatedAt, vehicleType, batteryLevel: null, parkingBayId, activeRental: false,
        availableForNewRequests: status === "AVAILABLE" && acceptsNewCommitment(chargingStatus) && acceptsNewCommitment(parkingStatus),
      };
    }),
  ];
}

function countAssetStatuses<T extends Record<string, AssetStatus>>(
  resources: OperatorResource[],
  kind: MonitoredKind,
  states: T,
) {
  const scoped = resources.filter((resource) => resource.kind === kind);
  const counts = Object.fromEntries(Object.entries(states).map(([key, status]) =>
    [key, scoped.filter((resource) => resource.status === status).length],
  )) as Record<keyof T, number>;
  return { total: scoped.length, acceptingNew: scoped.filter((resource) => resource.availableForNewRequests).length, ...counts };
}

export function resourceBreakdown(resources: OperatorResource[], incidents: OpenIncident[]) {
  const activeStates = { available: "AVAILABLE", reserved: "RESERVED", inUse: "IN_USE", unavailable: "UNAVAILABLE" } as const;
  const parkingStates = { available: "AVAILABLE", reserved: "RESERVED", occupied: "OCCUPIED", unavailable: "UNAVAILABLE" } as const;
  const batteryLevels = resources.flatMap(({ batteryLevel }) => batteryLevel === null ? [] : [batteryLevel]);
  return {
    vehicles: {
      ...countAssetStatuses(resources, "VEHICLE", activeStates),
      activeRentals: resources.filter(({ activeRental }) => activeRental).length,
    },
    parking: countAssetStatuses(resources, "PARKING_BAY", parkingStates),
    charging: countAssetStatuses(resources, "CHARGER", activeStates),
    incidents: {
      open: incidents.filter(({ status }) => status === "OPEN").length,
      inProgress: incidents.filter(({ status }) => status === "IN_PROGRESS").length,
    },
    battery: {
      low: batteryLevels.filter((level) => level <= lowBatteryThreshold).length,
      sampleSize: batteryLevels.length,
      average: batteryLevels.length ? Math.round(batteryLevels.reduce((sum, level) => sum + level, 0) / batteryLevels.length) : null,
    },
  };
}

function incidentAffectsHub(incident: OpenIncident, id: string) {
  return incident.hubId === id || incident.vehicle?.hubId === id || incident.parkingBay?.hubId === id
    || incident.charger?.hubId === id || incident.reservation?.hubId === id
    || incident.booking?.pickupHubId === id || incident.booking?.returnHubId === id;
}

export function operatorHub(inventory: OperatorInventory, resources: OperatorResource[], incidents: OpenIncident[]) {
  const { vehicles: _vehicles, parkingBays: _parkingBays, chargers: _chargers, ...hub } = inventory;
  const breakdown = resourceBreakdown(resources, incidents.filter((incident) => incidentAffectsHub(incident, hub.id)));
  return {
    ...hub,
    breakdown,
    counts: {
      vehicles: breakdown.vehicles.total,
      availableVehicles: breakdown.vehicles.acceptingNew,
      parkingBays: breakdown.parking.total,
      availableParkingBays: breakdown.parking.acceptingNew,
      chargers: breakdown.charging.total,
      availableChargers: breakdown.charging.acceptingNew,
    },
  };
}

export function operatorAlerts(hub: ReturnType<typeof operatorHub>, resources: OperatorResource[]) {
  type AlertKind = "LOW_BATTERY" | "SERVICE_STATUS" | "OPEN_INCIDENTS" | "NO_AVAILABILITY";
  const { id, slug, name, rentalStatus, parkingStatus, chargingStatus, counts, breakdown } = hub;
  const reference = { id, slug, name };
  const alerts: { kind: AlertKind; hub: HubReference; message: string; href: string }[] = [];
  const services: { name: string; status: ServiceStatus; total: number; available: number }[] = [
    { name: "Thuê xe", status: rentalStatus, total: counts.vehicles, available: counts.availableVehicles },
    { name: "Đỗ xe", status: parkingStatus, total: counts.parkingBays, available: counts.availableParkingBays },
    { name: "Sạc xe", status: chargingStatus, total: counts.chargers, available: counts.availableChargers },
  ];
  for (const service of services) {
    const href = `/operator/hubs/${encodeURIComponent(slug)}`;
    if (service.status !== "AVAILABLE") {
      const label = service.status === "RESTRICTED" ? "đang hạn chế" : "đang tạm ngưng";
      alerts.push({ kind: "SERVICE_STATUS", hub: reference, message: `${service.name} ${label}.`, href });
    } else if (service.total > 0 && service.available === 0) {
      alerts.push({ kind: "NO_AVAILABILITY", hub: reference, message: `${service.name} hiện không có tài nguyên nhận đặt mới.`, href });
    }
  }
  for (const resource of resources) {
    if (resource.batteryLevel !== null && resource.batteryLevel <= lowBatteryThreshold) {
      alerts.push({
        kind: "LOW_BATTERY", hub: reference, message: `Xe ${resource.code} còn ${resource.batteryLevel}% pin theo bản ghi gần nhất.`,
        href: `/operator/resources/VEHICLE/${encodeURIComponent(resource.id)}`,
      });
    }
  }
  const { open, inProgress } = breakdown.incidents;
  if (open || inProgress) {
    alerts.push({ kind: "OPEN_INCIDENTS", hub: reference, message: `${open} sự cố mới và ${inProgress} sự cố đang xử lý.`, href: "/operator/incidents" });
  }
  return alerts;
}

export function commitmentViews(bookings: AffectedBooking[], reservations: AffectedReservation[], now: Date) {
  const items = [
    ...bookings.map(({ id, status, startsAt, endsAt, pickupExpiresAt, vehicle, pickupHub, returnHub, returnBay, rental }) => ({
      id, kind: "BOOKING" as const,
      status: status === "CONFIRMED" && pickupExpiresAt <= now ? "EXPIRED" as const : status,
      startsAt, endsAt, resourceLabel: `Xe ${vehicle.code} · ${pickupHub.name} → ${returnHub.name} · ${returnBay.code}`,
      activityStartedAt: rental?.startedAt ?? null, activityEndedAt: rental?.returnedAt ?? null,
    })),
    ...reservations.map(({ id, kind, status, startsAt, endsAt, arrivalExpiresAt, checkedInAt, checkedOutAt, parkingBay, charger }) => ({
      id, kind,
      status: status === "CONFIRMED" && kind === "PARKING" && arrivalExpiresAt && arrivalExpiresAt <= now ? "NO_SHOW" as const
        : status === "CONFIRMED" && kind === "CHARGING" && endsAt <= now ? "ENDED" as const : status,
      startsAt, endsAt, resourceLabel: charger ? `Bộ sạc ${charger.code} · Chỗ ${parkingBay.code}` : `Chỗ ${parkingBay.code}`,
      activityStartedAt: checkedInAt, activityEndedAt: checkedOutAt,
    })),
  ];
  return items.sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || a.id.localeCompare(b.id));
}
