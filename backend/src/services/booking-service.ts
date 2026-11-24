import { createHash } from "node:crypto";
import { distanceKm, isPoint } from "../domain/geography.js";
import { acceptsNewCommitment, honorsExistingCommitment } from "../domain/hub-service-availability.js";
import { assessVehicleDistance } from "../domain/journey.js";
import { priceOfTariff, type TariffPrice } from "../domain/tariff.js";
import { HttpError } from "../http/errors.js";
import type { BookingRecord, BookingRepository, ReservationQueries } from "../repositories/booking-repository.js";

const pickupWindowMs = 30 * 60_000;

interface BookingInput {
  vehicleId: string;
  pickupHubId: string;
  returnHubId: string;
  startsAt?: Date;
  endsAt: Date;
}

interface Confirmation {
  hubId: string;
  vehicleCode: string;
}

function conflict(code: string, message: string): never {
  throw new HttpError(409, code, message);
}

function owned(booking: BookingRecord | null): BookingRecord {
  if (!booking) throw new HttpError(404, "BOOKING_NOT_FOUND", "Không tìm thấy lượt đặt xe của bạn.");
  return booking;
}

function statusAt(booking: BookingRecord, now: Date) {
  return booking.status === "CONFIRMED" && booking.pickupExpiresAt <= now ? "EXPIRED" : booking.status;
}

function canPickupVehicle(booking: BookingRecord) {
  return honorsExistingCommitment(booking.pickupHub.rentalStatus) && booking.vehicle.hubId === booking.pickupHub.id
    && booking.vehicle.status === "AVAILABLE";
}

function canReturnVehicle(booking: BookingRecord) {
  return honorsExistingCommitment(booking.returnHub.parkingStatus) && booking.returnBay.status === "AVAILABLE" && !booking.returnBay.vehicle
    && booking.returnBay.chargers.length === 0
    && booking.vehicle.status === "IN_USE";
}

function bookingView(booking: BookingRecord, now: Date) {
  const status = statusAt(booking, now);
  const active = status === "ACTIVE" && !!booking.rental && !booking.rental.returnedAt;
  const { id, code, type, batteryLevel } = booking.vehicle;
  const hubView = ({ id, slug, name }: { id: string; slug: string; name: string }) => ({ id, slug, name });
  const accepted = booking.acceptedTariffVersion && priceOfTariff(booking.acceptedTariffVersion);
  return {
    id: booking.id,
    status,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    pickupExpiresAt: booking.pickupExpiresAt,
    quote: accepted && quoteView(accepted),
    vehicle: { id, code, type, batteryLevel },
    pickupHub: hubView(booking.pickupHub),
    returnHub: hubView(booking.returnHub),
    returnBay: { id: booking.returnBay.id, code: booking.returnBay.code },
    rental: booking.rental,
    actions: {
      cancel: status === "CONFIRMED" && !booking.rental,
      pickup: status === "CONFIRMED" && !booking.rental && now >= booking.startsAt && canPickupVehicle(booking),
      extend: active,
      return: active && canReturnVehicle(booking),
    },
  };
}

function fingerprint({ vehicleId, pickupHubId, returnHubId, startsAt, endsAt, expected }: BookingInput & { expected?: TariffPrice }) {
  const selection = [vehicleId, pickupHubId, returnHubId, startsAt?.toISOString() ?? null, endsAt.toISOString()];
  const terms = expected ? [expected.tariffCode, expected.amountVnd] : [];
  return createHash("sha256").update(JSON.stringify([...selection, ...terms])).digest("hex");
}

function quoteView({ tariffCode, amountVnd }: TariffPrice): TariffPrice {
  return { tariffCode, amountVnd };
}

async function rentalPrice(database: ReservationQueries, now: Date) {
  const tariff = await database.findRentalTariff(now);
  if (!tariff) throw new HttpError(503, "TARIFF_UNAVAILABLE", "Chưa có biểu giá thuê xe mô phỏng. Vui lòng thử lại sau.");
  return priceOfTariff(tariff);
}

function overlaps(first: { startsAt: Date; endsAt: Date }, second: { startsAt: Date; endsAt: Date }) {
  return first.startsAt < second.endsAt && second.startsAt < first.endsAt;
}

function requireActive(booking: BookingRecord) {
  if (booking.status !== "ACTIVE" || !booking.rental || booking.rental.returnedAt) {
    conflict("RENTAL_NOT_ACTIVE", "Thao tác chỉ áp dụng cho lượt thuê đang hoạt động.");
  }
}

function validateConfirmation(booking: BookingRecord, input: Confirmation, hubId: string) {
  if (input.hubId !== hubId || input.vehicleCode !== booking.vehicle.code) {
    conflict("VEHICLE_CONFIRMATION_MISMATCH", "Hub hoặc mã xe xác nhận không khớp với lượt đặt.");
  }
}

async function checkReservation(database: ReservationQueries, input: BookingInput, now: Date) {
  const startsAt = input.startsAt ?? now;
  if (startsAt < now || input.endsAt <= startsAt) {
    throw new HttpError(400, "INVALID_BOOKING_TIME", "Chọn thời gian bắt đầu từ hiện tại và thời gian kết thúc sau thời gian bắt đầu.");
  }

  const vehicle = await database.findVehicle(input.vehicleId);
  if (!vehicle) throw new HttpError(404, "VEHICLE_NOT_FOUND", "Không tìm thấy phương tiện.");
  if (vehicle.transfers.length) conflict("VEHICLE_TRANSFER_HELD", "Xe đang được giữ cho một lượt điều chuyển.");
  if (vehicle.hub.id !== input.pickupHubId || !acceptsNewCommitment(vehicle.hub.rentalStatus)) {
    conflict("PICKUP_HUB_UNAVAILABLE", "Xe không sẵn sàng tại Hub lấy xe đã chọn. Hãy chọn phương án khác.");
  }

  const commitments = await database.listCommitments(input.vehicleId, now);
  const currentRental = commitments.find((commitment) => commitment.status === "ACTIVE");
  const managedRental = vehicle.status === "IN_USE" && currentRental && currentRental.endsAt > now;
  if (vehicle.status !== "AVAILABLE" && !managedRental) {
    conflict("VEHICLE_UNAVAILABLE", "Phương tiện hiện không thể đặt. Hãy chọn xe khác.");
  }
  if (commitments.some((commitment) => overlaps(commitment, { startsAt, endsAt: input.endsAt }))) {
    conflict("BOOKING_CONFLICT", "Phương tiện đã được giữ trong khoảng thời gian này.");
  }

  // The pickup location of later bookings must stay valid even if an earlier booking is cancelled.
  const changesEarlierLocation = commitments.some((commitment) => commitment.endsAt <= startsAt && commitment.returnHubId !== input.pickupHubId);
  const changesLaterLocation = input.returnHubId !== input.pickupHubId
    && commitments.some((commitment) => commitment.startsAt >= input.endsAt);
  if (changesEarlierLocation || changesLaterLocation) {
    conflict("VEHICLE_LOCATION_CONFLICT", "Hub lấy hoặc trả xe xung đột với cam kết vị trí của lượt đặt khác.");
  }

  const returnHub = await database.findReturnHub(input.returnHubId);
  if (!returnHub || !acceptsNewCommitment(returnHub.parkingStatus) || !isPoint(vehicle.hub) || !isPoint(returnHub)) {
    conflict("RETURN_HUB_UNAVAILABLE", "Hub trả xe đã chọn chưa thể tiếp nhận phương tiện.");
  }
  if (!assessVehicleDistance(vehicle, distanceKm(vehicle.hub, returnHub)).canComplete) {
    conflict("INSUFFICIENT_BATTERY", "Mức pin hiện tại chưa đáp ứng quãng đường ước tính giữa hai Hub.");
  }
  const returnBay = await database.findReturnBay(input.returnHubId, now);
  if (!returnBay) conflict("RETURN_CAPACITY_UNAVAILABLE", "Hub trả xe không còn chỗ có thể giữ.");

  const pickupExpiresAt = new Date(Math.min(input.endsAt.getTime(), startsAt.getTime() + pickupWindowMs));
  return { returnBayId: returnBay.id, startsAt, endsAt: input.endsAt, pickupExpiresAt };
}

export function createBookingService(repository: BookingRepository) {
  return {
    async list(userId: string) {
      const bookings = await repository.listOwned(userId);
      const now = new Date();
      return bookings.map((booking) => bookingView(booking, now));
    },
    async get(userId: string, id: string) {
      return bookingView(owned(await repository.findOwned(userId, id)), new Date());
    },
    preview(input: BookingInput) {
      return repository.readReservation(async (database) => {
        const now = new Date();
        const { startsAt, endsAt, pickupExpiresAt } = await checkReservation(database, input, now);
        return { startsAt, endsAt, pickupExpiresAt, quote: quoteView(await rentalPrice(database, now)) };
      });
    },
    async create(userId: string, idempotencyKey: string, input: BookingInput & { expected?: TariffPrice }) {
      const requestFingerprint = fingerprint(input);
      return repository.write({ vehicleId: input.vehicleId }, async (database) => {
        const now = new Date();
        const previous = await database.findByIdempotencyKey(userId, idempotencyKey);
        if (previous) {
          if (previous.requestFingerprint !== requestFingerprint) {
            conflict("IDEMPOTENCY_KEY_REUSED", "Mã yêu cầu đã được dùng với thông tin đặt xe khác.");
          }
          return { created: false, booking: bookingView(previous, now) };
        }

        if (!input.expected) {
          throw new HttpError(400, "BOOKING_QUOTE_REQUIRED", "Kiểm tra và xác nhận báo giá mô phỏng trước khi đặt xe.");
        }
        const price = await rentalPrice(database, now);
        if (input.expected.tariffCode !== price.tariffCode || input.expected.amountVnd !== price.amountVnd) {
          conflict("BOOKING_QUOTE_CHANGED", "Báo giá đã thay đổi. Xem và xác nhận báo giá mới trước khi đặt xe.");
        }
        const { returnBayId, startsAt, endsAt, pickupExpiresAt } = await checkReservation(database, input, now);
        const booking = await database.create({
          userId, vehicleId: input.vehicleId, pickupHubId: input.pickupHubId, returnHubId: input.returnHubId,
          returnBayId, startsAt, endsAt, pickupExpiresAt, idempotencyKey, requestFingerprint, acceptedTariffVersionId: price.tariffVersionId,
        });
        return { created: true, booking: bookingView(booking, now) };
      });
    },
    cancel(userId: string, id: string) {
      return repository.write({ bookingId: id }, async (database) => {
        const booking = owned(await database.findOwned(userId, id));
        const now = new Date();
        if (statusAt(booking, now) !== "CONFIRMED" || booking.rental) {
          conflict("CANCELLATION_NOT_ALLOWED", "Chỉ có thể hủy lượt đặt còn hiệu lực và chưa nhận xe.");
        }
        return bookingView(await database.cancel(id), now);
      });
    },
    pickup(userId: string, id: string, input: Confirmation) {
      return repository.write({ bookingId: id }, async (database) => {
        const booking = owned(await database.findOwned(userId, id));
        const now = new Date();
        if (statusAt(booking, now) !== "CONFIRMED" || booking.rental) {
          conflict("PICKUP_NOT_ALLOWED", "Lượt đặt đã hết hạn hoặc không còn ở trạng thái chờ nhận xe.");
        }
        if (now < booking.startsAt) conflict("OUTSIDE_PICKUP_WINDOW", "Chưa đến khung giờ nhận xe.");
        validateConfirmation(booking, input, booking.pickupHub.id);
        if (!canPickupVehicle(booking)) conflict("VEHICLE_UNAVAILABLE", "Xe chưa thể nhận tại Hub đã chọn.");
        return bookingView(await database.pickup(booking, now), now);
      });
    },
    extend(userId: string, id: string, endsAt: Date) {
      return repository.write({ bookingId: id }, async (database) => {
        const booking = owned(await database.findOwned(userId, id));
        const now = new Date();
        requireActive(booking);
        if (endsAt <= booking.endsAt || endsAt <= now) {
          throw new HttpError(400, "INVALID_EXTENSION_TIME", "Thời gian kết thúc mới phải sau thời gian hiện tại và giờ kết thúc đang lưu.");
        }

        const commitments = await database.listCommitments(booking.vehicle.id, now);
        if (commitments.some((commitment) => commitment.id !== id && overlaps(commitment, { startsAt: booking.endsAt, endsAt }))) {
          conflict("EXTENSION_CONFLICT", "Khoảng gia hạn xung đột với lượt đặt khác. Giờ kết thúc hiện tại vẫn được giữ.");
        }
        if (!acceptsNewCommitment(booking.pickupHub.rentalStatus) || !acceptsNewCommitment(booking.returnHub.parkingStatus)
          || !canReturnVehicle(booking)) {
          conflict("EXTENSION_RETURN_UNAVAILABLE", "Hub hoặc chỗ trả xe đang không khả dụng cho phần gia hạn.");
        }
        return bookingView(await database.extend(id, endsAt), now);
      });
    },
    returnVehicle(userId: string, id: string, input: Confirmation) {
      return repository.write({ bookingId: id }, async (database) => {
        const booking = owned(await database.findOwned(userId, id));
        const now = new Date();
        requireActive(booking);
        validateConfirmation(booking, input, booking.returnHub.id);
        if (!canReturnVehicle(booking)) {
          conflict("RETURN_HUB_UNAVAILABLE", "Hub hoặc chỗ trả xe chưa thể tiếp nhận. Lượt thuê vẫn đang hoạt động.");
        }
        return bookingView(await database.returnVehicle(booking, now), now);
      });
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
