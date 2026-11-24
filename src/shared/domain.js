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
    { route: 'Dam Sen Park', name: 'Dam Sen Park', location: 'District 11', vehicles: 14, parking: 12, chargers: 4, lat: 10.7784, lon: 106.6358 },
    { route: 'Tao Dan Park Hub', name: 'Tao Dan Park Hub', location: 'District 1', vehicles: 18, parking: 12, chargers: 6, lat: 10.7742, lon: 106.6932 },
    { route: 'Nguyen Hue Hub', name: 'Nguyen Hue Hub', location: 'District 1', vehicles: 20, parking: 10, chargers: 6, lat: 10.7747, lon: 106.7021 },
    { route: 'Bach Dang Wharf Hub', name: 'Bach Dang Wharf Hub', location: 'District 1', vehicles: 16, parking: 10, chargers: 4, lat: 10.7692, lon: 106.7061 },
    { route: 'Tan Dinh Market Hub', name: 'Tan Dinh Market Hub', location: 'District 1', vehicles: 16, parking: 12, chargers: 4, lat: 10.7898, lon: 106.6902 },
    { route: 'Turtle Lake Hub', name: 'Turtle Lake Hub', location: 'District 3', vehicles: 14, parking: 8, chargers: 4, lat: 10.7843, lon: 106.6952 },
    { route: 'Hoa Hung Station Hub', name: 'Hoa Hung Station Hub', location: 'District 10', vehicles: 20, parking: 14, chargers: 6, lat: 10.7824, lon: 106.6819 },
    { route: 'An Dong Market Hub', name: 'An Dong Market Hub', location: 'District 5', vehicles: 16, parking: 12, chargers: 4, lat: 10.7544, lon: 106.6752 },
    { route: 'Binh Tay Market Hub', name: 'Binh Tay Market Hub', location: 'District 6', vehicles: 14, parking: 10, chargers: 4, lat: 10.7493, lon: 106.6514 },
    { route: 'District 4 Riverside Hub', name: 'District 4 Riverside Hub', location: 'District 4', vehicles: 16, parking: 10, chargers: 4, lat: 10.7586, lon: 106.7041 },
    { route: 'Phu Nhuan Market Hub', name: 'Phu Nhuan Market Hub', location: 'Phu Nhuan District', vehicles: 16, parking: 12, chargers: 4, lat: 10.7993, lon: 106.6816 },
    { route: 'Ba Chieu Market Hub', name: 'Ba Chieu Market Hub', location: 'Binh Thanh District', vehicles: 18, parking: 14, chargers: 6, lat: 10.8034, lon: 106.6979 },
    { route: 'Van Thanh Hub', name: 'Van Thanh Hub', location: 'Binh Thanh District', vehicles: 18, parking: 12, chargers: 6, lat: 10.7983, lon: 106.7162 },
    { route: 'Sala Urban Hub', name: 'Sala Urban Hub', location: 'Thu Duc City', vehicles: 18, parking: 14, chargers: 6, lat: 10.7736, lon: 106.7263 },
    { route: 'Binh Trung Tay Hub', name: 'Binh Trung Tay Hub', location: 'Thu Duc City', vehicles: 14, parking: 10, chargers: 4, lat: 10.7782, lon: 106.7651 },
    { route: 'VNU Dormitory Hub', name: 'VNU Dormitory Hub', location: 'Linh Trung, Thu Duc', vehicles: 20, parking: 16, chargers: 6, lat: 10.8724, lon: 106.7993 },
    { route: 'HCMUS Campus Hub', name: 'HCMUS Campus Hub', location: 'Linh Trung, Thu Duc', vehicles: 16, parking: 12, chargers: 4, lat: 10.8704, lon: 106.8002 },
    { route: 'UIT Campus Hub', name: 'UIT Campus Hub', location: 'Linh Trung, Thu Duc', vehicles: 16, parking: 12, chargers: 4, lat: 10.8708, lon: 106.8026 },
    { route: 'International University Hub', name: 'International University Hub', location: 'Linh Trung, Thu Duc', vehicles: 16, parking: 12, chargers: 4, lat: 10.8753, lon: 106.8005 },
    { route: 'University of Economics and Law Hub', name: 'University of Economics and Law Hub', location: 'Linh Trung, Thu Duc', vehicles: 16, parking: 12, chargers: 4, lat: 10.8704, lon: 106.7798 },
    { route: 'USSH Thu Duc Campus Hub', name: 'USSH Thu Duc Campus Hub', location: 'Linh Trung, Thu Duc', vehicles: 16, parking: 12, chargers: 4, lat: 10.8719, lon: 106.7992 },
    { route: 'HCMUTE Campus Hub', name: 'HCMUTE Campus Hub', location: 'Thu Duc City', vehicles: 16, parking: 12, chargers: 4, lat: 10.8504, lon: 106.7716 },
    { route: 'Metro National University Station Hub', name: 'Metro National University Station Hub', location: 'Linh Trung, Thu Duc', vehicles: 22, parking: 16, chargers: 6, lat: 10.8757, lon: 106.8027 }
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

  function campusHubs(hubs) {
    return hubs.filter(hub => /Linh Trung|University Station/i.test(hub.location || ''));
  }

  function noticesForUser(notices = [], reservations = []) {
    return notices.filter(notice => notice.status === 'Published' && (notice.target === 'All users' || reservations.some(reservation => reservation.hub === notice.target.replace(/\s+users$/i, '') && ['Confirmed', 'Picked up'].includes(reservation.status))));
  }

  function operationalNotifications({ role, previousHubSettings = {}, hubSettings = {}, previousIncidents = [], incidents = [], reservations = [], when }) {
    if (role !== 'User') return [];
    const events = [];
    for (const [hub, settings] of Object.entries(hubSettings)) {
      const old = previousHubSettings[hub] || {}, changes = [];
      if (old.status !== settings.status) changes.push(`Status: ${settings.status || 'Open'}`);
      if (old.service !== settings.service) changes.push(`Services: ${settings.service || 'All services active'}`);
      if (!changes.length || !reservations.some(item => item.hub === hub && ['Confirmed', 'Picked up'].includes(item.status))) continue;
      events.push({ id: `service-${hub}-${when}`, type: 'service-change', title: `Service update at ${hub}`, body: `${hub} · ${changes.join(' · ')}`, when, read: false });
    }
    const oldIncidents = new Map(previousIncidents.map(item => [String(item.id), item]));
    for (const incident of incidents) {
      const old = oldIncidents.get(String(incident.id));
      if (old && (old.status !== incident.status || old.outcome !== incident.outcome)) events.push({ id: `incident-${incident.id}-${when}`, type: 'incident-update', title: `Incident update: ${incident.title}`, body: `${incident.status} · ${incident.outcome || incident.title}`, when, read: false });
    }
    return events;
  }

  function reservationChargeLabel(reservation) {
    if (reservation.finalCharge != null) return `₫${Math.ceil(reservation.finalCharge).toLocaleString()}k`;
    if (reservation.estimatedCost != null) return `₫${Math.ceil(reservation.estimatedCost).toLocaleString()}`;
    return `₫${Math.ceil((reservation.rate || 25) * Number(reservation.hours || 1)).toLocaleString()}k`;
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

  function simulateDemandScenario({ hub, scenario, availableVehicles, baselineVehicles = availableVehicles, baselineBookings = 0, bookingDelta = 0, averageSpeed = 25, weather = 'Clear' }) {
    const weatherFactor = { Clear: 1, Rain: 0.8, Storm: 0.55 }[weather] || 1;
    const baselineCapacity = Math.max(0, baselineVehicles) * 25 / 5;
    let vehicles = Math.max(0, Number(availableVehicles) || 0), chargers = Math.max(0, Number(hub.availableChargers) || 0);
    const kind = scenario.toLowerCase();
    if (kind.includes('vehicle failure')) vehicles = Math.max(0, Math.floor(vehicles * 0.9));
    if (kind.includes('low battery')) vehicles = Math.max(0, Math.floor(vehicles * 0.75));
    if (kind.includes('concentration')) vehicles = Math.max(0, Math.floor(vehicles * 0.65));
    if (kind.includes('charging demand')) chargers = Math.max(0, Math.floor(chargers * 0.5));
    if (kind.includes('charger outage')) chargers = 0;
    if (kind.includes('hub outage')) { vehicles = 0; chargers = 0; }
    const capacity = vehicles * Math.max(0, Number(averageSpeed) || 0) * weatherFactor / 5;
    let projectedBookings = Math.max(0, Math.round(Number(baselineBookings) + Number(bookingDelta)));
    if (kind.includes('metro arrival surge')) projectedBookings += Math.ceil(Math.max(1, Number(baselineBookings) || 0) * 0.5);
    if (kind.includes('full capacity')) projectedBookings = Math.max(projectedBookings, capacity);
    const utilization = demand => capacity ? Math.min(100, Math.round(demand / capacity * 100)) : demand ? 100 : 0;
    const baselineUtilization = baselineCapacity ? Math.min(100, Math.round(Math.max(0, baselineBookings) / baselineCapacity * 100)) : baselineBookings ? 100 : 0;
    const projectedUtilization = kind.includes('full capacity') ? 100 : utilization(projectedBookings);
    const recommendation = kind.includes('hub outage') ? 'Redirect trips to another hub.' : kind.includes('charger outage') ? 'Redirect charging sessions to a compatible nearby hub.' : kind.includes('charging demand') ? 'Prioritize charging capacity or redirect charging requests to nearby hubs.' : kind.includes('low battery') ? 'Charge low-battery vehicles before assigning them to trips.' : kind.includes('concentration') ? 'Redistribute vehicles to hubs with shortages.' : kind.includes('vehicle failure') ? 'Remove failed vehicles from service and dispatch replacements.' : kind.includes('metro arrival surge') ? 'Stage vehicles near the metro hub and redirect overflow bookings.' : kind.includes('full capacity') ? 'Redirect arrivals to a nearby hub with free capacity.' : projectedUtilization >= 85 ? 'Add vehicles or redirect bookings to nearby hubs.' : 'Current vehicle capacity can serve the projected bookings.';
    return { baselineVehicles, projectedVehicles: vehicles, baselineBookings, projectedBookings, baselineCapacity: Math.round(baselineCapacity), projectedCapacity: Math.round(capacity), baselineUtilization, projectedUtilization, projectedAvailableChargers: chargers, recommendation };
  }

  const api = { demoHubs, mergeHubs, filterHubs, campusHubs, noticesForUser, operationalNotifications, reservationChargeLabel, allocateChargingSlots, estimateRoute, summarizeReservations, findChargingSlot, expireReservations, transitionChargingSession, simulateScenario, simulateDemandScenario };
  if (typeof module !== 'undefined') module.exports = api;
  root.MobilityDomain = api;
})(globalThis);
