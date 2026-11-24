import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import type { HubSummary } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../components/Icon'
import { HubGrid, MetricStrip } from '../components/Inventory'
import { Empty, LoadError, Loading } from '../components/StateMessage'
import { useApiData } from '../useApiData'

const HubMap = lazy(() => import('../components/HubMap'))

export function Home() {
  const hubs = useApiData<HubSummary[]>('/hubs')
  const { session } = useAuth()
  const canOpenOperator = session.status === 'guest' || (session.status === 'authenticated' && session.account.role === 'OPERATOR')

  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-content">
          <p className="eyebrow"><Icon name="pin" size={16} /> Khu đô thị ĐHQG-HCM</p>
          <h1 id="home-title">Di chuyển điện<br className="hero-break" /> <span>trong khu đô thị.</span></h1>
          <p>Chọn Hub để tìm xe điện phù hợp và xem tình trạng chỗ đỗ, bộ sạc trong khuôn viên ĐHQG-HCM.</p>
          <div className="hero-actions">
            <Link className="button button-primary" to="/user">Khám phá Hub <Icon name="arrow" size={18} /></Link>
            {canOpenOperator && <Link className="button button-secondary" to="/operator">Tổng quan vận hành</Link>}
          </div>
        </div>
        <figure className="map-card">
          <div className="map-topline"><Icon name="map" size={19} /><strong>Mạng lưới Hub</strong></div>
          {hubs.status === 'loading' && <Loading />}
          {hubs.status === 'error' && <LoadError retry={hubs.retry} />}
          {hubs.status === 'success' && (hubs.data.length > 0
            ? <Suspense fallback={<Loading message="Đang tải sơ đồ…" />}><HubMap hubs={hubs.data} /></Suspense>
            : <Empty title="Chưa có vị trí Hub" />)}
          <figcaption>Vị trí mẫu · Chọn một điểm để xem Hub</figcaption>
        </figure>
      </section>

      {hubs.status === 'success' && hubs.data.length > 0 && (
        <>
          <MetricStrip hubs={hubs.data} />
          <section className="page-section" aria-labelledby="featured-hubs">
            <div className="section-heading"><h2 id="featured-hubs">Các Hub trong khu đô thị</h2><Link className="text-link" to="/user">Xem tất cả Hub <Icon name="arrow" size={17} /></Link></div>
            <HubGrid hubs={hubs.data.slice(0, 3)} />
          </section>
        </>
      )}
    </>
  )
}
