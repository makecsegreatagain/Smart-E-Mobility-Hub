export type ServiceStatus = 'AVAILABLE' | 'RESTRICTED' | 'SUSPENDED'
export type VehicleType = 'ELECTRIC_BICYCLE' | 'ELECTRIC_MOTORCYCLE'
export type VehicleStatus = 'AVAILABLE' | 'RESERVED' | 'IN_USE' | 'UNAVAILABLE'
export type AccountRole = 'USER' | 'OPERATOR'

export interface Point {
  latitude: number
  longitude: number
}

export interface CampusLocation extends Point {
  id: string
  name: string
  address: string
  hubSlug: string
}

export interface Account {
  id: string
  email: string
  displayName: string
  role: AccountRole
}

export interface Credentials {
  email: string
  password: string
}

export interface HubCounts {
  vehicles: number
  availableVehicles: number
  parkingBays: number
  availableParkingBays: number
  chargers: number
  availableChargers: number
}

export interface HubSummary extends Point {
  id: string
  slug: string
  name: string
  address: string
  kind: 'UNIVERSITY' | 'DORMITORY' | 'METRO'
  rentalStatus: ServiceStatus
  parkingStatus: ServiceStatus
  chargingStatus: ServiceStatus
  counts: HubCounts
}

export interface Vehicle {
  id: string
  code: string
  type: VehicleType
  batteryLevel: number
  status: VehicleStatus
  rentable?: boolean
  hub: Pick<HubSummary, 'slug' | 'name'>
}

export interface NearbyHub extends HubSummary {
  distanceKm: number
}

export interface VehicleAssessment {
  vehicleId: string
  estimatedDistanceKm: number
  estimatedRangeKm: number
  requiredBatteryPercent: number
  canComplete: boolean
}

export interface JourneySegment {
  mode: 'WALK' | 'RIDE'
  from: Point
  to: Point
  distanceKm: number
  durationMinutes: number
}

export interface JourneyOption {
  id: string
  pickupHub: Pick<HubSummary, 'slug' | 'name' | 'latitude' | 'longitude'>
  returnHub: Pick<HubSummary, 'slug' | 'name' | 'latitude' | 'longitude'>
  vehicle: Pick<Vehicle, 'id' | 'code' | 'type' | 'batteryLevel'>
  segments: JourneySegment[]
  distanceKm: number
  durationMinutes: number
  assessment: Pick<VehicleAssessment, 'estimatedRangeKm' | 'requiredBatteryPercent'>
}

export interface JourneyResult {
  options: JourneyOption[]
  reason?: string
}

export interface HubDetail extends HubSummary {
  vehicles: Vehicle[]
  parkingBays: { id: string; code: string; status: 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'UNAVAILABLE' }[]
  chargers: {
    id: string
    code: string
    status: 'AVAILABLE' | 'RESERVED' | 'IN_USE' | 'UNAVAILABLE'
    vehicleType: VehicleType
    parkingBayId: string
  }[]
}

export type BookingStatus = 'CONFIRMED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED'

export interface Booking {
  id: string
  status: BookingStatus
  startsAt: string
  endsAt: string
  pickupExpiresAt: string
  quote: BookingQuote | null
  vehicle: Pick<Vehicle, 'id' | 'code' | 'type' | 'batteryLevel'>
  pickupHub: Pick<HubSummary, 'id' | 'slug' | 'name'>
  returnHub: Pick<HubSummary, 'id' | 'slug' | 'name'>
  returnBay: { id: string; code: string }
  rental: { id: string; startedAt: string; returnedAt: string | null } | null
  actions: { cancel: boolean; pickup: boolean; extend: boolean; return: boolean }
}

export interface BookingInput {
  vehicleId: string
  pickupHubId: string
  returnHubId: string
  startsAt?: string
  endsAt: string
}

export interface BookingQuote { tariffCode: string; amountVnd: number }
export type BookingPreview = Pick<Booking, 'startsAt' | 'endsAt' | 'pickupExpiresAt'> & { quote: BookingQuote }
export type QuotedBookingInput = BookingInput & { expectedTariffCode: string; expectedAmountVnd: number }

export interface HandoffInput {
  hubId: string
  vehicleCode: string
  confirmed: true
}

export type FacilityKind = 'PARKING' | 'CHARGING'
export type FacilityAction = 'cancel' | 'checkIn' | 'checkOut'
export type FacilityStatus = 'CONFIRMED' | 'CHECKED_IN' | 'COMPLETED' | 'CANCELLED' | 'NO_SHOW' | 'ENDED'
export const facilityPath: Record<FacilityKind, '/parking' | '/charging'> = { PARKING: '/parking', CHARGING: '/charging' }

export interface FacilityQuery {
  hubId: string
  vehicleType: VehicleType
  startsAt?: string
  endsAt: string
}

export type FacilityInput = FacilityQuery & ({ parkingBayId: string; chargerId?: never } | { chargerId: string; parkingBayId?: never })

export interface FacilityResource {
  parkingBay: HubDetail['parkingBays'][number]
  charger?: Omit<HubDetail['chargers'][number], 'parkingBayId'> | null
  available: boolean
  reason?: string
}

export interface FacilityPreview extends FacilityResource {
  hub: Pick<HubSummary, 'id' | 'slug' | 'name'>
  vehicleType: VehicleType
  startsAt: string
  endsAt: string
  arrivalExpiresAt: string | null
}

export interface FacilityReservation extends Omit<FacilityPreview, 'available' | 'reason'> {
  id: string
  kind: FacilityKind
  status: FacilityStatus
  checkedInAt: string | null
  checkedOutAt: string | null
  overdue: boolean
  actions: Record<FacilityAction, boolean>
}

export type PaymentIntent = { service: FacilityKind | 'RENTAL'; referenceId: string }
export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED'
export type PaymentOutcome = 'SUCCESS' | 'FAILURE' | 'CANCEL'
interface PaymentDescription extends PaymentIntent {
  description: string
  amountVnd: number
  tariffCode: string
}
export interface PaymentQuote extends PaymentDescription {
  chargeId: string | null
  pendingTransactionId: string | null
  status: 'UNPAID' | PaymentStatus
  payable: boolean
  mode: 'MOCK'
}
export interface PaymentTransaction extends PaymentDescription {
  id: string
  chargeId: string
  status: PaymentStatus
  createdAt: string
  resolvedAt: string | null
  mode: 'MOCK'
}

export type NotificationTopic = 'BOOKING' | 'PARKING' | 'CHARGING' | 'PAYMENT' | 'INCIDENT'

export interface PersonalNotification {
  id: string
  topic: NotificationTopic
  title: string
  summary: string
  body: string
  href?: string | null
  createdAt: string
}

export type IncidentResourceKind = 'VEHICLE' | 'HUB' | 'PARKING_BAY' | 'CHARGER' | 'BOOKING' | 'RESERVATION'
export type IncidentStatus = 'OPEN' | 'IN_PROGRESS' | 'RESOLVED'
export type IncidentCategory = 'EQUIPMENT' | 'AVAILABILITY' | 'SERVICE' | 'OTHER'

export interface IncidentResource {
  id: string
  label: string
}

export interface IncidentHistoryEntry {
  id: string
  status: IncidentStatus
  category: IncidentCategory | null
  note: string | null
  resolution: string | null
  createdAt: string
}

export interface Incident {
  id: string
  resource: IncidentResource & { kind: IncidentResourceKind }
  description: string
  status: IncidentStatus
  category: IncidentCategory | null
  resolution: string | null
  version: number
  createdAt: string
  updatedAt: string
  history: IncidentHistoryEntry[]
}

export interface OperatorIncident extends Incident {
  reporter: { id: string; displayName: string; email: string }
}

export interface IncidentInput {
  resourceKind: IncidentResourceKind
  resourceId: string
  description: string
}

export interface IncidentUpdateInput {
  expectedVersion: number
  status?: IncidentStatus
  category?: IncidentCategory | null
  note?: string
  resolution?: string
}

export class ApiError extends Error {
  constructor(readonly status: number, message = 'Không thể xử lý yêu cầu. Vui lòng thử lại.', readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH'
  signal?: AbortSignal
  body?: object | string
  idempotencyKey?: string
}

async function request(path: string, { method = 'GET', signal, body, idempotencyKey }: RequestOptions = {}): Promise<Response> {
  const headers = new Headers({ Accept: 'application/json' })
  if (method !== 'GET') headers.set('X-CSRF-Protection', '1')
  if (body) headers.set('Content-Type', 'application/json')
  if (idempotencyKey) headers.set('Idempotency-Key', idempotencyKey)

  const response = await fetch(`/api${path}`, {
    method,
    signal,
    headers,
    body: typeof body === 'string' ? body : body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
    cache: 'no-store',
  })

  if (!response.ok) {
    const payload: { error?: { message?: unknown; code?: unknown } } | null = await response.json().catch(() => null)
    const message = payload?.error?.message
    const code = payload?.error?.code
    throw new ApiError(response.status, typeof message === 'string' ? message : undefined, typeof code === 'string' ? code : undefined)
  }

  return response
}

export async function requestData<T>(path: string, options?: RequestOptions): Promise<T> {
  const response = await request(path, options)
  const payload: { data: T } = await response.json()
  if (!payload || !Object.hasOwn(payload, 'data')) throw new Error('Invalid API response')
  return payload.data
}

export function getData<T>(path: string, signal: AbortSignal): Promise<T> {
  return requestData<T>(path, { signal })
}

export function postData<T>(path: string, body: string, signal: AbortSignal): Promise<T> {
  return requestData<T>(path, { method: 'POST', body, signal })
}

export function registerAccount(input: Credentials & { displayName: string }) {
  return requestData<Account>('/auth/register', { method: 'POST', body: input })
}

export function loginAccount(input: Credentials) {
  return requestData<Account>('/auth/login', { method: 'POST', body: input })
}

export function updateAccount(displayName: string) {
  return requestData<Account>('/auth/me', { method: 'PATCH', body: { displayName } })
}

export async function logoutAccount() {
  await request('/auth/logout', { method: 'POST' })
}

export function createBooking(input: QuotedBookingInput, idempotencyKey: string) {
  return requestData<Booking>('/bookings', { method: 'POST', body: input, idempotencyKey })
}

export function previewBooking(input: BookingInput) {
  return requestData<BookingPreview>('/bookings/preview', { method: 'POST', body: input })
}

export function cancelBooking(id: string) {
  return requestData<Booking>(`/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' })
}

export function pickUpVehicle(id: string, input: HandoffInput) {
  return requestData<Booking>(`/bookings/${encodeURIComponent(id)}/pickup`, { method: 'POST', body: input })
}

export function extendRental(id: string, endsAt: string) {
  return requestData<Booking>(`/bookings/${encodeURIComponent(id)}/extend`, { method: 'PATCH', body: { endsAt } })
}

export function returnVehicle(id: string, input: HandoffInput) {
  return requestData<Booking>(`/bookings/${encodeURIComponent(id)}/return`, { method: 'POST', body: input })
}

export function findFacilityAvailability(kind: FacilityKind, body: FacilityQuery) {
  return requestData<FacilityResource[]>(`${facilityPath[kind]}/availability`, { method: 'POST', body })
}

export function previewFacilityReservation(kind: FacilityKind, body: FacilityInput) {
  return requestData<FacilityPreview>(`${facilityPath[kind]}/preview`, { method: 'POST', body })
}

export function createFacilityReservation(kind: FacilityKind, body: FacilityInput, idempotencyKey: string) {
  return requestData<FacilityReservation>(facilityPath[kind], { method: 'POST', body, idempotencyKey })
}

const facilityActionPaths: Record<FacilityAction, string> = { cancel: 'cancel', checkIn: 'check-in', checkOut: 'check-out' }

export function updateFacilityReservation(kind: FacilityKind, id: string, action: FacilityAction) {
  return requestData<FacilityReservation>(`${facilityPath[kind]}/${encodeURIComponent(id)}/${facilityActionPaths[action]}`, { method: 'POST' })
}

export function createPayment(body: PaymentIntent & { expectedTariffCode: string; expectedAmountVnd: number }, idempotencyKey: string) {
  return requestData<PaymentTransaction>('/payments', { method: 'POST', body, idempotencyKey })
}

export function confirmPayment(id: string, outcome: PaymentOutcome) {
  return requestData<PaymentTransaction>(`/payments/${encodeURIComponent(id)}/confirm`, { method: 'POST', body: { outcome } })
}

export function createIncident(input: IncidentInput, idempotencyKey: string) {
  return requestData<Incident>('/incidents', { method: 'POST', body: input, idempotencyKey })
}

export function updateIncident(id: string, input: IncidentUpdateInput, idempotencyKey: string) {
  return requestData<OperatorIncident>(`/operator/incidents/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, idempotencyKey })
}
