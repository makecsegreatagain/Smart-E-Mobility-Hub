import { ApiError, facilityPath, type FacilityKind, type FacilityResource } from '../api'

export const facilityCopy = {
  PARKING: { findTitle: 'Tìm chỗ đỗ xe điện', object: 'chỗ đỗ', historyTitle: 'Lịch đặt chỗ đỗ của tôi', action: 'Xác nhận đặt chỗ', icon: 'parking', nav: 'parking' },
  CHARGING: { findTitle: 'Tìm điểm sạc xe điện', object: 'bộ sạc', historyTitle: 'Lịch sạc của tôi', action: 'Xác nhận đặt lịch sạc', icon: 'plug', nav: 'charging' },
} as const

export function facilityPage(kind: FacilityKind) {
  return `/user${facilityPath[kind]}`
}

export function facilityResourceId(resource: FacilityResource) {
  return resource.charger?.id ?? resource.parkingBay.id
}

export function facilityResourceName(resource: Pick<FacilityResource, 'charger' | 'parkingBay'>) {
  return resource.charger ? `Bộ sạc ${resource.charger.code}` : `Chỗ đỗ ${resource.parkingBay.code}`
}

export function serviceError(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback
}

export function isExpiredSession(error: unknown) {
  return error instanceof ApiError && error.status === 401
}

export function readStoredRequest(key: string) {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

export function storeRequest(key: string, value?: string) {
  try {
    if (value) sessionStorage.setItem(key, value)
    else sessionStorage.removeItem(key)
  } catch {
    // The current page can still retry using its in-memory request key.
  }
}
