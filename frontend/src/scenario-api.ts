import { requestData, type ServiceStatus, type VehicleType } from './api'
import { simulationApi, type SimulationSnapshot } from './simulation-api'

export type Period = { startsAt: number; endsAt: number }
export type Resources = {
  hubId: string; totalVehicles: number; availableVehicles: number; reservedVehicles: number
  parkingOccupied: number; parkingCapacity: number; chargingOccupied: number; chargingCapacity: number
}
export type ScenarioHub = {
  id: string; name: string; latitude: number; longitude: number
  rentalStatus: ServiceStatus; parkingStatus: ServiceStatus; chargingStatus: ServiceStatus
}
export type Transit = {
  id: string; vehicleId: string; pickupHubId: string; returnHubId: string
  departedAt: number; arrivesAt: number | null; kind: 'TRIP' | 'TRANSFER'
}
export type ReplayState = { hubs: Resources[]; inTransit: Transit[] }
export type ScenarioSnapshot = SimulationSnapshot & {
  hubs: ScenarioHub[]; resources: ReplayState
  vehicles: { id: string; code: string; hubId: string; type: VehicleType; status: string; batteryLevel: number }[]
  transferMinimumBattery: number
  commitments: { parking: number; charging: number }
}
export type ScenarioSettings = {
  horizonMinutes: number; seed: number; intensity: 'LOW' | 'NORMAL' | 'HIGH' | 'CUSTOM'; requestsPerHubHour: number
}
export type Movement = { id: string; pickupHubId: string; returnHubId: string; at: number; durationMinutes: number }
export type Demand = Movement & { vehicleType: VehicleType; source: 'GENERATED' | 'MANUAL' }
export type ExistingDemand = Movement & {
  vehicleType: VehicleType | null; source: 'EXISTING_BOOKING'; arrivesAt: number
  status: 'ACTIVE' | 'CONFIRMED'; vehicleId: string; vehicleCode?: string
}
export type SimulatedTransfer = Movement & { vehicleId: string }
export type SimulatedTransferOutcome = SimulatedTransfer & {
  status: 'NOT_STARTED' | 'IN_TRANSIT' | 'ARRIVED' | 'WAITING' | 'REJECTED'
  reason?: string
}
export type ScenarioDraft = {
  settings: ScenarioSettings; period: Period; demands: Demand[]; existing: ExistingDemand[]
  source: 'HISTORICAL_PROFILE' | 'SYNTHETIC'; historicalSamples: number; capped: boolean
}
export type ScenarioEvent = {
  sequence: number; at: number; type: 'TRIP_REQUEST' | 'TRIP_DEPARTURE' | 'TRIP_ARRIVAL' | 'VEHICLE_UNAVAILABLE'
    | 'NO_AVAILABLE_VEHICLE' | 'NO_PARKING_CAPACITY' | 'CHARGER_CAPACITY_CONFLICT' | 'TRANSFER_DEPARTURE'
    | 'TRANSFER_ARRIVAL' | 'FACILITY_START' | 'FACILITY_END' | 'SIMULATION_END'
  severity: 'INFO' | 'WARNING'; result: 'RECORDED' | 'REJECTED' | 'WAITING'; description: string
  hubId?: string; demandId?: string; vehicleId?: string; pickupHubId?: string; returnHubId?: string
  departure?: Transit; arrivalVehicleId?: string; resources: Resources[]
}
export type ScenarioResult = {
  snapshotId: string; version: string; seed: number; period: Period; initial: ReplayState; events: ScenarioEvent[]
  transferOutcomes: SimulatedTransferOutcome[]
  totals: { demands: number; existing: number; generated: number; manual: number; successful: number; rejected: number; inTransit: number; serviceRate: number | null; incidents: number }
  hubs: (Resources & { initialVehicles: number; departures: number; arrivals: number; rejected: number; unmet: number })[]
  recommendations: {
    items: { sourceHubId: string; destinationHubId: string; vehicleType: VehicleType; vehicleIds: string[]; departAt: number; durationMinutes: number; reason: string; availableAfter: number }[]
    emptyReason: string | null
  }
}

export function latestScenarioSnapshot() {
  return requestData<ScenarioSnapshot | null>(`${simulationApi}/snapshots/latest`)
}

export function captureScenarioSnapshot() {
  return requestData<ScenarioSnapshot>(`${simulationApi}/snapshots`, { method: 'POST', body: {} })
}

export function generateScenario(id: string, settings: Partial<ScenarioSettings> = {}) {
  return requestData<ScenarioDraft>(`${simulationApi}/snapshots/${encodeURIComponent(id)}/draft`, { method: 'POST', body: settings })
}

export function executeScenario(id: string, body: { settings: ScenarioSettings; demands: Demand[]; transfers: SimulatedTransfer[] }) {
  return requestData<ScenarioResult>(`${simulationApi}/snapshots/${encodeURIComponent(id)}/run`, { method: 'POST', body })
}
