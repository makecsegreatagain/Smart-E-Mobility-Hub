import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp } from '../booking-time'
import { vehicleTypeLabels } from '../components/Inventory'
import { createManualTransfer, type ManualTransferHub, type Transfer } from '../operations-api'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { SupportLoadState } from './support-ui'

export function ManualTransferForm({ sourceId, destinationId, onCreated }: { sourceId: string; destinationId: string; onCreated: () => void }) {
  const { expireSession } = useAuth()
  const options = useApiData<ManualTransferHub[]>('/operator/transfers/manual')
  const [sourceHubId, setSource] = useState(sourceId)
  const [destinationHubId, setDestination] = useState(destinationId)
  const [count, setCount] = useState('1')
  const [when, setWhen] = useState(() => bookingDateInput(Date.now()))
  const [vehicleIds, setVehicles] = useState<string[]>([])
  const [confirmed, setConfirmed] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [created, setCreated] = useState<Transfer[]>([])
  const hubs = options.status === 'success' ? options.data : []
  const source = hubs.find(({ id }) => id === sourceHubId)
  const destination = hubs.find(({ id }) => id === destinationHubId)
  const quantity = Number(count)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    const timestamp = bookingTimestamp(when)
    if (!source || !destination || sourceHubId === destinationHubId || !timestamp || !confirmed || vehicleIds.length !== quantity) {
      setError('Kiểm tra Hub, giờ, số xe đã chọn và xác nhận trước khi gửi.'); return
    }
    setPending(true)
    setError('')
    setCreated([])
    try {
      const proposals = await createManualTransfer({ sourceHubId, destinationHubId, count: quantity, vehicleIds,
        plannedAt: new Date(timestamp).toISOString(), confirmed })
      setCreated(proposals)
      setVehicles([])
      setConfirmed(false)
      options.retry()
      onCreated()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa tạo được đề xuất điều chuyển.'))
    } finally { setPending(false) }
  }

  return <section className="rental-panel operator-panel page-section" aria-labelledby="manual-transfer-heading">
    <h2 id="manual-transfer-heading">Điều chuyển thật</h2>
    <p className="operator-note">Xác nhận để tạo lượt chờ duyệt cho từng xe. Khi duyệt, hệ thống kiểm tra lại và giữ xe cùng chỗ đỗ đích.</p>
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
      {destination && <p className="operator-note">Hub đích hiện có {destination.freeArrivalBays} chỗ đỗ trống chưa cam kết.</p>}
      {source && <fieldset className="transfer-vehicle-selection" disabled={pending}>
        <legend>Chọn xe ({vehicleIds.length}/{quantity || 0})</legend>
        {source.vehicles.length ? source.vehicles.map((vehicle) => <label key={vehicle.id}>
          <input type="checkbox" name="vehicleIds" value={vehicle.id} checked={vehicleIds.includes(vehicle.id)}
            disabled={!vehicleIds.includes(vehicle.id) && vehicleIds.length >= quantity}
            onChange={(event) => { setVehicles(event.target.checked ? [...vehicleIds, vehicle.id] : vehicleIds.filter((id) => id !== vehicle.id)); setConfirmed(false) }} />
          {vehicle.code} · {vehicleTypeLabels[vehicle.type]} · {vehicle.batteryLevel}%
        </label>) : <p className="operator-note">Hub nguồn chưa có xe đủ điều kiện.</p>}
      </fieldset>}
      <label className="transfer-confirm"><input type="checkbox" name="confirmed" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} /> Tôi xác nhận tạo đề xuất điều chuyển trên dữ liệu vận hành.</label>
      {error && <p role="alert" className="account-feedback account-feedback-error">{error}</p>}
      <div className="operator-actions">
        <button className="button button-primary" disabled={pending || !confirmed || !source || !destination || source.id === destination.id
          || vehicleIds.length !== quantity || quantity < 1 || quantity > destination.freeArrivalBays}>{pending ? 'Đang tạo…' : 'Xác nhận tạo đề xuất'}</button>
        <button type="button" className="text-link" disabled={pending} onClick={() => { setVehicles([]); setConfirmed(false); options.retry() }}>Tải lại tài nguyên</button>
      </div>
    </form>}
  </section>
}
