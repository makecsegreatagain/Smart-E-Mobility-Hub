import type { IncidentResourceKind, PaymentIntent } from '../api'

export function paymentLink({ service, referenceId }: PaymentIntent) {
  return `/user/payments/${service.toLowerCase()}/${encodeURIComponent(referenceId)}`
}

export function incidentReportLink(kind: IncidentResourceKind, resourceId: string) {
  return `/user/incidents/new?${new URLSearchParams({ kind, resourceId })}`
}
