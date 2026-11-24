import { useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { Empty } from '../components/StateMessage'
import { changeNoticeStatus, saveNotice, type NoticeInput, type NoticeScope, type NoticeStatus, type NoticeTarget, type ServiceNotice } from '../operations-api'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { OperatorNav } from './OperatorNav'
import { OperatorHeading } from './operator-ui'
import { knownOption, requestWithKey, SupportLoadState, type SupportRequest } from './support-ui'
import './operations.css'

const noticeBase = '/operator/notices'
const noticeStatuses: Record<NoticeStatus, { label: string; tone: string }> = {
  DRAFT: { label: 'Bản nháp', tone: 'reserved' },
  PUBLISHED: { label: 'Đã công bố', tone: 'available' },
  WITHDRAWN: { label: 'Đã thu hồi', tone: 'unavailable' },
}
const noticeScopes: Record<NoticeScope, string> = { ALL_USERS: 'Tất cả User', USER: 'Một User', HUB: 'Một Hub' }

function NoticeBadge({ status }: { status: NoticeStatus }) {
  const value = noticeStatuses[status]
  return <span className={`status-pill status-${value.tone}`}><span aria-hidden="true" />{value.label}</span>
}

function scopeLabel(notice: ServiceNotice) {
  return notice.targetName ? `${noticeScopes[notice.scope]} · ${notice.targetName}` : noticeScopes[notice.scope]
}

export function OperatorNotices() {
  const result = useApiData<ServiceNotice[]>(noticeBase)
  const [filter, setFilter] = useState<NoticeStatus | ''>('')
  const records = result.status === 'success' ? result.data.filter((notice) => !filter || notice.status === filter) : []

  return <>
    <OperatorHeading title="Thông báo vận hành" description="Soạn và quản lý phạm vi của Service Notices trong khu vận hành."
      actions={<Link className="button button-primary" to={`${noticeBase}/new`}>Tạo thông báo <Icon name="arrow" size={16} /></Link>} />
    <OperatorNav current="notices" />
    <div className="operator-filters">
      <label>Trạng thái<select name="status" value={filter} onChange={(event) => setFilter(knownOption(noticeStatuses, event.target.value))}>
        <option value="">Tất cả trạng thái</option>
        {Object.entries(noticeStatuses).map(([value, status]) => <option key={value} value={value}>{status.label}</option>)}
      </select></label>
      <button className="button button-secondary" type="button" onClick={result.retry} disabled={result.status === 'loading'}>Làm mới dữ liệu</button>
    </div>
    <SupportLoadState result={result} loading="Đang tải thông báo vận hành…" error="Chưa tải được thông báo vận hành." />
    {result.status === 'success' && (records.length ? <ul className="support-list" aria-label="Danh sách thông báo vận hành">
      {records.map((notice) => <li key={notice.id} className="rental-panel support-item operations-card">
        <div className="rental-card-heading"><h2>{notice.title}</h2><NoticeBadge status={notice.status} /></div>
        <p className="support-list-meta">{scopeLabel(notice)} · Phiên bản {notice.version}</p>
        <p className="support-summary operations-excerpt">{notice.content}</p>
        <Link className="text-link" to={`${noticeBase}/${encodeURIComponent(notice.id)}`}>Xem thông báo <Icon name="arrow" size={16} /></Link>
      </li>)}
    </ul> : <Empty title={filter ? 'Chưa có thông báo ở trạng thái này' : 'Chưa có thông báo vận hành'} />)}
  </>
}

export function OperatorNoticeNew() {
  const navigate = useNavigate()
  return <>
    <OperatorHeading title="Soạn thông báo vận hành" back={{ to: noticeBase, label: 'Danh sách thông báo' }} />
    <OperatorNav current="notices" />
    <NoticeForm onSaved={(notice) => navigate(`${noticeBase}/${encodeURIComponent(notice.id)}`, { replace: true, state: { created: true } })} />
  </>
}

export function OperatorNoticeDetail() {
  const { id = '' } = useParams()
  return <NoticeDetailContent key={id} id={id} />
}

function NoticeDetailContent({ id }: { id: string }) {
  const result = useApiData<ServiceNotice>(`${noticeBase}/${encodeURIComponent(id)}`)
  const { expireSession } = useAuth()
  const { state } = useLocation()
  const [success, setSuccess] = useState(state?.created ? 'Đã lưu bản nháp.' : '')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [action, setAction] = useState<'publish' | 'withdraw' | null>(null)
  const [editing, setEditing] = useState(false)
  const notice = result.status === 'success' ? result.data : null

  async function confirm() {
    if (!notice || !action || pending) return
    setPending(true)
    setError('')
    setSuccess('')
    try {
      await changeNoticeStatus(notice.id, action, notice.version)
      setSuccess(action === 'publish' ? 'Đã công bố thông báo trong khu vận hành.' : 'Đã thu hồi thông báo.')
      setAction(null)
      result.retry()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && error.status === 409) {
        setAction(null)
        result.retry()
      }
      setError(serviceError(error, 'Chưa cập nhật được trạng thái thông báo.'))
    } finally {
      setPending(false)
    }
  }

  return <>
    <OperatorHeading title={notice?.title ?? 'Chi tiết thông báo vận hành'} back={{ to: noticeBase, label: 'Danh sách thông báo' }} />
    <OperatorNav current="notices" />
    {success && <p className="account-feedback rental-notice" role="status">{success}</p>}
    {error && <p className="account-feedback account-feedback-error rental-notice" role="alert">{error}</p>}
    <SupportLoadState result={result} loading="Đang tải thông báo…" error="Chưa tải được thông báo." notFound="Không tìm thấy thông báo" />
    {notice && <>
      {editing && notice.status !== 'WITHDRAWN' ? <NoticeForm key={notice.version} notice={notice} cancel={() => setEditing(false)}
        refresh={() => { setEditing(false); result.retry() }}
        onSaved={() => { setSuccess('Đã lưu thay đổi thông báo.'); setEditing(false); result.retry() }} />
        : <div className="operator-two-column">
          <article className="rental-panel operator-panel operations-card">
            <div className="rental-card-heading"><h2>Nội dung</h2><NoticeBadge status={notice.status} /></div>
            <dl className="rental-facts">
              <div><dt>Phạm vi áp dụng</dt><dd>{scopeLabel(notice)}</dd></div>
              <div><dt>Cập nhật</dt><dd>{formatBookingTime(notice.updatedAt)} · Phiên bản {notice.version}</dd></div>
            </dl>
            <p className="support-content">{notice.content}</p>
          </article>
          <section className="rental-panel operator-panel" aria-labelledby="notice-actions">
            <h2 id="notice-actions">Quản lý thông báo</h2>
            <p className="operator-note">Phạm vi áp dụng dùng cho hồ sơ vận hành. Quyền đọc của User chưa được bật.</p>
            {action ? <div className="operator-affected">
              <h3>{action === 'publish' ? 'Công bố nội dung này?' : 'Thu hồi thông báo này?'}</h3>
              <p>{action === 'publish' ? scopeLabel(notice) : 'Nội dung và lịch sử vẫn được lưu để đối chiếu.'}</p>
              <div className="operator-actions">
                <button className={`button ${action === 'withdraw' ? 'button-danger' : 'button-primary'}`} type="button" disabled={pending} onClick={() => { void confirm() }}>
                  {pending ? 'Đang cập nhật…' : action === 'publish' ? 'Xác nhận công bố' : 'Xác nhận thu hồi'}
                </button>
                <button className="button button-secondary" type="button" disabled={pending} onClick={() => setAction(null)}>Quay lại</button>
              </div>
            </div> : <div className="operator-actions">
              {notice.status !== 'WITHDRAWN' && <button className="button button-secondary" type="button" onClick={() => { setEditing(true); setSuccess('') }}>Chỉnh sửa thông báo</button>}
              {notice.status === 'DRAFT' && <button className="button button-primary" type="button" onClick={() => setAction('publish')}>Công bố</button>}
              {notice.status === 'PUBLISHED' && <button className="button button-danger" type="button" onClick={() => setAction('withdraw')}>Thu hồi</button>}
            </div>}
          </section>
        </div>}
      <section className="rental-panel operator-panel page-section" aria-labelledby="notice-history">
        <h2 id="notice-history">Lịch sử thông báo</h2>
        <ol className="incident-timeline">{notice.history.map((entry) => <li key={entry.version}>
          <div className="rental-card-heading"><NoticeBadge status={entry.status} /><time dateTime={entry.createdAt}>{formatBookingTime(entry.createdAt)}</time></div>
          <p>Phiên bản {entry.version} · {noticeScopes[entry.scope]}{entry.targetUserId || entry.targetHubId ? ` · ${entry.targetUserId ?? entry.targetHubId}` : ''}</p><strong>{entry.title}</strong>
          <details><summary>Xem nội dung đã lưu</summary><p className="support-content">{entry.content}</p></details>
        </li>)}</ol>
      </section>
    </>}
  </>
}

function NoticeForm({ notice, cancel, refresh, onSaved }: {
  notice?: ServiceNotice; cancel?: () => void; refresh?: () => void; onSaved: (notice: ServiceNotice) => void
}) {
  const { expireSession } = useAuth()
  const [title, setTitle] = useState(notice?.title ?? '')
  const [content, setContent] = useState(notice?.content ?? '')
  const [scope, setScope] = useState<NoticeScope>(notice?.scope ?? 'ALL_USERS')
  const [targetId, setTargetId] = useState(notice?.targetUserId ?? notice?.targetHubId ?? '')
  const [pending, setPending] = useState(false)
  const [conflict, setConflict] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<NoticeInput | null>(null)
  const lastRequest = useRef<SupportRequest | null>(null)
  const targets = useApiData<NoticeTarget[]>(scope === 'ALL_USERS' ? null : `${noticeBase}/targets?scope=${scope}`)
  const targetName = targets.status === 'success' ? targets.data.find(({ id }) => id === targetId)?.name : undefined
  const targetsReady = scope === 'ALL_USERS' || targets.status === 'success' && targets.data.length > 0

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending || conflict || !targetsReady) return
    if (!title.trim() || !content.trim()) {
      setError('Nhập tiêu đề và nội dung thông báo.')
      return
    }
    if (scope !== 'ALL_USERS' && (targets.status !== 'success' || !targets.data.some(({ id }) => id === targetId))) {
      setError('Chọn đối tượng áp dụng trong danh sách.')
      return
    }
    setError('')
    setPreview({
      title: title.trim(), content: content.trim(), scope,
      ...(scope === 'USER' ? { targetUserId: targetId } : scope === 'HUB' ? { targetHubId: targetId } : {}),
    })
  }

  async function confirm() {
    if (!preview || pending || conflict) return
    const attempt = requestWithKey(preview, lastRequest.current)
    lastRequest.current = attempt
    setPending(true)
    setError('')
    try {
      onSaved(await saveNotice(preview, attempt.key, notice))
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (notice && error instanceof ApiError && error.status === 409) setConflict(true)
      setError(serviceError(error, 'Chưa lưu được nội dung thông báo.'))
    } finally {
      setPending(false)
    }
  }

  return <section className="rental-panel operator-panel operations-card" aria-labelledby="notice-editor">
    <h2 id="notice-editor">{notice ? 'Chỉnh sửa nội dung' : 'Nội dung bản nháp'}</h2>
    <form className="rental-form operator-form" noValidate onSubmit={submit} onChange={() => { setPreview(null); setError('') }}>
      <fieldset disabled={pending || conflict}>
        <label>Tiêu đề<input name="title" value={title} maxLength={160} required onChange={(event) => setTitle(event.target.value)} /></label>
        <label>Nội dung<textarea name="content" value={content} maxLength={4000} rows={6} required onChange={(event) => setContent(event.target.value)} /></label>
        <label>Phạm vi áp dụng<select name="scope" value={scope} onChange={(event) => { setScope(event.target.value as NoticeScope); setTargetId('') }}>
          {Object.entries(noticeScopes).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        {scope !== 'ALL_USERS' && <>
          <label>{scope === 'USER' ? 'User áp dụng' : 'Hub áp dụng'}<select name={scope === 'USER' ? 'targetUserId' : 'targetHubId'} value={targetId}
            disabled={targets.status !== 'success'} onChange={(event) => setTargetId(event.target.value)} required>
            <option value="">Chọn đối tượng</option>
            {targets.status === 'success' && targets.data.map((target) => <option key={target.id} value={target.id}>{target.name}</option>)}
          </select></label>
          <SupportLoadState result={targets} loading="Đang tải đối tượng…" error="Chưa tải được đối tượng áp dụng." />
          {targets.status === 'success' && !targets.data.length && <p className="operator-note">Chưa có đối tượng cho phạm vi đã chọn.</p>}
        </>}
      </fieldset>
      <div className="operator-actions">
        <button className="button button-secondary" type="submit" disabled={pending || conflict || !targetsReady}>Xem trước thông báo</button>
        {cancel && <button className="text-link" type="button" disabled={pending} onClick={cancel}>Hủy chỉnh sửa</button>}
      </div>
    </form>
    {preview && <div className="operator-affected">
      <h3>{preview.title}</h3><p className="support-content">{preview.content}</p><p>Phạm vi · {noticeScopes[preview.scope]}{targetName ? ` · ${targetName}` : ''}</p>
      <button className="button button-primary" type="button" disabled={pending || conflict} onClick={() => { void confirm() }}>
        {pending ? 'Đang lưu…' : notice ? 'Xác nhận lưu thay đổi' : 'Lưu bản nháp'}
      </button>
    </div>}
    {error && <p className="account-feedback account-feedback-error operator-empty-gap" role="alert">{error}</p>}
    {conflict && <button className="button button-secondary" type="button" onClick={refresh}>Tải bản mới</button>}
  </section>
}
