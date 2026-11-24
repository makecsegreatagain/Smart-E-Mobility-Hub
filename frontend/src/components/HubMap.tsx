import { divIcon, latLngBounds, map, marker } from 'leaflet'
import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'
import type { HubSummary } from '../api'
import { bindMarkerAction } from './map-action'
import 'leaflet/dist/leaflet.css'

export default function HubMap({ hubs }: { hubs: HubSummary[] }) {
  const element = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()

  useEffect(() => {
    if (!element.current || hubs.length === 0) return

    const view = map(element.current, { scrollWheelZoom: false, attributionControl: false }).setView([10.876, 106.806], 14)
    view.zoomControl.setPosition('bottomright')
    const bounds = latLngBounds(hubs.map(({ latitude, longitude }) => [latitude, longitude]))

    hubs.forEach((hub) => {
      const label = document.createElement('span')
      label.textContent = hub.name

      const pin = marker([hub.latitude, hub.longitude], {
        alt: hub.name,
        title: hub.name,
        icon: divIcon({
          className: `map-pin${hub.kind === 'METRO' ? ' map-pin-metro' : ''}`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        }),
      }).addTo(view)

      pin.bindTooltip(label, { direction: 'top', offset: [0, -9] })
      bindMarkerAction(pin, `Xem ${hub.name}`, () => navigate(`/user/hubs/${hub.slug}`))
    })

    view.fitBounds(bounds, { padding: [35, 35], maxZoom: 16 })
    return () => { view.remove() }
  }, [hubs, navigate])

  return <div ref={element} className="hub-map" role="region" aria-label="Sơ đồ vị trí các Hub mẫu. Chọn một điểm để xem Hub." />
}
