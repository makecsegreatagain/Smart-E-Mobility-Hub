import { Link } from 'react-router'
import type { Incident, OperatorIncident } from '../api'
import { formatBookingTime } from '../booking-time'
import { Icon } from '../components/Icon'
import { IncidentBadge, incidentCategories, incidentResources } from './support-ui'

export function IncidentList({ incidents, operator = false }: {
  incidents: (Incident | OperatorIncident)[]
  operator?: boolean
}) {
  const path = operator ? '/operator/incidents' : '/user/incidents'
  return (
    <ul className="support-list" aria-label="Danh sách sự cố">
      {incidents.map((incident) => (
        <li className="rental-panel support-item" key={incident.id}>
          <div className="rental-card-heading">
            <h3>{incident.resource.label}</h3>
            <IncidentBadge status={incident.status} />
          </div>
          <p className="support-list-meta"><span>{incidentResources[incident.resource.kind]}</span>
            {incident.category && <span>{incidentCategories[incident.category]}</span>}
            <time dateTime={incident.createdAt}>{formatBookingTime(incident.createdAt)}</time>
          </p>
          <p className="support-summary">{incident.description}</p>
          {operator && 'reporter' in incident && <p className="rental-hint">Người báo cáo · {incident.reporter.displayName}</p>}
          <div className="rental-card-footer">
            <p className="rental-booking-id">Mã sự cố <strong>{incident.id}</strong></p>
            <Link to={`${path}/${encodeURIComponent(incident.id)}`} className="text-link">Xem chi tiết <Icon name="arrow" size={16} /></Link>
          </div>
        </li>
      ))}
    </ul>
  )
}

export function IncidentReport({ incident }: { incident: Incident | OperatorIncident }) {
  return <section className="rental-panel support-reading" aria-labelledby="incident-report-heading">
    <div className="rental-card-heading"><h2 id="incident-report-heading">Thông tin báo cáo</h2><IncidentBadge status={incident.status} /></div>
    <dl className="rental-facts">
      <div><dt>Mã sự cố</dt><dd>{incident.id}</dd></div>
      <div><dt>Tài nguyên</dt><dd>{incident.resource.label}</dd></div>
      <div><dt>Phân loại</dt><dd>{incident.category ? incidentCategories[incident.category] : 'Chưa phân loại'}</dd></div>
      <div><dt>Thời điểm ghi nhận</dt><dd><time dateTime={incident.createdAt}>{formatBookingTime(incident.createdAt)}</time></dd></div>
      {'reporter' in incident && <>
        <div><dt>Người báo cáo</dt><dd>{incident.reporter.displayName}</dd></div>
        <div><dt>Email</dt><dd>{incident.reporter.email}</dd></div>
      </>}
    </dl>
    <div className="support-details"><h3>Mô tả</h3><p className="support-content">{incident.description}</p></div>
    {incident.resolution && <div className="support-details"><h3>Kết quả giải quyết</h3><p className="support-content">{incident.resolution}</p></div>}
  </section>
}

export function IncidentTimeline({ incident }: { incident: Incident }) {
  return <section className="rental-panel support-reading" aria-labelledby="incident-timeline-heading">
    <h2 id="incident-timeline-heading">Tiến độ xử lý</h2>
    <ol className="incident-timeline">
      {incident.history.map((entry) => (
        <li key={entry.id}>
          <div className="rental-card-heading"><IncidentBadge status={entry.status} /><time dateTime={entry.createdAt}>{formatBookingTime(entry.createdAt)}</time></div>
          {entry.category && <p className="rental-hint">Phân loại · {incidentCategories[entry.category]}</p>}
          {entry.note && <p className="support-content">{entry.note}</p>}
          {entry.resolution && <p className="support-content"><strong>Kết quả giải quyết</strong> {entry.resolution}</p>}
        </li>
      ))}
    </ol>
  </section>
}
