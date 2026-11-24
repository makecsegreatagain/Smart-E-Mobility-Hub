export interface Point {
  latitude: number;
  longitude: number;
}

const earthRadiusKm = 6371.0088;
export const searchRadiusKm = 3;

export function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== "object" || !("latitude" in value) || !("longitude" in value)) {
    return false;
  }

  const { latitude, longitude } = value;
  return typeof latitude === "number" && Number.isFinite(latitude) && Math.abs(latitude) <= 90
    && typeof longitude === "number" && Number.isFinite(longitude) && Math.abs(longitude) <= 180;
}

export function distanceKm(origin: Point, destination: Point): number {
  const toRadians = Math.PI / 180;
  const deltaLatitude = (destination.latitude - origin.latitude) * toRadians;
  const deltaLongitude = (destination.longitude - origin.longitude) * toRadians;
  const haversine = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(origin.latitude * toRadians) * Math.cos(destination.latitude * toRadians)
    * Math.sin(deltaLongitude / 2) ** 2;

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(Math.min(1, haversine)));
}
