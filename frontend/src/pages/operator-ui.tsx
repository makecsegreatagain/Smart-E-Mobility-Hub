import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { ServiceStatus } from '../api'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { Empty } from '../components/StateMessage'
import type { Commitment, HubService, ResourceKind, ResourceStatus } from '../operator-api'
import './operator.css'

export const serviceLabels: Record<HubService, string> = { RENTAL: 'Thuê xe', PARKING: 'Chỗ đỗ', CHARGING: 'Sạc xe' }
export const serviceStatuses: Record<ServiceStatus, string> = { AVAILABLE: 'Khả dụng', RESTRICTED: 'Hạn chế', SUSPENDED: 'Tạm ngưng' }
export const resourceKinds: Record<ResourceKind, string> = { VEHICLE: 'Xe điện', PARKING_BAY: 'Chỗ đỗ', CHARGER: 'Bộ sạc' }
export const resourceStatuses: Record<ResourceStatus, string> = {
  AVAILABLE: 'Khả dụng', RESERVED: 'Đã giữ chỗ', IN_USE: 'Đang dùng', OCCUPIED: 'Đang có xe', UNAVAILABLE: 'Không khả dụng',
}
export const numberFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
export const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const snapshotTime = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'medium' })

const commitmentStatuses: Record<string, string> = {
  CONFIRMED: 'Đã xác nhận', ACTIVE: 'Đang thuê', CHECKED_IN: 'Đã vào chỗ đỗ', COMPLETED: 'Đã hoàn tất',
  CANCELLED: 'Đã hủy', EXPIRED: 'Hết hạn', NO_SHOW: 'Vắng mặt', ENDED: 'Đã kết thúc',
}

export function OperatorHeading({ title, description, back, actions }: {
  title: string; description?: string; back?: { to: string; label: string }; actions?: ReactNode
}) {
  return <>
    {back && <Link to={back.to} className="text-link back-link"><Icon name="back" size={18} /> {back.label}</Link>}
    <header className="page-heading">
      <h1>{title}</h1>
      {description && <p>{description}</p>}
      {actions && <div className="operator-actions">{actions}</div>}
    </header>
  </>
}

export function SnapshotTime({ value }: { value: string }) {
  return <p className="operator-asof"><Icon name="clock" size={16} /> Dữ liệu truy vấn lúc <time dateTime={value}>{snapshotTime.format(new Date(value))}</time></p>
}

export function Commitments({ entries, empty = 'Chưa có lượt liên quan' }: { entries: Commitment[]; empty?: string }) {
  if (!entries.length) return <Empty title={empty} />
  return <ul className="operator-compact-list">{entries.map((item) => (
    <li key={`${item.kind}:${item.id}`}>
      <div><strong>{item.resourceLabel}</strong><p>{item.kind === 'BOOKING' ? 'Thuê xe' : serviceLabels[item.kind]} · {commitmentStatuses[item.status] ?? item.status}</p></div>
      <p>Mã lượt <strong>{item.id}</strong></p>
      <p>Lịch đặt · <time dateTime={item.startsAt}>{formatBookingTime(item.startsAt)}</time> – <time dateTime={item.endsAt}>{formatBookingTime(item.endsAt)}</time></p>
      {item.activityStartedAt && <p>Sử dụng thực tế · <time dateTime={item.activityStartedAt}>{formatBookingTime(item.activityStartedAt)}</time>
        {item.activityEndedAt ? <> – <time dateTime={item.activityEndedAt}>{formatBookingTime(item.activityEndedAt)}</time></> : ' · Chưa ghi nhận kết thúc'}</p>}
    </li>
  ))}</ul>
}

export function Metric({ title, value, icon, detail }: { title: string; value: ReactNode; icon: string; detail?: ReactNode }) {
  return <div className="metric operator-metric">
    <dt><span className="metric-icon"><Icon name={icon} size={19} /></span>{title}</dt><dd>{value}</dd>
    {detail && <dd className="operator-metric-detail">{detail}</dd>}
  </div>
}
