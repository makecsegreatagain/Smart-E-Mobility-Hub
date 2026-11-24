import { useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { ApiError, updateIncident, type IncidentCategory, type IncidentStatus, type IncidentUpdateInput, type OperatorIncident } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { Empty } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { IncidentList, IncidentReport, IncidentTimeline } from './IncidentContent'
import { OperatorNav } from './OperatorNav'
import { incidentCategories, incidentResources, incidentStatuses, knownOption, requestWithKey, SupportLoadState, type SupportRequest } from './support-ui'

const statuses: IncidentStatus[] = ['OPEN', 'IN_PROGRESS', 'RESOLVED']

export function OperatorIncidents() {
  const [search, setSearch] = useSearchParams()
  const status = knownOption(incidentStatuses, search.get('status'))
  const resourceKind = knownOption(incidentResources, search.get('resourceKind'))
  const category = knownOption(incidentCategories, search.get('category'))
  const filters = new URLSearchParams()
  if (status) filters.set('status', status)
  if (resourceKind) filters.set('resourceKind', resourceKind)
  if (category) filters.set('category', category)
  const query = filters.toString()
  const all = useApiData<OperatorIncident[]>('/operator/incidents')
  const filtered = useApiData<OperatorIncident[]>(query ? `/operator/incidents?${query}` : null)
  const result = query ? filtered : all

  function applyFilter(name: string, value: string) {
    if (value) filters.set(name, value)
    else filters.delete(name)
    setSearch(filters, { replace: true })
  }

  return <>
    <header className="page-heading">
      <p className="eyebrow"><Icon name="warning" size={17} /> Khu vận hành</p>
      <h1>Quản lý sự cố</h1>
      <p>Phân loại báo cáo, theo dõi tiến độ và ghi nhận kết quả xử lý.</p>
    </header>
    <OperatorNav current="incidents" />
    <SupportLoadState result={all} loading="Đang tải tổng quan sự cố…" error="Chưa tải được tổng quan sự cố." />
    {all.status === 'success' && (
      <dl className="metric-grid incident-metrics" aria-label="Tổng quan trạng thái sự cố">
        {statuses.map((value) => (
          <div className="metric" key={value}>
            <span className="metric-icon"><Icon name={value === 'RESOLVED' ? 'check' : value === 'IN_PROGRESS' ? 'clock' : 'warning'} size={20} /></span>
            <dt>{incidentStatuses[value].label}</dt>
            <dd>{all.data.filter((incident) => incident.status === value).length}</dd>
          </div>
        ))}
      </dl>
    )}
    <section className="page-section" aria-labelledby="operator-incidents-title">
      <div className="section-heading"><h2 id="operator-incidents-title">Danh sách sự cố</h2>
        {result.status === 'success' && <button className="text-link" type="button" onClick={() => {
          all.retry()
          if (query) filtered.retry()
        }}>Làm mới</button>}
      </div>
      <div className="support-tools incident-filters">
        <label>Trạng thái
          <select name="status" value={status} onChange={(event) => applyFilter('status', event.target.value)}>
            <option value="">Tất cả trạng thái</option>
            {statuses.map((value) => <option key={value} value={value}>{incidentStatuses[value].label}</option>)}
          </select>
        </label>
        <label>Loại tài nguyên
          <select name="resourceKind" value={resourceKind} onChange={(event) => applyFilter('resourceKind', event.target.value)}>
            <option value="">Tất cả tài nguyên</option>
            {Object.entries(incidentResources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Phân loại
          <select name="category" value={category} onChange={(event) => applyFilter('category', event.target.value)}>
            <option value="">Tất cả phân loại</option>
            {Object.entries(incidentCategories).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      {query && <SupportLoadState result={result} loading="Đang tải danh sách sự cố…" error="Chưa tải được danh sách sự cố." />}
      {result.status === 'success' && (result.data.length
        ? <IncidentList incidents={result.data} operator />
        : <Empty title={query ? 'Không có sự cố khớp bộ lọc' : 'Chưa có báo cáo sự cố'} />)}
    </section>
  </>
}

export function OperatorIncidentDetail() {
  const { id = '' } = useParams()
  return <OperatorIncidentPage key={id} id={id} />
}

function OperatorIncidentPage({ id }: { id: string }) {
  const [notice, setNotice] = useState('')
  const result = useApiData<OperatorIncident>(`/operator/incidents/${encodeURIComponent(id)}`)
  const incident = result.status === 'success' ? result.data : undefined
  return <>
    <Link to="/operator/incidents" className="text-link back-link"><Icon name="back" size={18} /> Danh sách sự cố</Link>
    <header className="page-heading">
      <p className="eyebrow"><Icon name="warning" size={17} /> Khu vận hành</p>
      <h1>Xử lý sự cố</h1>
    </header>
    <OperatorNav current="incidents" />
    {notice && <p role="status" className="account-feedback rental-notice">{notice}</p>}
    <SupportLoadState result={result} loading="Đang tải hồ sơ sự cố…" error="Chưa tải được hồ sơ sự cố." notFound="Không tìm thấy sự cố" />
    {incident && <div className="rental-layout support-incident-layout">
      <div className="support-stack">
        <IncidentReport incident={incident} />
        <IncidentTimeline incident={incident} />
      </div>
      <section className="rental-panel support-reading" aria-labelledby="update-incident">
        <div className="rental-card-heading">
          <h2 id="update-incident">Cập nhật sự cố</h2>
          <button className="text-link" type="button" onClick={() => { setNotice(''); result.retry() }}>Làm mới</button>
        </div>
        {incident.status === 'RESOLVED' ? <p>Hồ sơ đã có kết quả giải quyết.</p> : (
          <IncidentUpdateForm key={incident.version} incident={incident} refresh={result.retry} onSaved={(saved) => {
            setNotice(saved.version === incident.version ? 'Nội dung sự cố chưa thay đổi.' : 'Đã lưu cập nhật sự cố.')
            result.retry()
          }} />
        )}
      </section>
    </div>}
  </>
}

function IncidentUpdateForm({ incident, refresh, onSaved }: {
  incident: OperatorIncident
  refresh: () => void
  onSaved: (incident: OperatorIncident) => void
}) {
  const { expireSession } = useAuth()
  const [status, setStatus] = useState(incident.status)
  const [category, setCategory] = useState<IncidentCategory | ''>(incident.category ?? '')
  const [note, setNote] = useState('')
  const [resolution, setResolution] = useState('')
  const [error, setError] = useState('')
  const [stale, setStale] = useState(false)
  const [pending, setPending] = useState(false)
  const attempt = useRef<SupportRequest | null>(null)
  const transitions: IncidentStatus[] = incident.status === 'OPEN' ? ['OPEN', 'IN_PROGRESS'] : ['IN_PROGRESS', 'RESOLVED']

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || stale) return
    const noteValue = note.trim()
    const resolutionValue = resolution.trim()
    if (status === 'RESOLVED' && !resolutionValue) {
      setError('Nhập kết quả giải quyết trước khi đóng sự cố.')
      return
    }
    const input: IncidentUpdateInput = { expectedVersion: incident.version }
    if (status !== incident.status) input.status = status
    if (category !== (incident.category ?? '')) input.category = category || null
    if (noteValue) input.note = noteValue
    if (status === 'RESOLVED') input.resolution = resolutionValue
    if (Object.keys(input).length === 1) {
      setError('Thay đổi trạng thái, phân loại hoặc nhập ghi chú tiến độ.')
      return
    }
    setPending(true)
    setError('')
    attempt.current = requestWithKey(input, attempt.current)
    try {
      onSaved(await updateIncident(incident.id, input, attempt.current.key))
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      const conflict = error instanceof ApiError && error.code === 'INCIDENT_VERSION_CONFLICT'
      if (conflict) setStale(true)
      setError(serviceError(error, 'Chưa lưu được cập nhật. Hãy thử lại.'))
    } finally {
      setPending(false)
    }
  }

  return <form className="rental-form support-form" aria-busy={pending} noValidate onSubmit={submit}>
    <fieldset className="support-fieldset" disabled={pending || stale}>
      <label>Trạng thái
        <select name="status" value={status} onChange={(event) => { setStatus(event.target.value as IncidentStatus); setError('') }}>
          {transitions.map((value) => <option value={value} key={value}>{incidentStatuses[value].label}</option>)}
        </select>
      </label>
      <label>Phân loại
        <select name="category" value={category} onChange={(event) => { setCategory(knownOption(incidentCategories, event.target.value)); setError('') }}>
          <option value="">Chưa phân loại</option>
          {Object.entries(incidentCategories).map(([value, label]) => <option value={value} key={value}>{label}</option>)}
        </select>
      </label>
      <label>Ghi chú tiến độ
        <textarea name="note" rows={4} maxLength={1000} value={note} onChange={(event) => { setNote(event.target.value); setError('') }} />
      </label>
      {status === 'RESOLVED' && <label>Kết quả giải quyết
        <textarea name="resolution" required rows={4} maxLength={1000} value={resolution} onChange={(event) => { setResolution(event.target.value); setError('') }} />
      </label>}
      <p className="rental-hint">Người báo cáo xem được ghi chú tiến độ và kết quả giải quyết.</p>
    </fieldset>
    {error && <p role="alert" className="account-feedback account-feedback-error">{error}</p>}
    <div className="rental-actions">
      {stale ? <button className="button button-secondary" type="button" onClick={refresh}>Tải bản mới</button>
        : <button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Đang lưu cập nhật…' : 'Lưu cập nhật'}</button>}
    </div>
  </form>
}
