import { lazy, Suspense, useMemo } from 'react'
import { formatBookingTime } from '../booking-time'
import { Loading } from '../components/StateMessage'
import type { Resources, ScenarioHub, ScenarioSnapshot, Transit } from '../scenario-api'

export const ScenarioMap = lazy(() => import('../components/MobilityMap'))

const statusLabels = { AVAILABLE: 'Mở', RESTRICTED: 'Hạn chế', SUSPENDED: 'Tạm dừng' } as const

export const vehicleLabels = { ELECTRIC_BICYCLE: 'Xe đạp điện', ELECTRIC_MOTORCYCLE: 'Xe máy điện' } as const

export function scenarioTime(at: number) {
  return formatBookingTime(new Date(at).toISOString())
}

export function hubStatus(hub: ScenarioHub) {
  return `Thuê ${statusLabels[hub.rentalStatus]} · Đỗ ${statusLabels[hub.parkingStatus]} · Sạc ${statusLabels[hub.chargingStatus]}`
}

export function useScenarioHubs(hubs: ScenarioHub[]) {
  return useMemo(() => new Map(hubs.map((hub) => [hub.id, hub])), [hubs])
}

export function useMapHubs(hubs: ScenarioHub[]) {
  return useMemo(() => hubs.map((hub) => ({ ...hub, slug: hub.id })), [hubs])
}

export function hubDetails(rows: Resources[], hubs: Map<string, ScenarioHub>) {
  return Object.fromEntries(rows.map((row) => [row.hubId, [
    `${row.totalVehicles} xe · ${row.availableVehicles} khả dụng · ${row.reservedVehicles} giữ chỗ`,
    `Đỗ ${row.parkingOccupied}/${row.parkingCapacity} · Sạc ${row.chargingOccupied}/${row.chargingCapacity}`,
    hubs.has(row.hubId) ? hubStatus(hubs.get(row.hubId)!) : '',
  ]]))
}

export function ResourcesTable({ rows, hubs }: { rows: Resources[]; hubs: Map<string, ScenarioHub> }) {
  if (!rows.length) return <p className="operator-note">Chưa có dữ liệu Hub.</p>
  return <div className="scenario-table-scroll" tabIndex={0} role="region" aria-label="Bảng tài nguyên Hub">
    <table className="scenario-table">
      <thead><tr><th>Hub</th><th>Tổng xe</th><th>Khả dụng</th><th>Giữ chỗ</th><th>Đang đỗ</th><th>Đang sạc</th><th>Dịch vụ</th></tr></thead>
      <tbody>{rows.map((row) => {
        const hub = hubs.get(row.hubId)
        return <tr key={row.hubId} data-hub={row.hubId}>
          <th scope="row">{hub?.name ?? row.hubId}</th><td>{row.totalVehicles}</td><td>{row.availableVehicles}</td><td>{row.reservedVehicles}</td>
          <td>{row.parkingOccupied}/{row.parkingCapacity}</td><td>{row.chargingOccupied}/{row.chargingCapacity}</td><td>{hub && hubStatus(hub)}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

export function SnapshotOverview({ snapshot }: { snapshot: ScenarioSnapshot }) {
  const hubs = useScenarioHubs(snapshot.hubs)
  const mapHubs = useMapHubs(snapshot.hubs)
  return <>
    <dl className="scenario-counters" aria-label="Tổng quan snapshot">
      <div><dt>Hub</dt><dd>{snapshot.counts.hubs}</dd></div>
      <div><dt>Xe trong dữ liệu</dt><dd>{snapshot.counts.vehicles}</dd></div>
      <div><dt>Đang di chuyển</dt><dd>{snapshot.resources.inTransit.length}</dd></div>
      <div><dt>Cam kết thuê</dt><dd>{snapshot.counts.bookingCommitments}</dd></div>
      <div><dt>Cam kết đỗ / sạc</dt><dd>{snapshot.commitments.parking} / {snapshot.commitments.charging}</dd></div>
    </dl>
    <Suspense fallback={<Loading message="Đang khởi tạo bản đồ…" />}>
      <ScenarioMap hubs={mapHubs} hubDetails={hubDetails(snapshot.resources.hubs, hubs)} />
    </Suspense>
    <details className="scenario-details" open>
      <summary>Tài nguyên ở từng Hub</summary>
      <ResourcesTable rows={snapshot.resources.hubs} hubs={hubs} />
    </details>
    {snapshot.resources.inTransit.length > 0 && <details className="scenario-details">
      <summary>Xe đang di chuyển khi chụp snapshot</summary>
      <ul>{snapshot.resources.inTransit.map((trip: Transit) => <li key={trip.vehicleId}>
        {snapshot.vehicles.find(({ id }) => id === trip.vehicleId)?.code ?? trip.vehicleId} · {hubs.get(trip.pickupHubId)?.name} → {hubs.get(trip.returnHubId)?.name}
        {' · '}{trip.arrivesAt === null ? 'Chưa có giờ đến' : `Dự kiến ${scenarioTime(trip.arrivesAt)}`}
      </li>)}</ul>
    </details>}
  </>
}
