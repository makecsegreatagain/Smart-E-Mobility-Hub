(function (root) {
  const demoHubs = [
    { route: 'HCMUT · Main Campus', name: 'HCMUT Main Campus', location: 'District 10', vehicles: 30, parking: 30, chargers: 12, lat: 10.7721, lon: 106.6597 },
    { route: 'Metro · Suoi Tien', name: 'Metro Suoi Tien', location: 'University Station', vehicles: 34, parking: 28, chargers: 14, lat: 10.8798, lon: 106.8042 },
    { route: 'VNU · Central Library', name: 'VNU Central Library', location: 'Linh Trung, Thu Duc', vehicles: 24, parking: 30, chargers: 10, lat: 10.8702, lon: 106.8027 },
    { route: 'Tan Son Nhat Airport', name: 'Tan Son Nhat Airport', location: 'Tan Binh District', vehicles: 22, parking: 18, chargers: 8, lat: 10.8185, lon: 106.6588 },
    { route: 'Ben Thanh Station', name: 'Ben Thanh Station', location: 'District 1', vehicles: 20, parking: 14, chargers: 8, lat: 10.7715, lon: 106.6980 },
    { route: 'Saigon Central Post Office', name: 'Saigon Central Post Office', location: 'District 1', vehicles: 16, parking: 12, chargers: 6, lat: 10.7798, lon: 106.6990 },
    { route: 'Landmark 81', name: 'Landmark 81', location: 'Binh Thanh District', vehicles: 26, parking: 20, chargers: 10, lat: 10.7950, lon: 106.7218 },
    { route: 'Thu Duc City Center', name: 'Thu Duc City Center', location: 'Thu Duc City', vehicles: 18, parking: 16, chargers: 6, lat: 10.8474, lon: 106.7530 },
    { route: 'Crescent Mall', name: 'Crescent Mall', location: 'District 7', vehicles: 21, parking: 24, chargers: 8, lat: 10.7298, lon: 106.7191 },
    { route: 'Cho Lon Market', name: 'Cho Lon Market', location: 'District 5', vehicles: 15, parking: 18, chargers: 4, lat: 10.7505, lon: 106.6503 },
    { route: 'Dam Sen Park', name: 'Dam Sen Park', location: 'District 11', vehicles: 14, parking: 12, chargers: 4, lat: 10.7784, lon: 106.6358 }
  ];

  function mergeHubs(existing = [], defaults = []) {
    const hubs = [...existing];
    defaults.forEach(hub => { if (!hubs.some(current => current.name === hub.name)) hubs.push({ ...hub }); });
    return hubs;
  }

  function filterHubs(hubs, { query = '', service = '' } = {}) {
    const term = query.trim().toLowerCase();
    return hubs.filter(hub => {
      if (hub.status === 'Suspended') return false;
      if (term && !`${hub.name} ${hub.location}`.toLowerCase().includes(term)) return false;
      if (service === 'Parking' && hub.service === 'Restrict parking') return false;
      if (service === 'Charging' && hub.service === 'Restrict charging') return false;
      if (service === 'Vehicle rentals' && hub.service === 'Restrict vehicle rentals') return false;
      return true;
    });
  }

  function minutes(time) {
    const [hours, mins] = time.split(':').map(Number);
    return hours * 60 + mins;
  }

  function allocateChargingSlots(requests, chargers, occupied = []) {
    const taken = [...occupied];
    const ordered = [...requests].sort((a, b) => a.battery - b.battery || String(a.next || '').localeCompare(String(b.next || '')));
    return ordered.flatMap(request => {
      const charger = chargers.find(point => point.connector === request.connector && !taken.some(slot => slot.charger === point.id && minutes(request.start) < minutes(slot.end) && minutes(request.end) > minutes(slot.start)));
      if (!charger) return [];
      taken.push({ charger: charger.id, start: request.start, end: request.end });
      return [{ ...request, charger: charger.id }];
    });
  }

  function estimateRoute(from, to) {
    const radians = value => value * Math.PI / 180;
    const dLat = radians(to.lat - from.lat), dLon = radians(to.lon - from.lon);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(from.lat)) * Math.cos(radians(to.lat)) * Math.sin(dLon / 2) ** 2;
    const distanceKm = 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return { distanceKm: Math.round(distanceKm * 10) / 10, minutes: Math.ceil(distanceKm / 15 * 60), batteryPercent: Math.ceil(distanceKm * 5) };
  }

  function summarizeReservations(reservations, hub = 'All hubs', period = 'This semester', now = new Date()) {
    const days = period === 'Last 7 days' ? 7 : period === 'Last 30 days' ? 30 : 120;
    const cutoff = now.getTime() - days * 86400000;
    const rows = reservations.filter(r => (hub === 'All hubs' || r.hub === hub) && new Date(r.createdAt).getTime() >= cutoff);
    return {
      trips: rows.filter(r => r.type.startsWith('Vehicle rental')).length,
      parking: rows.filter(r => r.type.startsWith('Parking')).length,
      charging: rows.filter(r => r.type.startsWith('Charging')).length,
      confirmed: rows.filter(r => r.status === 'Confirmed').length,
      completed: rows.filter(r => r.status === 'Completed').length,
      cancelled: rows.filter(r => r.status === 'Cancelled').length
    };
  }

  function findChargingSlot(item, slots, schedule, occupied = []) {
    const charger = item.charger.split(' · ')[0];
    const minutes = value => { const [h, m] = value.split(':').map(Number); return h * 60 + m; };
    return slots.find(slot => {
      const [start, end] = slot.split('–');
      return !occupied.some(other => other.charger === charger && minutes(start) < minutes(other.end) && minutes(end) > minutes(other.start)) && !schedule.some(other => {
        if (other === item || other.charger.split(' · ')[0] !== charger) return false;
        const [otherStart, otherEnd] = other.slot.split('–');
        return minutes(start) < minutes(otherEnd) && minutes(end) > minutes(otherStart);
      });
    });
  }

  function expireReservations(reservations, now = Date.now()) {
    let expired = 0;
    reservations.forEach(r => {
      if (r.status === 'Confirmed' && r.pickupAt && now > new Date(r.pickupAt).getTime() + 15 * 60000) {
        r.status = 'Expired';
        expired++;
      }
    });
    return expired;
  }

  function transitionChargingSession(session, action, chargerStatus = 'Out of service') {
    if (action === 'start') {
      if (session.status !== 'Awaiting connection') throw new Error('Session cannot start from its current status.');
      if (session.chargerStatus !== 'Available') throw new Error('Charging point is unavailable.');
      return { ...session, status: 'Charging', chargerStatus: 'Charging' };
    }
    if (!['stop', 'interrupt'].includes(action)) throw new Error('Unknown charging action.');
    if (session.status !== 'Charging') throw new Error('Session cannot end from its current status.');
    if (action === 'interrupt' && !['Available', 'Out of service'].includes(chargerStatus)) throw new Error('Invalid charging point status.');
    return action === 'stop'
      ? { ...session, status: 'Completed', chargerStatus: 'Available' }
      : { ...session, status: 'Interrupted', chargerStatus };
  }

  function simulateScenario(hubs, scenario, selectedHub, increase = 30) {
    const rows = hubs.map(hub => ({
      ...hub,
      availableVehicles: Math.max(0, Number(hub.availableVehicles) || 0),
      availableChargers: Math.max(0, Number(hub.availableChargers) || 0),
      utilization: hub.parking > 0 ? Math.min(100, Math.round((hub.occupiedParking || 0) / hub.parking * 100)) : 0
    }));
    const hub = rows.find(row => row.name === selectedHub);
    if (!hub) throw new RangeError(`Unknown hub: ${selectedHub}`);
    const kind = scenario.toLowerCase();
    let recommendation = 'Direct users to nearby Hubs with available vehicles and parking.';
    if (kind.includes('charging')) {
      hub.availableChargers = Math.max(0, hub.availableChargers - Math.max(1, Math.ceil(hub.chargers * .5)));
      recommendation = 'Prioritize low-battery vehicles and move flexible sessions to compatible Hubs.';
    } else if (kind.includes('charger outage')) {
      hub.availableChargers = 0;
      recommendation = 'Redirect charging sessions to compatible chargers at nearby Hubs.';
    } else if (kind.includes('hub outage')) {
      hub.availableVehicles = 0;
      hub.availableChargers = 0;
      hub.utilization = 0;
      recommendation = 'Mark this Hub unavailable and redirect users to nearby Hubs.';
    } else if (kind.includes('vehicle failure')) {
      hub.availableVehicles = Math.max(0, hub.availableVehicles - Math.max(1, Math.ceil(hub.vehicles * .1)));
      recommendation = 'Remove failed vehicles from service and dispatch replacements.';
    } else if (kind.includes('low battery')) {
      hub.availableVehicles = Math.max(0, hub.availableVehicles - Math.ceil(hub.availableVehicles * .25));
      recommendation = 'Prioritize charging vehicles needed for upcoming reservations.';
    } else if (kind.includes('concentration')) {
      hub.availableVehicles = Math.max(0, hub.availableVehicles - Math.ceil(hub.availableVehicles * .35));
      recommendation = 'Redistribute vehicles from this Hub to locations with shortages.';
    } else {
      const added = Math.ceil(Math.max(0, hub.parking - (hub.occupiedParking || 0)) * Math.max(0, increase) / 100);
      hub.utilization = hub.parking > 0 ? Math.min(100, Math.round(((hub.occupiedParking || 0) + added) / hub.parking * 100)) : 0;
      hub.availableVehicles = Math.max(0, hub.availableVehicles - Math.ceil(hub.availableVehicles * Math.max(0, increase) / 100));
      if (kind.includes('capacity')) {
        hub.utilization = 100;
        recommendation = 'Redirect arrivals to a nearby Hub with free parking.';
      }
    }
    return {
      baselineUtilization: rows.find(row => row.name === selectedHub).parking > 0 ? Math.min(100, Math.round((hub.occupiedParking || 0) / hub.parking * 100)) : 0,
      projectedUtilization: hub.utilization,
      baselineAvailableVehicles: Math.max(0, Number(hubs.find(row => row.name === selectedHub).availableVehicles) || 0),
      projectedAvailableVehicles: hub.availableVehicles,
      projectedAvailableChargers: hub.availableChargers,
      networkAvailableVehicles: rows.reduce((total, row) => total + row.availableVehicles, 0),
      recommendation
    };
  }

  const api = { demoHubs, mergeHubs, filterHubs, allocateChargingSlots, estimateRoute, summarizeReservations, findChargingSlot, expireReservations, transitionChargingSession, simulateScenario };
  if (typeof module !== 'undefined') module.exports = api;
  root.MobilityDomain = api;
})(globalThis);
