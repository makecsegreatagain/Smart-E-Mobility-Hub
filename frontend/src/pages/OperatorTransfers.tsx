import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { vehicleTypeLabels } from '../components/Inventory'
import { Empty, Loading } from '../components/StateMessage'
import { changeTransfer, generateTransfers, type Distribution, type Transfer, type TransferAction, type TransferStatus } from '../operations-api'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { OperatorNav } from './OperatorNav'
import { numberFormat, OperatorHeading, SnapshotTime } from './operator-ui'
import { knownOption, SupportLoadState } from './support-ui'
import { ManualTransferForm } from './ManualTransferForm'
import './operations.css'

const MobilityMap = lazy(() => import('../components/MobilityMap'))
const transferBase = '/operator/transfers'
const statuses: Record<TransferStatus, { label: string; tone: string }> = {
  PROPOSED: { label: 'Chờ duyệt', tone: 'reserved' },
  APPROVED: { label: 'Đã duyệt', tone: 'available' },
  IN_PROGRESS: { label: 'Đang điều chuyển', tone: 'occupied' },
  COMPLETED: { label: 'Hoàn tất', tone: 'available' },
  REJECTED: { label: 'Đã từ chối', tone: 'unavailable' },
  CANCELLED: { label: 'Đã hủy', tone: 'unavailable' },
}
const actionLabels: Record<TransferAction, { label: string; confirmation: string }> = {
  approve: { label: 'Chấp thuận', confirmation: 'Giữ xe và chỗ đỗ đích cho đề xuất này.' },
  reject: { label: 'Từ chối', confirmation: 'Ghi nhận từ chối đề xuất.' },
  start: { label: 'Bắt đầu điều chuyển', confirmation: 'Ghi nhận xe đã rời Hub nguồn và đang được điều chuyển.' },
  complete: { label: 'Hoàn tất điều chuyển', confirmation: 'Xác nhận xe đã vào đúng chỗ đỗ tại Hub đích để cập nhật vị trí trong hệ thống.' },
  cancel: { label: 'Hủy điều chuyển', confirmation: 'Trả lại các tài nguyên đang giữ. Với lượt đang vận chuyển, chỉ xác nhận nếu xe vẫn ở Hub nguồn.' },
}

function TransferBadge({ status }: { status: TransferStatus }) {
  const value = statuses[status]
  return <span className={`status-pill status-${value.tone}`}><span aria-hidden="true" />{value.label}</span>
}

export function OperatorTransfers() {
  const { expireSession } = useAuth()
  const [query] = useSearchParams()
  const sourceId = query.get('sourceId') ?? ''
  const destinationId = query.get('destinationId') ?? ''
  const [showManual, setShowManual] = useState(Boolean(sourceId || destinationId || query.has('manual')))
  const [reserve, setReserve] = useState('1')
  const [basis, setBasis] = useState(1)
  const [status, setStatus] = useState<TransferStatus | ''>('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const distribution = useApiData<Distribution>(`${transferBase}/distribution?reserve=${basis}`)
  const transfers = useApiData<Transfer[]>(status ? `${transferBase}?status=${status}` : transferBase)

  function validate() {
    if (!/^\d+$/.test(reserve.trim()) || Number(reserve) > 20) {
      setError('Nhập mức dự trữ nguyên từ 0 đến 20 xe mỗi loại.')
      return null
    }
    return Number(reserve)
  }

  function refresh(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const value = validate()
    if (value === null) return
    setError('')
    setBasis(value)
    if (value === basis) distribution.retry()
    transfers.retry()
  }

  async function generate() {
    if (pending) return
    const value = validate()
    if (value === null) return
    setError('')
    setNotice('')
    setPending(true)
    try {
      const proposed = await generateTransfers(value)
      setBasis(value)
      distribution.retry()
      setStatus('PROPOSED')
      transfers.retry()
      setNotice(proposed.length ? `Có ${proposed.length} đề xuất đang chờ duyệt.` : 'Chưa có đề xuất khả thi từ dữ liệu hiện tại.')
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa tính được đề xuất điều chuyển.'))
    } finally {
      setPending(false)
    }
  }

  return <>
    <OperatorHeading title="Điều chuyển phương tiện" description="Xem phân bố xe, cân đối nhu cầu đã ghi nhận và duyệt từng lượt điều chuyển." />
    <OperatorNav current="transfers" />
    <div className="operator-actions page-section">
      <button type="button" className="button button-secondary" aria-expanded={showManual} onClick={() => setShowManual(!showManual)}>
        {showManual ? 'Thu gọn form điều chuyển thật' : 'Tạo đề xuất điều chuyển thật'}
      </button>
    </div>
    {showManual && <ManualTransferForm key={`${sourceId}:${destinationId}`} sourceId={sourceId} destinationId={destinationId}
      onCreated={() => { setStatus('PROPOSED'); transfers.retry(); distribution.retry() }} />}
    <form className="operator-filters operations-filter" onSubmit={refresh} noValidate>
      <label>Dự trữ mỗi loại xe tại Hub
        <input name="reserve" type="number" min="0" max="20" step="1" value={reserve} onChange={(event) => setReserve(event.target.value)} disabled={pending} />
      </label>
      <button className="button button-secondary" type="submit" disabled={pending || distribution.status === 'loading'}>Làm mới phân bố</button>
      <button className="button button-primary" type="button" onClick={() => { void generate() }} disabled={pending}>
        {pending ? 'Đang tính đề xuất…' : 'Tính đề xuất điều chuyển'}
      </button>
    </form>
    {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
    {error && <p className="account-feedback account-feedback-error rental-notice" role="alert">{error}</p>}
    <SupportLoadState result={distribution} loading="Đang tải phân bố xe…" error="Chưa tải được phân bố xe." />
    {distribution.status === 'success' && <section className="rental-panel operator-panel operations-table" aria-labelledby="vehicle-distribution">
      <div className="rental-card-heading"><h2 id="vehicle-distribution">Phân bố xe theo Hub</h2><SnapshotTime value={distribution.data.asOf} /></div>
      <p className="operator-note">Dự trữ {distribution.data.reserve} xe mỗi loại là cấu hình MVP. Nhu cầu hiển thị theo lượt đặt đã ghi nhận.</p>
      {distribution.data.hubs.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Phân bố xe theo Hub">
        <table className="inventory-table">
          <thead><tr><th scope="col">Hub</th><th scope="col">Loại xe</th><th scope="col">Khả dụng / tổng</th><th scope="col">Lượt sắp nhận</th><th scope="col">Lượt gần đây</th><th scope="col">Mục tiêu</th><th scope="col">Thiếu / dư</th><th scope="col">Chỗ tiếp nhận</th></tr></thead>
          <tbody>{distribution.data.hubs.flatMap(({ hub, freeArrivalBays, types }) => types.map((type) => (
            <tr key={`${hub.id}:${type.vehicleType}`}>
              <th scope="row"><Link className="text-link" to={`/operator/hubs/${encodeURIComponent(hub.slug)}`}>{hub.name}</Link></th>
              <td>{vehicleTypeLabels[type.vehicleType]}</td><td>{type.available} / {type.total}</td><td>{type.upcomingPickups}</td>
              <td>{type.recentPickups}</td><td>{type.target}</td><td>{type.shortage} / {type.surplus}</td><td>{freeArrivalBays}</td>
            </tr>
          )))}</tbody>
        </table>
      </div> : <Empty title="Chưa có Hub để phân tích" />}
    </section>}
    <section className="page-section operator-section" aria-labelledby="transfer-history">
      <div className="section-heading"><h2 id="transfer-history">Đề xuất và lịch sử điều chuyển</h2></div>
      <div className="operator-filters"><label>Trạng thái<select name="status" value={status} onChange={(event) => setStatus(knownOption(statuses, event.target.value))}>
        <option value="">Tất cả trạng thái</option>
        {Object.entries(statuses).map(([value, item]) => <option key={value} value={value}>{item.label}</option>)}
      </select></label></div>
      <SupportLoadState result={transfers} loading="Đang tải lượt điều chuyển…" error="Chưa tải được lượt điều chuyển." />
      {transfers.status === 'success' && (transfers.data.length ? <ul className="support-list" aria-label="Lượt điều chuyển">
        {transfers.data.map((transfer) => <li key={transfer.id} className="rental-panel support-item operations-card">
          <div className="rental-card-heading"><h3>{transfer.sourceHub.name} → {transfer.destinationHub.name}</h3><TransferBadge status={transfer.status} /></div>
          <p className="support-list-meta">{transfer.vehicle.code} · {vehicleTypeLabels[transfer.vehicle.type]}
            {transfer.plannedAt ? ` · Lịch ${formatBookingTime(transfer.plannedAt)}` : ` · Ưu tiên ${transfer.priority}`}</p>
          <p className="support-summary">{transfer.reason}</p>
          <Link className="text-link" to={`${transferBase}/${encodeURIComponent(transfer.id)}`}>Xem điều chuyển <Icon name="arrow" size={16} /></Link>
        </li>)}
      </ul> : <Empty title="Chưa có lượt điều chuyển ở trạng thái đã chọn" />)}
    </section>
  </>
}

export function OperatorTransferDetail() {
  const { id = '' } = useParams()
  return <TransferDetailContent key={id} id={id} />
}

function TransferDetailContent({ id }: { id: string }) {
  const result = useApiData<Transfer>(`${transferBase}/${encodeURIComponent(id)}`)
  const { expireSession } = useAuth()
  const [action, setAction] = useState<TransferAction | null>(null)
  const [pending, setPending] = useState(false)
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const transfer = result.status === 'success' ? result.data : null

  async function confirm() {
    if (!action || !transfer || pending) return
    setPending(true)
    setError('')
    setSuccess('')
    try {
      const updated = await changeTransfer(transfer.id, action, {
        expectedVersion: transfer.version, confirmed: true,
        ...(note.trim() ? { note: note.trim() } : {}),
      })
      setSuccess(`Đã cập nhật điều chuyển · ${statuses[updated.status].label}.`)
      setAction(null)
      setNote('')
      result.retry()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && error.status === 409) {
        setAction(null)
        result.retry()
      }
      setError(serviceError(error, 'Chưa cập nhật được điều chuyển.'))
    } finally {
      setPending(false)
    }
  }

  return <>
    <OperatorHeading title="Chi tiết điều chuyển" back={{ to: transferBase, label: 'Danh sách điều chuyển' }} />
    <OperatorNav current="transfers" />
    {success && <p className="account-feedback rental-notice" role="status">{success}</p>}
    {error && <p className="account-feedback account-feedback-error rental-notice" role="alert">{error}</p>}
    <SupportLoadState result={result} loading="Đang tải lượt điều chuyển…" error="Chưa tải được lượt điều chuyển." notFound="Không tìm thấy lượt điều chuyển" />
    {transfer && <>
      <div className="operator-two-column">
        <section className="rental-panel operator-panel operations-card" aria-labelledby="transfer-details">
          <div className="rental-card-heading"><h2 id="transfer-details">{transfer.vehicle.code}</h2><TransferBadge status={transfer.status} /></div>
          <dl className="rental-facts">
            <div><dt>Hub nguồn</dt><dd>{transfer.sourceHub.name}</dd></div>
            <div><dt>Hub đích</dt><dd>{transfer.destinationHub.name}</dd></div>
            <div><dt>Loại xe</dt><dd>{vehicleTypeLabels[transfer.vehicle.type]}</dd></div>
            <div><dt>Pin đã ghi</dt><dd>{transfer.vehicle.batteryLevel}%</dd></div>
            <div><dt>Chỗ đỗ đích</dt><dd>{transfer.destinationBay?.code ?? 'Chưa giữ chỗ'}</dd></div>
            {transfer.plannedAt && <div><dt>Giờ điều chuyển</dt><dd>{formatBookingTime(transfer.plannedAt)}</dd></div>}
            <div><dt>Khoảng cách đường chim bay</dt><dd>{numberFormat.format(transfer.distanceKm)} km</dd></div>
            <div><dt>Mức ưu tiên</dt><dd>{transfer.priority}</dd></div>
            <div><dt>Mã điều chuyển</dt><dd>{transfer.id}</dd></div>
          </dl>
          <p className="support-content">{transfer.reason}</p>
          <div className="operations-map"><Suspense fallback={<Loading message="Đang tải bản đồ điều chuyển…" />}>
            <MobilityMap hubs={[transfer.sourceHub, transfer.destinationHub]} selectedHub={transfer.destinationHub.slug}
              segments={[{ mode: 'RIDE', from: transfer.sourceHub, to: transfer.destinationHub }]} transfer />
          </Suspense></div>
        </section>
        <aside className="rental-panel operator-panel">
          <h2>Quản lý điều chuyển</h2>
          <p className="operator-note">Vị trí xe chỉ được cập nhật khi xác nhận hoàn tất.</p>
          {transfer.status === 'APPROVED' && !transfer.actions.start && <p className="operator-note">Chưa đến giờ đã lên lịch.
            {' '}<button type="button" className="text-link" onClick={result.retry}>Kiểm tra lại</button></p>}
          {action && transfer.actions[action] ? <div className="operator-affected">
            <h3>{actionLabels[action].label}</h3><p>{actionLabels[action].confirmation}</p>
            <div className="rental-form"><label>Ghi chú<textarea name="note" value={note} rows={2} maxLength={500} disabled={pending} onChange={(event) => setNote(event.target.value)} /></label></div>
            <div className="operator-actions">
              <button className="button button-primary" type="button" disabled={pending} onClick={() => { void confirm() }}>{pending ? 'Đang cập nhật…' : 'Xác nhận điều chuyển'}</button>
              <button className="button button-secondary" type="button" disabled={pending} onClick={() => setAction(null)}>Quay lại</button>
            </div>
          </div> : <div className="operator-actions">
            {(Object.keys(actionLabels) as TransferAction[]).filter((key) => transfer.actions[key]).map((key) => (
              <button key={key} className={`button ${key === 'reject' || key === 'cancel' ? 'button-secondary' : 'button-primary'}`} type="button"
                onClick={() => { setAction(key); setNote(''); setError(''); setSuccess('') }}>{actionLabels[key].label}</button>
            ))}
          </div>}
        </aside>
      </div>
      <section className="rental-panel operator-panel page-section" aria-labelledby="transfer-timeline">
        <h2 id="transfer-timeline">Lịch sử điều chuyển</h2>
        <ol className="incident-timeline">{transfer.history.map((entry) => <li key={entry.id}>
          <div className="rental-card-heading"><TransferBadge status={entry.status} /><time dateTime={entry.createdAt}>{formatBookingTime(entry.createdAt)}</time></div>
          <p>{entry.operator.displayName} · Phiên bản {entry.version}</p>
          {entry.note && <p className="support-content">{entry.note}</p>}
        </li>)}</ol>
      </section>
    </>}
  </>
}
