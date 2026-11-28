import type { ScenarioResult } from './scenario-api'

export const minute = 60_000

export function lastEventAt(events: ScenarioResult['events'], at: number) {
  let low = 0
  let high = events.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (events[middle].at <= at) low = middle + 1
    else high = middle
  }
  return low - 1
}

export function replayThrough(run: Pick<ScenarioResult, 'initial' | 'events'>, index: number) {
  const hubs = new Map(run.initial.hubs.map((hub) => [hub.hubId, hub]))
  const transit = new Map(run.initial.inTransit.map((trip) => [trip.vehicleId, trip]))
  for (let i = 0; i <= index && i < run.events.length; i++) {
    const event = run.events[i]
    for (const row of event.resources) hubs.set(row.hubId, row)
    if (event.departure) transit.set(event.departure.vehicleId, event.departure)
    if (event.arrivalVehicleId) transit.delete(event.arrivalVehicleId)
  }
  return { hubs: [...hubs.values()], inTransit: [...transit.values()] }
}

export function tripProgress(departedAt: number, arrivesAt: number | null, at: number) {
  if (arrivesAt === null || arrivesAt <= departedAt) return null
  return Math.max(0, Math.min(1, (at - departedAt) / (arrivesAt - departedAt)))
}
