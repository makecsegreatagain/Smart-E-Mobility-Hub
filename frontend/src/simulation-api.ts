import { requestData, type VehicleType } from './api'

export const simulationApi = '/operator/simulation'

export interface SimulationHub {
  id: string
  name: string
  latitude?: number
  longitude?: number
}

export interface SimulationScenario {
  hubId?: string
  durationHours: number
  seed: number
  syntheticRequestsPerHour: number
  vehicles?: { hubId: string; vehicleType: VehicleType; delta: number }[]
  speed?: { vehicleType: VehicleType; percent: number }[]
  demand?: { percent: number; hubId?: string; peak?: { startHour: number; endHour: number } }
  parking?: { hubId: string; delta: number }[]
  charging?: { hubId: string; hubPowerKw?: number; chargerPowerKw?: number; disabledChargers?: number }[]
}

export interface SimulationOptions {
  hubs: SimulationHub[]
  vehicleTypes: VehicleType[]
  defaults: Pick<SimulationScenario, 'durationHours' | 'seed' | 'syntheticRequestsPerHour'>
  limits: {
    minDurationHours: number
    maxDurationHours: number
    maxSyntheticRequestsPerHour: number
    maxEvents: number
    minDemandPercent: number
    maxDemandPercent: number
    minSpeedPercent: number
    maxSpeedPercent: number
    maxVehicleDelta: number
    maxParkingDelta: number
    maxHubPowerKw: number
    maxChargerPowerKw: number
    maxDisabledChargers: number
  }
  assumptions: string[]
  limitations: string[]
}

export interface SimulationSnapshot {
  id: string
  capturedAt: string
  expiresAt: string
  hubs: SimulationHub[]
  vehicleSupply: { hubId: string; vehicleType: VehicleType; total: number; available: number }[]
  counts: { hubs: number; vehicles: number; parkingBays: number; chargers: number; bookingCommitments: number; facilityCommitments: number; transfers: number }
  historicalCount: number
}

export interface SimulationRequest {
  snapshotId: string
  scenario: SimulationScenario
}

type Period = { startsAt: string; endsAt: string }
type Trips = { totalDemand: number; servedRequests: number; unservedRequests: number }

export interface SimulationMetrics extends Trips {
  successRate: number | null
  averageTravelMinutes: number | null
  vehicleUtilizationPercent: number | null
  parkingUtilizationPercent: number | null
  chargerUtilizationPercent: number | null
  estimatedChargingEnergyKWh: number
  chargingRequests: number
  chargingUnallocated: number
  chargingLimited: number
}

export interface SimulationChange {
  absolute: number | null
  relativePercent: number | null
  percentagePoints: number | null
}

type Comparison = { baseline: SimulationMetrics; scenario: SimulationMetrics; changes: Record<keyof SimulationMetrics, SimulationChange> }
type Shortages = Partial<Record<'SERVICE_UNAVAILABLE' | 'NO_VEHICLE' | 'LOW_BATTERY' | 'NO_PARKING', number>>
type Resources = { availableVehicles: number; freeBays: number; peakChargingWatts: number; hubMaxWatts: number }

export interface SimulationHubImpact extends Comparison {
  hubId: string
  name: string
  latitude: number
  longitude: number
  baselineShortages: Shortages
  scenarioShortages: Shortages
  resources: { baseline: Resources; scenario: Resources }
}

export interface SimulationResult extends Comparison {
  snapshot: SimulationSnapshot
  period: Period
  seed: number
  demand: { kind: 'HISTORICAL' | 'SYNTHETIC'; historicalSamples: number; baselineEvents: number; scenarioEvents: number }
  hubs: SimulationHubImpact[]
  timeline: { at: string; baseline: Trips; scenario: Trips }[]
  recommendations: { hubId: string | null; title: string; reason: string }[]
  assumptions: string[]
  limitations: string[]
  warnings: string[]
}

export interface SimulationValidation {
  valid: true
  period: Period
  warnings: string[]
}

export function captureSimulationSnapshot() {
  return requestData<SimulationSnapshot>(`${simulationApi}/snapshots`, { method: 'POST', body: {} })
}

export function validateSimulation(body: SimulationRequest) {
  return requestData<SimulationValidation>(`${simulationApi}/validate`, { method: 'POST', body })
}

export function runSimulation(body: SimulationRequest) {
  return requestData<SimulationResult>(`${simulationApi}/run`, { method: 'POST', body })
}
