import { useEffect } from 'react'
import { Navigate } from 'react-router'
import { ApiError, type IncidentCategory, type IncidentResourceKind, type IncidentStatus } from '../api'
import { useAuth } from '../auth'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { serviceError } from './facility-ui'

export const incidentStatuses: Record<IncidentStatus, { label: string; tone: string }> = {
  OPEN: { label: 'Mới ghi nhận', tone: 'reserved' },
  IN_PROGRESS: { label: 'Đang xử lý', tone: 'occupied' },
  RESOLVED: { label: 'Đã giải quyết', tone: 'available' },
}

export const incidentCategories: Record<IncidentCategory, string> = {
  EQUIPMENT: 'Thiết bị',
  AVAILABILITY: 'Khả dụng',
  SERVICE: 'Dịch vụ',
  OTHER: 'Khác',
}

export const incidentResources: Record<IncidentResourceKind, string> = {
  VEHICLE: 'Xe của Hub',
  HUB: 'Hub',
  PARKING_BAY: 'Chỗ đỗ',
  CHARGER: 'Bộ sạc',
  BOOKING: 'Lượt đặt xe của tôi',
  RESERVATION: 'Lượt đặt chỗ đỗ hoặc sạc của tôi',
}

export function knownOption<T extends string>(options: Record<T, unknown>, value: string | null): T | '' {
  return value && Object.hasOwn(options, value) ? value as T : ''
}

export function IncidentBadge({ status }: { status: IncidentStatus }) {
  const { label, tone } = incidentStatuses[status]
  return <span className={`status-pill status-${tone}`}><span aria-hidden="true" />{label}</span>
}

type ResourceState = { status: 'idle' | 'loading' | 'success' } | { status: 'error'; error: unknown }

export function SupportLoadState({ result, loading, error, notFound }: {
  result: ResourceState & { retry: () => void }
  loading: string
  error: string
  notFound?: string
}) {
  const { expireSession } = useAuth()
  const status = result.status === 'error' && result.error instanceof ApiError ? result.error.status : undefined
  useEffect(() => { if (status === 401) expireSession() }, [status, expireSession])

  if (result.status === 'loading' || status === 401) return <Loading message={loading} />
  if (status === 403) return <Navigate to="/unauthorized" replace />
  if (status === 404 && notFound) return <Empty title={notFound} />
  if (result.status === 'error') return <LoadError retry={result.retry} message={serviceError(result.error, error)} />
  return null
}

export interface SupportRequest {
  input: string
  key: string
}

export function requestWithKey(input: object, previous: SupportRequest | null): SupportRequest {
  const value = JSON.stringify(input)
  return previous?.input === value ? previous : { input: value, key: crypto.randomUUID() }
}
