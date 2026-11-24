import { divIcon, featureGroup, latLng, latLngBounds, map, marker, polyline, tileLayer } from 'leaflet'
import type { Map as LeafletMap, Marker, TileLayer } from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import { bindMarkerAction } from './map-action'
import 'leaflet/dist/leaflet.css'
import './mobility-map.css'

type Point = { latitude: number; longitude: number }
type MapHub = Point & { slug: string; name: string; distanceKm?: number }
type MapPoint = Point & { label: string }
type MapSegment = { mode: 'WALK' | 'RIDE'; from: Point; to: Point }

const emptyPoints: MapPoint[] = []
const emptySegments: MapSegment[] = []
const defaultTileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
const tileUrl = import.meta.env.VITE_OSM_TILE_URL?.trim() || defaultTileUrl
const distanceFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

function coordinate(point: Point) {
  return latLng(point.latitude, point.longitude)
}

function tooltip(value: string) {
  const text = document.createElement('span')
  text.textContent = value
  return text
}

export default function MobilityMap({ hubs, selectedHub, onSelectHub, points = emptyPoints, segments = emptySegments, transfer = false }: {
  hubs: MapHub[]
  selectedHub?: string
  onSelectHub?: (slug: string) => void
  points?: MapPoint[]
  segments?: MapSegment[]
  transfer?: boolean
}) {
  const element = useRef<HTMLDivElement>(null)
  const view = useRef<LeafletMap | null>(null)
  const baseLayer = useRef<TileLayer | null>(null)
  const hubMarkers = useRef(new Map<string, Marker>())
  const select = useRef(onSelectHub)
  const [tileError, setTileError] = useState(false)
  const selectable = Boolean(onSelectHub)

  useEffect(() => { select.current = onSelectHub }, [onSelectHub])

  useEffect(() => {
    if (!element.current) return
    const canvas = map(element.current, { scrollWheelZoom: false, maxZoom: 19 })
    canvas.attributionControl.setPrefix(false)
    view.current = canvas
    if (tileUrl !== 'off') {
      const tiles = tileLayer(tileUrl, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',
        referrerPolicy: 'strict-origin-when-cross-origin',
      })
      tiles.on('tileerror', () => setTileError(true)).addTo(canvas)
      baseLayer.current = tiles
    }
    return () => {
      canvas.remove()
      view.current = null
      baseLayer.current = null
    }
  }, [])

  useEffect(() => {
    const canvas = view.current
    if (!canvas) return
    const features = featureGroup().addTo(canvas)
    const positions = [...hubs, ...points].map(coordinate)
    const placed = new Map<string, string[]>()

    for (const segment of segments) {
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
      const key = `${point.latitude},${point.longitude}`
      const labels = placed.get(key) ?? []
      labels.push(point.label)
      placed.set(key, labels)
    }

    for (const hub of hubs) {
      const key = `${hub.latitude},${hub.longitude}`
      const distance = hub.distanceKm === undefined ? '' : ` · ${distanceFormat.format(hub.distanceKm)} km đường chim bay`
      const extraLabels = placed.get(key)?.filter((label) => label !== hub.name)
      const label = `${hub.name}${distance}${extraLabels?.length ? ` · ${extraLabels.join(', ')}` : ''}`
      placed.delete(key)
      const pin = marker(coordinate(hub), {
        title: label,
        keyboard: selectable,
        icon: divIcon({ className: 'mobility-pin', iconSize: [26, 26], iconAnchor: [13, 13] }),
      }).bindTooltip(tooltip(label), { direction: 'top', offset: [0, -12] }).addTo(features)
      if (selectable) bindMarkerAction(pin, label, () => select.current?.(hub.slug))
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

    if (positions.length) canvas.fitBounds(latLngBounds(positions), { padding: [36, 36], maxZoom: 16 })

    return () => {
      features.remove()
      hubMarkers.current.clear()
    }
  }, [hubs, points, segments, selectable])

  useEffect(() => {
    for (const [slug, pin] of hubMarkers.current) {
      const active = slug === selectedHub
      const icon = pin.getElement()
      icon?.classList.toggle('mobility-pin-selected', active)
      if (selectable) icon?.setAttribute('aria-pressed', String(active))
      pin.setZIndexOffset(active ? 500 : 0)
    }
  }, [hubs, points, segments, selectable, selectedHub])

  function retryTiles() {
    setTileError(false)
    baseLayer.current?.redraw()
  }

  return (
    <figure className="mobility-map-figure">
      <div ref={element} className="mobility-map" role="region" aria-label={transfer ? 'Sơ đồ Hub nguồn và Hub đích' : segments.length ? 'Sơ đồ ước tính hành trình' : 'Bản đồ các Hub'} />
      {segments.length > 0 && <figcaption className="mobility-map-legend">
        {transfer ? <span><i className="mobility-key-ride" /> Hướng điều chuyển</span> : <>
          <span><i className="mobility-key-walk" /> Đi bộ</span>
          <span><i className="mobility-key-ride" /> Xe điện</span>
        </>}
        <span>Các nét đứt là đường chim bay.</span>
      </figcaption>}
      {tileError && <div role="status" className="mobility-map-status">
        <span>Một số ô nền bản đồ chưa tải được. Các điểm và dữ liệu Hub vẫn khả dụng.</span>
        <button type="button" className="text-link" onClick={retryTiles}>Tải lại nền</button>
      </div>}
    </figure>
  )
}
