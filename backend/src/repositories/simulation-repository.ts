import type { PrismaClient } from "@prisma/client";
import { liveFacilityHold, liveReturnHold, liveTransferHold } from "../domain/rental-availability.js";
import type { SimulationSnapshot } from "../domain/simulation-types.js";
import { HttpError } from "../http/errors.js";

const maxHubs = 32;
const maxResources = 4000;
const maxAllocations = 1600;
const maxHistory = 1500;
const dayMs = 86_400_000;
const hubFields = {
  id: true, name: true, latitude: true, longitude: true, rentalStatus: true, parkingStatus: true,
  chargingStatus: true, chargingMaxWatts: true,
} as const;

function checkLimit(size: number, limit: number) {
  if (size > limit) {
    throw new HttpError(422, "SIMULATION_SNAPSHOT_LIMIT", "Mạng lưới hiện có nhiều dữ liệu hơn giới hạn của mô phỏng.");
  }
}

// The simulation service receives a read-only projection rather than the operational repositories.
export function createSimulationRepository(prisma: PrismaClient) {
  return {
    listHubs: () => prisma.hub.findMany({ take: maxHubs + 1, select: { id: true, name: true }, orderBy: { id: "asc" } }),
    capture(): Promise<SimulationSnapshot> {
      return prisma.$transaction(async (database) => {
        const timestamp = new Date();
        const capturedAt = timestamp.getTime();
        const orderBy = { id: "asc" } as const;
        const take = maxResources + 1;
        const hubs = await database.hub.findMany({ take: maxHubs + 1, select: hubFields, orderBy });
        checkLimit(hubs.length, maxHubs);
        const [vehicles, bays, chargers, bookings, reservations, transfers, history] = await Promise.all([
          database.vehicle.findMany({ take, select: {
            id: true, code: true, hubId: true, type: true, status: true, batteryLevel: true, parkingBayId: true,
          }, orderBy }),
          database.parkingBay.findMany({ take, select: { id: true, hubId: true, status: true }, orderBy }),
          database.charger.findMany({ take, select: {
            id: true, hubId: true, parkingBayId: true, status: true, vehicleType: true, maxPowerWatts: true,
          }, orderBy }),
          database.booking.findMany({
            where: liveReturnHold(timestamp), take, orderBy,
            select: {
              id: true, vehicleId: true, pickupHubId: true, returnHubId: true, returnBayId: true, status: true,
              startsAt: true, endsAt: true, pickupExpiresAt: true, rental: { select: { startedAt: true } },
            },
          }),
          database.facilityReservation.findMany({
            where: liveFacilityHold(timestamp), take, orderBy,
            select: {
              id: true, hubId: true, parkingBayId: true, chargerId: true, startsAt: true, endsAt: true,
              kind: true, status: true, vehicleType: true, arrivalExpiresAt: true, checkedInAt: true,
              chargingSession: { select: { status: true, startedAt: true, endedAt: true, releasedAt: true } },
            },
          }),
          database.vehicleTransfer.findMany({
            where: liveTransferHold(), take, orderBy, select: {
              id: true, status: true, vehicleId: true, sourceHubId: true, destinationHubId: true, destinationBayId: true,
              history: { where: { status: "IN_PROGRESS" }, select: { createdAt: true }, take: 1, orderBy: { version: "desc" } },
            },
          }),
          database.booking.findMany({
            where: { startsAt: { gte: new Date(capturedAt - 28 * dayMs), lt: timestamp }, status: { not: "CANCELLED" } },
            take: maxHistory, orderBy: [{ startsAt: "desc" }, { id: "asc" }],
            select: { startsAt: true, pickupHubId: true, returnHubId: true, vehicle: { select: { type: true } } },
          }),
        ]);
        checkLimit(vehicles.length + bays.length + chargers.length + bookings.length + reservations.length + transfers.length, maxResources);

        const allocationRows = await database.chargingAllocation.findMany({
          where: {
            endsAt: { gt: timestamp }, startsAt: { lt: new Date(capturedAt + 2 * dayMs) },
            reservation: liveFacilityHold(timestamp),
          },
          take: maxAllocations + 1,
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          select: { reservationId: true, startsAt: true, endsAt: true, powerWatts: true },
        });
        checkLimit(allocationRows.length, maxAllocations);
        const allocations = new Map<string, SimulationSnapshot["reservations"][number]["allocations"]>();
        for (const { reservationId, startsAt, endsAt, powerWatts } of allocationRows) {
          const list = allocations.get(reservationId) ?? [];
          list.push({ startsAt: startsAt.getTime(), endsAt: endsAt.getTime(), powerWatts });
          allocations.set(reservationId, list);
        }

        return {
          capturedAt, hubs, vehicles, bays, chargers,
          transfers: transfers.flatMap(({ status, history, ...transfer }) => status === "APPROVED" || status === "IN_PROGRESS"
            ? [{ ...transfer, status, startedAt: history[0]?.createdAt.getTime() }] : []),
          bookings: bookings.flatMap(({ status, startsAt, endsAt, pickupExpiresAt, rental, ...booking }) =>
            status === "CONFIRMED" || status === "ACTIVE" ? [{
              ...booking, status, startsAt: startsAt.getTime(), endsAt: endsAt.getTime(), pickupExpiresAt: pickupExpiresAt.getTime(),
              actualStartAt: rental?.startedAt.getTime() ?? null,
            }] : []),
          reservations: reservations.map(({ startsAt, endsAt, arrivalExpiresAt, checkedInAt, chargingSession, ...reservation }) => ({
            ...reservation, startsAt: startsAt.getTime(), endsAt: endsAt.getTime(),
            arrivalExpiresAt: arrivalExpiresAt?.getTime() ?? null, checkedInAt: checkedInAt?.getTime() ?? null,
            session: chargingSession && {
              status: chargingSession.status, startedAt: chargingSession.startedAt.getTime(),
              endedAt: chargingSession.endedAt?.getTime() ?? null, releasedAt: chargingSession.releasedAt?.getTime() ?? null,
            },
            allocations: allocations.get(reservation.id) ?? [],
          })),
          history: history.map(({ startsAt, pickupHubId, returnHubId, vehicle }) => ({
            at: startsAt.getTime(), pickupHubId, returnHubId, vehicleType: vehicle.type,
          })),
        };
      });
    },
  };
}

export type SimulationRepository = ReturnType<typeof createSimulationRepository>;
