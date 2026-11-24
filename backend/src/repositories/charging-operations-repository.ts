import type { Prisma, PrismaClient } from "@prisma/client";
import type { PowerAllocation, PowerInterval } from "../domain/charging-planner.js";
import { parkingAvailabilityFields, releasableFacilityBay } from "../domain/rental-availability.js";
import { withSqliteWriter } from "./sqlite-writer.js";

const hubReference = { id: true, slug: true, name: true } as const;
const hubFields = {
  ...hubReference,
  chargingStatus: true,
  parkingStatus: true,
  chargingMaxWatts: true,
  chargingPlanVersion: true,
} satisfies Prisma.HubSelect;

const bayFields = { id: true, code: true, status: true } as const;
const chargerFields = { id: true, code: true, status: true, vehicleType: true, maxPowerWatts: true, parkingBayId: true } as const;
const allocationFields = { id: true, startsAt: true, endsAt: true, powerWatts: true } as const;
const sessionFields = { id: true, status: true, startedAt: true, endedAt: true, releasedAt: true } as const;
const reservationFields = {
  id: true, userId: true, status: true, startsAt: true, endsAt: true, hubId: true, parkingBayId: true, chargerId: true,
  vehicleType: true,
  hub: { select: hubFields },
  charger: { select: chargerFields },
  parkingBay: { select: bayFields },
  chargingSession: { select: sessionFields },
  chargingAllocations: { select: allocationFields, orderBy: [{ startsAt: "asc" }, { id: "asc" }] },
} satisfies Prisma.FacilityReservationSelect;

export type ChargingReservation = Prisma.FacilityReservationGetPayload<{ select: typeof reservationFields }>;

const orderedReservations = [{ startsAt: "asc" }, { id: "asc" }] satisfies Prisma.FacilityReservationOrderByWithRelationInput[];

function intervalDates(period: PowerInterval) {
  return { startsAt: new Date(period.startsAt), endsAt: new Date(period.endsAt) };
}

function chargingQueries(database: Prisma.TransactionClient) {
  return {
    listHubs() {
      return database.hub.findMany({ select: hubFields, orderBy: [{ name: "asc" }, { id: "asc" }] });
    },
    findHub(id: string) {
      return database.hub.findUnique({
        where: { id },
        select: {
          ...hubFields,
          chargers: { select: { ...chargerFields, parkingBay: { select: bayFields } }, orderBy: [{ code: "asc" }, { id: "asc" }] },
        },
      });
    },
    findReservation(id: string, userId?: string) {
      return database.facilityReservation.findUnique({ where: { id, kind: "CHARGING", userId }, select: reservationFields });
    },
    listReservations(hubId: string, now: Date) {
      return database.facilityReservation.findMany({
        where: { kind: "CHARGING", hubId, OR: [
          { status: "CONFIRMED", endsAt: { gt: now } },
          { chargingSession: { isNot: null } },
        ] },
        select: reservationFields,
        orderBy: orderedReservations,
      });
    },
    listSessions(hubId?: string) {
      return database.facilityReservation.findMany({
        where: { kind: "CHARGING", hubId, chargingSession: { isNot: null } },
        select: reservationFields,
        orderBy: [{ chargingSession: { startedAt: "desc" } }, { id: "asc" }],
      });
    },
    planningReservations(hubId: string, period: PowerInterval) {
      const { startsAt, endsAt } = intervalDates(period);
      return database.facilityReservation.findMany({
        where: {
          kind: "CHARGING", hubId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt },
          OR: [{ status: "CONFIRMED" }, { chargingAllocations: { some: {} } }],
        },
        select: reservationFields,
        orderBy: orderedReservations,
      });
    },
    findBay(id: string, now: Date, period: PowerInterval, excludedReservationId: string) {
      return database.parkingBay.findUnique({
        where: { id },
        select: { ...bayFields, ...parkingAvailabilityFields(now, intervalDates(period), excludedReservationId) },
      });
    },
    async replacePlan(replacedIds: string[], allocations: PowerAllocation[]) {
      if (replacedIds.length) await database.chargingAllocation.deleteMany({ where: { id: { in: replacedIds } } });
      if (allocations.length) {
        await database.chargingAllocation.createMany({ data: allocations.map(({ reservationId, startsAt, endsAt, powerWatts }) => ({
          reservationId, ...intervalDates({ startsAt, endsAt }), powerWatts,
        })) });
      }
    },
    updateHub(hubId: string, chargingMaxWatts?: number) {
      return database.hub.update({
        where: { id: hubId }, data: { chargingPlanVersion: { increment: 1 }, chargingMaxWatts }, select: hubFields,
      });
    },
    updateCharger(id: string, maxPowerWatts: number) {
      return database.charger.update({ where: { id }, data: { maxPowerWatts }, select: { id: true } });
    },
    async startSession(reservation: ChargingReservation, chargerId: string, startedAt: Date) {
      await database.charger.update({ where: { id: chargerId }, data: { status: "IN_USE" } });
      await database.parkingBay.update({ where: { id: reservation.parkingBayId }, data: { status: "OCCUPIED" } });
      await database.chargingSession.create({ data: { reservationId: reservation.id, startedAt, status: "CHARGING" } });
    },
    async endSession(id: string, chargerId: string, status: "COMPLETED" | "INTERRUPTED", endedAt: Date) {
      await database.charger.update({
        where: { id: chargerId }, data: { status: status === "COMPLETED" ? "AVAILABLE" : "UNAVAILABLE" },
      });
      await database.chargingSession.update({ where: { id }, data: { status, endedAt } });
    },
    async releaseBay(id: string, bayId: string, reservationId: string, releasedAt: Date) {
      const { count } = await database.parkingBay.updateMany({
        where: releasableFacilityBay(bayId, reservationId),
        data: { status: "AVAILABLE" },
      });
      if (count === 0) return false;
      await database.chargingSession.update({ where: { id }, data: { releasedAt } });
      return true;
    },
  };
}

export type ChargingQueries = ReturnType<typeof chargingQueries>;

export function createChargingOperationsRepository(prisma: PrismaClient) {
  return {
    read<T>(work: (database: ChargingQueries) => Promise<T>) {
      return prisma.$transaction((database) => work(chargingQueries(database)));
    },
    write<T>(target: { hubId: string } | { reservationId: string }, work: (database: ChargingQueries) => Promise<T>) {
      return withSqliteWriter(prisma, (database) => "hubId" in target
        ? database.$executeRaw`UPDATE "Hub" SET "chargingPlanVersion" = "chargingPlanVersion" WHERE "id" = ${target.hubId}`
        : database.$executeRaw`UPDATE "FacilityReservation" SET "status" = "status" WHERE "id" = ${target.reservationId}`,
      (database) => work(chargingQueries(database)));
    },
  };
}

export type ChargingOperationsRepository = ReturnType<typeof createChargingOperationsRepository>;
