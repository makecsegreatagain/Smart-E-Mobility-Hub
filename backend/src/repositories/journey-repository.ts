import type { Prisma, PrismaClient, VehicleType } from "@prisma/client";
import { unheldParkingBay, unreservedVehicle } from "../domain/rental-availability.js";

const hubReference = {
  slug: true,
  name: true,
  latitude: true,
  longitude: true,
} satisfies Prisma.HubSelect;

const vehicleFields = {
  id: true,
  code: true,
  type: true,
  batteryLevel: true,
} satisfies Prisma.VehicleSelect;

export function createJourneyRepository(prisma: PrismaClient) {
  return {
    async listPlanningHubs(vehicleType?: VehicleType) {
      const now = new Date();
      const hubs = await prisma.hub.findMany({
        select: {
          ...hubReference,
          rentalStatus: true,
          parkingStatus: true,
          vehicles: { where: { ...unreservedVehicle(now), type: vehicleType }, select: vehicleFields },
          _count: { select: { parkingBays: { where: unheldParkingBay(now) } } },
        },
      });
      return hubs.map(({ _count, ...hub }) => ({ ...hub, availableParkingBays: _count.parkingBays }));
    },
    findAssessmentHub(slug: string) {
      return prisma.hub.findUnique({
        where: { slug },
        select: {
          ...hubReference,
          rentalStatus: true,
        vehicles: { where: unreservedVehicle(new Date()), select: vehicleFields, orderBy: { code: "asc" } },
        },
      });
    },
    listHubPositions() {
      return prisma.hub.findMany({ select: { latitude: true, longitude: true } });
    },
  };
}

export type JourneyRepository = ReturnType<typeof createJourneyRepository>;
