import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { StatusPill, vehicleTypeLabels } from '../components/Inventory'
import { Empty } from '../components/StateMessage'
import { changeChargingSession, type ChargingAction, type ChargingOverview, type ChargingReservationView, type ChargingSession } from '../operations-api'
import { useApiData } from '../useApiData'
import { ChargingSessionDetails } from './ChargingSessionDetails'
import { isExpiredSession, serviceError } from './facility-ui'
import { ChargingPlanning, ChargingPowerConfig } from './OperatorChargingPlan'
import { OperatorNav } from './OperatorNav'
import { Metric, OperatorHeading } from './operator-ui'
import { SupportLoadState } from './support-ui'
import './operations.css'

const chargingBase = '/operator/charging'
const powerFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })
const views = [
  { id: 'network', title: 'Năng lực sạc' },
  { id: 'plan', title: 'Lịch phân bổ' },
  { id: 'sessions', title: 'Phiên sạc' },
] as const
type ChargingView = typeof views[number]['id']

export default function OperatorCharging() {
  const hubs = useApiData<ChargingOverview['hub'][]>(chargingBase)
  const [params, setParams] = useSearchParams()
  const hubId = hubs.status === 'success' ? hubs.data.find(({ id }) => id === params.get('hubId'))?.id ?? hubs.data[0]?.id ?? '' : ''
  const view = views.find(({ id }) => id === params.get('view'))?.id ?? 'network'

  function changeView(next: ChargingView) {
    setParams({ ...(hubId ? { hubId } : {}), view: next }, { replace: true })
  }

  return <>
    <OperatorHeading title="Điều hành sạc" description="Lập lịch công suất cho các lượt đặt đã có và ghi nhận vận hành phiên sạc mô phỏng." />
    <OperatorNav current="charging" />
    <div className="operator-filters operations-filter">
      <label>Hub<select name="hubId" value={hubId} disabled={hubs.status !== 'success' || !hubs.data.length}
        onChange={(event) => setParams({ hubId: event.target.value, view }, { replace: true })}>
        {hubs.status === 'success' && hubs.data.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <div className="operator-actions" aria-label="Chế độ điều hành sạc">
        {views.map(({ id, title }) => <button key={id} type="button" aria-pressed={view === id} onClick={() => changeView(id)}
          className={`button ${view === id ? 'button-primary' : 'button-secondary'}`}>{title}</button>)}
      </div>
    </div>
    <SupportLoadState result={hubs} loading="Đang tải danh sách Hub…" error="Chưa tải được danh sách Hub." />
    {hubs.status === 'success' && (hubId ? <ChargingHubView key={`${hubId}:${view}`} hubId={hubId} view={view} hubs={hubs.data} onHubSelected={(id) => setParams({ hubId: id, view }, { replace: true })} /> : <Empty title="Chưa có Hub để theo dõi sạc" />)}
  </>
}

function ChargingHubView({ hubId, view, hubs, onHubSelected }: {
  hubId: string; view: ChargingView; hubs: ChargingOverview['hub'][]; onHubSelected: (id: string) => void
}) {
  const result = useApiData<ChargingOverview>(`${chargingBase}?hubId=${encodeURIComponent(hubId)}`)
  const [last, setLast] = useState<ChargingOverview | null>(null)
  const [notice, setNotice] = useState('')
  const fresh = result.status === 'success' ? result.data : null
  const overview = fresh ?? last

  useEffect(() => {
    if (fresh) setLast(fresh)
  }, [fresh])

  return <>
    {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
    <SupportLoadState result={result} loading="Đang cập nhật dữ liệu sạc…" error="Chưa tải được dữ liệu sạc." />
    {overview && <>
      <div className="operator-actions operations-filter">
        <button className="button button-secondary" type="button" onClick={result.retry} disabled={result.status === 'loading'}>Làm mới dữ liệu sạc</button>
        {result.status !== 'success' && <p className="operator-note">Đang hiển thị dữ liệu lấy từ lần tải trước.</p>}
      </div>
      {view === 'network' && <>
        <ChargingNetworkTable hubs={hubs.map((hub) => hub.id === hubId ? overview.hub : hub)} currentId={hubId} onHubSelected={onHubSelected} />
        <dl className="metric-grid" aria-label="Năng lực sạc của Hub">
          <Metric title="Giới hạn công suất Hub" value={`${powerFormat.format(overview.hub.chargingMaxWatts / 1000)} kW`} icon="bolt" detail="Mức cấu hình demo" />
          <Metric title="Bộ sạc" value={overview.chargers.length} icon="plug" detail={`${overview.chargers.filter(({ status }) => status === 'IN_USE').length} điểm đang sạc`} />
          <Metric title="Lượt đặt đã xác nhận" value={overview.reservations.filter(({ status }) => status === 'CONFIRMED').length} icon="clock" />
        </dl>
        <div className="operator-two-column page-section">
          <section className="rental-panel operator-panel operations-table" aria-labelledby="charging-equipment">
            <h2 id="charging-equipment">Bộ sạc và chỗ đỗ</h2>
            {overview.chargers.length ? <div className="table-scroll" role="region" tabIndex={0} aria-label="Bộ sạc và chỗ đỗ">
              <table className="inventory-table">
                <thead><tr><th scope="col">Điểm sạc</th><th scope="col">Chỗ đỗ</th><th scope="col">Giới hạn thiết bị</th></tr></thead>
                <tbody>{overview.chargers.map((charger) => <tr key={charger.id}>
                  <th scope="row">{charger.code}<small>{vehicleTypeLabels[charger.vehicleType]}</small><AssetStatus value={charger.status} /></th>
                  <td>{charger.parkingBay.code}<small><AssetStatus value={charger.parkingBay.status} /></small></td>
                  <td>{powerFormat.format(charger.maxPowerWatts / 1000)} kW</td>
                </tr>)}</tbody>
              </table>
            </div> : <Empty title="Hub chưa có bộ sạc" />}
          </section>
          {overview.chargers.length > 0 && <ChargingPowerConfig key={overview.hub.chargingPlanVersion} overview={overview}
            saved={() => { setNotice('Đã cập nhật giới hạn công suất demo.'); result.retry() }} reload={result.retry} />}
        </div>
      </>}
      {view === 'plan' && <ChargingPlanning overview={overview} updated={result.retry} />}
      {view === 'sessions' && <ChargingSessions overview={overview} updated={result.retry} />}
    </>}
  </>
}

function ChargingNetworkTable({ hubs, currentId, onHubSelected }: {
  hubs: ChargingOverview['hub'][]; currentId: string; onHubSelected: (id: string) => void
}) {
  return <section className="rental-panel operator-panel operations-table operations-filter" aria-labelledby="charging-network-capacity">
    <h2 id="charging-network-capacity">Công suất cấu hình theo Hub</h2>
    <div className="table-scroll" role="region" aria-label="Công suất mạng lưới" tabIndex={0}>
      <table className="inventory-table">
        <thead><tr><th scope="col">Hub</th><th scope="col">Giới hạn demo</th><th scope="col">Dịch vụ sạc</th><th scope="col">Dịch vụ đỗ</th></tr></thead>
        <tbody>{hubs.map((hub) => <tr key={hub.id}>
          <th scope="row"><button className="text-link" type="button" aria-pressed={hub.id === currentId} onClick={() => onHubSelected(hub.id)}>{hub.name}</button></th>
          <td>{powerFormat.format(hub.chargingMaxWatts / 1000)} kW</td><td><StatusPill status={hub.chargingStatus} /></td><td><StatusPill status={hub.parkingStatus} /></td>
        </tr>)}</tbody>
      </table>
    </div>
  </section>
}

function AssetStatus({ value }: { value: string }) {
  return value === 'AVAILABLE' || value === 'IN_USE' || value === 'OCCUPIED' || value === 'UNAVAILABLE' || value === 'RESERVED'
    ? <StatusPill status={value} /> : <span>{value}</span>
}

const sessionActions: Record<ChargingAction, { label: string; detail: string; success: string }> = {
  start: {
    label: 'Bắt đầu sạc', detail: 'Xác nhận mô phỏng xe đã kết nối đúng bộ sạc và đã vào chỗ đỗ liên kết.', success: 'Đã bắt đầu phiên sạc mô phỏng.',
  },
  stop: {
    label: 'Kết thúc sạc', detail: 'Dừng cấp điện. Chỗ đỗ tiếp tục giữ cho đến lúc xác nhận xe rời.', success: 'Đã kết thúc phiên sạc.',
  },
  interrupt: {
    label: 'Ghi nhận gián đoạn', detail: 'Dừng sạc và đánh dấu bộ sạc không khả dụng. Chỗ đỗ vẫn giữ cho xe.', success: 'Đã ghi nhận phiên sạc gián đoạn.',
  },
  release: {
    label: 'Xác nhận xe đã rời', detail: 'Chỉ xác nhận khi xe đã rời chỗ đỗ liên kết.', success: 'Đã ghi nhận xe rời chỗ đỗ.',
  },
}
function allowedSessionActions(reservation: ChargingReservationView, overview: ChargingOverview, now: number): ChargingAction[] {
  if (reservation.session?.status === 'CHARGING') return ['stop', 'interrupt']
  if (reservation.session) return reservation.session.releasedAt ? [] : ['release']
  const charger = overview.chargers.find(({ id }) => id === reservation.chargerId)
  const eligible = reservation.status === 'CONFIRMED' && Date.parse(reservation.startsAt) <= now && now < Date.parse(reservation.endsAt)
    && charger?.status === 'AVAILABLE' && (charger.parkingBay.status === 'AVAILABLE' || charger.parkingBay.status === 'RESERVED')
    && overview.hub.chargingStatus !== 'SUSPENDED' && overview.hub.parkingStatus !== 'SUSPENDED'
    && overview.allocations.some((slot) => slot.reservationId === reservation.id && slot.powerWatts > 0
      && Date.parse(slot.startsAt) <= now && now < Date.parse(slot.endsAt))
  return eligible ? ['start'] : []
}

function useChargingWindowTime(overview: ChargingOverview) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    let nextBoundary = Infinity
    for (const { startsAt, endsAt } of [...overview.reservations, ...overview.allocations]) {
      for (const at of [Date.parse(startsAt), Date.parse(endsAt)]) {
        if (at > now) nextBoundary = Math.min(nextBoundary, at)
      }
    }

    const refreshTime = () => setNow(Date.now())
    window.addEventListener('focus', refreshTime)
    const timer = Number.isFinite(nextBoundary)
      ? window.setTimeout(refreshTime, Math.min(Math.max(0, nextBoundary - Date.now()) + 1, 2_147_483_647))
      : undefined
    return () => {
      window.removeEventListener('focus', refreshTime)
      window.clearTimeout(timer)
    }
  }, [now, overview])

  return now
}

function ChargingSessions({ overview, updated }: { overview: ChargingOverview; updated: () => void }) {
  const { expireSession } = useAuth()
  const history = useApiData<ChargingSession[]>(`${chargingBase}/sessions?hubId=${encodeURIComponent(overview.hub.id)}`)
  const [selected, setSelected] = useState<{ reservationId: string; action: ChargingAction } | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [filter, setFilter] = useState('ALL')
  const now = useChargingWindowTime(overview)
  const current = overview.reservations.filter((reservation) => reservation.session
    ? !reservation.session.releasedAt : reservation.status === 'CONFIRMED' && Date.parse(reservation.endsAt) > now)
  const records = history.status === 'success' ? history.data.filter(item => filter === 'ALL' || item.status === filter) : []

  async function confirm() {
    if (!selected || pending) return
    const reservation = current.find(({ id }) => id === selected.reservationId)
    if (!reservation || !allowedSessionActions(reservation, overview, Date.now()).includes(selected.action)) {
      setSelected(null)
      setError('Thao tác không còn khả dụng trong khung giờ hiện tại.')
      updated()
      return
    }
    setPending(true)
    setError('')
    setNotice('')
    try {
      await changeChargingSession(selected.reservationId, selected.action)
      setNotice(sessionActions[selected.action].success)
      setSelected(null)
      history.retry()
      updated()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && error.status === 409) { setSelected(null); history.retry(); updated() }
      setError(serviceError(error, 'Chưa thực hiện được thao tác phiên sạc.'))
    } finally {
      setPending(false)
    }
  }

  return <>
    {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
    {error && <p className="account-feedback account-feedback-error rental-notice" role="alert">{error}</p>}
    <section aria-labelledby="current-charging">
      <div className="section-heading"><h2 id="current-charging">Điều hành phiên sạc</h2></div>
      {current.length ? <ul className="support-list operations-list-flush" aria-label="Lượt đặt sạc đang theo dõi">
        {current.map((reservation) => {
          const charger = overview.chargers.find(({ id }) => id === reservation.chargerId)
          const actions = allowedSessionActions(reservation, overview, now)
          const action = selected?.reservationId === reservation.id ? selected.action : null
          const canConfirm = action !== null && actions.includes(action)
          return <li key={reservation.id} className="rental-panel operator-panel operations-card">
            <div className="rental-card-heading"><h3>{charger?.code ?? reservation.chargerId}</h3>
              <span className="support-list-meta">{vehicleTypeLabels[reservation.vehicleType]}</span></div>
            <p>Mã đặt {reservation.id} · Chỗ đỗ {charger?.parkingBay.code ?? reservation.parkingBayId}</p>
            <p className="operator-note">Khung đặt {formatBookingTime(reservation.startsAt)} – {formatBookingTime(reservation.endsAt)}</p>
            {reservation.session ? <ChargingSessionDetails session={reservation.session} /> : <p className="operator-note">
              {actions.length ? 'Đã có công suất theo lịch. Cần xác nhận kết nối trước khi bắt đầu.'
                : 'Bắt đầu trong khung đặt khi có phân bổ công suất đã lưu và điểm sạc sẵn sàng.'}</p>}
            {action ? <div className="operator-affected">
              <h3>{sessionActions[action].label}</h3><p>{sessionActions[action].detail}</p>
              {!canConfirm && <p className="operator-note" role="status">Thao tác hiện chưa khả dụng.</p>}
              <div className="operator-actions">
                <button className="button button-primary" type="button" disabled={pending || !canConfirm} onClick={() => { void confirm() }}>{pending ? 'Đang cập nhật…' : 'Xác nhận thao tác sạc'}</button>
                <button className="button button-secondary" type="button" disabled={pending} onClick={() => setSelected(null)}>Quay lại</button>
              </div>
            </div> : <div className="operator-actions">{actions.map((item) => (
              <button key={item} type="button" className="button button-secondary" disabled={pending} onClick={() => {
                setSelected({ reservationId: reservation.id, action: item }); setNotice(''); setError('')
              }}>{sessionActions[item].label}</button>
            ))}</div>}
          </li>
        })}
      </ul> : <Empty title="Chưa có lượt đặt sạc đang theo dõi" />}
    </section>
    <section className="page-section operator-section" aria-labelledby="charging-history">
      <div className="section-heading"><h2 id="charging-history">Lịch sử phiên sạc</h2></div>
      <div className="operator-filters"><label>Trạng thái<select name="sessionStatus" value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="ALL">Tất cả trạng thái</option><option value="CHARGING">Đang sạc</option>
        <option value="COMPLETED">Đã kết thúc</option><option value="INTERRUPTED">Đã gián đoạn</option>
      </select></label><button className="button button-secondary" type="button" onClick={history.retry} disabled={history.status === 'loading'}>Làm mới lịch sử</button></div>
      <SupportLoadState result={history} loading="Đang tải lịch sử phiên sạc…" error="Chưa tải được lịch sử phiên sạc." />
      {history.status === 'success' && (records.length ? <ul className="support-list" aria-label="Lịch sử phiên sạc">
        {records.map((session) => <li key={session.id} className="rental-panel operator-panel operations-card">
          <h3>{session.charger.code}</h3><p className="support-list-meta">Lượt đặt {session.reservationId}</p>
          <ChargingSessionDetails session={session} />
        </li>)}
      </ul> : <Empty title="Chưa có phiên sạc ở trạng thái đã chọn" />)}
    </section>
  </>
}
