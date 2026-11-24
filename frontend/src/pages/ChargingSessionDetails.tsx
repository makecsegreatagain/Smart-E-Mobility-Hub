import { formatBookingTime } from '../booking-time'
import { Empty } from '../components/StateMessage'
import type { ChargingSession, SessionStatus } from '../operations-api'
import { useApiData } from '../useApiData'
import { SupportLoadState } from './support-ui'
import './operations.css'

const sessionLabels: Record<SessionStatus, { text: string; tone: string }> = {
  CHARGING: { text: 'Đang sạc', tone: 'occupied' },
  COMPLETED: { text: 'Đã kết thúc sạc', tone: 'available' },
  INTERRUPTED: { text: 'Đã gián đoạn', tone: 'unavailable' },
}
const energyFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 })
const durationFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const powerFormat = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 })

export function ChargingSessionDetails({ session }: { session: ChargingSession }) {
  const { text, tone } = sessionLabels[session.status]
  return <>
    <p><span className={`status-pill status-${tone}`}><span aria-hidden="true" />{text}</span></p>
    <dl className="rental-facts">
      <div><dt>Bắt đầu sạc</dt><dd>{formatBookingTime(session.startedAt)}</dd></div>
      <div><dt>Dừng sạc</dt><dd>{session.endedAt ? formatBookingTime(session.endedAt) : 'Đang tiếp tục'}</dd></div>
      <div><dt>Thời lượng</dt><dd>{durationFormat.format(session.durationMinutes)} phút</dd></div>
      <div><dt>Năng lượng mô phỏng</dt><dd>{energyFormat.format(session.energyKWh)} kWh</dd></div>
      {session.status === 'CHARGING' && <div><dt>Công suất hiện tại</dt><dd>{powerFormat.format(session.currentPowerWatts / 1000)} kW</dd></div>}
      <div><dt>Chỗ đỗ {session.parkingBay.code}</dt><dd>{session.releasedAt ? `Đã xác nhận rời lúc ${formatBookingTime(session.releasedAt)}` : 'Đang giữ cho xe tại điểm sạc'}</dd></div>
    </dl>
  </>
}

export function UserChargingSession({ reservationId }: { reservationId: string }) {
  const result = useApiData<ChargingSession | null>(`/charging/${encodeURIComponent(reservationId)}/session`)
  return <section className="operations-session page-section" aria-labelledby="user-charging-session">
    <div className="rental-card-heading">
      <h2 id="user-charging-session">Phiên sạc mô phỏng</h2>
      <button className="text-link" type="button" onClick={result.retry} disabled={result.status === 'loading'}>Làm mới tiến độ</button>
    </div>
    <SupportLoadState result={result} loading="Đang tải tiến độ phiên sạc…" error="Chưa tải được tiến độ phiên sạc." />
    {result.status === 'success' && (result.data
      ? <ChargingSessionDetails session={result.data} />
      : <Empty title="Chưa bắt đầu phiên sạc" description="Operator sẽ xác nhận kết nối khi xe đã đến điểm sạc." />)}
  </section>
}
