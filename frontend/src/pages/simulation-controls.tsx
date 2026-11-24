import type { FormEvent, ReactNode } from 'react'
import type { VehicleType } from '../api'
import { Icon } from '../components/Icon'
import { vehicleTypeLabels } from '../components/Inventory'
import type { SimulationHub, SimulationOptions, SimulationScenario, SimulationSnapshot } from '../simulation-api'

type BaseScenario = Pick<SimulationScenario, 'durationHours' | 'seed' | 'syntheticRequestsPerHour'>

function ranges({ limits }: SimulationOptions): Record<
  'durationHours' | 'seed' | 'syntheticRequestsPerHour' | 'vehicleDelta' | 'speedPercent' | 'demandPercent'
    | 'parkingDelta' | 'hubPowerKw' | 'chargerPowerKw' | 'disabledChargers', [number, number]
> {
  return {
    durationHours: [limits.minDurationHours, limits.maxDurationHours],
    seed: [0, 4_294_967_295],
    syntheticRequestsPerHour: [0, limits.maxSyntheticRequestsPerHour],
    vehicleDelta: [-limits.maxVehicleDelta, limits.maxVehicleDelta],
    speedPercent: [limits.minSpeedPercent, limits.maxSpeedPercent],
    demandPercent: [limits.minDemandPercent, limits.maxDemandPercent],
    parkingDelta: [-limits.maxParkingDelta, limits.maxParkingDelta],
    hubPowerKw: [0, limits.maxHubPowerKw],
    chargerPowerKw: [0, limits.maxChargerPowerKw],
    disabledChargers: [0, limits.maxDisabledChargers],
  }
}

export interface SimulationDraft {
  hubId: string
  durationHours: string
  seed: string
  syntheticRequestsPerHour: string
  vehicles: { enabled: boolean; hubId: string; vehicleType: VehicleType; delta: string }
  speed: { enabled: boolean; bicycle: string; motorcycle: string }
  demand: { enabled: boolean; percent: string; hubId: string; peak: boolean; startHour: string; endHour: string }
  parking: { enabled: boolean; hubId: string; delta: string }
  charging: { enabled: boolean; hubId: string; hubPowerKw: string; chargerPowerKw: string; disabledChargers: string }
}

export function simulationDraft(defaults: BaseScenario, hubId: string): SimulationDraft {
  return {
    hubId: '',
    durationHours: String(defaults.durationHours),
    seed: String(defaults.seed),
    syntheticRequestsPerHour: String(defaults.syntheticRequestsPerHour),
    vehicles: { enabled: false, hubId, vehicleType: 'ELECTRIC_BICYCLE', delta: '2' },
    speed: { enabled: false, bicycle: '-20', motorcycle: '-20' },
    demand: { enabled: false, percent: '50', hubId: '', peak: true, startHour: '7', endHour: '9' },
    parking: { enabled: false, hubId, delta: '1' },
    charging: { enabled: false, hubId, hubPowerKw: '1', chargerPowerKw: '', disabledChargers: '' },
  }
}

const presetOptions = [
  { id: 'vehicles', label: 'Tăng nguồn xe', detail: '+2 xe đạp điện tại một Hub', icon: 'bike' },
  { id: 'demand', label: 'Giờ cao điểm', detail: '+50% lượt đặt từ 07:00 đến 09:00', icon: 'clock' },
  { id: 'speed', label: 'Di chuyển chậm', detail: '−20% tốc độ cả hai loại xe', icon: 'map' },
  { id: 'charging', label: 'Đổi công suất sạc', detail: 'Giới hạn tổng Hub còn 1 kW', icon: 'plug' },
] as const

export type PresetId = (typeof presetOptions)[number]['id']

export function applySimulationPreset(id: PresetId, current: SimulationDraft, options: SimulationOptions, hubs: SimulationHub[]): SimulationDraft {
  const hubId = hubs.some((hub) => hub.id === current.hubId) ? current.hubId : hubs[0]?.id ?? ''
  const defaults = simulationDraft(options.defaults, hubId)
  const next = { ...defaults, hubId: current.hubId, durationHours: current.durationHours, seed: current.seed, syntheticRequestsPerHour: current.syntheticRequestsPerHour }
  if (id === 'demand') next.durationHours = String(Math.min(options.limits.maxDurationHours, Math.max(24, Number(current.durationHours) || 0)))
  return { ...next, [id]: { ...next[id], enabled: true } }
}

export function SimulationPresets({ apply, disabled }: { apply: (id: PresetId) => void; disabled: boolean }) {
  return <section aria-labelledby="simulation-presets" className="simulation-presets page-section">
    <div className="simulation-section-title"><h2 id="simulation-presets">Kịch bản mẫu</h2><p>Nạp cấu hình để chỉnh sửa hoặc chạy.</p></div>
    <div className="simulation-preset-grid">
      {presetOptions.map(({ id, label, detail, icon }) => <button key={id} type="button" className="simulation-preset"
        data-preset={id} onClick={() => apply(id)} disabled={disabled}>
        <span className="simulation-preset-icon"><Icon name={icon} size={20} /></span>
        <span><strong>{label}</strong><small>{detail}</small></span>
        <Icon name="arrow" size={15} className="simulation-preset-arrow" />
      </button>)}
    </div>
  </section>
}

function readNumber(raw: string, label: string, [min, max]: [number, number], integer = true) {
  const value = Number(raw)
  const validPrecision = integer ? Number.isInteger(value) : Math.abs(value * 1000 - Math.round(value * 1000)) <= 1e-7
  if (raw.trim() === '' || !Number.isFinite(value) || value < min || value > max || !validPrecision) {
    const detail = integer ? 'số nguyên' : 'số có tối đa 3 chữ số thập phân'
    throw new Error(`${label} phải là ${detail} từ ${min} đến ${max}.`)
  }
  return value
}

export function readSimulationDraft(draft: SimulationDraft, options: SimulationOptions, hubs: SimulationHub[]): SimulationScenario {
  const limits = ranges(options)
  function readHub(value: string) {
    if (!hubs.some(({ id }) => id === value)) throw new Error('Hãy chọn Hub hợp lệ cho thay đổi đã bật.')
    return value
  }
  const scenario: SimulationScenario = {
    hubId: draft.hubId ? readHub(draft.hubId) : undefined,
    durationHours: readNumber(draft.durationHours, 'Thời lượng mô phỏng', limits.durationHours),
    seed: readNumber(draft.seed, 'Seed', limits.seed),
    syntheticRequestsPerHour: readNumber(draft.syntheticRequestsPerHour, 'Nhu cầu tổng hợp mỗi giờ', limits.syntheticRequestsPerHour),
  }
  if (draft.vehicles.enabled) scenario.vehicles = [{
    hubId: readHub(draft.vehicles.hubId),
    vehicleType: draft.vehicles.vehicleType,
    delta: readNumber(draft.vehicles.delta, 'Số xe thay đổi', limits.vehicleDelta),
  }]
  if (draft.speed.enabled) scenario.speed = [
    { vehicleType: 'ELECTRIC_BICYCLE', percent: readNumber(draft.speed.bicycle, 'Tốc độ xe đạp điện', limits.speedPercent) },
    { vehicleType: 'ELECTRIC_MOTORCYCLE', percent: readNumber(draft.speed.motorcycle, 'Tốc độ xe máy điện', limits.speedPercent) },
  ]
  if (draft.demand.enabled) {
    const peak = draft.demand.peak ? {
      startHour: readNumber(draft.demand.startHour, 'Giờ bắt đầu cao điểm', [0, 23]),
      endHour: readNumber(draft.demand.endHour, 'Giờ kết thúc cao điểm', [1, 24]),
    } : undefined
    if (peak && peak.startHour >= peak.endHour) throw new Error('Giờ kết thúc cao điểm phải sau giờ bắt đầu trong cùng ngày.')
    if (scenario.hubId && draft.demand.hubId && scenario.hubId !== draft.demand.hubId) {
      throw new Error('Hub thay đổi nhu cầu phải nằm trong phạm vi xuất phát đã chọn.')
    }
    scenario.demand = {
      percent: readNumber(draft.demand.percent, 'Nhu cầu thay đổi', limits.demandPercent),
      hubId: draft.demand.hubId ? readHub(draft.demand.hubId) : undefined,
      peak,
    }
  }
  if (draft.parking.enabled) scenario.parking = [{
    hubId: readHub(draft.parking.hubId),
    delta: readNumber(draft.parking.delta, 'Số chỗ đỗ thay đổi', limits.parkingDelta),
  }]
  if (draft.charging.enabled) {
    const { hubPowerKw, chargerPowerKw, disabledChargers } = draft.charging
    if (!hubPowerKw.trim() && !chargerPowerKw.trim() && !disabledChargers.trim()) throw new Error('Nhập ít nhất một thay đổi cho sạc.')
    scenario.charging = [{
      hubId: readHub(draft.charging.hubId),
      hubPowerKw: hubPowerKw.trim() ? readNumber(hubPowerKw, 'Công suất Hub', limits.hubPowerKw, false) : undefined,
      chargerPowerKw: chargerPowerKw.trim() ? readNumber(chargerPowerKw, 'Công suất một bộ sạc', limits.chargerPowerKw, false) : undefined,
      disabledChargers: disabledChargers.trim() ? readNumber(disabledChargers, 'Số bộ sạc ngưng', limits.disabledChargers) : undefined,
    }]
  }
  return scenario
}

function HubField({ name, value, set, hubs, all }: {
  name: string; value: string; set: (value: string) => void; hubs: SimulationHub[]; all?: string
}) {
  return <select name={name} value={value} onChange={(event) => set(event.target.value)}>
    {all ? <option value="">{all}</option> : <option value="">Chọn Hub</option>}
    {hubs.map(({ id, name: title }) => <option key={id} value={id}>{title}</option>)}
  </select>
}

function NumberField({ name, label, value, set, range, step = 1, placeholder, optional }: {
  name: string; label: string; value: string; set: (value: string) => void
  range: [number, number]; step?: number; placeholder?: string; optional?: boolean
}) {
  return <label>{label}<input name={name} type="number" value={value} min={range[0]} max={range[1]} step={step}
    placeholder={placeholder} required={!optional} onChange={(event) => set(event.target.value)} />
    <small>{range[0]} đến {range[1]}</small>
  </label>
}

function ChangeFields({ id, label, enabled, toggle, note, children }: {
  id: string; label: string; enabled: boolean; toggle: (value: boolean) => void; note?: string; children: ReactNode
}) {
  return <div className={`simulation-option${enabled ? ' simulation-option-active' : ''}`}>
    <label className="simulation-option-toggle"><input name={`enable-${id}`} type="checkbox" checked={enabled}
      onChange={(event) => toggle(event.target.checked)} aria-controls={`simulation-change-${id}`} /> {label}</label>
    <div id={`simulation-change-${id}`} hidden={!enabled}>
      {enabled && <div className="simulation-field-grid simulation-change-grid">{children}</div>}
      {enabled && note && <p className="operator-note">{note}</p>}
    </div>
  </div>
}

export function SimulationForm({ draft, set, options, hubs, vehicleSupply, busy, ready, onRun, onValidate, onReset, hasResult }: {
  draft: SimulationDraft; set: (value: SimulationDraft) => void; options: SimulationOptions; hubs: SimulationHub[]
  vehicleSupply?: SimulationSnapshot['vehicleSupply']
  busy: boolean; ready: boolean; onRun: () => void; onValidate: () => void; onReset: () => void; hasResult: boolean
}) {
  const limits = ranges(options)
  const field = <K extends keyof SimulationDraft>(key: K, value: SimulationDraft[K]) => set({ ...draft, [key]: value })
  const change = <K extends 'vehicles' | 'speed' | 'demand' | 'parking' | 'charging'>(key: K, value: Partial<SimulationDraft[K]>) =>
    field(key, { ...draft[key], ...value })
  const operationalSupply = vehicleSupply?.find(({ hubId, vehicleType }) => hubId === draft.vehicles.hubId && vehicleType === draft.vehicles.vehicleType)
  const fleetChange = Number(draft.vehicles.delta)
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    onRun()
  }

  return <form id="simulation-configuration" className="rental-panel operator-panel rental-form simulation-form" noValidate onSubmit={submit}>
    <h2>Cấu hình kịch bản</h2>
    <fieldset disabled={busy} className="simulation-fields">
      <legend>Phạm vi và nhu cầu nền</legend>
      <div className="simulation-field-grid">
        <label>Hub xuất phát<HubField name="hubId" value={draft.hubId} set={(value) => field('hubId', value)} hubs={hubs} all="Toàn mạng lưới" /></label>
        <NumberField name="durationHours" label="Thời lượng từ snapshot (giờ)" value={draft.durationHours}
          set={(value) => field('durationHours', value)} range={limits.durationHours} />
        <NumberField name="seed" label="Seed ngẫu nhiên" value={draft.seed} set={(value) => field('seed', value)} range={limits.seed} />
        <NumberField name="syntheticRequestsPerHour" label="Nhu cầu tổng hợp (lượt/Hub/giờ)" value={draft.syntheticRequestsPerHour}
          set={(value) => field('syntheticRequestsPerHour', value)} range={limits.syntheticRequestsPerHour} />
      </div>
      <p className="operator-note">Hub xuất phát giới hạn nguồn nhu cầu. Hành trình có thể kết thúc ở Hub khác. Mức nhu cầu tổng hợp dùng khi dữ liệu lịch sử chưa đủ.</p>
    </fieldset>
    <fieldset disabled={busy} className="simulation-fields">
      <legend>Thay đổi ở Scenario</legend>
      <ChangeFields id="vehicles" label="Nguồn xe" enabled={draft.vehicles.enabled} toggle={(enabled) => change('vehicles', { enabled })}
        note="Số dương thêm xe giả định. Số âm chỉ loại xe đủ điều kiện và chưa có cam kết.">
        <label>Hub áp dụng<HubField name="vehicleHubId" value={draft.vehicles.hubId} set={(hubId) => change('vehicles', { hubId })} hubs={hubs} /></label>
        <label>Loại xe<select name="vehicleType" value={draft.vehicles.vehicleType}
          onChange={(event) => change('vehicles', { vehicleType: event.target.value as VehicleType })}>
          {options.vehicleTypes.map((value) => <option key={value} value={value}>{vehicleTypeLabels[value]}</option>)}
        </select></label>
        <NumberField name="vehicleDelta" label="Thay đổi (xe)" value={draft.vehicles.delta} set={(delta) => change('vehicles', { delta })} range={limits.vehicleDelta} />
        {operationalSupply && <dl className="simulation-supply-facts" aria-label="Nguồn xe theo Hub và loại xe">
          <div><dt>Xe vận hành trong snapshot</dt><dd>{operationalSupply.total}</dd></div>
          <div><dt>Có thể nhận lượt mới lúc chụp</dt><dd>{operationalSupply.available}</dd></div>
          <div><dt>{fleetChange < 0 ? 'Xe yêu cầu giảm' : 'Xe giả định bổ sung'}</dt>
            <dd>{Number.isInteger(fleetChange) ? Math.abs(fleetChange) : '—'}</dd></div>
        </dl>}
      </ChangeFields>
      <ChangeFields id="speed" label="Tốc độ di chuyển" enabled={draft.speed.enabled} toggle={(enabled) => change('speed', { enabled })}
        note="Thay đổi phần trăm so với tốc độ nền theo từng loại xe.">
        <NumberField name="bicycleSpeed" label="Xe đạp điện (%)" value={draft.speed.bicycle} set={(bicycle) => change('speed', { bicycle })} range={limits.speedPercent} />
        <NumberField name="motorcycleSpeed" label="Xe máy điện (%)" value={draft.speed.motorcycle} set={(motorcycle) => change('speed', { motorcycle })} range={limits.speedPercent} />
      </ChangeFields>
      <ChangeFields id="demand" label="Nhu cầu đặt xe" enabled={draft.demand.enabled} toggle={(enabled) => change('demand', { enabled })}
        note="Khung cao điểm áp dụng theo ngày và dùng giờ Việt Nam (UTC+7).">
        <NumberField name="demandPercent" label="Thay đổi nhu cầu (%)" value={draft.demand.percent} set={(percent) => change('demand', { percent })} range={limits.demandPercent} />
        <label>Hub áp dụng<HubField name="demandHubId" value={draft.demand.hubId} set={(hubId) => change('demand', { hubId })} hubs={hubs} all="Mọi Hub trong phạm vi" /></label>
        <label className="simulation-inline-check"><input name="peakOnly" type="checkbox" checked={draft.demand.peak}
          onChange={(event) => change('demand', { peak: event.target.checked })} /> Chỉ trong khung cao điểm</label>
        {draft.demand.peak && <>
          <NumberField name="peakStartHour" label="Bắt đầu cao điểm (giờ)" value={draft.demand.startHour} set={(startHour) => change('demand', { startHour })} range={[0, 23]} />
          <NumberField name="peakEndHour" label="Kết thúc cao điểm (giờ)" value={draft.demand.endHour} set={(endHour) => change('demand', { endHour })} range={[1, 24]} />
        </>}
      </ChangeFields>
      <ChangeFields id="parking" label="Sức chứa chỗ đỗ" enabled={draft.parking.enabled} toggle={(enabled) => change('parking', { enabled })}
        note="Chỗ đang chiếm dụng hoặc có cam kết được bảo toàn.">
        <label>Hub áp dụng<HubField name="parkingHubId" value={draft.parking.hubId} set={(hubId) => change('parking', { hubId })} hubs={hubs} /></label>
        <NumberField name="parkingDelta" label="Thay đổi (chỗ)" value={draft.parking.delta} set={(delta) => change('parking', { delta })} range={limits.parkingDelta} />
      </ChangeFields>
      <ChangeFields id="charging" label="Năng lực sạc" enabled={draft.charging.enabled} toggle={(enabled) => change('charging', { enabled })}
        note="Ô trống giữ giới hạn hiện tại. Cần có lịch sạc giao với kỳ mô phỏng để thấy thay đổi năng lượng.">
        <label>Hub áp dụng<HubField name="chargingHubId" value={draft.charging.hubId} set={(hubId) => change('charging', { hubId })} hubs={hubs} /></label>
        <NumberField name="hubPowerKw" label="Giới hạn tổng Hub (kW)" value={draft.charging.hubPowerKw}
          set={(hubPowerKw) => change('charging', { hubPowerKw })} range={limits.hubPowerKw} step={0.001} placeholder="Giữ nguyên" optional />
        <NumberField name="chargerPowerKw" label="Giới hạn mỗi bộ sạc (kW)" value={draft.charging.chargerPowerKw}
          set={(chargerPowerKw) => change('charging', { chargerPowerKw })} range={limits.chargerPowerKw} step={0.001} placeholder="Giữ nguyên" optional />
        <NumberField name="disabledChargers" label="Bộ sạc giả định tạm ngưng" value={draft.charging.disabledChargers}
          set={(disabledChargers) => change('charging', { disabledChargers })} range={limits.disabledChargers} placeholder="Giữ nguyên" optional />
      </ChangeFields>
    </fieldset>
    <div className="operator-actions simulation-form-actions">
      <button type="submit" className="button button-primary" disabled={busy || !ready}>
        <Icon name="chart" size={17} /> {hasResult ? 'Chạy lại mô phỏng' : 'Chạy mô phỏng'}
      </button>
      <button type="button" className="button button-secondary" disabled={busy || !ready} onClick={onValidate}>Kiểm tra kịch bản</button>
      <button type="button" className="text-link" disabled={busy} onClick={onReset}>Đặt lại cấu hình</button>
    </div>
  </form>
}
