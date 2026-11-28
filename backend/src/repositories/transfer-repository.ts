import type { Prisma, PrismaClient, TransferStatus, VehicleType } from "@prisma/client";
import { acceptsNewCommitment } from "../domain/hub-service-availability.js";
import { liveReturnHold, unheldParkingBay, unreservedVehicle } from "../domain/rental-availability.js";
import {
  minimumTransferBattery, observedPickupDays, upcomingDemandDays,
  type PlannedTransfer, type RedistributionHub, type TransferSuggestion,
} from "../domain/vehicle-redistribution.js";
import { withSqliteWriter } from "./sqlite-writer.js";

const activeProposalStatuses = ["PROPOSED", "APPROVED", "IN_PROGRESS"] as const satisfies readonly TransferStatus[];
const hubFields = {
  id: true, slug: true, name: true, latitude: true, longitude: true, rentalStatus: true, parkingStatus: true,
} satisfies Prisma.HubSelect;
const transferFields = {
  id: true, status: true, version: true, reason: true, priority: true, distanceKm: true,
  createdAt: true, updatedAt: true, plannedAt: true,
  vehicle: { select: { id: true, code: true, type: true, batteryLevel: true, hubId: true, status: true, parkingBayId: true } },
  sourceHub: { select: hubFields },
  destinationHub: { select: hubFields },
  destinationBay: { select: { id: true, code: true } },
  history: {
    orderBy: { version: "asc" },
    select: { id: true, status: true, version: true, note: true, createdAt: true, operator: { select: { id: true, displayName: true } } },
  },
} satisfies Prisma.VehicleTransferSelect;
export type TransferRecord = Prisma.VehicleTransferGetPayload<{ select: typeof transferFields }>;

function eligibleForTransfer(now: Date, excludedTransferId?: string): Prisma.VehicleWhereInput {
  return {
    batteryLevel: { gte: minimumTransferBattery },
    AND: [
      unreservedVehicle(now, excludedTransferId),
      { bookings: { none: liveReturnHold(now) } },
      { OR: [
        { parkingBayId: null },
        { parkingBay: { status: { not: "UNAVAILABLE" }, chargers: { none: { status: "IN_USE" } },
          facilityReservations: { none: { status: "CHECKED_IN" } } } },
      ] },
    ],
  };
}

const dayMilliseconds = 86_400_000;

async function readDistribution(database: Prisma.TransactionClient, now: Date) {
  const hubs = await database.hub.findMany({
    select: { ...hubFields, vehicles: { select: { id: true, type: true, batteryLevel: true } },
      _count: { select: { parkingBays: { where: unheldParkingBay(now) } } } },
    orderBy: { id: "asc" },
  });
  const eligibleVehicles = new Set((await database.vehicle.findMany({
    where: eligibleForTransfer(now), select: { id: true },
  })).map(({ id }) => id));
  const upcoming = await database.booking.findMany({
    where: { status: "CONFIRMED", pickupExpiresAt: { gt: now },
      startsAt: { gte: now, lte: new Date(now.getTime() + upcomingDemandDays * dayMilliseconds) } },
    select: { pickupHubId: true, vehicle: { select: { type: true } } },
  });
  const recent = await database.rental.findMany({
    where: { startedAt: { gte: new Date(now.getTime() - observedPickupDays * dayMilliseconds), lte: now } },
    select: { booking: { select: { pickupHubId: true, vehicle: { select: { type: true } } } } },
  });
  const plannedRows = await database.vehicleTransfer.findMany({
    where: { status: { in: [...activeProposalStatuses] } },
    select: { vehicleId: true, status: true, sourceHubId: true, destinationHubId: true, vehicle: { select: { type: true } } },
  });
  const planned: PlannedTransfer[] = [];
  for (const row of plannedRows) {
    if (row.status === "PROPOSED" || row.status === "APPROVED" || row.status === "IN_PROGRESS") {
      planned.push({
        vehicleId: row.vehicleId, vehicleType: row.vehicle.type, sourceHubId: row.sourceHubId,
        destinationHubId: row.destinationHubId, state: row.status,
      });
    }
  }
  const proposed = new Set(planned.filter((row) => row.state === "PROPOSED").map(({ vehicleId }) => vehicleId));
  const countsByHubAndType = (rows: { pickupHubId: string; vehicle: { type: VehicleType } }[]) => {
    const counts = new Map<string, Record<VehicleType, number>>();
    for (const { pickupHubId, vehicle } of rows) {
      const count = counts.get(pickupHubId) ?? { ELECTRIC_BICYCLE: 0, ELECTRIC_MOTORCYCLE: 0 };
      count[vehicle.type]++;
      counts.set(pickupHubId, count);
    }
    return counts;
  };
  const upcomingCounts = countsByHubAndType(upcoming);
  const recentCounts = countsByHubAndType(recent.map(({ booking }) => booking));
  const missingCounts = { ELECTRIC_BICYCLE: 0, ELECTRIC_MOTORCYCLE: 0 };
  const references = hubs.map(({ vehicles: _vehicles, _count, ...hub }) => hub);
  const distribution = hubs.map((hub): RedistributionHub => ({
    id: hub.id, latitude: hub.latitude, longitude: hub.longitude,
    canSend: acceptsNewCommitment(hub.rentalStatus),
    canReceive: acceptsNewCommitment(hub.rentalStatus) && acceptsNewCommitment(hub.parkingStatus),
    freeArrivalBays: hub._count.parkingBays,
    vehicles: hub.vehicles.map((vehicle) => ({
      ...vehicle, eligible: eligibleVehicles.has(vehicle.id), hasProposal: proposed.has(vehicle.id),
    })),
    upcomingPickups: upcomingCounts.get(hub.id) ?? missingCounts,
    recentPickups: recentCounts.get(hub.id) ?? missingCounts,
  }));
  return { references, distribution, planned };
}

function transferQueries(database: Prisma.TransactionClient) {
  return {
    list(status?: TransferStatus) {
      return database.vehicleTransfer.findMany({
        where: { status },
        orderBy: [{ createdAt: "desc" }, { priority: "desc" }, { id: "asc" }],
        select: transferFields,
      });
    },
    find(id: string) {
      return database.vehicleTransfer.findUnique({ where: { id }, select: transferFields });
    },
    readDistribution(now: Date) {
      return readDistribution(database, now);
    },
    availableVehicle(id: string, hubId: string, now: Date, transferId: string) {
      return database.vehicle.findFirst({
        where: { id, hubId, ...eligibleForTransfer(now, transferId) }, select: { id: true, parkingBayId: true },
      });
    },
    availableDestinationBay(hubId: string, id: string | undefined, now: Date, transferId: string) {
      return database.parkingBay.findFirst({
        where: { ...unheldParkingBay(now, transferId), hubId, id },
        orderBy: [{ code: "asc" }, { id: "asc" }], select: { id: true },
      });
    },
    manualOptions(now: Date) {
      return database.hub.findMany({
        orderBy: { name: "asc" }, select: { ...hubFields, _count: { select: { parkingBays: { where: unheldParkingBay(now) } } },
          vehicles: {
            where: { AND: [eligibleForTransfer(now), { transfers: { none: { status: { in: [...activeProposalStatuses] } } } }] },
            select: { id: true, code: true, type: true, batteryLevel: true }, orderBy: { code: "asc" },
          },
        },
      });
    },
    createProposal(suggestion: TransferSuggestion, operatorId: string, plannedAt?: Date) {
      return database.vehicleTransfer.create({
        data: { ...suggestion, plannedAt, history: { create: { operatorId, version: 1, status: "PROPOSED" } } },
        select: transferFields,
      });
    },
    advance(id: string, version: number, status: TransferStatus, operatorId: string, note?: string, destinationBayId?: string) {
      return database.vehicleTransfer.update({
        where: { id, version: version - 1 },
        data: { status, version, destinationBayId, history: { create: { operatorId, version, status, note } } },
        select: transferFields,
      });
    },
    async moveVehicle(record: TransferRecord, destinationBayId: string) {
      const { vehicle, destinationHub, sourceHub } = record;
      await database.parkingBay.update({ where: { id: destinationBayId }, data: { status: "OCCUPIED" } });
      await database.vehicle.update({
        where: { id: vehicle.id }, data: { hubId: destinationHub.id, parkingBayId: destinationBayId },
      });
      if (vehicle.parkingBayId) {
        await database.parkingBay.updateMany({
          where: {
            id: vehicle.parkingBayId, hubId: sourceHub.id, status: "OCCUPIED", vehicle: null,
            chargers: { none: { status: "IN_USE" } }, facilityReservations: { none: { status: "CHECKED_IN" } },
          },
          data: { status: "AVAILABLE" },
        });
      }
    },
  };
}

export type TransferQueries = ReturnType<typeof transferQueries>;

export function createTransferRepository(prisma: PrismaClient) {
  return {
    read<T>(work: (database: TransferQueries) => Promise<T>) {
      return prisma.$transaction((database) => work(transferQueries(database)));
    },
    write<T>(target: { operatorId: string } | { transferId: string }, work: (database: TransferQueries) => Promise<T>) {
      return withSqliteWriter(
        prisma,
        (database) => "transferId" in target
          ? database.$executeRaw`UPDATE "VehicleTransfer" SET "version" = "version" WHERE "id" = ${target.transferId}`
          : database.$executeRaw`UPDATE "User" SET "role" = "role" WHERE "id" = ${target.operatorId}`,
        (database) => work(transferQueries(database)),
      );
    },
  };
}

export type TransferRepository = ReturnType<typeof createTransferRepository>;
