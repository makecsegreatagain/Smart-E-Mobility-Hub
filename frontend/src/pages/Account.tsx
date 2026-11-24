import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ApiError, registerAccount, type Credentials } from '../api'
import { landingPath, useAuth } from '../auth'
import { Icon } from '../components/Icon'

class InputError extends Error {}

function readText(data: FormData, field: string): string {
  const value = data.get(field)
  return typeof value === 'string' ? value : ''
}

function readCredentials(data: FormData): Credentials {
  const email = readText(data, 'email').trim().toLowerCase()
  const password = readText(data, 'password')

  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new InputError('Vui lòng nhập địa chỉ email hợp lệ.')
  }
  if (password.length < 8 || password.length > 128) {
    throw new InputError('Mật khẩu phải có từ 8 đến 128 ký tự.')
  }
  return { email, password }
}

function readDisplayName(data: FormData): string {
  const displayName = readText(data, 'displayName').trim()
  if (!displayName || displayName.length > 80) {
    throw new InputError('Tên hiển thị phải có từ 1 đến 80 ký tự.')
  }
  return displayName
}

function AccountPanel({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <section className="account-layout" aria-labelledby="account-title">
      <header className="account-intro">
        <Icon name="user" size={25} />
        <h1 id="account-title">{title}</h1>
        <p>{description}</p>
      </header>
      <div className="account-panel">{children}</div>
    </section>
  )
}

function AccountForm({ children, action, pendingLabel, onSubmit, cancel }: {
  children: ReactNode
  action: string
  pendingLabel: string
  onSubmit: (values: FormData) => Promise<void>
  cancel?: string
}) {
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return

    const values = new FormData(event.currentTarget)
    setError('')
    setPending(true)
    try {
      await onSubmit(values)
    } catch (error) {
      setError(error instanceof InputError || error instanceof ApiError
        ? error.message
        : 'Không thể kết nối đến máy chủ. Vui lòng thử lại.')
    } finally {
      setPending(false)
    }
  }

  return (
    <form className="account-form" aria-busy={pending} noValidate onSubmit={submit}>
      <fieldset disabled={pending} className="account-fields">
        {children}
        {error && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
        <div className="account-actions">
          <button type="submit" className="button button-primary" disabled={pending}>
            {pending && <span className="spinner" aria-hidden="true" />}
            {pending ? pendingLabel : action}
          </button>
          {cancel && <Link className="button button-secondary" to={cancel}>Hủy</Link>}
        </div>
      </fieldset>
    </form>
  )
}

function CredentialFields({ registering = false, email = '' }: { registering?: boolean; email?: string }) {
  return (
    <>
      <label>Email
        <input name="email" type="email" autoComplete="username" defaultValue={email} maxLength={254} required />
      </label>
      <label>Mật khẩu
        <input name="password" type="password" autoComplete={registering ? 'new-password' : 'current-password'} minLength={8} maxLength={128} required />
        {registering && <small>Dùng từ 8 đến 128 ký tự.</small>}
      </label>
    </>
  )
}

function DisplayNameField({ value }: { value?: string }) {
  return (
    <label>Tên hiển thị
      <input name="displayName" type="text" autoComplete="name" defaultValue={value} maxLength={80} required />
    </label>
  )
}

export function Login() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const registeredEmail = typeof state?.registeredEmail === 'string' ? state.registeredEmail : ''

  async function submit(values: FormData) {
    const account = await signIn(readCredentials(values))
    navigate(landingPath(account.role, state?.from), { replace: true })
  }

  return (
    <AccountPanel title="Đăng nhập" description="Dùng email và mật khẩu để truy cập tài khoản của bạn.">
      {registeredEmail && <p className="account-feedback" role="status">Đã tạo tài khoản. Hãy đăng nhập để tiếp tục.</p>}
      <AccountForm action="Đăng nhập" pendingLabel="Đang đăng nhập…" onSubmit={submit}>
        <CredentialFields email={registeredEmail} />
      </AccountForm>
      <p className="account-switch">Chưa có tài khoản? <Link className="text-link" to="/register" state={{ from: state?.from }}>Đăng ký</Link></p>
    </AccountPanel>
  )
}

export function Register() {
  const navigate = useNavigate()
  const { state } = useLocation()

  async function submit(values: FormData) {
    const credentials = readCredentials(values)
    const account = await registerAccount({ ...credentials, displayName: readDisplayName(values) })
    navigate('/login', { replace: true, state: { registeredEmail: account.email, from: state?.from } })
  }

  return (
    <AccountPanel title="Đăng ký" description="Tạo tài khoản người dùng Smart E-Mobility Hub.">
      <AccountForm action="Tạo tài khoản" pendingLabel="Đang tạo tài khoản…" onSubmit={submit}>
        <DisplayNameField />
        <CredentialFields registering />
      </AccountForm>
      <p className="account-switch">Đã có tài khoản? <Link className="text-link" to="/login" state={{ from: state?.from }}>Đăng nhập</Link></p>
    </AccountPanel>
  )
}

const roleLabels = { USER: 'Người dùng', OPERATOR: 'Điều phối viên' }

export function Profile() {
  const { session } = useAuth()
  const { state } = useLocation()
  if (session.status !== 'authenticated') return null
  const { account } = session

  return (
    <AccountPanel title="Hồ sơ tài khoản" description="Xem thông tin và vai trò hiện tại của bạn.">
      {state?.updated && <p className="account-feedback" role="status">Đã lưu thay đổi.</p>}
      <dl className="account-details">
        <div><dt>Tên hiển thị</dt><dd>{account.displayName}</dd></div>
        <div><dt>Email</dt><dd>{account.email}</dd></div>
        <div><dt>Vai trò</dt><dd>{roleLabels[account.role]}</dd></div>
      </dl>
      <Link className="button button-primary" to="/profile/edit">Chỉnh sửa hồ sơ <Icon name="arrow" size={18} /></Link>
    </AccountPanel>
  )
}

export function EditProfile() {
  const { session, saveProfile } = useAuth()
  const navigate = useNavigate()
  if (session.status !== 'authenticated') return null
  const { account } = session

  async function submit(values: FormData) {
    await saveProfile(readDisplayName(values))
    navigate('/profile', { replace: true, state: { updated: true } })
  }

  return (
    <AccountPanel title="Chỉnh sửa hồ sơ" description="Cập nhật tên hiển thị trong tài khoản của bạn.">
      <AccountForm action="Lưu thay đổi" pendingLabel="Đang lưu…" onSubmit={submit} cancel="/profile">
        <DisplayNameField value={account.displayName} />
      </AccountForm>
    </AccountPanel>
  )
}

export function Unauthorized() {
  const { state } = useLocation()
  return (
    <header className="page-heading">
      <h1>Không có quyền truy cập</h1>
      <p>{state?.requiredRole === 'USER' ? 'Khu vực đặt xe dành cho tài khoản người dùng.' : 'Khu vực vận hành dành cho tài khoản điều phối viên.'}</p>
      <Link className="button button-primary" to="/"><Icon name="back" size={18} /> Về trang chủ</Link>
    </header>
  )
}
