import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { Empty, Loading } from '../components/StateMessage'
import {
  captureSimulationSnapshot, runSimulation, simulationApi, validateSimulation,
  type SimulationOptions, type SimulationResult, type SimulationSnapshot, type SimulationValidation,
} from '../simulation-api'
import { useApiData } from '../useApiData'
import { serviceError } from './facility-ui'
import { OperatorNav } from './OperatorNav'
import { OperatorHeading } from './operator-ui'
import {
  applySimulationPreset, readSimulationDraft, simulationDraft, SimulationForm, SimulationPresets, type PresetId, type SimulationDraft,
} from './simulation-controls'
import { SimulationModelNotes, SimulationReport } from './simulation-report'
import { SupportLoadState } from './support-ui'
import './simulation.css'

export default function OperatorSimulation() {
  const options = useApiData<SimulationOptions>(`${simulationApi}/config`)
  return <>
    <OperatorHeading title="Mô phỏng What-if" description="Thử thay đổi nguồn lực hoặc nhu cầu và so sánh với điều kiện nền trên cùng snapshot." />
    <OperatorNav current="simulation" />
    <SupportLoadState result={options} loading="Đang tải phạm vi mô phỏng…" error="Chưa tải được tham số mô phỏng." />
    {options.status === 'success' && (options.data.hubs.length
      ? <SimulationWorkspace options={options.data} />
      : <Empty title="Chưa có Hub để mô phỏng" description="Cần dữ liệu Hub từ mạng lưới vận hành để tạo snapshot." />)}
  </>
}

function useSnapshotExpiry(snapshot: SimulationSnapshot | null) {
  const [expiredId, setExpiredId] = useState('')
  useEffect(() => {
    if (!snapshot) return
    const timer = window.setTimeout(() => setExpiredId(snapshot.id), Math.max(0, Date.parse(snapshot.expiresAt) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [snapshot])
  return snapshot?.id === expiredId
}

function SimulationWorkspace({ options }: { options: SimulationOptions }) {
  const { expireSession } = useAuth()
  const navigate = useNavigate()
  const [snapshot, setSnapshot] = useState<SimulationSnapshot | null>(null)
  const [draft, setDraft] = useState(() => simulationDraft(options.defaults, options.hubs[0].id))
  const [pending, setPending] = useState<'capture' | 'validate' | 'run' | null>(null)
  const [error, setError] = useState('')
  const [validation, setValidation] = useState<SimulationValidation | null>(null)
  const [comparison, setComparison] = useState<{ result: SimulationResult; inputDraft: SimulationDraft } | null>(null)
  const expired = useSnapshotExpiry(snapshot)
  const hubs = snapshot?.hubs ?? options.hubs
  const ready = snapshot !== null && !expired

  function handleError(error: unknown, fallback: string) {
    if (error instanceof ApiError) {
      if (error.status === 401) { expireSession(); return }
      if (error.status === 403) { navigate('/unauthorized', { replace: true }); return }
      if (error.code === 'SIMULATION_SNAPSHOT_NOT_FOUND' || error.code === 'SIMULATION_SNAPSHOT_EXPIRED') setSnapshot(null)
    }
    setError(serviceError(error, fallback))
  }

  async function capture() {
    if (pending) return
    setPending('capture')
    setError('')
    try {
      const next = await captureSimulationSnapshot()
      setSnapshot(next)
      setValidation(null)
      setComparison(null)
    } catch (error) {
      handleError(error, 'Chưa chụp được snapshot. Hãy thử lại.')
    } finally {
      setPending(null)
    }
  }

  async function execute(action: 'validate' | 'run') {
    if (pending || !snapshot || expired) return
    setError('')
    setValidation(null)
    let scenario
    try {
      scenario = readSimulationDraft(draft, options, snapshot.hubs)
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Cấu hình chưa hợp lệ.')
      return
    }
    setPending(action)
    try {
      const body = { snapshotId: snapshot.id, scenario }
      if (action === 'validate') setValidation(await validateSimulation(body))
      else setComparison({ result: await runSimulation(body), inputDraft: draft })
    } catch (error) {
      handleError(error, action === 'validate' ? 'Chưa kiểm tra được kịch bản.' : 'Chưa chạy được mô phỏng. Có thể thử lại với cùng snapshot.')
    } finally {
      setPending(null)
    }
  }

  function edit(next: SimulationDraft) {
    setDraft(next)
    setValidation(null)
    setError('')
  }

  function apply(preset: PresetId) {
    edit(applySimulationPreset(preset, draft, options, hubs))
  }

  function reset() {
    edit(simulationDraft(options.defaults, hubs[0]?.id ?? ''))
    setComparison(null)
  }

  return <>
    <p className="simulation-scope-note"><Icon name="check" size={17} /> Snapshot chỉ đọc. Kết quả và khuyến nghị nằm trong phiên mô phỏng.</p>
    <SimulationPresets apply={apply} disabled={pending !== null} />
    <div className="simulation-workspace page-section">
      <SnapshotPanel snapshot={snapshot} expired={expired} busy={pending !== null} capturing={pending === 'capture'}
        capture={() => { void capture() }} maxEvents={options.limits.maxEvents} />
      <div className="simulation-config-stack">
        <SimulationForm draft={draft} set={edit} options={options} hubs={hubs} vehicleSupply={snapshot?.vehicleSupply}
          busy={pending !== null} ready={ready} hasResult={comparison !== null}
          onRun={() => { void execute('run') }} onValidate={() => { void execute('validate') }} onReset={reset} />
        {pending === 'validate' && <Loading message="Đang kiểm tra kịch bản…" />}
        {pending === 'run' && <Loading message="Đang chạy Baseline và Scenario…" />}
        {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
        {validation && <div className="account-feedback simulation-validation" role="status">
          <strong>Kịch bản hợp lệ.</strong>
          <p>{formatBookingTime(validation.period.startsAt)} – {formatBookingTime(validation.period.endsAt)}</p>
          {validation.warnings.length > 0 && <ul>{validation.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
        </div>}
      </div>
    </div>
    {comparison ? <SimulationReport result={comparison.result} stale={!ready || JSON.stringify(comparison.inputDraft) !== JSON.stringify(draft)} />
      : <div className="page-section"><SimulationModelNotes assumptions={options.assumptions} limitations={options.limitations} /></div>}
  </>
}

function SnapshotPanel({ snapshot, expired, busy, capturing, capture, maxEvents }: {
  snapshot: SimulationSnapshot | null; expired: boolean; busy: boolean; capturing: boolean; capture: () => void; maxEvents: number
}) {
  return <aside className="rental-panel operator-panel simulation-snapshot" aria-labelledby="simulation-snapshot">
    <h2 id="simulation-snapshot">Snapshot vận hành</h2>
    <p className="operator-note">Chụp một lần và dùng lại để so sánh nhiều cấu hình trên cùng dữ liệu.</p>
    <button className="button button-secondary" type="button" onClick={capture} disabled={busy}>
      <Icon name={snapshot ? 'clock' : 'chart'} size={16} />
      {capturing ? 'Đang chụp dữ liệu…' : snapshot ? 'Chụp snapshot mới' : 'Chụp snapshot'}
    </button>
    {snapshot ? <>
      <dl className="simulation-snapshot-times">
        <div><dt>Thời điểm chụp</dt><dd><time dateTime={snapshot.capturedAt}>{formatBookingTime(snapshot.capturedAt)}</time></dd></div>
        <div><dt>Giữ đến</dt><dd><time dateTime={snapshot.expiresAt}>{formatBookingTime(snapshot.expiresAt)}</time></dd></div>
      </dl>
      {expired ? <p className="account-feedback simulation-stale" role="status">Snapshot đã hết hạn. Chụp lại để chạy kịch bản.</p>
        : <p className="simulation-snapshot-status" role="status"><Icon name="check" size={15} /> Snapshot sẵn sàng</p>}
      <dl className="simulation-snapshot-counts" aria-label="Tài nguyên và cam kết trong snapshot">
        <div><dt>Hub</dt><dd>{snapshot.counts.hubs}</dd></div>
        <div><dt>Xe</dt><dd>{snapshot.counts.vehicles}</dd></div>
        <div><dt>Chỗ đỗ</dt><dd>{snapshot.counts.parkingBays}</dd></div>
        <div><dt>Bộ sạc</dt><dd>{snapshot.counts.chargers}</dd></div>
        <div><dt>Cam kết thuê xe</dt><dd>{snapshot.counts.bookingCommitments}</dd></div>
        <div><dt>Cam kết đỗ và sạc</dt><dd>{snapshot.counts.facilityCommitments}</dd></div>
        <div><dt>Điều chuyển giữ tài nguyên</dt><dd>{snapshot.counts.transfers}</dd></div>
        <div><dt>Mẫu booking lịch sử</dt><dd>{snapshot.historicalCount}</dd></div>
      </dl>
    </> : <p className="operator-note simulation-snapshot-empty">Chụp snapshot để kiểm tra cấu hình và chạy mô phỏng.</p>}
    <p className="operator-note simulation-snapshot-limit">Giới hạn {new Intl.NumberFormat('vi-VN').format(maxEvents)} sự kiện nhu cầu mỗi lượt chạy.</p>
  </aside>
}
