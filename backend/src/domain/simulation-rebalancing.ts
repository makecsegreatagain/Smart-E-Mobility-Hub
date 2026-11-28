import { distanceKm } from "./geography.js";
import { acceptsNewCommitment } from "./hub-service-availability.js";
import { rideSpeedKmH } from "./journey.js";
import type { SimulationPlayback, SimulationSnapshot, SimulationVehicle } from "./simulation-types.js";

export function recommendSimulationTransfers(snapshot: SimulationSnapshot, playback: SimulationPlayback, departAt: number) {
  const hubs = new Map(snapshot.hubs.map((hub) => [hub.id, hub]));
  const free = new Map(playback.final.freeParking.map(({ hubId, count }) => [hubId, count]));
  const candidates = playback.final.eligibleVehicles;
  const shortages = new Map<string, { hubId: string; vehicleType: SimulationVehicle["type"]; count: number }>();
  for (const event of playback.events) {
    if (event.type !== "NO_AVAILABLE_VEHICLE" || !event.hubId || !event.vehicleType) continue;
    const key = `${event.hubId}:${event.vehicleType}`;
    const item = shortages.get(key) ?? { hubId: event.hubId, vehicleType: event.vehicleType, count: 0 };
    item.count++;
    shortages.set(key, item);
  }
  const grouped = new Map<string, {
    sourceHubId: string; destinationHubId: string; vehicleType: SimulationVehicle["type"]; vehicleIds: string[];
    departAt: number; durationMinutes: number; reason: string; availableAfter: number;
  }>();
  const inventory = new Map<string, number>();
  for (const vehicle of candidates) {
    const key = `${vehicle.hubId}:${vehicle.vehicleType}`;
    inventory.set(key, (inventory.get(key) ?? 0) + 1);
  }
  const spare = new Map([...inventory].map(([key, count]) =>
    [key, Math.max(0, count - Math.max(1, shortages.get(key)?.count ?? 0))]));
  const used = new Set<string>();
  const needs = [...shortages.values()].sort((a, b) => b.count - a.count
    || a.hubId.localeCompare(b.hubId) || a.vehicleType.localeCompare(b.vehicleType));
  for (const need of needs) {
    const destination = hubs.get(need.hubId)!;
    if (!acceptsNewCommitment(destination.parkingStatus) || !acceptsNewCommitment(destination.rentalStatus)) continue;
    const key = `${need.hubId}:${need.vehicleType}`;
    const choices = candidates.filter((vehicle) => vehicle.vehicleType === need.vehicleType && vehicle.hubId !== need.hubId
      && acceptsNewCommitment(hubs.get(vehicle.hubId)!.rentalStatus))
      .map((vehicle) => ({ vehicle, distance: distanceKm(hubs.get(vehicle.hubId)!, destination) }))
      .sort((a, b) => a.distance - b.distance || b.vehicle.batteryLevel - a.vehicle.batteryLevel
        || a.vehicle.id.localeCompare(b.vehicle.id));
    for (const { vehicle, distance } of choices) {
      const count = inventory.get(key) ?? 0;
      const bays = free.get(need.hubId) ?? 0;
      if (count >= need.count || bays < 1) break;
      const sourceKey = `${vehicle.hubId}:${vehicle.vehicleType}`;
      const sourceCount = spare.get(sourceKey) ?? 0;
      if (sourceCount < 1 || used.has(vehicle.id)) continue;
      const routeKey = `${sourceKey}:${need.hubId}`;
      const row = grouped.get(routeKey) ?? {
        sourceHubId: vehicle.hubId, destinationHubId: need.hubId, vehicleType: vehicle.vehicleType,
        vehicleIds: [], departAt, durationMinutes: Math.max(1, Math.ceil(distance / rideSpeedKmH[vehicle.vehicleType] * 60)),
        reason: `Hub đích có ${need.count} lượt thiếu xe đúng loại trong kỳ. Hub nguồn giữ ít nhất một xe dự trữ.`,
        availableAfter: count,
      };
      row.vehicleIds.push(vehicle.id);
      row.availableAfter = count + 1;
      grouped.set(routeKey, row);
      used.add(vehicle.id);
      inventory.set(key, count + 1);
      inventory.set(sourceKey, (inventory.get(sourceKey) ?? 0) - 1);
      spare.set(sourceKey, sourceCount - 1);
      free.set(need.hubId, bays - 1);
    }
  }
  return {
    items: [...grouped.values()].map((row) => ({
      ...row, availableAfter: inventory.get(`${row.destinationHubId}:${row.vehicleType}`)!,
    })),
    emptyReason: grouped.size ? null : needs.length
      ? "Không có tuyến đáp ứng đồng thời nguồn xe dự trữ, chỗ đỗ chưa cam kết, dịch vụ mở và thiếu xe còn lại ở Hub đích."
      : "Kỳ mô phỏng không ghi nhận lượt bị từ chối do thiếu xe đúng loại.",
  };
}
