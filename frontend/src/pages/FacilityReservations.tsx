import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ApiError, facilityPath, updateFacilityReservation, type FacilityAction, type FacilityKind, type FacilityReservation, type FacilityStatus } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { vehicleTypeLabels } from '../components/Inventory'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'
import { UserChargingSession } from './ChargingSessionDetails'
import { facilityCopy, facilityPage, facilityResourceName, isExpiredSession, serviceError } from './facility-ui'
import { incidentReportLink, paymentLink } from './service-links'

const statuses: Record<FacilityStatus, { label: string; tone: string }> = {
  CONFIRMED: { label: 'Đã xác nhận', tone: 'reserved' },
  CHECKED_IN: { label: 'Đang đỗ', tone: 'occupied' },
  COMPLETED: { label: 'Đã hoàn thành', tone: 'available' },
  CANCELLED: { label: 'Đã hủy', tone: 'unavailable' },
  NO_SHOW: { label: 'Quá hạn check-in', tone: 'unavailable' },
  ENDED: { label: 'Đã hết khung giờ', tone: 'unavailable' },
}

const actionCopy: Record<FacilityAction, { title: string; submit: string; message: string; success: string }> = {
  checkIn: { title: 'Check-in', submit: 'Xác nhận check-in', message: 'Xác nhận xe đã vào đúng chỗ đỗ tại Hub.', success: 'Đã ghi nhận check-in. Chỗ đỗ hiện đang có xe.' },
  checkOut: { title: 'Check-out', submit: 'Xác nhận check-out', message: 'Xác nhận xe đã rời chỗ đỗ tại Hub.', success: 'Đã ghi nhận check-out và giải phóng chỗ đỗ.' },
  cancel: { title: 'Hủy lượt đặt', submit: 'Xác nhận hủy', message: 'Hủy lượt đặt sẽ giải phóng các tài nguyên đã giữ.', success: 'Đã hủy lượt đặt và giải phóng tài nguyên đã giữ.' },
}
const orderedActions: FacilityAction[] = ['checkIn', 'checkOut', 'cancel']

function ReservationBadge({ reservation }: { reservation: FacilityReservation }) {
  const status = reservation.overdue ? { label: 'Quá giờ rời chỗ', tone: 'occupied' } : statuses[reservation.status]
  return <span className={`status-pill status-${status.tone}`}><span aria-hidden="true" />{status.label}</span>
}

function ReservationFacts({ reservation, detailed = false }: { reservation: FacilityReservation; detailed?: boolean }) {
  return <dl className="rental-facts">
    <div><dt>Hub</dt><dd>{reservation.hub.name}</dd></div>
    <div><dt>Loại xe</dt><dd>{vehicleTypeLabels[reservation.vehicleType]}</dd></div>
    {reservation.charger && <div><dt>Chỗ đỗ liên kết</dt><dd>{reservation.parkingBay.code}</dd></div>}
    <div><dt>Bắt đầu</dt><dd>{formatBookingTime(reservation.startsAt)}</dd></div>
    <div><dt>Kết thúc</dt><dd>{formatBookingTime(reservation.endsAt)}</dd></div>
    {detailed && reservation.arrivalExpiresAt && <div><dt>Hạn check-in</dt><dd>{formatBookingTime(reservation.arrivalExpiresAt)}</dd></div>}
    {detailed && reservation.checkedInAt && <div><dt>Đã check-in lúc</dt><dd>{formatBookingTime(reservation.checkedInAt)}</dd></div>}
    {detailed && reservation.checkedOutAt && <div><dt>Đã check-out lúc</dt><dd>{formatBookingTime(reservation.checkedOutAt)}</dd></div>}
  </dl>
}

export function FacilityHistory({ kind }: { kind: FacilityKind }) {
  const result = useApiData<FacilityReservation[]>(facilityPath[kind])
  const { expireSession } = useAuth()
  const { nav, historyTitle, findTitle } = facilityCopy[kind]
  const expired = result.status === 'error' && isExpiredSession(result.error)
  useEffect(() => { if (expired) expireSession() }, [expired, expireSession])

  return <>
    <header className="page-heading"><h1>{historyTitle}</h1>
      <p>Theo dõi lượt đặt và các thao tác có thể thực hiện. Giờ Việt Nam (UTC+7).</p>
    </header>
    <UserNav current={nav} />
    <div className="rental-history-tools">
      <Link to={facilityPage(kind)} className="button button-primary">{findTitle} <Icon name="arrow" size={17} /></Link>
      {result.status === 'success' && <button className="text-link" type="button" onClick={result.retry}>Làm mới</button>}
    </div>
    {(result.status === 'loading' || expired) && <Loading message="Đang tải lịch đặt…" />}
    {result.status === 'error' && !expired && <LoadError retry={result.retry} message={serviceError(result.error, 'Chưa tải được lịch đặt.')} />}
    {result.status === 'success' && (result.data.length > 0 ? (
      <ul className="rental-history">{result.data.map((reservation) => (
        <li className="rental-panel" key={reservation.id}>
          <div className="rental-card-heading"><h2>{facilityResourceName(reservation)}</h2><ReservationBadge reservation={reservation} /></div>
          <p className="rental-booking-id">Mã đặt <strong>{reservation.id}</strong></p>
          <ReservationFacts reservation={reservation} />
          <Link className="text-link" to={`${facilityPage(kind)}/reservations/${encodeURIComponent(reservation.id)}`}
            aria-label={`Xem chi tiết lượt đặt ${reservation.id}`}>Xem chi tiết <Icon name="arrow" size={16} /></Link>
        </li>
      ))}</ul>
    ) : <Empty title={kind === 'PARKING' ? 'Bạn chưa đặt chỗ đỗ' : 'Bạn chưa đặt lịch sạc'} />)}
  </>
}

export function FacilityDetail({ kind }: { kind: FacilityKind }) {
  const { id = '' } = useParams()
  return <FacilityDetailContent key={`${kind}:${id}`} kind={kind} id={id} />
}

function FacilityDetailContent({ kind, id }: { kind: FacilityKind; id: string }) {
  const result = useApiData<FacilityReservation>(`${facilityPath[kind]}/${encodeURIComponent(id)}`)
  const { expireSession } = useAuth()
  const { state } = useLocation()
  const [notice, setNotice] = useState(() => typeof state?.notice === 'string' ? state.notice : '')
  const [action, setAction] = useState<FacilityAction | null>(null)
  const reservation = result.status === 'success' ? result.data : undefined
  const expired = result.status === 'error' && isExpiredSession(result.error)
  const { retry } = result
  const { historyTitle, nav } = facilityCopy[kind]
  useEffect(() => { if (expired) expireSession() }, [expired, expireSession])

  useEffect(() => {
    if (!reservation || (reservation.status !== 'CONFIRMED' && reservation.status !== 'CHECKED_IN')) return
    const now = Date.now()
    const deadlines = reservation.status === 'CHECKED_IN'
      ? [reservation.endsAt] : [reservation.startsAt, reservation.arrivalExpiresAt ?? reservation.endsAt]
    const next = deadlines.map(Date.parse).find((value) => value > now)
    if (!next) return
    const timer = window.setTimeout(retry, Math.min(next - now + 250, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [reservation, retry])

  const payable = kind === 'PARKING' ? reservation?.status === 'COMPLETED' : reservation?.status === 'CONFIRMED'
  return <>
    <Link className="text-link back-link" to={`${facilityPage(kind)}/reservations`}><Icon name="back" size={17} /> {historyTitle}</Link>
    <header className="page-heading">
      <h1>{kind === 'PARKING' ? 'Chi tiết đặt chỗ đỗ' : 'Chi tiết lịch sạc'}</h1>
      <p>Giờ Việt Nam (UTC+7).</p>
    </header>
    <UserNav current={nav} />
    {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
    {(result.status === 'loading' || expired) && <Loading message="Đang tải chi tiết lượt đặt…" />}
    {result.status === 'error' && !expired && (result.error instanceof ApiError && result.error.status === 404
      ? <Empty title="Không tìm thấy lượt đặt" description="Quay lại lịch đặt để xem các lượt thuộc tài khoản của bạn." />
      : <LoadError retry={retry} message={serviceError(result.error, 'Chưa tải được chi tiết lượt đặt.')} />)}
    {reservation && <div className="rental-layout">
      <section className="rental-panel" aria-labelledby="facility-booking">
        <div className="rental-card-heading"><h2 id="facility-booking">{facilityResourceName(reservation)}</h2><ReservationBadge reservation={reservation} /></div>
        <p className="rental-booking-id">Mã đặt <strong>{reservation.id}</strong></p>
        <ReservationFacts reservation={reservation} detailed />
        {kind === 'CHARGING' && <UserChargingSession reservationId={id} />}
        <Link className="text-link incident-report-link" to={incidentReportLink('RESERVATION', reservation.id)}>Báo cáo sự cố <Icon name="arrow" size={16} /></Link>
      </section>
      <aside className="rental-panel" aria-labelledby="facility-actions">
        <div className="rental-card-heading"><h2 id="facility-actions">Quản lý lượt đặt</h2><button className="text-link" type="button" onClick={retry}>Làm mới</button></div>
        {action && reservation.actions[action] ? <FacilityActionForm reservation={reservation} action={action} close={() => setAction(null)}
          complete={() => { setNotice(actionCopy[action].success); setAction(null); retry() }} /> : <>
          <div className="rental-actions rental-actions-stacked">
            {orderedActions.filter((entry) => reservation.actions[entry]).map((entry) => <button className={`button ${entry === 'cancel' ? 'button-secondary' : 'button-primary'}`}
              key={entry} type="button" onClick={() => { setNotice(''); setAction(entry) }}>{actionCopy[entry].title}</button>)}
            {payable && <Link className="button button-secondary" to={paymentLink({ service: kind, referenceId: id })}>Xem khoản thu demo <Icon name="arrow" size={16} /></Link>}
          </div>
          {reservation.overdue && <p className="account-feedback account-feedback-error" role="status">Đã quá giờ rời chỗ. Hãy check-out sau khi xe đã rời để giải phóng chỗ đỗ.</p>}
          {kind === 'PARKING' && reservation.status === 'CONFIRMED' && !reservation.actions.checkIn && <p className="rental-hint">Check-in khả dụng khi đến khung giờ và chỗ đỗ sẵn sàng.</p>}
          {reservation.status === 'NO_SHOW' && <p className="rental-hint">Chỗ đỗ đã được giải phóng sau khi hết hạn check-in.</p>}
          {!orderedActions.some((entry) => reservation.actions[entry]) && !payable && <Link className="text-link" to={facilityPage(kind)}>{facilityCopy[kind].findTitle} <Icon name="arrow" size={16} /></Link>}
        </>}
      </aside>
    </div>}
  </>
}

function FacilityActionForm({ reservation, action, close, complete }: {
  reservation: FacilityReservation
  action: FacilityAction
  close: () => void
  complete: () => void
}) {
  const { expireSession } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const { title, submit, message } = actionCopy[action]

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError('')
    try {
      await updateFacilityReservation(reservation.kind, reservation.id, action)
      complete()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa thể hoàn tất thao tác. Hãy thử lại.'))
    } finally {
      setPending(false)
    }
  }

  return <form className="rental-form rental-action-form" onSubmit={send} aria-busy={pending}>
    <h3>{title}</h3><p><strong>{reservation.hub.name}</strong> · {facilityResourceName(reservation)}</p><p>{message}</p>
    {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
    <div className="rental-actions">
      <button className={`button ${action === 'cancel' ? 'button-danger' : 'button-primary'}`} type="submit" disabled={pending}>{pending ? 'Đang xử lý…' : submit}</button>
      <button type="button" className="button button-secondary" onClick={close} disabled={pending}>Quay lại</button>
    </div>
  </form>
}
