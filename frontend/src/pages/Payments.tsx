import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError, confirmPayment, createPayment, type PaymentIntent, type PaymentOutcome, type PaymentQuote, type PaymentStatus, type PaymentTransaction } from '../api'
import { useAuth } from '../auth'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'
import { UserNav } from './User'
import { isExpiredSession, readStoredRequest, serviceError, storeRequest } from './facility-ui'
import { paymentLink } from './service-links'

const currency = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' })
const serviceNames: Record<PaymentIntent['service'], string> = { PARKING: 'Đặt chỗ đỗ', CHARGING: 'Đặt lịch sạc', RENTAL: 'Thuê xe' }
const paymentStatuses: Record<PaymentStatus | 'UNPAID', { label: string; tone: string }> = {
  UNPAID: { label: 'Chưa thanh toán', tone: 'reserved' },
  PENDING: { label: 'Chờ xác nhận', tone: 'reserved' },
  PAID: { label: 'Đã thanh toán', tone: 'available' },
  FAILED: { label: 'Thất bại', tone: 'unavailable' },
  CANCELLED: { label: 'Đã hủy giao dịch', tone: 'unavailable' },
}

function PaymentBadge({ status }: { status: keyof typeof paymentStatuses }) {
  const { tone, label } = paymentStatuses[status]
  return <span className={`status-pill status-${tone}`}><span aria-hidden="true" />{label}</span>
}

function reservationLink({ service, referenceId }: PaymentIntent) {
  const servicePath = service === 'RENTAL' ? '/user/bookings' : `/user/${service.toLowerCase()}/reservations`
  return `${servicePath}/${encodeURIComponent(referenceId)}`
}

function PaymentNote() {
  return <div className="payment-note" role="note"><Icon name="bolt" size={20} />
    <div><strong>Thanh toán mô phỏng</strong><p>Số tiền dùng biểu giá demo. Giao dịch chỉ phục vụ thử nghiệm, không thu tiền hay yêu cầu thông tin ngân hàng.</p></div>
  </div>
}

export function PaymentHistory() {
  const result = useApiData<PaymentTransaction[]>('/payments')
  const { expireSession } = useAuth()
  const expired = result.status === 'error' && isExpiredSession(result.error)
  useEffect(() => { if (expired) expireSession() }, [expired, expireSession])

  return <>
    <header className="page-heading"><h1>Lịch sử thanh toán</h1><p>Xem giao dịch mô phỏng đã tạo và kết quả từng lần xác nhận.</p></header>
    <UserNav current="payments" />
    <PaymentNote />
    {(result.status === 'loading' || expired) && <Loading message="Đang tải lịch sử thanh toán…" />}
    {result.status === 'error' && !expired && <LoadError retry={result.retry} message={serviceError(result.error, 'Chưa tải được lịch sử thanh toán.')} />}
    {result.status === 'success' && (result.data.length > 0 ? <section className="page-section" aria-labelledby="payment-list">
      <div className="section-heading"><h2 id="payment-list">Giao dịch của tôi</h2><button type="button" className="text-link" onClick={result.retry}>Làm mới</button></div>
      <ul className="rental-history">{result.data.map((transaction) => <li className="rental-panel" key={transaction.id}>
        <div className="rental-card-heading"><h3>{serviceNames[transaction.service]}</h3><PaymentBadge status={transaction.status} /></div>
        <p className="payment-amount">{currency.format(transaction.amountVnd)}</p>
        <p>{transaction.description}</p><p className="rental-booking-id">Mã giao dịch <strong>{transaction.id}</strong></p>
        <dl className="rental-facts">
          <div><dt>Khởi tạo</dt><dd>{formatBookingTime(transaction.createdAt)}</dd></div>
          {transaction.resolvedAt && <div><dt>Cập nhật kết quả</dt><dd>{formatBookingTime(transaction.resolvedAt)}</dd></div>}
        </dl>
        <Link className="text-link" to={paymentLink(transaction)}>{transaction.status === 'PENDING' ? 'Tiếp tục giao dịch' : 'Xem khoản thu'} <Icon name="arrow" size={16} /></Link>
      </li>)}</ul>
    </section> : <Empty title="Bạn chưa có giao dịch" description="Mở lượt đặt hoặc lượt thuê đủ điều kiện để xem khoản thu demo." />)}
  </>
}

export function PaymentPage() {
  const { service: rawService = '', referenceId = '' } = useParams()
  const { session } = useAuth()
  const service = rawService.toUpperCase()
  const intent = (service === 'PARKING' || service === 'CHARGING' || service === 'RENTAL') && /^[a-z0-9_-]{1,120}$/i.test(referenceId)
    ? { service, referenceId } as PaymentIntent : null
  return <>
    <header className="page-heading"><h1>Thanh toán mô phỏng</h1><p>Kiểm tra khoản thu demo và xác nhận kết quả giao dịch.</p></header>
    <UserNav current="payments" />
    <PaymentNote />
    {intent && session.status === 'authenticated' ? <PaymentContent key={`${session.account.id}:${service}:${referenceId}`}
      intent={intent} storageKey={`emobility:payment:${session.account.id}:${service}:${referenceId}`} />
      : <Empty title="Khoản thu không hợp lệ" description="Mở lượt đặt hoặc truy cập lịch sử thanh toán." />}
  </>
}

function PaymentContent({ intent, storageKey }: { intent: PaymentIntent; storageKey: string }) {
  const params = new URLSearchParams(intent)
  const result = useApiData<PaymentQuote>(`/payments/quote?${params}`)
  const { expireSession } = useAuth()
  const requestKey = useRef<string | null>(readStoredRequest(storageKey))
  const [pending, setPending] = useState(false)
  const [outcome, setOutcome] = useState<PaymentOutcome>('SUCCESS')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [noticeStatus, setNoticeStatus] = useState<PaymentStatus | null>(null)
  const expired = result.status === 'error' && isExpiredSession(result.error)
  useEffect(() => { if (expired) expireSession() }, [expired, expireSession])

  function clearRequest() {
    requestKey.current = null
    storeRequest(storageKey)
  }

  async function submit(event: FormEvent<HTMLFormElement>, quote: PaymentQuote) {
    event.preventDefault()
    if (pending) return
    setError('')
    setNotice('')
    setPending(true)
    try {
      if (quote.pendingTransactionId) {
        const payment = await confirmPayment(quote.pendingTransactionId, outcome)
        setNoticeStatus(payment.status)
        setNotice(payment.status === 'PAID' ? 'Đã thanh toán mô phỏng.' : payment.status === 'FAILED' ? 'Thanh toán mô phỏng thất bại.' : 'Đã hủy giao dịch mô phỏng.')
        setOutcome('SUCCESS')
      } else {
        requestKey.current ??= crypto.randomUUID()
        storeRequest(storageKey, requestKey.current)
        await createPayment({ ...intent, expectedTariffCode: quote.tariffCode, expectedAmountVnd: quote.amountVnd }, requestKey.current)
        setNoticeStatus('PENDING')
        setNotice('Đã khởi tạo giao dịch mô phỏng.')
      }
      clearRequest()
      result.retry()
    } catch (error) {
      if (isExpiredSession(error)) expireSession()
      if (error instanceof ApiError && error.status === 409) {
        clearRequest()
        result.retry()
      }
      setError(serviceError(error, 'Chưa nhận được kết quả giao dịch. Hãy thử lại.'))
    } finally {
      setPending(false)
    }
  }

  return <div className="page-section">
    {notice && <p className={`account-feedback rental-notice${noticeStatus === 'FAILED' ? ' account-feedback-error' : ''}`} role="status">{notice}</p>}
    {error && <p className="account-feedback account-feedback-error rental-notice" role="alert">{error}</p>}
    {(result.status === 'loading' || expired) && <Loading message="Đang tải khoản thu…" />}
    {result.status === 'error' && !expired && (result.error instanceof ApiError && result.error.status === 404
      ? <Empty title="Không tìm thấy khoản thu" description="Kiểm tra lượt đặt trong tài khoản của bạn." />
      : <LoadError retry={result.retry} message={serviceError(result.error, 'Chưa tải được khoản thu.')} />)}
    {result.status === 'success' && <div className="rental-layout">
      <section className="rental-panel" aria-labelledby="payment-service-name">
        <div className="rental-card-heading"><h2 id="payment-service-name">{serviceNames[result.data.service]}</h2><PaymentBadge status={result.data.status} /></div>
        <p>{result.data.description}</p>
        <p className="payment-amount">{currency.format(result.data.amountVnd)}</p>
        <dl className="rental-facts">
          <div><dt>Mã dịch vụ</dt><dd>{result.data.referenceId}</dd></div>
          <div><dt>Biểu giá demo</dt><dd>{result.data.tariffCode}</dd></div>
        </dl>
        <Link className="text-link" to={reservationLink(intent)}>Về chi tiết dịch vụ <Icon name="arrow" size={16} /></Link>
      </section>
      <section className="rental-panel" aria-labelledby="payment-actions">
        <div className="rental-card-heading"><h2 id="payment-actions">Xác nhận giao dịch</h2><button type="button" className="text-link" disabled={pending} onClick={result.retry}>Làm mới</button></div>
        {result.data.status === 'PAID' ? <p className="account-feedback">Khoản thu này đã được thanh toán mô phỏng.</p>
          : result.data.payable ? <form className="rental-form" aria-busy={pending} onSubmit={(event) => submit(event, result.data)}>
            {result.data.pendingTransactionId ? <>
              <label>Kết quả muốn mô phỏng<select name="outcome" value={outcome} disabled={pending} onChange={(event) => setOutcome(event.target.value as PaymentOutcome)}>
                <option value="SUCCESS">Thành công</option><option value="FAILURE">Thất bại</option><option value="CANCEL">Hủy giao dịch</option>
              </select></label>
              <p className="rental-hint">Mã giao dịch <strong>{result.data.pendingTransactionId}</strong></p>
            </> : <p className="rental-hint">Bạn có thể thử thanh toán khoản thu này mà không ảnh hưởng đến lượt đặt hoặc lượt thuê.</p>}
            <div className="rental-actions"><button className="button button-primary" type="submit" disabled={pending}>
              {pending ? 'Đang xử lý…' : result.data.pendingTransactionId ? 'Xác nhận thanh toán mô phỏng'
                : ['FAILED', 'CANCELLED'].includes(result.data.status) ? 'Thử thanh toán lại' : 'Khởi tạo thanh toán mô phỏng'}
            </button></div>
          </form> : <p className="rental-hint">Khoản thu này hiện không nhận thêm giao dịch.</p>}
        <div className="rental-actions rental-actions-stacked"><Link className="text-link" to="/user/payments">Lịch sử thanh toán <Icon name="arrow" size={16} /></Link></div>
      </section>
    </div>}
  </div>
}
