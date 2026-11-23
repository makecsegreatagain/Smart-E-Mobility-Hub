(async function init() {
const pages = { overview: 'Overview', find: 'Find a vehicle', journey: 'Plan a journey', charging: 'Charging', reservations: 'My reservations', hubs: 'Mobility hubs', parking: 'Reserve parking', notifications: 'Notifications', reports: 'My incident reports', account: 'My account', network: 'Network monitor', alerts: 'Alerts & incidents', statistics: 'Usage statistics', hubadmin: 'Hub & service management', transfers: 'Vehicle transfers', schedule: 'Smart charging schedule', tariffs: 'Tariff settings', notices: 'Service notices', sessions: 'Charging operations', simulation: 'What-if simulation' };
const userPages = ['overview', 'find', 'journey', 'charging', 'reservations', 'hubs', 'parking', 'notifications', 'reports', 'account'];
const operatorPages = ['network', 'alerts', 'statistics', 'hubadmin', 'transfers', 'schedule', 'tariffs', 'notices', 'sessions', 'simulation', 'account'];
const hubLocations = MobilityDomain.demoHubs;
const toast = document.getElementById('toast'), back = document.getElementById('modalback');
let timer, action, previousFocus, hubMap, journeyMap, journeyOverlays, selectedVehicleHub = '', preferredChargingHub = '', preferredChargingStart = '', preferredChargingConnector = 'Type 2', preferredChargingVehicle = 'Xe máy điện', lastGeocodeAt = 0, findAddressTimer, findAddressController, viewMode = 'auto';
const findAddressMatches = new Map();
const seed = { reservations: [], incidents: [], resolved: [], alerts: [] };
let currentAccount = null, backendState = null;
try { const response = await fetch('/api/session'); if (response.ok) currentAccount = await response.json(); } catch {}
document.getElementById('authGate').hidden = Boolean(currentAccount);
if (currentAccount) try { const response = await fetch('/api/state'); if (response.ok) backendState = await response.json(); } catch {}
let state;
try { state = { ...seed, ...(backendState || JSON.parse(localStorage.getItem(`emotion-demo-${currentAccount?.id || 'local'}`) || '{}')) }; } catch { state = seed; }

// shortcut: legacy sample bookings get a session date; persist real event timestamps when real history is connected.
state.reservations.forEach(r => { r.createdAt ||= new Date().toISOString(); });
state.role = currentAccount?.role || 'User'; state.notices ||= []; state.notifications ||= []; state.alerts ||= []; state.hubSettings ||= {};
state.notifications.forEach((n, index) => { n.id ||= `saved-${index}`; n.title ||= n.text?.slice(0, 80) || 'Service update'; n.body ||= n.text || n.title; });

state.hubs = MobilityDomain.mergeHubs(state.hubs, hubLocations);
state.transfers ||= [];
state.chargingSessions ||= [];
state.chargingSessions.forEach(s => { s.chargerStatus ||= s.status === 'Charging' ? 'Charging' : s.status === 'Interrupted' ? 'Out of service' : 'Available'; });
state.chargingSchedule ||= [];
state.lastUpdated ||= new Date().toISOString();
state.incidents.forEach(i => { if (!state.alerts.some(a => String(a.id) === `incident-${i.id}`)) state.alerts.unshift({ id: `incident-${i.id}`, title: i.title, detail: i.detail, hub: i.hub, priority: i.priority || 'Medium', status: i.status === 'Resolved' ? 'Resolved' : 'Open', outcome: i.outcome || '' }); });
let saveQueue = Promise.resolve(), saveRevision = 0, savedRevision = 0;
if (MobilityDomain.expireReservations(state.reservations)) {
  notify('An unclaimed vehicle reservation expired and its resources were released.');
  save();
}
function save() { const revision = ++saveRevision; state.lastUpdated = new Date().toISOString(); state.reservations.forEach(r => { r.createdAt ||= state.lastUpdated; }); const snapshot = JSON.stringify(state); try { localStorage.setItem(`emotion-demo-${currentAccount?.id || 'local'}`, snapshot); } catch { message('Could not save demo data in this browser.'); } if (location.protocol !== 'file:') saveQueue = saveQueue.then(async () => { const response = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: snapshot }); if (!response.ok) throw new Error('Save failed'); savedRevision = revision; }).catch(() => message('Could not save demo data to the local server.')); renderFreshness(); if (document.getElementById('networkHubRows')) renderNetwork(); if (document.querySelector('#statistics .stats')) renderStatistics(); }
async function syncSharedState() { if (!currentAccount || savedRevision !== saveRevision) return; const response = await fetch('/api/state'); if (!response.ok) return; const remote = await response.json(); if (!remote) return; const fields = ['hubs', 'hubSettings', 'transfers', 'chargingSessions', 'chargingSchedule', 'tariffs', 'notices', 'alerts', 'incidents', 'reservations', 'lastUpdated']; if (!fields.some(key => key in remote && JSON.stringify(state[key]) !== JSON.stringify(remote[key]))) return; fields.forEach(key => { if (key in remote) state[key] = remote[key]; }); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderParkingAvailability(); renderChargingPoints(); renderNetwork(); renderStatistics(); renderFreshness(); }
function renderFreshness() { const time = new Date(state.lastUpdated), stale = Date.now() - time > 5 * 60_000, label = `${stale ? 'Stale demo snapshot' : 'Demo snapshot updated'} · ${time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; document.querySelectorAll('#snapshotTime, #networkFreshness').forEach(el => { el.textContent = label; el.classList.toggle('warn', stale); }); }
function message(text) { toast.textContent = text; toast.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => toast.classList.remove('show'), 2600); }
function currentTariff(key, fallback) { return state.tariffs?.effective && state.tariffs.effective > new Date().toISOString().slice(0, 10) ? fallback : Number(state.tariffs?.[key] ?? fallback); }
function notify(text) { state.notifications.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: text.slice(0, 80), body: text, text, when: new Date().toLocaleString(), read: false }); const bell = document.getElementById('notif'); if (bell && !bell.querySelector('.dot')) bell.insertAdjacentHTML('beforeend', '<i class="dot"></i>'); if (document.getElementById('notifications')) renderNotifications(); }
function showPage(id) {
  if (!pages[id] || !(`${state.role || 'User'}` === 'Operator' ? operatorPages : userPages).includes(id)) return;
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === id));
  document.querySelectorAll('.nav button[data-page], .mobile-nav button[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === id));
  document.getElementById('crumb').textContent = pages[id];
  if (id === 'hubs') { initHubMap(); requestAnimationFrame(() => hubMap?.invalidateSize()); }
  if (id === 'journey') { initJourneyMap(); requestAnimationFrame(() => journeyMap?.invalidateSize()); }
  document.getElementById('sidebar').classList.remove('open'); window.scrollTo(0, 0);
}
function renderViewMode() {
  const mobile = viewMode === 'mobile' || (viewMode === 'auto' && window.matchMedia('(max-width: 720px)').matches);
  const button = document.getElementById('viewToggle');
  document.body.classList.toggle('view-mobile', viewMode === 'mobile');
  document.body.classList.toggle('view-desktop', viewMode === 'desktop');
  button.querySelector('.view-label').textContent = `${mobile ? 'Desktop' : 'Mobile'} view`;
  button.setAttribute('aria-label', `Switch to ${mobile ? 'desktop' : 'mobile'} view`);
}
window.matchMedia('(max-width: 720px)').addEventListener('change', () => { if (viewMode === 'auto') renderViewMode(); });
function initHubMap() {
  const element = document.getElementById('hubMap');
  if (!element || !window.L || hubMap) return;
  hubMap = L.map(element, { scrollWheelZoom: false, zoomControl: false, minZoom: window.innerWidth < 720 ? 11 : 12 });
  L.control.zoom({ position: 'topright' }).addTo(hubMap);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(hubMap);
  state.hubs.filter(hub => Number.isFinite(hub.lat) && Number.isFinite(hub.lon)).forEach(hub => {
    const marker = L.marker([hub.lat, hub.lon]).addTo(hubMap).bindPopup(() => renderHubPopup(hub), { direction: 'top', maxWidth: 280, maxHeight: 240, autoPanPadding: [20, 64] });
    marker.on('popupopen', event => event.popup.getElement().querySelector('[data-view-hub]')?.addEventListener('click', () => { selectedVehicleHub = hub.name; showPage('find'); filterVehicles(); }));
  });
  element.setAttribute('aria-label', `Map of ${state.hubs.length} simulated mobility hubs in Ho Chi Minh City`);
  hubMap.fitBounds(state.hubs.filter(hub => Number.isFinite(hub.lat) && Number.isFinite(hub.lon)).map(hub => [hub.lat, hub.lon]), { padding: [28, 28] });
}
function renderHubPopup(hub) {
  const saved = state.hubSettings[hub.name] || {}, chargers = saved.chargerTypes || {}, availableChargers = (Number(chargers['Type 2']) || 0) + (Number(chargers.CCS) || 0), status = saved.resourceReported ? saved.status || 'Open' : 'Not reported';
  return `<div class="hub-popup"><b>${esc(hub.name)}</b><br><small>${esc(hub.location)}</small><div style="margin:8px 0;line-height:1.8">Status: ${esc(status)}<br>Vehicles: ${Number(saved.availableVehicles) || 0} / ${hub.vehicles}<br>Vehicle types: Xe máy điện · Xe đạp điện trợ lực<br>Parking free: ${freeParking(hub.name)} / ${hub.parking}<br>Chargers: ${availableChargers} / ${hub.chargers}</div><button class="link" data-view-hub="${esc(hub.name)}">View vehicles →</button></div>`;
}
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
function populateFindHubPicker() {
  const select = document.getElementById('findHubPicker');
  state.hubs.filter(hub => /Linh Trung|University Station/i.test(hub.location)).forEach(hub => select.add(new Option(hub.name, hub.name)));
}
function suggestFindAddresses(query) {
  clearTimeout(findAddressTimer);
  findAddressController?.abort();
  if (findAddressMatches.has(query)) return;
  findAddressMatches.clear();
  document.getElementById('findAddressSuggestions').replaceChildren();
  if (query.trim().length < 3) return;
  findAddressTimer = setTimeout(async () => {
    findAddressController = new AbortController();
    const fallback = document.getElementById('findHubFallback'), options = document.getElementById('findAddressSuggestions');
    try {
      const url = new URL('https://photon.komoot.io/api/');
      url.search = new URLSearchParams({ q: `${query}, Ho Chi Minh City`, limit: '5', lat: '10.7769', lon: '106.7009', bbox: '106.55,10.65,106.95,10.95' });
      const response = await fetch(url, { signal: findAddressController.signal });
      if (!response.ok) throw new Error('Address suggestions are unavailable.');
      const features = (await response.json()).features || [];
      options.replaceChildren();
      features.forEach(feature => {
        const p = feature.properties || {}, street = [p.housenumber, p.street].filter(Boolean).join(' '), label = [p.name, street, p.district, p.city, p.state].filter(Boolean).filter((part, index, parts) => parts.indexOf(part) === index).join(', ');
        if (!label || findAddressMatches.has(label)) return;
        const [lon, lat] = feature.geometry.coordinates, point = { lat, lon, label };
        findAddressMatches.set(label, point);
        options.append(new Option(label, label));
      });
      fallback.hidden = findAddressMatches.size > 0;
    } catch (error) {
      if (error.name !== 'AbortError') fallback.hidden = false;
    }
  }, 500);
}
function nearestHubs(point, predicate = () => true) {
  return state.hubs.filter(h => Number.isFinite(h.lat) && Number.isFinite(h.lon) && predicate(h)).map(h => ({ hub: h, distance: MobilityDomain.estimateRoute(point, h).distanceKm })).sort((a, b) => a.distance - b.distance);
}
function initJourneyMap() {
  const element = document.getElementById('journeyMap');
  if (!element || !window.L || journeyMap) return;
  journeyMap = L.map(element, { scrollWheelZoom: false }).setView([10.7769, 106.7009], 12);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(journeyMap);
  journeyOverlays = L.layerGroup().addTo(journeyMap);
}
async function getRoadRoute(points) {
  const coordinates = points.map(p => `${p.lon},${p.lat}`).join(';');
  const response = await fetch(`https://router.project-osrm.org/route/v1/driving/${coordinates}?overview=full&geometries=geojson`);
  if (!response.ok) throw new Error('Route service is unavailable. Try again.');
  const data = await response.json();
  if (!data.routes?.length) throw new Error('No drivable route found between these places.');
  return data.routes[0];
}
function renderRole() {
  document.querySelector('[data-role="User"]').hidden = state.role !== 'User';
  document.querySelector('[data-role="Operator"]').hidden = state.role !== 'Operator';
  const label = document.querySelector('.account small'); if (label) label.textContent = state.role === 'User' ? 'Mobility user' : 'System operator';
  const name = document.querySelector('.account b'); if (name && currentAccount) name.textContent = currentAccount.email;
  const quick = state.role === 'User' ? [['overview', '⌂', 'Home'], ['hubs', '⌖', 'Hubs'], ['reservations', '▤', 'Bookings'], ['account', '◉', 'Account']] : [['network', '◫', 'Network'], ['alerts', '♧', 'Alerts'], ['schedule', 'ϟ', 'Schedule'], ['sessions', '⚡', 'Sessions']];
  document.querySelectorAll('.mobile-nav button[data-page]').forEach((button, index) => { const [page, icon, text] = quick[index]; button.dataset.page = page; button.querySelector('.ico').textContent = icon; button.lastElementChild.textContent = text; });
  if (state.profile) for (const [key, value] of Object.entries(state.profile)) { const field = document.querySelector(`#accountForm [name="${key}"]`); if (field) field.value = value; }
  if (state.tariffs) for (const [key, value] of Object.entries(state.tariffs)) { const field = document.querySelector(`#tariffForm [name="${key}"]`); if (field) field.value = value; }
}
function mountRolePages() {
  const content = document.querySelector('.content');
  content.insertAdjacentHTML('beforeend', `
    <section class="page" id="parking"><div class="heading"><div><div class="eyebrow">PRIVATE EV SERVICES</div><h1>Reserve parking</h1><p>Book a parking space at a hub for your private electric vehicle.</p></div></div><div class="bookinggrid"><form class="card formcard" id="parkingForm"><h3>Parking reservation</h3><div class="field"><label>SEARCH BY ADDRESS</label><div style="display:flex;gap:8px"><input id="parkingAddress" placeholder="Your address in Ho Chi Minh City"><button class="btn" type="button" id="parkingSearchBtn">Find nearby</button></div></div><div class="notice" id="parkingHubResults" hidden></div><div class="field"><label>HUB</label><select name="hub"><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></div><div class="field"><label>VEHICLE / PLATE</label><input name="vehicle" required placeholder="e.g. Honda Vision · 59A1-123.45"></div><div class="two"><div class="field"><label>START</label><input name="start" type="datetime-local" required></div><div class="field"><label>END</label><input name="end" type="datetime-local" required></div></div><button class="btn" type="submit">Check availability & reserve</button></form><div class="card panel"><div class="panelhead"><h3>Parking availability</h3><span class="badge">Simulated data</span></div><div class="hublist" id="parkingAvailability"></div></div></div></div></section>
    <section class="page" id="notifications"><div class="heading"><div><div class="eyebrow">INBOX</div><h1>Notifications</h1><p>Booking confirmations, service changes, and incident updates.</p></div><button class="btn secondary" data-ui="read-notifications">Mark all as read</button></div><div class="card panel"><div class="activity"><div class="event"><div class="bubble">✓</div><div><b>Reservation confirmed</b><small>Xe máy điện · HCMUT Main Campus · Today, 8:42 AM</small></div></div><div class="event"><div class="bubble">⚠</div><div><b>Hub service update</b><small>VNU Central Library parking is near capacity · 9:42 AM</small></div></div><div class="event"><div class="bubble">ϟ</div><div><b>Charging session completed</b><small>VNU Central Library · Yesterday, 6:18 PM</small></div></div></div></div></section>
    <section class="page" id="reports"><div class="heading"><div><div class="eyebrow">USER SUPPORT</div><h1>My incident reports</h1><p>Submit a problem and follow its resolution.</p></div><button class="btn" data-ui="report">＋ Report a problem</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>REPORT</th><th>HUB</th><th>SUBMITTED</th><th>STATUS</th><th>OUTCOME</th></tr></thead><tbody id="myReports"><tr><td><b>Battery warning · Xe máy điện</b></td><td>HCMUT Main Campus</td><td>Today, 9:10 AM</td><td><span class="badge warn">In review</span></td><td>Operator notified</td></tr></tbody></table></div></section>
    <section class="page" id="account"><div class="heading"><div><div class="eyebrow">PROFILE</div><h1>My account</h1><p>Update contact details and mobility preferences.</p></div></div><form class="card formcard" id="accountForm"><div class="two"><div class="field"><label>FULL NAME</label><input value="Alex Le" name="name" required></div><div class="field"><label>EMAIL</label><input value="alex.le@student.edu.vn" type="email" name="email" required></div></div><div class="two"><div class="field"><label>PHONE</label><input value="090 000 0000" name="phone"></div><div class="field"><label>PREFERRED VEHICLE</label><select name="preference"><option>Xe máy điện</option><option>Xe đạp điện</option><option>No preference</option></select></div></div><button class="btn" type="submit">Save profile</button></form></section>
    <section class="page" id="statistics"><div class="heading"><div><div class="eyebrow">OPERATIONS ANALYTICS</div><h1>Usage statistics</h1><p>Review simulated resource use and demand by hub and period.</p></div><select class="select"><option>Last 7 days</option><option>Last 30 days</option><option>This semester</option></select></div><div class="stats"><div class="card stat"><div class="label">Vehicle trips</div><div class="value">1,284</div><div class="delta">↑ 8.2% vs prior period</div></div><div class="card stat"><div class="label">Parking utilization</div><div class="value">68%</div><div class="delta">Across 8 hubs</div></div><div class="card stat"><div class="label">Charging sessions</div><div class="value">426</div><div class="delta">Avg. wait 11 min</div></div><div class="card stat"><div class="label">Peak demand</div><div class="value">08:00</div><div class="delta">Metro Suoi Tien</div></div></div><div class="card panel"><div class="panelhead"><h3>Demand estimate by time</h3><select class="select"><option>All hubs</option><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option></select></div><div class="spark"><div class="barwrap"><div class="bar" style="height:35%"></div><small>06:00</small></div><div class="barwrap"><div class="bar hot" style="height:90%"></div><small>08:00</small></div><div class="barwrap"><div class="bar" style="height:62%"></div><small>10:00</small></div><div class="barwrap"><div class="bar" style="height:48%"></div><small>12:00</small></div><div class="barwrap"><div class="bar hot" style="height:82%"></div><small>17:00</small></div><div class="barwrap"><div class="bar" style="height:40%"></div><small>20:00</small></div></div></div></section>
    <section class="page" id="hubadmin"><div class="heading"><div><div class="eyebrow">NETWORK CONFIGURATION</div><h1>Hub & service management</h1><p>Update hub status and restrict individual services when needed.</p></div><button class="btn" data-ui="add-hub">＋ Add hub</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>HUB</th><th>VEHICLES</th><th>PARKING</th><th>CHARGERS</th><th>HUB STATUS</th><th>SERVICE STATUS</th></tr></thead><tbody id="hubSettingsBody"><tr><td><b>HCMUT Main Campus</b></td><td>18 / 30</td><td>21 / 30</td><td>8 / 12</td><td><select class="select" data-service><option>Open</option><option>Restricted</option><option>Suspended</option></select></td><td><select class="select" data-service><option>All services active</option><option>Restrict parking</option><option>Restrict charging</option><option>Restrict vehicle rentals</option></select></td></tr><tr><td><b>Metro Suoi Tien</b></td><td>26 / 34</td><td>20 / 28</td><td>10 / 14</td><td><select class="select" data-service><option>Open</option><option>Restricted</option><option>Suspended</option></select></td><td><select class="select" data-service><option>All services active</option><option>Restrict parking</option><option>Restrict charging</option><option>Restrict vehicle rentals</option></select></td></tr><tr><td><b>VNU Central Library</b></td><td>7 / 24</td><td>27 / 30</td><td>5 / 10</td><td><select class="select" data-service><option>Restricted</option><option>Open</option><option>Suspended</option></select></td><td><select class="select" data-service><option>All services active</option><option>Restrict parking</option><option>Restrict charging</option><option>Restrict vehicle rentals</option></select></td></tr></tbody></table></div><p class="notice" style="margin-top:14px">Changing service status may affect existing reservations. Review impacted bookings before applying in a connected system.</p></section>
    <section class="page" id="transfers"><div class="heading"><div><div class="eyebrow">RESOURCE REDISTRIBUTION</div><h1>Vehicle transfers</h1><p>Review proposals, source availability, and destination capacity.</p></div><button class="btn" data-ui="transfer">＋ Propose transfer</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>VEHICLES</th><th>FROM</th><th>TO</th><th>CAPACITY CHECK</th><th>STATUS</th><th></th></tr></thead><tbody id="transfersBody"><tr><td>3 e-scooters</td><td>Metro Suoi Tien</td><td>VNU Central Library</td><td>3 spaces available</td><td><span class="badge warn">Pending</span></td><td><button class="link" data-ui="approve-transfer">Approve</button> · <button class="link" data-ui="reject-transfer">Reject</button></td></tr></tbody></table></div></section>
    <section class="page" id="schedule"><div class="heading"><div><div class="eyebrow">ENERGY OPERATIONS</div><h1>Smart charging schedule</h1><p>Prioritize low batteries, upcoming trips, and compatible chargers.</p></div><button class="btn" data-ui="allocate">↻ Allocate slots</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>VEHICLE</th><th>BATTERY</th><th>NEXT USE</th><th>CHARGER</th><th>PRIORITY</th><th>SLOT</th><th></th></tr></thead><tbody><tr><td>Xe máy điện</td><td>18%</td><td>Today, 13:00</td><td>CP-08 · Type 2</td><td><span class="badge danger">High</span></td><td>10:00–11:00</td><td><button class="link" data-ui="adjust-slot">Adjust</button></td></tr><tr><td>Xe máy điện</td><td>34%</td><td>Today, 16:30</td><td>CP-11 · Type 2</td><td><span class="badge warn">Medium</span></td><td>11:00–12:00</td><td><button class="link" data-ui="adjust-slot">Adjust</button></td></tr><tr><td>Xe đạp điện</td><td>62%</td><td>Tomorrow</td><td>CP-03 · CCS</td><td><span class="badge">Low</span></td><td>14:00–15:00</td><td><button class="link" data-ui="adjust-slot">Adjust</button></td></tr></tbody></table></div></section>
    <section class="page" id="tariffs"><div class="heading"><div><div class="eyebrow">PRICING CONFIGURATION</div><h1>Prototype tariffs</h1><p>Set simulated prices and the date they take effect.</p></div></div><form class="card formcard" id="tariffForm"><div class="two"><div class="field"><label>VEHICLE RENTAL (₫ / HOUR)</label><input type="number" name="rental" min="0" value="25000" required></div><div class="field"><label>PARKING (₫ / HOUR)</label><input type="number" name="parking" min="0" value="5000" required></div><div class="field"><label>CHARGING (₫ / KWH)</label><input type="number" name="charging" min="0" value="3500" required></div><div class="field"><label>EFFECTIVE FROM</label><input type="date" name="effective" required></div></div><button class="btn" type="submit">Save tariff</button></form></section>
    <section class="page" id="notices"><div class="heading"><div><div class="eyebrow">CUSTOMER COMMUNICATION</div><h1>Service notices</h1><p>Publish, update, or withdraw notices for affected hubs and users.</p></div><button class="btn" data-ui="new-notice">＋ Create notice</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>NOTICE</th><th>TARGET</th><th>STATUS</th><th>UPDATED</th><th></th></tr></thead><tbody id="noticesBody"><tr><td><b>Parking at VNU Library near capacity</b></td><td>VNU Central Library users</td><td><span class="badge">Published</span></td><td>Today, 9:42 AM</td><td><button class="link" data-ui="withdraw-notice">Withdraw</button></td></tr></tbody></table></div></section>
    <section class="page" id="sessions"><div class="heading"><div><div class="eyebrow">CHARGER CONTROL</div><h1>Charging operations</h1><p>Confirm connections and record session start, stop, or interruption.</p></div></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>SESSION</th><th>VEHICLE</th><th>CHARGER</th><th>STATUS</th><th>ENERGY</th><th></th></tr></thead><tbody><tr><td>CS-1024</td><td>Xe máy điện</td><td>HCMUT · CP-02</td><td><span class="badge">Connected · 68%</span></td><td>4.2 kWh</td><td><button class="link" data-ui="stop-session">Stop</button> · <button class="link" data-ui="interrupt-session">Interrupt</button></td></tr><tr><td>CS-1025</td><td>Xe máy điện</td><td>HCMUT · CP-08</td><td><span class="badge warn">Awaiting connection</span></td><td>—</td><td><button class="link" data-ui="start-session">Confirm & start</button></td></tr></tbody></table></div></section>
  `);
}
function modal(title, text, kind, fields = '') {
  previousFocus = document.activeElement;
  action = kind; document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalText').textContent = text; document.getElementById('modalFields').innerHTML = fields;
  document.getElementById('modalOk').textContent = kind === 'info' ? 'Close' : 'Confirm';
  back.classList.add('open'); document.getElementById('modalOk').focus();
}
function closeModal() { back.classList.remove('open'); action = null; previousFocus?.focus(); }
function esc(value) { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function renderReservations() {
  document.querySelector('#reservations tbody').innerHTML = state.reservations.map(r => `<tr><td><b>${esc(r.name)}</b><br><small style="color:var(--muted)">${esc(r.type)}${r.tripPurpose ? ` · ${esc(r.tripPurpose)}` : ''}${r.tripDestination ? ` · To: ${esc(r.tripDestination)}` : ''}${r.finalCharge ? ` · Final charge ₫${r.finalCharge}k` : r.estimatedCost ? ` · Estimate ₫${Math.ceil(r.estimatedCost).toLocaleString()}` : ''}${r.serviceImpact ? ` · Service impact: ${esc(r.serviceImpact)}` : ''}${r.incidentUpdate ? ` · Incident update: ${esc(r.incidentUpdate)}` : ''}</small></td><td>${esc(r.hub)}${r.returnHub ? `<br><small>Return: ${esc(r.returnHub)}</small>` : ''}</td><td>${esc(r.when)}</td><td><span class="badge ${r.status === 'Cancelled' ? 'danger' : ''}">${esc(r.status)}</span></td><td>${r.status === 'Confirmed' && r.type.startsWith('Vehicle') ? `<button class="link" data-res-action="${r.id}" data-next="Picked up">Pick up</button> · ` : ''}${r.status === 'Picked up' ? `<button class="link" data-res-action="${r.id}" data-next="Completed">Return</button> · <button class="link" data-extend="${r.id}">Extend</button> · ` : ''}${r.status === 'Confirmed' ? `<button class="link" data-cancel="${r.id}">Cancel</button>` : ''}${r.status === 'Completed' ? `<button class="link" data-receipt="${r.id}">Receipt</button>` : ''}</td></tr>`).join('');
  renderVehicleAvailability();
  renderParkingAvailability();
  renderOverview();
}
function renderVehicleAvailability() {
  const grid = document.getElementById('vehicleCards'); if (!grid) return;
  const types = ['Xe máy điện', 'Xe đạp điện'];
  grid.innerHTML = state.hubs.flatMap(hub => types.map((type, index) => {
    const settings = state.hubSettings[hub.name] || {}, available = Number(settings.availableVehicles) || 0, blocked = !settings.resourceReported || settings.status === 'Suspended' || settings.service === 'Restrict vehicle rentals', rate = currentTariff('rental', 25000) / 1000;
    return `<article class="card vehicle" data-type="${type}" data-hub="${esc(hub.name)}"><div class="vehicle-art">${index ? '🚲' : '🛵'}<span class="badge ${blocked || !available ? 'warn' : ''}">${blocked || !available ? 'Unavailable' : '● Available'}</span></div><div class="vehicle-body"><h3>${type}</h3><div class="sub">${type} · ${esc(hub.name)}</div><div class="vehicle-meta">${index ? 'Electric assist; rider still pedals.' : 'Powered by electric motor.'}<br>${blocked ? 'Hub inventory not available' : `${available} total vehicles available at this hub`}</div><div class="vehicle-foot"><div><b>₫${rate}k <small>/ hour</small></b></div><button class="btn" data-book="${type}" data-hub="${esc(hub.name)}" ${blocked || !available ? 'disabled' : ''}>${blocked || !available ? 'Unavailable' : 'Reserve'}</button></div></div></article>`;
  })).join('');
  filterVehicles();
}
function renderIncidents() {
  const rows = state.alerts;
  document.querySelector('#alerts tbody').innerHTML = rows.map(r => `<tr><td><span class="badge ${r.priority === 'High' ? 'danger' : 'warn'}">${esc(r.priority)}</span></td><td><b>${esc(r.title)}</b><br><small>${esc(r.detail)}</small></td><td>${esc(r.hub)}</td><td>${esc(r.when || 'Just now')}</td><td><span class="badge ${r.status === 'Resolved' ? '' : 'warn'}">${esc(r.status)}</span></td><td>${r.status === 'Resolved' ? esc(r.outcome || 'Resolved') : `<button class="link" data-resolve="${esc(r.id)}">Review</button>`}</td></tr>`).join('');
  document.querySelector('#alerts .notice').textContent = `⚠  ${rows.filter(r => r.status !== 'Resolved').length} open alert(s) need operator review. Resource status is updated as incidents are handled.`;
}
function renderTransfers() {
  document.querySelector('#transfersBody').innerHTML = state.transfers.map(t => {
    const movedOut = state.transfers.filter(x => x.status === 'Approved' && x.from === t.from).reduce((n, x) => n + x.count, 0);
    const movedIn = state.transfers.filter(x => x.status === 'Approved' && x.to === t.to).reduce((n, x) => n + x.count, 0);
    const destination = state.hubs.find(h => h.name === t.to), capacity = Math.max(0, (destination?.vehicles || 0) - (state.hubSettings[t.to]?.availableVehicles || 0) - movedIn), available = Math.max(0, (state.hubSettings[t.from]?.availableVehicles || 0) - movedOut);
    return `<tr><td>${esc(t.count)} e-scooters</td><td>${esc(t.from)}</td><td>${esc(t.to)}</td><td>${capacity} spaces · ${available} vehicles at source</td><td><span class="badge ${t.status === 'Pending' ? 'warn' : t.status === 'Approved' ? '' : 'danger'}">${esc(t.status)}</span></td><td>${t.status === 'Pending' ? `<button class="link" data-ui="approve-transfer" data-id="${t.id}" ${t.count > capacity || t.count > available ? 'disabled title="Insufficient capacity"' : ''}>Approve</button> · <button class="link" data-ui="reject-transfer" data-id="${t.id}">Reject</button>` : esc(t.decidedAt || 'Decision recorded')}</td></tr>`;
  }).join('');
}
function renderChargingSessions() {
  document.querySelector('#sessions tbody').innerHTML = state.chargingSessions.map(s => `<tr><td>${esc(s.id)}</td><td>${esc(s.vehicle)}</td><td>${esc(s.charger)}<br><small>${esc(s.chargerStatus)}</small></td><td><span class="badge ${['Interrupted', 'Awaiting connection'].includes(s.status) ? 'warn' : ''}">${esc(s.status)}</span></td><td>${esc(s.energy)}</td><td>${s.status === 'Awaiting connection' ? `<button class="link" data-ui="start-session" data-id="${esc(s.id)}" ${s.chargerStatus !== 'Available' ? 'disabled title="Charging point unavailable"' : ''}>Confirm & start</button>` : s.status === 'Charging' ? `<button class="link" data-ui="stop-session" data-id="${esc(s.id)}">Stop</button> · <button class="link" data-ui="interrupt-session" data-id="${esc(s.id)}">Interrupt</button>` : 'Session updated'}</td></tr>`).join('');
}
function renderChargingSchedule() {
  const rank = s => s.battery <= 20 ? 0 : s.battery <= 40 ? 1 : 2;
  document.querySelector('#schedule tbody').innerHTML = [...state.chargingSchedule].sort((a, b) => rank(a) - rank(b) || a.next.localeCompare(b.next)).map(s => `<tr><td>${esc(s.vehicle)}</td><td>${s.battery}%</td><td>${esc(s.next)}</td><td>${esc(s.charger)}</td><td><span class="badge ${rank(s) === 0 ? 'danger' : rank(s) === 1 ? 'warn' : ''}">${rank(s) === 0 ? 'High' : rank(s) === 1 ? 'Medium' : 'Low'}</span></td><td>${esc(s.slot)}</td><td><button class="link" data-ui="adjust-slot" data-id="${esc(s.id)}">Adjust</button></td></tr>`).join('');
}
function renderNotices() {
  const body = document.getElementById('noticesBody');
  body.innerHTML = state.notices.map((n, i) => `<tr><td><b>${esc(n.title)}</b><br><small>${esc(n.message)}</small></td><td>${esc(n.target)}</td><td><span class="badge ${n.status === 'Withdrawn' ? 'warn' : ''}">${esc(n.status)}</span></td><td>${esc(n.updated || 'Just now')}</td><td>${n.status === 'Published' ? `<button class="link" data-ui="edit-notice" data-id="${i}">Edit</button> · <button class="link" data-ui="withdraw-notice" data-id="${i}">Withdraw</button>` : ''}</td></tr>`).join('');
}
function renderUserReports() {
  const body = document.getElementById('myReports');
  body.innerHTML = state.incidents.map(i => `<tr><td><b>${esc(i.title)}</b></td><td>${esc(i.hub)}</td><td>${esc(i.createdAt || 'Just now')}</td><td><span class="badge ${i.status === 'Resolved' ? '' : 'warn'}">${esc(i.status || 'Submitted')}</span></td><td>${esc(i.outcome || 'Awaiting operator review')}</td></tr>`).join('') || '<tr><td colspan="5">No incident reports yet.</td></tr>';
}
function renderNotifications() {
  const list = document.querySelector('#notifications .activity');
  list.innerHTML = state.notifications.length ? state.notifications.map(n => `<button class="event notification-event" data-notification="${esc(n.id)}"><span class="bubble">${n.read ? '✓' : '♧'}</span><span><b>${esc(n.title || n.text)}</b><small>${esc(n.when)}</small></span></button>`).join('') : '<p class="notice">No notifications yet. Updates will appear here.</p>';
  const bell = document.getElementById('notif');
  if (bell) bell.querySelector('.dot')?.remove();
  if (bell && state.notifications.some(n => !n.read)) bell.insertAdjacentHTML('beforeend', '<i class="dot"></i>');
}
function renderHubSettings() {
  document.querySelector('#hubSettingsBody').innerHTML = state.hubs.map(h => { const saved = state.hubSettings[h.name] || {}, chargers = saved.chargerTypes || {}; return `<tr data-hub="${esc(h.name)}"><td><b>${esc(h.name)}</b><br><small>${esc(h.location)}</small><br><button class="link" data-ui="edit-hub" data-hub="${esc(h.name)}">Edit hub</button></td><td><input data-resource="availableVehicles" type="number" min="0" max="${h.vehicles}" value="${saved.availableVehicles || 0}" aria-label="Available vehicles at ${esc(h.name)}"> / ${h.vehicles}</td><td><input data-resource="occupiedParking" type="number" min="0" max="${h.parking}" value="${saved.occupiedParking || 0}" aria-label="Occupied parking at ${esc(h.name)}"> / ${h.parking}</td><td>Type 2 <input data-resource="Type 2" type="number" min="0" max="${h.chargers}" value="${chargers['Type 2'] || 0}"> · CCS <input data-resource="CCS" type="number" min="0" max="${h.chargers}" value="${chargers.CCS || 0}"> / ${h.chargers}</td><td><select class="select" data-service><option ${(!saved.status || saved.status === 'Open') ? 'selected' : ''}>Open</option><option ${saved.status === 'Restricted' ? 'selected' : ''}>Restricted</option><option ${saved.status === 'Suspended' ? 'selected' : ''}>Suspended</option></select></td><td><select class="select" data-service><option ${(!saved.service || saved.service === 'All services active') ? 'selected' : ''}>All services active</option><option ${saved.service === 'Restrict parking' ? 'selected' : ''}>Restrict parking</option><option ${saved.service === 'Restrict charging' ? 'selected' : ''}>Restrict charging</option><option ${saved.service === 'Restrict vehicle rentals' ? 'selected' : ''}>Restrict vehicle rentals</option></select></td></tr>`; }).join('');
  renderHubDiscovery();
  renderVehicleAvailability();
  renderChargingPoints();
  renderOverview();
}
function renderOverview() {
  const values = document.querySelectorAll('#overview .stats .value'); if (!values.length) return;
  const totals = state.hubs.reduce((sum, hub) => { const saved = state.hubSettings[hub.name] || {}, chargers = saved.chargerTypes || {}; sum.vehicles += Number(saved.availableVehicles) || 0; sum.parking += freeParking(hub.name); sum.chargers += (chargers['Type 2'] || 0) + (chargers.CCS || 0); sum.chargerCapacity += hub.chargers; return sum; }, { vehicles: 0, parking: 0, chargers: 0, chargerCapacity: 0 });
  values[0].textContent = totals.vehicles; values[0].nextElementSibling.textContent = `${state.hubs.length} hubs · live shared inventory`;
  values[1].textContent = totals.parking; values[1].nextElementSibling.textContent = `Across ${state.hubs.length} mobility hubs`;
  values[2].innerHTML = `${totals.chargers} <span style="font-size:13px;color:var(--muted)">/ ${totals.chargerCapacity}</span>`; values[2].nextElementSibling.textContent = 'Reported connectors';
  const next = state.reservations.filter(r => r.status === 'Confirmed').map(r => ({ ...r, start: new Date(r.pickupAt || r.chargingStart || r.parkingStart || r.createdAt) })).filter(r => !Number.isNaN(r.start.getTime()) && r.start >= new Date()).sort((a, b) => a.start - b.start)[0];
  values[3].textContent = next ? next.start.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'None'; values[3].nextElementSibling.textContent = next ? `${next.name} · ${next.hub}` : 'No upcoming reservations';
  const hubs = [...state.hubs].sort((a, b) => (state.hubSettings[b.name]?.availableVehicles || 0) - (state.hubSettings[a.name]?.availableVehicles || 0)).slice(0, 3);
  document.querySelector('#overview .dashboard-grid .hublist').innerHTML = hubs.map(hub => `<div class="hub"><span class="hubicon">⌖</span><span><b>${esc(hub.name)}</b><small>${esc(hub.location)}</small></span><div class="capacity"><span class="badge">${state.hubSettings[hub.name]?.status || 'Open'}</span><small>${state.hubSettings[hub.name]?.availableVehicles || 0} vehicles · ${freeParking(hub.name)} parking</small></div></div>`).join('');
  const recent = state.notifications.slice(0, 3);
  document.querySelector('#overview .dashboard-grid .activity').innerHTML = recent.length ? recent.map(n => `<div class="event"><span class="bubble">${n.read ? '✓' : '♧'}</span><span><b>${esc(n.title || n.text)}</b><small>${esc(n.when)}</small></span></div>`).join('') : '<p class="notice">No recent activity.</p>';
  document.querySelector('#overview .eyebrow').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase();
}
function renderStatistics() {
  const hub = document.querySelector('#statistics .panelhead select').value;
  const period = document.querySelector('#statistics .heading select').value;
  const totals = MobilityDomain.summarizeReservations(state.reservations, hub, period);
  const cards = document.querySelectorAll('#statistics .stats .value');
  cards[0].textContent = totals.trips;
  cards[1].textContent = `${totals.parking} bookings`;
  cards[2].textContent = totals.charging;
  cards[3].textContent = `${totals.confirmed} active`;
  document.querySelector('#statistics .panelhead h3').textContent = `Saved sample reservations · ${hub} · ${period}`;
  const max = Math.max(1, totals.trips, totals.parking, totals.charging, totals.confirmed, totals.completed, totals.cancelled);
  document.querySelectorAll('#statistics .bar').forEach((bar, i) => {
    bar.style.height = `${Math.max(8, [totals.trips, totals.parking, totals.charging, totals.confirmed, totals.completed, totals.cancelled][i] / max * 100)}%`;
  });
}
function renderNetwork() {
  const operational = state.hubs.filter(h => state.hubSettings[h.name]?.resourceReported && !['Suspended', 'Restricted'].includes(state.hubSettings[h.name]?.status)).length;
  const totals = state.hubs.reduce((a, h) => { const s = state.hubSettings[h.name] || {}, c = s.chargerTypes || {}; a.available += s.availableVehicles || 0; a.vehicles += h.vehicles; a.occupied += s.occupiedParking || 0; a.parking += h.parking; a.chargers += (c['Type 2'] || 0) + (c.CCS || 0); a.chargerTotal += h.chargers; return a; }, { available: 0, vehicles: 0, occupied: 0, parking: 0, chargers: 0, chargerTotal: 0 });
  const values = document.querySelectorAll('#network .stats .value');
  values[0].textContent = `${state.hubs.length ? Math.round(operational / state.hubs.length * 100) : 0}%`;
  values[0].nextElementSibling.textContent = `${operational} / ${state.hubs.length} hubs with reported resources`;
  values[1].innerHTML = `${totals.available} <span style="font-size:13px;color:var(--muted)">/ ${totals.vehicles}</span>`;
  values[2].textContent = `${totals.parking ? Math.round(totals.occupied / totals.parking * 100) : 0}%`;
  values[2].nextElementSibling.textContent = `${totals.occupied} / ${totals.parking} parking occupied`;
  values[3].textContent = state.alerts.filter(a => a.status !== 'Resolved').length;
  document.querySelector('#networkHubRows').innerHTML = state.hubs.map(h => { const s = state.hubSettings[h.name] || {}, chargers = s.chargerTypes || {}, totalChargers = (chargers['Type 2'] || 0) + (chargers.CCS || 0), status = s.resourceReported ? s.status || 'Open' : 'Not reported'; return `<tr><td><b>${esc(h.name)}</b></td><td>${s.availableVehicles || 0} / ${h.vehicles}</td><td>—</td><td>${s.resourceReported ? `${s.occupiedParking || 0} / ${h.parking}` : 'Not reported'}</td><td>${totalChargers} / ${h.chargers}</td><td><span class="badge ${status === 'Open' ? '' : 'warn'}">${esc(status)}</span></td></tr>`; }).join('');
  document.querySelector('#networkAlerts').innerHTML = state.alerts.filter(a => a.status !== 'Resolved').slice(0, 3).map(a => `<div class="alertrow"><span class="alertsymbol">⚠</span><div><b>${esc(a.title)}</b><div style="color:var(--muted);margin-top:3px">${esc(a.hub)} · ${esc(a.priority)}</div></div></div>`).join('') || '<p class="notice">No open operational alerts.</p>';
}
function renderHubDiscovery() {
  const container = document.getElementById('hubCards'); if (!container) return;
  const hubs = state.hubs.map(h => ({ ...h, ...(state.hubSettings[h.name] || {}) }));
  const matches = MobilityDomain.filterHubs(hubs, { query: document.querySelector('[data-hub-search]').value, service: document.getElementById('hubServiceFilter').value });
  document.querySelector('.hubmap-head .badge').textContent = `${state.hubs.length} demo hubs`;
  document.querySelector('.hub-list-head span').textContent = `${matches.length} locations`;
  container.innerHTML = matches.map(h => { const saved = state.hubSettings[h.name] || {}, chargers = saved.chargerTypes || {}, availableChargers = (chargers['Type 2'] || 0) + (chargers.CCS || 0), status = saved.resourceReported ? saved.status || 'Open' : 'Not reported'; return `<div class="card panel"><div class="panelhead"><h3>${esc(h.name)}</h3><span class="badge ${status === 'Open' ? '' : 'warn'}">${esc(status)}</span></div><small>${esc(h.location)}</small><div style="display:flex;gap:14px;font-size:11px;margin-top:12px"><span>🛵 ${saved.availableVehicles || 0}/${h.vehicles} vehicles</span><span>▱ ${freeParking(h.name)} parking free</span><span>ϟ ${availableChargers}/${h.chargers} chargers</span></div><div style="margin-top:14px"><button class="btn soft" data-view-hub="${esc(h.name)}">View vehicles →</button></div></div>`; }).join('') || '<p class="notice">No hubs match these filters.</p>';
}
function chargerCount(hub, connector) { return Number(state.hubSettings[hub]?.chargerTypes?.[connector]) || 0; }
function reservedChargingSlots(chargers) {
  return state.reservations.filter(r => r.status === 'Confirmed' && r.connector && r.chargingStart && r.chargingEnd)
    .flatMap(r => chargers.filter(c => c.connector === r.connector).map(c => {
      const time = value => { const d = new Date(value); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      return { charger: c.id, start: time(r.chargingStart), end: time(r.chargingEnd) };
    }));
}
function networkSnapshot() {
  return state.hubs.map(h => {
    const saved = state.hubSettings[h.name] || {}, chargers = saved.chargerTypes || {};
    return { ...h, ...saved, availableVehicles: saved.availableVehicles || 0, occupiedParking: saved.occupiedParking || 0, availableChargers: (chargers['Type 2'] || 0) + (chargers.CCS || 0) };
  });
}
function intervalOverlaps(start, end, otherStart, otherEnd) { return new Date(start) < new Date(otherEnd) && new Date(end) > new Date(otherStart); }
function freeParking(name) { const hub = state.hubs.find(h => h.name === name), saved = state.hubSettings[name]; if (!saved?.resourceReported) return 0; const occupied = saved.occupiedParking || 0, holds = state.reservations.filter(r => r.hub === name && r.status === 'Confirmed' && (r.type.startsWith('Parking') || r.type.includes('+ parking'))).length + state.reservations.filter(r => r.returnParkingHub === name && ['Confirmed', 'Picked up', 'Completed'].includes(r.status)).length; return Math.max(0, Number(hub?.parking || 0) - occupied - holds); }
function renderParkingAvailability() {
  const list = document.getElementById('parkingAvailability'); if (!list) return;
  list.innerHTML = state.hubs.map(h => { const free = freeParking(h.name); return `<div class="hub"><span class="hubicon">▱</span><span><b>${esc(h.name)}</b><small>${free} of ${h.parking} spaces available</small></span><span class="badge ${free ? '' : 'warn'}">${free ? 'Available' : 'Full'}</span></div>`; }).join('');
}
function renderChargingPoints() {
  const list = document.getElementById('chargingPoints'); if (!list) return;
  list.innerHTML = state.hubs.map(h => { const saved = state.hubSettings[h.name], types = saved?.chargerTypes || {}, count = (types['Type 2'] || 0) + (types.CCS || 0), unavailable = !saved?.resourceReported || saved.status === 'Suspended' || saved.service === 'Restrict charging'; return `<div class="hub"><span class="hubicon">ϟ</span><span><b>${esc(h.name)}</b><small>${saved?.resourceReported ? `${types['Type 2'] || 0} Type 2 · ${types.CCS || 0} CCS · ${count}/${h.chargers} reported` : 'Charging inventory not reported'}${saved?.service === 'Restrict charging' ? ' · Restricted' : ''}</small></span><span class="badge ${unavailable ? 'warn' : ''}">${unavailable ? 'Unavailable' : 'Available'}</span></div>`; }).join('');
}
function renderActiveSession() {
  const card = document.getElementById('activeChargingSession'); if (!card) return;
  card.innerHTML = `<div class="panelhead"><h3>Charging session</h3><span class="badge">${state.sessionStatus === 'Completed' ? 'Completed' : 'No active session'}</span></div><p class="notice">${state.sessionStatus === 'Completed' ? 'Your latest charging session has ended.' : 'No charging session is active. Reserve a compatible charging slot to continue.'}</p>`;
}
function filterVehicles() {
  const search = document.querySelector('#find .filters .search'); if (!search) return;
  const q = search.value.toLowerCase(), type = document.querySelector('#find .filters select').value;
  document.querySelectorAll('.vehicle').forEach(card => { card.hidden = (!!q && !card.innerText.toLowerCase().includes(q)) || (selectedVehicleHub && card.dataset.hub !== selectedVehicleHub) || (type !== 'All vehicle types' && card.dataset.type !== type); });
}
function hubOptions(selected = '') { return state.hubs.map(h => `<option value="${esc(h.name)}" ${h.name === selected ? 'selected' : ''}>${esc(h.name)}</option>`).join(''); }
function renderNearbyHubs(origin, destination) {
  const start = nearestHubs(origin, hub => (state.hubSettings[hub.name]?.availableVehicles || 0) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict vehicle rentals').slice(0, 3), end = destination ? nearestHubs(destination, hub => freeParking(hub.name) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended')[0] : null;
  const list = rows => rows.length ? rows.map(({ hub, distance }) => `<button class="link" data-near-hub="${esc(hub.name)}">${esc(hub.name)} · ${distance.toFixed(1)} km · ${state.hubSettings[hub.name]?.availableVehicles || 0} vehicles</button>`).join('<br>') : '<span>No hubs with coordinates.</span>';
  const output = document.getElementById('findHubResults');
  output.hidden = false;
  output.innerHTML = `<b>Nearest pickup hubs</b><br>${list(start)}${end ? `<br><br><b>Nearest destination hub</b><br>${esc(end.hub.name)} · ${end.distance.toFixed(1)} km` : ''}`;
  if (start[0]) { selectedVehicleHub = start[0].hub.name; filterVehicles(); }
}
function selectCampusHub(name) {
  const hub = state.hubs.find(item => item.name === name), output = document.getElementById('findHubResults');
  if (!hub) { message('Select a campus hub first.'); return; }
  selectedVehicleHub = hub.name;
  document.querySelector('#find .filters .search').value = '';
  document.querySelector('#find .filters select').value = 'All vehicle types';
  filterVehicles();
  output.hidden = false;
  output.innerHTML = `<b>Selected campus hub</b><br>${esc(hub.name)} · ${state.hubSettings[hub.name]?.availableVehicles || 0} vehicles available. Vehicle list filtered below.`;
}
function availableChargingSlots(hub, connector) {
  const capacity = chargerCount(hub, connector), start = new Date();
  start.setMinutes(0, 0, 0); start.setHours(start.getHours() + 1);
  if (!capacity || state.hubSettings[hub]?.status === 'Suspended' || state.hubSettings[hub]?.service === 'Restrict charging') return [];
  return Array.from({ length: 12 }, (_, i) => new Date(start.getTime() + i * 3600000)).filter(slot => {
    const end = new Date(slot.getTime() + 3600000), booked = state.reservations.filter(r => r.hub === hub && r.connector === connector && r.status === 'Confirmed' && r.chargingStart && intervalOverlaps(slot, end, r.chargingStart, r.chargingEnd)).length;
    return booked < capacity;
  });
}
function openBooking(name, hub) {
  if (!(state.hubSettings[hub]?.availableVehicles > 0)) { message('No vehicles are currently available at this hub.'); return; }
  const rate = currentTariff('rental', 25000) / 1000;
  const d = new Date(Date.now() + 15 * 60000), pickupAt = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  modal(`Reserve ${name}`, `Estimated tariff: ₫${rate}k per hour.`, 'reserve', `<form id="modalForm"><label>PICKUP HUB<select name="hub"><option value="${esc(hub)}">${esc(hub)}</option></select></label><label>RETURN HUB<select name="returnHub">${hubOptions(hub)}</select></label><label>PICKUP TIME<input type="datetime-local" name="pickupAt" value="${pickupAt}" min="${pickupAt}" required></label><label>RENTAL PERIOD<select name="hours"><option value="1">1 hour · ₫${rate}k</option><option value="2">2 hours · ₫${rate * 2}k</option><option value="3">3 hours · ₫${rate * 3}k</option></select></label></form>`);
  action = { kind: 'reserve', name, price: rate, tripPurpose: document.getElementById('findPurpose').value, tripDestination: document.getElementById('findDestination').value.trim() };
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.page || b.dataset.go) { showPage(b.dataset.page || b.dataset.go); return; }
  if (b.id === 'menu') { document.getElementById('sidebar').classList.toggle('open'); return; }
  if (b.id === 'mobileMore') { document.getElementById('sidebar').classList.toggle('open'); return; }
  if (b.id === 'notif') { showPage(state.role === 'User' ? 'notifications' : 'alerts'); return; }
  if (b.dataset.notification) { const item = state.notifications.find(n => String(n.id) === b.dataset.notification); if (!item) return; item.read = true; save(); renderNotifications(); if (!state.notifications.some(n => !n.read)) document.querySelector('#notif .dot')?.remove(); modal(item.title || item.text, item.body || item.text, 'info'); return; }
  if (b.id === 'viewToggle') { viewMode = viewMode === 'auto' ? (window.matchMedia('(max-width: 720px)').matches ? 'desktop' : 'mobile') : viewMode === 'mobile' ? 'desktop' : 'mobile'; renderViewMode(); if (hubMap) requestAnimationFrame(() => hubMap.invalidateSize()); return; }
  if (b.id === 'authSwitch') { const form = document.getElementById('authForm'), register = form.dataset.mode !== 'register'; form.dataset.mode = register ? 'register' : 'login'; document.getElementById('authTitle').textContent = register ? 'Create account' : 'Sign in'; document.getElementById('authDescription').textContent = register ? 'Create your mobility account.' : 'Access your mobility account.'; document.getElementById('authSubmit').textContent = register ? 'Create account' : 'Sign in'; document.getElementById('authSwitch').textContent = register ? 'Already have an account? Sign in' : 'Create account'; document.querySelector('#authForm [name=password]').autocomplete = register ? 'new-password' : 'current-password'; document.getElementById('authError').textContent = ''; return; }
  if (b.id === 'logoutBtn') { fetch('/api/logout', { method: 'POST' }).then(() => location.reload()).catch(() => message('Could not sign out.')); return; }
  if (b.id === 'findNearbyBtn' || b.id === 'parkingSearchBtn' || b.id === 'chargingSearchBtn') {
    const button = b, finding = b.id; button.disabled = true;
    (async () => {
      try {
        const input = document.getElementById(finding === 'findNearbyBtn' ? 'findAddress' : finding === 'parkingSearchBtn' ? 'parkingAddress' : 'chargingAddress');
        if (finding === 'findNearbyBtn' && !input.value.trim()) {
          const campusHub = document.getElementById('findHubPicker').value;
          document.getElementById('findHubFallback').hidden = false;
          if (campusHub) selectCampusHub(campusHub);
          return;
        }
        const point = finding === 'findNearbyBtn' && findAddressMatches.has(input.value) ? findAddressMatches.get(input.value) : await geocodeAddress(input.value);
        if (finding === 'findNearbyBtn') { const destination = document.getElementById('findDestination').value.trim() ? await geocodeAddress(document.getElementById('findDestination').value) : null; renderNearbyHubs(point, destination); }
        if (finding === 'parkingSearchBtn') {
          const matches = nearestHubs(point, hub => freeParking(hub.name) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict parking').slice(0, 5), output = document.getElementById('parkingHubResults');
          output.hidden = false; output.innerHTML = matches.length ? `<b>Nearest parking hubs</b><br>${matches.map(({ hub, distance }) => `<button class="link" data-parking-hub="${esc(hub.name)}">${esc(hub.name)} · ${distance.toFixed(1)} km · ${freeParking(hub.name)} spaces free</button>`).join('<br>')}` : 'No parking capacity near this address.';
        }
        if (finding === 'chargingSearchBtn') {
          const vehicle = document.getElementById('chargingVehicleType').value, connector = 'Type 2', matches = nearestHubs(point, hub => chargerCount(hub.name, connector) > 0).slice(0, 3), output = document.getElementById('chargingResults');
          output.innerHTML = matches.length ? `<b>Compatible charging hubs · ${esc(vehicle)}</b><br>${matches.map(({ hub, distance }) => { const slots = availableChargingSlots(hub.name, connector); return `<div><b>${esc(hub.name)}</b> · ${distance.toFixed(1)} km · ${connector}<br>${slots.length ? slots.slice(0, 4).map(slot => `<button class="link" data-charge-choice="${esc(hub.name)}|${slot.toISOString()}|${connector}|${esc(vehicle)}">${slot.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</button>`).join(' ') : 'No available slots in the next 12 hours.'}</div>`; }).join('<br>')}` : 'No nearby Type 2 charger is available.';
        }
      } catch (error) {
        if (finding === 'findNearbyBtn') { document.getElementById('findHubFallback').hidden = false; const output = document.getElementById('findHubResults'); output.hidden = false; output.textContent = `${error.message} Select a campus hub below.`; }
        else message(error.message);
      }
      finally { button.disabled = false; }
    })();
    return;
  }
  if (b.id === 'findHubFallbackBtn') { selectCampusHub(document.getElementById('findHubPicker').value); return; }
  if (b.dataset.nearHub || b.dataset.viewHub) { selectedVehicleHub = b.dataset.nearHub || b.dataset.viewHub; document.querySelector('#find .filters select').value = 'All vehicle types'; showPage('find'); filterVehicles(); message(`Vehicles at ${selectedVehicleHub}`); return; }
  if (b.dataset.parkingHub) { const select = document.querySelector('#parkingForm select[name="hub"]'); select.value = b.dataset.parkingHub; message(`Parking hub selected: ${b.dataset.parkingHub}`); return; }
  if (b.dataset.chargeChoice) { [preferredChargingHub, preferredChargingStart, preferredChargingConnector, preferredChargingVehicle] = b.dataset.chargeChoice.split('|'); const time = new Date(preferredChargingStart); time.setMinutes(time.getMinutes() - time.getTimezoneOffset()); preferredChargingStart = time.toISOString().slice(0, 16); message(`Hub and slot selected: ${preferredChargingHub}`); return; }
  if (b.dataset.book) { openBooking(b.dataset.book, b.dataset.hub); return; }
  if (b.dataset.cancel) { modal('Cancel reservation?', 'This releases the selected resource for other users.', 'cancel'); action = { kind: 'cancel', id: Number(b.dataset.cancel) }; return; }
  if (b.dataset.receipt) { const r = state.reservations.find(x => String(x.id) === b.dataset.receipt); if (!r) return; const total = r.finalCharge ?? r.estimatedCost ?? (r.rate || 25) * Number(r.hours || 1); modal('Reservation receipt', `${r.name} · ${r.hub} · ${r.when} · sample total ₫${Math.ceil(total).toLocaleString()}.`, 'info'); return; }
  if (b.dataset.resAction) { const returning = b.dataset.next === 'Completed', reservation = state.reservations.find(r => r.id === Number(b.dataset.resAction)); if (!returning && reservation?.pickupAt) { const now = Date.now(), pickup = new Date(reservation.pickupAt).getTime(); if (now < pickup - 15 * 60000 || now > pickup + 15 * 60000) { message('Pickup is only available from 15 minutes before to 15 minutes after the reserved time.'); return; } } modal(returning ? 'Return vehicle?' : 'Confirm pickup?', returning ? 'Choose the eligible return hub.' : 'Confirm pickup at the reserved hub.', 'status', returning ? `<form id="modalForm"><label>RETURN HUB<select name="returnHub">${hubOptions(reservation?.returnHub || reservation?.hub)}</select></label></form>` : ''); action = { kind: 'status', id: Number(b.dataset.resAction), status: b.dataset.next }; return; }
  if (b.dataset.extend) { const rental = state.reservations.find(r => r.id === Number(b.dataset.extend)), rate = rental?.rate || 25; modal('Request rental extension', `Check availability. Additional cost: ₫${rate}k per hour.`, 'extension', `<form id="modalForm"><label>ADDITIONAL TIME<select name="hours"><option value="1">1 hour · ₫${rate}k</option><option value="2">2 hours · ₫${rate * 2}k</option><option value="3">3 hours · ₫${rate * 3}k</option></select></label></form>`); action = { kind: 'extension', id: Number(b.dataset.extend) }; return; }
  if (b.id === 'routeBtn') {
    const originInput = document.getElementById('routeOrigin'), destinationInput = document.getElementById('routeDestination'), output = document.getElementById('journeyResult');
    if (!originInput.value.trim() || !destinationInput.value.trim()) { message('Enter both addresses.'); return; }
    b.disabled = true; b.textContent = 'Finding route…';
    (async () => {
      try {
        const origin = await geocodeAddress(originInput.value), destination = await geocodeAddress(destinationInput.value);
        const vehicleType = document.getElementById('journeyVehicleType').value;
        const pickup = nearestHubs(origin, hub => (state.hubSettings[hub.name]?.availableVehicles || 0) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict vehicle rentals')[0];
        const arrival = nearestHubs(destination, hub => freeParking(hub.name) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended')[0];
        if (!pickup || !arrival) throw new Error('No suitable pickup or arrival hub found.');
        const route = await getRoadRoute([origin, pickup.hub, arrival.hub, destination]);
        initJourneyMap();
        journeyOverlays.clearLayers();
        const coordinates = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
        L.polyline(coordinates, { color: '#1488db', weight: 5 }).addTo(journeyOverlays);
        L.marker([origin.lat, origin.lon]).bindPopup('Starting address').addTo(journeyOverlays);
        L.marker([pickup.hub.lat, pickup.hub.lon]).bindPopup(`Pick up at ${pickup.hub.name}`).addTo(journeyOverlays);
        L.marker([arrival.hub.lat, arrival.hub.lon]).bindPopup(`Arrival hub: ${arrival.hub.name}`).addTo(journeyOverlays);
        L.marker([destination.lat, destination.lon]).bindPopup('Destination').addTo(journeyOverlays);
        journeyMap.fitBounds(coordinates, { padding: [28, 28] });
        output.textContent = `${vehicleType}: pick up at ${pickup.hub.name} (${pickup.distance.toFixed(1)} km away); arrive at ${arrival.hub.name} (${arrival.distance.toFixed(1)} km from destination). Route: ${(route.distance / 1000).toFixed(1)} km · about ${Math.ceil(route.duration / 60)} min · estimated battery ${Math.ceil(route.distance / 1000 * 5)}%. Route by OpenStreetMap/OSRM.`;
      } catch (error) { output.textContent = error.message; }
      finally { b.disabled = false; b.textContent = 'Find a route →'; }
    })();
    return;
  }
  if (b.id === 'newCharge') {
    const rate = currentTariff('charging', 3500), next = new Date(Date.now() + 60 * 60000), start = preferredChargingStart || new Date(next.getTime() - next.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    modal('Request a charging session', `Estimate: 4.2 kWh/hour × ₫${rate}/kWh.`, 'charge', `<form id="modalForm"><label>VEHICLE<select name="vehicle"><option ${preferredChargingVehicle === 'Xe máy điện' ? 'selected' : ''}>Xe máy điện</option><option ${preferredChargingVehicle === 'Xe đạp điện' ? 'selected' : ''}>Xe đạp điện</option></select></label><input type="hidden" name="connector" value="Type 2"><label>HUB<select name="hub">${hubOptions(preferredChargingHub)}</select></label><label>START TIME<input name="when" type="datetime-local" value="${start}" required></label><label>DURATION<select name="duration"><option value="1">1 hour</option><option value="2">2 hours</option><option value="3">3 hours</option></select></label><label>LINKED RESOURCE<select name="parking"><option value="yes">Charging point + parking space</option><option value="no">Charging point only</option></select></label></form>`);
    return;
  }
  if (b.id === 'endCharge') { modal('End charging session?', 'End the active session at 68% battery.', 'end'); return; }
  if (b.id === 'refresh') { save(); message('Demo network snapshot refreshed.'); return; }
  if (b.id === 'reportIncident' || b.dataset.ui === 'report') { modal('Report an incident', 'Describe the issue and its location.', 'incident', `<form id="modalForm"><label>ISSUE<input name="title" required maxlength="80" placeholder="e.g. Damaged vehicle"></label><label>HUB<select name="hub">${hubOptions()}</select></label><label>DETAILS<textarea name="detail" required maxlength="240" rows="3" placeholder="What happened?"></textarea></label></form>`); return; }
  if (b.dataset.resolve !== undefined) {
    const id = b.dataset.resolve, incident = id.startsWith('incident-') ? state.incidents.find(i => String(i.id) === id.slice(9)) : null;
    const item = incident || state.alerts.find(a => String(a.id) === id);
    modal('Review incident', 'Classify the incident, update its status, and record the outcome.', 'update-alert', `<form id="modalForm"><label>PRIORITY<select name="priority"><option ${item.priority === 'High' ? 'selected' : ''}>High</option><option ${item.priority === 'Medium' ? 'selected' : ''}>Medium</option><option ${item.priority === 'Low' ? 'selected' : ''}>Low</option></select></label><label>STATUS<select name="status"><option>In progress</option><option>Resolved</option></select></label><label>RESOLUTION / OUTCOME<textarea name="outcome" required maxlength="240" rows="3" placeholder="Describe the action taken"></textarea></label></form>`);
    action = { kind: 'update-alert', id }; return;
  }
  if (b.dataset.ui === 'transfer') { const options = hubOptions(); modal('Propose vehicle transfer', 'Check reported stock and destination capacity before submitting.', 'transfer', `<form id="modalForm"><label>FROM HUB<select name="from">${options}</select></label><label>TO HUB<select name="to">${options}</select></label><label>VEHICLE COUNT<input name="count" type="number" min="1" max="20" value="3" required></label></form>`); return; }
  if (b.dataset.ui === 'new-notice') { modal('Create service notice', 'Choose who should receive this notice.', 'notice', '<form id="modalForm"><label>NOTICE<input name="title" maxlength="100" required placeholder="Service update"></label><label>TARGET<select name="target"><option>All users</option><option>HCMUT Main Campus users</option><option>Metro Suoi Tien users</option><option>VNU Central Library users</option></select></label><label>MESSAGE<textarea name="message" maxlength="300" required rows="3"></textarea></label></form>'); return; }
  if (b.dataset.ui === 'add-hub') { modal('Add mobility hub', 'Enter a hub name and location for the network.', 'add-hub', '<form id="modalForm"><label>HUB NAME<input name="name" maxlength="80" required></label><label>LOCATION<input name="location" maxlength="120" required></label></form>'); return; }
  if (b.dataset.ui === 'edit-hub') { const hub = state.hubs.find(h => h.name === b.dataset.hub); if (!hub) return; modal('Edit mobility hub', 'Update the hub location.', 'edit-hub', `<form id="modalForm"><label>HUB NAME<input value="${esc(hub.name)}" readonly></label><label>LOCATION<input name="location" value="${esc(hub.location)}" maxlength="120" required></label></form>`); action = { kind: 'edit-hub', name: hub.name }; return; }
  if (b.dataset.ui === 'approve-transfer' || b.dataset.ui === 'reject-transfer') { const t = state.transfers.find(x => String(x.id) === b.dataset.id), accepted = b.dataset.ui === 'approve-transfer'; if (!t) return; if (accepted) { const from = state.hubSettings[t.from], to = state.hubSettings[t.to], destination = state.hubs.find(h => h.name === t.to); if (!from?.resourceReported || !to?.resourceReported || from.availableVehicles < t.count || destination.vehicles - to.availableVehicles < t.count) { message('Transfer exceeds reported source stock or destination capacity.'); return; } from.availableVehicles -= t.count; to.availableVehicles += t.count; } t.status = accepted ? 'Approved' : 'Rejected'; t.decidedAt = new Date().toLocaleString(); renderTransfers(); renderHubSettings(); renderNetwork(); renderHubDiscovery(); notify(`Vehicle transfer ${accepted ? 'approved' : 'rejected'}: ${t.from} → ${t.to}.`); save(); message(`Transfer ${accepted ? 'approved' : 'rejected'}.`); return; }
  if (b.dataset.ui === 'edit-notice') { const n = state.notices[Number(b.dataset.id)]; modal('Update service notice', 'Edit the published notice.', 'edit-notice', `<form id="modalForm"><label>NOTICE<input name="title" required maxlength="100" value="${esc(n.title)}"></label><label>TARGET<select name="target"><option>${esc(n.target)}</option><option>All users</option><option>HCMUT Main Campus users</option><option>Metro Suoi Tien users</option><option>VNU Central Library users</option></select></label><label>MESSAGE<textarea name="message" required maxlength="300" rows="3">${esc(n.message)}</textarea></label></form>`); action = { kind: 'edit-notice', id: Number(b.dataset.id) }; return; }
  if (b.dataset.ui === 'withdraw-notice') { if (b.dataset.id !== undefined) { const notice = state.notices[Number(b.dataset.id)]; notice.status = 'Withdrawn'; notify(`Service notice withdrawn: ${notice.title}.`); save(); renderNotices(); } else { b.closest('tr').cells[2].innerHTML = '<span class="badge warn">Withdrawn</span>'; b.remove(); notify('A service notice was withdrawn.'); } message('Notice withdrawn.'); return; }
  if (b.dataset.ui === 'read-notifications') { state.notifications = state.notifications.map(n => ({ ...n, read: true })); save(); renderNotifications(); b.textContent = 'All caught up'; b.disabled = true; message('Notifications marked as read.'); return; }
  if (b.dataset.ui === 'allocate') { const chargers = [{ id: 'CP-08', connector: 'Type 2' }, { id: 'CP-11', connector: 'Type 2' }, { id: 'CP-03', connector: 'CCS' }], requests = state.chargingSchedule.map(s => { const [start, end] = s.slot.split('–'); return { ...s, connector: s.charger.split(' · ').pop(), start, end }; }), allocated = MobilityDomain.allocateChargingSlots(requests, chargers, reservedChargingSlots(chargers)); allocated.forEach(a => { const item = state.chargingSchedule.find(s => s.id === a.id); item.charger = `${a.charger} · ${a.connector}`; }); renderChargingSchedule(); save(); notify(`Charging schedule allocated: ${allocated.length}/${requests.length} compatible sessions.`); message(`${allocated.length} sessions assigned without charger/time conflicts.`); return; }
  if (b.dataset.ui === 'adjust-slot') { const item = state.chargingSchedule.find(s => s.id === b.dataset.id); if (!item) return; const [chargerId, connector] = item.charger.split(' · '), slot = MobilityDomain.findChargingSlot(item, ['12:00–13:00', '13:00–14:00', '15:00–16:00'], state.chargingSchedule, reservedChargingSlots([{ id: chargerId, connector }])); if (!slot) { message('No conflict-free slot is available on this charger.'); return; } item.slot = slot; renderChargingSchedule(); save(); notify(`Charging slot adjusted for ${item.vehicle}.`); message(`Slot moved to ${slot}.`); return; }
  if (b.dataset.ui === 'interrupt-session') { const s = state.chargingSessions.find(x => x.id === b.dataset.id); if (!s) return; modal('Interrupt charging session?', 'Record the charging point condition after the interruption.', 'interrupt-session', '<form id="modalForm"><label>CHARGING POINT STATUS<select name="chargerStatus"><option>Out of service</option><option>Available</option></select></label></form>'); action = { kind: 'interrupt-session', id: s.id }; return; }
  if (b.dataset.ui === 'start-session' || b.dataset.ui === 'stop-session') { const s = state.chargingSessions.find(x => x.id === b.dataset.id); if (!s) return; try { Object.assign(s, MobilityDomain.transitionChargingSession(s, b.dataset.ui === 'start-session' ? 'start' : 'stop')); } catch (error) { message(error.message); return; } if (b.dataset.ui === 'start-session') s.energy = '0.0 kWh'; renderChargingSessions(); save(); notify(`${s.id} ${s.status.toLowerCase()}.`); message(`Session ${s.status.toLowerCase()}.`); return; }
  if (b.id === 'simulate') {
    const scenario = document.querySelector('.scenario button.chosen b')?.textContent || 'Metro arrival surge', hubName = document.getElementById('simulationHub').value;
    const hub = networkSnapshot().find(h => h.name === hubName), vehicles = Number(document.getElementById('scenarioVehicles').value), speed = Number(document.getElementById('averageSpeed').value), delta = Number(document.getElementById('bookingDelta').value), weather = document.getElementById('scenarioWeather').value;
    if (!hub || !Number.isFinite(vehicles) || vehicles < 0 || !Number.isFinite(speed) || speed < 1 || speed > 100 || !Number.isFinite(delta)) { message('Check vehicle, speed, and booking inputs.'); return; }
    const bookings = state.reservations.filter(r => r.hub === hubName && r.status === 'Confirmed').length;
    const result = MobilityDomain.simulateDemandScenario({ hub, scenario, availableVehicles: vehicles, baselineVehicles: hub.availableVehicles, baselineBookings: bookings, bookingDelta: delta, averageSpeed: speed, weather });
    document.querySelectorAll('#simulation .bar').forEach((bar, i) => { bar.style.height = `${Math.round(result.baselineUtilization + i * (result.projectedUtilization - result.baselineUtilization) / 4)}%`; });
    document.getElementById('simulationResult').textContent = `${scenario} at ${hubName}: bookings ${result.baselineBookings} → ${result.projectedBookings}; vehicles ${result.baselineVehicles} → ${result.projectedVehicles}; capacity ${result.baselineCapacity} → ${result.projectedCapacity} trips/hour; utilization ${result.baselineUtilization}% → ${result.projectedUtilization}%; chargers available ${result.projectedAvailableChargers}. ${result.recommendation} Weather: ${weather}; speed: ${speed} km/h.`;
    message('Scenario calculated from the selected inputs.'); return;
  }
  if (b.closest('.scenario')) { document.querySelectorAll('.scenario button').forEach(x => x.classList.remove('chosen')); b.classList.add('chosen'); return; }
  if (b.classList.contains('link') && b.textContent.includes('support')) message('Support channel opened');
});
document.addEventListener('input', e => {
  if (e.target.matches('#find .filters .search')) filterVehicles();
  if (e.target.matches('#findAddress')) suggestFindAddresses(e.target.value.trim());
  if (e.target.matches('[data-hub-search]')) renderHubDiscovery();
});
document.addEventListener('change', e => {
  if (e.target.matches('#find .filters select')) filterVehicles();
  if (e.target.matches('#hubServiceFilter')) renderHubDiscovery();
  if (e.target.matches('#statistics select')) { renderStatistics(); }
  if (e.target.matches('#simulationHub')) { const count = state.hubSettings[e.target.value]?.availableVehicles || 0; document.getElementById('scenarioVehicles').value = count; }
  if (e.target.matches('[data-resource]')) {
    const row = e.target.closest('tr'), hub = state.hubs.find(h => h.name === row.dataset.hub), key = e.target.dataset.resource, value = Number(e.target.value), saved = state.hubSettings[hub.name] ||= {};
    if (!Number.isInteger(value) || value < 0 || (key === 'availableVehicles' && value > hub.vehicles) || (key === 'occupiedParking' && value > hub.parking)) { message('Resource count is outside this hub capacity.'); renderHubSettings(); return; }
    if (key === 'Type 2' || key === 'CCS') { const types = { ...(saved.chargerTypes || {}), [key]: value }; if ((types['Type 2'] || 0) + (types.CCS || 0) > hub.chargers) { message('Connector counts exceed this hub charger capacity.'); renderHubSettings(); return; } saved.chargerTypes = types; }
    else saved[key] = value;
    saved.resourceReported = true;
    save(); renderHubSettings(); renderNetwork(); renderParkingAvailability(); renderStatistics(); renderTransfers();
    if (document.getElementById('simulationHub').value === hub.name) document.getElementById('scenarioVehicles').value = saved.availableVehicles || 0;
  }
  if (e.target.matches('[data-service]')) {
    const row = e.target.closest('tr'), hub = row.cells[0].innerText.trim().split('\n')[0], key = e.target.parentElement.cellIndex === 4 ? 'status' : 'service';
    state.hubSettings[hub] ||= {}; state.hubSettings[hub][key] = e.target.value; save();
    const service = state.hubSettings[hub].service, kind = service === 'Restrict parking' ? 'Parking' : service === 'Restrict charging' ? 'Charging' : service === 'Restrict vehicle rentals' ? 'Vehicle rental' : null;
    const statusBlocked = ['Restricted', 'Suspended'].includes(state.hubSettings[hub].status);
    const restrictive = statusBlocked || Boolean(kind);
    const affected = restrictive ? state.reservations.filter(r => r.hub === hub && r.status === 'Confirmed' && (statusBlocked || !kind || r.type.startsWith(kind))) : [];
    state.reservations.forEach(r => { if (r.hub === hub) delete r.serviceImpact; });
    affected.forEach(r => { r.serviceImpact = e.target.value; notify(`Reservation #${r.id} at ${hub} may be affected by ${e.target.value}.`); });
    renderHubSettings(); renderNetwork(); renderReservations(); renderNotifications();
    message(`Service setting updated: ${e.target.value}. ${affected} booking(s) may be affected.`);
  }
});
document.addEventListener('submit', e => {
  const form = e.target;
  if (form.id === 'authForm') { e.preventDefault(); const button = document.getElementById('authSubmit'), error = document.getElementById('authError'); button.disabled = true; error.textContent = ''; (async () => { try { const response = await fetch(form.dataset.mode === 'register' ? '/api/register' : '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(Object.fromEntries(new FormData(form))) }), result = await response.json(); if (!response.ok) throw new Error(result.error || 'Could not authenticate.'); location.reload(); } catch (problem) { error.textContent = problem.message; } finally { button.disabled = false; } })(); return; }
  if (form.id === 'modalForm') { e.preventDefault(); document.getElementById('modalOk').click(); return; } if (!['parkingForm', 'accountForm', 'tariffForm'].includes(form.id)) return;
  e.preventDefault(); if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'parkingForm') {
    if (new Date(data.start) < new Date() || new Date(data.end) <= new Date(data.start)) { message('Choose a future start and an end time after it.'); return; }
    if (state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict parking') { message('Parking reservations are restricted at this hub.'); return; }
    if (freeParking(data.hub) < 1) { message('No parking capacity remains at this hub.'); return; }
    if (state.reservations.some(r => r.hub === data.hub && r.status === 'Confirmed' && r.parkingStart && intervalOverlaps(data.start, data.end, r.parkingStart, r.parkingEnd))) { message('This time conflicts with an existing parking reservation.'); return; }
    const hours = (new Date(data.end) - new Date(data.start)) / 3600000, rate = currentTariff('parking', 5000) / 1000;
    state.reservations.unshift({ id: Date.now(), name: `Parking · ${data.vehicle}`, type: 'Parking · Private EV', hub: data.hub, parkingStart: data.start, parkingEnd: data.end, when: `${data.start} – ${data.end}`, status: 'Confirmed', rate: rate * hours });
    save(); renderReservations(); notify(`Parking space reserved at ${data.hub}. Estimated cost ₫${Math.ceil(rate * hours)}k.`); showPage('reservations'); message(`Parking reserved · estimated ₫${Math.ceil(rate * hours)}k.`);
  } else if (form.id === 'accountForm') {
    state.profile = data; save(); document.querySelector('.account b').textContent = data.name; message('Profile updated.');
  } else {
    state.tariffs = data; save(); message('Prototype tariffs saved with the selected effective date.');
  }
});
document.getElementById('modalCancel').onclick = closeModal;
back.onclick = e => { if (e.target === back) closeModal(); };
document.addEventListener('keydown', e => { if (!back.classList.contains('open')) return; if (e.key === 'Escape') closeModal(); if (e.key === 'Tab') { const focusable = [...back.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')]; const first = focusable[0], last = focusable.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } });
document.getElementById('modalOk').onclick = () => {
  const form = document.getElementById('modalForm'); if (form && !form.reportValidity()) return;
  const data = form ? Object.fromEntries(new FormData(form)) : {}, a = action; if (!a) return;
  if (a === 'info') { closeModal(); return; }
  if (a.kind === 'reserve') {
    if (!(state.hubSettings[data.hub]?.availableVehicles > 0) || state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict vehicle rentals') { message('No vehicles are currently available at this pickup hub.'); return; }
    if (state.hubSettings[data.returnHub]?.status === 'Suspended' || state.hubSettings[data.returnHub]?.service === 'Restrict parking' || freeParking(data.returnHub) < 1) { message('Choose a return hub with available parking.'); return; }
    const start = new Date(data.pickupAt), end = new Date(start.getTime() + Number(data.hours) * 3600000);
    if (state.reservations.some(r => r.name === a.name && ['Confirmed', 'Picked up'].includes(r.status) && r.pickupAt && intervalOverlaps(start, end, r.pickupAt, new Date(new Date(r.pickupAt).getTime() + Number(r.hours || 1) * 3600000)))) { message('Vehicle is already reserved for that time.'); return; }
    data.pickupEnd = end.toISOString();
  }
  if (a.kind === 'status' && data.returnHub && freeParking(data.returnHub) < 1) { message('The selected return hub has no parking capacity.'); return; }
  if (a.kind === 'status' && data.returnHub && (state.hubSettings[data.returnHub]?.status === 'Suspended' || state.hubSettings[data.returnHub]?.service === 'Restrict parking')) { message('The selected return hub is not accepting vehicle returns.'); return; }
  if (a.kind === 'extension') { const r = state.reservations.find(x => x.id === a.id), start = new Date(r.pickupAt), newEnd = new Date(start.getTime() + (Number(r.hours || 1) + Number(data.hours)) * 3600000); if (state.reservations.some(x => x.id !== a.id && x.name === r.name && x.pickupAt && ['Confirmed', 'Picked up'].includes(x.status) && intervalOverlaps(start, newEnd, x.pickupAt, new Date(new Date(x.pickupAt).getTime() + Number(x.hours || 1) * 3600000)))) { message('The extension conflicts with another confirmed booking.'); return; } }
  if (a.kind === 'charge') {
    if (!['Xe máy điện', 'Xe đạp điện'].includes(data.vehicle) || data.connector !== 'Type 2') { message('Choose one of the supported vehicle types and a Type 2 charger.'); return; }
    if (!chargerCount(data.hub, data.connector) || state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict charging') { message(`No ${data.connector} point is available at ${data.hub}.`); return; }
    const start = new Date(data.when), end = new Date(start.getTime() + Number(data.duration) * 3600000);
    if (start < new Date() || (data.parking === 'yes' && freeParking(data.hub) < 1)) { message('Choose a future slot with parking capacity.'); return; }
    if (state.reservations.some(r => r.hub === data.hub && r.connector === data.connector && r.status === 'Confirmed' && r.chargingStart && intervalOverlaps(start, end, r.chargingStart, r.chargingEnd))) { message('That charger time slot is already reserved.'); return; }
    data.chargingEnd = end.toISOString();
  }
  if (a.kind === 'transfer') {
    if (data.from === data.to) { message('Choose different source and destination hubs.'); return; }
    const count = Number(data.count), source = state.hubSettings[data.from], target = state.hubSettings[data.to], destination = state.hubs.find(h => h.name === data.to);
    if (!Number.isInteger(count) || count < 1 || !source?.resourceReported || !target?.resourceReported || count > source.availableVehicles || count > destination.vehicles - target.availableVehicles) { message('Transfer exceeds reported source stock or destination capacity.'); return; }
  }
  closeModal();
  switch (a.kind || a) {
    case 'reserve': state.hubSettings[data.hub].availableVehicles--; state.reservations.unshift({ id: Date.now(), name: a.name, type: 'Vehicle rental', tripPurpose: a.tripPurpose, tripDestination: a.tripDestination, hub: data.hub, returnHub: data.returnHub, returnParkingHub: data.returnHub, when: `${data.pickupAt} · ${data.hours} hour(s)`, pickupAt: data.pickupAt, hours: data.hours, status: 'Confirmed', rate: a.price }); notify(`Reservation confirmed: ${a.name} at ${data.hub}.`); message(`Reserved ${a.name} · ${data.hub} → ${data.returnHub} · estimated ₫${a.price * Number(data.hours)}k`); showPage('reservations'); break;
    case 'cancel': { const cancelled = state.reservations.find(r => r.id === a.id); if (cancelled?.type.startsWith('Vehicle')) state.hubSettings[cancelled.hub].availableVehicles = Math.min(state.hubs.find(h => h.name === cancelled.hub).vehicles, (state.hubSettings[cancelled.hub].availableVehicles || 0) + 1); state.reservations = state.reservations.map(r => r.id === a.id ? { ...r, status: 'Cancelled' } : r); notify('A reservation was cancelled and its resource released.'); message('Reservation cancelled.'); break; }
    case 'status': state.reservations = state.reservations.map(r => r.id === a.id ? { ...r, status: a.status, ...(data.returnHub ? { returnHub: data.returnHub, returnParkingHub: data.returnHub, finalCharge: (r.rate || 25) * Number(r.hours || 1) } : {}) } : r); if (a.status === 'Completed' && data.returnHub) { const returnedHub = state.hubs.find(h => h.name === data.returnHub); if (returnedHub) { state.hubSettings[data.returnHub] ||= {}; state.hubSettings[data.returnHub].availableVehicles = Math.min(returnedHub.vehicles, (state.hubSettings[data.returnHub].availableVehicles || 0) + 1); } } notify(`Vehicle reservation ${a.status.toLowerCase()}.`); message(`Vehicle ${a.status.toLowerCase()}.`); break;
    case 'charge': { const rate = currentTariff('charging', 3500), cost = rate * 4.2 * Number(data.duration); state.reservations.unshift({ id: Date.now(), name: `Charging · ${data.vehicle}`, type: `Charging · ${data.connector}${data.parking === 'yes' ? ' + parking' : ''}`, hub: data.hub, when: `${data.when} · ${data.duration}h`, chargingStart: data.when, chargingEnd: data.chargingEnd, connector: data.connector, status: 'Confirmed', estimatedCost: cost }); notify(`Charging request confirmed at ${data.hub}. Estimated ₫${Math.ceil(cost).toLocaleString()}.`); message(`Charging request added · estimate ₫${Math.ceil(cost).toLocaleString()}.`); showPage('reservations'); break; }
    case 'incident': { const id = Date.now(); state.incidents.unshift({ id, title: data.title, detail: data.detail, hub: data.hub, priority: 'Medium', status: 'Submitted', outcome: 'Awaiting operator review' }); state.alerts.unshift({ id: `incident-${id}`, title: data.title, detail: data.detail, hub: data.hub, priority: 'Medium', status: 'Open', outcome: '' }); notify(`Incident report received: ${data.title}.`); message('Incident report submitted.'); break; }
    case 'update-alert': { const incidentId = a.id.startsWith('incident-') ? a.id.slice(9) : null, record = incidentId ? state.incidents.find(i => String(i.id) === incidentId) : state.alerts.find(i => String(i.id) === a.id); if (record) Object.assign(record, { priority: data.priority, status: data.status, outcome: data.outcome }); const alert = state.alerts.find(i => String(i.id) === a.id); if (alert && incidentId) Object.assign(alert, { priority: data.priority, status: data.status, outcome: data.outcome }); if (data.status === 'Resolved') { notify(`Incident resolved: ${record?.title || 'Network alert'}. ${data.outcome}`); state.reservations.filter(r => r.hub === record?.hub && r.status === 'Confirmed').forEach(r => { r.incidentUpdate = record.title; notify(`Update for reservation #${r.id} at ${r.hub}: ${record.title} resolved.`); }); } message(`Incident updated: ${data.status.toLowerCase()}.`); break; }
    case 'extension': state.reservations = state.reservations.map(r => r.id === a.id ? { ...r, hours: Number(r.hours || 1) + Number(data.hours), when: `${r.when} + ${data.hours}h` } : r); notify(`Rental extended by ${data.hours} hour(s).`); message(`Rental extension confirmed · estimated ₫${(state.reservations.find(r => r.id === a.id).rate || 25) * Number(data.hours)}k.`); break;
    case 'transfer': state.transfers.unshift({ id: Date.now(), count: Number(data.count), from: data.from, to: data.to, status: 'Pending' }); renderTransfers(); message('Transfer proposal submitted.'); break;
    case 'notice': state.notices.unshift({ title: data.title, target: data.target, message: data.message, status: 'Published' }); notify(`Service notice: ${data.title} · ${data.target}.`); message('Service notice published.'); break;
    case 'edit-notice': state.notices[a.id] = { ...state.notices[a.id], title: data.title, target: data.target, message: data.message }; notify(`Service notice updated: ${data.title}.`); message('Service notice updated.'); break;
    case 'add-hub': if (state.hubs.some(h => h.name.toLowerCase() === data.name.trim().toLowerCase())) { message('A hub with that name already exists.'); return; } state.hubs.push({ name: data.name.trim(), location: data.location.trim(), vehicles: 0, parking: 0, chargers: 0 }); renderHubSettings(); message('Hub added to this demo view.'); break;
    case 'edit-hub': { const hub = state.hubs.find(h => h.name === a.name); if (hub) hub.location = data.location.trim(); renderHubSettings(); message('Hub location updated.'); break; }
    case 'end': state.sessionStatus = 'Completed'; message('Charging session ended.'); notify('Charging session ended.'); renderActiveSession(); break;
    case 'interrupt-session': { const s = state.chargingSessions.find(x => x.id === a.id); if (!s) break; try { Object.assign(s, MobilityDomain.transitionChargingSession(s, 'interrupt', data.chargerStatus)); } catch (error) { message(error.message); return; } renderChargingSessions(); notify(`${s.id} interrupted; charging point is ${s.chargerStatus.toLowerCase()}.`); message(`Session interrupted · point ${s.chargerStatus.toLowerCase()}.`); break; }
  }
  save(); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications();
};
mountRolePages(); populateFindHubPicker(); document.querySelector('#parkingForm select[name=hub]').innerHTML = hubOptions('HCMUT Main Campus'); document.getElementById('simulationHub').innerHTML = hubOptions('VNU Central Library'); const departure = document.querySelector('#journey input[type="datetime-local"]'); const departureTime = new Date(Date.now() + 60 * 60_000); departure.value = new Date(departureTime.getTime() - departureTime.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); renderRole(); renderViewMode(); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderParkingAvailability(); renderChargingPoints(); renderActiveSession(); renderFreshness(); renderNetwork(); renderStatistics(); setInterval(renderFreshness, 60_000); setInterval(() => { if (document.visibilityState === 'visible') syncSharedState().catch(() => {}); }, 3000); setInterval(() => { const expiring = state.reservations.filter(r => r.status === 'Confirmed' && r.pickupAt && Date.now() > new Date(r.pickupAt).getTime() + 15 * 60000), expired = MobilityDomain.expireReservations(state.reservations); if (!expired) return; expiring.filter(r => r.type.startsWith('Vehicle')).forEach(r => { state.hubSettings[r.hub] ||= {}; const hub = state.hubs.find(h => h.name === r.hub); if (hub) state.hubSettings[r.hub].availableVehicles = Math.min(hub.vehicles, (state.hubSettings[r.hub].availableVehicles || 0) + 1); }); notify(`${expired} unclaimed vehicle reservation(s) expired; resources were released.`); message('Expired reservations released.'); save(); renderReservations(); renderParkingAvailability(); renderHubSettings(); }, 60_000); showPage(state.role === 'User' ? 'overview' : 'network');

})();
