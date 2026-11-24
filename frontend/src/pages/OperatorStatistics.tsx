import { useState, type FormEvent } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { HubSummary } from '../api'
import { bookingDateInput, bookingTimestamp, formatBookingTime } from '../booking-time'
import { Empty } from '../components/StateMessage'
import type { StatisticsMetrics, UsageStatistics } from '../operator-api'
import { useApiData } from '../useApiData'
import { OperatorNav } from './OperatorNav'
import { numberFormat, OperatorHeading, SnapshotTime } from './operator-ui'
import { SupportLoadState } from './support-ui'

const metricLabels = {
  vehicleBookings: 'Đặt xe',
  rentalsCompleted: 'Thuê hoàn tất',
  parkingReservations: 'Đặt chỗ đỗ',
  parkingCheckIns: 'Đã vào chỗ đỗ',
  chargingReservations: 'Đặt lịch sạc',
  chargingSessionsStarted: 'Đã bắt đầu sạc',
  rentalMinutes: 'Phút thuê',
  parkingMinutes: 'Phút chiếm chỗ đỗ',
  chargingMinutes: 'Phút phiên sạc',
} satisfies Record<keyof StatisticsMetrics, string>
const chartMetrics = [
  ['vehicleBookings', '#167555'],
  ['rentalsCompleted', '#3f6d99'],
  ['parkingReservations', '#bf882f'],
  ['parkingCheckIns', '#a75546'],
  ['chargingReservations', '#6a789a'],
  ['chargingSessionsStarted', '#685490'],
] as const

function defaultRange() {
  const today = bookingDateInput(Date.now()).slice(0, 10)
  const todayInVietnam = Date.parse(`${today}T00:00:00+07:00`)
  return { startsAt: bookingDateInput(todayInVietnam - 6 * 86_400_000), endsAt: bookingDateInput(todayInVietnam + 86_400_000) }
}

function statisticsPath(hubId: string, range: ReturnType<typeof defaultRange>) {
  const search = new URLSearchParams({ startsAt: bookingTimestamp(range.startsAt) ?? '', endsAt: bookingTimestamp(range.endsAt) ?? '' })
  if (hubId) search.set('hubId', hubId)
  return `/operator/statistics?${search}`
}

export default function OperatorStatistics() {
  const [range, setRange] = useState(defaultRange)
  const [hubId, setHubId] = useState('')
  const [path, setPath] = useState(() => statisticsPath('', defaultRange()))
  const [error, setError] = useState('')
  const hubs = useApiData<HubSummary[]>('/operator/hubs')
  const result = useApiData<UsageStatistics>(path)

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const startsAt = bookingTimestamp(range.startsAt)
    const endsAt = bookingTimestamp(range.endsAt)
    if (!startsAt || !endsAt || Date.parse(endsAt) <= Date.parse(startsAt)) {
      setError('Chọn khoảng giờ hợp lệ. Giờ kết thúc phải sau giờ bắt đầu.')
      return
    }
    setError('')
    const next = statisticsPath(hubId, range)
    if (next === path) result.retry()
    else setPath(next)
  }

  return <>
    <OperatorHeading title="Thống kê sử dụng" description="Đối chiếu lượt đặt và thời gian sử dụng đã ghi nhận theo Hub và kỳ báo cáo." />
    <OperatorNav current="statistics" />
    <SupportLoadState result={hubs} loading="Đang tải danh sách Hub…" error="Chưa tải được danh sách Hub." />
    <form className="operator-filters" noValidate onSubmit={search}>
      <label>Hub
        <select name="hubId" value={hubId} onChange={(event) => setHubId(event.target.value)} disabled={hubs.status !== 'success'}>
          <option value="">Toàn mạng lưới</option>
          {hubs.status === 'success' && hubs.data.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}
        </select>
      </label>
      <label>Giờ bắt đầu<input name="startsAt" type="datetime-local" value={range.startsAt} onChange={(event) => setRange({ ...range, startsAt: event.target.value })} /></label>
      <label>Giờ kết thúc<input name="endsAt" type="datetime-local" value={range.endsAt} onChange={(event) => setRange({ ...range, endsAt: event.target.value })} /></label>
      <button type="submit" className="button button-primary" disabled={result.status === 'loading'}>Xem thống kê</button>
    </form>
    {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
    <p className="operator-note">Dùng giờ Việt Nam (UTC+7). Các mốc đúng giờ kết thúc nằm ngoài kỳ báo cáo.</p>
    <SupportLoadState result={result} loading="Đang tổng hợp thống kê…" error="Chưa tải được thống kê." />
    {result.status === 'success' && <StatisticsReport report={result.data} />}
  </>
}

function StatisticsReport({ report }: { report: UsageStatistics }) {
  const { coverage, period, asOf, totals, hubs } = report
  const data = hubs.map(({ hub, ...values }) => ({ name: hub.name, ...values }))
  return <section className="page-section operator-section" aria-labelledby="operator-report">
    <div className="section-heading"><h2 id="operator-report">Kỳ báo cáo</h2></div>
    <p>{formatBookingTime(period.startsAt)} – {formatBookingTime(period.endsAt)}</p>
    <SnapshotTime value={asOf} />
    {coverage.state === 'PARTIAL' && <p className="account-feedback" role="status">Dữ liệu chỉ bao phủ một phần kỳ đã chọn. Tổng hợp đến {formatBookingTime(coverage.dataThrough)}.</p>}
    {coverage.state === 'NO_DATA' ? <Empty title="Chưa có bản ghi trong kỳ đã chọn"
      description={coverage.earliestRecordAt ? `Bản ghi sớm nhất trong phạm vi này vào ${formatBookingTime(coverage.earliestRecordAt)}.` : 'Hãy chọn Hub hoặc kỳ báo cáo khác.'} /> : <>
      <div className="operator-chart">
        <h3>Lượt đặt và sử dụng theo Hub</h3>
        <ResponsiveContainer width="100%" height={Math.max(245, 78 * hubs.length + 52)} minWidth={0}>
          <BarChart data={data} layout="vertical" margin={{ top: 12, right: 16, bottom: 0, left: 0 }} barSize={10}>
            <CartesianGrid stroke="#e2ebe4" horizontal={false} />
            <XAxis type="number" allowDecimals={false} />
            <YAxis type="category" dataKey="name" width={118} tick={{ fontSize: 11 }} />
            <Tooltip />
            <Legend />
            {chartMetrics.map(([key, color]) => <Bar key={key} name={metricLabels[key]} dataKey={key} fill={color} isAnimationActive={false} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Số liệu thống kê sử dụng">
        <table className="inventory-table operator-table">
          <thead><tr><th scope="col">Hub</th>{Object.values(metricLabels).map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{hubs.map(({ hub, ...values }) => <tr key={hub.id}><th scope="row">{hub.name}</th><MetricCells values={values} /></tr>)}</tbody>
          <tfoot><tr><th scope="row">Tổng</th><MetricCells values={totals} /></tr></tfoot>
        </table>
      </div>
    </>}
    <p className="operator-note">Số lượt đặt theo lúc tạo, lượt thuê hoàn tất theo giờ trả, lượt vào chỗ đỗ theo giờ check-in và phiên sạc theo giờ bắt đầu. Số phút phiên sạc tính đến lúc kết thúc hoặc mốc dữ liệu của kỳ.</p>
    {coverage.chargingSessions === 'NO_DATA' && <p className="operator-note">Chưa có phiên sạc được ghi nhận trong kỳ đã chọn.</p>}
    {coverage.historicalCapacity === 'UNAVAILABLE' && <p className="operator-note">
      Chưa có lịch sử năng lực phục vụ theo kỳ để tính tỷ lệ sử dụng tài nguyên.
    </p>}
  </section>
}

function MetricCells({ values }: { values: StatisticsMetrics }) {
  return <>{(Object.keys(metricLabels) as (keyof StatisticsMetrics)[]).map((metric) => <td key={metric}>{numberFormat.format(values[metric])}</td>)}</>
}
