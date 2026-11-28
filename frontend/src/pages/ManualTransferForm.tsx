import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp } from '../booking-time'
import { vehicleTypeLabels } from '../components/Inventory'
import { createManualTransfer, type ManualTransferHub, type Transfer } from '../operations-api'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { SupportLoadState } from './support-ui'
import './operations.css'

export type TransferPrefill = {
  sourceId: string; destinationId: string; vehicles: { id: string; code: string }[]; plannedAt: number
}

export function ManualTransferForm({ sourceId = '', destinationId = '', prefill, outdated = false, onCreated }: {
  sourceId?: string; destinationId?: string; prefill?: TransferPrefill; outdated?: boolean; onCreated?: () => void
}) {
  const { expireSession } = useAuth()
  const options = useApiData<ManualTransferHub[]>('/operator/transfers/manual')
  const [sourceHubId, setSource] = useState(prefill?.sourceId ?? sourceId)
  const [destinationHubId, setDestination] = useState(prefill?.destinationId ?? destinationId)
  const [count, setCount] = useState(() => String(prefill?.vehicles.length ?? 1))
  const [when, setWhen] = useState(() => bookingDateInput(prefill?.plannedAt ?? Date.now()))
  const [vehicleIds, setVehicles] = useState(() => prefill?.vehicles.map(({ id }) => id) ?? [])
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<Transfer[]>([])
  const hubs = options.status === 'success' ? options.data : []
  const source = hubs.find(({ id }) => id === sourceHubId)
  const destination = hubs.find(({ id }) => id === destinationHubId)
  const quantity = Number(count)
  const selected = vehicleIds.filter((id) => source?.vehicles.some((vehicle) => vehicle.id === id))
  const missing = vehicleIds.filter((id) => !selected.includes(id))
  const timestamp = bookingTimestamp(when)
  const plannedAt = prefill && when === bookingDateInput(prefill.plannedAt) ? prefill.plannedAt
    : timestamp ? Date.parse(timestamp) : null
  const past = plannedAt !== null && plannedAt < Date.now() - 60_000
  const eligibleRoute = source?.rentalStatus === 'AVAILABLE' && destination?.rentalStatus === 'AVAILABLE'
    && destination.parkingStatus === 'AVAILABLE' && source.id !== destination.id
  const canSubmit = !outdated && !pending && confirmed && eligibleRoute && plannedAt !== null && !past
    && Number.isInteger(quantity) && quantity >= 1 && quantity <= 15 && destination.freeArrivalBays >= quantity
    && selected.length === quantity && missing.length === 0

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    if (!canSubmit || plannedAt === null || plannedAt < Date.now() - 60_000) {
      setError('Kiểm tra Hub, giờ, số xe đã chọn và xác nhận trước khi gửi.'); return
    }
    setPending(true)
    setError('')
    setCreated([])
    try {
      const proposals = await createManualTransfer({ sourceHubId, destinationHubId, count: quantity, vehicleIds: selected,
        plannedAt: new Date(plannedAt).toISOString(), confirmed })
      setCreated(proposals)
      setVehicles([])
      setConfirmed(false)
      options.retry()
      onCreated?.()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa tạo được đề xuất điều chuyển.'))
    } finally { setPending(false) }
  }

  return <section className="rental-panel operator-panel page-section" aria-labelledby="manual-transfer-heading">
    <h2 id="manual-transfer-heading">Điều chuyển thật</h2>
    <p className="operator-note">Xác nhận để tạo lượt chờ duyệt cho từng xe. Khi duyệt, hệ thống kiểm tra lại và giữ xe cùng chỗ đỗ đích.</p>
    {prefill && <p className="operator-note">Đã điền từ kết quả What-if. Danh sách xe và sức chứa được kiểm tra lại trên dữ liệu vận hành.</p>}
    {outdated && <p className="account-feedback simulation-stale" role="status">Kịch bản đã thay đổi. Chạy lại và mở đề xuất từ kết quả mới để gửi.</p>}
    <SupportLoadState result={options} loading="Đang tải xe và chỗ đỗ…" error="Chưa tải được lựa chọn điều chuyển." />
    {created.length > 0 && <div role="status" className="account-feedback">
      Đã tạo {created.length} lượt chờ duyệt. {created.map((transfer) => <span key={transfer.id}>{' '}
        <Link className="text-link" to={`/operator/transfers/${encodeURIComponent(transfer.id)}`}>{transfer.vehicle.code}</Link></span>)}
    </div>}
    {options.status === 'success' && <form className="rental-form" aria-label="Tạo đề xuất điều chuyển thật" onSubmit={(event) => void submit(event)}>
      <div className="operator-filters">
        <label>Hub nguồn<select name="sourceHubId" required disabled={pending} value={sourceHubId} onChange={(event) => {
          setSource(event.target.value); setVehicles([]); setConfirmed(false)
        }}><option value="">Chọn Hub nguồn</option>{hubs.map((hub) => <option key={hub.id} value={hub.id} disabled={hub.rentalStatus !== 'AVAILABLE'}>{hub.name}</option>)}</select></label>
        <label>Hub đích<select name="destinationHubId" required disabled={pending} value={destinationHubId} onChange={(event) => { setDestination(event.target.value); setConfirmed(false) }}>
          <option value="">Chọn Hub đích</option>{hubs.map((hub) => <option key={hub.id} value={hub.id} disabled={hub.id === sourceHubId || hub.rentalStatus !== 'AVAILABLE' || hub.parkingStatus !== 'AVAILABLE'}>{hub.name}</option>)}
        </select></label>
        <label>Số xe<input type="number" name="count" min={1} max={15} required disabled={pending} value={count} onChange={(event) => { setCount(event.target.value); setConfirmed(false) }} /></label>
        <label>Giờ điều chuyển (Việt Nam)<input type="datetime-local" name="plannedAt" required disabled={pending} value={when} onChange={(event) => { setWhen(event.target.value); setConfirmed(false) }} /></label>
      </div>
      {past && <p className="operator-note scenario-warning">Giờ đề xuất đã qua.{' '}
        <button type="button" className="text-link" disabled={pending} onClick={() => {
          setWhen(bookingDateInput(Date.now())); setConfirmed(false)
        }}>Dùng giờ hiện tại</button>
      </p>}
      {source && destination && !eligibleRoute && <p className="operator-note scenario-warning">Hub nguồn hoặc Hub đích hiện chưa tiếp nhận điều chuyển mới.</p>}
      {destination && <p className="operator-note">Hub đích hiện có {destination.freeArrivalBays} chỗ đỗ trống chưa cam kết.</p>}
      {destination && quantity > destination.freeArrivalBays && <p className="operator-note scenario-warning">Giảm số xe hoặc chọn Hub đích còn đủ chỗ.</p>}
      {quantity > 15 && <p className="operator-note scenario-warning">Mỗi lần chỉ gửi tối đa 15 xe.</p>}
      {missing.length > 0 && <p className="operator-note scenario-warning">
        Xe {missing.map((id) => prefill?.vehicles.find((vehicle) => vehicle.id === id)?.code ?? id).join(', ')} hiện không đủ điều kiện tại Hub nguồn.{' '}
        <button type="button" className="text-link" disabled={pending} onClick={() => { setVehicles(selected); setConfirmed(false) }}>Bỏ các xe này</button>
      </p>}
      {source && <fieldset className="transfer-vehicle-selection" disabled={pending}>
        <legend>Chọn xe ({selected.length}/{quantity || 0})</legend>
        {source.vehicles.length ? source.vehicles.map((vehicle) => <label key={vehicle.id}>
          <input type="checkbox" name="vehicleIds" value={vehicle.id} checked={vehicleIds.includes(vehicle.id)}
            disabled={!vehicleIds.includes(vehicle.id) && selected.length >= quantity}
            onChange={(event) => { setVehicles(event.target.checked ? [...vehicleIds, vehicle.id] : vehicleIds.filter((id) => id !== vehicle.id)); setConfirmed(false) }} />
          {vehicle.code} · {vehicleTypeLabels[vehicle.type]} · {vehicle.batteryLevel}%
        </label>) : <p className="operator-note">Hub nguồn chưa có xe đủ điều kiện.</p>}
      </fieldset>}
      <label className="transfer-confirm"><input type="checkbox" name="confirmed" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} /> Tôi xác nhận tạo đề xuất điều chuyển trên dữ liệu vận hành.</label>
      {error && <p role="alert" className="account-feedback account-feedback-error">{error}</p>}
      <div className="operator-actions">
        <button className="button button-primary" disabled={!canSubmit}>{pending ? 'Đang tạo…' : 'Xác nhận tạo đề xuất'}</button>
        <button type="button" className="text-link" disabled={pending} onClick={() => { setConfirmed(false); options.retry() }}>Tải lại tài nguyên</button>
      </div>
    </form>}
  </section>
}
