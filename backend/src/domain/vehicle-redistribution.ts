import type { VehicleType } from "@prisma/client";
import { distanceKm, isPoint, type Point } from "./geography.js";

export const defaultVehicleReserve = 1;
export const minimumTransferBattery = 20;
export const upcomingDemandDays = 3;
export const observedPickupDays = 7;
export const redistributionVehicleTypes = ["ELECTRIC_BICYCLE", "ELECTRIC_MOTORCYCLE"] as const;

export interface RedistributionHub extends Point {
  id: string;
  canSend: boolean;
  canReceive: boolean;
  freeArrivalBays: number;
  vehicles: { id: string; type: VehicleType; batteryLevel: number; eligible: boolean; hasProposal: boolean }[];
  upcomingPickups: Record<VehicleType, number>;
  recentPickups: Record<VehicleType, number>;
}

export interface PlannedTransfer {
  vehicleId: string;
  vehicleType: VehicleType;
  sourceHubId: string;
  destinationHubId: string;
  state: "PROPOSED" | "APPROVED" | "IN_PROGRESS";
}

export interface RedistributionBalance {
  vehicleType: VehicleType;
  total: number;
  available: number;
  upcomingPickups: number;
  recentPickups: number;
  target: number;
  shortage: number;
  surplus: number;
}

export function assessRedistribution(hubs: readonly RedistributionHub[], reserve: number) {
  return hubs.slice().sort((a, b) => a.id.localeCompare(b.id)).map((hub) => ({
    hubId: hub.id,
    freeArrivalBays: hub.freeArrivalBays,
    types: redistributionVehicleTypes.map((vehicleType): RedistributionBalance => {
      const vehicles = hub.vehicles.filter((vehicle) => vehicle.type === vehicleType);
      const available = vehicles.filter((vehicle) => vehicle.eligible).length;
      const upcomingPickups = hub.upcomingPickups[vehicleType];
      const recentPickups = hub.recentPickups[vehicleType];
      const target = Math.max(reserve, upcomingPickups);
      return {
        vehicleType, total: vehicles.length, available, upcomingPickups, recentPickups, target,
        shortage: Math.max(0, target - available),
        surplus: Math.max(0, available - target),
      };
    }),
  }));
}

export interface TransferSuggestion {
  vehicleId: string;
  sourceHubId: string;
  destinationHubId: string;
  distanceKm: number;
  priority: number;
  reason: string;
}

export function suggestRedistribution(
  hubs: readonly RedistributionHub[],
  reserve: number,
  planned: readonly PlannedTransfer[] = [],
): TransferSuggestion[] {
  const hubsById = new Map(hubs.map((hub) => [hub.id, hub]));
  const baysLeft = new Map(hubs.map((hub) => [hub.id, hub.freeArrivalBays]));
  const suggestions: TransferSuggestion[] = [];
  const candidates = assessRedistribution(hubs, reserve).flatMap(({ hubId, types }) => {
    const hub = hubsById.get(hubId)!;
    return types.map((balance) => {
      return {
        hub, balance, projected: balance.available,
        vehicles: hub.vehicles.filter((vehicle) => vehicle.type === balance.vehicleType && vehicle.eligible && !vehicle.hasProposal)
          .sort((a, b) => b.batteryLevel - a.batteryLevel || a.id.localeCompare(b.id)),
      };
    });
  });
  const byHubType = new Map(candidates.map((candidate) => [`${candidate.hub.id}:${candidate.balance.vehicleType}`, candidate]));
  for (const transfer of planned.slice().sort((a, b) => a.vehicleId.localeCompare(b.vehicleId))) {
    const source = byHubType.get(`${transfer.sourceHubId}:${transfer.vehicleType}`);
    const destination = byHubType.get(`${transfer.destinationHubId}:${transfer.vehicleType}`);
    if (!source || !destination || !destination.hub.canReceive) continue;
    if (transfer.state !== "PROPOSED") {
      destination.projected++;
      continue;
    }
    const remaining = baysLeft.get(destination.hub.id) ?? 0;
    if (remaining < 1 || !source.hub.canSend ||
      !source.hub.vehicles.some((vehicle) => vehicle.id === transfer.vehicleId && vehicle.eligible)) continue;
    source.projected--;
    destination.projected++;
    baysLeft.set(destination.hub.id, remaining - 1);
  }

  const shortageAt = (candidate: (typeof candidates)[number]) => candidate.balance.target - candidate.projected;
  const destinations = candidates.filter(({ hub }) => hub.canReceive && isPoint(hub));
  while (destinations.length > 0) {
    destinations.sort((a, b) => shortageAt(b) - shortageAt(a) || b.balance.upcomingPickups - a.balance.upcomingPickups
      || b.balance.recentPickups - a.balance.recentPickups || a.hub.id.localeCompare(b.hub.id)
      || a.balance.vehicleType.localeCompare(b.balance.vehicleType));
    const destination = destinations[0];
    const shortage = shortageAt(destination);
    if (shortage < 1) break;
    const freeBays = baysLeft.get(destination.hub.id) ?? 0;
    const sources = candidates.filter(({ hub, projected, balance, vehicles }) => freeBays > 0
      && hub.id !== destination.hub.id && hub.canSend && isPoint(hub)
      && balance.vehicleType === destination.balance.vehicleType && projected > balance.target && vehicles.length > 0)
      .map((source) => ({ source, distance: distanceKm(source.hub, destination.hub) }))
      .sort((a, b) => a.distance - b.distance || shortageAt(a.source) - shortageAt(b.source)
        || a.source.hub.id.localeCompare(b.source.hub.id));
    const closest = sources[0];
    if (!closest) {
      destinations.shift();
      continue;
    }

    const { source, distance } = closest;
    const vehicle = source.vehicles.shift()!;
    const sourceExcess = -shortageAt(source);
    suggestions.push({
      vehicleId: vehicle.id,
      sourceHubId: source.hub.id,
      destinationHubId: destination.hub.id,
      distanceKm: Math.round(distance * 1000) / 1000,
      priority: Math.min(shortage, 1_000_000) * 100
        + Math.min(99, destination.balance.upcomingPickups * 5 + destination.balance.recentPickups),
      reason: `Hub nguồn dư ${sourceExcess} xe so với mức dự trữ. Hub đích thiếu ${shortage} xe, có ${destination.balance.upcomingPickups} lượt nhận đã đặt trong ${upcomingDemandDays} ngày tới và ${destination.balance.recentPickups} lượt nhận đã ghi trong ${observedPickupDays} ngày qua.`,
    });
    source.projected--;
    destination.projected++;
    baysLeft.set(destination.hub.id, freeBays - 1);
  }

  return suggestions.sort((a, b) => b.priority - a.priority || a.distanceKm - b.distanceKm
    || a.vehicleId.localeCompare(b.vehicleId) || a.destinationHubId.localeCompare(b.destinationHubId));
}
