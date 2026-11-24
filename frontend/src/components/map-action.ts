import type { Marker } from 'leaflet'

export function bindMarkerAction(marker: Marker, label: string, activate: () => void) {
  marker.getElement()?.setAttribute('aria-label', label)
  marker.on('click', activate)
  marker.on('keydown', ({ originalEvent }) => {
    if (originalEvent.key !== 'Enter' && originalEvent.key !== ' ') return
    originalEvent.preventDefault()
    originalEvent.stopPropagation()
    if (!originalEvent.repeat) activate()
  })
}
