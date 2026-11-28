import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Loading } from '../components/StateMessage'
import type { ScenarioEvent, ScenarioResult, ScenarioSnapshot, SimulatedTransferOutcome } from '../scenario-api'
import { lastEventAt, replayThrough, tripProgress } from '../scenario-playback'
import { ManualTransferForm, type TransferPrefill } from './ManualTransferForm'
import { hubDetails, ResourcesTable, ScenarioMap, scenarioTime, useMapHubs, useScenarioHubs, vehicleLabels } from './scenario-view'

const eventLabels = {
  TRIP_REQUEST: 'Yêu cầu thuê', TRIP_DEPARTURE: 'Xe rời Hub', TRIP_ARRIVAL: 'Xe đến Hub',
  VEHICLE_UNAVAILABLE: 'Không điều phối được xe', NO_AVAILABLE_VEHICLE: 'Thiếu xe', NO_PARKING_CAPACITY: 'Thiếu chỗ đỗ',
  CHARGER_CAPACITY_CONFLICT: 'Xung đột sạc', TRANSFER_DEPARTURE: 'Xuất phát điều chuyển', TRANSFER_ARRIVAL: 'Điều chuyển đến',
  FACILITY_START: 'Bắt đầu dùng chỗ đỗ / sạc', FACILITY_END: 'Trả chỗ đỗ / sạc', SIMULATION_END: 'Kết thúc kỳ',
} satisfies Record<ScenarioEvent['type'], string>
const eventOutcomes = { RECORDED: 'Đã ghi nhận', REJECTED: 'Từ chối', WAITING: 'Chờ chỗ đỗ' } as const
const transferStatuses: Record<SimulatedTransferOutcome['status'], string> = {
  NOT_STARTED: 'Chưa xuất phát', IN_TRANSIT: 'Đang đi khi hết kỳ', ARRIVED: 'Đã đến',
  WAITING: 'Chờ chỗ đỗ', REJECTED: 'Bị từ chối',
}
const clock = new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 })

export function ScenarioPlayback({ snapshot, run, outdated }: { snapshot: ScenarioSnapshot; run: ScenarioResult; outdated: boolean }) {
  const { startsAt, endsAt } = run.period
  const [at, setAt] = useState(startsAt)
  const atRef = useRef(startsAt)
  const [start, setStart] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [selected, setSelected] = useState<number | null>(null)
  const [warningsOnly, setWarningsOnly] = useState(false)
  const index = selected ?? (start ? -1 : lastEventAt(run.events, at))
  const frame = useMemo(() => replayThrough(run, index), [run, index])
  const hubs = useScenarioHubs(snapshot.hubs)
  const mapHubs = useMapHubs(snapshot.hubs)
  const details = useMemo(() => hubDetails(frame.hubs, hubs), [frame.hubs, hubs])
  const vehicles = useMemo(() => new Map(snapshot.vehicles.map(({ id, code }) => [id, code])), [snapshot.vehicles])
  const event = selected === null ? undefined : run.events[selected]
  const names = (id?: string) => id ? (hubs.get(id)?.name ?? id) : '—'

  useEffect(() => {
    if (!playing || outdated) return
    let frameId: number
    let previous = performance.now()
    function tick(now: number) {
      const next = Math.min(endsAt, atRef.current + (now - previous) * 60 * speed)
      previous = now
      atRef.current = next
      setAt(next)
      if (next >= endsAt) setPlaying(false)
      else frameId = window.requestAnimationFrame(tick)
    }
    frameId = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frameId)
  }, [playing, outdated, speed, endsAt])

  function seek(time: number, exact?: number, initial = false) {
    setPlaying(false)
    setSelected(exact ?? null)
    setStart(initial)
    atRef.current = time
    setAt(time)
  }

  function play() {
    if (playing) { setPlaying(false); return }
    if (atRef.current >= endsAt) seek(startsAt)
    setStart(false)
    setSelected(null)
    setPlaying(true)
  }

  const highlightedHubs = new Set<string>()
  const liveTrips = frame.inTransit.flatMap((trip) => {
    const from = hubs.get(trip.pickupHubId)
    const to = hubs.get(trip.returnHubId)
    if (!from || !to) return []
    highlightedHubs.add(trip.pickupHubId)
    highlightedHubs.add(trip.returnHubId)
    const progress = tripProgress(trip.departedAt, trip.arrivesAt, at)
    const label = `${vehicles.get(trip.vehicleId) ?? trip.vehicleId} · ${progress === null ? 'Chưa rõ giờ đến' : percent.format(progress)}`
    return [{ id: trip.id, from, to, progress, label, transfer: trip.kind === 'TRANSFER', highlighted: event?.vehicleId === trip.vehicleId }]
  })
  if (event) {
    for (const id of [event.hubId, event.pickupHubId, event.returnHubId]) if (id) highlightedHubs.add(id)
    const from = event.pickupHubId && hubs.get(event.pickupHubId)
    const to = event.returnHubId && hubs.get(event.returnHubId)
    if (from && to && !liveTrips.some((trip) => trip.highlighted)) liveTrips.push({
      id: `event-${event.sequence}`, from, to, progress: event.arrivalVehicleId ? 1 : null,
      label: event.vehicleId ? (vehicles.get(event.vehicleId) ?? event.vehicleId) : eventLabels[event.type],
      transfer: event.type.startsWith('TRANSFER'), highlighted: true,
    })
  }
  const visible = run.events.filter((event) => !warningsOnly || event.severity === 'WARNING')
  return <section id="playback" className="rental-panel operator-panel scenario-panel" aria-labelledby="scenario-playback-heading">
    <header className="scenario-heading"><div><h2 id="scenario-playback-heading">Phát lại mô phỏng</h2>
      <p className="operator-note">Phiên bản <code>{run.version}</code> · Seed {run.seed} · {scenarioTime(startsAt)} – {scenarioTime(endsAt)}</p></div>
      {outdated && <span className="scenario-chip scenario-warning">Kết quả của bản trước</span>}
    </header>
    <Suspense fallback={<Loading message="Đang khởi tạo bản đồ…" />}>
      <ScenarioMap hubs={mapHubs} playback liveTrips={liveTrips} highlightedHubs={[...highlightedHubs]} hubDetails={details} />
    </Suspense>
    <div className="scenario-deck" aria-label="Điều khiển phát lại">
      <div className="scenario-actions">
        <button type="button" className="button button-primary" onClick={play} disabled={outdated}>{playing ? 'Tạm dừng' : at >= endsAt ? 'Phát lại' : at === startsAt ? 'Phát' : 'Tiếp tục'}</button>
        <button type="button" className="button button-secondary" onClick={() => seek(startsAt, undefined, true)}>Về đầu</button>
        <button type="button" className="button button-secondary" onClick={() => seek(endsAt)}>Đến cuối</button>
        <label className="scenario-speed">Tốc độ<select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
          <option value={1}>1×</option><option value={2}>2×</option><option value={8}>8×</option><option value={24}>24×</option></select></label>
      </div>
      <label className="scenario-scrub">Thời điểm phát lại <output>{clock.format(at)}</output>
        <input type="range" min={0} max={endsAt - startsAt} step={1} value={Math.floor(at - startsAt)} aria-valuetext={clock.format(at)}
          onChange={(event) => seek(startsAt + Number(event.target.value))} />
      </label>
      <p className="operator-note">{frame.inTransit.length} xe đang di chuyển · {index + 1}/{run.events.length} sự kiện đã diễn ra</p>
    </div>
    {frame.inTransit.length > 0 && <details className="scenario-details"><summary>Xe đang di chuyển</summary><ul>
      {frame.inTransit.map((trip) => {
        const progress = tripProgress(trip.departedAt, trip.arrivesAt, at)
        return <li key={trip.vehicleId}>{vehicles.get(trip.vehicleId) ?? trip.vehicleId} · {names(trip.pickupHubId)} → {names(trip.returnHubId)}
          {' · '}{progress === null ? 'Chưa rõ giờ đến' : progress === 1 ? 'Đến điểm trả, đang chờ' : percent.format(progress)}</li>
      })}
    </ul></details>}
    <details className="scenario-details" open><summary>Tài nguyên tại thời điểm phát lại</summary><ResourcesTable rows={frame.hubs} hubs={hubs} /></details>
    <div className="scenario-heading"><h3>Nhật ký sự kiện</h3><label className="scenario-check"><input type="checkbox" checked={warningsOnly} onChange={(event) => setWarningsOnly(event.target.checked)} /> Chỉ hiện sự cố</label></div>
    {event && <aside className="scenario-event-detail" aria-label="Chi tiết sự kiện">
      <strong>{clock.format(event.at)} · {eventLabels[event.type]} · {eventOutcomes[event.result]}</strong>
      <p>{event.description}</p>
      <p>{event.pickupHubId && event.returnHubId ? `${names(event.pickupHubId)} → ${names(event.returnHubId)}` : names(event.hubId)}
        {event.vehicleId && ` · Xe ${vehicles.get(event.vehicleId) ?? event.vehicleId}`}{event.demandId && ` · ${event.demandId}`}</p>
    </aside>}
    {visible.length ? <div className="scenario-table-scroll scenario-table-tall" tabIndex={0} role="region" aria-label="Nhật ký sự kiện mô phỏng">
      <table className="scenario-table">
        <thead><tr><th>Thời điểm</th><th>Sự kiện</th><th>Hub</th><th>Nhu cầu / Xe</th><th>Mức độ</th><th>Kết quả</th></tr></thead>
        <tbody>{visible.map((row) => <tr key={row.sequence} className={index === row.sequence ? 'scenario-event-active' : undefined}>
          <td>{clock.format(row.at)}</td><th scope="row"><button type="button" className="text-link" onClick={() => seek(row.at, row.sequence)}
            aria-pressed={event?.sequence === row.sequence}>{eventLabels[row.type]}</button><small>{row.description}</small></th>
          <td>{names(row.hubId)}</td><td>{row.demandId ?? '—'}{row.vehicleId && <small>{vehicles.get(row.vehicleId) ?? row.vehicleId}</small>}</td>
          <td className={row.severity === 'WARNING' ? 'scenario-warning' : ''}>{row.severity === 'WARNING' ? 'Cảnh báo' : 'Thông tin'}</td><td>{eventOutcomes[row.result]}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="operator-note">Kỳ mô phỏng chưa có sự cố.</p>}
  </section>
}

export function ScenarioReport({ snapshot, run, outdated }: { snapshot: ScenarioSnapshot; run: ScenarioResult; outdated: boolean }) {
  const hubs = useScenarioHubs(snapshot.hubs)
  const { totals, recommendations, transferOutcomes = [] } = run
  const [proposal, setProposal] = useState<{ key: string; version?: string; prefill?: TransferPrefill } | null>(null)
  const proposalSection = useRef<HTMLDivElement>(null)
  const vehicles = useMemo(() => new Map(snapshot.vehicles.map(({ id, code }) => [id, code])), [snapshot.vehicles])
  const vehicleDetails = (ids: string[]) => ids.map((id) => ({ id, code: vehicles.get(id) ?? id }))

  useEffect(() => {
    if (!proposal) return
    proposalSection.current?.focus({ preventScroll: true })
    proposalSection.current?.scrollIntoView({ block: 'nearest' })
  }, [proposal])

  function useRecommendation(row: (typeof recommendations.items)[number], key: string) {
    setProposal({ key: `${run.version}-${key}`, version: run.version, prefill: {
      sourceId: row.sourceHubId, destinationId: row.destinationHubId, vehicles: vehicleDetails(row.vehicleIds), plannedAt: row.departAt,
    } })
  }

  function useSimulatedTransfer(row: SimulatedTransferOutcome) {
    setProposal({ key: `${run.version}-${row.id}`, version: run.version, prefill: {
      sourceId: row.pickupHubId, destinationId: row.returnHubId, vehicles: vehicleDetails([row.vehicleId]), plannedAt: row.at,
    } })
  }
  return <section id="results" className="rental-panel operator-panel scenario-panel" aria-labelledby="scenario-results-heading">
    <header className="scenario-heading"><div><h2 id="scenario-results-heading">Kết quả và điều chuyển</h2>
      <p className="operator-note">Tỷ lệ phục vụ tính theo chuyến thuê đã đến Hub đích trong kỳ.</p></div>
      {outdated && <span className="scenario-chip scenario-warning">Cần chạy lại</span>}
    </header>
    <dl className="scenario-counters" aria-label="Kết quả tổng thể">
      <div><dt>Nhu cầu</dt><dd>{totals.demands}</dd><small>{totals.existing} thật · {totals.generated} tự sinh · {totals.manual} nhập tay</small></div>
      <div><dt>Đến đích</dt><dd>{totals.successful}</dd></div><div><dt>Từ chối</dt><dd>{totals.rejected}</dd></div>
      <div><dt>Tỷ lệ phục vụ</dt><dd>{totals.serviceRate === null ? '—' : percent.format(totals.serviceRate)}</dd></div>
      <div><dt>Xe đang di chuyển</dt><dd>{totals.inTransit}</dd></div><div><dt>Sự cố</dt><dd>{totals.incidents}</dd></div>
    </dl>
    <div className="scenario-table-scroll" tabIndex={0} role="region" aria-label="Kết quả từng Hub">
      <table className="scenario-table">
        <thead><tr><th>Hub</th><th>Xe đầu → cuối</th><th>Khả dụng</th><th>Đang đỗ</th><th>Đang sạc</th><th>Rời Hub</th><th>Đến Hub</th><th>Từ chối</th><th>Chưa phục vụ</th></tr></thead>
        <tbody>{run.hubs.map((row) => <tr key={row.hubId}>
          <th scope="row">{hubs.get(row.hubId)?.name ?? row.hubId}</th><td>{row.initialVehicles} → {row.totalVehicles}</td><td>{row.availableVehicles}</td>
          <td>{row.parkingOccupied}/{row.parkingCapacity}</td><td>{row.chargingOccupied}/{row.chargingCapacity}</td>
          <td>{row.departures}</td><td>{row.arrivals}</td><td>{row.rejected}</td><td>{row.unmet}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {transferOutcomes.length > 0 && <div id="transfer-outcomes" className="scenario-table-scroll" tabIndex={0} role="region" aria-label="Kết quả điều chuyển mô phỏng">
      <table className="scenario-table">
        <caption>Kết quả điều chuyển mô phỏng</caption>
        <thead><tr><th>Xe</th><th>Hub nguồn → Hub đích</th><th>Giờ đi</th><th>Kết quả</th><th>Vận hành</th></tr></thead>
        <tbody>{transferOutcomes.map((row) => <tr key={row.id}>
          <th scope="row">{vehicles.get(row.vehicleId) ?? row.vehicleId}</th>
          <td>{hubs.get(row.pickupHubId)?.name} → {hubs.get(row.returnHubId)?.name}</td>
          <td>{scenarioTime(row.at)}</td>
          <td className={row.status === 'REJECTED' || row.status === 'WAITING' ? 'scenario-warning' : undefined}>
            {transferStatuses[row.status]}{row.reason && <small>{row.reason}</small>}
          </td>
          <td>{!outdated && (row.status === 'ARRIVED' || row.status === 'IN_TRANSIT' || row.status === 'WAITING') &&
            <button type="button" className="text-link" onClick={() => useSimulatedTransfer(row)}>Tạo đề xuất điều chuyển thật</button>}</td>
        </tr>)}</tbody>
      </table>
    </div>}
    <h3>Khuyến nghị sau kỳ</h3>
    {recommendations.items.length ? <div className="scenario-table-scroll" tabIndex={0} role="region" aria-label="Khuyến nghị điều chuyển">
      <table className="scenario-table">
        <thead><tr><th>Tuyến</th><th>Số xe</th><th>Giờ đi đề xuất</th><th>Lý do và tác động ước tính</th><th>Vận hành</th></tr></thead>
        <tbody>{recommendations.items.map((row) => <tr key={`${row.sourceHubId}:${row.destinationHubId}:${row.vehicleType}`}>
          <th scope="row">{hubs.get(row.sourceHubId)?.name} → {hubs.get(row.destinationHubId)?.name}</th>
          <td>{row.vehicleIds.length}<small>{vehicleLabels[row.vehicleType]} · {vehicleDetails(row.vehicleIds).map(({ code }) => code).join(', ')}</small></td>
          <td>{scenarioTime(row.departAt)}<small>Khoảng {row.durationMinutes} phút</small></td>
          <td>{row.reason}<small>Sau các lượt đề xuất, Hub đích dự kiến có {row.availableAfter} xe đúng loại đủ điều kiện điều chuyển.</small></td>
          <td>{!outdated && <button type="button" className="text-link"
            onClick={() => useRecommendation(row, `${row.sourceHubId}:${row.destinationHubId}:${row.vehicleType}`)}>Mở form điều chuyển thật</button>}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="operator-note">{recommendations.emptyReason}</p>}
    <p className="operator-note">Điều chuyển thật cần xác nhận và kiểm tra lại tài nguyên hiện tại.</p>
    <button type="button" className="button button-secondary" onClick={() => setProposal({ key: 'manual' })}>Tạo đề xuất thủ công</button>
    {proposal && <div tabIndex={-1} ref={proposalSection}>
      <ManualTransferForm key={proposal.key} prefill={proposal.prefill}
        outdated={Boolean(proposal.prefill && (outdated || proposal.version !== run.version))} />
    </div>}
  </section>
}
