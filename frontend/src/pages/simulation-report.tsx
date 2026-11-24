import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatBookingTime } from '../booking-time'
import { Empty } from '../components/StateMessage'
import type { SimulationChange, SimulationHubImpact, SimulationMetrics, SimulationResult } from '../simulation-api'

type MetricKey = keyof SimulationMetrics
type Unit = 'count' | 'percent' | 'minutes' | 'energy'

const metricInfo = {
  totalDemand: { label: 'Tổng nhu cầu', unit: 'count' },
  servedRequests: { label: 'Lượt phục vụ', unit: 'count' },
  unservedRequests: { label: 'Lượt chưa phục vụ', unit: 'count' },
  successRate: { label: 'Tỷ lệ phục vụ', unit: 'percent' },
  averageTravelMinutes: { label: 'Thời gian di chuyển trung bình', unit: 'minutes' },
  vehicleUtilizationPercent: { label: 'Mức sử dụng xe', unit: 'percent' },
  parkingUtilizationPercent: { label: 'Mức sử dụng chỗ đỗ', unit: 'percent' },
  chargerUtilizationPercent: { label: 'Mức sử dụng bộ sạc', unit: 'percent' },
  estimatedChargingEnergyKWh: { label: 'Năng lượng sạc ước tính', unit: 'energy' },
  chargingRequests: { label: 'Yêu cầu sạc được xét', unit: 'count' },
  chargingUnallocated: { label: 'Yêu cầu chưa có công suất', unit: 'count' },
  chargingLimited: { label: 'Yêu cầu bị giới hạn công suất', unit: 'count' },
} as const satisfies Record<MetricKey, { label: string; unit: Unit }>

const numbers = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 })
const signed = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2, signDisplay: 'exceptZero' })
const hour = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
const primaryMetrics: MetricKey[] = ['totalDemand', 'servedRequests', 'successRate', 'estimatedChargingEnergyKWh']
const bars = [
  { key: 'totalDemand', name: 'Nhu cầu' },
  { key: 'servedRequests', name: 'Đã phục vụ' },
  { key: 'unservedRequests', name: 'Chưa phục vụ' },
] as const

const shortageLabels = {
  SERVICE_UNAVAILABLE: 'Dịch vụ không tiếp nhận',
  NO_VEHICLE: 'Thiếu xe khả dụng',
  LOW_BATTERY: 'Pin không đủ',
  NO_PARKING: 'Thiếu chỗ đỗ đích',
} as const

const directionByMetric: Partial<Record<MetricKey, 1 | -1>> = {
  servedRequests: 1,
  unservedRequests: -1,
  successRate: 1,
  averageTravelMinutes: -1,
  chargingUnallocated: -1,
  chargingLimited: -1,
}

function value(value: number | null, unit: Unit) {
  if (value === null) return '—'
  const suffix = unit === 'percent' ? '%' : unit === 'minutes' ? ' phút' : unit === 'energy' ? ' kWh' : ''
  return `${numbers.format(value)}${suffix}`
}

function absolute(change: SimulationChange, unit: Unit) {
  if (unit === 'percent') return change.percentagePoints === null ? '—' : `${signed.format(change.percentagePoints)} điểm %`
  if (change.absolute === null) return '—'
  const suffix = unit === 'minutes' ? ' phút' : unit === 'energy' ? ' kWh' : ''
  return `${signed.format(change.absolute)}${suffix}`
}

function relative(change: SimulationChange) {
  return change.relativePercent === null ? '—' : `${signed.format(change.relativePercent)}%`
}

function DeltaBadge({ metric, change }: { metric: MetricKey; change: SimulationChange }) {
  if (change.absolute === null) return <span className="simulation-delta">Chưa có cơ sở so sánh</span>
  if (change.absolute === 0) return <span className="simulation-delta">Không đổi</span>
  const beneficialWhen = directionByMetric[metric]
  const tone = beneficialWhen ? (change.absolute * beneficialWhen > 0 ? ' simulation-delta-good' : ' simulation-delta-bad') : ''
  return <span className={`simulation-delta${tone}`}>{absolute(change, metricInfo[metric].unit)}</span>
}

export function SimulationModelNotes({ assumptions, limitations }: { assumptions: string[]; limitations: string[] }) {
  return <section className="rental-panel operator-panel simulation-model" aria-labelledby="simulation-model">
    <h2 id="simulation-model">Giả định và giới hạn mô hình</h2>
    <div className="simulation-model-grid">
      <div><h3>Giả định</h3><ul>{assumptions.map((item) => <li key={item}>{item}</li>)}</ul></div>
      <div><h3>Phạm vi mô phỏng</h3><ul>{limitations.map((item) => <li key={item}>{item}</li>)}</ul></div>
    </div>
  </section>
}

function ComparisonTable({ baseline, scenario, changes }: Pick<SimulationResult, 'baseline' | 'scenario' | 'changes'>) {
  return <>
    <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng chỉ số Baseline và Scenario">
      <table className="inventory-table operator-table simulation-metrics-table">
        <thead><tr><th scope="col">Chỉ số</th><th scope="col">Baseline</th><th scope="col">Scenario</th>
          <th scope="col">Chênh lệch tuyệt đối</th><th scope="col">Thay đổi tương đối</th></tr></thead>
        <tbody>{(Object.keys(metricInfo) as MetricKey[]).map((key) => {
          const { label, unit } = metricInfo[key]
          return <tr key={key}>
            <th scope="row">{label}</th><td>{value(baseline[key], unit)}</td><td>{value(scenario[key], unit)}</td>
            <td>{absolute(changes[key], unit)}</td><td>{relative(changes[key])}</td>
          </tr>
        })}</tbody>
      </table>
    </div>
    <p className="operator-note">Tỷ lệ phục vụ = lượt phục vụ / tổng nhu cầu. Mức sử dụng dựa trên thời gian bận so với tổng thời gian tài nguyên trong kỳ. Chênh lệch tỷ lệ dùng điểm phần trăm. Thay đổi tương đối cần giá trị Baseline khác 0. Dấu — cho biết thiếu mẫu số hoặc dữ liệu phù hợp.</p>
  </>
}

function DemandCharts({ baseline, scenario, timeline }: Pick<SimulationResult, 'baseline' | 'scenario' | 'timeline'>) {
  const metrics = bars.map(({ key, name }) => ({ name, baseline: baseline[key], scenario: scenario[key] }))
  const hourly = timeline.map((row) => ({
    time: row.at,
    baseline: row.baseline.servedRequests,
    scenario: row.scenario.servedRequests,
  }))
  const showPattern = hourly.length > 0 && timeline.some(({ baseline, scenario }) => baseline.totalDemand || scenario.totalDemand)
  return <div className="simulation-chart-grid">
    <figure className="rental-panel operator-panel simulation-figure" aria-label="Biểu đồ số lượt thuê">
      <figcaption>Số lượt thuê trong kỳ</figcaption>
      <ResponsiveContainer width="100%" height={250} minWidth={0}>
        <BarChart data={metrics} margin={{ top: 12, right: 12, left: -22, bottom: 5 }} barSize={20}>
          <CartesianGrid vertical={false} stroke="#e4ece6" />
          <XAxis dataKey="name" tickLine={false} tick={{ fontSize: 11 }} />
          <YAxis allowDecimals={false} tickLine={false} tick={{ fontSize: 11 }} />
          <Tooltip />
          <Legend />
          <Bar dataKey="baseline" name="Baseline" fill="#789287" radius={[3, 3, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="scenario" name="Scenario" fill="#126847" radius={[3, 3, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
    <figure className="rental-panel operator-panel simulation-figure" aria-label="Biểu đồ lượt phục vụ theo thời gian">
      <figcaption>Lượt phục vụ theo giờ</figcaption>
      {showPattern ? <ResponsiveContainer width="100%" height={250} minWidth={0}>
        <LineChart data={hourly} margin={{ top: 12, right: 12, left: -22, bottom: 5 }}>
          <CartesianGrid vertical={false} stroke="#e4ece6" />
          <XAxis dataKey="time" tickFormatter={(point: string) => hour.format(new Date(point))} minTickGap={39} tick={{ fontSize: 10 }} />
          <YAxis allowDecimals={false} tickLine={false} tick={{ fontSize: 11 }} />
          <Tooltip labelFormatter={(point) => formatBookingTime(String(point))} />
          <Legend />
          <Line dataKey="baseline" name="Baseline" type="linear" stroke="#789287" dot={false} strokeWidth={2} isAnimationActive={false} />
          <Line dataKey="scenario" name="Scenario" type="linear" stroke="#126847" dot={false} strokeWidth={2} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer> : <Empty title="Chưa có nhu cầu thuê xe trong kỳ" description="Kết quả sạc và sử dụng tài nguyên vẫn được hiển thị nếu có dữ liệu." />}
    </figure>
  </div>
}

function HubShortages({ hub }: { hub: SimulationHubImpact }) {
  const shortages = (Object.keys(shortageLabels) as (keyof typeof shortageLabels)[])
    .filter((key) => hub.baselineShortages[key] || hub.scenarioShortages[key])
  return shortages.length ? <ul className="simulation-shortages">
    {shortages.map((key) => <li key={key}>{shortageLabels[key]} <strong>{hub.baselineShortages[key] ?? 0} → {hub.scenarioShortages[key] ?? 0}</strong></li>)}
  </ul> : <p className="operator-note">Không ghi nhận lượt bị từ chối tại Hub này.</p>
}

function HubImpacts({ hubs }: { hubs: SimulationHubImpact[] }) {
  if (!hubs.length) return <Empty title="Chưa có Hub để so sánh" />
  return <div className="simulation-hub-grid">
    {hubs.map((hub) => {
      const { baseline, scenario, resources } = hub
      return <article key={hub.hubId} className="rental-panel operator-panel simulation-hub">
        <header><h3>{hub.name}</h3><DeltaBadge metric="successRate" change={hub.changes.successRate} /></header>
        <dl className="simulation-hub-values">
          <div><dt>Phục vụ / nhu cầu</dt><dd>{baseline.servedRequests}/{baseline.totalDemand} → {scenario.servedRequests}/{scenario.totalDemand}</dd></div>
          <div><dt>Tỷ lệ phục vụ</dt><dd>{value(baseline.successRate, 'percent')} → {value(scenario.successRate, 'percent')}</dd></div>
        </dl>
        <details>
          <summary>Tài nguyên và nút thắt</summary>
          <dl className="simulation-hub-values">
            <div><dt>Xe khả dụng</dt><dd>{resources.baseline.availableVehicles} → {resources.scenario.availableVehicles}</dd></div>
            <div><dt>Chỗ đỗ trống</dt><dd>{resources.baseline.freeBays} → {resources.scenario.freeBays}</dd></div>
            <div><dt>Công suất đỉnh</dt><dd>{numbers.format(resources.baseline.peakChargingWatts / 1000)} → {numbers.format(resources.scenario.peakChargingWatts / 1000)} kW</dd></div>
            <div><dt>Giới hạn tổng Hub</dt><dd>{numbers.format(resources.baseline.hubMaxWatts / 1000)} → {numbers.format(resources.scenario.hubMaxWatts / 1000)} kW</dd></div>
          </dl>
          <HubShortages hub={hub} />
        </details>
      </article>
    })}
  </div>
}

export function SimulationReport({ result, stale }: { result: SimulationResult; stale: boolean }) {
  const source = result.demand.kind === 'HISTORICAL' ? 'Hồ sơ nhu cầu từ booking đã ghi' : 'Nhu cầu tổng hợp theo seed'
  const hubNames = new Map(result.hubs.map((hub) => [hub.hubId, hub.name]))
  return <section className="simulation-report page-section" aria-labelledby="simulation-report">
    <header className="simulation-section-title">
      <h2 id="simulation-report">So sánh Baseline và Scenario</h2>
      <p>{formatBookingTime(result.period.startsAt)} – {formatBookingTime(result.period.endsAt)} · Seed {result.seed}</p>
    </header>
    {stale && <p className="account-feedback simulation-stale" role="status">Kết quả bên dưới dùng cấu hình lần chạy trước. Chạy lại để xem thay đổi vừa nhập.</p>}
    <div className="simulation-data-source">
      <strong>{source}</strong>
      <span>{result.demand.historicalSamples} mẫu lịch sử hợp lệ · {result.demand.baselineEvents} lượt Baseline · {result.demand.scenarioEvents} lượt Scenario</span>
      <span>Hai lượt chạy dùng snapshot lúc {formatBookingTime(result.snapshot.capturedAt)}.</span>
    </div>
    {result.warnings.length > 0 && <ul className="operator-compact-list">
      {result.warnings.map((warning) => <li key={warning}>{warning}</li>)}
    </ul>}
    <div className="simulation-kpi-grid">
      {primaryMetrics.map((key) => <article className="rental-panel operator-panel simulation-kpi" key={key}>
        <h3>{metricInfo[key].label}</h3>
        <div className="simulation-kpi-main"><strong>{value(result.scenario[key], metricInfo[key].unit)}</strong><DeltaBadge metric={key} change={result.changes[key]} /></div>
        <p>Baseline {value(result.baseline[key], metricInfo[key].unit)}</p>
      </article>)}
    </div>
    <DemandCharts baseline={result.baseline} scenario={result.scenario} timeline={result.timeline} />
    <section aria-labelledby="simulation-metrics" className="simulation-subsection">
      <h3 id="simulation-metrics">Bảng chỉ số</h3>
      <ComparisonTable baseline={result.baseline} scenario={result.scenario} changes={result.changes} />
    </section>
    <section aria-labelledby="simulation-hubs" className="simulation-subsection">
      <h3 id="simulation-hubs">Tác động theo Hub</h3>
      <p className="operator-note">Giá trị bên trái là Baseline, bên phải là Scenario.</p>
      <HubImpacts hubs={result.hubs} />
    </section>
    <section aria-labelledby="simulation-recommendations" className="simulation-subsection">
      <h3 id="simulation-recommendations">Khuyến nghị</h3>
      {result.recommendations.length ? <ul className="operator-alerts simulation-recommendations">
        {result.recommendations.map(({ hubId, title, reason }) => <li key={`${hubId ?? 'network'}:${title}`}>
          {hubId && <span className="operator-note">{hubNames.get(hubId) ?? hubId}</span>}
          <h4>{title}</h4><p>{reason}</p>
        </li>)}
      </ul> : <Empty title="Chưa có khuyến nghị từ các chỉ số của lượt chạy" />}
    </section>
    <SimulationModelNotes assumptions={result.assumptions} limitations={result.limitations} />
  </section>
}
