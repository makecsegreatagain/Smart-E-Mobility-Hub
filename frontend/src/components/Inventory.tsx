import { Link } from 'react-router'
import type { HubCounts, HubSummary, Vehicle, VehicleAssessment, VehicleType } from '../api'
import { Icon } from './Icon'
import { RentalEntry } from './RentalEntry'

const statusLabels = {
  AVAILABLE: 'Khả dụng',
  RESTRICTED: 'Hạn chế',
  SUSPENDED: 'Tạm ngưng',
  RESERVED: 'Đã đặt',
  IN_USE: 'Đang dùng',
  OCCUPIED: 'Đang có xe',
  UNAVAILABLE: 'Không khả dụng',
}

export const vehicleTypeLabels: Record<VehicleType, string> = {
  ELECTRIC_BICYCLE: 'Xe đạp điện',
  ELECTRIC_MOTORCYCLE: 'Xe máy điện',
}

export function StatusPill({ status, prefix }: { status: keyof typeof statusLabels; prefix?: string }) {
  return <span className={`status-pill status-${status.toLowerCase()}`}><span aria-hidden="true" />{prefix ? `${prefix} · ${statusLabels[status]}` : statusLabels[status]}</span>
}

export function totalCounts(hubs: HubSummary[]): HubCounts {
  return hubs.reduce<HubCounts>((sum, { counts }) => ({
    vehicles: sum.vehicles + counts.vehicles,
    availableVehicles: sum.availableVehicles + counts.availableVehicles,
    parkingBays: sum.parkingBays + counts.parkingBays,
    availableParkingBays: sum.availableParkingBays + counts.availableParkingBays,
    chargers: sum.chargers + counts.chargers,
    availableChargers: sum.availableChargers + counts.availableChargers,
  }), { vehicles: 0, availableVehicles: 0, parkingBays: 0, availableParkingBays: 0, chargers: 0, availableChargers: 0 })
}

export function MetricStrip({ hubs }: { hubs: HubSummary[] }) {
  const counts = totalCounts(hubs)
  const metrics = [
    { icon: 'pin', label: 'Hub trong khu đô thị', value: hubs.length },
    { icon: 'bike', label: 'Xe khả dụng', value: counts.availableVehicles, total: counts.vehicles },
    { icon: 'parking', label: 'Chỗ đỗ khả dụng', value: counts.availableParkingBays, total: counts.parkingBays },
    { icon: 'plug', label: 'Bộ sạc khả dụng', value: counts.availableChargers, total: counts.chargers },
  ]

  return (
    <dl className="metric-grid">
      {metrics.map(({ icon, label, value, total }) => (
        <div className="metric" key={label}>
          <dt><span className="metric-icon"><Icon name={icon} size={19} /></span>{label}</dt>
          <dd>{value}{total !== undefined && <small> / {total}</small>}</dd>
        </div>
      ))}
    </dl>
  )
}

export function HubGrid({ hubs }: { hubs: HubSummary[] }) {
  return <div className="hub-grid">{hubs.map((hub) => <HubCard key={hub.id} hub={hub} />)}</div>
}

function HubCard({ hub }: { hub: HubSummary }) {
  const { counts } = hub
  return (
    <article className="hub-card">
      <div className="hub-card-top">
        <span className="hub-card-icon"><Icon name="pin" /></span>
        <StatusPill status={hub.rentalStatus} prefix="Thuê xe" />
      </div>
      <h3>{hub.name}</h3>
      <p>{hub.address}</p>
      <dl className="hub-counts">
        <div><dt><Icon name="bike" size={17} /> Xe</dt><dd>{counts.availableVehicles}</dd></div>
        <div><dt><Icon name="parking" size={17} /> Chỗ đỗ</dt><dd>{counts.availableParkingBays}</dd></div>
        <div><dt><Icon name="plug" size={17} /> Bộ sạc</dt><dd>{counts.availableChargers}</dd></div>
      </dl>
      <Link className="text-link" to={`/user/hubs/${hub.slug}`} aria-label={`Xem ${hub.name}`}>Xem Hub <Icon name="arrow" size={17} /></Link>
    </article>
  )
}

const rangeFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })

export function VehicleGrid({ vehicles, assessments = [] }: { vehicles: Vehicle[]; assessments?: VehicleAssessment[] }) {
  const byVehicle = new Map(assessments.map((assessment) => [assessment.vehicleId, assessment]))

  return (
    <div className="vehicle-grid">
      {vehicles.map((vehicle) => {
        const assessment = byVehicle.get(vehicle.id)
        const status = vehicle.rentable === false && vehicle.status === 'AVAILABLE' ? 'UNAVAILABLE' : vehicle.status
        return (
          <article className="vehicle-card" key={vehicle.id}>
            <div className="hub-card-top"><span className="hub-card-icon"><Icon name="bike" /></span><StatusPill status={status} /></div>
            <h3>{vehicle.code}</h3>
            <p>{vehicleTypeLabels[vehicle.type]}</p>
            <p className="vehicle-hub"><Icon name="pin" size={16} />{vehicle.hub.name}</p>
            <div className="battery-label"><span><Icon name="battery" size={17} /> Mức pin</span><strong>{vehicle.batteryLevel}%</strong></div>
            <meter min={0} max={100} low={20} high={75} optimum={100} value={vehicle.batteryLevel} aria-label={`Mức pin xe ${vehicle.code}`} />
            {assessment && <div className={`vehicle-assessment${assessment.canComplete ? '' : ' vehicle-assessment-insufficient'}`}>
              <strong>{assessment.canComplete ? 'Đủ pin theo ước tính' : 'Thiếu pin theo ước tính'}</strong>
              <small>Quãng cần đi {rangeFormat.format(assessment.estimatedDistanceKm)} km · tầm đi ước tính {rangeFormat.format(assessment.estimatedRangeKm)} km</small>
            </div>}
            {vehicle.rentable === true && <RentalEntry className="vehicle-rental-entry" vehicleId={vehicle.id} pickupHub={vehicle.hub.slug} />}
          </article>
        )
      })}
    </div>
  )
}
