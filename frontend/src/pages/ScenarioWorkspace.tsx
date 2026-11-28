import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { Loading } from '../components/StateMessage'
import { captureScenarioSnapshot, executeScenario, generateScenario, latestScenarioSnapshot,
  type Demand, type ScenarioDraft, type ScenarioResult, type ScenarioSettings, type ScenarioSnapshot, type SimulatedTransfer } from '../scenario-api'
import { minute } from '../scenario-playback'
import { serviceError } from './facility-ui'
import { ScenarioEditor, validateMovement } from './ScenarioEditor'
import { ScenarioPlayback, ScenarioReport } from './ScenarioPlayback'
import { scenarioTime, SnapshotOverview } from './scenario-view'
import './scenario-workspace.css'

type Workspace = { snapshot: ScenarioSnapshot; initialDraft: ScenarioDraft; draft: ScenarioDraft; demands: Demand[]; transfers: SimulatedTransfer[]; revision: number }

export function ScenarioWorkspace() {
  const navigate = useNavigate()
  const { expireSession } = useAuth()
  const [session, setSession] = useState<Workspace | null>(null)
  const [lastSnapshot, setLastSnapshot] = useState<ScenarioSnapshot | null>(null)
  const [result, setResult] = useState<{ revision: number; run: ScenarioResult } | null>(null)
  const [pending, setPending] = useState<'find' | 'capture' | 'generate' | 'run' | null>('find')
  const [ageClock, setAgeClock] = useState(Date.now)
  const [error, setError] = useState('')
  const [replacing, setReplacing] = useState(false)
  const handleError = useCallback((error: unknown, fallback: string) => {
    if (error instanceof ApiError) {
      if (error.status === 401) { expireSession(); return }
      if (error.status === 403) { void navigate('/unauthorized', { replace: true }); return }
    }
    setError(serviceError(error, fallback))
  }, [expireSession, navigate])

  useEffect(() => {
    let active = true
    void latestScenarioSnapshot().then((snapshot) => {
      if (active) setLastSnapshot(snapshot)
    }).catch((error: unknown) => {
      if (active) handleError(error, 'Chưa tải được snapshot gần nhất.')
    }).finally(() => { if (active) setPending(null) })
    return () => { active = false }
  }, [handleError])

  const snapshot = session?.snapshot ?? lastSnapshot
  useEffect(() => {
    if (!snapshot) return
    const clock = window.setInterval(() => setAgeClock(Date.now()), 10_000)
    return () => window.clearInterval(clock)
  }, [snapshot])

  async function openSnapshot(reuse?: ScenarioSnapshot) {
    if (pending) return
    setPending('capture')
    setError('')
    setReplacing(false)
    try {
      const fresh = reuse ?? await captureScenarioSnapshot()
      setSession(null)
      setResult(null)
      setLastSnapshot(fresh)
      setAgeClock(Date.now())
      const draft = await generateScenario(fresh.id)
      setSession({ snapshot: fresh, initialDraft: draft, draft, demands: draft.demands, transfers: [], revision: 0 })
    } catch (error) {
      handleError(error, 'Chưa mở được kịch bản. Có thể thử lại với snapshot đã chụp.')
    } finally { setPending(null) }
  }

  async function regenerate(settings: ScenarioSettings) {
    if (!session || pending) return false
    setPending('generate')
    setError('')
    try {
      const draft = await generateScenario(session.snapshot.id, settings)
      setSession({ ...session, draft, demands: draft.demands, revision: session.revision + 1 })
      return true
    } catch (error) {
      handleError(error, 'Chưa sinh được bản nháp với thiết lập này.')
      return false
    } finally { setPending(null) }
  }

  function edit(demands: Demand[], transfers: SimulatedTransfer[]) {
    if (!pending) setSession((value) => value && { ...value, demands, transfers, revision: value.revision + 1 })
  }

  async function run() {
    if (!session || pending) return
    const { snapshot, draft, demands, transfers, revision } = session
    if ([...demands, ...transfers].some((row) => validateMovement(row, draft.period, snapshot.hubs))) {
      setError('Sửa các dòng không hợp lệ trước khi chạy mô phỏng.')
      return
    }
    setError('')
    setPending('run')
    try {
      const run = await executeScenario(snapshot.id, { settings: draft.settings, demands, transfers })
      setResult({ revision, run })
    } catch (error) {
      handleError(error, 'Chưa chạy được mô phỏng.')
    } finally { setPending(null) }
  }

  function requestCapture(event: FormEvent) {
    event.preventDefault()
    if (session && !replacing) setReplacing(true)
    else void openSnapshot()
  }

  const outdated = result !== null && result.revision !== session?.revision
  return <div className="scenario-workspace">
    <nav className="scenario-steps" aria-label="Các bước mô phỏng">
      <a href="#snapshot">Snapshot</a><a href={session ? '#editor' : undefined} aria-disabled={!session}>Chỉnh kịch bản</a>
      <a href={result ? '#playback' : undefined} aria-disabled={!result}>Phát lại</a><a href={result ? '#results' : undefined} aria-disabled={!result}>Kết quả và điều chuyển</a>
    </nav>
    <section id="snapshot" className="rental-panel operator-panel scenario-panel" aria-labelledby="snapshot-heading">
      <header className="scenario-heading"><div><h2 id="snapshot-heading">Snapshot vận hành</h2><p className="operator-note">Dữ liệu chỉ đọc. Bản nháp 60 phút sẽ được sinh sau khi chụp.</p></div>
        <form onSubmit={requestCapture} className="scenario-actions">
          {replacing && <p role="status">Thay snapshot sẽ bỏ bản chỉnh sửa hiện tại.</p>}
          <button className="button button-secondary" disabled={pending !== null}>{replacing ? 'Xác nhận thay snapshot' : session ? 'Chụp snapshot mới' : 'Chụp snapshot'}</button>
          {replacing && <button type="button" className="text-link" onClick={() => setReplacing(false)}>Giữ snapshot</button>}
          {!session && lastSnapshot && <button type="button" className="text-link" disabled={pending !== null} onClick={() => void openSnapshot(lastSnapshot)}>Mở lại snapshot</button>}
        </form>
      </header>
      {pending === 'find' && <Loading message="Đang tìm snapshot gần nhất…" />}
      {pending === 'capture' && <Loading message="Đang mở snapshot và sinh bản nháp…" />}
      {snapshot && <>
        <p className="operator-note"><strong>{scenarioTime(Date.parse(snapshot.capturedAt))}</strong> · {Math.max(0, Math.floor((ageClock - Date.parse(snapshot.capturedAt)) / minute))} phút trước · <code title={snapshot.id}>{snapshot.id.slice(0, 8)}</code></p>
        {ageClock >= Date.parse(snapshot.staleAt) && <p className="account-feedback simulation-stale" role="status">Snapshot đã hơn 30 phút và vẫn dùng được. Hãy chụp mới nếu cần hiện trạng mới nhất.</p>}
        <SnapshotOverview snapshot={snapshot} />
      </>}
      {!session && error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
    </section>
    {session && <ScenarioEditor key={session.snapshot.id} {...session} busy={pending !== null}
      generating={pending === 'generate'} running={pending === 'run'} error={error} outdated={outdated} transferOutcomes={result?.run.transferOutcomes ?? []}
      onEdit={edit} onGenerate={regenerate} onRestore={() => setSession({ ...session, draft: session.initialDraft,
        demands: session.initialDraft.demands, transfers: [], revision: session.revision + 1 })}
      onRun={() => void run()} hasResult={result !== null} />}
    {session && result && <>
      <ScenarioPlayback key={`${result.run.snapshotId}-${result.revision}-${result.run.version}`} snapshot={session.snapshot} run={result.run} outdated={outdated} />
      <ScenarioReport snapshot={session.snapshot} run={result.run} outdated={outdated} />
    </>}
  </div>
}
