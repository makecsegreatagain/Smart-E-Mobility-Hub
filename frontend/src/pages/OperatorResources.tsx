import { Link, useParams, useSearchParams } from 'react-router'
import type { HubSummary } from '../api'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { StatusPill, vehicleTypeLabels } from '../components/Inventory'
import { Empty } from '../components/StateMessage'
import { operatorResourcePath, type OperatorResource, type OperatorResourceDetail, type ResourceKind, type ResourceStatus } from '../operator-api'
import { useApiData } from '../useApiData'
import { OperatorNav } from './OperatorNav'
import { Commitments, OperatorHeading, resourceKinds, resourceStatuses, SnapshotTime } from './operator-ui'
import { IncidentBadge, knownOption, SupportLoadState } from './support-ui'

const statuses: Record<ResourceKind, ResourceStatus[]> = {
  VEHICLE: ['AVAILABLE', 'RESERVED', 'IN_USE', 'UNAVAILABLE'],
  PARKING_BAY: ['AVAILABLE', 'RESERVED', 'OCCUPIED', 'UNAVAILABLE'],
  CHARGER: ['AVAILABLE', 'RESERVED', 'IN_USE', 'UNAVAILABLE'],
}

export function OperatorResources() {
  const [search, setSearch] = useSearchParams()
  const kind = knownOption(resourceKinds, search.get('kind'))
  const status = knownOption(resourceStatuses, search.get('status'))
  const hubId = search.get('hubId') ?? ''
  const hubs = useApiData<HubSummary[]>('/operator/hubs')
  const filters = new URLSearchParams()
  if (hubId) filters.set('hubId', hubId)
  if (kind) filters.set('kind', kind)
  if (status) filters.set('status', status)
  const query = filters.toString()
  const result = useApiData<{ asOf: string; resources: OperatorResource[] }>(`/operator/resources${query ? `?${query}` : ''}`)

  function filter(key: string, value: string) {
    if (value) filters.set(key, value)
    else filters.delete(key)
    if (key === 'kind' && value && status && !statuses[value as ResourceKind].includes(status)) filters.delete('status')
    setSearch(filters, { replace: true })
  }

  return <>
    <OperatorHeading title="Tài nguyên" description="Theo dõi xe điện, chỗ đỗ và bộ sạc theo Hub."
      actions={<button type="button" className="button button-secondary" onClick={result.retry} disabled={result.status === 'loading'}>Làm mới dữ liệu</button>} />
    <OperatorNav current="resources" />
    <SupportLoadState result={hubs} loading="Đang tải danh sách Hub…" error="Chưa tải được danh sách Hub." />
    <div className="operator-filters">
      <label>Hub<select name="hubId" value={hubId} disabled={hubs.status !== 'success'} onChange={(event) => filter('hubId', event.target.value)}>
        <option value="">Tất cả Hub</option>
        {hubs.status === 'success' && hubs.data.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}
      </select></label>
      <label>Loại tài nguyên<select name="kind" value={kind} onChange={(event) => filter('kind', event.target.value)}>
        <option value="">Tất cả tài nguyên</option>
        {Object.entries(resourceKinds).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>Trạng thái<select name="status" value={status} onChange={(event) => filter('status', event.target.value)}>
        <option value="">Tất cả trạng thái</option>
        {(kind ? statuses[kind] : Object.keys(resourceStatuses) as ResourceStatus[]).map((value) => <option key={value} value={value}>{resourceStatuses[value]}</option>)}
      </select></label>
    </div>
    <SupportLoadState result={result} loading="Đang tải tài nguyên…" error="Chưa tải được tài nguyên." />
    {result.status === 'success' && <>
      <SnapshotTime value={result.data.asOf} />
      {result.data.resources.length ? <div className="operator-resource-grid">
        {result.data.resources.map((resource) => <article className="rental-panel" key={`${resource.kind}:${resource.id}`}>
          <div className="rental-card-heading"><h2>{resource.code}</h2><StatusPill status={resource.status} /></div>
          <p className="operator-note">{resourceKinds[resource.kind]} · {resource.hub.name}</p>
          {resource.batteryLevel !== null && <p>Pin {resource.batteryLevel}%</p>}
          <p className="operator-note">{resource.availableForNewRequests ? 'Nhận yêu cầu mới' : 'Chưa nhận yêu cầu mới'}</p>
          <Link className="text-link" to={operatorResourcePath(resource)}>Xem chi tiết <Icon name="arrow" size={16} /></Link>
        </article>)}
      </div> : <Empty title="Không có tài nguyên khớp bộ lọc" />}
    </>}
  </>
}

export function OperatorResourcePage() {
  const { kind = '', id = '' } = useParams()
  const validKind = knownOption(resourceKinds, kind)
  const path = validKind && id ? operatorResourcePath({ kind: validKind, id }) : null
  const result = useApiData<OperatorResourceDetail>(path)
  const resource = result.status === 'success' ? result.data : undefined
  return <>
    <OperatorHeading title={resource ? `${resourceKinds[resource.kind]} ${resource.code}` : 'Chi tiết tài nguyên'}
      back={{ to: '/operator/resources', label: 'Danh sách tài nguyên' }}
      actions={<button type="button" className="button button-secondary" disabled={result.status === 'loading' || !path} onClick={result.retry}>Làm mới dữ liệu</button>} />
    <OperatorNav current="resources" />
    {!path && <Empty title="Không tìm thấy tài nguyên" />}
    <SupportLoadState result={result} loading="Đang tải chi tiết tài nguyên…" error="Chưa tải được chi tiết tài nguyên." notFound="Không tìm thấy tài nguyên" />
    {resource && <>
      <SnapshotTime value={resource.asOf} />
      <div className="operator-two-column">
        <section className="rental-panel operator-panel" aria-labelledby="resource-info-title">
          <h2 id="resource-info-title">Thông tin tài nguyên</h2>
          <dl className="rental-facts">
            <div><dt>Hub</dt><dd><Link className="text-link" to={`/operator/hubs/${encodeURIComponent(resource.hub.slug)}`}>{resource.hub.name}</Link></dd></div>
            <div><dt>Mã tài nguyên</dt><dd>{resource.code}</dd></div>
            <div><dt>Trạng thái khả dụng</dt><dd><StatusPill status={resource.status} /></dd></div>
            <div><dt>Trạng thái thiết bị đã lưu</dt><dd><StatusPill status={resource.physicalStatus} /></dd></div>
            <div><dt>Nhận yêu cầu mới</dt><dd>{resource.availableForNewRequests ? 'Có' : 'Không'}</dd></div>
            {resource.activeRental && <div><dt>Lượt thuê</dt><dd>Đang thuê</dd></div>}
            <div><dt>Cập nhật bản ghi</dt><dd><time dateTime={resource.updatedAt}>{formatBookingTime(resource.updatedAt)}</time></dd></div>
            {resource.kind === 'VEHICLE' && <div><dt>Mức pin đã ghi</dt><dd>{resource.batteryLevel === null ? 'Chưa có dữ liệu' : `${resource.batteryLevel}%`}</dd></div>}
            {resource.vehicleType && <div><dt>{resource.kind === 'CHARGER' ? 'Xe tương thích' : 'Loại xe'}</dt><dd>{vehicleTypeLabels[resource.vehicleType]}</dd></div>}
            {resource.parkingBayId && <div><dt>Chỗ đỗ liên kết</dt><dd><Link className="text-link" to={operatorResourcePath({ kind: 'PARKING_BAY', id: resource.parkingBayId })}>Xem chỗ đỗ <Icon name="arrow" size={16} /></Link></dd></div>}
          </dl>
        </section>
        <section className="rental-panel operator-panel" aria-labelledby="resource-incidents-title">
          <h2 id="resource-incidents-title">Sự cố liên quan</h2>
          {resource.incidents.length ? <ul className="operator-compact-list">{resource.incidents.map((entry) => <li key={entry.id}>
            <div className="operator-table-header"><Link className="text-link" to={`/operator/incidents/${encodeURIComponent(entry.id)}`}>Xem sự cố <Icon name="arrow" size={15} /></Link><IncidentBadge status={entry.status} /></div>
            <p>{entry.description}</p><p><time dateTime={entry.createdAt}>{formatBookingTime(entry.createdAt)}</time></p>
          </li>)}</ul> : <Empty title="Chưa có sự cố liên quan" />}
        </section>
      </div>
      <section className="rental-panel operator-panel page-section" aria-labelledby="resource-commitments-title">
        <h2 id="resource-commitments-title">Lượt đặt liên quan</h2>
        <Commitments entries={resource.commitments} />
      </section>
    </>}
  </>
}
