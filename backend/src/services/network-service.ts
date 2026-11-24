import { distanceKm, isPoint, searchRadiusKm, type Point } from "../domain/geography.js";
import { acceptsNewCommitment } from "../domain/hub-service-availability.js";
import { effectiveChargerStatus, effectiveParkingStatus, effectiveVehicleStatus } from "../domain/rental-availability.js";
import type { VehicleFilters } from "../domain/vehicle-filters.js";
import type { NetworkRepository } from "../repositories/network-repository.js";

type HubWithInventory = Awaited<ReturnType<NetworkRepository["listHubs"]>>[number];

function parkingStatuses(bays: HubWithInventory["parkingBays"]) {
  return new Map(bays.map((bay) => [bay.id, effectiveParkingStatus(bay)]));
}

function summarizeHub({ vehicles, parkingBays, chargers, ...hub }: HubWithInventory) {
  const parking = parkingStatuses(parkingBays);
  const parkingOpen = acceptsNewCommitment(hub.parkingStatus);
  return {
    ...hub,
    counts: {
      vehicles: vehicles.length,
      availableVehicles: acceptsNewCommitment(hub.rentalStatus) ? vehicles.filter((vehicle) => effectiveVehicleStatus(vehicle) === "AVAILABLE").length : 0,
      parkingBays: parkingBays.length,
      availableParkingBays: parkingOpen ? [...parking.values()].filter((status) => status === "AVAILABLE").length : 0,
      chargers: chargers.length,
      availableChargers: parkingOpen && acceptsNewCommitment(hub.chargingStatus)
        ? chargers.filter((charger) => effectiveChargerStatus(charger, parking.get(charger.parkingBayId)) === "AVAILABLE").length : 0,
    },
  };
}

function normalizePlaceName(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

function isRentable(vehicleStatus: string, rentalStatus: string): boolean {
  return vehicleStatus === "AVAILABLE" && rentalStatus === "AVAILABLE";
}

export function createNetworkService(repository: NetworkRepository) {
  return {
    checkConnection: repository.checkConnection,
    async listHubs() {
      return (await repository.listHubs()).map(summarizeHub);
    },
    async listLocations(query: string) {
      const terms = normalizePlaceName(query).split(/\s+/).filter(Boolean);
      const locations = await repository.listLocations();
      return locations.filter((location) => {
        const searchable = normalizePlaceName(`${location.name} ${location.address}`);
        return isPoint(location) && terms.every((term) => searchable.includes(term));
      }).map(({ slug, ...location }) => ({ ...location, hubSlug: slug }));
    },
    async listNearbyHubs(origin: Point & { onlyRentable?: boolean }) {
      const hubs = await repository.listHubs();
      return hubs.filter(isPoint)
        .map((hub) => ({ ...summarizeHub(hub), distanceKm: distanceKm(origin, hub) }))
        .filter((hub) => hub.distanceKm <= searchRadiusKm && (!origin.onlyRentable || hub.counts.availableVehicles > 0))
        .sort((first, second) => first.distanceKm - second.distanceKm || first.slug.localeCompare(second.slug));
    },
    async findHub(slug: string) {
      const hub = await repository.findHub(slug);
      if (!hub) {
        return null;
      }
      const hubReference = { slug: hub.slug, name: hub.name };
      const parking = parkingStatuses(hub.parkingBays);
      return {
        ...summarizeHub(hub),
        vehicles: hub.vehicles.map(({ bookings, transfers, ...vehicle }) => {
          const status = effectiveVehicleStatus({ status: vehicle.status, bookings, transfers });
          return { ...vehicle, status, hub: hubReference, rentable: isRentable(status, hub.rentalStatus) };
        }),
        parkingBays: hub.parkingBays.map((bay) => ({ id: bay.id, code: bay.code, status: effectiveParkingStatus(bay) })),
        chargers: hub.chargers.map((charger) => ({ ...charger, status: effectiveChargerStatus(charger, parking.get(charger.parkingBayId)) })),
      };
    },
    async listVehicles(filters: VehicleFilters) {
      return (await repository.listVehicles(filters)).map(({ hub, bookings, transfers, ...vehicle }) => {
        const status = effectiveVehicleStatus({ status: vehicle.status, bookings, transfers });
        return { ...vehicle, status, hub: { slug: hub.slug, name: hub.name }, rentable: isRentable(status, hub.rentalStatus) };
      });
    },
  };
}

export type NetworkService = ReturnType<typeof createNetworkService>;
