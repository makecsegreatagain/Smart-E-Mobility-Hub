import { lazy, Suspense, useState, type FormEvent } from 'react'
import { ApiError, type JourneyOption, type JourneyResult, type Point, type VehicleType } from '../api'
import { Icon } from '../components/Icon'
import { vehicleTypeLabels } from '../components/Inventory'
import { LocationPicker, useCampusLocations, type SelectedLocation } from '../components/LocationPicker'
import { RentalEntry } from '../components/RentalEntry'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'
import './mobility.css'

const MobilityMap = lazy(() => import('../components/MobilityMap'))
const distanceFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const legLabels = ['Đến Hub lấy xe', 'Đến Hub trả xe', 'Đến điểm cuối']

function point({ latitude, longitude }: Point): Point {
  return { latitude, longitude }
}

function distance(km: number) {
  return `${distanceFormat.format(km)} km`
}

function duration(minutes: number) {
  if (minutes === 0) return '0 phút'
  if (minutes < 1) return 'Dưới 1 phút'
  return `${Math.round(minutes)} phút`
}

function JourneyDetails({ option, destinationName }: { option: JourneyOption; destinationName: string }) {
  const endpoints = [option.pickupHub.name, option.returnHub.name, destinationName]
  return (
    <section className="mobility-panel journey-breakdown" aria-labelledby="journey-details">
      <h2 id="journey-details">Chi tiết hành trình</h2>
      <dl className="journey-totals">
        <div><dt>Quãng đường ước tính</dt><dd>{distance(option.distanceKm)}</dd></div>
        <div><dt>Thời gian ước tính</dt><dd>{duration(option.durationMinutes)}</dd></div>
        <div><dt>Mức pin hiện tại</dt><dd>{option.vehicle.batteryLevel}%</dd></div>
      </dl>
      <ol className="journey-legs">
        {option.segments.map((segment, index) => (
          <li key={`${segment.mode}-${index}`}>
            <span className="journey-leg-icon"><Icon name={segment.mode === 'RIDE' ? 'bike' : 'pin'} size={19} /></span>
            <div><strong>{legLabels[index]}</strong><small>{endpoints[index]}</small></div>
            <div className="journey-leg-meta"><strong>{segment.mode === 'RIDE' ? 'Xe điện' : 'Đi bộ'}</strong><small>{distance(segment.distanceKm)} · {duration(segment.durationMinutes)}</small></div>
          </li>
        ))}
      </ol>
      <div className="journey-battery"><Icon name="battery" size={20} /><div><strong>Đủ pin theo ước tính</strong>
        <p>Chặng xe điện cần tối thiểu {option.assessment.requiredBatteryPercent}% pin. Tầm đi ước tính với pin hiện tại là {distance(option.assessment.estimatedRangeKm)}.</p></div></div>
      <RentalEntry className="journey-rental-entry" label="Đặt xe theo phương án" vehicleId={option.vehicle.id} pickupHub={option.pickupHub.slug} returnHub={option.returnHub.slug} />
    </section>
  )
}

export function PlanJourney() {
  const locations = useCampusLocations()
  const [origin, setOrigin] = useState<SelectedLocation | null>(null)
  const [destination, setDestination] = useState<SelectedLocation | null>(null)
  const [type, setType] = useState<VehicleType | ''>('')
  const [error, setError] = useState<{ origin?: string; destination?: string }>({})
  const [input, setInput] = useState<{ origin: Point; destination: Point; vehicleType?: VehicleType } | null>(null)
  const [selected, setSelected] = useState<string>()
  const plans = useApiData<JourneyResult>(input ? '/journeys/plan' : null, input ? JSON.stringify(input) : undefined)
  const options = plans.status === 'success' ? plans.data.options : []
  const option = options.find(({ id }) => id === selected) ?? options[0]

  function changeOrigin(value: SelectedLocation | null) {
    setOrigin(value)
    setError((current) => ({ ...current, origin: undefined }))
    setInput(null)
  }

  function changeDestination(value: SelectedLocation | null) {
    setDestination(value)
    setError((current) => ({ ...current, destination: undefined }))
    setInput(null)
  }

  function plan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextError = {
      origin: origin ? undefined : 'Chọn một điểm xuất phát từ gợi ý, danh sách Hub hoặc vị trí hiện tại.',
      destination: destination ? undefined : 'Chọn một điểm đến từ gợi ý hoặc danh sách Hub.',
    }
    if (origin && destination && origin.latitude === destination.latitude && origin.longitude === destination.longitude) {
      nextError.destination = 'Chọn điểm đến khác điểm xuất phát.'
    }
    setError(nextError)
    if (!origin || !destination || nextError.origin || nextError.destination) return

    setSelected(undefined)
    setInput({ origin: point(origin), destination: point(destination), vehicleType: type || undefined })
    plans.retry()
  }

  const mapPoints = option && origin && destination
    ? [{ ...point(origin), label: origin.name }, { ...point(destination), label: destination.name }]
    : undefined
  const mapHubs = option ? [option.pickupHub, option.returnHub] : locations.locations.map((location) => ({ ...location, slug: location.hubSlug }))

  return (
    <>
      <header className="page-heading"><h1>Lập hành trình</h1><p>So sánh phương án đi bộ, đi xe điện liên Hub và đi bộ đến đích dựa trên tình trạng xe và chỗ đỗ hiện tại.</p></header>
      <UserNav current="journey" />
      <form className="mobility-panel planner-form" onSubmit={plan}>
        <div className="planner-locations">
          <LocationPicker label="Điểm xuất phát" value={origin} onChange={changeOrigin} locations={locations.locations} allowCurrentPosition error={error.origin} />
          <LocationPicker label="Điểm đến" value={destination} onChange={changeDestination} locations={locations.locations} error={error.destination} />
        </div>
        {locations.loading && <p className="mobility-note" role="status">Đang tải danh sách địa điểm…</p>}
        {locations.usingFallback && <p className="mobility-note" role="status">Gợi ý địa chỉ tạm thời chưa tải được. Hãy chọn trực tiếp từ danh sách Hub.</p>}
        {locations.error && <LoadError retry={locations.retry} message="Không thể tải danh sách địa điểm." />}
        <div className="planner-actions">
          <label>Loại xe<select value={type} onChange={(event) => { setType(event.target.value as VehicleType | ''); setInput(null) }}>
            <option value="">Tất cả loại xe</option>
            {Object.entries(vehicleTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <button className="button button-primary" type="submit" disabled={plans.status === 'loading'}>{plans.status === 'loading' ? 'Đang tính hành trình…' : 'Tìm hành trình'}</button>
        </div>
      </form>

      <section className="mobility-panel planner-options" aria-labelledby="journey-options">
        <div className="section-heading">
          <h2 id="journey-options">Phương án hành trình</h2>
          {options.length > 0 && <span>Ước tính theo đường chim bay</span>}
        </div>
        {plans.status === 'idle' && <p className="mobility-note">Chọn điểm xuất phát và điểm đến để tìm phương án.</p>}
        {plans.status === 'loading' && <Loading message="Đang tìm các phương án theo dữ liệu Hub và xe…" />}
        {plans.status === 'error' && <LoadError retry={plans.retry} message={plans.error instanceof ApiError ? plans.error.message : 'Không thể lập hành trình lúc này.'} />}
        {plans.status === 'success' && options.length === 0 && <Empty title="Không tìm thấy hành trình phù hợp"
          description={plans.data.reason ?? 'Thử chọn Hub khác hoặc thay đổi loại xe.'} />}
        {options.length > 0 && <div className="planner-option-grid">{options.map((item) => (
          <button type="button" className="journey-option" aria-pressed={item.id === option?.id} key={item.id} onClick={() => setSelected(item.id)}>
            <span className="journey-option-hubs"><span><small>Hub lấy xe</small><strong>{item.pickupHub.name}</strong></span>
              <span><small>Hub trả xe</small><strong>{item.returnHub.name}</strong></span></span>
            <span className="journey-option-stats">{vehicleTypeLabels[item.vehicle.type]} · Pin {item.vehicle.batteryLevel}%</span>
            <span className="journey-option-total">{distance(item.distanceKm)} · {duration(item.durationMinutes)}</span>
          </button>
        ))}</div>}
      </section>

      <div className={`journey-reveal${option ? '' : ' journey-reveal-map-only'}`}>
        <section className="mobility-panel mobility-map-panel" aria-label="Bản đồ hành trình">
          <div className="section-heading"><h2><Icon name="map" /> Bản đồ hành trình</h2></div>
          <Suspense fallback={<Loading message="Đang tải bản đồ…" />}>
            <MobilityMap hubs={mapHubs} points={mapPoints} segments={option?.segments} />
          </Suspense>
          {option && <p className="mobility-note">Quãng đường và thời gian là ước tính theo đường chim bay, vận tốc giả định và mức pin hiện tại.</p>}
        </section>
        {option && destination && <JourneyDetails option={option} destinationName={destination.name} />}
      </div>
    </>
  )
}
