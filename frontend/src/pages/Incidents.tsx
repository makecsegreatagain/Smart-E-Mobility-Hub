import { useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router'
import { createIncident, type Incident, type IncidentInput, type IncidentResource } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { Empty } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { serviceError, isExpiredSession } from './facility-ui'
import { IncidentList, IncidentReport, IncidentTimeline } from './IncidentContent'
import { incidentResources, knownOption, requestWithKey, SupportLoadState, type SupportRequest } from './support-ui'
import { UserNav } from './User'

const createPath = '/user/incidents/new'

export function UserIncidents() {
  const result = useApiData<Incident[]>('/incidents')

  return <>
    <header className="page-heading">
      <h1>Sự cố của tôi</h1>
      <p>Theo dõi báo cáo đã gửi và kết quả xử lý.</p>
    </header>
    <UserNav current="incidents" />
    <div className="rental-history-tools">
      <Link className="button button-primary" to={createPath}>Báo cáo sự cố <Icon name="arrow" size={16} /></Link>
      {result.status === 'success' && <button className="button button-secondary" type="button" onClick={result.retry}>Làm mới</button>}
    </div>
    <SupportLoadState result={result} loading="Đang tải báo cáo của bạn…" error="Chưa tải được danh sách sự cố." />
    {result.status === 'success' && (result.data.length > 0
      ? <IncidentList incidents={result.data} />
      : <Empty title="Bạn chưa có báo cáo sự cố" />)}
  </>
}

export function ReportIncident() {
  const navigate = useNavigate()
  const { expireSession } = useAuth()
  const [params] = useSearchParams()
  const [resourceKind, setResourceKind] = useState(() => knownOption(incidentResources, params.get('kind')))
  const [resourceId, setResourceId] = useState(() => params.get('resourceId') ?? '')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const attempt = useRef<SupportRequest | null>(null)
  const resources = useApiData<IncidentResource[]>(resourceKind ? `/incidents/resources?kind=${resourceKind}` : null)
  const listed = resources.status === 'success' ? resources.data : []

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    if (!resourceKind || !listed.some(({ id }) => id === resourceId)) {
      setError('Chọn loại tài nguyên và tài nguyên bị ảnh hưởng.')
      return
    }
    const details = description.trim()
    if (!details || details.length > 2000) {
      setError('Nhập mô tả sự cố từ 1 đến 2.000 ký tự.')
      return
    }
    setPending(true)
    setError('')
    const input: IncidentInput = { resourceKind, resourceId, description: details }
    attempt.current = requestWithKey(input, attempt.current)
    try {
      const report = await createIncident(input, attempt.current.key)
      navigate(`/user/incidents/${encodeURIComponent(report.id)}`, { replace: true, state: { notice: 'Đã ghi nhận báo cáo sự cố.' } })
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa gửi được báo cáo. Hãy thử lại.'))
    } finally {
      setPending(false)
    }
  }

  return <>
    <Link to="/user/incidents" className="text-link back-link"><Icon name="back" size={18} /> Sự cố của tôi</Link>
    <header className="page-heading">
      <h1>Báo cáo sự cố</h1>
      <p>Chọn tài nguyên bị ảnh hưởng và mô tả vấn đề bạn gặp phải.</p>
    </header>
    <UserNav current="incidents" />
    <section className="rental-panel support-reading" aria-labelledby="new-report-title">
      <h2 id="new-report-title">Thông tin sự cố</h2>
      <form className="rental-form support-form" onSubmit={submit} noValidate aria-busy={pending}>
        <fieldset disabled={pending} className="support-fieldset">
          <label>Loại tài nguyên
            <select name="resourceKind" required value={resourceKind} onChange={(event) => {
              setResourceKind(knownOption(incidentResources, event.target.value))
              setResourceId('')
              setError('')
            }}>
              <option value="">Chọn loại tài nguyên</option>
              {Object.entries(incidentResources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>Tài nguyên bị ảnh hưởng
            <select name="resourceId" required value={listed.some(({ id }) => id === resourceId) ? resourceId : ''}
              disabled={resources.status !== 'success' || !listed.length} onChange={(event) => { setResourceId(event.target.value); setError('') }}>
              <option value="">Chọn tài nguyên</option>
              {listed.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <SupportLoadState result={resources} loading="Đang tải tài nguyên…" error="Chưa tải được tài nguyên." />
          {resources.status === 'success' && !listed.length && <Empty title="Chưa có tài nguyên thuộc loại này" />}
          <label>Mô tả sự cố
            <textarea name="description" required rows={6} maxLength={2000} value={description}
              onChange={(event) => { setDescription(event.target.value); setError('') }} />
          </label>
        </fieldset>
        {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
        <div className="rental-actions">
          <button className="button button-primary" type="submit" disabled={pending}>{pending ? 'Đang gửi báo cáo…' : 'Gửi báo cáo'}</button>
        </div>
      </form>
    </section>
  </>
}

export function UserIncidentDetail() {
  const { id = '' } = useParams()
  const { state } = useLocation()
  const result = useApiData<Incident>(`/incidents/${encodeURIComponent(id)}`)

  return <>
    <Link to="/user/incidents" className="text-link back-link"><Icon name="back" size={18} /> Sự cố của tôi</Link>
    <header className="page-heading"><h1>Chi tiết sự cố</h1></header>
    <UserNav current="incidents" />
    {typeof state?.notice === 'string' && <p className="account-feedback rental-notice" role="status">{state.notice}</p>}
    <SupportLoadState result={result} loading="Đang tải chi tiết sự cố…" error="Chưa tải được chi tiết sự cố." notFound="Không tìm thấy sự cố" />
    {result.status === 'success' && <>
      <div className="rental-history-tools"><button className="button button-secondary" type="button" onClick={result.retry}>Làm mới tiến độ</button></div>
      <div className="rental-layout support-incident-layout">
        <IncidentReport incident={result.data} />
        <IncidentTimeline incident={result.data} />
      </div>
    </>}
  </>
}
