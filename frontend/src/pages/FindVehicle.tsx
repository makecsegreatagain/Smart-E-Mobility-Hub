import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ApiError, type HubSummary, type NearbyHub, type Vehicle, type VehicleAssessment } from '../api'
import { Icon } from '../components/Icon'
import { StatusPill, VehicleGrid, vehicleTypeLabels } from '../components/Inventory'
import { LocationPicker, useCampusLocations, type SelectedLocation } from '../components/LocationPicker'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'
import './mobility.css'

const MobilityMap = lazy(() => import('../components/MobilityMap'))
const distanceFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const filterNames = ['type', 'minBattery', 'status'] as const

const statuses = {
  AVAILABLE: 'Có thể thuê',
  RESERVED: 'Đã đặt',
  IN_USE: 'Đang dùng',
  UNAVAILABLE: 'Không khả dụng',
  ALL: 'Tất cả trạng thái',
}

function coordinates({ latitude, longitude }: SelectedLocation) {
  return { latitude, longitude }
}

export function FindVehicle() {
  const [search, setSearch] = useSearchParams()
  const [origin, setOrigin] = useState<SelectedLocation | null>(null)
  const [destination, setDestination] = useState<SelectedLocation | null>(null)
  const [assessmentMode, setAssessmentMode] = useState<'destination' | 'distance'>('destination')
  const [tripDistance, setTripDistance] = useState<number | null>(null)
  const [assessmentError, setAssessmentError] = useState('')
  const selectedHubSlug = search.get('hub') ?? ''
  const locations = useCampusLocations()
  const hubs = useApiData<HubSummary[]>(origin ? null : '/hubs')
  const nearby = useApiData<NearbyHub[]>(origin ? '/hubs/nearby' : null, origin ? JSON.stringify(coordinates(origin)) : undefined)
  const hubResults = origin ? nearby : hubs
  const displayedHubs: (HubSummary & { distanceKm?: number })[] = hubResults.status === 'success' ? hubResults.data : []
  const selectedHub = displayedHubs.find(({ slug }) => slug === selectedHubSlug)
  const hasDisplayedHubs = displayedHubs.length > 0
  const mapPoints = useMemo(() => origin && hasDisplayedHubs ? [{ ...coordinates(origin), label: origin.name }] : undefined, [origin, hasDisplayedHubs])
  const activeStatus = search.get('status') ?? 'AVAILABLE'
  const filters = new URLSearchParams()
  if (selectedHubSlug) filters.set('hub', selectedHubSlug)
  for (const name of ['type', 'minBattery'] as const) {
    const value = search.get(name)
    if (value) filters.set(name, value)
  }
  if (activeStatus !== 'ALL') filters.set('status', activeStatus)

  const showVehicleResults = hubResults.status === 'success' && (!origin || !!selectedHub)
  const vehicles = useApiData<Vehicle[]>(showVehicleResults ? `/vehicles?${filters}` : null)
  const assessmentInput = selectedHub ? (assessmentMode === 'destination'
    ? destination && { hubSlug: selectedHub.slug, destination: coordinates(destination) }
    : tripDistance !== null && { hubSlug: selectedHub.slug, tripKm: tripDistance }) : null
  const assessments = useApiData<VehicleAssessment[]>(assessmentInput ? '/journeys/assess' : null,
    assessmentInput ? JSON.stringify(assessmentInput) : undefined)

  function selectHub(slug: string) {
    setSearch((current) => {
      const next = new URLSearchParams(current)
      if (slug) next.set('hub', slug)
      else next.delete('hub')
      return next
    }, { preventScrollReset: true })
  }

  function changeOrigin(value: SelectedLocation | null) {
    setOrigin(value)
    if (value || origin) selectHub('')
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const next = new URLSearchParams(search)
    for (const name of filterNames) {
      const value = form.get(name)
      if (typeof value === 'string' && value && !(name === 'status' && value === 'AVAILABLE')) next.set(name, value)
      else next.delete(name)
    }
    setSearch(next, { preventScrollReset: true })
  }

  const hasFilters = filterNames.some((name) => search.has(name))

  function resetFilters() {
    const next = new URLSearchParams(search)
    for (const name of filterNames) next.delete(name)
    setSearch(next, { preventScrollReset: true })
  }

  function submitDistance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = new FormData(event.currentTarget).get('tripKm')
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 100) {
      setAssessmentError('Nhập quãng đường lớn hơn 0 và tối đa 100 km.')
      setTripDistance(null)
      return
    }
    setAssessmentError('')
    setTripDistance(parsed)
    assessments.retry()
  }

  return (
    <>
      <header className="page-heading"><h1>Tìm xe điện</h1><p>Chọn vị trí trong khu đô thị ĐHQG-HCM để tìm Hub gần bạn và xem tình trạng xe.</p></header>
      <UserNav current="vehicles" />
      <div className="mobility-discovery">
        <section className="mobility-panel discovery-search" aria-label="Tìm vị trí và Hub">
          <LocationPicker label="Địa chỉ hoặc vị trí hiện tại" value={origin} onChange={changeOrigin} locations={locations.locations} allowCurrentPosition />
          {locations.loading && <p className="mobility-note" role="status">Đang tải danh sách địa điểm…</p>}
          {locations.usingFallback && <p className="mobility-note" role="status">Gợi ý địa chỉ tạm thời chưa tải được. Bạn vẫn có thể chọn trực tiếp từ danh sách Hub.</p>}
          {locations.error && <LoadError retry={locations.retry} message="Không thể tải danh sách địa điểm." />}
          <div className="discovery-list-heading">
            <h2>{origin ? 'Hub gần vị trí đã chọn' : 'Hub trong khu đô thị'}</h2>
            {origin && <button className="text-link" type="button" onClick={() => changeOrigin(null)}>Xem tất cả Hub</button>}
          </div>
          {origin && <p className="mobility-note">Khoảng cách đường chim bay từ vị trí đã chọn, trong bán kính 3 km.</p>}
          {hubResults.status === 'loading' && <Loading message="Đang tìm Hub…" />}
          {hubResults.status === 'error' && <LoadError retry={hubResults.retry} message="Không thể tải kết quả tìm Hub." />}
          {hubResults.status === 'success' && (displayedHubs.length === 0
            ? <Empty title="Không tìm thấy Hub phù hợp" description="Hãy chọn một địa điểm khác trong khu đô thị." />
            : <ul className="discovery-hubs">
              {displayedHubs.map((hub) => <li key={hub.id}>
                <button className="discovery-hub" type="button" aria-pressed={selectedHubSlug === hub.slug} onClick={() => selectHub(hub.slug)}>
                  <span className="discovery-hub-detail"><strong>{hub.name}</strong><small>{hub.address}</small></span>
                  <span className="discovery-hub-meta"><span>{hub.counts.availableVehicles} xe thuê được</span>{hub.distanceKm !== undefined && <strong>{distanceFormat.format(hub.distanceKm)} km</strong>}</span>
                </button>
              </li>)}
            </ul>)}
        </section>
        <section className="mobility-panel mobility-map-panel" aria-label="Bản đồ Hub">
          <div className="section-heading"><h2><Icon name="map" /> Bản đồ Hub</h2></div>
          <Suspense fallback={<Loading message="Đang tải bản đồ…" />}>
            <MobilityMap
              hubs={displayedHubs}
              selectedHub={selectedHub?.slug}
              onSelectHub={selectHub}
              points={mapPoints}
            />
          </Suspense>
        </section>
      </div>

      <section className="page-section" aria-labelledby="find-vehicle-results">
        <div className="section-heading">
          <h2 id="find-vehicle-results">{selectedHub ? `Xe tại ${selectedHub.name}` : 'Danh sách xe điện'}</h2>
          {selectedHub && <div className="discovery-result-actions"><StatusPill status={selectedHub.rentalStatus} prefix="Thuê xe" /><Link className="text-link" to={`/user/hubs/${encodeURIComponent(selectedHub.slug)}`}>Xem chi tiết Hub</Link></div>}
          {selectedHub && !origin && <button className="text-link" type="button" onClick={() => selectHub('')}>Xem xe tại tất cả Hub</button>}
        </div>
        <form className="filter-bar" key={search.toString()} onSubmit={applyFilters}>
          <label>Loại xe<select name="type" defaultValue={search.get('type') ?? ''}>
            <option value="">Tất cả loại xe</option>
            {Object.entries(vehicleTypeLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}
          </select></label>
          <label>Mức pin tối thiểu (%)<input name="minBattery" type="number" min="0" max="100" step="1" placeholder="0" defaultValue={search.get('minBattery') ?? ''} /></label>
          <label>Trạng thái<select name="status" defaultValue={activeStatus}>
            {Object.entries(statuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
          </select></label>
          <div className="filter-actions"><button type="submit" className="button button-primary">Lọc xe</button>
            {hasFilters && <button type="button" className="button button-secondary" onClick={resetFilters}>Đặt lại</button>}
          </div>
        </form>

        <details className="mobility-panel destination-panel" onToggle={(event) => {
          if (!event.currentTarget.open) { setDestination(null); setTripDistance(null); setAssessmentError('') }
        }}>
          <summary>Đánh giá pin theo điểm đến hoặc quãng đường</summary>
          <label className="assessment-method distance-input">Nhu cầu di chuyển
            <select value={assessmentMode} onChange={(event) => {
              setAssessmentMode(event.target.value as typeof assessmentMode)
              setDestination(null)
              setTripDistance(null)
              setAssessmentError('')
            }}>
              <option value="destination">Theo điểm đến</option>
              <option value="distance">Theo quãng đường dự kiến</option>
            </select>
          </label>
          {assessmentMode === 'destination'
            ? <LocationPicker label="Điểm đến" value={destination} onChange={setDestination} locations={locations.locations} />
            : <form className="distance-form" onSubmit={submitDistance}>
              <label className="distance-input">Quãng đường dự kiến (km)
                <input name="tripKm" type="number" min="0" max="100" step="any" required onChange={() => { setTripDistance(null); setAssessmentError('') }} />
              </label>
              <button className="button button-secondary" type="submit">Đánh giá pin</button>
            </form>}
          {assessmentError && <p className="location-error" role="alert">{assessmentError}</p>}
          <p className="mobility-note">Đánh giá dùng quãng đường bạn nhập hoặc khoảng cách đường chim bay và tầm đi ước tính của từng loại xe.</p>
          {(destination || tripDistance !== null) && !selectedHub && <p className="mobility-note" role="status">Chọn Hub trên bản đồ hoặc trong danh sách để xem đánh giá.</p>}
          {assessments.status === 'loading' && <Loading message="Đang đánh giá mức pin…" />}
          {assessments.status === 'error' && <LoadError retry={assessments.retry} message={assessments.error instanceof ApiError ? assessments.error.message : 'Không thể đánh giá mức pin.'} />}
        </details>

        {vehicles.status === 'idle' && hubResults.status === 'success' && displayedHubs.length > 0 && <Empty title="Chọn Hub để xem xe" description="Bạn có thể chọn trên bản đồ hoặc trong danh sách Hub gần vị trí đã chọn." />}
        {vehicles.status === 'loading' && <Loading message="Đang tải danh sách xe…" />}
        {vehicles.status === 'error' && <LoadError retry={vehicles.retry} message={vehicles.error instanceof ApiError ? vehicles.error.message : 'Không thể tải danh sách xe.'} />}
        {vehicles.status === 'success' && (vehicles.data.length > 0
          ? <><p className="result-count" role="status">{vehicles.data.length} xe phù hợp bộ lọc</p><VehicleGrid vehicles={vehicles.data} assessments={assessments.status === 'success' ? assessments.data : undefined} /></>
          : <Empty title="Không tìm thấy xe phù hợp" description="Thử đổi Hub, trạng thái hoặc mức pin tối thiểu." />)}
      </section>
    </>
  )
}
