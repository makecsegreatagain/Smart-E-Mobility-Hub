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
  code?: string;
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
  transfers: {
    id?: string;
    vehicleId: string;
    destinationBayId: string | null;
    sourceHubId?: string;
    destinationHubId?: string;
    status?: "APPROVED" | "IN_PROGRESS";
    startedAt?: number;
  }[];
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
  durationMinutes?: number;
  source?: "GENERATED" | "MANUAL";
}

export interface ScenarioDemand extends DemandEvent {
  durationMinutes: number;
  source: "GENERATED" | "MANUAL";
}

export interface ScenarioTransfer {
  id: string;
  vehicleId: string;
  pickupHubId: string;
  returnHubId: string;
  at: number;
  durationMinutes: number;
}

export interface SimulationHubResources {
  hubId: string;
  totalVehicles: number;
  availableVehicles: number;
  reservedVehicles: number;
  parkingOccupied: number;
  parkingCapacity: number;
  chargingOccupied: number;
  chargingCapacity: number;
}

export interface SimulationTransit {
  id: string;
  vehicleId: string;
  pickupHubId: string;
  returnHubId: string;
  departedAt: number;
  arrivesAt: number | null;
  kind: "TRIP" | "TRANSFER";
}

export type SimulationEventType = "TRIP_REQUEST" | "TRIP_DEPARTURE" | "TRIP_ARRIVAL" | "VEHICLE_UNAVAILABLE"
  | "NO_AVAILABLE_VEHICLE" | "NO_PARKING_CAPACITY" | "CHARGER_CAPACITY_CONFLICT"
  | "TRANSFER_DEPARTURE" | "TRANSFER_ARRIVAL" | "FACILITY_START" | "FACILITY_END" | "SIMULATION_END";

export interface SimulationEvent {
  sequence: number;
  at: number;
  type: SimulationEventType;
  severity: "INFO" | "WARNING";
  result: "RECORDED" | "REJECTED" | "WAITING";
  description: string;
  hubId?: string;
  demandId?: string;
  vehicleId?: string;
  vehicleType?: VehicleType;
  pickupHubId?: string;
  returnHubId?: string;
  resources: SimulationHubResources[];
  departure?: SimulationTransit;
  arrivalVehicleId?: string;
}

export type SimulationEventEntry = Omit<SimulationEvent, "sequence" | "resources">;

export interface SimulationPlayback {
  initial: { hubs: SimulationHubResources[]; inTransit: SimulationTransit[] };
  events: SimulationEvent[];
  final: {
    hubs: SimulationHubResources[];
    inTransit: SimulationTransit[];
    eligibleVehicles: { id: string; hubId: string; vehicleType: VehicleType; batteryLevel: number }[];
    freeParking: { hubId: string; count: number }[];
  };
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
  conflicts?: { at: number; hubId: string; reservationId: string; reason: string; partial: boolean }[];
  poweredReservations?: string[];
}

export class SimulationInfeasibleError extends Error {}
