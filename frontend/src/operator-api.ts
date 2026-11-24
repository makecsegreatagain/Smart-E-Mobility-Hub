import { requestData, type HubSummary, type IncidentStatus, type ServiceStatus, type VehicleType } from './api'

export type HubReference = Pick<HubSummary, 'id' | 'slug' | 'name'>
export type HubService = 'RENTAL' | 'PARKING' | 'CHARGING'
export type ResourceKind = 'VEHICLE' | 'PARKING_BAY' | 'CHARGER'
export type ResourceStatus = 'AVAILABLE' | 'RESERVED' | 'IN_USE' | 'OCCUPIED' | 'UNAVAILABLE'

export interface StatusCounts {
  vehicles: { total: number; available: number; acceptingNew: number; reserved: number; inUse: number; unavailable: number; activeRentals: number }
  parking: { total: number; available: number; acceptingNew: number; reserved: number; occupied: number; unavailable: number }
  charging: { total: number; available: number; acceptingNew: number; reserved: number; inUse: number; unavailable: number }
  incidents: { open: number; inProgress: number }
  battery: { low: number; sampleSize: number; average: number | null }
}

export interface OperatorHub extends HubSummary {
  managementVersion: number
  updatedAt: string
  breakdown: StatusCounts
}

export interface OperatorOverview {
  asOf: string
  hubs: OperatorHub[]
  totals: StatusCounts & { hubs: number }
  alerts: {
    kind: 'LOW_BATTERY' | 'SERVICE_STATUS' | 'OPEN_INCIDENTS' | 'NO_AVAILABILITY'
    hub: HubReference
    message: string
    href: string
  }[]
  lowBatteryThreshold: number
  coverage: { source: 'SQLITE_SNAPSHOT'; telemetryAvailable: boolean }
}

export interface OperatorResource {
  id: string
  kind: ResourceKind
  code: string
  hub: HubReference
  status: ResourceStatus
  physicalStatus: ResourceStatus
  availableForNewRequests: boolean
  updatedAt: string
  batteryLevel: number | null
  vehicleType: VehicleType | null
  parkingBayId: string | null
  activeRental?: boolean
}

export interface Commitment {
  id: string
  kind: 'BOOKING' | 'PARKING' | 'CHARGING'
  status: string
  startsAt: string
  endsAt: string
  resourceLabel: string
  activityStartedAt?: string | null
  activityEndedAt?: string | null
}

export interface OperatorResourceDetail extends OperatorResource {
  asOf: string
  commitments: Commitment[]
  incidents: { id: string; status: IncidentStatus; description: string; createdAt: string }[]
}

export interface OperatorHubDetail extends OperatorHub {
  asOf: string
  resources: OperatorResource[]
  serviceChanges: {
    id: string
    service: HubService
    fromStatus: ServiceStatus
    toStatus: ServiceStatus
    reason: string | null
    createdAt: string
  }[]
}

export interface ServiceProposal {
  hub: HubReference
  service: HubService
  currentStatus: ServiceStatus
  proposedStatus: ServiceStatus
  managementVersion: number
  affected: Commitment[]
}

export interface StatisticsMetrics {
  vehicleBookings: number
  rentalsCompleted: number
  parkingReservations: number
  parkingCheckIns: number
  chargingReservations: number
  chargingSessionsStarted: number
  rentalMinutes: number
  parkingMinutes: number
  chargingMinutes: number
}

export interface UsageStatistics {
  asOf: string
  period: { startsAt: string; endsAt: string }
  hubs: (StatisticsMetrics & { hub: HubReference })[]
  totals: StatisticsMetrics
  coverage: {
    state: 'RECORDED' | 'PARTIAL' | 'NO_DATA'
    dataThrough: string
    earliestRecordAt: string | null
    chargingSessions: 'RECORDED' | 'NO_DATA'
    historicalCapacity: 'UNAVAILABLE'
  }
}

export interface Tariff {
  id: string
  service: HubService
  version: number
  amountVnd: number
  effectiveAt: string
  createdAt: string
  tariffCode: string
}

export interface TariffHistory {
  asOf: string
  service: HubService
  current: Tariff | null
  versions: Tariff[]
}

export function updateHub(slug: string, body: { expectedVersion: number; name: string; address: string }) {
  return requestData<OperatorHubDetail>(`/operator/hubs/${encodeURIComponent(slug)}`, { method: 'PATCH', body })
}

export function updateHubService(slug: string, service: HubService, body: { expectedVersion: number; status: ServiceStatus; reason?: string }) {
  return requestData<{ hub: OperatorHubDetail; affected: Commitment[] }>(`/operator/hubs/${encodeURIComponent(slug)}/services/${service}`, { method: 'PATCH', body })
}

export function createTariff(body: { service: HubService; amountVnd: number; expectedVersion: number; effectiveAt?: string }) {
  return requestData<Tariff>('/operator/tariffs', { method: 'POST', body })
}

export function operatorResourcePath({ kind, id }: Pick<OperatorResource, 'kind' | 'id'>) {
  return `/operator/resources/${kind}/${encodeURIComponent(id)}`
}
