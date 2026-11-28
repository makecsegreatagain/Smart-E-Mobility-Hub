import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import type { HubSummary } from '../api'
import MobilityMap from './MobilityMap'

export default function HubMap({ hubs }: { hubs: HubSummary[] }) {
  const navigate = useNavigate()
  const selectHub = useCallback((slug: string) => { void navigate(`/user/hubs/${encodeURIComponent(slug)}`) }, [navigate])
  return <div className="hub-map"><MobilityMap hubs={hubs} onSelectHub={selectHub} /></div>
}
