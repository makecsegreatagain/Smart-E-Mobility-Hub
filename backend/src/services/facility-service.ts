import { createHash } from "node:crypto";
import type { FacilityKind, VehicleType } from "@prisma/client";
import { acceptsNewCommitment, honorsExistingCommitment } from "../domain/hub-service-availability.js";
import { effectiveChargerStatus, effectiveParkingStatus, type ResourceInterval } from "../domain/rental-availability.js";
import { HttpError } from "../http/errors.js";
import type { FacilityInventory, FacilityRepository, FacilityReservationRecord } from "../repositories/facility-repository.js";

const arrivalWindowMs = 30 * 60_000;

interface Criteria {
  hubId: string;
  vehicleType: VehicleType;
  startsAt?: Date;
  endsAt: Date;
}

type Selection = Criteria & { resourceId: string };
type InventoryBay = FacilityInventory["parkingBays"][number];
type InventoryCharger = InventoryBay["chargers"][number];

const unavailability = {
  HUB_SERVICE_UNAVAILABLE: "Dịch vụ tại Hub chưa mở cho lượt đặt này.",
  PARKING_OCCUPIED: "Chỗ đỗ đang bị chiếm dụng.",
  PARKING_RESERVED: "Chỗ đỗ đã được giữ cho lượt thuê, lượt đỗ, lịch sạc hoặc điều chuyển.",
  PARKING_UNAVAILABLE: "Chỗ đỗ hiện không phục vụ.",
  CHARGER_INCOMPATIBLE: "Bộ sạc không tương thích với loại xe đã chọn.",
  CHARGER_UNAVAILABLE: "Bộ sạc đang hoạt động hoặc hiện không phục vụ.",
} as const;

function conflict(code: string, message: string): never {
  throw new HttpError(409, code, message);
}

function requiredInventory(inventory: FacilityInventory | null) {
  if (!inventory) throw new HttpError(404, "HUB_NOT_FOUND", "Không tìm thấy Hub đã chọn.");
  return inventory;
}

function requiredReservation(reservation: FacilityReservationRecord | null) {
  if (!reservation) throw new HttpError(404, "FACILITY_RESERVATION_NOT_FOUND", "Không tìm thấy lượt đặt của bạn.");
  return reservation;
}

function requestedInterval(input: Criteria, now: Date): ResourceInterval {
  const startsAt = input.startsAt ?? now;
  if (startsAt < now || input.endsAt <= startsAt) {
    throw new HttpError(400, "INVALID_RESERVATION_TIME", "Chọn thời điểm bắt đầu từ hiện tại và thời điểm kết thúc muộn hơn.");
  }
  return { startsAt, endsAt: input.endsAt };
}

function arrivalDeadline(kind: FacilityKind, { startsAt, endsAt }: ResourceInterval) {
  return kind === "PARKING" ? new Date(Math.min(startsAt.getTime() + arrivalWindowMs, endsAt.getTime())) : null;
}

function resourceOption(hub: FacilityInventory, vehicleType: VehicleType, bay: InventoryBay, charger?: InventoryCharger, existing = false) {
  const bayStatus = effectiveParkingStatus(bay);
  const parkingPermitted = (existing ? honorsExistingCommitment : acceptsNewCommitment)(hub.parkingStatus);
  let reasonCode: keyof typeof unavailability | undefined;
  if (!parkingPermitted || (charger && !acceptsNewCommitment(hub.chargingStatus))) {
    reasonCode = "HUB_SERVICE_UNAVAILABLE";
  } else if (charger && charger.vehicleType !== vehicleType) {
    reasonCode = "CHARGER_INCOMPATIBLE";
  } else if (charger && charger.status !== "AVAILABLE") {
    reasonCode = "CHARGER_UNAVAILABLE";
  } else if (bayStatus === "OCCUPIED") {
    reasonCode = "PARKING_OCCUPIED";
  } else if (bayStatus === "RESERVED") {
    reasonCode = "PARKING_RESERVED";
  } else if (bayStatus === "UNAVAILABLE") {
    reasonCode = "PARKING_UNAVAILABLE";
  }
  return {
    parkingBay: { id: bay.id, code: bay.code, status: bayStatus },
    charger: charger ? { ...charger, status: effectiveChargerStatus(charger, bayStatus) } : null,
    available: reasonCode === undefined,
    reasonCode,
    reason: reasonCode ? unavailability[reasonCode] : undefined,
  };
}

function resourceOptions(hub: FacilityInventory, kind: FacilityKind, vehicleType: VehicleType, existing = false) {
  if (kind === "PARKING") return hub.parkingBays.map((bay) => resourceOption(hub, vehicleType, bay, undefined, existing));
  return hub.parkingBays.flatMap((bay) => bay.chargers.map((charger) => resourceOption(hub, vehicleType, bay, charger)));
}

function selectedOption(hub: FacilityInventory, kind: FacilityKind, input: Selection, existing = false) {
  const option = resourceOptions(hub, kind, input.vehicleType, existing)
    .find((resource) => (kind === "CHARGING" ? resource.charger?.id : resource.parkingBay.id) === input.resourceId);
  if (!option) throw new HttpError(404, "FACILITY_RESOURCE_NOT_FOUND", "Không tìm thấy tài nguyên này tại Hub đã chọn.");
  if (option.reasonCode) conflict(option.reasonCode, unavailability[option.reasonCode]);
  return option;
}

function statusAt(reservation: FacilityReservationRecord, now: Date) {
  if (reservation.status !== "CONFIRMED") return reservation.status;
  if (reservation.kind === "PARKING" && reservation.arrivalExpiresAt && reservation.arrivalExpiresAt <= now) return "NO_SHOW";
  if (reservation.kind === "CHARGING" && reservation.endsAt <= now) return "ENDED";
  return reservation.status;
}

function reservationView(reservation: FacilityReservationRecord, now: Date) {
  const status = statusAt(reservation, now);
  const isParking = reservation.kind === "PARKING";
  const confirmed = status === "CONFIRMED";
  const checkedIn = status === "CHECKED_IN";
  const { id, kind, vehicleType, hub, startsAt, endsAt, arrivalExpiresAt, checkedInAt, checkedOutAt } = reservation;
  const parkingBay = {
    ...reservation.parkingBay,
    status: confirmed && !reservation.chargingSession?.releasedAt && reservation.parkingBay.status === "AVAILABLE"
      ? "RESERVED" as const : reservation.parkingBay.status,
  };
  const charger = reservation.charger && {
    ...reservation.charger,
    status: effectiveChargerStatus(reservation.charger, parkingBay.status),
  };
  return {
    id, kind, status, vehicleType, hub: { id: hub.id, slug: hub.slug, name: hub.name },
    parkingBay, charger, startsAt, endsAt, arrivalExpiresAt, checkedInAt, checkedOutAt,
    overdue: checkedIn && endsAt <= now,
    actions: {
      cancel: confirmed && (isParking || startsAt > now),
      checkIn: isParking && confirmed && startsAt <= now && honorsExistingCommitment(hub.parkingStatus),
      checkOut: isParking && checkedIn,
    },
  };
}

function requestFingerprint(input: Selection) {
  return createHash("sha256").update(JSON.stringify([
    input.hubId, input.vehicleType, input.resourceId, input.startsAt?.toISOString() ?? null, input.endsAt.toISOString(),
  ])).digest("hex");
}

export function createFacilityService(repository: FacilityRepository) {
  return {
    async list(userId: string, kind: FacilityKind) {
      const items = await repository.list(userId, kind);
      const now = new Date();
      return items.map((reservation) => reservationView(reservation, now));
    },
    async get(userId: string, kind: FacilityKind, id: string) {
      return reservationView(requiredReservation(await repository.find(id, userId, kind)), new Date());
    },
    async availability(kind: FacilityKind, criteria: Criteria) {
      const now = new Date();
      const interval = requestedInterval(criteria, now);
      const inventory = requiredInventory(await repository.readInventory(criteria.hubId, now, interval));
      return resourceOptions(inventory, kind, criteria.vehicleType);
    },
    async preview(kind: FacilityKind, input: Selection) {
      const now = new Date();
      const interval = requestedInterval(input, now);
      const inventory = requiredInventory(await repository.readInventory(input.hubId, now, interval));
      const { id, slug, name } = inventory;
      return {
        ...selectedOption(inventory, kind, input),
        hub: { id, slug, name },
        ...interval,
        arrivalExpiresAt: arrivalDeadline(kind, interval),
        vehicleType: input.vehicleType,
      };
    },
    create(userId: string, kind: FacilityKind, key: string, input: Selection) {
      const fingerprint = requestFingerprint(input);
      return repository.write({ hubId: input.hubId }, async (database) => {
        const now = new Date();
        const previous = await database.findReplay(userId, kind, key);
        if (previous) {
          if (previous.requestFingerprint !== fingerprint) {
            conflict("IDEMPOTENCY_KEY_REUSED", "Mã yêu cầu đã dùng cho một lựa chọn đặt chỗ khác.");
          }
          return { created: false, reservation: reservationView(previous, now) };
        }

        const interval = requestedInterval(input, now);
        const inventory = requiredInventory(await database.readInventory(input.hubId, now, interval));
        const option = selectedOption(inventory, kind, input);
        const reservation = await database.create({
          userId, kind, hubId: input.hubId, vehicleType: input.vehicleType,
          parkingBayId: option.parkingBay.id, chargerId: option.charger?.id, ...interval,
          arrivalExpiresAt: arrivalDeadline(kind, interval), idempotencyKey: key, requestFingerprint: fingerprint,
        });
        return { created: true, reservation: reservationView(reservation, now) };
      });
    },
    cancel(userId: string, kind: FacilityKind, id: string) {
      return repository.write({ reservationId: id }, async (database) => {
        const reservation = requiredReservation(await database.find(id, userId, kind));
        const now = new Date();
        const view = reservationView(reservation, now);
        if (view.status === "CANCELLED") return view;
        if (!view.actions.cancel) {
          conflict("FACILITY_CANCELLATION_NOT_ALLOWED", "Lượt đặt đã bắt đầu sử dụng hoặc đã qua thời hạn hủy.");
        }
        return reservationView(await database.cancel(id, now), now);
      });
    },
    checkIn(userId: string, id: string) {
      return repository.write({ reservationId: id }, async (database) => {
        const reservation = requiredReservation(await database.find(id, userId, "PARKING"));
        const now = new Date();
        const view = reservationView(reservation, now);
        if (view.status === "CHECKED_IN") return view;
        if (!view.actions.checkIn) {
          conflict("FACILITY_CHECK_IN_NOT_ALLOWED", "Chỉ có thể check-in lượt đặt còn hiệu lực trong khung giờ đến.");
        }
        const instant = { startsAt: now, endsAt: new Date(now.getTime() + 1) };
        const inventory = requiredInventory(await database.readInventory(reservation.hub.id, now, instant, id));
        selectedOption(inventory, "PARKING", {
          hubId: reservation.hub.id, vehicleType: reservation.vehicleType,
          resourceId: reservation.parkingBay.id, ...instant,
        }, true);
        return reservationView(await database.checkIn(reservation, now), now);
      });
    },
    checkOut(userId: string, id: string) {
      return repository.write({ reservationId: id }, async (database) => {
        const reservation = requiredReservation(await database.find(id, userId, "PARKING"));
        const now = new Date();
        const view = reservationView(reservation, now);
        if (view.status === "COMPLETED") return view;
        if (!view.actions.checkOut) conflict("FACILITY_CHECK_OUT_NOT_ALLOWED", "Chỉ có thể check-out sau khi đã check-in.");
        return reservationView(await database.checkOut(reservation, now), now);
      });
    },
  };
}

export type FacilityService = ReturnType<typeof createFacilityService>;
