import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { CampusLocation, HubSummary, Point } from '../api'
import { useApiData } from '../useApiData'
import { Icon } from './Icon'

export interface SelectedLocation extends Point {
  name: string
  hubSlug?: string
}

export function useCampusLocations() {
  const catalog = useApiData<CampusLocation[]>('/locations')
  const fallback = useApiData<HubSummary[]>(catalog.status === 'error' ? '/hubs' : null)
  const locations = catalog.status === 'success' ? catalog.data : fallback.status === 'success'
    ? fallback.data.map(({ id, slug, name, address, latitude, longitude }) => ({ id, name, address, latitude, longitude, hubSlug: slug }))
    : []

  return {
    locations,
    loading: catalog.status === 'loading' || fallback.status === 'loading',
    usingFallback: catalog.status === 'error' && fallback.status === 'success',
    error: catalog.status === 'error' && fallback.status === 'error',
    retry: () => { catalog.retry(); fallback.retry() },
  }
}

function normalized(value: string) {
  return value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replaceAll('đ', 'd').trim()
}

interface Props {
  label: string
  value: SelectedLocation | null
  onChange: (location: SelectedLocation | null) => void
  locations: CampusLocation[]
  allowCurrentPosition?: boolean
  error?: string
}

export function LocationPicker({ label, value, onChange, locations, allowCurrentPosition, error }: Props) {
  const id = useId()
  const [input, setInput] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const [locating, setLocating] = useState(false)
  const [positionError, setPositionError] = useState('')
  const positionRequest = useRef(0)
  const text = value?.name ?? input
  const terms = normalized(value ? '' : text).split(/\s+/).filter(Boolean)
  const matches = locations.filter(({ name, address }) => {
    const place = normalized(`${name} ${address}`)
    return terms.every((term) => place.includes(term))
  }).slice(0, 6)
  const showOptions = open && matches.length > 0
  const showNoMatch = open && locations.length > 0 && matches.length === 0

  useEffect(() => () => { positionRequest.current += 1 }, [])

  function choose(location: CampusLocation) {
    positionRequest.current += 1
    setLocating(false)
    setPositionError('')
    setInput('')
    setOpen(false)
    setActive(-1)
    onChange(location)
  }

  function updateInput(next: string) {
    positionRequest.current += 1
    setLocating(false)
    setPositionError('')
    setInput(next)
    onChange(null)
    setOpen(true)
    setActive(-1)
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false)
      setActive(-1)
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      setOpen(true)
      if (matches.length) {
        setActive((index) => index < 0 ? (event.key === 'ArrowDown' ? 0 : matches.length - 1)
          : (index + (event.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length)
      }
    } else if (event.key === 'Enter' && showOptions && matches[active]) {
      event.preventDefault()
      choose(matches[active])
    }
  }

  function findPosition() {
    if (!navigator.geolocation) {
      setPositionError('Trình duyệt không hỗ trợ vị trí hiện tại. Hãy chọn một Hub trong danh sách.')
      return
    }
    const request = ++positionRequest.current
    setLocating(true)
    setPositionError('')
    setOpen(false)
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      if (request !== positionRequest.current) return
      setLocating(false)
      setInput('')
      onChange({ name: 'Vị trí hiện tại', latitude: coords.latitude, longitude: coords.longitude })
    }, (positionError) => {
      if (request !== positionRequest.current) return
      setLocating(false)
      setPositionError(positionError.code === 1
        ? 'Quyền truy cập vị trí chưa được cấp. Bạn có thể chọn một Hub trong danh sách.'
        : 'Chưa lấy được vị trí hiện tại. Hãy thử lại hoặc chọn một Hub trong danh sách.')
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 })
  }

  return (
    <div className="location-picker">
      <label htmlFor={id}>{label}</label>
      <div className="location-entry">
        <span className="location-entry-icon"><Icon name="pin" size={17} /></span>
        <input
          id={id}
          value={text}
          maxLength={160}
          placeholder="Nhập tên hoặc địa chỉ Hub"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={showOptions}
          aria-controls={showOptions ? `${id}-list` : undefined}
          aria-activedescendant={showOptions && matches[active] ? `${id}-option-${active}` : undefined}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
          onFocus={() => setOpen(true)}
          onBlur={() => { setOpen(false); setActive(-1) }}
          onChange={(event) => updateInput(event.target.value)}
          onKeyDown={handleKey}
        />
        {showOptions && (
          <ul id={`${id}-list`} className="location-popover" role="listbox" aria-label={`Gợi ý ${label.toLowerCase()}`}>
            {matches.map((location, index) => (
              <li
                key={location.id}
                id={`${id}-option-${index}`}
                role="option"
                aria-selected={active === index}
                onPointerDown={(event) => event.preventDefault()}
                onClick={() => choose(location)}
              >
                <strong>{location.name}</strong><small>{location.address}</small>
              </li>
            ))}
          </ul>
        )}
        {showNoMatch && <p className="location-popover location-no-match" role="status">Không tìm thấy địa điểm khớp. Hãy chọn một Hub trong danh sách.</p>}
      </div>
      <div className="location-actions">
        {locations.length > 0 && <select aria-label={`Chọn ${label.toLowerCase()} từ danh sách Hub`} value={value?.hubSlug ?? ''} onChange={(event) => {
          const location = locations.find(({ hubSlug }) => hubSlug === event.target.value)
          if (location) choose(location)
          else updateInput('')
        }}>
          <option value="">Chọn từ danh sách Hub</option>
          {locations.map(({ id, hubSlug, name }) => <option key={id} value={hubSlug}>{name}</option>)}
        </select>}
        {allowCurrentPosition && <button type="button" className="button button-secondary location-gps" disabled={locating} onClick={findPosition}>
          <Icon name="pin" size={16} />{locating ? 'Đang lấy vị trí…' : 'Dùng vị trí hiện tại'}
        </button>}
      </div>
      {error && <p id={`${id}-error`} className="location-error" role="alert">{error}</p>}
      {positionError && <p className="location-error" role="alert">{positionError}</p>}
    </div>
  )
}
