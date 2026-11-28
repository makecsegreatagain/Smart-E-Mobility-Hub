import { requestData, type FacilityStatus, type ServiceStatus, type Vehicle, type VehicleType } from './api'

export type TransferStatus = 'PROPOSED' | 'APPROVED' | 'IN_PROGRESS' | 'COMPLETED' | 'REJECTED' | 'CANCELLED'
export type TransferAction = 'approve' | 'reject' | 'start' | 'complete' | 'cancel'
export interface TransferHub {
  id: string
  slug: string
  name: string
  latitude: number
  longitude: number
  rentalStatus: ServiceStatus
  parkingStatus: ServiceStatus
}
export interface Transfer {
  id: string
  status: TransferStatus
  version: number
  reason: string
  priority: number
  distanceKm: number
  plannedAt: string | null
  vehicle: Pick<Vehicle, 'id' | 'code' | 'type' | 'batteryLevel' | 'status'> & { hubId: string }
  sourceHub: TransferHub
  destinationHub: TransferHub
  destinationBay: { id: string; code: string } | null
  createdAt: string
  updatedAt: string
  history: { id: string; status: TransferStatus; version: number; note?: string | null; createdAt: string; operator: { id: string; displayName: string } }[]
  actions: Record<TransferAction, boolean>
}
export interface Distribution {
  asOf: string
  reserve: number
  hubs: {
    hub: TransferHub
    freeArrivalBays: number
    types: { vehicleType: VehicleType; total: number; available: number; upcomingPickups: number; recentPickups: number; target: number; shortage: number; surplus: number }[]
  }[]
}
export function generateTransfers(reserve: number) {
  return requestData<Transfer[]>('/operator/transfers/suggestions', { method: 'POST', body: { reserve } })
}
export function changeTransfer(id: string, action: TransferAction, input: { expectedVersion: number; confirmed?: boolean; note?: string }) {
  return requestData<Transfer>(`/operator/transfers/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: input })
}

export type ManualTransferHub = TransferHub & {
  freeArrivalBays: number; vehicles: Pick<Vehicle, 'id' | 'code' | 'type' | 'batteryLevel'>[]
}

export function createManualTransfer(input: { sourceHubId: string; destinationHubId: string; count: number; vehicleIds: string[]; plannedAt: string; confirmed: boolean }) {
  return requestData<Transfer[]>('/operator/transfers/manual', { method: 'POST', body: input })
}

export type SessionStatus = 'CHARGING' | 'COMPLETED' | 'INTERRUPTED'
export type ChargingAction = 'start' | 'stop' | 'interrupt' | 'release'
interface ChargingAsset { id: string; code: string; status: string }

export interface ChargingSession {
  id: string
  reservationId: string
  hub: { id: string; slug: string; name: string }
  charger: ChargingAsset
  parkingBay: ChargingAsset
  status: SessionStatus
  startedAt: string
  endedAt: string | null
  releasedAt: string | null
  durationMinutes: number
  energyKWh: number
  currentPowerWatts: number
  simulated: true
}
export interface ChargingReservationView {
  id: string
  status: FacilityStatus
  startsAt: string
  endsAt: string
  chargerId: string
  parkingBayId: string
  vehicleType: VehicleType
  session: ChargingSession | null
}
export interface ChargingAllocation {
  reservationId: string
  chargerId: string
  startsAt: string
  endsAt: string
  powerWatts: number
}
export interface ChargingOverview {
  hub: { id: string; slug: string; name: string; chargingStatus: ServiceStatus; parkingStatus: ServiceStatus; chargingMaxWatts: number; chargingPlanVersion: number }
  chargers: (ChargingAsset & { vehicleType: VehicleType; maxPowerWatts: number; parkingBay: ChargingAsset })[]
  reservations: ChargingReservationView[]
  allocations: ChargingAllocation[]
  simulated: true
}
export interface ChargingPlanInput {
  hubId: string
  startsAt: string
  endsAt: string
  adjustments?: { reservationId: string; maxPowerWatts?: number; priority?: number }[]
}
export interface ChargingPlan {
  fingerprint: string
  hubId: string
  startsAt: string
  endsAt: string
  version: number
  hubMaxWatts: number
  allocations: ChargingAllocation[]
  timeline: { startsAt: string; endsAt: string; powerWatts: number; remainingWatts: number }[]
  requests: { reservationId: string; chargerId: string; energyKWh: number; requestedKWh: number | null; estimatedCompletionAt: string | null; status: 'ALLOCATED' | 'PARTIAL' | 'PENDING'; reason?: string | null }[]
  simulated: true
}
export function previewCharging(input: ChargingPlanInput) {
  return requestData<ChargingPlan>('/operator/charging/plan/preview', { method: 'POST', body: input })
}
export function saveCharging(input: ChargingPlanInput & { expectedVersion: number; expectedFingerprint: string }) {
  return requestData<ChargingPlan>('/operator/charging/plan', { method: 'POST', body: input })
}
export function changeChargingSession(id: string, action: ChargingAction) {
  return requestData<ChargingSession>(`/operator/charging/sessions/${encodeURIComponent(id)}/${action}`, {
    method: 'POST', body: action === 'start' || action === 'release' ? { confirmed: true } : {},
  })
}
export function updateChargingConfig(id: string, input: { expectedVersion: number; hubMaxWatts: number; chargers: { chargerId: string; maxPowerWatts: number }[] }) {
  return requestData<ChargingOverview>(`/operator/charging/hubs/${encodeURIComponent(id)}/config`, { method: 'PATCH', body: input })
}

export type NoticeScope = 'ALL_USERS' | 'USER' | 'HUB'
export type NoticeStatus = 'DRAFT' | 'PUBLISHED' | 'WITHDRAWN'
export interface NoticeInput { title: string; content: string; scope: NoticeScope; targetUserId?: string; targetHubId?: string }
export interface NoticeHistory {
  version: number
  status: NoticeStatus
  title: string
  content: string
  scope: NoticeScope
  targetUserId: string | null
  targetHubId: string | null
  createdAt: string
}
export interface ServiceNotice extends NoticeHistory {
  id: string
  targetName: string | null
  updatedAt: string
  history: NoticeHistory[]
}
export interface NoticeTarget { id: string; name: string }
export function saveNotice(input: NoticeInput, key: string, existing?: { id: string; version: number }) {
  return existing
    ? requestData<ServiceNotice>(`/operator/notices/${encodeURIComponent(existing.id)}`, { method: 'PATCH', body: { ...input, expectedVersion: existing.version } })
    : requestData<ServiceNotice>('/operator/notices', { method: 'POST', body: input, idempotencyKey: key })
}
export function changeNoticeStatus(id: string, action: 'publish' | 'withdraw', expectedVersion: number) {
  return requestData<ServiceNotice>(`/operator/notices/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: { expectedVersion } })
}
