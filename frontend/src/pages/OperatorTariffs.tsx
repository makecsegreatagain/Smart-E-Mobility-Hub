import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError } from '../api'
import { useAuth } from '../auth'
import { bookingDateInput, bookingTimestamp, formatBookingTime } from '../booking-time'
import { Empty } from '../components/StateMessage'
import { createTariff, type Tariff, type TariffHistory } from '../operator-api'
import { useApiData } from '../useApiData'
import { isExpiredSession, serviceError } from './facility-ui'
import { OperatorNav } from './OperatorNav'
import { OperatorHeading, serviceLabels, SnapshotTime, vnd } from './operator-ui'
import { knownOption, SupportLoadState } from './support-ui'

export default function OperatorTariffs() {
  const [search, setSearch] = useSearchParams()
  const service = knownOption(serviceLabels, search.get('service')) || 'RENTAL'
  const result = useApiData<TariffHistory>(`/operator/tariffs?service=${service}`)
  const [notice, setNotice] = useState('')
  const [pending, setPending] = useState(false)

  function saved(tariff: Tariff) {
    setNotice(`Đã lưu biểu giá phiên bản ${tariff.version}.`)
    result.retry()
  }

  return <>
    <OperatorHeading title="Biểu giá mô phỏng" description="Quản lý giá cố định và thời điểm áp dụng theo dịch vụ."
      actions={<button className="button button-secondary" type="button" onClick={result.retry} disabled={pending || result.status === 'loading'}>Làm mới dữ liệu</button>} />
    <OperatorNav current="tariffs" />
    <div className="operator-filters"><label>Dịch vụ<select name="service" value={service} disabled={pending} onChange={(event) => {
      setNotice('')
      setSearch({ service: event.target.value }, { replace: true })
    }}>{Object.entries(serviceLabels).map(([value, label]) => <option value={value} key={value}>{label}</option>)}</select></label></div>
    {notice && <p className="account-feedback rental-notice" role="status">{notice}</p>}
    <SupportLoadState result={result} loading="Đang tải biểu giá…" error="Chưa tải được biểu giá." />
    {result.status === 'success' && <>
      <SnapshotTime value={result.data.asOf} />
      <div className="operator-two-column">
        <CurrentTariff tariff={result.data.current} />
        <TariffForm key={`${service}:${result.data.versions[0]?.version ?? 0}`} history={result.data}
          pending={pending} setPending={setPending} refresh={result.retry} onSaved={saved} />
      </div>
      <TariffVersions history={result.data} />
    </>}
  </>
}

function CurrentTariff({ tariff }: { tariff: Tariff | null }) {
  return <section className="rental-panel operator-panel" aria-labelledby="current-tariff-title">
    <h2 id="current-tariff-title">Giá đang áp dụng</h2>
    {tariff ? <>
      <dl className="rental-facts">
        <div><dt>Giá mỗi khoản thu</dt><dd>{vnd.format(tariff.amountVnd)}</dd></div>
        <div><dt>Phiên bản</dt><dd>{tariff.version}</dd></div>
        <div><dt>Mã biểu giá</dt><dd>{tariff.tariffCode}</dd></div>
        <div><dt>Bắt đầu hiệu lực</dt><dd><time dateTime={tariff.effectiveAt}>{formatBookingTime(tariff.effectiveAt)}</time></dd></div>
      </dl>
      <p className="operator-note operator-empty-gap">Khoản thu đã khởi tạo giữ nguyên số tiền và phiên bản giá đã ghi nhận.</p>
    </> : <Empty title="Chưa có biểu giá hiệu lực" />}
  </section>
}

function TariffForm({ history, pending, setPending, refresh, onSaved }: {
  history: TariffHistory; pending: boolean; setPending: (value: boolean) => void; refresh: () => void; onSaved: (tariff: Tariff) => void
}) {
  const [amount, setAmount] = useState('')
  const [immediate, setImmediate] = useState(true)
  const [effective, setEffective] = useState(() => bookingDateInput(Date.now() + 86_400_000))
  const [proposal, setProposal] = useState<{ amountVnd: number; effectiveAt?: string }>()
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const { expireSession } = useAuth()

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const amountVnd = Number(amount)
    if (!/^\d+$/.test(amount.trim()) || !Number.isSafeInteger(amountVnd) || amountVnd < 0 || amountVnd > 2_147_483_647) {
      setError('Nhập số tiền nguyên từ 0 đến 2.147.483.647 đồng.')
      return
    }
    const effectiveAt = immediate ? undefined : bookingTimestamp(effective)
    if (effectiveAt === null || (effectiveAt && Date.parse(effectiveAt) <= Date.now())) {
      setError('Chọn thời điểm hiệu lực trong tương lai hoặc dùng hiệu lực ngay.')
      return
    }
    setError('')
    setConflict(false)
    setProposal({ amountVnd, effectiveAt })
  }

  function clearProposal() {
    setProposal(undefined)
    setConflict(false)
    setError('')
  }

  async function confirm() {
    if (!proposal || pending || conflict) return
    setError('')
    setPending(true)
    try {
      onSaved(await createTariff({
        service: history.service, expectedVersion: history.versions[0]?.version ?? 0, ...proposal,
      }))
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && /VERSION/.test(error.code ?? '')) setConflict(true)
      setError(serviceError(error, 'Chưa lưu được biểu giá.'))
    } finally {
      setPending(false)
    }
  }

  return <section className="rental-panel operator-panel" aria-labelledby="new-tariff-title">
    <h2 id="new-tariff-title">Tạo phiên bản giá</h2>
    <form className="rental-form operator-form" aria-busy={pending} noValidate onSubmit={preview}>
      <fieldset disabled={pending}>
        <label>Giá mô phỏng (VND)
          <input name="amountVnd" type="number" inputMode="numeric" min="0" max="2147483647" step="1" required value={amount}
            onChange={(event) => { setAmount(event.target.value); clearProposal() }} />
        </label>
        <label className="rental-check"><input type="checkbox" name="immediate" checked={immediate}
          onChange={(event) => { setImmediate(event.target.checked); clearProposal() }} /> Hiệu lực ngay khi lưu</label>
        {!immediate && <label className="operator-date-field">Bắt đầu hiệu lực
          <input name="effectiveAt" type="datetime-local" required value={effective} onChange={(event) => { setEffective(event.target.value); clearProposal() }} />
          <small>Giờ Việt Nam (UTC+7)</small>
        </label>}
      </fieldset>
      <div className="rental-actions"><button className="button button-secondary" type="submit" disabled={pending}>Xem lại biểu giá</button></div>
    </form>
    {proposal && <div className="operator-affected" aria-labelledby="tariff-preview-title">
      <h3 id="tariff-preview-title">Xác nhận phiên bản mới</h3>
      <p>{serviceLabels[history.service]} · {vnd.format(proposal.amountVnd)}</p>
      <p className="operator-note">Hiệu lực {proposal.effectiveAt ? formatBookingTime(proposal.effectiveAt) : 'ngay khi lưu'}.</p>
      <div className="operator-actions">
        {conflict ? <button className="button button-secondary" type="button" onClick={refresh}>Tải bản mới</button>
          : <button className="button button-primary" type="button" disabled={pending} onClick={() => { void confirm() }}>Xác nhận lưu biểu giá</button>}
        <button className="text-link" type="button" disabled={pending} onClick={clearProposal}>Quay lại</button>
      </div>
    </div>}
    {error && <p className="account-feedback account-feedback-error operator-empty-gap" role="alert">{error}</p>}
  </section>
}

function TariffVersions({ history }: { history: TariffHistory }) {
  return <section className="page-section operator-section" aria-labelledby="tariff-history-title">
    <div className="section-heading"><h2 id="tariff-history-title">Lịch sử phiên bản</h2></div>
    {history.versions.length ? <div className="table-scroll" tabIndex={0} role="region" aria-label="Lịch sử biểu giá">
      <table className="inventory-table">
        <thead><tr><th scope="col">Phiên bản</th><th scope="col">Giá (VND)</th><th scope="col">Bắt đầu hiệu lực</th><th scope="col">Đã tạo lúc</th><th scope="col">Trạng thái</th></tr></thead>
        <tbody>{history.versions.map((tariff) => <tr key={tariff.id}>
          <th scope="row">{tariff.version}<small>{tariff.tariffCode}</small></th>
          <td>{vnd.format(tariff.amountVnd)}</td>
          <td><time dateTime={tariff.effectiveAt}>{formatBookingTime(tariff.effectiveAt)}</time></td>
          <td><time dateTime={tariff.createdAt}>{formatBookingTime(tariff.createdAt)}</time></td>
          <td>{history.current?.id === tariff.id ? 'Đang áp dụng' : Date.parse(tariff.effectiveAt) > Date.parse(history.asOf) ? 'Chờ hiệu lực' : 'Đã qua'}</td>
        </tr>)}</tbody>
      </table>
    </div> : <Empty title="Chưa có phiên bản biểu giá" />}
  </section>
}
