import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { ApiError, createBooking, previewBooking, type BookingInput, type BookingPreview, type HubSummary, type QuotedBookingInput, type Vehicle } from '../api'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp, formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { vehicleTypeLabels } from '../components/Inventory'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'

type Attempt = { key: string; input: QuotedBookingInput }
const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })

function readAttempt(storageKey: string): Attempt | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey)
    if (!raw) return
    const saved: Attempt = JSON.parse(raw)
    if (typeof saved.key === 'string' && saved.input
      && [saved.input.vehicleId, saved.input.pickupHubId, saved.input.returnHubId].every((id) => typeof id === 'string' && id)
      && /^DEMO_RENTAL_V[1-9]\d{0,9}$/.test(saved.input.expectedTariffCode)
      && Number.isInteger(saved.input.expectedAmountVnd) && saved.input.expectedAmountVnd >= 0
      && typeof saved.input.endsAt === 'string' && Number.isFinite(Date.parse(saved.input.endsAt))
      && (saved.input.startsAt === undefined || typeof saved.input.startsAt === 'string' && Number.isFinite(Date.parse(saved.input.startsAt)))) return saved
  } catch {
    return
  }
}

function storeAttempt(storageKey: string, attempt?: Attempt) {
  try {
    if (attempt) sessionStorage.setItem(storageKey, JSON.stringify(attempt))
    else sessionStorage.removeItem(storageKey)
  } catch {
    // A retry in this page still uses the key held in memory.
  }
}

function resolveHub(hubs: HubSummary[], value: string) {
  return hubs.find((hub) => hub.id === value || hub.slug === value)
}

export function Reservation() {
  const [query] = useSearchParams()
  const { session } = useAuth()
  if (session.status !== 'authenticated') return null
  const identity = `${session.account.id}:${query}`
  return (
    <>
      <header className="page-heading">
        <h1>Đặt xe điện</h1>
        <p>Chọn xe, Hub lấy và trả xe, sau đó kiểm tra lại thời gian trước khi xác nhận.</p>
      </header>
      <UserNav current="bookings" />
      <ReservationForm key={identity} query={query} storageKey={`emobility:booking-attempt:${identity}`} />
    </>
  )
}

function ReservationForm({ query, storageKey }: { query: URLSearchParams; storageKey: string }) {
  const navigate = useNavigate()
  const { expireSession } = useAuth()
  const [savedAttempt] = useState(() => readAttempt(storageKey))
  const attempt = useRef(savedAttempt)
  const [pickup, setPickup] = useState(savedAttempt?.input.pickupHubId ?? query.get('pickupHubId') ?? query.get('pickupHub') ?? '')
  const [dropoff, setDropoff] = useState(savedAttempt?.input.returnHubId ?? query.get('returnHubId') ?? query.get('returnHub') ?? pickup)
  const [vehicleId, setVehicleId] = useState(savedAttempt?.input.vehicleId ?? query.get('vehicleId') ?? '')
  const [scheduled, setScheduled] = useState(!!savedAttempt?.input.startsAt)
  const [starts, setStarts] = useState(savedAttempt?.input.startsAt ? bookingDateInput(savedAttempt.input.startsAt) : '')
  const [ends, setEnds] = useState(() => bookingDateInput(savedAttempt?.input.endsAt ?? Date.now() + 60 * 60_000))
  const [confirmation, setConfirmation] = useState<QuotedBookingInput | null>(savedAttempt?.input ?? null)
  const [previewTimes, setPreviewTimes] = useState<BookingPreview>()
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const hubs = useApiData<HubSummary[]>('/hubs')
  const catalog = hubs.status === 'success' ? hubs.data : []
  const pickupHub = resolveHub(catalog, pickup)
  const returnHub = resolveHub(catalog, dropoff)
  const vehicles = useApiData<Vehicle[]>(pickupHub ? `/vehicles?hub=${encodeURIComponent(pickupHub.slug)}` : null)
  const inventory = vehicles.status === 'success' ? vehicles.data : []
  const selectedVehicle = inventory.find((item) => item.id === vehicleId)

  function canSelect(vehicle: Vehicle) {
    return vehicle.rentable === true || (scheduled && pickupHub?.rentalStatus === 'AVAILABLE'
      && (vehicle.status === 'RESERVED' || vehicle.status === 'IN_USE'))
  }

  function changePickup(value: string) {
    setPickup(value)
    setVehicleId('')
    setError('')
    if (!returnHub || returnHub.id === pickupHub?.id) setDropoff(value)
  }

  async function review(input: BookingInput) {
    const result = await previewBooking(input)
    setPreviewTimes(result)
    setConfirmation({ ...input, expectedTariffCode: result.quote.tariffCode, expectedAmountVnd: result.quote.amountVnd })
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError('')
    if (!pickupHub || !returnHub || !selectedVehicle) {
      setError('Chọn xe, Hub lấy xe và Hub trả xe.')
      return
    }
    if (!canSelect(selectedVehicle)) {
      setError('Xe đã chọn hiện chưa khả dụng. Hãy chọn một xe khác.')
      return
    }
    const startsAt = scheduled ? bookingTimestamp(starts) : undefined
    const endsAt = bookingTimestamp(ends)
    if (startsAt === null || endsAt === null) {
      setError('Nhập ngày giờ hợp lệ theo giờ Việt Nam.')
      return
    }
    const begins = startsAt ? Date.parse(startsAt) : Date.now()
    if (startsAt && begins < Date.now()) {
      setError('Chọn giờ lấy xe trong tương lai hoặc chọn “Lấy xe ngay”.')
      return
    }
    if (Date.parse(endsAt) <= begins) {
      setError('Thời gian trả xe phải sau thời gian lấy xe.')
      return
    }
    const input = { vehicleId, pickupHubId: pickupHub.id, returnHubId: returnHub.id, startsAt, endsAt }
    setPending(true)
    try {
      await review(input)
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expireSession()
      setError(error instanceof ApiError ? error.message : 'Không thể kiểm tra lựa chọn. Vui lòng thử lại.')
    } finally {
      setPending(false)
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!confirmation || pending) return
    setError('')
    setPending(true)
    try {
      if (!attempt.current || JSON.stringify(attempt.current.input) !== JSON.stringify(confirmation)) {
        attempt.current = { key: crypto.randomUUID(), input: confirmation }
      }
      storeAttempt(storageKey, attempt.current)
      const booking = await createBooking(attempt.current.input, attempt.current.key)
      storeAttempt(storageKey)
      navigate(`/user/bookings/${encodeURIComponent(booking.id)}`, { replace: true, state: {
        notice: booking.status === 'CONFIRMED' ? 'Đã xác nhận đặt xe.' : 'Đã tải lượt đặt của yêu cầu này.',
      } })
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) expireSession()
      if (error instanceof ApiError && error.code === 'BOOKING_QUOTE_CHANGED') {
        const { expectedTariffCode: _code, expectedAmountVnd: _amount, ...selection } = confirmation
        attempt.current = undefined
        storeAttempt(storageKey)
        try {
          await review(selection)
          setError(error.message)
        } catch (refreshError) {
          if (refreshError instanceof ApiError && refreshError.status === 401) expireSession()
          setConfirmation(null)
          setPreviewTimes(undefined)
          setError(refreshError instanceof ApiError ? refreshError.message : 'Chưa tải được báo giá mới. Kiểm tra lại lựa chọn.')
        }
      } else {
        setError(error instanceof ApiError ? error.message : 'Chưa nhận được xác nhận. Thử lại để kiểm tra kết quả của cùng yêu cầu.')
      }
    } finally {
      setPending(false)
    }
  }

  if (hubs.status === 'loading') return <Loading message="Đang tải danh sách Hub…" />
  if (hubs.status === 'error') return <LoadError retry={hubs.retry} message="Không thể tải danh sách Hub." />
  if (catalog.length === 0) return <Empty title="Chưa có Hub để đặt xe" />

  return (
    <div className="rental-layout">
      {confirmation ? (
        <section className="rental-panel" aria-labelledby="reservation-confirmation">
          <h2 id="reservation-confirmation">Xác nhận đặt xe</h2>
          <dl className="rental-facts">
            <div><dt>Xe đã chọn</dt><dd>{selectedVehicle ? `${selectedVehicle.code} · ${vehicleTypeLabels[selectedVehicle.type]}` : confirmation.vehicleId}</dd></div>
            <div><dt>Hub lấy xe</dt><dd>{pickupHub?.name ?? confirmation.pickupHubId}</dd></div>
            <div><dt>Hub trả xe</dt><dd>{returnHub?.name ?? confirmation.returnHubId}</dd></div>
            <div><dt>Giờ lấy xe dự kiến</dt><dd>{confirmation.startsAt ? formatBookingTime(previewTimes?.startsAt ?? confirmation.startsAt) : 'Khi hệ thống xác nhận'}</dd></div>
            <div><dt>Giờ trả xe dự kiến</dt><dd>{formatBookingTime(previewTimes?.endsAt ?? confirmation.endsAt)}</dd></div>
            {confirmation.startsAt && previewTimes && <div><dt>Hạn nhận xe dự kiến</dt><dd>{formatBookingTime(previewTimes.pickupExpiresAt)}</dd></div>}
            <div><dt>Giá thuê mô phỏng</dt><dd>{currency.format(confirmation.expectedAmountVnd)}</dd></div>
          </dl>
          <form className="rental-form" onSubmit={confirm} aria-busy={pending}>
            {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
            <div className="rental-actions">
              <button type="submit" className="button button-primary" disabled={pending}>
                {pending ? 'Đang xác nhận…' : 'Xác nhận đặt xe'}
              </button>
              <button type="button" className="button button-secondary" disabled={pending} onClick={() => {
                setConfirmation(null)
                setPreviewTimes(undefined)
                setError('')
                hubs.retry()
                vehicles.retry()
              }}>Chỉnh lại lựa chọn</button>
              {!pending && error && <Link className="text-link" to="/user/vehicles">Tìm xe khác</Link>}
            </div>
          </form>
        </section>
      ) : (
        <section className="rental-panel" aria-labelledby="reservation-choices">
          <h2 id="reservation-choices">Thông tin đặt xe</h2>
          <form className="rental-form" aria-busy={pending} noValidate onSubmit={preview}>
            <div className="rental-field-grid">
              <label>Hub lấy xe<select name="pickupHubId" value={pickupHub?.id ?? ''} disabled={pending} onChange={(event) => changePickup(event.target.value)}>
                <option value="">Chọn Hub lấy xe</option>
                {catalog.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}
              </select></label>
              <label>Hub trả xe<select name="returnHubId" value={returnHub?.id ?? ''} disabled={pending} onChange={(event) => setDropoff(event.target.value)}>
                <option value="">Chọn Hub trả xe</option>
                {catalog.map((hub) => <option key={hub.id} value={hub.id}>{hub.name} · {hub.parkingStatus === 'AVAILABLE' ? `${hub.counts.availableParkingBays} chỗ đỗ khả dụng` : 'Dịch vụ đỗ chưa mở'}</option>)}
              </select></label>
            </div>
            <label>Phương tiện<select name="vehicleId" value={selectedVehicle?.id ?? ''} onChange={(event) => setVehicleId(event.target.value)} disabled={pending || vehicles.status !== 'success'}>
              <option value="">Chọn xe</option>
              {inventory.map((vehicle) => <option key={vehicle.id} value={vehicle.id} disabled={!canSelect(vehicle)}>
                {vehicle.code} · {vehicleTypeLabels[vehicle.type]} · Pin {vehicle.batteryLevel}%{!canSelect(vehicle) ? ' · Chưa khả dụng' : vehicle.rentable !== true ? ' · Cần kiểm tra lịch đặt' : ''}
              </option>)}
            </select></label>
            {vehicles.status === 'loading' && <Loading message="Đang kiểm tra xe tại Hub…" />}
            {vehicles.status === 'error' && <LoadError retry={vehicles.retry} message="Không thể tải danh sách xe." />}
            {vehicles.status === 'success' && !inventory.some(canSelect) && <Empty title="Chưa có xe phù hợp tại Hub" description="Hãy chọn Hub khác hoặc xem lịch đặt trước." />}
            <fieldset className="rental-mode" disabled={pending}>
              <legend>Thời điểm nhận xe</legend>
              <label><input type="radio" name="bookingMode" value="immediate" checked={!scheduled} onChange={() => { setScheduled(false); setError('') }} /> Lấy xe ngay</label>
              <label><input type="radio" name="bookingMode" value="scheduled" checked={scheduled} onChange={() => { setScheduled(true); setError('') }} /> Đặt theo lịch</label>
            </fieldset>
            <div className="rental-field-grid">
              {scheduled && <label>Giờ lấy xe dự kiến<input name="startsAt" type="datetime-local" disabled={pending} value={starts} min={bookingDateInput(Date.now())} onChange={(event) => setStarts(event.target.value)} /></label>}
              <label>Giờ trả xe dự kiến<input name="endsAt" type="datetime-local" disabled={pending} value={ends} min={scheduled && starts ? starts : bookingDateInput(Date.now())} onChange={(event) => setEnds(event.target.value)} /></label>
            </div>
            <p className="rental-hint">Các mốc hiển thị theo giờ Việt Nam (UTC+7).</p>
            {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
            <div className="rental-actions"><button type="submit" className="button button-primary" disabled={pending || vehicles.status === 'loading'}>
              {pending ? 'Đang kiểm tra lựa chọn…' : 'Kiểm tra lựa chọn'} <Icon name="arrow" size={17} />
            </button></div>
          </form>
        </section>
      )}
      <aside className="rental-panel rental-summary" aria-label="Tóm tắt lựa chọn">
        <span className="hub-card-icon"><Icon name="bike" size={22} /></span>
        <h2>{selectedVehicle?.code ?? 'Phương tiện'}</h2>
        {selectedVehicle && <p>{vehicleTypeLabels[selectedVehicle.type]} · Pin {selectedVehicle.batteryLevel}%</p>}
        <dl className="rental-facts">
          <div><dt>Lấy xe</dt><dd>{pickupHub?.name ?? 'Chưa chọn Hub'}</dd></div>
          <div><dt>Trả xe</dt><dd>{returnHub?.name ?? 'Chưa chọn Hub'}</dd></div>
        </dl>
        <p className="rental-hint">Hệ thống kiểm tra lại xe, lịch đặt và chỗ trả khi bạn xác nhận.</p>
      </aside>
    </div>
  )
}
