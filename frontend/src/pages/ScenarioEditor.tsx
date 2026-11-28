import { useEffect, useRef, useState, type FormEvent } from 'react'
import { bookingDateInput, bookingTimestamp } from '../booking-time'
import { Loading } from '../components/StateMessage'
import type { Demand, ExistingDemand, Movement, Period, ScenarioDraft, ScenarioHub, ScenarioSettings, ScenarioSnapshot, SimulatedTransfer, SimulatedTransferOutcome } from '../scenario-api'
import { minute } from '../scenario-playback'
import { scenarioTime, useScenarioHubs, vehicleLabels } from './scenario-view'

type EditRow = Demand | SimulatedTransfer
type PreviewRow = EditRow | ExistingDemand
const vehicleStatuses: Record<string, string> = {
  AVAILABLE: 'Khả dụng', IN_USE: 'Đang dùng', RESERVED: 'Đã giữ', UNAVAILABLE: 'Ngưng phục vụ',
}

export function validateMovement(row: Movement, period: Period, hubs: ScenarioHub[]) {
  if (!hubs.some(({ id }) => id === row.pickupHubId) || !hubs.some(({ id }) => id === row.returnHubId)) return 'Chọn hai Hub có trong snapshot.'
  if (row.pickupHubId === row.returnHubId) return 'Hub nguồn và Hub đích phải khác nhau.'
  if (!Number.isSafeInteger(row.at) || row.at < period.startsAt || row.at >= period.endsAt) return 'Giờ đi phải nằm trong kỳ mô phỏng.'
  if (!Number.isInteger(row.durationMinutes) || row.durationMinutes < 1 || row.durationMinutes > 2880) return 'Thời lượng phải từ 1 đến 2.880 phút.'
  return ''
}

function arrival(row: PreviewRow) {
  return 'arrivesAt' in row ? row.arrivesAt : row.at + row.durationMinutes * minute
}

function source(row: PreviewRow) {
  if ('arrivesAt' in row) return 'Đặt thật'
  if ('vehicleId' in row) return 'Điều chuyển'
  return row.source === 'GENERATED' ? 'Tự sinh' : 'Nhập tay'
}

function status(row: PreviewRow, period: Period, hubs: ScenarioHub[]) {
  if ('arrivesAt' in row) return row.status === 'ACTIVE' ? 'Đang thuê · Chỉ đọc' : 'Đã xác nhận · Chỉ đọc'
  return validateMovement(row, period, hubs) || (arrival(row) > period.endsAt ? 'Đến sau kỳ' : 'Hợp lệ')
}

function DemandTable({ rows, period, hubs, names, canEdit, edit, remove }: {
  rows: PreviewRow[]; period: Period; hubs: ScenarioHub[]; names: (id: string) => string
  canEdit: boolean; edit: (row: EditRow) => void; remove: (row: EditRow) => void
}) {
  if (!rows.length) return <p className="operator-note">Chưa có chuyến nào trong kỳ này.</p>
  return <div className="scenario-table-scroll scenario-table-tall" tabIndex={0} role="region" aria-label="Danh sách nhu cầu">
    <table className="scenario-table">
      <thead><tr><th>Mã / nguồn</th><th>Hub nguồn → Hub đích</th><th>Giờ đi</th><th>Thời lượng</th><th>Dự kiến đến</th><th>Trạng thái</th><th>Thao tác</th></tr></thead>
      <tbody>{rows.map((row) => {
        const locked = 'arrivesAt' in row
        const problem = !locked && validateMovement(row, period, hubs)
        return <tr key={row.id} data-demand={row.id}>
          <th scope="row"><code title={row.id}>{row.id.length > 21 ? `${row.id.slice(0, 18)}…` : row.id}</code><small>{source(row)}</small></th>
          <td>{names(row.pickupHubId)} → {names(row.returnHubId)}</td><td>{scenarioTime(row.at)}</td>
          <td>{Math.max(0, Math.round(row.durationMinutes * 10) / 10)} phút</td><td>{scenarioTime(arrival(row))}</td>
          <td className={problem ? 'scenario-warning' : ''}>{status(row, period, hubs)}</td>
          <td>{!locked && <div className="scenario-actions">
            <button type="button" className="text-link" disabled={!canEdit} aria-label={`Sửa ${row.id}`} onClick={() => edit(row)}>Sửa</button>
            <button type="button" className="text-link scenario-warning" disabled={!canEdit} aria-label={`Xóa ${row.id}`} onClick={() => remove(row)}>Xóa</button>
          </div>}</td>
        </tr>
      })}</tbody>
    </table>
  </div>
}

function TimelinePreview({ rows, period, names, onEdit, disabled }: {
  rows: PreviewRow[]; period: Period; names: (id: string) => string; onEdit: (row: EditRow) => void; disabled: boolean
}) {
  const span = period.endsAt - period.startsAt
  const position = (t: number) => Math.max(0, Math.min(100, (t - period.startsAt) / span * 100))
  return <details className="scenario-details" open>
    <summary>Dòng thời gian dự kiến</summary>
    <div className="scenario-timeline-axis"><span>{scenarioTime(period.startsAt)}</span><span>{scenarioTime(period.endsAt)}</span></div>
    <div className="scenario-preview" aria-label="Các chuyến đi trên cùng trục thời gian">
      {rows.map((row) => {
        const left = position(row.at)
        const width = Math.max(0.8, position(arrival(row)) - left)
        const label = `${row.id}: ${names(row.pickupHubId)} → ${names(row.returnHubId)} · ${scenarioTime(row.at)}–${scenarioTime(arrival(row))}`
        return <div key={row.id} className="scenario-track" title={label}>
          <span>{source(row)} · {names(row.pickupHubId)} → {names(row.returnHubId)}</span>
          <div className="scenario-track-line">
            {'arrivesAt' in row ? <span className="scenario-bar scenario-bar-existing" style={{ left: `${left}%`, width: `${width}%` }} />
              : <button className={`scenario-bar ${'vehicleId' in row ? 'scenario-bar-transfer' : row.source === 'MANUAL' ? 'scenario-bar-manual' : ''}`}
                  type="button" style={{ left: `${left}%`, width: `${width}%` }} aria-label={`Chỉnh thời gian ${row.id}`} disabled={disabled} onClick={() => onEdit(row)} />}
          </div>
        </div>
      })}
    </div>
    {rows.length === 0 && <p className="operator-note">Thêm chuyến để xem thời điểm đi và đến.</p>}
    <p className="operator-note">Chọn thanh màu để dời giờ khởi hành. Chuyến vượt mốc cuối vẫn được ghi nhận đang di chuyển.</p>
  </details>
}

function MovementEditor({ initial, period, snapshot, submit, cancel, busy }: {
  initial: EditRow; period: Period; snapshot: ScenarioSnapshot; submit: (row: EditRow) => void; cancel: () => void; busy: boolean
}) {
  const [row, setRow] = useState(initial)
  const [departure, setDeparture] = useState(() => bookingDateInput(initial.at))
  const [duration, setDuration] = useState(String(initial.durationMinutes))
  const [error, setError] = useState('')
  const form = useRef<HTMLFormElement>(null)
  const min = Math.ceil(period.startsAt / minute)
  const max = Math.ceil(period.endsAt / minute) - 1
  const value = Number(new Date(bookingTimestamp(departure) ?? NaN))
  const timestamp = departure === bookingDateInput(initial.at) ? initial.at : value
  const selectedVehicle = 'vehicleId' in row ? row.vehicleId : null
  const candidates = snapshot.vehicles.filter((vehicle) => vehicle.hubId === row.pickupHubId && vehicle.status !== 'UNAVAILABLE')
  const selected = candidates.find(({ id }) => id === selectedVehicle)

  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }) }, [])

  function save(event: FormEvent) {
    event.preventDefault()
    const next = { ...row, at: timestamp, durationMinutes: Number(duration) }
    const problem = validateMovement(next, period, snapshot.hubs) || (selectedVehicle !== null && !candidates.some(({ id }) => id === selectedVehicle)
      ? 'Chọn xe thuộc Hub nguồn trong snapshot.' : '')
    if (problem) { setError(problem); return }
    submit(next)
  }

  return <form className="scenario-inline-form" ref={form} aria-label={selectedVehicle === null ? 'Chỉnh nhu cầu' : 'Chỉnh điều chuyển mô phỏng'} onSubmit={save}>
    <strong>{selectedVehicle === null ? 'Nhu cầu giả định' : 'Điều chuyển mô phỏng'} · {row.id}</strong>
    <fieldset disabled={busy} className="scenario-fields">
      <label>Hub nguồn<select name="pickupHubId" required value={row.pickupHubId} onChange={(event) => {
        const pickupHubId = event.target.value
        setRow('vehicleId' in row ? { ...row, pickupHubId, vehicleId: '' } : { ...row, pickupHubId })
      }}><option value="">Chọn Hub nguồn</option>{snapshot.hubs.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}</select></label>
      <label>Hub đích<select name="returnHubId" required value={row.returnHubId} onChange={(event) => setRow({ ...row, returnHubId: event.target.value })}>
        <option value="">Chọn Hub đích</option>{snapshot.hubs.map((hub) => <option key={hub.id} value={hub.id}>{hub.name}</option>)}</select></label>
      {'vehicleId' in row ? <label>Xe điều chuyển<select name="vehicleId" value={row.vehicleId} required onChange={(event) => setRow({ ...row, vehicleId: event.target.value })}>
        <option value="">Chọn xe</option>{candidates.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>
          {vehicle.code ?? vehicle.id} · {vehicleLabels[vehicle.type]} · {vehicle.batteryLevel}% · {vehicleStatuses[vehicle.status] ?? vehicle.status}
        </option>)}</select></label>
        : <label>Loại xe<select name="vehicleType" value={row.vehicleType} onChange={(event) => setRow({ ...row, vehicleType: event.target.value as Demand['vehicleType'] })}>
          {Object.entries(vehicleLabels).map(([type, label]) => <option key={type} value={type}>{label}</option>)}</select></label>}
      <label>Giờ đi (Việt Nam)<input type="datetime-local" name="departure" required value={departure} onChange={(event) => setDeparture(event.target.value)} /></label>
      <label>Thời lượng (phút)<input type="number" name="durationMinutes" required min={1} max={2880} step={1} value={duration} onChange={(event) => setDuration(event.target.value)} /></label>
      <label>Dời giờ trên trục<input type="range" min={min} max={max} step={1} disabled={min === max}
        value={Number.isFinite(timestamp) ? Math.max(min, Math.min(max, Math.round(timestamp / minute))) : min}
        onChange={(event) => setDeparture(bookingDateInput(Number(event.target.value) * minute))} /></label>
    </fieldset>
    {selected && (selected.status !== 'AVAILABLE' || selected.batteryLevel < snapshot.transferMinimumBattery) &&
      <p className="operator-note scenario-warning">Khi chụp snapshot, xe {selected.status !== 'AVAILABLE'
        ? `có trạng thái “${vehicleStatuses[selected.status] ?? selected.status}”`
        : `có pin dưới ngưỡng ${snapshot.transferMinimumBattery}%`}. Mô phỏng kiểm tra lại vào giờ đã chọn.</p>}
    {Number.isFinite(timestamp) && Number(duration) > 0 && timestamp + Number(duration) * minute > period.endsAt &&
      <p className="operator-note">Dự kiến đến sau kỳ. Xe sẽ còn trên đường tại mốc kết thúc nếu chuyến đã bắt đầu.</p>}
    {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
    <div className="scenario-actions"><button className="button button-primary" disabled={busy}>Lưu thay đổi</button>
      <button className="text-link" type="button" onClick={cancel}>Hủy chỉnh</button></div>
  </form>
}

export function ScenarioEditor({ snapshot, initialDraft, draft, demands, transfers, busy, generating, running, hasResult, outdated, error, transferOutcomes,
  onEdit, onGenerate, onRestore, onRun }: {
  snapshot: ScenarioSnapshot; initialDraft: ScenarioDraft; draft: ScenarioDraft; demands: Demand[]; transfers: SimulatedTransfer[]
  busy: boolean; generating: boolean; running: boolean; hasResult: boolean; outdated: boolean; error: string
  transferOutcomes: SimulatedTransferOutcome[]
  onEdit: (demands: Demand[], transfers: SimulatedTransfer[]) => void
  onGenerate: (settings: ScenarioSettings) => Promise<boolean>; onRestore: () => void; onRun: () => void
}) {
  const [settings, setSettings] = useState(draft.settings)
  const [custom, setCustom] = useState(![30, 60, 120].includes(draft.settings.horizonMinutes))
  const [editing, setEditing] = useState<EditRow | null>(null)
  const hubs = useScenarioHubs(snapshot.hubs)
  const names = (id: string) => hubs.get(id)?.name ?? id
  const rows = [...draft.existing, ...demands, ...transfers].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
  const invalid = [...demands, ...transfers].find((row) => validateMovement(row, draft.period, snapshot.hubs))
  const settingsChanged = Object.keys(settings).some((key) => settings[key as keyof ScenarioSettings] !== draft.settings[key as keyof ScenarioSettings])

  function add(kind: 'demand' | 'transfer') {
    const movement = { id: `${kind}-${crypto.randomUUID()}`, pickupHubId: snapshot.hubs[0]?.id ?? '', returnHubId: snapshot.hubs[1]?.id ?? '',
      at: Math.ceil(draft.period.startsAt / minute) * minute, durationMinutes: 5 }
    setEditing(kind === 'transfer' ? { ...movement, vehicleId: '' } : { ...movement, source: 'MANUAL', vehicleType: 'ELECTRIC_BICYCLE' })
  }

  function save(row: EditRow) {
    if ('vehicleId' in row) onEdit(demands, [...transfers.filter(({ id }) => id !== row.id), row])
    else onEdit([...demands.filter(({ id }) => id !== row.id), row], transfers)
    setEditing(null)
  }

  const rejectedTransfers = transferOutcomes.filter(({ status }) => status === 'REJECTED').length
  return <section id="editor" className="rental-panel operator-panel scenario-panel" aria-labelledby="scenario-editor-heading">
    <header className="scenario-heading"><div><h2 id="scenario-editor-heading">Chỉnh kịch bản</h2>
      <p className="operator-note">{scenarioTime(draft.period.startsAt)} – {scenarioTime(draft.period.endsAt)} · {draft.settings.horizonMinutes} phút</p></div>
      <span className="scenario-chip">{draft.source === 'SYNTHETIC' ? 'Nhu cầu mô phỏng tổng hợp' : `Hồ sơ từ ${draft.historicalSamples} chuyến đã ghi nhận`}</span>
    </header>
    <form className="scenario-inline-form" onSubmit={(event) => {
      event.preventDefault()
      void onGenerate(settings).then((success) => { if (success) setEditing(null) })
    }}>
      <fieldset className="scenario-fields" disabled={busy || editing !== null}>
        <label>Kỳ mô phỏng<select name="horizon" value={custom ? 'custom' : settings.horizonMinutes} onChange={(event) => {
          setCustom(event.target.value === 'custom')
          if (event.target.value !== 'custom') setSettings({ ...settings, horizonMinutes: Number(event.target.value) })
        }}><option value={30}>30 phút</option><option value={60}>60 phút</option><option value={120}>120 phút</option><option value="custom">Tùy chỉnh</option></select></label>
        {custom && <label>Số phút<input type="number" min={1} max={2880} step={1} required value={settings.horizonMinutes || ''} onChange={(event) => setSettings({ ...settings, horizonMinutes: Number(event.target.value) })} /></label>}
        <label>Cường độ<select name="intensity" value={settings.intensity} onChange={(event) => setSettings({ ...settings, intensity: event.target.value as ScenarioSettings['intensity'] })}>
          <option value="LOW">Thấp</option><option value="NORMAL">Bình thường</option><option value="HIGH">Cao / cao điểm</option><option value="CUSTOM">Tùy chỉnh</option></select></label>
        {settings.intensity === 'CUSTOM' && <label>Lượt / Hub / giờ<input type="number" name="requestsPerHubHour" min={0} max={24} step={1} required value={settings.requestsPerHubHour} onChange={(event) => setSettings({ ...settings, requestsPerHubHour: Number(event.target.value) })} /></label>}
        <label>Seed ngẫu nhiên<input type="number" min={0} max={4_294_967_295} step={1} required value={settings.seed} onChange={(event) => setSettings({ ...settings, seed: Number(event.target.value) })} /></label>
      </fieldset>
      <div className="scenario-actions"><button className="button button-secondary" disabled={busy || editing !== null}>Sinh lại nhu cầu</button>
        <button type="button" className="text-link" disabled={busy || editing !== null} onClick={() => {
          setSettings(initialDraft.settings); setCustom(false); onRestore()
        }}>Khôi phục bản nháp ban đầu</button></div>
      {settingsChanged && <p className="operator-note">Chọn Sinh lại nhu cầu để áp dụng thiết lập mới và thay danh sách nhu cầu giả định.</p>}
      {draft.capped && <p className="operator-note">Kịch bản đã đạt giới hạn 500 nhu cầu giả định.</p>}
      {generating && <Loading message="Đang sinh bản nháp…" />}
    </form>
    <div className="scenario-actions">
      <button type="button" className="button button-secondary" disabled={busy || !!editing || demands.length >= 500 || snapshot.hubs.length < 2} onClick={() => add('demand')}>Thêm nhu cầu</button>
      <button type="button" className="button button-secondary" disabled={busy || !!editing || transfers.length >= 80 || snapshot.hubs.length < 2} onClick={() => add('transfer')}>Thêm điều chuyển mô phỏng</button>
      <span className="operator-note">{draft.existing.length} đặt thật · {demands.length} giả định · {transfers.length} điều chuyển</span>
    </div>
    {editing && <MovementEditor key={editing.id} initial={editing} period={draft.period} snapshot={snapshot} submit={save} cancel={() => setEditing(null)} busy={busy} />}
    <DemandTable rows={rows} period={draft.period} hubs={snapshot.hubs} names={names} canEdit={!busy && !editing}
      edit={setEditing} remove={(row) => onEdit(demands.filter(({ id }) => id !== row.id), transfers.filter(({ id }) => id !== row.id))} />
    <TimelinePreview rows={rows} period={draft.period} names={names} onEdit={setEditing} disabled={busy || !!editing} />
    {outdated && <p className="account-feedback simulation-stale" role="status">Kịch bản đã thay đổi. Chạy lại để cập nhật kết quả.</p>}
    {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
    {invalid && <p className="account-feedback account-feedback-error" role="alert">
      Cần sửa {source(invalid).toLowerCase()} {invalid.id} trước khi chạy. {validateMovement(invalid, draft.period, snapshot.hubs)}{' '}
      <button type="button" className="text-link" disabled={busy || !!editing} onClick={() => setEditing(invalid)}>Sửa dòng này</button>
    </p>}
    {editing && <p className="operator-note">Lưu hoặc hủy dòng đang sửa trước khi chạy mô phỏng.</p>}
    {hasResult && !outdated && !running && !error && <p className="operator-note" role="status">Đã chạy mô phỏng.
      {transferOutcomes.length > 0 && <> Có {transferOutcomes.length} lượt điều chuyển. {rejectedTransfers > 0
        ? `${rejectedTransfers} lượt bị từ chối. ` : ' '}<a href="#transfer-outcomes" className="text-link">Xem kết quả điều chuyển</a></>}
    </p>}
    <div className="scenario-actions">
      <button type="button" className="button button-primary" disabled={busy || !!editing || !!invalid || settingsChanged} onClick={onRun}>Chạy mô phỏng</button>
      {hasResult && !outdated && <a href="#playback" className="text-link">Xem phát lại</a>}
    </div>
    {running && <Loading message="Đang xử lý sự kiện mô phỏng…" />}
  </section>
}
