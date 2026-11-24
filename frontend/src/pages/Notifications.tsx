import { Link, useLocation, useParams, useSearchParams } from 'react-router'
import type { NotificationTopic, PersonalNotification } from '../api'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { Empty } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'
import { knownOption, SupportLoadState } from './support-ui'
import './support.css'

const topics: Record<NotificationTopic, { label: string; icon: string }> = {
  BOOKING: { label: 'Thuê xe', icon: 'bike' },
  PARKING: { label: 'Chỗ đỗ', icon: 'parking' },
  CHARGING: { label: 'Sạc xe', icon: 'plug' },
  PAYMENT: { label: 'Thanh toán', icon: 'payment' },
  INCIDENT: { label: 'Sự cố', icon: 'warning' },
}

function serviceHref(value: PersonalNotification['href']) {
  return typeof value === 'string'
    && /^\/user\/(?:bookings\/[\w-]{1,120}|(?:parking|charging)\/reservations\/[\w-]{1,120}|payments(?:\/(?:parking|charging|rental)\/[\w-]{1,120})?|incidents\/[\w-]{1,120})$/.test(value)
    ? value
    : undefined
}

export function Notifications() {
  const [params, setParams] = useSearchParams()
  const topic = knownOption(topics, params.get('topic'))
  const result = useApiData<PersonalNotification[]>(topic ? `/notifications?topic=${topic}` : '/notifications')
  const rows = result.status === 'success' ? result.data : []

  return <>
    <header className="page-heading">
      <h1>Thông báo cá nhân</h1>
      <p>Xem cập nhật về lượt đặt, giao dịch và sự cố của bạn.</p>
    </header>
    <UserNav current="notifications" />
    <div className="support-tools">
      <label>Chủ đề
        <select name="topic" value={topic} onChange={(event) => setParams(event.target.value ? { topic: event.target.value } : {}, { replace: true })}>
          <option value="">Tất cả chủ đề</option>
          {Object.entries(topics).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      {result.status === 'success' && <button className="button button-secondary" type="button" onClick={result.retry}>Làm mới</button>}
    </div>
    <SupportLoadState result={result} loading="Đang tải thông báo…" error="Chưa tải được thông báo." />
    {result.status === 'success' && (rows.length ? (
      <ul className="support-list notification-list" aria-label="Danh sách thông báo">
        {rows.map((notification) => {
          const { icon, label } = topics[notification.topic]
          return <li key={notification.id}>
            <Link className="support-list-link" to={`/user/notifications/${encodeURIComponent(notification.id)}`} state={{ topic }}>
              <span className="hub-card-icon"><Icon name={icon} size={21} /></span>
              <span className="support-list-copy">
                <span className="support-list-meta"><span>{label}</span><time dateTime={notification.createdAt}>{formatBookingTime(notification.createdAt)}</time></span>
                <strong>{notification.title}</strong>
                <span className="support-summary">{notification.summary}</span>
              </span>
              <Icon name="arrow" size={18} />
            </Link>
          </li>
        })}
      </ul>
    ) : <Empty title={topic ? 'Chưa có thông báo về chủ đề này' : 'Bạn chưa có thông báo'} />)}
  </>
}

export function NotificationDetail() {
  const { id = '' } = useParams()
  const { state } = useLocation()
  const result = useApiData<PersonalNotification>(`/notifications/${encodeURIComponent(id)}`)
  const notification = result.status === 'success' ? result.data : undefined
  const topic = notification ? topics[notification.topic] : undefined
  const href = serviceHref(notification?.href)
  const previousTopic = knownOption(topics, typeof state?.topic === 'string' ? state.topic : null)

  return <>
    <Link className="text-link back-link" to={previousTopic ? `/user/notifications?topic=${previousTopic}` : '/user/notifications'}><Icon name="back" size={18} /> Thông báo cá nhân</Link>
    <header className="page-heading">
      <h1>{notification?.title ?? 'Chi tiết thông báo'}</h1>
      {notification && topic && <p className="support-list-meta"><span><Icon name={topic.icon} size={17} /> {topic.label}</span>
        <time dateTime={notification.createdAt}>{formatBookingTime(notification.createdAt)}</time></p>}
    </header>
    <UserNav current="notifications" />
    <SupportLoadState result={result} loading="Đang tải chi tiết thông báo…" error="Chưa tải được chi tiết thông báo." notFound="Không tìm thấy thông báo" />
    {notification && <article className="rental-panel support-reading">
      <p className="support-content">{notification.body}</p>
      {href && <Link to={href} className="button button-primary">Mở dịch vụ liên quan <Icon name="arrow" size={18} /></Link>}
    </article>}
  </>
}
