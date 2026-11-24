import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { ApiError, cancelBooking, extendRental, pickUpVehicle, returnVehicle, type Booking, type BookingStatus } from '../api'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp, formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { vehicleTypeLabels } from '../components/Inventory'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'
import { incidentReportLink, paymentLink } from './service-links'
import './bookings.css'

export { Reservation } from './Reservation'

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const bookingStatuses: Record<BookingStatus, { label: string; tone: string }> = {
  CONFIRMED: { label: 'Đã xác nhận', tone: 'reserved' },
  ACTIVE: { label: 'Đang thuê', tone: 'in_use' },
  COMPLETED: { label: 'Đã hoàn thành', tone: 'available' },
  CANCELLED: { label: 'Đã hủy', tone: 'unavailable' },
  EXPIRED: { label: 'Hết hạn nhận xe', tone: 'unavailable' },
}

const actionCopy = {
  pickup: { title: 'Nhận xe', submit: 'Xác nhận nhận xe', success: 'Đã ghi nhận nhận xe.' },
  extend: { title: 'Gia hạn lượt thuê', submit: 'Xác nhận gia hạn', success: 'Đã cập nhật thời gian trả xe.' },
  return: { title: 'Trả xe', submit: 'Xác nhận trả xe', success: 'Đã ghi nhận trả xe và hoàn thành lượt thuê.' },
  cancel: { title: 'Hủy đặt xe', submit: 'Xác nhận hủy', success: 'Đã hủy và giải phóng tài nguyên đã giữ.' },
}

type Action = keyof typeof actionCopy
const orderedActions: Action[] = ['pickup', 'extend', 'return', 'cancel']

function BookingBadge({ status }: { status: BookingStatus }) {
  const { tone, label } = bookingStatuses[status]
  return <span className={`status-pill status-${tone}`}><span aria-hidden="true" />{label}</span>
}

function BookingFacts({ booking, detail = false }: { booking: Booking; detail?: boolean }) {
  return (
    <dl className="rental-facts">
      <div><dt>Hub lấy xe</dt><dd>{booking.pickupHub.name}</dd></div>
      <div><dt>Hub trả xe</dt><dd>{booking.returnHub.name}</dd></div>
      <div><dt>Lấy xe dự kiến</dt><dd>{formatBookingTime(booking.startsAt)}</dd></div>
      <div><dt>Trả xe dự kiến</dt><dd>{formatBookingTime(booking.endsAt)}</dd></div>
      {detail && booking.status === 'CONFIRMED' && <div><dt>Hạn nhận xe</dt><dd>{formatBookingTime(booking.pickupExpiresAt)}</dd></div>}
      {detail && booking.returnBay && <div><dt>Mã chỗ trả</dt><dd>{booking.returnBay.code}</dd></div>}
      {detail && booking.quote && <div><dt>Giá thuê mô phỏng đã chấp nhận</dt><dd>{currency.format(booking.quote.amountVnd)}</dd></div>}
      {booking.rental && <div><dt>Đã nhận lúc</dt><dd>{formatBookingTime(booking.rental.startedAt)}</dd></div>}
      {booking.rental?.returnedAt && <div><dt>Đã trả lúc</dt><dd>{formatBookingTime(booking.rental.returnedAt)}</dd></div>}
    </dl>
  )
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback
}

export function BookingHistory() {
  const result = useApiData<Booking[]>('/bookings')
  const { expireSession } = useAuth()
  const unauthenticated = result.status === 'error' && result.error instanceof ApiError && result.error.status === 401
  useEffect(() => { if (unauthenticated) expireSession() }, [unauthenticated, expireSession])

  return (
    <>
      <header className="page-heading">
        <h1>Đặt xe của tôi</h1>
        <p>Xem lượt đặt đang mở, chuyến đang thuê và lịch sử của bạn. Thời gian hiển thị theo giờ Việt Nam (UTC+7).</p>
      </header>
      <UserNav current="bookings" />
      <div className="rental-history-tools">
        <Link className="button button-primary" to="/user/bookings/new">Tạo lượt đặt <Icon name="arrow" size={17} /></Link>
        {result.status === 'success' && <button type="button" className="text-link" onClick={result.retry}>Làm mới</button>}
      </div>
      {(result.status === 'loading' || unauthenticated) && <Loading message="Đang tải lượt đặt…" />}
      {result.status === 'error' && !unauthenticated && <LoadError retry={result.retry} message={errorMessage(result.error, 'Không thể tải các lượt đặt.')} />}
      {result.status === 'success' && (result.data.length ? (
        <ul className="rental-history">
          {result.data.map((booking) => {
            const actions = orderedActions.filter((action) => booking.actions[action])
            return (
              <li className="rental-panel" key={booking.id}>
                <div className="rental-card-heading">
                  <div><h2>{booking.vehicle.code}</h2><p>{vehicleTypeLabels[booking.vehicle.type]}</p></div>
                  <BookingBadge status={booking.status} />
                </div>
                <p className="rental-booking-id">Mã đặt xe <strong>{booking.id}</strong></p>
                <BookingFacts booking={booking} />
                <div className="rental-card-footer">
                  {actions.length > 0 && <p>{actions.map((action) => actionCopy[action].title).join(' · ')}</p>}
                  <Link className="text-link" to={`/user/bookings/${encodeURIComponent(booking.id)}`} aria-label={`Xem chi tiết lượt đặt ${booking.id}`}>
                    Xem chi tiết <Icon name="arrow" size={16} />
                  </Link>
                </div>
              </li>
            )
          })}
        </ul>
      ) : <Empty title="Bạn chưa có lượt đặt xe" description="Tìm xe khả dụng tại một Hub để bắt đầu." />)}
    </>
  )
}

export function BookingDetail() {
  const { id = '' } = useParams()
  return <BookingDetailContent key={id} id={id} />
}

function BookingDetailContent({ id }: { id: string }) {
  const result = useApiData<Booking>(`/bookings/${encodeURIComponent(id)}`)
  const { state } = useLocation()
  const { expireSession } = useAuth()
  const [notice, setNotice] = useState(() => typeof state?.notice === 'string' ? state.notice : '')
  const [selectedAction, setSelectedAction] = useState<Action | null>(null)
  const booking = result.status === 'success' ? result.data : undefined
  const retry = result.retry
  const unauthenticated = result.status === 'error' && result.error instanceof ApiError && result.error.status === 401

  useEffect(() => { if (unauthenticated) expireSession() }, [unauthenticated, expireSession])

  useEffect(() => {
    if (booking?.status !== 'CONFIRMED') return
    const now = Date.now()
    const nextChange = [Date.parse(booking.startsAt), Date.parse(booking.pickupExpiresAt)].find((value) => value > now)
    if (!nextChange) return
    const timer = window.setTimeout(retry, Math.min(nextChange - now + 250, 2_147_483_647))
    return () => window.clearTimeout(timer)
  }, [booking, retry])

  function complete(action: Action) {
    setNotice(actionCopy[action].success)
    setSelectedAction(null)
    retry()
  }

  return (
    <>
      <Link className="text-link back-link" to="/user/bookings"><Icon name="back" size={18} /> Đặt xe của tôi</Link>
      <header className="page-heading">
        <h1>{booking?.status === 'ACTIVE' ? 'Lượt thuê đang hoạt động' : 'Chi tiết đặt xe'}</h1>
        <p>Thời gian hiển thị theo giờ Việt Nam (UTC+7).</p>
      </header>
      {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
      {(result.status === 'loading' || unauthenticated) && <Loading message="Đang tải chi tiết lượt đặt…" />}
      {result.status === 'error' && !unauthenticated && (result.error instanceof ApiError && result.error.status === 404
        ? <Empty title="Không tìm thấy lượt đặt xe" description="Bạn có thể quay lại để xem các lượt đặt thuộc tài khoản của mình." />
        : <LoadError retry={retry} message={errorMessage(result.error, 'Không thể tải chi tiết lượt đặt.')} />)}
      {booking && (
        <div className="rental-layout">
          <section className="rental-panel" aria-labelledby="booking-vehicle">
            <div className="rental-card-heading">
              <div><h2 id="booking-vehicle">{booking.vehicle.code}</h2><p>{vehicleTypeLabels[booking.vehicle.type]} · Pin {booking.vehicle.batteryLevel}%</p></div>
              <BookingBadge status={booking.status} />
            </div>
            <p className="rental-booking-id">Mã đặt xe <strong>{booking.id}</strong></p>
            <BookingFacts booking={booking} detail />
            <Link className="text-link incident-report-link" to={incidentReportLink('BOOKING', booking.id)}>Báo cáo sự cố <Icon name="arrow" size={16} /></Link>
          </section>
          <aside className="rental-panel rental-next" aria-labelledby="booking-actions">
            <div className="rental-card-heading"><h2 id="booking-actions">Quản lý lượt đặt</h2><button type="button" className="text-link" onClick={retry}>Làm mới</button></div>
            {selectedAction && booking.actions[selectedAction] ? (
              <BookingActionForm key={selectedAction} booking={booking} action={selectedAction} onClose={() => setSelectedAction(null)} onComplete={complete} />
            ) : (
              <>
                <div className="rental-actions rental-actions-stacked">
                  {orderedActions.filter((action) => booking.actions[action]).map((action) => (
                    <button type="button" key={action} className={`button ${action === 'pickup' || action === 'return' ? 'button-primary' : 'button-secondary'}`} onClick={() => { setNotice(''); setSelectedAction(action) }}>
                      {actionCopy[action].title}
                    </button>
                  ))}
                </div>
                {booking.status === 'CONFIRMED' && !booking.actions.pickup && <p className="rental-hint">Thao tác nhận xe sẽ khả dụng khi lượt đặt đáp ứng cửa sổ nhận xe.</p>}
                {booking.status === 'EXPIRED' && <p className="rental-hint">Cửa sổ nhận xe đã kết thúc. Bạn có thể tìm xe khác để đặt.</p>}
                {booking.status === 'COMPLETED' && <p><Link className="text-link" to={paymentLink({ service: 'RENTAL', referenceId: booking.id })}>Xem khoản thu demo <Icon name="arrow" size={16} /></Link></p>}
                {['CANCELLED', 'COMPLETED', 'EXPIRED'].includes(booking.status) && <Link className="text-link" to="/user/vehicles">Tìm xe khác <Icon name="arrow" size={17} /></Link>}
              </>
            )}
          </aside>
        </div>
      )}
    </>
  )
}

function BookingActionForm({ booking, action, onClose, onComplete }: {
  booking: Booking
  action: Action
  onClose: () => void
  onComplete: (action: Action) => void
}) {
  const { expireSession } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const handoff = action === 'pickup' || action === 'return'
  const hub = action === 'pickup' ? booking.pickupHub : booking.returnHub

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError('')
    const form = new FormData(event.currentTarget)
    const vehicleCode = String(form.get('vehicleCode') ?? '').trim()
    const endsAt = action === 'extend' ? bookingTimestamp(String(form.get('endsAt') ?? '')) : null

    if (handoff && (!vehicleCode || form.get('confirmed') !== 'on')) {
      setError('Nhập mã phương tiện và chọn xác nhận thao tác tại Hub.')
      return
    }
    if (action === 'extend' && (!endsAt || Date.parse(endsAt) <= Math.max(Date.now(), Date.parse(booking.endsAt)))) {
      setError('Chọn thời điểm sau giờ trả xe hiện tại và sau thời điểm bây giờ.')
      return
    }

    setPending(true)
    try {
      if (action === 'cancel') await cancelBooking(booking.id)
      if (action === 'extend' && endsAt) await extendRental(booking.id, endsAt)
      if (action === 'pickup') await pickUpVehicle(booking.id, { hubId: hub.id, vehicleCode, confirmed: true })
      if (action === 'return') await returnVehicle(booking.id, { hubId: hub.id, vehicleCode, confirmed: true })
      onComplete(action)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expireSession()
      setError(errorMessage(error, 'Không thể hoàn tất thao tác. Vui lòng thử lại.'))
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="rental-form rental-action-form" aria-busy={pending} onSubmit={submit} noValidate>
      <h3>{actionCopy[action].title}</h3>
      <fieldset disabled={pending}>
        {action === 'cancel' && <p>Xác nhận hủy lượt đặt {booking.vehicle.code}. Xe và chỗ trả đã giữ sẽ được giải phóng.</p>}
        {action === 'extend' && <>
          <p>Giờ trả dự kiến hiện tại <strong>{formatBookingTime(booking.endsAt)}</strong>.</p>
          <label>Giờ trả xe mới<input type="datetime-local" name="endsAt" defaultValue={bookingDateInput(Math.max(Date.now(), Date.parse(booking.endsAt)) + 60 * 60_000)} /></label>
          <p className="rental-hint">Hệ thống sẽ kiểm tra các lượt đặt tiếp theo trước khi gia hạn.</p>
        </>}
        {handoff && <>
          <p><strong>{hub.name}</strong>{action === 'return' && booking.returnBay ? ` · Chỗ ${booking.returnBay.code}` : ''}</p>
          <p className="rental-hint">Xác nhận mô phỏng tại Hub. Nhập mã trên phương tiện cần {action === 'pickup' ? 'nhận' : 'trả'}.</p>
          <label>Mã phương tiện<input type="text" name="vehicleCode" autoComplete="off" maxLength={80} /></label>
          <label className="rental-check"><input type="checkbox" name="confirmed" /> Tôi xác nhận {action === 'pickup' ? 'đã đối chiếu xe tại Hub lấy xe.' : 'đã đặt xe đúng chỗ tại Hub trả xe.'}</label>
        </>}
      </fieldset>
      {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
      <div className="rental-actions">
        <button type="submit" className={`button ${action === 'cancel' ? 'button-danger' : 'button-primary'}`} disabled={pending}>
          {pending ? 'Đang xử lý…' : actionCopy[action].submit}
        </button>
        <button type="button" className="button button-secondary" disabled={pending} onClick={onClose}>Quay lại</button>
      </div>
    </form>
  )
}
