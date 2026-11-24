import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router'
import { ApiError, type AccountRole } from './api'
import { landingPath, useAuth } from './auth'
import { Icon } from './components/Icon'
import { LoadError, Loading } from './components/StateMessage'
import { EditProfile, Login, Profile, Register, Unauthorized } from './pages/Account'
import { BookingDetail, BookingHistory, Reservation } from './pages/Bookings'
import { FacilityDetail, FacilityHistory } from './pages/FacilityReservations'
import { FacilitySearch } from './pages/FacilitySearch'
import { Home } from './pages/Home'
import { FindVehicle } from './pages/FindVehicle'
import { ReportIncident, UserIncidentDetail, UserIncidents } from './pages/Incidents'
import { NotificationDetail, Notifications } from './pages/Notifications'
import { OperatorIncidentDetail, OperatorIncidents } from './pages/OperatorIncidents'
import { PlanJourney } from './pages/PlanJourney'
import { PaymentHistory, PaymentPage } from './pages/Payments'
import { UserHubDetail, UserHubs } from './pages/User'

const Operator = lazy(() => import('./pages/Operator'))
const OperatorStatistics = lazy(() => import('./pages/OperatorStatistics'))
const OperatorTariffs = lazy(() => import('./pages/OperatorTariffs'))
const OperatorHubs = lazy(() => import('./pages/OperatorHubs').then(({ OperatorHubs }) => ({ default: OperatorHubs })))
const OperatorHubPage = lazy(() => import('./pages/OperatorHubs').then(({ OperatorHubPage }) => ({ default: OperatorHubPage })))
const OperatorResources = lazy(() => import('./pages/OperatorResources').then(({ OperatorResources }) => ({ default: OperatorResources })))
const OperatorResourcePage = lazy(() => import('./pages/OperatorResources').then(({ OperatorResourcePage }) => ({ default: OperatorResourcePage })))
const OperatorTransfers = lazy(() => import('./pages/OperatorTransfers').then(({ OperatorTransfers }) => ({ default: OperatorTransfers })))
const OperatorTransferDetail = lazy(() => import('./pages/OperatorTransfers').then(({ OperatorTransferDetail }) => ({ default: OperatorTransferDetail })))
const OperatorCharging = lazy(() => import('./pages/OperatorCharging'))
const OperatorNotices = lazy(() => import('./pages/OperatorNotices').then(({ OperatorNotices }) => ({ default: OperatorNotices })))
const OperatorNoticeNew = lazy(() => import('./pages/OperatorNotices').then(({ OperatorNoticeNew }) => ({ default: OperatorNoticeNew })))
const OperatorNoticeDetail = lazy(() => import('./pages/OperatorNotices').then(({ OperatorNoticeDetail }) => ({ default: OperatorNoticeDetail })))
const OperatorSimulation = lazy(() => import('./pages/OperatorSimulation'))

function Layout() {
  const { session, signOut } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  async function logout() {
    setPending(true)
    setError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (error) {
      setError(error instanceof ApiError ? error.message : 'Không thể đăng xuất. Vui lòng thử lại.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="app-layout">
      <a className="skip-link" href="#main-content">Đến nội dung chính</a>
      <header className="site-header">
        <div className="shell header-inner">
          <Link className="brand" to="/" aria-label="Smart E-Mobility Hub — Trang chủ">
            <span className="brand-mark"><Icon name="bolt" size={23} /></span>
            <span>Smart E-Mobility <strong>Hub</strong></span>
          </Link>
          <nav className="main-nav" aria-label="Điều hướng chính">
            <NavLink to="/" end>Trang chủ</NavLink>
            <NavLink to="/user">Người dùng</NavLink>
            {session.status === 'authenticated' ? (
              <>
                {session.account.role === 'OPERATOR' && <NavLink to="/operator">Vận hành</NavLink>}
                <NavLink to="/profile">Tài khoản</NavLink>
                <button type="button" onClick={logout} disabled={pending}>{pending ? 'Đang đăng xuất…' : 'Đăng xuất'}</button>
              </>
            ) : session.status !== 'loading' && <NavLink to="/login">Đăng nhập</NavLink>}
          </nav>
        </div>
      </header>
      <main id="main-content" className="shell content" tabIndex={-1}>
        {error && session.status === 'authenticated' && <p className="account-feedback account-feedback-error" role="alert">{error}</p>}
        <Outlet />
      </main>
      <footer className="site-footer"><div className="shell footer-inner"><span>Smart E-Mobility Hub</span><span>Dữ liệu mẫu · Khu đô thị ĐHQG-HCM</span></div></footer>
    </div>
  )
}

function GuestRoutes() {
  const { session, checking, retrySession } = useAuth()
  const { state } = useLocation()

  if (checking || session.status === 'loading') return <Loading message="Đang kiểm tra phiên đăng nhập…" />
  if (session.status === 'error') return <LoadError retry={retrySession} message="Không thể kiểm tra phiên đăng nhập. Vui lòng thử lại." />
  if (session.status === 'authenticated') return <Navigate to={landingPath(session.account.role, state?.from)} replace />
  return <Outlet />
}

function AccountRoutes({ role }: { role?: AccountRole }) {
  const { session, checking, retrySession } = useAuth()
  const { pathname, search } = useLocation()

  if (checking || session.status === 'loading') return <Loading message="Đang kiểm tra phiên đăng nhập…" />
  if (session.status === 'error') return <LoadError retry={retrySession} message="Không thể kiểm tra phiên đăng nhập. Vui lòng thử lại." />
  if (session.status === 'guest') {
    return <Navigate to="/login" replace state={session.signedOut ? undefined : { from: pathname + search }} />
  }
  if (role && session.account.role !== role) return <Navigate to="/unauthorized" replace state={{ requiredRole: role }} />
  return <Outlet />
}

function NotFound() {
  return (
    <header className="page-heading">
      <h1>Không tìm thấy trang</h1>
      <p>Kiểm tra địa chỉ hoặc quay lại trang chủ.</p>
      <Link className="button button-primary" to="/"><Icon name="back" size={18} /> Về trang chủ</Link>
    </header>
  )
}

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="user" element={<UserHubs />} />
        <Route path="user/hubs/:slug" element={<UserHubDetail />} />
        <Route path="user/vehicles" element={<FindVehicle />} />
        <Route path="user/journey" element={<PlanJourney />} />
        <Route element={<GuestRoutes />}>
          <Route path="login" element={<Login />} />
          <Route path="register" element={<Register />} />
        </Route>
        <Route element={<AccountRoutes />}>
          <Route path="profile" element={<Profile />} />
          <Route path="profile/edit" element={<EditProfile />} />
        </Route>
        <Route element={<AccountRoutes role="USER" />}>
          <Route path="user/bookings" element={<BookingHistory />} />
          <Route path="user/bookings/new" element={<Reservation />} />
          <Route path="user/bookings/:id" element={<BookingDetail />} />
          <Route path="user/parking" element={<FacilitySearch kind="PARKING" />} />
          <Route path="user/parking/reservations" element={<FacilityHistory kind="PARKING" />} />
          <Route path="user/parking/reservations/:id" element={<FacilityDetail kind="PARKING" />} />
          <Route path="user/charging" element={<FacilitySearch kind="CHARGING" />} />
          <Route path="user/charging/reservations" element={<FacilityHistory kind="CHARGING" />} />
          <Route path="user/charging/reservations/:id" element={<FacilityDetail kind="CHARGING" />} />
          <Route path="user/payments" element={<PaymentHistory />} />
          <Route path="user/payments/:service/:referenceId" element={<PaymentPage />} />
          <Route path="user/notifications" element={<Notifications />} />
          <Route path="user/notifications/:id" element={<NotificationDetail />} />
          <Route path="user/incidents" element={<UserIncidents />} />
          <Route path="user/incidents/new" element={<ReportIncident />} />
          <Route path="user/incidents/:id" element={<UserIncidentDetail />} />
        </Route>
        <Route element={<AccountRoutes role="OPERATOR" />}>
          <Route path="operator" element={<Suspense fallback={<Loading />}><Operator /></Suspense>} />
          <Route path="operator/statistics" element={<Suspense fallback={<Loading />}><OperatorStatistics /></Suspense>} />
          <Route path="operator/hubs" element={<Suspense fallback={<Loading />}><OperatorHubs /></Suspense>} />
          <Route path="operator/hubs/:slug" element={<Suspense fallback={<Loading />}><OperatorHubPage /></Suspense>} />
          <Route path="operator/resources" element={<Suspense fallback={<Loading />}><OperatorResources /></Suspense>} />
          <Route path="operator/resources/:kind/:id" element={<Suspense fallback={<Loading />}><OperatorResourcePage /></Suspense>} />
          <Route path="operator/tariffs" element={<Suspense fallback={<Loading />}><OperatorTariffs /></Suspense>} />
          <Route path="operator/transfers" element={<Suspense fallback={<Loading />}><OperatorTransfers /></Suspense>} />
          <Route path="operator/transfers/:id" element={<Suspense fallback={<Loading />}><OperatorTransferDetail /></Suspense>} />
          <Route path="operator/charging" element={<Suspense fallback={<Loading />}><OperatorCharging /></Suspense>} />
          <Route path="operator/notices" element={<Suspense fallback={<Loading />}><OperatorNotices /></Suspense>} />
          <Route path="operator/notices/new" element={<Suspense fallback={<Loading />}><OperatorNoticeNew /></Suspense>} />
          <Route path="operator/notices/:id" element={<Suspense fallback={<Loading />}><OperatorNoticeDetail /></Suspense>} />
          <Route path="operator/simulation" element={<Suspense fallback={<Loading />}><OperatorSimulation /></Suspense>} />
          <Route path="operator/incidents" element={<OperatorIncidents />} />
          <Route path="operator/incidents/:id" element={<OperatorIncidentDetail />} />
        </Route>
        <Route path="unauthorized" element={<Unauthorized />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
