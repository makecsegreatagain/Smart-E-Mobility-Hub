import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Link } from 'react-router'
import { Icon } from '../components/Icon'
import { StatusPill } from '../components/Inventory'
import { Empty } from '../components/StateMessage'
import type { OperatorHub, OperatorOverview, StatusCounts } from '../operator-api'
import { useApiData } from '../useApiData'
import { OperatorNav } from './OperatorNav'
import { Metric, numberFormat, OperatorHeading, SnapshotTime } from './operator-ui'
import { SupportLoadState } from './support-ui'
import './operator.css'

export default function Operator() {
  const result = useApiData<OperatorOverview>('/operator/overview')

  return <>
    <OperatorHeading title="Tổng quan mạng lưới" description="Tình trạng tài nguyên và sự cố theo dữ liệu được lưu tại các Hub."
      actions={<button type="button" className="button button-secondary" onClick={result.retry} disabled={result.status === 'loading'}>Làm mới dữ liệu</button>} />
    <OperatorNav current="network" />
    <SupportLoadState result={result} loading="Đang tải tổng quan mạng lưới…" error="Chưa tải được tổng quan mạng lưới." />
    {result.status === 'success' && <>
      <SnapshotTime value={result.data.asOf} />
      {result.data.hubs.length ? <NetworkSnapshot overview={result.data} /> : <Empty title="Chưa có Hub để tổng hợp" />}
    </>}
  </>
}

function NetworkSnapshot({ overview }: { overview: OperatorOverview }) {
  const { totals, hubs, alerts, lowBatteryThreshold, coverage } = overview
  const { vehicles, parking, charging, incidents, battery } = totals
  return <>
    <dl className="metric-grid" aria-label="Chỉ số toàn mạng">
      <Metric title="Hub trong mạng lưới" icon="pin" value={totals.hubs} />
      <Metric title="Xe điện" icon="bike" value={vehicles.total} detail={`${vehicles.acceptingNew} nhận đặt mới · ${vehicles.reserved} đã giữ · ${vehicles.activeRentals} đang thuê`} />
      <Metric title="Chỗ đỗ" icon="parking" value={parking.total} detail={`${parking.acceptingNew} nhận đặt mới · ${parking.occupied} đang có xe · ${parking.reserved} đã giữ`} />
      <Metric title="Bộ sạc" icon="plug" value={charging.total} detail={`${charging.acceptingNew} nhận đặt mới · ${charging.inUse} đang dùng`} />
      <Metric title="Sự cố chưa giải quyết" icon="warning" value={incidents.open + incidents.inProgress}
        detail={`${incidents.open} mới ghi nhận · ${incidents.inProgress} đang xử lý`} />
      <Metric title={`Xe pin ≤ ${lowBatteryThreshold}%`} icon="battery" value={battery.sampleSize ? `${battery.low} / ${battery.sampleSize}` : '—'}
        detail={battery.average === null ? 'Chưa có mức pin đã ghi' : `Trung bình ${numberFormat.format(battery.average)}% trên ${battery.sampleSize} xe`} />
    </dl>
    {(!coverage.telemetryAvailable || battery.sampleSize < vehicles.total) && <p className="operator-note page-section">
      {battery.sampleSize < vehicles.total && `Thiếu dữ liệu pin của ${vehicles.total - battery.sampleSize} xe. `}
      {!coverage.telemetryAvailable && 'Mức pin và trạng thái lấy từ bản ghi đã lưu. Chưa có dữ liệu cảm biến để xác định độ mới của trạng thái ngoài thực tế.'}
    </p>}
    <ResourceSnapshot totals={totals} />
    <section className="page-section operator-section" aria-labelledby="network-alerts-title">
      <div className="section-heading"><h2 id="network-alerts-title">Cảnh báo vận hành</h2><Link to="/operator/incidents" className="text-link">Quản lý sự cố <Icon name="arrow" size={16} /></Link></div>
      {alerts.length ? <ul className="operator-alerts">
        {alerts.map((alert, index) => (
          <li key={`${alert.hub.id}:${alert.kind}:${index}`}>
            <strong>{alert.hub.name}</strong><p>{alert.message}</p>
            <Link className="text-link" to={alert.href}>Xem chi tiết <Icon name="arrow" size={15} /></Link>
          </li>
        ))}
      </ul> : <Empty title="Chưa có cảnh báo từ dữ liệu hiện có" />}
    </section>
    <section className="page-section operator-section" aria-labelledby="operator-hubs-title">
      <div className="section-heading"><h2 id="operator-hubs-title">Mức sử dụng và dịch vụ theo Hub</h2><Link to="/operator/hubs" className="text-link">Quản lý Hub <Icon name="arrow" size={16} /></Link></div>
      <p className="operator-note">Mỗi tỷ lệ là số tài nguyên đang dùng chia cho tổng tài nguyên cùng loại tại Hub.</p>
      <HubSnapshotTable hubs={hubs} />
    </section>
  </>
}

function ResourceSnapshot({ totals }: { totals: StatusCounts }) {
  const { vehicles, parking, charging } = totals
  const chart = [
    { label: 'Xe điện', available: vehicles.available, reserved: vehicles.reserved, busy: vehicles.inUse, unavailable: vehicles.unavailable },
    { label: 'Chỗ đỗ', available: parking.available, reserved: parking.reserved, busy: parking.occupied, unavailable: parking.unavailable },
    { label: 'Bộ sạc', available: charging.available, reserved: charging.reserved, busy: charging.inUse, unavailable: charging.unavailable },
  ]
  return <section className="operator-chart page-section operator-section" aria-labelledby="resource-snapshot-title">
    <div className="section-heading"><h2 id="resource-snapshot-title">Trạng thái tài nguyên toàn mạng</h2><Link to="/operator/resources" className="text-link">Xem tài nguyên <Icon name="arrow" size={16} /></Link></div>
    <ResponsiveContainer width="100%" height={178} minWidth={0}>
      <BarChart data={chart} layout="vertical" barSize={21} margin={{ right: 16, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#e2ebe4" horizontal={false} />
        <YAxis dataKey="label" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#436154' }} width={66} />
        <XAxis type="number" allowDecimals={false} axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#436154' }} />
        <Tooltip labelStyle={{ color: '#173e31' }} cursor={{ fill: '#f1f6f2' }} />
        <Bar dataKey="available" name="Sẵn sàng" stackId="status" fill="#167555" isAnimationActive={false} />
        <Bar dataKey="reserved" name="Đã giữ" stackId="status" fill="#d69943" isAnimationActive={false} />
        <Bar dataKey="busy" name="Đang dùng" stackId="status" fill="#3f6d99" isAnimationActive={false} />
        <Bar dataKey="unavailable" name="Không khả dụng" stackId="status" fill="#bdc9c3" isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
    <ul className="operator-chart-summary">
      {chart.map((row) => <li key={row.label}><strong>{row.label}</strong> · {row.available} sẵn sàng, {row.reserved} đã giữ, {row.busy} đang dùng, {row.unavailable} không khả dụng</li>)}
    </ul>
  </section>
}

const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 })

function utilization(used: number, total: number) {
  return total ? `${used}/${total} đang dùng (${percent.format(used / total)})` : 'Chưa có tài nguyên'
}

function HubSnapshotTable({ hubs }: { hubs: OperatorHub[] }) {
  return <div className="table-scroll" tabIndex={0} role="region" aria-label="Bảng dịch vụ theo Hub">
    <table className="inventory-table operator-table" aria-labelledby="operator-hubs-title">
      <thead><tr><th scope="col">Hub</th><th scope="col">Thuê xe</th><th scope="col">Chỗ đỗ</th><th scope="col">Sạc</th><th scope="col">Sự cố</th></tr></thead>
      <tbody>{hubs.map((hub) => {
        const { vehicles, parking, charging, incidents } = hub.breakdown
        return <tr key={hub.id}>
          <th scope="row"><Link className="text-link" to={`/operator/hubs/${encodeURIComponent(hub.slug)}`}>{hub.name}</Link></th>
          <td><StatusPill status={hub.rentalStatus} /><small>{utilization(vehicles.inUse, vehicles.total)}</small><small>{vehicles.acceptingNew} nhận đặt mới</small></td>
          <td><StatusPill status={hub.parkingStatus} /><small>{utilization(parking.occupied, parking.total)}</small><small>{parking.acceptingNew} nhận đặt mới</small></td>
          <td><StatusPill status={hub.chargingStatus} /><small>{utilization(charging.inUse, charging.total)}</small><small>{charging.acceptingNew} nhận đặt mới</small></td>
          <td>{incidents.open} mới · {incidents.inProgress} đang xử lý</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}
