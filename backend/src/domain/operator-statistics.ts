import type { OperatorManagementQueries } from "../repositories/operator-management-repository.js";

type Sources = Awaited<ReturnType<OperatorManagementQueries["statisticsSources"]>>;

function blankMetrics() {
  return {
    vehicleBookings: 0,
    rentalsCompleted: 0,
    parkingReservations: 0,
    parkingCheckIns: 0,
    chargingReservations: 0,
    chargingSessionsStarted: 0,
    rentalMinutes: 0,
    parkingMinutes: 0,
    chargingMinutes: 0,
  };
}

type Metrics = ReturnType<typeof blankMetrics>;

const minute = 60_000;

export function summarizeStatistics(
  { hubs, bookings, rentals, reservations, chargingSessions, earliest }: Sources,
  startsAt: Date,
  endsAt: Date,
  asOf: Date,
  dataThrough: Date,
) {
  const metrics = new Map(hubs.map(({ id }) => [id, blankMetrics()]));
  const inPeriod = (eventAt: Date) => eventAt >= startsAt && eventAt < dataThrough;
  const elapsed = (start: Date, end: Date | null) => Math.max(
    0, Math.min(end?.getTime() ?? dataThrough.getTime(), dataThrough.getTime()) - Math.max(start.getTime(), startsAt.getTime()),
  );
  for (const row of bookings) {
    const metric = metrics.get(row.pickupHubId);
    if (metric) metric.vehicleBookings++;
  }
  for (const rental of rentals) {
    const metric = metrics.get(rental.booking.pickupHubId);
    if (!metric) continue;
    if (rental.returnedAt && inPeriod(rental.returnedAt)) metric.rentalsCompleted++;
    if (rental.startedAt) metric.rentalMinutes += elapsed(rental.startedAt, rental.returnedAt) / minute;
  }
  for (const reservation of reservations) {
    const metric = metrics.get(reservation.hubId);
    if (!metric) continue;
    if (reservation.kind === "CHARGING") {
      metric.chargingReservations++;
      continue;
    }
    if (inPeriod(reservation.createdAt)) metric.parkingReservations++;
    if (reservation.checkedInAt) {
      if (inPeriod(reservation.checkedInAt)) metric.parkingCheckIns++;
      metric.parkingMinutes += elapsed(reservation.checkedInAt, reservation.checkedOutAt) / minute;
    }
  }
  for (const { reservation, startedAt, endedAt } of chargingSessions) {
    const metric = metrics.get(reservation.hubId);
    if (!metric) continue;
    if (inPeriod(startedAt)) metric.chargingSessionsStarted++;
    metric.chargingMinutes += elapsed(startedAt, endedAt) / minute;
  }
  const totals = blankMetrics();
  const keys = Object.keys(totals) as (keyof Metrics)[];
  const hubMetrics = hubs.map((hub) => {
    const row = metrics.get(hub.id) ?? blankMetrics();
    for (const key of keys) totals[key] += row[key];
    return { hub, ...roundDuration(row) };
  });
  const noData = !keys.some((name) => totals[name] > 0);
  const partial = !earliest || startsAt < earliest || dataThrough < endsAt;
  return {
    asOf,
    period: { startsAt, endsAt },
    hubs: hubMetrics,
    totals: roundDuration(totals),
    coverage: {
      state: noData ? "NO_DATA" as const : partial ? "PARTIAL" as const : "RECORDED" as const,
      dataThrough,
      earliestRecordAt: earliest,
      chargingSessions: totals.chargingSessionsStarted > 0 || totals.chargingMinutes > 0 ? "RECORDED" as const : "NO_DATA" as const,
      historicalCapacity: "UNAVAILABLE" as const,
    },
  };
}

function roundDuration(metrics: Metrics): Metrics {
  return {
    ...metrics,
    rentalMinutes: Math.round(metrics.rentalMinutes * 100) / 100,
    parkingMinutes: Math.round(metrics.parkingMinutes * 100) / 100,
    chargingMinutes: Math.round(metrics.chargingMinutes * 100) / 100,
  };
}
