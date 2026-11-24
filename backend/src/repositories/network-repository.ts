import type { Prisma, PrismaClient } from "@prisma/client";
import { liveConfirmedBooking, liveTransferHold, parkingAvailabilityFields, unreservedVehicle, vehicleAvailabilityFields } from "../domain/rental-availability.js";
import type { VehicleFilters } from "../domain/vehicle-filters.js";

const hubFields = {
  id: true,
  slug: true,
  name: true,
  address: true,
  latitude: true,
  longitude: true,
  kind: true,
  rentalStatus: true,
  parkingStatus: true,
  chargingStatus: true,
} satisfies Prisma.HubSelect;

const vehicleFields = {
  id: true,
  code: true,
  type: true,
  batteryLevel: true,
  status: true,
} satisfies Prisma.VehicleSelect;

const chargerFields = { id: true, code: true, vehicleType: true, status: true, parkingBayId: true } satisfies Prisma.ChargerSelect;

function vehicleStatusFilter(status: VehicleFilters["status"], now: Date): Prisma.VehicleWhereInput {
  if (status === "AVAILABLE") return unreservedVehicle(now);
  if (status === "RESERVED") {
    return { OR: [
      { status },
      { status: "AVAILABLE", bookings: { some: liveConfirmedBooking(now) } },
      { status: "AVAILABLE", transfers: { some: liveTransferHold() } },
    ] };
  }
  return { status };
}

export function createNetworkRepository(prisma: PrismaClient) {
  return {
    checkConnection() {
      return prisma.hub.count();
    },
    listHubs() {
      const now = new Date();
      return prisma.hub.findMany({
        orderBy: { name: "asc" },
        select: {
          ...hubFields,
          vehicles: { select: { status: true, ...vehicleAvailabilityFields(now) } },
          parkingBays: { select: { id: true, status: true, ...parkingAvailabilityFields(now) } },
          chargers: { select: { status: true, parkingBayId: true } },
        },
      });
    },
    listLocations() {
      return prisma.hub.findMany({
        orderBy: { name: "asc" },
        select: { id: true, slug: true, name: true, address: true, latitude: true, longitude: true },
      });
    },
    findHub(slug: string) {
      const now = new Date();
      return prisma.hub.findUnique({
        where: { slug },
        select: {
          ...hubFields,
          vehicles: { orderBy: { code: "asc" }, select: { ...vehicleFields, ...vehicleAvailabilityFields(now) } },
          parkingBays: { orderBy: { code: "asc" }, select: { id: true, code: true, status: true, ...parkingAvailabilityFields(now) } },
          chargers: { orderBy: { code: "asc" }, select: chargerFields },
        },
      });
    },
    listVehicles(filters: VehicleFilters) {
      const now = new Date();
      const rentalStatus = filters.status === "AVAILABLE" ? "AVAILABLE" : undefined;
      return prisma.vehicle.findMany({
        where: {
          hub: { slug: filters.hub, rentalStatus },
          type: filters.type,
          ...vehicleStatusFilter(filters.status, now),
          batteryLevel: filters.minBattery === undefined ? undefined : { gte: filters.minBattery },
        },
        orderBy: [{ hub: { name: "asc" } }, { code: "asc" }],
        select: { ...vehicleFields, ...vehicleAvailabilityFields(now), hub: { select: { slug: true, name: true, rentalStatus: true } } },
      });
    },
  };
}

export type NetworkRepository = ReturnType<typeof createNetworkRepository>;
