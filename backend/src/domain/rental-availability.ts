import type { ChargerStatus, FacilityReservationStatus, ParkingBayStatus, Prisma, VehicleStatus } from "@prisma/client";

export interface ResourceInterval {
  startsAt: Date;
  endsAt: Date;
}

export function liveConfirmedBooking(now: Date): Prisma.BookingWhereInput {
  return { status: "CONFIRMED", pickupExpiresAt: { gt: now } };
}

export function liveReturnHold(now: Date): Prisma.BookingWhereInput {
  return { OR: [{ status: "ACTIVE" }, liveConfirmedBooking(now)] };
}

export function liveTransferHold(excludedId?: string): Prisma.VehicleTransferWhereInput {
  return { id: excludedId ? { not: excludedId } : undefined, status: { in: ["APPROVED", "IN_PROGRESS"] } };
}

export function vehicleAvailabilityFields(now: Date) {
  return {
    bookings: { where: liveConfirmedBooking(now), take: 1, select: { id: true } },
    transfers: { where: liveTransferHold(), take: 1, select: { id: true } },
  } satisfies Prisma.VehicleSelect;
}

export function unreservedVehicle(now: Date, excludedTransferId?: string): Prisma.VehicleWhereInput {
  return {
    status: "AVAILABLE",
    bookings: { none: liveConfirmedBooking(now) },
    transfers: { none: liveTransferHold(excludedTransferId) },
  };
}

function occupiedFacilityHold(excludedId?: string): Prisma.FacilityReservationWhereInput {
  return {
    id: excludedId === undefined ? undefined : { not: excludedId },
    OR: [
      { status: "CHECKED_IN" },
      { kind: "CHARGING", chargingSession: { is: { releasedAt: null } } },
    ],
  };
}

export function liveFacilityHold(now: Date, interval?: ResourceInterval, excludedId?: string): Prisma.FacilityReservationWhereInput {
  return {
    id: excludedId === undefined ? undefined : { not: excludedId },
    OR: [
      occupiedFacilityHold(),
      {
        status: "CONFIRMED",
        startsAt: interval ? { lt: interval.endsAt } : undefined,
        endsAt: interval ? { gt: interval.startsAt } : undefined,
        OR: [
          { kind: "PARKING", arrivalExpiresAt: { gt: now } },
          { kind: "CHARGING", endsAt: { gt: now }, chargingSession: { is: null } },
        ],
      },
    ],
  };
}

export function releasableFacilityBay(bayId: string, departingReservationId: string): Prisma.ParkingBayWhereInput {
  return {
    id: bayId,
    status: "OCCUPIED",
    vehicle: null,
    chargers: { none: { status: "IN_USE" } },
    facilityReservations: { none: occupiedFacilityHold(departingReservationId) },
  };
}

export function parkingAvailabilityFields(now: Date, interval?: ResourceInterval, excludedId?: string) {
  return {
    returnBookings: { where: liveReturnHold(now), take: 1, select: { id: true } },
    facilityReservations: { where: liveFacilityHold(now, interval, excludedId), select: { status: true } },
    incomingTransfers: { where: liveTransferHold(), take: 1, select: { id: true } },
    vehicle: { select: { id: true } },
    chargers: { where: { status: "IN_USE" }, take: 1, select: { status: true } },
  } satisfies Prisma.ParkingBaySelect;
}

export function unheldParkingBay(now: Date, excludedTransferId?: string): Prisma.ParkingBayWhereInput {
  return {
    status: "AVAILABLE",
    vehicle: null,
    chargers: { none: { status: "IN_USE" } },
    returnBookings: { none: liveReturnHold(now) },
    facilityReservations: { none: liveFacilityHold(now) },
    incomingTransfers: { none: liveTransferHold(excludedTransferId) },
  };
}

export function effectiveVehicleStatus(vehicle: { status: VehicleStatus; bookings: unknown[]; transfers: unknown[] }): VehicleStatus {
  return vehicle.status === "AVAILABLE" && (vehicle.bookings.length > 0 || vehicle.transfers.length > 0) ? "RESERVED" : vehicle.status;
}

type ParkingAvailability = {
  status: ParkingBayStatus;
  returnBookings: unknown[];
  facilityReservations: { status: FacilityReservationStatus }[];
  incomingTransfers: unknown[];
  vehicle: object | null;
  chargers: { status: ChargerStatus }[];
};

export function effectiveParkingStatus(bay: ParkingAvailability): ParkingBayStatus | "RESERVED" {
  if (bay.status !== "AVAILABLE") return bay.status;
  if (bay.vehicle || bay.chargers.some(({ status }) => status === "IN_USE")
    || bay.facilityReservations.some(({ status }) => status === "CHECKED_IN")) return "OCCUPIED";
  return bay.returnBookings.length || bay.facilityReservations.length || bay.incomingTransfers.length ? "RESERVED" : "AVAILABLE";
}

export function effectiveChargerStatus(charger: { status: ChargerStatus }, parkingStatus?: ReturnType<typeof effectiveParkingStatus>): ChargerStatus | "RESERVED" {
  if (charger.status !== "AVAILABLE") return charger.status;
  if (parkingStatus === "RESERVED") return "RESERVED";
  return parkingStatus === "AVAILABLE" ? "AVAILABLE" : "UNAVAILABLE";
}
