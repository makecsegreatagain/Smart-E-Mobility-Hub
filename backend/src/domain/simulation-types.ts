import type { ChargerStatus, ParkingBayStatus, ServiceStatus, VehicleStatus, VehicleType } from "@prisma/client";

export interface SimulationPeriod {
  startsAt: number;
  endsAt: number;
}

export interface SimulationHub {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  rentalStatus: ServiceStatus;
  parkingStatus: ServiceStatus;
  chargingStatus: ServiceStatus;
  chargingMaxWatts: number;
}

export interface SimulationVehicle {
  id: string;
  hubId: string;
  type: VehicleType;
  status: VehicleStatus;
  batteryLevel: number;
  parkingBayId: string | null;
}

export interface SimulationBay {
  id: string;
  hubId: string;
  status: ParkingBayStatus;
}

export interface SimulationCharger {
  id: string;
  hubId: string;
  parkingBayId: string;
  status: ChargerStatus;
  vehicleType: VehicleType;
  maxPowerWatts: number;
}

export interface SimulationBooking extends SimulationPeriod {
  id: string;
  vehicleId: string;
  pickupHubId: string;
  returnHubId: string;
  returnBayId: string;
  pickupExpiresAt: number;
  status: "CONFIRMED" | "ACTIVE";
  actualStartAt: number | null;
}

export interface SimulationReservation extends SimulationPeriod {
  id: string;
  hubId: string;
  parkingBayId: string;
  chargerId: string | null;
  vehicleType: VehicleType;
  kind: "PARKING" | "CHARGING";
  status: "CONFIRMED" | "CHECKED_IN" | "COMPLETED" | "CANCELLED";
  arrivalExpiresAt: number | null;
  checkedInAt: number | null;
  session: {
    status: "CHARGING" | "COMPLETED" | "INTERRUPTED";
    startedAt: number;
    endedAt: number | null;
    releasedAt: number | null;
  } | null;
  allocations: (SimulationPeriod & { powerWatts: number })[];
}

export interface SimulationHistoryTrip {
  at: number;
  pickupHubId: string;
  returnHubId: string;
  vehicleType: VehicleType;
}

export interface SimulationSnapshot {
  capturedAt: number;
  hubs: SimulationHub[];
  vehicles: SimulationVehicle[];
  bays: SimulationBay[];
  chargers: SimulationCharger[];
  bookings: SimulationBooking[];
  reservations: SimulationReservation[];
  transfers: { vehicleId: string; destinationBayId: string | null }[];
  history: SimulationHistoryTrip[];
}

export interface VehicleChange {
  hubId: string;
  vehicleType: VehicleType;
  delta: number;
}

export interface ParkingChange {
  hubId: string;
  delta: number;
}

export interface ChargingChange {
  hubId: string;
  hubPowerKw?: number;
  chargerPowerKw?: number;
  disabledChargers?: number;
}

export interface DemandChange {
  percent: number;
  hubId?: string;
  peak?: { startHour: number; endHour: number };
}

export interface SimulationScenario {
  hubId?: string;
  durationHours: number;
  seed: number;
  syntheticRequestsPerHour: number;
  vehicles: VehicleChange[];
  speed: { vehicleType: VehicleType; percent: number }[];
  demand?: DemandChange;
  parking: ParkingChange[];
  charging: ChargingChange[];
}

export interface DemandEvent {
  id: string;
  at: number;
  pickupHubId: string;
  returnHubId: string;
  vehicleType: VehicleType;
}

export type MobilityShortage = "SERVICE_UNAVAILABLE" | "NO_VEHICLE" | "LOW_BATTERY" | "NO_PARKING";

export interface MobilityTotals {
  totalDemand: number;
  servedRequests: number;
  unservedRequests: number;
  tripDurationMs: number;
  vehicleBusyMs: number;
  vehicleCapacityMs: number;
  parkingOccupiedMs: number;
  parkingCapacityMs: number;
  shortages: Record<MobilityShortage, number>;
}

export interface MobilityResult {
  totals: MobilityTotals;
  hubs: (MobilityTotals & { hubId: string; availableVehiclesAtEnd: number; freeBaysAtEnd: number })[];
  timeline: { at: number; totalDemand: number; servedRequests: number; unservedRequests: number }[];
}

export interface ChargingResult {
  hubs: {
    hubId: string;
    energyKWh: number;
    chargerBusyMs: number;
    chargerCapacityMs: number;
    requests: number;
    unallocated: number;
    limited: number;
    peakWatts: number;
    hubMaxWatts: number;
  }[];
}

export class SimulationInfeasibleError extends Error {}
