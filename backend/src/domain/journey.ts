import type { ServiceStatus, VehicleType } from "@prisma/client";
import { distanceKm, isPoint, searchRadiusKm, type Point } from "./geography.js";

export const fullChargeRangeKm: Record<VehicleType, number> = {
  ELECTRIC_BICYCLE: 30,
  ELECTRIC_MOTORCYCLE: 60,
};
export const rideSpeedKmH: Record<VehicleType, number> = {
  ELECTRIC_BICYCLE: 18,
  ELECTRIC_MOTORCYCLE: 25,
};
const walkingSpeedKmH = 4.5;
export const batteryReservePercent = 10;
const maximumOptions = 6;

export interface JourneyVehicle {
  id: string;
  code: string;
  type: VehicleType;
  batteryLevel: number;
}

interface JourneyHubReference extends Point {
  slug: string;
  name: string;
}

export interface JourneyHub extends JourneyHubReference {
  rentalStatus: ServiceStatus;
  parkingStatus: ServiceStatus;
  availableParkingBays: number;
  vehicles: JourneyVehicle[];
}

interface DistanceAssessment {
  vehicleId: string;
  estimatedDistanceKm: number;
  estimatedRangeKm: number;
  requiredBatteryPercent: number;
  canComplete: boolean;
}

interface JourneySegment {
  mode: "WALK" | "RIDE";
  from: Point;
  to: Point;
  distanceKm: number;
  durationMinutes: number;
}

interface JourneyOption {
  id: string;
  pickupHub: JourneyHubReference;
  returnHub: JourneyHubReference;
  vehicle: JourneyVehicle;
  segments: [JourneySegment, JourneySegment, JourneySegment];
  distanceKm: number;
  durationMinutes: number;
  assessment: Pick<DistanceAssessment, "estimatedRangeKm" | "requiredBatteryPercent">;
}

interface JourneyPlan {
  options: JourneyOption[];
  distanceBasis: "STRAIGHT_LINE";
  reason?: string;
}

function round(value: number, decimals: number): number {
  return Number(value.toFixed(decimals));
}

export function assessVehicleDistance(vehicle: JourneyVehicle, travelKm: number): DistanceAssessment {
  const rangeAtFullCharge = fullChargeRangeKm[vehicle.type];
  const required = travelKm / rangeAtFullCharge * 100 + batteryReservePercent;
  return {
    vehicleId: vehicle.id,
    estimatedDistanceKm: round(travelKm, 3),
    estimatedRangeKm: round(rangeAtFullCharge * vehicle.batteryLevel / 100, 3),
    requiredBatteryPercent: Math.ceil(required),
    canComplete: vehicle.batteryLevel >= required,
  };
}

export function isInServiceArea(point: Point, hubs: readonly Point[]): boolean {
  return hubs.some((hub) => isPoint(hub) && distanceKm(point, hub) <= searchRadiusKm);
}

function nearby(point: Point, hubs: JourneyHub[]) {
  return hubs.filter(isPoint).map((hub) => ({ hub, distance: distanceKm(point, hub) }))
    .filter(({ distance }) => distance <= searchRadiusKm);
}

function point({ latitude, longitude }: Point): Point {
  return { latitude, longitude };
}

function hubReference({ slug, name, latitude, longitude }: JourneyHub): JourneyHubReference {
  return { slug, name, latitude, longitude };
}

function segment(mode: JourneySegment["mode"], from: Point, to: Point, distance: number, speed: number): JourneySegment {
  return { mode, from: point(from), to: point(to), distanceKm: distance, durationMinutes: distance / speed * 60 };
}

function bestVehiclePerType(vehicles: JourneyVehicle[]): JourneyVehicle[] {
  const ranked = vehicles.slice().sort((left, right) => right.batteryLevel - left.batteryLevel || left.code.localeCompare(right.code));
  const selected = new Map<VehicleType, JourneyVehicle>();
  for (const vehicle of ranked) {
    if (!selected.has(vehicle.type)) selected.set(vehicle.type, vehicle);
  }
  return [...selected.values()];
}

function displayEstimate(option: JourneyOption): JourneyOption {
  const [first, ride, last] = option.segments;
  const roundSegment = (leg: JourneySegment) => ({
    ...leg,
    distanceKm: round(leg.distanceKm, 3),
    durationMinutes: round(leg.durationMinutes, 1),
  });
  return {
    ...option,
    distanceKm: round(option.distanceKm, 3),
    durationMinutes: round(option.durationMinutes, 1),
    segments: [roundSegment(first), roundSegment(ride), roundSegment(last)],
  };
}

export function planJourney(origin: Point, destination: Point, hubs: JourneyHub[]): JourneyPlan {
  const distanceBasis = "STRAIGHT_LINE";
  const pickupHubs = nearby(origin, hubs).filter(({ hub }) => hub.rentalStatus === "AVAILABLE" && hub.vehicles.length > 0);
  if (!pickupHubs.length) {
    return { options: [], distanceBasis, reason: "Không tìm thấy Hub gần điểm xuất phát có xe phù hợp và khả dụng." };
  }

  const returnHubs = nearby(destination, hubs).filter(({ hub }) => hub.parkingStatus === "AVAILABLE" && hub.availableParkingBays > 0);
  if (!returnHubs.length) {
    return { options: [], distanceBasis, reason: "Không tìm thấy Hub gần điểm đến có thể tiếp nhận xe." };
  }

  const options: JourneyOption[] = [];
  for (const { hub: pickup, distance: firstWalk } of pickupHubs) {
    const vehicles = bestVehiclePerType(pickup.vehicles);
    for (const { hub: dropoff, distance: lastWalk } of returnHubs) {
      if (pickup.slug === dropoff.slug) continue;

      const rideKm = distanceKm(pickup, dropoff);
      for (const vehicle of vehicles) {
        const assessment = assessVehicleDistance(vehicle, rideKm);
        if (!assessment.canComplete) continue;

        const first = segment("WALK", origin, pickup, firstWalk, walkingSpeedKmH);
        const ride = segment("RIDE", pickup, dropoff, rideKm, rideSpeedKmH[vehicle.type]);
        const last = segment("WALK", dropoff, destination, lastWalk, walkingSpeedKmH);
        options.push({
          id: `${pickup.slug}:${dropoff.slug}:${vehicle.id}`,
          pickupHub: hubReference(pickup),
          returnHub: hubReference(dropoff),
          vehicle,
          segments: [first, ride, last],
          distanceKm: firstWalk + rideKm + lastWalk,
          durationMinutes: first.durationMinutes + ride.durationMinutes + last.durationMinutes,
          assessment: {
            estimatedRangeKm: assessment.estimatedRangeKm,
            requiredBatteryPercent: assessment.requiredBatteryPercent,
          },
        });
      }
    }
  }

  options.sort((left, right) => left.durationMinutes - right.durationMinutes
    || (left.segments[0].distanceKm + left.segments[2].distanceKm) - (right.segments[0].distanceKm + right.segments[2].distanceKm)
    || right.vehicle.batteryLevel - left.vehicle.batteryLevel
    || left.id.localeCompare(right.id));

  if (!options.length) {
    return { options: [], distanceBasis, reason: "Chưa có cặp Hub lấy và trả khác nhau với phương tiện đủ pin cho chặng đi xe." };
  }
  return { distanceBasis, options: options.slice(0, maximumOptions).map(displayEstimate) };
}
