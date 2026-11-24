import { lazy, Suspense, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { HubSummary, ServiceStatus } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { StatusPill } from '../components/Inventory'
import { Empty, Loading } from '../components/StateMessage'
import { operatorResourcePath, updateHub, updateHubService, type Commitment, type HubService, type OperatorHubDetail, type ServiceProposal } from '../operator-api'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { OperatorNav } from './OperatorNav'
import { Commitments, Metric, OperatorHeading, resourceKinds, serviceLabels, serviceStatuses, SnapshotTime } from './operator-ui'
import { SupportLoadState } from './support-ui'

const MobilityMap = lazy(() => import('../components/MobilityMap'))

const serviceField = { RENTAL: 'rentalStatus', PARKING: 'parkingStatus', CHARGING: 'chargingStatus' } as const
const serviceOptions = Object.keys(serviceLabels) as HubService[]
const statusOptions = Object.keys(serviceStatuses) as ServiceStatus[]

export function OperatorHubs() {
  const result = useApiData<HubSummary[]>('/operator/hubs')
  const navigate = useNavigate()
  return <>
    <OperatorHeading title="Hub và dịch vụ" description="Xem thông tin, tài nguyên và trạng thái dịch vụ tại từng Hub."
      actions={<button type="button" className="button button-secondary" onClick={result.retry} disabled={result.status === 'loading'}>Làm mới dữ liệu</button>} />
    <OperatorNav current="hubs" />
    <SupportLoadState result={result} loading="Đang tải danh sách Hub…" error="Chưa tải được danh sách Hub." />
    {result.status === 'success' && (result.data.length ? <>
      <div className="hub-grid operator-hub-cards">
        {result.data.map((hub) => <article className="hub-card" key={hub.id}>
          <div className="hub-card-top"><span className="hub-card-icon"><Icon name="pin" /></span><StatusPill status={hub.rentalStatus} prefix="Thuê xe" /></div>
          <h2>{hub.name}</h2><p>{hub.address}</p>
          <dl className="hub-counts">
            <div><dt>Xe</dt><dd>{hub.counts.vehicles}</dd></div>
            <div><dt>Chỗ đỗ</dt><dd>{hub.counts.parkingBays}</dd></div>
            <div><dt>Bộ sạc</dt><dd>{hub.counts.chargers}</dd></div>
          </dl>
          <Link to={hubPath(hub.slug)} className="text-link" aria-label={`Xem Hub ${hub.name}`}>Xem Hub <Icon name="arrow" size={16} /></Link>
        </article>)}
      </div>
      <section className="rental-panel operator-panel operator-map" aria-labelledby="operator-map-title">
        <h2 id="operator-map-title">Bản đồ Hub</h2>
        <Suspense fallback={<Loading message="Đang tải bản đồ…" />}>
          <MobilityMap hubs={result.data} onSelectHub={(slug) => navigate(hubPath(slug))} />
        </Suspense>
      </section>
    </> : <Empty title="Chưa có Hub trong mạng lưới" />)}
  </>
}

function hubPath(slug: string) {
  return `/operator/hubs/${encodeURIComponent(slug)}`
}

export function OperatorHubPage() {
  const { slug = '' } = useParams()
  return <OperatorHubDetailScreen key={slug} slug={slug} />
}

function OperatorHubDetailScreen({ slug }: { slug: string }) {
  const result = useApiData<OperatorHubDetail>(hubPath(slug))
  const [saved, setSaved] = useState<OperatorHubDetail>()
  const [notice, setNotice] = useState('')
  const [affected, setAffected] = useState<Commitment[] | null>(null)
  const [pending, setPending] = useState(false)
  const hub = result.status === 'success' ? saved ?? result.data : undefined

  function reload() {
    setSaved(undefined)
    setNotice('')
    setAffected(null)
    result.retry()
  }

  function saveInfo(detail: OperatorHubDetail) {
    setSaved(detail)
    setNotice('Đã lưu thông tin Hub.')
  }

  function saveService({ hub: detail, affected: current }: { hub: OperatorHubDetail; affected: Commitment[] }) {
    setSaved(detail)
    setNotice('Đã cập nhật trạng thái dịch vụ.')
    setAffected(current)
  }

  return <>
    <OperatorHeading title={hub?.name ?? 'Chi tiết Hub'} description={hub?.address} back={{ to: '/operator/hubs', label: 'Danh sách Hub' }}
      actions={<button type="button" className="button button-secondary" onClick={reload} disabled={pending || result.status === 'loading'}>Làm mới dữ liệu</button>} />
    <OperatorNav current="hubs" />
    {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
    <SupportLoadState result={result} loading="Đang tải thông tin Hub…" error="Chưa tải được thông tin Hub." notFound="Không tìm thấy Hub" />
    {hub && <>
      <SnapshotTime value={hub.asOf} />
      <dl className="metric-grid" aria-label="Tài nguyên Hub">
        <Metric title="Xe" value={hub.breakdown.vehicles.total} icon="bike" detail={`${hub.breakdown.vehicles.activeRentals} đang thuê · ${hub.breakdown.vehicles.reserved} đã giữ`} />
        <Metric title="Chỗ đỗ" value={hub.breakdown.parking.total} icon="parking" detail={`${hub.breakdown.parking.occupied} đang có xe · ${hub.breakdown.parking.reserved} đã giữ`} />
        <Metric title="Bộ sạc" value={hub.breakdown.charging.total} icon="plug" detail={`${hub.breakdown.charging.inUse} đang dùng · ${hub.breakdown.charging.reserved} đã giữ`} />
        <Metric title="Sự cố chưa giải quyết" value={hub.breakdown.incidents.open + hub.breakdown.incidents.inProgress} icon="warning" />
      </dl>
      <div className="page-section operator-two-column">
        <HubInformation key={`info-${hub.managementVersion}`} hub={hub} pending={pending} setPending={setPending} onSaved={saveInfo} />
        <HubServices key={`service-${hub.managementVersion}`} hub={hub} pending={pending} setPending={setPending} onSaved={saveService} reload={reload} />
      </div>
      {affected && <section className="rental-panel operator-panel page-section" aria-labelledby="affected-saved-title">
        <h2 id="affected-saved-title">Lượt liên quan khi lưu ({affected.length})</h2>
        <p className="operator-note">Hệ thống giữ nguyên các lượt này. Dùng danh sách để xem lại cam kết của Hub.</p>
        <Commitments entries={affected} empty="Không có lượt đặt bị ảnh hưởng" />
      </section>}
      <HubResources hub={hub} />
      <ServiceHistory changes={hub.serviceChanges} />
    </>}
  </>
}

type PendingProps = { pending: boolean; setPending: (value: boolean) => void }

function HubInformation({ hub, pending, setPending, onSaved }: PendingProps & { hub: OperatorHubDetail; onSaved: (hub: OperatorHubDetail) => void }) {
  const [name, setName] = useState(hub.name)
  const [address, setAddress] = useState(hub.address)
  const [error, setError] = useState('')
  const { expireSession } = useAuth()
  const changed = name.trim() !== hub.name || address.trim() !== hub.address

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!name.trim() || !address.trim()) {
      setError('Nhập tên và địa chỉ Hub.')
      return
    }
    setError('')
    setPending(true)
    try {
      onSaved(await updateHub(hub.slug, { name: name.trim(), address: address.trim(), expectedVersion: hub.managementVersion }))
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa lưu được thông tin Hub.'))
    } finally {
      setPending(false)
    }
  }

  return <section className="rental-panel operator-panel" aria-labelledby="hub-info-title">
    <h2 id="hub-info-title">Thông tin Hub</h2>
    <form className="rental-form operator-form" noValidate aria-busy={pending} onSubmit={submit}>
      <fieldset disabled={pending}>
        <label>Tên Hub<input name="name" required maxLength={120} value={name} onChange={(event) => { setName(event.target.value); setError('') }} /></label>
        <label>Địa chỉ<input name="address" required maxLength={240} value={address} onChange={(event) => { setAddress(event.target.value); setError('') }} /></label>
      </fieldset>
      <dl className="rental-facts"><div><dt>Định danh</dt><dd>{hub.slug}</dd></div>
        <div><dt>Tọa độ</dt><dd>{hub.latitude}, {hub.longitude}</dd></div></dl>
      {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
      <div className="rental-actions"><button className="button button-primary" type="submit" disabled={pending || !changed}>Lưu thông tin Hub</button></div>
    </form>
  </section>
}

function HubServices({ hub, pending, setPending, onSaved, reload }: PendingProps & {
  hub: OperatorHubDetail; onSaved: (data: { hub: OperatorHubDetail; affected: Commitment[] }) => void; reload: () => void
}) {
  const [service, setService] = useState<HubService>('RENTAL')
  const [status, setStatus] = useState<ServiceStatus>(hub.rentalStatus)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [reviewPath, setReviewPath] = useState<string | null>(null)
  const { expireSession } = useAuth()
  const result = useApiData<ServiceProposal>(reviewPath)
  const current = hub[serviceField[service]]

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || status === current) return
    setError('')
    const path = `${hubPath(hub.slug)}/services/${service}/affected?status=${status}`
    if (path === reviewPath) result.retry()
    else setReviewPath(path)
  }

  async function confirm(proposal: ServiceProposal) {
    if (pending || proposal.managementVersion !== hub.managementVersion) return
    setError('')
    setPending(true)
    try {
      const detail = await updateHubService(hub.slug, proposal.service, {
        expectedVersion: proposal.managementVersion, status: proposal.proposedStatus, reason: reason.trim() || undefined,
      })
      setReviewPath(null)
      onSaved(detail)
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa lưu được trạng thái dịch vụ.'))
    } finally {
      setPending(false)
    }
  }

  return <section className="rental-panel operator-panel" aria-labelledby="hub-services-title">
    <h2 id="hub-services-title">Trạng thái dịch vụ</h2>
    <dl className="rental-facts">{serviceOptions.map((key) => <div key={key}><dt>{serviceLabels[key]}</dt><dd><StatusPill status={hub[serviceField[key]]} /></dd></div>)}</dl>
    <form className="rental-form operator-form" aria-busy={pending} onSubmit={preview}>
      <fieldset disabled={pending}>
        <label>Dịch vụ<select name="service" value={service} onChange={(event) => {
          const next = event.target.value as HubService
          setService(next)
          setStatus(hub[serviceField[next]])
          setReviewPath(null)
          setError('')
        }}>
          {serviceOptions.map((key) => <option value={key} key={key}>{serviceLabels[key]}</option>)}
        </select></label>
        <label>Trạng thái mới<select name="status" value={status} onChange={(event) => {
          setStatus(event.target.value as ServiceStatus)
          setReviewPath(null)
          setError('')
        }}>
          {statusOptions.map((key) => <option value={key} key={key}>{serviceStatuses[key]}</option>)}
        </select></label>
        <label>Lý do (không bắt buộc)<textarea name="reason" rows={3} maxLength={500} value={reason} onChange={(event) => { setReason(event.target.value); setError('') }} /></label>
      </fieldset>
      <p className="operator-note">Hạn chế và Tạm ngưng chặn yêu cầu mới. Các cam kết đã ghi nhận vẫn được giữ để Operator xem xét.</p>
      <div className="rental-actions"><button type="submit" className="button button-secondary"
        disabled={pending || status === current || result.status === 'loading'}>Xem ảnh hưởng</button></div>
    </form>
    {reviewPath && <SupportLoadState result={result} loading="Đang kiểm tra lượt bị ảnh hưởng…" error="Chưa xem được lượt bị ảnh hưởng." />}
    {result.status === 'success' && <div className="operator-affected" aria-labelledby="affected-preview-title">
      <h3 id="affected-preview-title">Xem trước ảnh hưởng ({result.data.affected.length})</h3>
      <p>{serviceLabels[result.data.service]} · {serviceStatuses[result.data.currentStatus]} → {serviceStatuses[result.data.proposedStatus]}</p>
      <Commitments entries={result.data.affected} empty="Không có lượt đặt bị ảnh hưởng" />
      {result.data.managementVersion !== hub.managementVersion ? <>
        <p role="alert" className="account-feedback account-feedback-error">Thông tin Hub đã thay đổi. Hãy tải bản mới để xác nhận.</p>
        <div className="operator-actions"><button className="button button-secondary" type="button" onClick={reload}>Tải bản mới</button></div>
      </> : <div className="operator-actions">
        <button className="button button-primary" type="button" disabled={pending} onClick={() => { void confirm(result.data) }}>Xác nhận cập nhật</button>
        <button className="text-link" type="button" disabled={pending} onClick={() => setReviewPath(null)}>Quay lại</button>
      </div>}
    </div>}
    {error && <p className="account-feedback account-feedback-error operator-empty-gap" role="alert">{error}</p>}
  </section>
}

function HubResources({ hub }: { hub: OperatorHubDetail }) {
  return <section className="page-section operator-section" aria-labelledby="hub-resources-title">
    <div className="section-heading"><h2 id="hub-resources-title">Tài nguyên tại Hub</h2>
      <Link className="text-link" to={`/operator/resources?hubId=${encodeURIComponent(hub.id)}`}>Lọc tài nguyên <Icon name="arrow" size={16} /></Link>
    </div>
    {hub.resources.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng tài nguyên tại Hub">
      <table className="inventory-table">
        <thead><tr><th scope="col">Tài nguyên</th><th scope="col">Loại</th><th scope="col">Trạng thái</th><th scope="col">Nhận yêu cầu mới</th></tr></thead>
        <tbody>{hub.resources.map((resource) => <tr key={`${resource.kind}:${resource.id}`}>
          <th scope="row"><Link className="text-link" to={operatorResourcePath(resource)}>{resource.code}</Link></th>
          <td>{resourceKinds[resource.kind]}</td><td><StatusPill status={resource.status} /></td><td>{resource.availableForNewRequests ? 'Có' : 'Không'}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="Hub chưa có tài nguyên" />}
  </section>
}

function ServiceHistory({ changes }: { changes: OperatorHubDetail['serviceChanges'] }) {
  return <section className="page-section operator-section" aria-labelledby="service-history-title">
    <div className="section-heading"><h2 id="service-history-title">Lịch sử trạng thái dịch vụ</h2></div>
    {changes.length ? <ul className="operator-compact-list">{changes.map((change) => <li key={change.id}>
      <strong>{serviceLabels[change.service]} · {serviceStatuses[change.fromStatus]} → {serviceStatuses[change.toStatus]}</strong>
      <p><time dateTime={change.createdAt}>{formatBookingTime(change.createdAt)}</time>{change.reason && ` · ${change.reason}`}</p>
    </li>)}</ul> : <Empty title="Chưa có thay đổi trạng thái" />}
  </section>
}
