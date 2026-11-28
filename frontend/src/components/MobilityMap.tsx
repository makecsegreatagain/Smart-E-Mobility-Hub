import { divIcon, featureGroup, latLng, latLngBounds, map, marker, polyline, tileLayer } from 'leaflet'
import type { FeatureGroup, Map as LeafletMap, Marker, Polyline, TileLayer } from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { bindMarkerAction } from './map-action'
import 'leaflet/dist/leaflet.css'
import './mobility-map.css'

type Point = { latitude: number; longitude: number }
type MapHub = Point & { slug: string; name: string; distanceKm?: number; kind?: 'UNIVERSITY' | 'DORMITORY' | 'METRO' }
type MapPoint = Point & { label: string }
type MapSegment = { mode: 'WALK' | 'RIDE'; from: Point; to: Point }
type MapTrip = { id: string; from: Point; to: Point; progress: number | null; label: string; transfer: boolean; highlighted: boolean }
type HubDetails = Record<string, string[]>

const emptyPoints: MapPoint[] = []
const emptySegments: MapSegment[] = []
const emptyTrips: MapTrip[] = []
const emptyHighlights: string[] = []
const defaultTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const tileUrl = import.meta.env.VITE_OSM_TILE_URL?.trim() || defaultTileUrl
const distanceFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

function coordinate(point: Point) {
  return latLng(point.latitude, point.longitude)
}

function validPoint(point: Point) {
  return Number.isFinite(point.latitude) && Number.isFinite(point.longitude)
    && Math.abs(point.latitude) <= 90 && Math.abs(point.longitude) <= 180
    && (point.latitude !== 0 || point.longitude !== 0)
}

function tooltip(value: string) {
  const text = document.createElement('span')
  text.textContent = value
  return text
}

function popupContent(name: string, details: string[]) {
  const popup = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = name
  popup.append(title)
  for (const line of details) {
    const row = document.createElement('div')
    row.textContent = line
    popup.append(row)
  }
  return popup
}

export default function MobilityMap({ hubs, selectedHub, onSelectHub, points = emptyPoints, segments = emptySegments,
  transfer = false, hubDetails, liveTrips = emptyTrips, highlightedHubs = emptyHighlights, playback = false }: {
  hubs: MapHub[]
  selectedHub?: string
  onSelectHub?: (slug: string) => void
  points?: MapPoint[]
  segments?: MapSegment[]
  transfer?: boolean
  hubDetails?: HubDetails
  liveTrips?: MapTrip[]
  highlightedHubs?: string[]
  playback?: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const view = useRef<LeafletMap | null>(null)
  const baseLayer = useRef<TileLayer | null>(null)
  const hubMarkers = useRef(new Map<string, Marker>())
  const movementLayer = useRef<FeatureGroup | null>(null)
  const movingMarkers = useRef(new Map<string, { line: Polyline; pin?: Marker; label: string }>())
  const select = useRef(onSelectHub)
  const [tileError, setTileError] = useState(false)
  const [tileLoaded, setTileLoaded] = useState(false)
  const selectable = Boolean(onSelectHub)
  const hasHubDetails = hubDetails !== undefined
  const hasPosition = [...hubs, ...points, ...segments.flatMap(({ from, to }) => [from, to])].some(validPoint)

  useEffect(() => { select.current = onSelectHub }, [onSelectHub])

  useEffect(() => {
    if (!element.current) return
    const container = element.current
    // Leaflet's CSS zoom callback can outlive the map when navigating away.
    const canvas = map(container, { scrollWheelZoom: false, maxZoom: 19, zoomAnimation: false })
    canvas.attributionControl.setPrefix(false)
    view.current = canvas
    movementLayer.current = featureGroup().addTo(canvas)
    const observer = new ResizeObserver(() => {
      if (view.current === canvas) canvas.invalidateSize({ pan: false })
    })
    observer.observe(container)
    if (tileUrl !== 'off') {
      const tiles = tileLayer(tileUrl, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
        referrerPolicy: 'strict-origin-when-cross-origin',
      })
      tiles.on('tileerror', () => setTileError(true)).on('tileload', () => setTileLoaded(true)).addTo(canvas)
      baseLayer.current = tiles
    }
    return () => {
      observer.disconnect()
      movingMarkers.current.clear()
      movementLayer.current = null
      canvas.remove()
      view.current = null
      baseLayer.current = null
    }
  }, [])

  useEffect(() => {
    const canvas = view.current
    if (!canvas) return
    const features = featureGroup().addTo(canvas)
    const positions = [...hubs, ...points].filter(validPoint).map(coordinate)
    const placed = new Map<string, string[]>()

    for (const segment of segments) {
      if (!validPoint(segment.from) || !validPoint(segment.to)) continue
      const from = coordinate(segment.from)
      const to = coordinate(segment.to)
      positions.push(from, to)
      if (from.equals(to)) continue
      polyline([from, to], {
        className: 'mobility-estimate-leg', weight: segment.mode === 'WALK' ? 3 : 5,
        color: segment.mode === 'WALK' ? '#254f88' : '#107451',
        dashArray: segment.mode === 'WALK' ? '3 8' : '10 8', opacity: 0.95, interactive: false,
      }).addTo(features)
    }

    for (const point of points) {
      if (!validPoint(point)) continue
      const key = `${point.latitude},${point.longitude}`
      const labels = placed.get(key) ?? []
      labels.push(point.label)
      placed.set(key, labels)
    }

    for (const hub of hubs) {
      if (!validPoint(hub)) continue
      const key = `${hub.latitude},${hub.longitude}`
      const distance = hub.distanceKm === undefined ? '' : ` · ${distanceFormat.format(hub.distanceKm)} km đường chim bay`
      const extraLabels = placed.get(key)?.filter((label) => label !== hub.name)
      const label = `${hub.name}${distance}${extraLabels?.length ? ` · ${extraLabels.join(', ')}` : ''}`
      placed.delete(key)
      const pin = marker(coordinate(hub), {
        title: label,
        keyboard: selectable || hasHubDetails,
        icon: divIcon({ className: `mobility-pin${hub.kind === 'METRO' ? ' mobility-pin-metro' : ''}`, iconSize: [26, 26], iconAnchor: [13, 13] }),
      }).bindTooltip(tooltip(label), { direction: 'top', offset: [0, -12] }).addTo(features)
      if (selectable) bindMarkerAction(pin, label, () => select.current?.(hub.slug))
      if (hasHubDetails) pin.bindPopup(popupContent(hub.name, []), { autoPan: false })
      hubMarkers.current.set(hub.slug, pin)
    }

    for (const [key, labels] of placed) {
      const [latitude, longitude] = key.split(',').map(Number)
      const label = labels.join(' · ')
      marker([latitude, longitude], {
        title: label,
        keyboard: false,
        icon: divIcon({ className: 'mobility-location-pin', iconSize: [22, 22], iconAnchor: [11, 11] }),
      }).bindTooltip(tooltip(label), { direction: 'top', offset: [0, -10] }).addTo(features)
    }

    if (positions.length) canvas.fitBounds(latLngBounds(positions), { padding: [36, 36], maxZoom: 16, animate: false })

    return () => {
      features.remove()
      hubMarkers.current.clear()
    }
  }, [hubs, points, segments, selectable, hasHubDetails])

  useEffect(() => {
    for (const [slug, pin] of hubMarkers.current) {
      const active = slug === selectedHub || highlightedHubs.includes(slug)
      const icon = pin.getElement()
      icon?.classList.toggle('mobility-pin-selected', active)
      if (selectable) icon?.setAttribute('aria-pressed', String(active))
      pin.setZIndexOffset(active ? 500 : 0)
    }
  }, [hubs, points, segments, selectable, selectedHub, highlightedHubs, hasHubDetails])

  useEffect(() => {
    if (!hubDetails) return
    for (const hub of hubs) hubMarkers.current.get(hub.slug)?.setPopupContent(popupContent(hub.name, hubDetails[hub.slug] ?? []))
  }, [hubs, hubDetails, points, segments, selectable])

  useEffect(() => {
    const layer = movementLayer.current
    if (!layer) return
    const ids = new Set(liveTrips.map(({ id }) => id))
    for (const [id, entry] of movingMarkers.current) {
      if (ids.has(id)) continue
      layer.removeLayer(entry.line)
      if (entry.pin) layer.removeLayer(entry.pin)
      movingMarkers.current.delete(id)
    }
    for (const trip of liveTrips) {
      if (!validPoint(trip.from) || !validPoint(trip.to)) continue
      const color = trip.transfer ? '#7241a0' : '#175cb9'
      const from = coordinate(trip.from)
      const to = coordinate(trip.to)
      let entry = movingMarkers.current.get(trip.id)
      if (!entry) {
        const line = polyline([from, to], { color, dashArray: '7 6', interactive: false }).addTo(layer)
        entry = { line, label: '' }
        movingMarkers.current.set(trip.id, entry)
      }
      entry.line.setLatLngs([from, to]).setStyle({ weight: trip.highlighted ? 5 : 3, opacity: trip.highlighted ? 1 : 0.7 })
      if (trip.highlighted) entry.line.bringToFront()
      if (trip.progress === null) {
        if (entry.pin) layer.removeLayer(entry.pin)
        entry.pin = undefined
        continue
      }
      const position = from.clone()
      position.lat += (to.lat - from.lat) * trip.progress
      position.lng += (to.lng - from.lng) * trip.progress
      if (!entry.pin) {
        entry.pin = marker(position, { keyboard: false, icon: divIcon({ className: 'mobility-trip-pin',
          html: '<span aria-hidden="true">➤</span>', iconSize: [24, 24], iconAnchor: [12, 12] }) })
          .bindTooltip(tooltip(trip.label)).addTo(layer)
        entry.label = trip.label
      }
      entry.pin.setLatLng(position).setZIndexOffset(trip.highlighted ? 900 : 600)
      const icon = entry.pin.getElement()
      icon?.style.setProperty('--trip-color', color)
      icon?.style.setProperty('--trip-direction', `${Math.atan2(from.lat - to.lat, to.lng - from.lng) * 180 / Math.PI}deg`)
      if (entry.label !== trip.label) {
        entry.pin.setTooltipContent(tooltip(trip.label))
        entry.label = trip.label
      }
    }
  }, [liveTrips])

  function retryTiles() {
    setTileError(false)
    setTileLoaded(false)
    baseLayer.current?.redraw()
  }

  return (
    <figure className="mobility-map-figure">
      <div ref={element} className="mobility-map" hidden={!hasPosition} role="region" aria-label={playback ? 'Bản đồ phát lại mô phỏng' : transfer ? 'Sơ đồ Hub nguồn và Hub đích' : segments.length ? 'Sơ đồ ước tính hành trình' : 'Bản đồ các Hub'} />
      {!hasPosition && <p className="mobility-map-status" role="status">Chưa có vị trí Hub hợp lệ để hiển thị.</p>}
      {playback && hasPosition && <figcaption className="mobility-map-legend">
        <span><i /> Chuyến thuê</span><span><i className="mobility-key-transfer" /> Điều chuyển</span>
        <span>Tuyến sơ đồ theo đường chim bay.</span>
      </figcaption>}
      {segments.length > 0 && <figcaption className="mobility-map-legend">
        {transfer ? <span><i className="mobility-key-ride" /> Hướng điều chuyển</span> : <>
          <span><i className="mobility-key-walk" /> Đi bộ</span>
          <span><i className="mobility-key-ride" /> Xe điện</span>
        </>}
        <span>Các nét đứt là đường chim bay.</span>
      </figcaption>}
      {hasPosition && !tileLoaded && !tileError && tileUrl !== 'off' && <p role="status" className="mobility-map-status">Đang tải nền đường phố…</p>}
      {hasPosition && tileUrl === 'off' && <p role="status" className="mobility-map-status">Nền đường phố đang tắt theo cấu hình. Các điểm Hub vẫn khả dụng.</p>}
      {hasPosition && tileError && <div role="status" className="mobility-map-status">
        <span>Một số ô nền bản đồ chưa tải được. Các điểm và dữ liệu Hub vẫn khả dụng.</span>
        <button type="button" className="text-link" onClick={retryTiles}>Tải lại nền</button>
      </div>}
    </figure>
  )
}
