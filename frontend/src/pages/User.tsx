import { Link, useParams } from 'react-router'
import { ApiError, type HubDetail, type HubSummary } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { HubGrid, StatusPill, VehicleGrid, vehicleTypeLabels } from '../components/Inventory'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { incidentReportLink } from './service-links'

export function UserNav({ current }: { current: 'hubs' | 'vehicles' | 'journey' | 'bookings' | 'parking' | 'charging' | 'payments' | 'notifications' | 'incidents' }) {
  const { session } = useAuth()
  return (
    <nav className="section-tabs" aria-label="Khu người dùng">
      <Link aria-current={current === 'hubs' ? 'page' : undefined} to="/user">Danh sách Hub</Link>
      <Link aria-current={current === 'vehicles' ? 'page' : undefined} to="/user/vehicles">Tìm xe</Link>
      <Link aria-current={current === 'journey' ? 'page' : undefined} to="/user/journey">Lập hành trình</Link>
      {(session.status !== 'authenticated' || session.account.role === 'USER')
        && <>
          <Link aria-current={current === 'bookings' ? 'page' : undefined} to="/user/bookings">Đặt xe của tôi</Link>
          <Link aria-current={current === 'parking' ? 'page' : undefined} to="/user/parking">Chỗ đỗ xe</Link>
          <Link aria-current={current === 'charging' ? 'page' : undefined} to="/user/charging">Sạc xe</Link>
          <Link aria-current={current === 'payments' ? 'page' : undefined} to="/user/payments">Thanh toán</Link>
          <Link aria-current={current === 'notifications' ? 'page' : undefined} to="/user/notifications">Thông báo</Link>
          <Link aria-current={current === 'incidents' ? 'page' : undefined} to="/user/incidents">Sự cố của tôi</Link>
        </>}
    </nav>
  )
}

export function UserHubs() {
  const hubs = useApiData<HubSummary[]>('/hubs')

  return (
    <>
      <header className="page-heading"><h1>Khám phá Hub</h1><p>Chọn một Hub trong Khu đô thị ĐHQG-HCM để xem xe, chỗ đỗ và bộ sạc.</p></header>
      <UserNav current="hubs" />
      {hubs.status === 'loading' && <Loading />}
      {hubs.status === 'error' && <LoadError retry={hubs.retry} />}
      {hubs.status === 'success' && (hubs.data.length ? <HubGrid hubs={hubs.data} /> : <Empty title="Chưa có Hub trong danh sách" />)}
    </>
  )
}

export function UserHubDetail() {
  const { slug = '' } = useParams()
  const result = useApiData<HubDetail>(`/hubs/${encodeURIComponent(slug)}`)

  return (
    <>
      <Link className="text-link back-link" to="/user"><Icon name="back" size={18} /> Danh sách Hub</Link>
      {result.status === 'loading' && <Loading />}
      {result.status === 'error' && (result.error instanceof ApiError && result.error.status === 404
        ? <Empty title="Không tìm thấy Hub" description="Chọn một Hub khác trong danh sách." />
        : <LoadError retry={result.retry} />)}
      {result.status === 'success' && <HubDetails hub={result.data} />}
    </>
  )
}

function HubDetails({ hub }: { hub: HubDetail }) {
  const { session } = useAuth()
  const canBook = session.status !== 'authenticated' || session.account.role === 'USER'
  const availableVehicles = hub.vehicles.filter((vehicle) => vehicle.rentable ?? (vehicle.status === 'AVAILABLE' && hub.rentalStatus === 'AVAILABLE'))

  return (
    <>
      <header className="page-heading">
        <p className="eyebrow"><Icon name="pin" size={16} />{{ METRO: 'Hub Metro', UNIVERSITY: 'Hub trường đại học', DORMITORY: 'Hub ký túc xá' }[hub.kind]}</p>
        <h1>{hub.name}</h1><p>{hub.address}</p>
        {canBook && <Link className="text-link incident-report-link" to={incidentReportLink('HUB', hub.id)}>Báo cáo sự cố tại Hub <Icon name="arrow" size={16} /></Link>}
      </header>
      <dl className="service-grid">
        <div className="service-card"><dt>Thuê xe</dt><dd><StatusPill status={hub.rentalStatus} /></dd></div>
        <div className="service-card"><dt>Chỗ đỗ</dt><dd><StatusPill status={hub.parkingStatus} /></dd></div>
        <div className="service-card"><dt>Bộ sạc</dt><dd><StatusPill status={hub.chargingStatus} /></dd></div>
      </dl>
      <section className="page-section" aria-labelledby="hub-vehicles">
        <div className="section-heading">
          <h2 id="hub-vehicles">Xe khả dụng tại Hub</h2>
          <Link className="text-link" to={`/user/vehicles?hub=${encodeURIComponent(hub.slug)}`}>Lọc xe tại Hub <Icon name="arrow" size={17} /></Link>
        </div>
        {availableVehicles.length ? <VehicleGrid vehicles={availableVehicles} /> : <Empty title="Hiện chưa có xe khả dụng" />}
      </section>
      <div className="resource-grid page-section">
        <section aria-labelledby="hub-parking">
          <div className="section-heading"><h2 id="hub-parking">Chỗ đỗ</h2><span>{hub.counts.availableParkingBays} khả dụng</span></div>
          {hub.parkingBays.length ? <ul className="resource-list">{hub.parkingBays.map((bay) => <li key={bay.id}><strong>{bay.code}</strong><StatusPill status={bay.status} /></li>)}</ul> : <Empty title="Hub chưa có chỗ đỗ" />}
          {canBook && hub.parkingBays.length > 0 && <Link className="text-link resource-book-link" to={`/user/parking?hub=${encodeURIComponent(hub.slug)}`}>Tìm chỗ đỗ tại Hub <Icon name="arrow" size={16} /></Link>}
        </section>
        <section aria-labelledby="hub-chargers">
          <div className="section-heading"><h2 id="hub-chargers">Bộ sạc</h2><span>{hub.counts.availableChargers} khả dụng</span></div>
          {hub.chargers.length ? <ul className="resource-list">{hub.chargers.map((charger) => <li key={charger.id}><span><strong>{charger.code}</strong><small>{vehicleTypeLabels[charger.vehicleType]}</small></span><StatusPill status={charger.status} /></li>)}</ul> : <Empty title="Hub chưa có bộ sạc" />}
          {canBook && hub.chargers.length > 0 && <Link className="text-link resource-book-link" to={`/user/charging?hub=${encodeURIComponent(hub.slug)}`}>Tìm lịch sạc tại Hub <Icon name="arrow" size={16} /></Link>}
        </section>
      </div>
    </>
  )
}
