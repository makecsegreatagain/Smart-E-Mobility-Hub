import { createHash } from "node:crypto";
import { honorsExistingCommitment } from "../domain/hub-service-availability.js";
import {
  allocationEnergyKWh, buildChargingPlan, intersectInterval,
  type ChargingDemand, type PowerAllocation, type PowerInterval,
} from "../domain/charging-planner.js";
import { effectiveParkingStatus } from "../domain/rental-availability.js";
import { HttpError } from "../http/errors.js";
import type {
  ChargingOperationsRepository, ChargingQueries, ChargingReservation,
} from "../repositories/charging-operations-repository.js";

export interface ChargingPlanInput extends PowerInterval {
  hubId: string;
  expectedVersion?: number;
  expectedFingerprint?: string;
  adjustments: { reservationId: string; maxPowerWatts?: number; priority?: number }[];
}

export interface ChargingConfigurationInput {
  expectedVersion: number;
  hubMaxWatts: number;
  chargers: { chargerId: string; maxPowerWatts: number }[];
}

export type ChargingAction = "start" | "stop" | "interrupt" | "release";

function absentHub(): never {
  throw new HttpError(404, "HUB_NOT_FOUND", "Không tìm thấy Hub.");
}

function absentReservation(): never {
  throw new HttpError(404, "RESERVATION_NOT_FOUND", "Không tìm thấy lượt đặt sạc.");
}

function conflict(code: string, message: string): never {
  throw new HttpError(409, code, message);
}

function checkVersion(expected: number | undefined, current: number) {
  if (expected !== current) conflict("CHARGING_VERSION_CONFLICT", "Lịch sạc đã thay đổi. Tải lại và xem trước phương án mới.");
}

function requireCharger(reservation: ChargingReservation) {
  if (!reservation.charger || reservation.charger.parkingBayId !== reservation.parkingBayId) {
    conflict("CHARGER_MISMATCH", "Bộ sạc và chỗ đỗ liên kết không khớp lượt đặt.");
  }
  return reservation.charger;
}

function interval(record: { startsAt: Date; endsAt: Date }): PowerInterval {
  return { startsAt: record.startsAt.getTime(), endsAt: record.endsAt.getTime() };
}

function allocationRows(reservation: ChargingReservation) {
  const { id: reservationId, chargerId, parkingBayId } = reservation;
  if (chargerId === null) return [];
  return reservation.chargingAllocations.map((allocation) => ({
    id: allocation.id, ...interval(allocation), reservationId, chargerId, parkingBayId, powerWatts: allocation.powerWatts,
  }));
}

function dates({ startsAt, endsAt }: PowerInterval) {
  return { startsAt: new Date(startsAt), endsAt: new Date(endsAt) };
}

function allocationView({ reservationId, chargerId, startsAt, endsAt, powerWatts }: PowerAllocation) {
  return { reservationId, chargerId, ...dates({ startsAt, endsAt }), powerWatts };
}

function sessionView(reservation: ChargingReservation, now: Date) {
  const session = reservation.chargingSession;
  if (!session) return null;
  const charger = requireCharger(reservation);
  const startsAt = session.startedAt.getTime();
  const endsAt = session.endedAt?.getTime() ?? now.getTime();
  const allocations = allocationRows(reservation);
  const energyKWh = allocationEnergyKWh(allocations, { startsAt, endsAt });
  const currentPowerWatts = session.endedAt ? 0 : (allocations.find((row) => row.startsAt <= endsAt && row.endsAt > endsAt)?.powerWatts ?? 0);
  return {
    ...session,
    reservationId: reservation.id,
    hub: { id: reservation.hub.id, slug: reservation.hub.slug, name: reservation.hub.name },
    charger: { id: charger.id, code: charger.code, status: charger.status },
    parkingBay: reservation.parkingBay,
    durationMinutes: Math.max(0, (endsAt - startsAt) / 60_000),
    energyKWh,
    currentPowerWatts,
    simulated: true,
  };
}

async function overview(database: ChargingQueries, hubId: string, now: Date) {
  const hub = await database.findHub(hubId) ?? absentHub();
  const { chargers, ...hubDetails } = hub;
  const reservations = await database.listReservations(hubId, now);
  return {
    hub: hubDetails,
    chargers,
    reservations: reservations.map((row) => ({
      id: row.id, status: row.status === "CONFIRMED" && row.endsAt <= now ? "ENDED" as const : row.status,
      startsAt: row.startsAt, endsAt: row.endsAt, vehicleType: row.vehicleType,
      chargerId: row.chargerId, parkingBayId: row.parkingBayId, session: sessionView(row, now),
    })),
    allocations: reservations.flatMap(allocationRows).map(allocationView),
    simulated: true,
  };
}

async function demandFor(
  database: ChargingQueries,
  reservation: ChargingReservation,
  period: PowerInterval,
  now: Date,
  adjustment?: ChargingPlanInput["adjustments"][number],
): Promise<ChargingDemand | null> {
  const { id: reservationId, charger, chargerId, parkingBayId, status, chargingSession, hub, vehicleType } = reservation;
  if (status !== "CONFIRMED" || !chargerId || (chargingSession && chargingSession.status !== "CHARGING")) return null;
  const reservationInterval = interval(reservation);
  if (adjustment?.maxPowerWatts !== undefined && (!charger || adjustment.maxPowerWatts > charger.maxPowerWatts)) {
    throw new HttpError(400, "CHARGING_ADJUSTMENT_TOO_HIGH", "Mức công suất điều chỉnh vượt giới hạn bộ sạc.");
  }
  const locked = chargingSession?.status === "CHARGING";
  if (locked && adjustment) conflict("CHARGING_SESSION_LOCKED", "Phiên đã bắt đầu giữ nguyên công suất phân bổ.");
  const maxPowerWatts = adjustment?.maxPowerWatts ?? charger?.maxPowerWatts ?? 0;
  const demand = { reservationId, chargerId, parkingBayId, ...reservationInterval, maxPowerWatts, priority: adjustment?.priority ?? 0, locked };
  if (locked) return demand;
  if (!honorsExistingCommitment(hub.chargingStatus) || !honorsExistingCommitment(hub.parkingStatus)) {
    return { ...demand, blockedReason: "Hub đang tạm ngưng dịch vụ sạc hoặc đỗ." };
  }
  if (!charger || charger.status !== "AVAILABLE" || charger.vehicleType !== vehicleType || charger.parkingBayId !== parkingBayId) {
    return { ...demand, blockedReason: "Bộ sạc chưa sẵn sàng hoặc không tương thích với lượt đặt." };
  }
  const window = intersectInterval(reservationInterval, period);
  const bay = window && await database.findBay(parkingBayId, now, window, reservationId);
  if (!bay || effectiveParkingStatus(bay) !== "AVAILABLE") {
    return { ...demand, blockedReason: "Chỗ đỗ đang có xe hoặc tài nguyên đã có cam kết khác." };
  }
  return demand;
}

function fingerprint(input: ChargingPlanInput, hubVersion: number, demands: ChargingDemand[], immutable: PowerAllocation[]) {
  return createHash("sha256").update(JSON.stringify([
    input.hubId, input.startsAt, input.endsAt, hubVersion, demands, immutable,
  ])).digest("hex");
}

async function plan(database: ChargingQueries, input: ChargingPlanInput, now: Date, save: boolean) {
  const hub = await database.findHub(input.hubId) ?? absentHub();
  if (save) checkVersion(input.expectedVersion, hub.chargingPlanVersion);
  const period = { startsAt: Math.max(input.startsAt, now.getTime()), endsAt: input.endsAt };
  if (period.startsAt >= period.endsAt) throw new HttpError(400, "CHARGING_PERIOD_ENDED", "Kỳ lập lịch phải có thời gian còn lại.");
  const reservations = await database.planningReservations(input.hubId, period);
  const adjustments = new Map(input.adjustments.map((adjustment) => [adjustment.reservationId, adjustment]));
  const demands: ChargingDemand[] = [];
  const immutable: PowerAllocation[] = [];
  for (const reservation of reservations) {
    const demand = await demandFor(database, reservation, period, now, adjustments.get(reservation.id));
    if (demand) {
      demands.push(demand);
      adjustments.delete(reservation.id);
      if (demand.locked) {
        for (const allocation of allocationRows(reservation)) {
          if (intersectInterval(allocation, period) && allocation.powerWatts > demand.maxPowerWatts) {
            conflict("CHARGING_CAPACITY_CONFLICT", "Công suất đã chốt vượt giới hạn bộ sạc hiện tại.");
          }
          immutable.push(allocation);
        }
      }
    }
  }
  if (adjustments.size) throw new HttpError(400, "CHARGING_ADJUSTMENT_NOT_FOUND", "Có lượt điều chỉnh nằm ngoài các yêu cầu sạc trong kỳ đã chọn.");
  const basis = fingerprint(input, hub.chargingPlanVersion, demands, immutable);
  if (save && input.expectedFingerprint !== undefined && basis !== input.expectedFingerprint) {
    conflict("CHARGING_PLAN_CHANGED", "Nhu cầu hoặc tài nguyên đã thay đổi. Xem lại phương án trước khi lưu.");
  }
  const result = buildChargingPlan(period, hub.chargingMaxWatts, demands, immutable);
  if (!result.feasible) conflict("CHARGING_CAPACITY_CONFLICT", "Các phiên đã bắt đầu vượt giới hạn công suất hoặc trùng tài nguyên.");

  let version = hub.chargingPlanVersion;
  if (save) {
    const replacedIds: string[] = [];
    const outside: PowerAllocation[] = [];
    for (const reservation of reservations) {
      if (reservation.chargingSession?.status === "CHARGING") continue;
      for (const allocation of allocationRows(reservation)) {
        if (!intersectInterval(allocation, period)) continue;
        replacedIds.push(allocation.id);
        if (allocation.startsAt < period.startsAt) outside.push({ ...allocation, endsAt: period.startsAt });
        if (allocation.endsAt > period.endsAt) outside.push({ ...allocation, startsAt: period.endsAt });
      }
    }
    await database.replacePlan(replacedIds, [...outside, ...result.newAllocations]);
    version = (await database.updateHub(hub.id)).chargingPlanVersion;
  }

  return {
    hubId: hub.id, ...dates(period), version, hubMaxWatts: hub.chargingMaxWatts, fingerprint: basis,
    allocations: result.allocations.map(allocationView),
    timeline: result.timeline.map((slot) => ({ ...slot, ...dates(slot) })),
    requests: result.requests,
    simulated: true,
  };
}

async function configure(database: ChargingQueries, hubId: string, input: ChargingConfigurationInput, now: Date) {
  const hub = await database.findHub(hubId) ?? absentHub();
  checkVersion(input.expectedVersion, hub.chargingPlanVersion);
  const caps = new Map(hub.chargers.map((charger) => [charger.id, charger.maxPowerWatts]));
  for (const charger of input.chargers) {
    if (!caps.has(charger.chargerId)) throw new HttpError(400, "CHARGER_WRONG_HUB", "Bộ sạc phải thuộc Hub đang chọn.");
    caps.set(charger.chargerId, charger.maxPowerWatts);
  }

  const reservations = await database.listReservations(hubId, now);
  const future = reservations.filter((reservation) => reservation.status === "CONFIRMED"
    && (!reservation.chargingSession || reservation.chargingSession.status === "CHARGING"))
    .flatMap(allocationRows).filter((allocation) => allocation.endsAt > now.getTime());
  const endsAt = future.reduce((end, allocation) => Math.max(end, allocation.endsAt), now.getTime());
  if (future.some((allocation) => allocation.powerWatts > (caps.get(allocation.chargerId) ?? 0))
    || (future.length && !buildChargingPlan({ startsAt: now.getTime(), endsAt }, input.hubMaxWatts, [], future).feasible)) {
    conflict("CHARGING_CAPACITY_CONFLICT", "Giới hạn mới thấp hơn lịch đã lưu. Điều chỉnh lịch trước khi giảm công suất.");
  }

  const changed = input.chargers.filter(({ chargerId, maxPowerWatts }) =>
    hub.chargers.find((charger) => charger.id === chargerId)?.maxPowerWatts !== maxPowerWatts);
  for (const charger of changed) await database.updateCharger(charger.chargerId, charger.maxPowerWatts);
  if (changed.length || hub.chargingMaxWatts !== input.hubMaxWatts) await database.updateHub(hubId, input.hubMaxWatts);
  return overview(database, hubId, now);
}

async function start(database: ChargingQueries, reservation: ChargingReservation, now: Date) {
  if (reservation.chargingSession?.status === "CHARGING") return false;
  if (reservation.chargingSession || reservation.status !== "CONFIRMED" || now < reservation.startsAt || now >= reservation.endsAt) {
    conflict("CHARGING_START_NOT_ALLOWED", "Chỉ bắt đầu một lần trong khung giờ của lượt đặt sạc đã xác nhận.");
  }
  const charger = requireCharger(reservation);
  if (!honorsExistingCommitment(reservation.hub.chargingStatus) || !honorsExistingCommitment(reservation.hub.parkingStatus)) {
    conflict("CHARGING_SERVICE_SUSPENDED", "Hub đang tạm ngưng dịch vụ sạc hoặc đỗ.");
  }
  if (charger.status !== "AVAILABLE" || charger.vehicleType !== reservation.vehicleType) {
    conflict("CHARGER_UNAVAILABLE", "Bộ sạc chưa sẵn sàng hoặc không tương thích.");
  }
  const bay = await database.findBay(reservation.parkingBayId, now, {
    startsAt: now.getTime(), endsAt: reservation.endsAt.getTime(),
  }, reservation.id);
  if (!bay || effectiveParkingStatus(bay) !== "AVAILABLE") {
    conflict("CHARGING_BAY_UNAVAILABLE", "Chỗ đỗ của bộ sạc không còn khả dụng.");
  }
  const current = reservation.chargingAllocations.find((item) => item.startsAt <= now && item.endsAt > now);
  if (!current || current.powerWatts <= 0 || current.powerWatts > Math.min(charger.maxPowerWatts, reservation.hub.chargingMaxWatts)) {
    conflict("CHARGING_POWER_REQUIRED", "Chưa có phân bổ công suất hợp lệ cho lượt đặt tại thời điểm hiện tại.");
  }
  await database.startSession(reservation, charger.id, now);
  return true;
}

async function end(database: ChargingQueries, reservation: ChargingReservation, action: "stop" | "interrupt", now: Date) {
  const session = reservation.chargingSession;
  const expected = action === "stop" ? "COMPLETED" : "INTERRUPTED";
  if (session?.status === expected) return false;
  if (session?.status !== "CHARGING") conflict("CHARGING_SESSION_NOT_ACTIVE", "Phiên sạc chưa bắt đầu hoặc đã được kết thúc.");
  await database.endSession(session.id, requireCharger(reservation).id, expected, now);
  return true;
}

async function release(database: ChargingQueries, reservation: ChargingReservation, now: Date) {
  const session = reservation.chargingSession;
  if (session?.releasedAt) return false;
  if (!session?.endedAt) conflict("CHARGING_RELEASE_NOT_ALLOWED", "Hãy kết thúc phiên sạc trước khi ghi nhận xe rời chỗ.");
  if (!await database.releaseBay(session.id, reservation.parkingBayId, reservation.id, now)) {
    conflict("CHARGING_BAY_OCCUPANCY_CHANGED", "Trạng thái chỗ đỗ đã thay đổi và chưa thể giải phóng.");
  }
  return true;
}

export function createChargingOperationsService(repository: ChargingOperationsRepository) {
  return {
    allHubs: () => repository.read((database) => database.listHubs()),
    overview: (hubId: string) => repository.read((database) => overview(database, hubId, new Date())),
    preview: (input: ChargingPlanInput) => repository.read((database) => plan(database, input, new Date(), false)),
    save: (input: ChargingPlanInput) => repository.write({ hubId: input.hubId }, (database) => plan(database, input, new Date(), true)),
    configure: (hubId: string, input: ChargingConfigurationInput) =>
      repository.write({ hubId }, (database) => configure(database, hubId, input, new Date())),
    sessions: (hubId?: string) => repository.read(async (database) => {
      if (hubId && !await database.findHub(hubId)) absentHub();
      const now = new Date();
      return (await database.listSessions(hubId)).flatMap((reservation) => sessionView(reservation, now) ?? []);
    }),
    userSession: (userId: string, reservationId: string) => repository.read(async (database) =>
      sessionView(await database.findReservation(reservationId, userId) ?? absentReservation(), new Date())),
    action: (reservationId: string, action: ChargingAction) => repository.write({ reservationId }, async (database) => {
      const reservation = await database.findReservation(reservationId) ?? absentReservation();
      const now = new Date();
      const changed = action === "start" ? await start(database, reservation, now)
        : action === "release" ? await release(database, reservation, now)
          : await end(database, reservation, action, now);
      if (!changed) return sessionView(reservation, now);
      await database.updateHub(reservation.hubId);
      return sessionView(await database.findReservation(reservationId) ?? absentReservation(), now);
    }),
  };
}

export type ChargingOperationsService = ReturnType<typeof createChargingOperationsService>;
