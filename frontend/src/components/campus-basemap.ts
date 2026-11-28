import type { FeatureCollection, Geometry } from 'geojson'
import { canvas, geoJSON, tooltip, type GeoJSONOptions, type Map as LeafletMap, type PathOptions } from 'leaflet'

type CampusProperties = { kind: string; name?: string }
type CampusData = FeatureCollection<Geometry, CampusProperties>

export const osmAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>'

let campusData: Promise<CampusData> | undefined

export function loadCampusData() {
  campusData ??= fetch(`${import.meta.env.BASE_URL}maps/vnu-campus.geojson`).then(async (response) => {
    if (!response.ok) throw new Error('Campus map data is unavailable.')
    const data: CampusData = await response.json()
    if (data.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) {
      throw new Error('Invalid campus map data.')
    }
    return data
  }).catch((error: unknown) => {
    campusData = undefined
    throw error
  })
  return campusData
}

function featureStyle(kind: string): PathOptions {
  if (kind === 'water') return { color: '#92b9c6', fillColor: '#b6ddea', fillOpacity: 0.95, weight: 1 }
  if (kind === 'trunk' || kind === 'primary') return { color: '#c9893c', weight: 3.5 }
  if (kind.endsWith('_link') || kind === 'secondary') return { color: '#bf9e72', weight: 2.5 }
  if (kind === 'tertiary') return { color: '#808d95', weight: 1.7 }
  return { color: '#adb7b9', weight: 1.1 }
}

export function addCampusBasemap(view: LeafletMap, data: CampusData) {
  const pane = 'campus-basemap'
  if (!view.getPane(pane)) {
    const layerPane = view.createPane(pane)
    layerPane.style.zIndex = '190'
    layerPane.style.pointerEvents = 'none'
  }
  const renderer = canvas({ pane })
  const options: GeoJSONOptions<CampusProperties> & Pick<PathOptions, 'renderer'> = {
    pane, attribution: osmAttribution, interactive: false, renderer,
    style: (feature) => featureStyle(feature?.properties.kind ?? ''),
    pointToLayer: (feature, position) => {
      const label = document.createElement('span')
      label.textContent = feature.properties.name ?? ''
      return tooltip({ pane, permanent: true, direction: 'center', className: 'campus-map-label' })
        .setLatLng(position).setContent(label)
    },
  }
  const layer = geoJSON(data, options).addTo(view)
  return () => { layer.remove(); renderer.remove() }
}
