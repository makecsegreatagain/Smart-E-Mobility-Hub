import { Link } from 'react-router'

const links = [
  { id: 'network', label: 'Tổng quan mạng lưới', path: '/operator' },
  { id: 'statistics', label: 'Thống kê', path: '/operator/statistics' },
  { id: 'hubs', label: 'Hub và dịch vụ', path: '/operator/hubs' },
  { id: 'resources', label: 'Tài nguyên', path: '/operator/resources' },
  { id: 'tariffs', label: 'Biểu giá', path: '/operator/tariffs' },
  { id: 'transfers', label: 'Điều chuyển', path: '/operator/transfers' },
  { id: 'charging', label: 'Điều hành sạc', path: '/operator/charging' },
  { id: 'notices', label: 'Thông báo vận hành', path: '/operator/notices' },
  { id: 'simulation', label: 'Mô phỏng What-if', path: '/operator/simulation' },
  { id: 'incidents', label: 'Sự cố', path: '/operator/incidents' },
] as const

export function OperatorNav({ current }: { current: (typeof links)[number]['id'] }) {
  return <nav className="section-tabs" aria-label="Khu vận hành">
    {links.map(({ id, label, path }) => <Link key={id} aria-current={current === id ? 'page' : undefined} to={path}>{label}</Link>)}
  </nav>
}
