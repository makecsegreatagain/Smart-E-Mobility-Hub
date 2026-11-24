(function (root) {
  const demoHubs = [
    { route: 'Metro · Suoi Tien', name: 'Metro Suoi Tien', location: 'VNU campus east gate', vehicles: 34, parking: 28, chargers: 14, lat: 10.8798, lon: 106.8042 },
    { route: 'HCMUT · Thu Duc Campus', name: 'HCMUT Thu Duc Campus Hub', aliases: ['Đại học Bách khoa', 'Ho Chi Minh City University of Technology Thu Duc Campus'], location: 'VNU campus, Linh Trung', vehicles: 18, parking: 14, chargers: 6, lat: 10.8762, lon: 106.7985 },
    { route: 'VNU · Central Library', name: 'VNU Central Library', location: 'VNU campus, Linh Trung', vehicles: 24, parking: 30, chargers: 10, lat: 10.8702, lon: 106.8027 },
    { route: 'VNU Dormitory Hub', name: 'VNU Dormitory Hub', location: 'VNU campus, Linh Trung', vehicles: 20, parking: 16, chargers: 6, lat: 10.8724, lon: 106.7993 },
    { route: 'HCMUS Campus Hub', name: 'HCMUS Campus Hub', location: 'VNU campus, Linh Trung', vehicles: 16, parking: 12, chargers: 4, lat: 10.8704, lon: 106.8002 },
    { route: 'UIT Campus Hub', name: 'UIT Campus Hub', location: 'VNU campus, Linh Trung', vehicles: 16, parking: 12, chargers: 4, lat: 10.8708, lon: 106.8026 },
    { route: 'International University Hub', name: 'International University Hub', location: 'VNU campus, Linh Trung', vehicles: 16, parking: 12, chargers: 4, lat: 10.8753, lon: 106.8005 },
    { route: 'University of Economics and Law Hub', name: 'University of Economics and Law Hub', location: 'VNU campus, Linh Trung', vehicles: 16, parking: 12, chargers: 4, lat: 10.8704, lon: 106.7798 },
    { route: 'USSH Thu Duc Campus Hub', name: 'USSH Thu Duc Campus Hub', location: 'VNU campus, Linh Trung', vehicles: 16, parking: 12, chargers: 4, lat: 10.8719, lon: 106.7992 },
    { route: 'Metro National University Station Hub', name: 'Metro National University Station Hub', location: 'VNU campus east gate', vehicles: 22, parking: 16, chargers: 6, lat: 10.8757, lon: 106.8027 },
    { route: 'VNU Administration Hub', name: 'VNU Administration Hub', location: 'VNU campus, Linh Trung', vehicles: 14, parking: 10, chargers: 4, lat: 10.8755, lon: 106.7986 },
    { route: 'VNU Sports Center Hub', name: 'VNU Sports Center Hub', location: 'VNU campus, Linh Trung', vehicles: 14, parking: 10, chargers: 4, lat: 10.8766, lon: 106.7960 },
    { route: 'VNU Student Cultural House Hub', name: 'VNU Student Cultural House Hub', location: 'VNU campus, Linh Trung', vehicles: 14, parking: 10, chargers: 4, lat: 10.8732, lon: 106.7990 },
    { route: 'VNU Dormitory Zone B Hub', name: 'VNU Dormitory Zone B Hub', location: 'VNU campus, Linh Trung', vehicles: 16, parking: 12, chargers: 4, lat: 10.8692, lon: 106.7955 },
    { route: 'VNU Campus East Gate Hub', name: 'VNU Campus East Gate Hub', location: 'VNU campus east gate', vehicles: 18, parking: 14, chargers: 6, lat: 10.8785, lon: 106.8067 },
    { route: 'VNU Faculty Cluster Hub', name: 'VNU Faculty Cluster Hub', location: 'VNU campus, Linh Trung', vehicles: 14, parking: 10, chargers: 4, lat: 10.8678, lon: 106.8007 }
  ];

  class User {
    constructor(record = {}) { Object.assign(this, record); }
    updateProfile(profile) {
      const name = String(profile?.name || '').trim();
      if (!name) throw new Error('Enter a profile name.');
      Object.assign(this, profile, { name });
      return this;
    }
  }

  class MobilityHub {
    constructor(record = {}) { Object.assign(this, record); }
    filterServices({ query = '', service = '' } = {}) {
      const term = query.trim().toLowerCase();
      return this.status !== 'Suspended' && (!term || `${this.name} ${this.location}`.toLowerCase().includes(term)) &&
        !(service === 'Parking' && this.service === 'Restrict parking') &&
        !(service === 'Charging' && this.service === 'Restrict charging') &&
        !(service === 'Vehicle rentals' && this.service === 'Restrict vehicle rentals');
    }
  }

  class Vehicle {
    constructor(record = {}) { Object.assign(this, record); }
    checkSuitability(requiredRangeKm = 0) {
      return this.status === 'Available' && Number(this.battery) > 0 && Number(this.rangeKm) >= Number(requiredRangeKm);
    }
  }

  class Reservation {
    constructor(record = {}) { Object.assign(this, record); }
    confirm() {
      if (this.status !== 'AwaitingPayment') throw new Error('Only an unpaid reservation can be confirmed.');
      this.status = 'Confirmed'; this.paymentStatus = 'Paid';
      return this;
    }
    cancel() {
      if (!['AwaitingPayment', 'Confirmed'].includes(this.status)) throw new Error('Reservation cannot be cancelled in its current status.');
      this.status = 'Cancelled';
      return this;
    }
    expireIfUnclaimed(now = Date.now()) {
      if (this.status !== 'Confirmed' || !this.pickupAt || now <= new Date(this.pickupAt).getTime() + 15 * 60000) return false;
      this.status = 'Expired';
      return true;
    }
  }

  class ChargingSession {
    constructor(record = {}) { Object.assign(this, record); }
    start(now = new Date()) {
      if (this.status !== 'Awaiting connection') throw new Error('Session cannot start from its current status.');
      if (this.chargerStatus !== 'Available') throw new Error('Charging point is unavailable.');
      this.status = 'Charging'; this.chargerStatus = 'Charging'; this.startedAt = new Date(now).toISOString();
      return this;
    }
    stop(now = new Date()) {
      if (this.status !== 'Charging') throw new Error('Session cannot end from its current status.');
      const timestamp = new Date(now).toISOString();
      // shortcut: estimate 1.5 kWh per hour until a charger meter supplies measured energy.
      const hours = Math.max(0, new Date(timestamp) - new Date(this.startedAt || timestamp)) / 3600000;
      const energyKwh = Math.round(hours * 1.5 * 10) / 10;
      Object.assign(this, { status: 'Completed', chargerStatus: 'Available', completedAt: timestamp, energy: `${energyKwh.toFixed(1)} kWh`, finalCharge: Math.ceil(energyKwh * (Number(this.ratePerKwh) || 0)) });
      return this;
    }
    interrupt(chargerStatus = 'Out of service') {
      if (this.status !== 'Charging') throw new Error('Session cannot end from its current status.');
      if (!['Available', 'Out of service'].includes(chargerStatus)) throw new Error('Invalid charging point status.');
      this.status = 'Interrupted'; this.chargerStatus = chargerStatus;
      return this;
    }
  }

  class Incident {
    constructor(record = {}) { Object.assign(this, record); }
    resolve({ priority = this.priority, outcome, status = 'Resolved' } = {}) {
      if (!['High', 'Medium', 'Low'].includes(priority) || !['In progress', 'Resolved'].includes(status) || !String(outcome || '').trim()) throw new Error('Provide a valid priority, status, and outcome.');
      Object.assign(this, { priority, status, outcome: String(outcome).trim() });
      return this;
    }
  }

  function mergeHubs(existing = [], defaults = []) {
    const hubs = campusHubs(existing);
    campusHubs(defaults).forEach(hub => { if (!hubs.some(current => current.name === hub.name)) hubs.push({ ...hub }); });
    return hubs;
  }

  function filterHubs(hubs, { query = '', service = '' } = {}) {
    return hubs.filter(hub => new MobilityHub(hub).filterServices({ query, service }));
  }

  function demoVehicles(hubs = demoHubs, locations = {}) {
    // shortcut: show six anonymous sample units per Hub; use paginated fleet storage when real inventory is connected.
    return hubs.flatMap((hub, hubIndex) => Array.from({ length: Math.min(6, Math.max(0, Math.trunc(Number(hub.vehicles) || 0))) }, (_, index) => {
      const type = index % 3 === 0 ? 'Pedal-assist electric bicycle' : 'Electric motorcycle';
      const battery = 35 + ((hubIndex * 17 + index * 19) % 66);
      const id = `${hub.name}-vehicle-${String(index + 1).padStart(3, '0')}`;
      return { id, hub: locations[id] || hub.name, type, battery, rangeKm: Math.round(battery / 100 * (type === 'Electric motorcycle' ? 90 : 60)) };
    }));
  }

  function isCampusPoint(point) {
    return Number(point.lat) >= 10.863 && Number(point.lat) <= 10.887 && Number(point.lon) >= 106.775 && Number(point.lon) <= 106.814;
  }

  function campusHubs(hubs) {
    return hubs.filter(isCampusPoint);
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
    if (time.includes('T')) return Date.parse(time) / 60_000;
    const [hours, mins] = time.split(':').map(Number);
    return hours * 60 + mins;
  }

  function chargingPoints(hubs, settings) {
    return hubs.flatMap(({ name, chargers }) => {
      const hub = settings[name];
      if (!hub?.resourceReported || hub.status === 'Suspended' || hub.service === 'Restrict charging') return [];
      return Object.entries(hub.chargerTypes || {}).flatMap(([connector, count]) =>
        Array.from({ length: Math.min(Number(count) || 0, Number(chargers) || 0) }, (_, index) => ({ hub: name, connector, id: `${name} · ${connector} #${index + 1}` })));
    });
  }

  function allocateChargingSlots(requests, chargers, occupied = []) {
    const taken = [...occupied];
    const ordered = [...requests].sort((a, b) => (a.battery ?? 101) - (b.battery ?? 101) || String(a.next || '').localeCompare(String(b.next || '')));
    return ordered.flatMap(request => {
      const charger = chargers.find(point => point.connector === request.connector && (!request.hub || point.hub === request.hub) && !taken.some(slot => slot.charger === point.id && minutes(request.start) < minutes(slot.end) && minutes(request.end) > minutes(slot.start)));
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
      if (new Reservation(r).expireIfUnclaimed(now)) { r.status = 'Expired'; expired++; }
    });
    return expired;
  }

  function transitionChargingSession(session, action, chargerStatus = 'Out of service', now = new Date()) {
    const entity = new ChargingSession(session);
    if (action === 'start') return { ...entity.start(now) };
    if (action === 'stop') return { ...entity.stop(now) };
    if (action === 'interrupt') return { ...entity.interrupt(chargerStatus) };
    throw new Error('Unknown charging action.');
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

  const api = { User, MobilityHub, Vehicle, Reservation, ChargingSession, Incident, demoHubs, demoVehicles, mergeHubs, filterHubs, campusHubs, isCampusPoint, noticesForUser, operationalNotifications, reservationChargeLabel, chargingPoints, allocateChargingSlots, estimateRoute, summarizeReservations, findChargingSlot, expireReservations, transitionChargingSession, simulateScenario, simulateDemandScenario };
  if (typeof module !== 'undefined') module.exports = api;
  root.MobilityDomain = api;
})(globalThis);
