import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  ApiError, createFacilityReservation, facilityPath, findFacilityAvailability, previewFacilityReservation,
  type FacilityInput, type FacilityKind, type FacilityPreview, type FacilityQuery, type FacilityResource, type HubSummary, type VehicleType,
} from '../api'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp, formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { StatusPill, vehicleTypeLabels } from '../components/Inventory'
import type { SelectedLocation } from '../components/LocationPicker'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { FacilityLocation } from './FacilityLocation'
import { UserNav } from './User'
import { facilityCopy, facilityPage, facilityResourceId, facilityResourceName, isExpiredSession, readStoredRequest, serviceError, storeRequest } from './facility-ui'
import './facilities.css'

interface Reviewed { input: FacilityInput; preview: FacilityPreview }
interface PendingReservation extends Reviewed { key: string }

function restorePending(key: string): PendingReservation | null {
  const stored = readStoredRequest(key)
  if (!stored) return null
  try {
    const pending: PendingReservation = JSON.parse(stored)
    if (typeof pending.key === 'string' && typeof pending.input.hubId === 'string'
      && typeof pending.preview.parkingBay.code === 'string' && typeof pending.preview.hub.name === 'string'
      && pending.preview.vehicleType in vehicleTypeLabels
      && Number.isFinite(Date.parse(pending.preview.startsAt)) && Number.isFinite(Date.parse(pending.preview.endsAt))) return pending
  } catch {
    // An unreadable attempt can be replaced by a fresh selection.
  }
  return null
}

export function FacilitySearch({ kind }: { kind: FacilityKind }) {
  const [search] = useSearchParams()
  const { session } = useAuth()
  const { nav, findTitle, historyTitle } = facilityCopy[kind]
  return (
    <>
      <header className="page-heading">
        <h1>{findTitle}</h1>
        <p>{kind === 'PARKING' ? 'Tìm Hub, chọn chỗ và giữ khung giờ cho xe điện cá nhân.' : 'Tìm bộ sạc tương thích và giữ cùng chỗ đỗ trong khung giờ bạn chọn.'}</p>
      </header>
      <UserNav current={nav} />
      <div className="rental-history-tools">
        <Link className="button button-secondary" to={`${facilityPage(kind)}/reservations`}>{historyTitle} <Icon name="arrow" size={17} /></Link>
      </div>
      {session.status === 'authenticated' && <FacilityFinder key={`${kind}:${session.account.id}:${search}`}
        kind={kind} initialHub={search.get('hub') ?? ''} storageKey={`emobility:facility:${session.account.id}:${kind}`} />}
    </>
  )
}

function FacilityFinder({ kind, initialHub, storageKey }: { kind: FacilityKind; initialHub: string; storageKey: string }) {
  const navigate = useNavigate()
  const { expireSession } = useAuth()
  const [restored] = useState(() => restorePending(storageKey))
  const attempt = useRef<PendingReservation | null>(restored)
  const [origin, setOrigin] = useState<SelectedLocation | null>(null)
  const [hubSlug, setHubSlug] = useState(restored?.preview.hub.slug ?? initialHub)
  const [vehicleType, setVehicleType] = useState<VehicleType>(restored?.input.vehicleType ?? 'ELECTRIC_BICYCLE')
  const [immediate, setImmediate] = useState(restored ? restored.input.startsAt === undefined : kind === 'PARKING')
  const [starts, setStarts] = useState(() => bookingDateInput(restored?.input.startsAt ?? Date.now() + 15 * 60_000))
  const [ends, setEnds] = useState(() => bookingDateInput(restored?.input.endsAt ?? Date.now() + 75 * 60_000))
  const [criteria, setCriteria] = useState<FacilityQuery | null>(null)
  const [chosenId, setChosenId] = useState('')
  const [reviewed, setReviewed] = useState<Reviewed | null>(restored)
  const reviewPanel = useRef<HTMLElement>(null)
  const [busy, setBusy] = useState<'preview' | 'create' | null>(null)
  const [error, setError] = useState('')
  const hubs = useApiData<HubSummary[]>('/hubs')
  const catalog = hubs.status === 'success' ? hubs.data : []
  const hub = catalog.find(({ slug }) => slug === hubSlug)
  const result = useApiData<FacilityResource[]>(criteria ? `${facilityPath[kind]}/availability` : null, criteria ? JSON.stringify(criteria) : undefined)
  const resources = result.status === 'success' ? result.data : []
  const selected = resources.find((resource) => facilityResourceId(resource) === chosenId)
  const unauthorized = result.status === 'error' && isExpiredSession(result.error)
  const { object, action, icon } = facilityCopy[kind]

  useEffect(() => { if (unauthorized) expireSession() }, [unauthorized, expireSession])
  useEffect(() => {
    if (!reviewed || !reviewPanel.current) return
    reviewPanel.current.focus({ preventScroll: true })
    reviewPanel.current.scrollIntoView({ block: 'nearest' })
  }, [reviewed])

  function revise() {
    setCriteria(null)
    setChosenId('')
    setError('')
  }

  function selectHub(slug: string) {
    if (busy || slug === hubSlug) return
    revise()
    setHubSlug(slug)
  }

  function selectOrigin(value: SelectedLocation | null) {
    if (busy) return
    setOrigin(value)
    if (value?.hubSlug) selectHub(value.hubSlug)
    else if (origin || value) selectHub('')
  }

  function checkPeriod(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!hub || busy) return
    const startsAt = immediate ? undefined : bookingTimestamp(starts)
    const endsAt = bookingTimestamp(ends)
    const begins = startsAt ? Date.parse(startsAt) : Date.now()
    if (startsAt === null || !endsAt || Date.parse(endsAt) <= begins || startsAt && begins < Date.now()) {
      setError('Chọn giờ bắt đầu trong tương lai và giờ kết thúc sau giờ bắt đầu.')
      return
    }
    setError('')
    setChosenId('')
    setCriteria({ hubId: hub.id, vehicleType, startsAt, endsAt })
    result.retry()
  }

  async function previewSelection() {
    if (busy || !criteria || !selected?.available) return
    const input: FacilityInput = { ...criteria, ...(kind === 'CHARGING' ? { chargerId: chosenId } : { parkingBayId: chosenId }) }
    setError('')
    setBusy('preview')
    try {
      const preview = await previewFacilityReservation(kind, input)
      setReviewed({ input, preview })
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa thể kiểm tra lựa chọn. Hãy thử lại.'))
    } finally {
      setBusy(null)
    }
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!reviewed || busy) return
    setBusy('create')
    setError('')
    try {
      if (!attempt.current || JSON.stringify(attempt.current.input) !== JSON.stringify(reviewed.input)) {
        attempt.current = { ...reviewed, key: crypto.randomUUID() }
      }
      storeRequest(storageKey, JSON.stringify(attempt.current))
      const reservation = await createFacilityReservation(kind, attempt.current.input, attempt.current.key)
      storeRequest(storageKey)
      navigate(`${facilityPage(kind)}/reservations/${encodeURIComponent(reservation.id)}`, {
        state: { notice: kind === 'PARKING' ? 'Đã xác nhận đặt chỗ đỗ.' : 'Đã xác nhận đặt lịch sạc.' },
      })
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      setError(serviceError(error, 'Chưa nhận được kết quả. Hãy gửi lại để kiểm tra cùng yêu cầu.'))
    } finally {
      setBusy(null)
    }
  }

  function chooseAlternative(next: Alternative) {
    if (busy) return
    setOrigin(null)
    setHubSlug(next.hub.slug)
    setImmediate(next.criteria.startsAt === undefined)
    if (next.criteria.startsAt) setStarts(bookingDateInput(next.criteria.startsAt))
    setEnds(bookingDateInput(next.criteria.endsAt))
    setCriteria(next.criteria)
    setChosenId(facilityResourceId(next.resource))
    setError('')
    result.retry()
  }

  if (reviewed) return (
    <section className="rental-panel facility-review" ref={reviewPanel} tabIndex={-1} aria-labelledby="review-heading">
      <div className="facility-heading">
        <span className="hub-card-icon"><Icon name={icon} size={22} /></span>
        <div><h2 id="review-heading">{kind === 'PARKING' ? 'Xem lại yêu cầu đặt chỗ' : 'Xem lại yêu cầu đặt lịch sạc'}</h2><p>{reviewed.preview.hub.name}</p></div>
      </div>
      <dl className="rental-facts">
        <div><dt>Tài nguyên</dt><dd>{facilityResourceName(reviewed.preview)}</dd></div>
        {reviewed.preview.charger && <div><dt>Chỗ đỗ đi kèm</dt><dd>{reviewed.preview.parkingBay.code}</dd></div>}
        <div><dt>Loại xe</dt><dd>{vehicleTypeLabels[reviewed.preview.vehicleType]}</dd></div>
        <div><dt>Bắt đầu</dt><dd>{reviewed.input.startsAt ? formatBookingTime(reviewed.preview.startsAt) : 'Khi hệ thống xác nhận'}</dd></div>
        <div><dt>Kết thúc</dt><dd>{formatBookingTime(reviewed.preview.endsAt)}</dd></div>
        {reviewed.input.startsAt && reviewed.preview.arrivalExpiresAt && <div><dt>Hạn đến check-in</dt><dd>{formatBookingTime(reviewed.preview.arrivalExpiresAt)}</dd></div>}
      </dl>
      <p className="rental-hint">Hệ thống kiểm tra lại tài nguyên và khung giờ khi xác nhận.</p>
      <form className="rental-form" aria-busy={busy === 'create'} onSubmit={confirm}>
        {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
        <div className="rental-actions">
          <button className="button button-primary" type="submit" disabled={!!busy}>{busy === 'create' ? 'Đang xác nhận…' : action}</button>
          <button className="button button-secondary" type="button" disabled={!!busy} onClick={() => {
            setReviewed(null)
            setError('')
            result.retry()
          }}>Chỉnh lại lựa chọn</button>
        </div>
      </form>
    </section>
  )

  return (
    <>
      {hubs.status === 'loading' && <Loading message="Đang tải danh sách Hub…" />}
      {hubs.status === 'error' && <LoadError retry={hubs.retry} message="Không thể tải danh sách Hub." />}
      {hubs.status === 'success' && (catalog.length ? (
        <FacilityLocation kind={kind} hubs={catalog} origin={origin} selectedSlug={hubSlug} setOrigin={selectOrigin} selectHub={selectHub} />
      ) : <Empty title="Chưa có Hub trong danh sách" />)}
      <section className="page-section" aria-labelledby="facility-search-heading">
        <div className="section-heading"><h2 id="facility-search-heading">{hub ? `Khung giờ tại ${hub.name}` : `Kiểm tra ${object}`}</h2>
          {hub && <StatusPill status={kind === 'PARKING' ? hub.parkingStatus : hub.chargingStatus} />}
        </div>
        {!hub && hubs.status === 'success' && catalog.length > 0 && <Empty title="Chọn Hub để kiểm tra khung giờ" description="Bạn có thể chọn Hub trên bản đồ hoặc trong danh sách." />}
        {hub && <form className="rental-panel rental-form facility-period" onSubmit={checkPeriod} noValidate>
          <fieldset disabled={!!busy}>
            <div className="facility-period-fields">
              <label>Loại xe<select name="vehicleType" value={vehicleType} onChange={(event) => { setVehicleType(event.target.value as VehicleType); revise() }}>
                {Object.entries(vehicleTypeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select></label>
              {!immediate && <label>Bắt đầu<input name="startsAt" type="datetime-local" value={starts} onChange={(event) => { setStarts(event.target.value); revise() }} /></label>}
              <label>Kết thúc<input name="endsAt" type="datetime-local" value={ends} onChange={(event) => { setEnds(event.target.value); revise() }} /></label>
            </div>
            {kind === 'PARKING' && <label className="rental-check facility-immediate"><input name="immediate" type="checkbox" checked={immediate}
              onChange={(event) => { setImmediate(event.target.checked); revise() }} /> Đỗ ngay sau khi xác nhận</label>}
          </fieldset>
          <div className="rental-actions"><button type="submit" className="button button-primary" disabled={!!busy || result.status === 'loading'}>Kiểm tra khung giờ</button><p className="rental-hint">Giờ Việt Nam (UTC+7)</p></div>
        </form>}
        {error && <p className="account-feedback account-feedback-error facility-feedback" role="alert">{error}</p>}
        {(result.status === 'loading' || unauthorized) && <Loading message={`Đang kiểm tra ${object}…`} />}
        {result.status === 'error' && !unauthorized && <LoadError retry={result.retry} message={serviceError(result.error, 'Không thể kiểm tra lịch tài nguyên.')} />}
        {result.status === 'success' && criteria && <div className="facility-result">
          {resources.length > 0
            ? <ResourceList resources={resources} chosenId={chosenId} busy={!!busy} select={(id) => { setChosenId(id); setError('') }} />
            : <Empty title={`Hub chưa có ${object} để hiển thị`} />}
          {selected && <ResourceDetails resource={selected} criteria={criteria} checking={busy === 'preview'} onPreview={previewSelection} />}
          {(!resources.some((resource) => resource.available) || error || kind === 'CHARGING' && selected) && (
            <FacilityAlternatives key={`${JSON.stringify(criteria)}:${chosenId}`} kind={kind} criteria={criteria} hubs={catalog}
              preferredId={selected ? chosenId : undefined} disabled={!!busy} choose={chooseAlternative} />
          )}
        </div>}
      </section>
    </>
  )
}

function ResourceList({ resources, chosenId, busy, select }: {
  resources: FacilityResource[]
  chosenId: string
  busy: boolean
  select: (id: string) => void
}) {
  const count = resources.filter((resource) => resource.available).length
  return <>
    <p className="result-count" role="status">{count}/{resources.length} tài nguyên nhận đặt trong khung giờ đã chọn</p>
    <ul className="facility-resources">{resources.map((resource) => {
      const id = facilityResourceId(resource)
      return <li key={id}><button type="button" className="discovery-hub facility-resource" aria-label={facilityResourceName(resource)}
        aria-pressed={id === chosenId} disabled={busy} onClick={() => select(id)}>
        <span className="discovery-hub-detail">
          <strong>{facilityResourceName(resource)}</strong>
          <small>{resource.charger ? `${vehicleTypeLabels[resource.charger.vehicleType]} · Chỗ ${resource.parkingBay.code}` : 'Chỗ đỗ cá nhân'}</small>
        </span>
        <span className={`facility-slot ${resource.available ? 'facility-slot-open' : ''}`}>{resource.available ? 'Nhận đặt' : 'Không nhận đặt'}</span>
      </button></li>
    })}</ul>
  </>
}

function ResourceDetails({ resource, criteria, checking, onPreview }: {
  resource: FacilityResource
  criteria: FacilityQuery
  checking: boolean
  onPreview: () => void
}) {
  return <section className="rental-panel facility-resource-details" aria-labelledby="facility-resource-title">
    <div className="rental-card-heading"><h3 id="facility-resource-title">{facilityResourceName(resource)}</h3>
      <StatusPill status={resource.charger?.status ?? resource.parkingBay.status} prefix="Trong khung giờ" />
    </div>
    <dl className="rental-facts">
      {resource.charger && <>
        <div><dt>Loại xe tương thích</dt><dd>{vehicleTypeLabels[resource.charger.vehicleType]}</dd></div>
        <div><dt>Chỗ đỗ liên kết</dt><dd>{resource.parkingBay.code}</dd></div>
      </>}
      <div><dt>Bắt đầu</dt><dd>{criteria.startsAt ? formatBookingTime(criteria.startsAt) : 'Khi hệ thống xác nhận'}</dd></div>
      <div><dt>Kết thúc</dt><dd>{formatBookingTime(criteria.endsAt)}</dd></div>
    </dl>
    {resource.reason && <p className="account-feedback account-feedback-error" role="status">{resource.reason}</p>}
    {resource.available && <button type="button" className="button button-primary" disabled={checking} onClick={onPreview}>{checking ? 'Đang kiểm tra lựa chọn…' : 'Kiểm tra lựa chọn'}</button>}
  </section>
}

interface Alternative { hub: HubSummary; criteria: FacilityQuery; resource: FacilityResource }
type AlternativesState = { status: 'idle' | 'loading' | 'error' } | { status: 'success'; options: Alternative[] }

function FacilityAlternatives({ kind, criteria, hubs, preferredId, disabled, choose }: {
  kind: FacilityKind
  criteria: FacilityQuery
  hubs: HubSummary[]
  preferredId?: string
  disabled: boolean
  choose: (next: Alternative) => void
}) {
  const { expireSession } = useAuth()
  const [state, setState] = useState<AlternativesState>({ status: 'idle' })

  async function load() {
    setState({ status: 'loading' })
    const now = Date.now()
    const originalStart = criteria.startsAt ? Date.parse(criteria.startsAt) : now
    const duration = Date.parse(criteria.endsAt) - originalStart
    const sameHub = hubs.find((hub) => hub.id === criteria.hubId)
    const searches: { hub: HubSummary; criteria: FacilityQuery; preferredId?: string }[] = hubs
      .filter((hub) => hub.id !== criteria.hubId && (kind === 'PARKING' ? hub.parkingStatus : hub.chargingStatus) === 'AVAILABLE')
      .slice(0, 5)
      .map((hub) => ({ hub, criteria: { ...criteria, hubId: hub.id } }))
    if (sameHub && duration > 0) {
      for (const hours of [1, 2]) {
        const later = Math.max(originalStart, now) + hours * 60 * 60_000
        const startsAt = bookingTimestamp(bookingDateInput(later))
        const endsAt = bookingTimestamp(bookingDateInput(later + duration))
        if (startsAt && endsAt) searches.push({ hub: sameHub, criteria: { ...criteria, startsAt, endsAt }, preferredId })
      }
    }
    const results = await Promise.allSettled(searches.map(async (option) => {
      const available = (await findFacilityAvailability(kind, option.criteria)).filter((resource) => resource.available)
      const preferred = available.find((resource) => facilityResourceId(resource) === option.preferredId)
      return { ...option, resource: preferred ?? available[0] }
    }))
    if (results.some((result) => result.status === 'rejected' && isExpiredSession(result.reason))) {
      expireSession()
      return
    }
    const options = results.flatMap((result) => result.status === 'fulfilled' && result.value.resource
      ? [{ ...result.value, resource: result.value.resource }] : [])
    const failed = results.some((result) => result.status === 'rejected' && !(result.reason instanceof ApiError && result.reason.status === 400))
    setState(options.length || !failed ? { status: 'success', options } : { status: 'error' })
  }

  return <section className="rental-panel facility-alternatives">
    <h3>Hub và khung giờ khác</h3>
    <p className="rental-hint">Kiểm tra cùng khung giờ ở Hub khác hoặc lùi giờ tại Hub đã chọn.</p>
    {state.status === 'idle' && <button type="button" className="button button-secondary" onClick={load} disabled={disabled}>Tìm phương án khác</button>}
    {state.status === 'loading' && <Loading message="Đang kiểm tra phương án khác…" />}
    {state.status === 'error' && <LoadError retry={load} message="Chưa tải được phương án khác." />}
    {state.status === 'success' && (state.options.length > 0 ? <ul className="facility-resources">
      {state.options.map((option) => <li key={`${option.hub.id}:${option.criteria.startsAt}`}><button type="button" className="discovery-hub" disabled={disabled} onClick={() => choose(option)}>
        <span className="discovery-hub-detail"><strong>{option.hub.name}</strong>
          <small>{facilityResourceName(option.resource)}</small>
          <small>{option.criteria.startsAt ? formatBookingTime(option.criteria.startsAt) : 'Đỗ ngay'} → {formatBookingTime(option.criteria.endsAt)}</small>
        </span><Icon name="arrow" size={17} />
      </button></li>)}
    </ul> : <Empty title="Chưa có phương án phù hợp" description="Chọn Hub khác hoặc điều chỉnh khung giờ." />)}
  </section>
}
