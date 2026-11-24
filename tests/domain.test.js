const test = require('node:test');
const assert = require('node:assert/strict');
let domain;
try { domain = require('../src/shared/domain.js'); } catch {}

test('hub discovery filters by location and service availability', () => {
  assert.equal(typeof domain?.filterHubs, 'function', 'domain should expose filterHubs');
  const hubs = [
    { name: 'HCMUT Main Campus', location: 'District 10', status: 'Open', service: 'All services active' },
    { name: 'VNU Central Library', location: 'Thu Duc', status: 'Open', service: 'Restrict parking' },
    { name: 'Metro Suoi Tien', location: 'Thu Duc', status: 'Suspended', service: 'All services active' }
  ];
  assert.deepEqual(domain.filterHubs(hubs, { query: 'thu duc', service: 'Parking' }).map(h => h.name), []);
  assert.deepEqual(domain.filterHubs(hubs, { query: '', service: 'Vehicle rentals' }).map(h => h.name), ['HCMUT Main Campus', 'VNU Central Library']);
});

test('domain classes own the behavior shown in the class diagram', () => {
  const { User, MobilityHub, Vehicle, Reservation, ChargingSession, Incident } = domain;
  assert.equal(new User({ id: 'u1', profile: {} }).updateProfile({ name: ' Ada ', phone: '123' }).name, 'Ada');
  assert.equal(new MobilityHub({ name: 'Campus', status: 'Open', service: 'All services active' }).filterServices({ service: 'Parking' }), true);
  assert.equal(new MobilityHub({ name: 'Campus', status: 'Suspended' }).filterServices({}), false);
  assert.equal(new Vehicle({ id: 'v1', battery: 80, rangeKm: 50, status: 'Available' }).checkSuitability(40), true);
  assert.equal(new Vehicle({ id: 'v2', battery: 10, rangeKm: 5, status: 'Available' }).checkSuitability(20), false);
  const reservation = new Reservation({ status: 'AwaitingPayment' });
  reservation.confirm();
  assert.equal(reservation.status, 'Confirmed');
  reservation.cancel();
  assert.equal(reservation.status, 'Cancelled');
  const session = new ChargingSession({ status: 'Awaiting connection', chargerStatus: 'Available' }).start(new Date('2026-11-24T00:00:00Z'));
  assert.equal(session.status, 'Charging');
  assert.equal(session.stop(new Date('2026-11-24T01:00:00Z')).status, 'Completed');
  const resolved = new Incident({ status: 'In progress' }).resolve({ priority: 'High', outcome: 'Repaired' });
  assert.deepEqual([resolved.status, resolved.priority, resolved.outcome], ['Resolved', 'High', 'Repaired']);
});

test('users see all-user notices and hub notices for active bookings only', () => {
  assert.equal(typeof domain?.noticesForUser, 'function', 'domain should expose noticesForUser');
  const notices = [
    { id: 'all', target: 'All users', status: 'Published' },
    { id: 'campus', target: 'HCMUT Main Campus users', status: 'Published' },
    { id: 'old', target: 'VNU Central Library users', status: 'Published' },
    { id: 'withdrawn', target: 'All users', status: 'Withdrawn' }
  ];
  const reservations = [
    { hub: 'HCMUT Main Campus', status: 'Confirmed' },
    { hub: 'VNU Central Library', status: 'Completed' },
    { hub: 'Metro Suoi Tien', status: 'AwaitingPayment' }
  ];
  assert.deepEqual(domain.noticesForUser(notices, reservations).map(notice => notice.id), ['all', 'campus']);
});

test('user operational notifications cover subscribed hub and incident changes only', () => {
  const when = '2026-11-24T10:00:00.000Z';
  const events = domain.operationalNotifications({
    role: 'User', when,
    previousHubSettings: { Campus: { status: 'Open', service: 'All services active' } },
    hubSettings: { Campus: { status: 'Suspended', service: 'All services active' } },
    reservations: [{ hub: 'Campus', status: 'Confirmed' }],
    previousIncidents: [{ id: 'i1', title: 'Charger fault', status: 'Submitted', outcome: '' }],
    incidents: [{ id: 'i1', title: 'Charger fault', status: 'Resolved', outcome: 'Replaced' }]
  });
  assert.equal(events.length, 2);
  assert.deepEqual(events.map(item => item.type), ['service-change', 'incident-update']);
  assert.equal(domain.operationalNotifications({ role: 'Operator', when, hubSettings: { Campus: { status: 'Suspended' } } }).length, 0);
  assert.equal(domain.operationalNotifications({ role: 'User', when, previousHubSettings: {}, hubSettings: { Campus: { status: 'Suspended' } } }).length, 0);
});

test('address fallback contains only hubs in the National University area', () => {
  assert.equal(domain.demoHubs.length, 16);
  assert.ok(domain.demoHubs.every(hub => domain.campusHubs([hub]).length === 1));
  assert.equal(domain.campusHubs([{ name: 'Off-campus', lat: 10.7721, lon: 106.6597 }]).length, 0);
  assert.ok(domain.demoHubs.some(hub => hub.name === 'HCMUT Thu Duc Campus Hub'));
});

test('reservation totals display stored currency units correctly', () => {
  assert.equal(domain.reservationChargeLabel({ finalCharge: 50 }), '₫50k');
  assert.equal(domain.reservationChargeLabel({ estimatedCost: 14700 }), '₫14,700');
  assert.equal(domain.reservationChargeLabel({ rate: 25, hours: 2 }), '₫50k');
});

test('default hub catalog adds locations without overwriting saved hubs', () => {
  assert.equal(new Set(domain.demoHubs.map(h => h.name)).size, 16);
  assert.ok(domain.demoHubs.every(h => h.lat >= 10.863 && h.lat <= 10.887 && h.lon >= 106.775 && h.lon <= 106.814));
  for (const school of ['HCMUT Thu Duc', 'HCMUS', 'UIT', 'International University', 'University of Economics and Law', 'USSH', 'Metro National University Station']) assert.ok(domain.demoHubs.some(h => h.name.includes(school)));
  const saved = [{ name: 'VNU Central Library', location: 'Edited', lat: 10.8702, lon: 106.8027, vehicles: 99 }, { name: 'Old city hub', lat: 10.7721, lon: 106.6597 }];
  const defaults = [{ name: 'VNU Central Library', location: 'Original', lat: 10.8702, lon: 106.8027 }, { name: 'New campus hub', lat: 10.875, lon: 106.8 }, { name: 'Ben Thanh Station', lat: 10.7715, lon: 106.698 }];
  assert.deepEqual(domain.mergeHubs(saved, defaults).map(hub => hub.name), ['VNU Central Library', 'New campus hub']);
});

test('charging allocator respects connector compatibility and occupied time slots', () => {
  assert.equal(typeof domain?.allocateChargingSlots, 'function', 'domain should expose allocateChargingSlots');
  const requests = [
    { id: 'low', vehicle: 'EV-low', battery: 12, connector: 'Type 2', start: '10:00', end: '11:00' },
    { id: 'ccs', vehicle: 'EV-ccs', battery: 20, connector: 'CCS', start: '10:00', end: '11:00' }
  ];
  const chargers = [{ id: 'CP-1', connector: 'Type 2' }, { id: 'CP-2', connector: 'CCS' }];
  const slots = domain.allocateChargingSlots(requests, chargers, [{ charger: 'CP-1', start: '10:00', end: '11:00' }]);
  assert.deepEqual(slots.map(x => [x.id, x.charger]), [['ccs', 'CP-2']]);
});

test('charging allocator prioritizes earlier use when battery levels match', () => {
  const requests = [
    { id: 'later', battery: 18, next: '2026-11-20T16:00:00Z', connector: 'Type 2', start: '10:00', end: '11:00' },
    { id: 'sooner', battery: 18, next: '2026-11-20T12:00:00Z', connector: 'Type 2', start: '10:00', end: '11:00' }
  ];
  const assigned = domain.allocateChargingSlots(requests, [{ id: 'CP-1', connector: 'Type 2' }]);
  assert.equal(assigned[0].id, 'sooner');
});

test('what-if projections use hub capacity and leave source state unchanged', () => {
  const hubs = [{ name: 'Metro', vehicles: 20, availableVehicles: 8, parking: 10, occupiedParking: 6, chargers: 4, availableChargers: 2 }];
  const before = structuredClone(hubs);
  const result = domain.simulateScenario(hubs, 'Metro arrival surge', 'Metro', 50);
  assert.deepEqual(hubs, before);
  assert.equal(result.baselineUtilization, 60);
  assert.equal(result.projectedUtilization, 80);
  assert.ok(result.projectedAvailableVehicles < result.baselineAvailableVehicles);
});

test('each demand what-if scenario changes its matching projection', () => {
  const hub = { name: 'Metro', availableVehicles: 10, availableChargers: 4 };
  const run = scenario => domain.simulateDemandScenario({ hub, scenario, availableVehicles: 10, baselineVehicles: 10, baselineBookings: 20, averageSpeed: 25, weather: 'Clear' });
  const results = [
    run('Metro arrival surge'), run('Charging demand spike'), run('Hub at full capacity'),
    run('Vehicle concentration'), run('Low battery vehicles'), run('Charger outage'),
    run('Vehicle failure'), run('Hub outage')
  ];
  assert.ok(results[0].projectedBookings > 20, 'metro arrivals should add demand');
  assert.equal(results[1].projectedAvailableChargers, 2);
  assert.equal(results[1].recommendation, 'Prioritize charging capacity or redirect charging requests to nearby hubs.');
  assert.equal(results[2].projectedUtilization, 100);
  assert.equal(results[3].projectedVehicles, 6);
  assert.equal(results[4].projectedVehicles, 7);
  assert.equal(results[5].projectedAvailableChargers, 0);
  assert.equal(results[6].projectedVehicles, 9);
  assert.equal(results[7].projectedVehicles, 0);
  assert.equal(new Set(results.map(result => `${result.projectedBookings}/${result.projectedVehicles}/${result.projectedCapacity}/${result.projectedAvailableChargers}/${result.recommendation}`)).size, 8);
});

test('charger outage projection reduces available chargers without changing other hubs', () => {
  const hubs = [
    { name: 'A', vehicles: 10, availableVehicles: 5, parking: 10, occupiedParking: 4, chargers: 4, availableChargers: 3 },
    { name: 'B', vehicles: 8, availableVehicles: 4, parking: 8, occupiedParking: 2, chargers: 2, availableChargers: 2 }
  ];
  const result = domain.simulateScenario(hubs, 'Charger outage', 'A', 30);
  assert.equal(result.projectedAvailableChargers, 0);
  assert.equal(result.networkAvailableVehicles, 9);
});

test('route estimates calculate distance, time, and battery from coordinates', () => {
  assert.equal(typeof domain?.estimateRoute, 'function', 'domain should expose estimateRoute');
  const route = domain.estimateRoute({ lat: 10.77, lon: 106.66 }, { lat: 10.85, lon: 106.77 });
  assert.ok(route.distanceKm > 0);
  assert.equal(route.minutes, Math.ceil(route.distanceKm / 15 * 60));
  assert.equal(route.batteryPercent, Math.ceil(route.distanceKm * 5));
});

test('usage statistics aggregate actual reservation state with a hub filter', () => {
  assert.equal(typeof domain?.summarizeReservations, 'function', 'domain should expose summarizeReservations');
  const reservations = [
    { hub: 'HCMUT', type: 'Vehicle rental · demo', status: 'Confirmed', createdAt: new Date().toISOString() },
    { hub: 'HCMUT', type: 'Parking · EV', status: 'Completed', createdAt: new Date().toISOString() },
    { hub: 'VNU', type: 'Charging · Type 2', status: 'Confirmed', createdAt: new Date().toISOString() }
  ];
  assert.deepEqual(domain.summarizeReservations(reservations, 'HCMUT'), { trips: 1, parking: 1, charging: 0, confirmed: 1, completed: 1, cancelled: 0 });
});

test('fleet follows recorded vehicle locations', () => {
  const hubs = [{ name: 'A', vehicles: 2 }, { name: 'B', vehicles: 2 }];
  const id = domain.demoVehicles(hubs)[0].id;
  const moved = domain.demoVehicles(hubs, { [id]: 'B' });
  assert.equal(moved.find(vehicle => vehicle.id === id).hub, 'B');
  assert.equal(moved.filter(vehicle => vehicle.hub === 'A').length, 1);
});

test('usage statistics apply the selected date window', () => {
  const rows = [
    { type: 'Vehicle rental', status: 'Completed', createdAt: '2026-11-10T00:00:00Z' },
    { type: 'Parking', status: 'Confirmed', createdAt: '2026-10-01T00:00:00Z' }
  ];
  assert.deepEqual(domain.summarizeReservations(rows, 'All hubs', 'Last 7 days', new Date('2026-11-13T00:00:00Z')), { trips: 1, parking: 0, charging: 0, confirmed: 0, completed: 1, cancelled: 0 });
});

test('charging slot adjustment checks the assigned compatible charger', () => {
  assert.equal(typeof domain?.findChargingSlot, 'function', 'domain should expose findChargingSlot');
  const item = { charger: 'CP-1 · Type 2' };
  const slots = ['12:00–13:00', '13:00–14:00'];
  const schedule = [{ charger: 'CP-1 · Type 2', slot: '12:00–13:00' }];
  assert.equal(domain.findChargingSlot(item, slots, schedule), '13:00–14:00');
});

test('charging slot adjustment avoids confirmed reservations on that charger', () => {
  const item = { charger: 'CP-1 · Type 2' };
  const reserved = [{ charger: 'CP-1', start: '12:00', end: '13:00' }];
  assert.equal(domain.findChargingSlot(item, ['12:00–13:00', '13:00–14:00'], [], reserved), '13:00–14:00');
});

test('unclaimed confirmed vehicle reservations expire after 15 minutes', () => {
  const now = Date.parse('2026-11-17T10:15:00Z');
  const rows = [
    { status: 'Confirmed', pickupAt: '2026-11-17T10:00:00Z' },
    { status: 'Confirmed', pickupAt: '2026-11-17T09:59:00Z' },
    { status: 'Picked up', pickupAt: '2026-11-17T09:00:00Z' },
    { status: 'Confirmed' }
  ];

  assert.equal(domain.expireReservations(rows, now), 1);
  assert.deepEqual(rows.map(r => r.status), ['Confirmed', 'Expired', 'Picked up', 'Confirmed']);
});

test('charging session transitions enforce point availability and retain interruption condition', () => {
  assert.equal(typeof domain?.transitionChargingSession, 'function', 'domain should expose transitionChargingSession');
  const waiting = { status: 'Awaiting connection', chargerStatus: 'Available' };
  const active = domain.transitionChargingSession(waiting, 'start');
  assert.equal(active.status, 'Charging');
  assert.equal(active.chargerStatus, 'Charging');
  assert.ok(active.startedAt);
  assert.throws(() => domain.transitionChargingSession({ ...waiting, chargerStatus: 'Unavailable' }, 'start'), /unavailable/);
  const interrupted = domain.transitionChargingSession(active, 'interrupt', 'Out of service');
  assert.equal(interrupted.status, 'Interrupted');
  assert.equal(interrupted.chargerStatus, 'Out of service');
  assert.throws(() => domain.transitionChargingSession(active, 'start'), /cannot start/);
  assert.throws(() => domain.transitionChargingSession(active, 'pause'), /Unknown charging action/);
  assert.throws(() => domain.transitionChargingSession(active, 'interrupt', 'Unknown'), /Invalid charging point status/);
  const completed = domain.transitionChargingSession(active, 'stop');
  assert.equal(completed.status, 'Completed');
  assert.equal(completed.chargerStatus, 'Available');
});

test('demo fleet exposes stable English vehicle types with usable battery and range values', () => {
  assert.equal(typeof domain?.demoVehicles, 'function');
  const hubs = [{ name: 'Campus', vehicles: 4 }];
  const fleet = domain.demoVehicles(hubs);
  assert.deepEqual(fleet, domain.demoVehicles(hubs));
  assert.equal(fleet.length, 4);
  assert.deepEqual(new Set(fleet.map(vehicle => vehicle.type)), new Set(['Electric motorcycle', 'Pedal-assist electric bicycle']));
  assert.ok(fleet.every(vehicle => vehicle.battery >= 0 && vehicle.battery <= 100 && vehicle.rangeKm > 0));
});

test('charging completion records simulated energy, cost, and releases the point', () => {
  const start = new Date('2026-11-24T10:00:00Z'), end = new Date('2026-11-24T12:00:00Z');
  const active = domain.transitionChargingSession({ status: 'Awaiting connection', chargerStatus: 'Available', ratePerKwh: 3500 }, 'start', 'Available', start);
  const completed = domain.transitionChargingSession(active, 'stop', 'Available', end);
  assert.equal(completed.status, 'Completed');
  assert.equal(completed.chargerStatus, 'Available');
  assert.equal(completed.energy, '3.0 kWh');
  assert.equal(completed.finalCharge, 10500);
});
