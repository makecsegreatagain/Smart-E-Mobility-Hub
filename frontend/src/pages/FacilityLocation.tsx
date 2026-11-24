import { lazy, Suspense, useMemo } from 'react'
import type { FacilityKind, HubSummary, NearbyHub } from '../api'
import { Icon } from '../components/Icon'
import { LocationPicker, useCampusLocations, type SelectedLocation } from '../components/LocationPicker'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'

const MobilityMap = lazy(() => import('../components/MobilityMap'))
const distanceFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

export function FacilityLocation({ kind, hubs, origin, selectedSlug, setOrigin, selectHub }: {
  kind: FacilityKind
  hubs: HubSummary[]
  origin: SelectedLocation | null
  selectedSlug: string
  setOrigin: (value: SelectedLocation | null) => void
  selectHub: (slug: string) => void
}) {
  const locations = useCampusLocations()
  const nearby = useApiData<NearbyHub[]>(origin ? '/hubs/nearby' : null,
    origin ? JSON.stringify({ latitude: origin.latitude, longitude: origin.longitude }) : undefined)
  const displayed: (HubSummary & { distanceKm?: number })[] = origin ? nearby.status === 'success' ? nearby.data : [] : hubs
  const mapPoints = useMemo(() => origin ? [{
    latitude: origin.latitude, longitude: origin.longitude, label: origin.name,
  }] : undefined, [origin])

  return (
    <div className="mobility-discovery facility-discovery">
      <section className="mobility-panel discovery-search" aria-label="Chọn vị trí và Hub">
        <LocationPicker label="Địa chỉ hoặc vị trí hiện tại" value={origin} onChange={setOrigin} locations={locations.locations} allowCurrentPosition />
        {locations.loading && <p className="mobility-note" role="status">Đang tải địa điểm…</p>}
        {locations.error && <LoadError retry={locations.retry} message="Không thể tải gợi ý địa điểm." />}
        <div className="discovery-list-heading">
          <h2>{origin ? 'Hub gần vị trí đã chọn' : 'Hub trong khu đô thị'}</h2>
          {origin && <button type="button" className="text-link" onClick={() => setOrigin(null)}>Xem tất cả Hub</button>}
        </div>
        {nearby.status === 'loading' && <Loading message="Đang tìm Hub gần bạn…" />}
        {nearby.status === 'error' && <LoadError retry={nearby.retry} message="Không thể tìm các Hub gần vị trí này." />}
        {nearby.status === 'success' && displayed.length === 0 && <Empty title="Không tìm thấy Hub gần vị trí này" description="Hãy chọn vị trí khác hoặc xem tất cả Hub." />}
        {displayed.length > 0 && <ul className="discovery-hubs">
          {displayed.map((hub) => (
            <li key={hub.id}><button className="discovery-hub" type="button" aria-pressed={selectedSlug === hub.slug} onClick={() => selectHub(hub.slug)}>
              <span className="discovery-hub-detail"><strong>{hub.name}</strong><small>{hub.address}</small></span>
              <span className="discovery-hub-meta">
                <span>{kind === 'PARKING' ? `${hub.counts.parkingBays} chỗ đỗ` : `${hub.counts.chargers} bộ sạc`}</span>
                {hub.distanceKm !== undefined && <strong>{distanceFormat.format(hub.distanceKm)} km</strong>}
              </span>
            </button></li>
          ))}
        </ul>}
      </section>
      <section className="mobility-panel mobility-map-panel" aria-label="Bản đồ Hub">
        <div className="section-heading"><h2><Icon name="map" /> Bản đồ Hub</h2></div>
        <Suspense fallback={<Loading message="Đang tải bản đồ…" />}>
          <MobilityMap hubs={displayed} selectedHub={selectedSlug} onSelectHub={selectHub} points={mapPoints} />
        </Suspense>
      </section>
    </div>
  )
}
