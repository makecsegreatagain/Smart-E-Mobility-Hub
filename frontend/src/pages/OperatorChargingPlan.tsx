import { useState, type FormEvent } from 'react'
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp, formatBookingTime } from '../booking-time'
import { Empty } from '../components/StateMessage'
import { previewCharging, saveCharging, updateChargingConfig, type ChargingOverview, type ChargingPlan, type ChargingPlanInput } from '../operations-api'
import { isExpiredSession, serviceError } from './facility-ui'

const planLabels = { ALLOCATED: 'Đã phân bổ', PARTIAL: 'Phân bổ một phần', PENDING: 'Chưa phân bổ' }
const shortTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })
const energy = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 })
const power = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })

function kilowatts(watts: number) {
  return `${power.format(watts / 1000)} kW`
}
function toWatts(text: string) {
  if (!/^\d+(?:\.\d{1,3})?$/.test(text.trim())) return null
  const value = Math.round(Number(text) * 1000)
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

export function ChargingPlanning({ overview, updated }: { overview: ChargingOverview; updated: () => void }) {
  const [period, setPeriod] = useState(() => ({ startsAt: bookingDateInput(Date.now()), endsAt: bookingDateInput(Date.now() + 7_200_000) }))
  const [adjustments, setAdjustments] = useState<Record<string, { power: string; priority: string }>>({})
  const [review, setReview] = useState<{ input: ChargingPlanInput; plan: ChargingPlan } | null>(null)
  const [saved, setSaved] = useState<ChargingPlan | null>(null)
  const [pending, setPending] = useState<'preview' | 'save' | null>(null)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const { expireSession } = useAuth()

  function edit(reservationId: string, key: 'power' | 'priority', value: string) {
    setReview(null)
    setAdjustments((current) => ({
      ...current, [reservationId]: { ...(current[reservationId] ?? { power: '', priority: '' }), [key]: value },
    }))
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError('')
    setSuccess('')
    setReview(null)
    const startsAt = bookingTimestamp(period.startsAt)
    const endsAt = bookingTimestamp(period.endsAt)
    if (!startsAt || !endsAt || Date.parse(startsAt) >= Date.parse(endsAt)) {
      setError('Chọn khoảng lập lịch với giờ kết thúc sau giờ bắt đầu.')
      return
    }
    const input: ChargingPlanInput = { hubId: overview.hub.id, startsAt, endsAt, adjustments: [] }
    for (const [reservationId, values] of Object.entries(adjustments)) {
      if (!values.power && !values.priority) continue
      const maxPowerWatts = values.power ? toWatts(values.power) : undefined
      const priority = values.priority ? Number(values.priority) : undefined
      if (maxPowerWatts === null || (priority !== undefined && (!Number.isSafeInteger(priority) || priority < 0 || priority > 100))) {
        setError('Giới hạn phải là kW không âm với tối đa ba chữ số thập phân. Ưu tiên là số nguyên từ 0 đến 100.')
        return
      }
      input.adjustments?.push({ reservationId, maxPowerWatts, priority })
    }
    setPending('preview')
    try {
      setReview({ input, plan: await previewCharging(input) })
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa tính được phương án phân bổ.'))
    } finally {
      setPending(null)
    }
  }

  async function save() {
    if (!review || pending) return
    setPending('save')
    setError('')
    try {
      setSaved(await saveCharging({ ...review.input, expectedVersion: review.plan.version, expectedFingerprint: review.plan.fingerprint }))
      setSuccess('Đã lưu lịch phân bổ công suất.')
      setReview(null)
      updated()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && error.status === 409) { setReview(null); updated() }
      setError(serviceError(error, 'Chưa lưu được lịch phân bổ.'))
    } finally {
      setPending(null)
    }
  }

  const periodStart = Date.parse(bookingTimestamp(period.startsAt) ?? '')
  const periodEnd = Date.parse(bookingTimestamp(period.endsAt) ?? '')
  const candidates = periodStart < periodEnd ? overview.reservations.filter((row) =>
    !row.session && row.status === 'CONFIRMED' && Date.parse(row.startsAt) < periodEnd && periodStart < Date.parse(row.endsAt)) : []

  return <>
    <section className="rental-panel operator-panel" aria-labelledby="charging-plan">
      <h2 id="charging-plan">Lập lịch công suất</h2>
      <p className="operator-note">Các mốc nhập theo giờ Việt Nam (UTC+7). Điều chỉnh tùy chọn áp dụng cho lượt đặt trong kỳ đã chọn.</p>
      <form className="rental-form operator-form" noValidate onSubmit={preview}>
        <fieldset disabled={!!pending}>
          <div className="operations-grid">
            <label>Giờ bắt đầu<input type="datetime-local" name="startsAt" value={period.startsAt} onChange={(event) => {
              setPeriod({ ...period, startsAt: event.target.value }); setReview(null); setAdjustments({})
            }} /></label>
            <label>Giờ kết thúc<input type="datetime-local" name="endsAt" value={period.endsAt} onChange={(event) => {
              setPeriod({ ...period, endsAt: event.target.value }); setReview(null); setAdjustments({})
            }} /></label>
          </div>
          {candidates.length > 0 && <details>
            <summary>Điều chỉnh giới hạn và ưu tiên cho lượt đặt ({candidates.length})</summary>
            <div className="table-scroll" role="region" aria-label="Điều chỉnh theo lượt đặt" tabIndex={0}>
              <table className="inventory-table">
                <thead><tr><th scope="col">Lượt đặt</th><th scope="col">Giới hạn (kW)</th><th scope="col">Ưu tiên</th></tr></thead>
                <tbody>{candidates.map((item) => <tr key={item.id}>
                  <th scope="row"><span>{overview.chargers.find(({ id }) => id === item.chargerId)?.code ?? item.chargerId}</span><small>{item.id}</small></th>
                  <td><input aria-label={`Giới hạn công suất ${item.id}`} name={`power-${item.id}`} type="number" step="0.001" min="0" placeholder="Mặc định"
                    value={adjustments[item.id]?.power ?? ''} onChange={(event) => edit(item.id, 'power', event.target.value)} /></td>
                  <td><input aria-label={`Ưu tiên ${item.id}`} name={`priority-${item.id}`} type="number" step="1" min="0" max="100" placeholder="Mặc định"
                    value={adjustments[item.id]?.priority ?? ''} onChange={(event) => edit(item.id, 'priority', event.target.value)} /></td>
                </tr>)}</tbody>
              </table>
            </div>
          </details>}
        </fieldset>
        <div className="operator-actions">
          <button className="button button-primary" type="submit" disabled={!!pending}>{pending === 'preview' ? 'Đang tính phân bổ…' : 'Xem trước phân bổ'}</button>
        </div>
      </form>
      {error && <p className="account-feedback account-feedback-error operator-empty-gap" role="alert">{error}</p>}
      {success && <p className="account-feedback operator-empty-gap" role="status">{success}</p>}
    </section>
    {review && <section className="rental-panel operator-panel page-section" aria-labelledby="review-power-plan">
      <h2 id="review-power-plan">Xem xét phương án phân bổ</h2>
      <PlanDetails plan={review.plan} overview={overview} />
      <div className="operator-actions">
        <button className="button button-primary" type="button" disabled={!!pending} onClick={() => { void save() }}>{pending === 'save' ? 'Đang lưu lịch…' : 'Xác nhận lưu lịch sạc'}</button>
        <button className="button button-secondary" type="button" disabled={!!pending} onClick={() => setReview(null)}>Bỏ phương án</button>
      </div>
    </section>}
    {!review && !saved && <StoredPlan overview={overview} />}
    {!review && saved && <section className="rental-panel operator-panel page-section" aria-labelledby="saved-power-plan">
      <h2 id="saved-power-plan">Lịch vừa xác nhận</h2><PlanDetails plan={saved} overview={overview} />
    </section>}
  </>
}

function StoredPlan({ overview }: { overview: ChargingOverview }) {
  const now = Date.now()
  const allocations = overview.allocations
    .filter((slot) => Date.parse(slot.endsAt) > now && overview.reservations.some((reservation) =>
      reservation.id === slot.reservationId && reservation.status === 'CONFIRMED'
      && (!reservation.session || reservation.session.status === 'CHARGING')))
    .sort((first, second) => Date.parse(first.startsAt) - Date.parse(second.startsAt))
  return <section className="rental-panel operator-panel page-section" aria-labelledby="stored-power-plan">
    <h2 id="stored-power-plan">Phân bổ đang hiệu lực và sắp tới</h2>
    {allocations.length ? <div className="table-scroll" role="region" aria-label="Các phân bổ đã lưu" tabIndex={0}>
      <table className="inventory-table">
        <thead><tr><th scope="col">Bộ sạc / mã đặt</th><th scope="col">Cửa sổ cấp</th><th scope="col">Công suất</th></tr></thead>
        <tbody>{allocations.map((slot) => <tr key={`${slot.reservationId}:${slot.startsAt}`}>
          <th scope="row">{overview.chargers.find(({ id }) => id === slot.chargerId)?.code ?? slot.chargerId}<small>{slot.reservationId}</small></th>
          <td>{formatBookingTime(slot.startsAt)} – {formatBookingTime(slot.endsAt)}</td><td>{kilowatts(slot.powerWatts)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="Chưa có phân bổ công suất đã lưu cho các lượt hiện tại" />}
  </section>
}

function PlanDetails({ plan, overview }: { plan: ChargingPlan; overview: ChargingOverview }) {
  const end = plan.timeline.at(-1)
  const rows = [
    ...plan.timeline.map((slot) => ({ time: Date.parse(slot.startsAt), used: slot.powerWatts / 1000, remaining: slot.remainingWatts / 1000 })),
    ...(end ? [{ time: Date.parse(end.endsAt), used: end.powerWatts / 1000, remaining: end.remainingWatts / 1000 }] : []),
  ]
  return <>
    <p className="operator-note">Giới hạn Hub {kilowatts(plan.hubMaxWatts)}. Năng lượng dự kiến tính theo công suất và thời gian cấp.</p>
    {rows.length > 0 && <div className="operations-chart" aria-label="Biểu đồ công suất theo thời gian">
      <ResponsiveContainer width="100%" height={245} minWidth={0}>
        <LineChart data={rows} margin={{ right: 14, left: -16 }} accessibilityLayer>
          <CartesianGrid stroke="#e2ebe4" vertical={false} />
          <XAxis dataKey="time" type="number" domain={['dataMin', 'dataMax']} tickFormatter={(value: number) => shortTime.format(value)} tick={{ fontSize: 11 }} />
          <YAxis tick={{ fontSize: 11 }} unit=" kW" />
          <Tooltip labelFormatter={(value) => formatBookingTime(new Date(Number(value)).toISOString())} />
          <Legend />
          <Line type="stepAfter" dataKey="used" name="Đã phân bổ (kW)" stroke="#126847" dot={false} strokeWidth={2} isAnimationActive={false} />
          <Line type="stepAfter" dataKey="remaining" name="Còn lại (kW)" stroke="#345f9d" dot={false} strokeWidth={2} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>}
    <h3>Công suất theo khung giờ</h3>
    {plan.timeline.length ? <div className="table-scroll" role="region" aria-label="Công suất từng khoảng" tabIndex={0}>
      <table className="inventory-table">
        <thead><tr><th scope="col">Khoảng thời gian</th><th scope="col">Đã cấp</th><th scope="col">Còn lại</th></tr></thead>
        <tbody>{plan.timeline.map((slot) => <tr key={slot.startsAt}>
          <th scope="row">{formatBookingTime(slot.startsAt)} – {formatBookingTime(slot.endsAt)}</th><td>{kilowatts(slot.powerWatts)}</td><td>{kilowatts(slot.remainingWatts)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="Chưa có công suất cần phân bổ trong kỳ" />}
    <h3 className="operator-empty-gap">Phân bổ theo lượt đặt</h3>
    {plan.requests.length ? <ul className="operator-compact-list">
      {plan.requests.map((request) => <li key={request.reservationId}>
        <strong>{overview.chargers.find(({ id }) => id === request.chargerId)?.code ?? request.chargerId} · {planLabels[request.status]}</strong>
        <p>Mã lượt {request.reservationId} · Dự kiến {energy.format(request.energyKWh)} kWh</p>
        {request.reason && <p>{request.reason}</p>}
        {request.estimatedCompletionAt
          ? <p>Hoàn thành ước tính {formatBookingTime(request.estimatedCompletionAt)}</p>
          : <p>Chưa đủ dữ liệu để ước tính giờ sạc xong.</p>}
        <ul>{plan.allocations.filter((part) => part.reservationId === request.reservationId).map((part) => <li key={part.startsAt}>
          {formatBookingTime(part.startsAt)} – {formatBookingTime(part.endsAt)} · {kilowatts(part.powerWatts)}
        </li>)}</ul>
      </li>)}
    </ul> : <Empty title="Chưa có lượt đặt sạc trong khoảng đã chọn" />}
  </>
}

export function ChargingPowerConfig({ overview, saved, reload }: { overview: ChargingOverview; saved: () => void; reload: () => void }) {
  const [hubPower, setHubPower] = useState(String(overview.hub.chargingMaxWatts / 1000))
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(overview.chargers.map((charger) => [charger.id, String(charger.maxPowerWatts / 1000)])))
  const [review, setReview] = useState<{ hubMaxWatts: number; chargers: { chargerId: string; maxPowerWatts: number }[] } | null>(null)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [pending, setPending] = useState(false)
  const { expireSession } = useAuth()

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (conflict) return
    setError('')
    const hubMaxWatts = toWatts(hubPower)
    const chargers = Object.entries(limits).map(([chargerId, limit]) => ({ chargerId, maxPowerWatts: toWatts(limit) ?? 0 }))
    if (!hubMaxWatts || chargers.some(({ maxPowerWatts }) => maxPowerWatts <= 0)) {
      setError('Nhập công suất lớn hơn 0 kW với tối đa ba chữ số thập phân.')
      return
    }
    setReview({ hubMaxWatts, chargers })
  }

  async function save() {
    if (!review || pending) return
    setPending(true)
    setError('')
    try {
      await updateChargingConfig(overview.hub.id, { ...review, expectedVersion: overview.hub.chargingPlanVersion })
      setReview(null)
      saved()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && error.code === 'CHARGING_VERSION_CONFLICT') { setReview(null); setConflict(true) }
      setError(serviceError(error, 'Chưa lưu được cấu hình công suất.'))
    } finally {
      setPending(false)
    }
  }

  return <section className="rental-panel operator-panel" aria-labelledby="charging-power-config">
    <h2 id="charging-power-config">Giới hạn công suất demo</h2>
    <p className="operator-note">Đây là cấu hình dùng để lập lịch mô phỏng tại Hub.</p>
    <form className="rental-form operator-form" noValidate onSubmit={preview}>
      <fieldset disabled={pending || conflict} onChange={() => { setReview(null); setError('') }}>
        <label>Giới hạn Hub (kW)<input type="number" name="hubMaxPower" min="0.001" step="0.001" value={hubPower} onChange={(event) => setHubPower(event.target.value)} /></label>
        <div className="operations-grid">{overview.chargers.map((charger) => <label key={charger.id}>Bộ sạc {charger.code} (kW)
          <input name={`charger-${charger.id}`} type="number" min="0.001" step="0.001" value={limits[charger.id] ?? ''}
            onChange={(event) => setLimits({ ...limits, [charger.id]: event.target.value })} />
        </label>)}</div>
      </fieldset>
      <button className="button button-secondary" type="submit" disabled={pending || conflict}>Xem lại giới hạn</button>
    </form>
    {review && <div className="operator-affected">
      <p>Giới hạn Hub mới {kilowatts(review.hubMaxWatts)}. Hệ thống đối chiếu lịch hiện có trước khi lưu.</p>
      <div className="operator-actions">
        <button className="button button-primary" type="button" disabled={pending} onClick={() => { void save() }}>{pending ? 'Đang lưu…' : 'Xác nhận giới hạn công suất'}</button>
        <button className="button button-secondary" type="button" disabled={pending} onClick={() => setReview(null)}>Quay lại</button>
      </div>
    </div>}
    {error && <p className="account-feedback account-feedback-error operator-empty-gap" role="alert">{error}</p>}
    {conflict && <button className="button button-secondary" type="button" onClick={reload}>Tải cấu hình mới</button>}
  </section>
}
