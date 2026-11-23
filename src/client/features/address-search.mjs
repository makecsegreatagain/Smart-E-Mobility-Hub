export function addressCandidates(features = []) {
  const seen = new Set();
  return features.flatMap(feature => {
    const p = feature.properties || {}, street = [p.housenumber, p.street].filter(Boolean).join(' ');
    const label = [p.name, street, p.district, p.city, p.state].filter(Boolean).filter((part, index, parts) => parts.indexOf(part) === index).join(', ');
    const [lon, lat] = feature.geometry?.coordinates || [];
    if (!label || seen.has(label) || !Number.isFinite(lat) || !Number.isFinite(lon) || lat < 10.65 || lat > 10.95 || lon < 106.55 || lon > 106.95) return [];
    seen.add(label);
    return [{ lat, lon, label }];
  });
}

export function createAddressSearch({ getHubs, estimateRoute }) {
  let lastGeocodeAt = 0, timer, controller;
  const matches = new Map();

  async function geocodeAddress(address) {
    if (!address.trim()) throw new Error('Enter an address first.');
    const delay = Math.max(0, 1100 - (Date.now() - lastGeocodeAt));
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    const url = new URL('https://nominatim.openstreetmap.org/search');
    url.search = new URLSearchParams({ q: `${address}, Ho Chi Minh City, Vietnam`, format: 'jsonv2', limit: '1', countrycodes: 'vn', viewbox: '106.55,10.90,106.84,10.70', bounded: '1', 'accept-language': 'en,vi' });
    lastGeocodeAt = Date.now();
    const response = await fetch(url);
    if (!response.ok) throw new Error('Address lookup is temporarily unavailable. Try again.');
    const [place] = await response.json();
    if (!place) throw new Error('Address not found in Ho Chi Minh City.');
    return { lat: Number(place.lat), lon: Number(place.lon), label: place.display_name };
  }

  function suggestFindAddresses(query, onResults, onFallback) {
    clearTimeout(timer);
    controller?.abort();
    matches.clear();
    if (query.length < 3) { onResults([]); onFallback(false); return; }
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const url = new URL('https://photon.komoot.io/api/');
        url.search = new URLSearchParams({ q: `${query}, Ho Chi Minh City`, limit: '5', lat: '10.7769', lon: '106.7009', bbox: '106.55,10.65,106.95,10.95' });
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error('Address suggestions are unavailable.');
        const candidates = addressCandidates((await response.json()).features || []);
        candidates.forEach(point => matches.set(point.label, point));
        onResults(candidates.map(point => point.label));
        onFallback(candidates.length === 0);
      } catch (error) { if (error.name !== 'AbortError') onFallback(true); }
    }, 500);
  }

  function nearestHubs(point, predicate = () => true) {
    return getHubs().filter(hub => Number.isFinite(hub.lat) && Number.isFinite(hub.lon) && predicate(hub)).map(hub => ({ hub, distance: estimateRoute(point, hub).distanceKm })).sort((a, b) => a.distance - b.distance);
  }

  async function pointForAddress(address) { return matches.get(address) || geocodeAddress(address); }

  async function getRoadRoute(points) {
    const coordinates = points.map(point => `${point.lon},${point.lat}`).join(';');
    const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`);
    if (!response.ok) throw new Error('Route service is unavailable. Try again.');
    const data = await response.json();
    if (!data.routes?.length) throw new Error('No drivable route found between these places.');
    return data.routes[0];
  }

  return { geocodeAddress, suggestFindAddresses, nearestHubs, pointForAddress, getRoadRoute };
}
