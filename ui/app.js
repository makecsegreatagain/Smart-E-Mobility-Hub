(async function init() {
const pages = { overview: 'Overview', find: 'Find a vehicle', journey: 'Plan a journey', charging: 'Charging', reservations: 'My reservations', hubs: 'Mobility hubs', parking: 'Reserve parking', notifications: 'Notifications', reports: 'My incident reports', account: 'My account', network: 'Network monitor', alerts: 'Alerts & incidents', statistics: 'Usage statistics', hubadmin: 'Hub & service management', transfers: 'Vehicle transfers', schedule: 'Smart charging schedule', tariffs: 'Tariff settings', notices: 'Service notices', sessions: 'Charging operations', simulation: 'What-if simulation' };
const userPages = ['overview', 'find', 'journey', 'charging', 'reservations', 'hubs', 'parking', 'notifications', 'reports', 'account'];
const operatorPages = ['network', 'alerts', 'statistics', 'hubadmin', 'transfers', 'schedule', 'tariffs', 'notices', 'sessions', 'simulation', 'account'];
const hubLocations = MobilityDomain.demoHubs;
const toast = document.getElementById('toast'), back = document.getElementById('modalback');
let timer, action, previousFocus, hubMap, viewMode = 'auto';
const seed = {
  reservations: [
    { id: 1, name: 'VinFast Evo200', type: 'Vehicle rental · EV-2048', hub: 'HCMUT Main Campus', when: 'Today, 10:30–12:00', status: 'Confirmed' },
    { id: 2, name: 'Parking space P-12', type: 'Parking · Private EV', hub: 'VNU Central Library', when: 'Tomorrow, 8:00–17:00', status: 'Confirmed' },
    { id: 3, name: 'Charging session', type: 'Charging · Type 2', hub: 'HCMUT Main Campus', when: 'Oct 30, 14:00–15:00', status: 'Completed' }
  ], incidents: [], resolved: [], alerts: [
    { id: 'parking-capacity', priority: 'High', title: 'Parking near capacity', detail: '27 of 30 spaces occupied', hub: 'VNU Central Library', status: 'Open', outcome: '' },
    { id: 'charger-fault', priority: 'Medium', title: 'Charging point fault', detail: 'CP-04 marked unavailable', hub: 'Metro Suoi Tien', status: 'Open', outcome: '' },
    { id: 'vehicle-shortage', priority: 'Medium', title: 'Low vehicle availability', detail: 'Only 7 vehicles available', hub: 'VNU Central Library', status: 'Open', outcome: '' }
  ]
};
let backendState = null;
try { const response = await fetch('/api/state'); if (response.ok) backendState = await response.json(); } catch {}
let state;
try { state = { ...seed, ...(backendState || JSON.parse(localStorage.getItem('emotion-demo') || '{}')) }; } catch { state = seed; }
// shortcut: legacy sample bookings get a session date; persist real event timestamps when real history is connected.
state.reservations.forEach(r => { r.createdAt ||= new Date().toISOString(); });
state.role ||= 'User'; state.notices ||= []; state.notifications ||= []; state.alerts ||= seed.alerts.map(a => ({ ...a })); state.hubSettings ||= {};
state.notices = state.notices.length ? state.notices : [{ title: 'Parking at VNU Library near capacity', target: 'VNU Central Library users', message: 'Please consider HCMUT Main Campus as an alternative.', status: 'Published', updated: 'Today, 9:42 AM' }];
state.hubs = MobilityDomain.mergeHubs(state.hubs, hubLocations);
state.transfers ||= [{ id: 1, count: 3, from: 'Metro Suoi Tien', to: 'VNU Central Library', status: 'Pending' }];
state.chargingSessions ||= [{ id: 'CS-1024', vehicle: 'EV-2048', charger: 'HCMUT · CP-02', status: 'Charging', energy: '4.2 kWh' }, { id: 'CS-1025', vehicle: 'EV-1132', charger: 'HCMUT · CP-08', status: 'Awaiting connection', energy: '—' }];
state.chargingSessions.forEach(s => { s.chargerStatus ||= s.status === 'Charging' ? 'Charging' : s.status === 'Interrupted' ? 'Out of service' : 'Available'; });
state.chargingSchedule ||= [{ id: 'EV-2048', vehicle: 'EV-2048 · Evo200', battery: 18, next: 'Today, 13:00', charger: 'CP-08 · Type 2', slot: '10:00–11:00' }, { id: 'EV-1132', vehicle: 'EV-1132 · Weaver', battery: 34, next: 'Today, 16:30', charger: 'CP-11 · Type 2', slot: '11:00–12:00' }, { id: 'EV-0971', vehicle: 'EV-0971 · Feliz S', battery: 62, next: 'Tomorrow', charger: 'CP-03 · CCS', slot: '14:00–15:00' }];
state.lastUpdated ||= new Date().toISOString();
state.incidents.forEach(i => { if (!state.alerts.some(a => String(a.id) === `incident-${i.id}`)) state.alerts.unshift({ id: `incident-${i.id}`, title: i.title, detail: i.detail, hub: i.hub, priority: i.priority || 'Medium', status: i.status === 'Resolved' ? 'Resolved' : 'Open', outcome: i.outcome || '' }); });
let saveQueue = Promise.resolve();
if (MobilityDomain.expireReservations(state.reservations)) {
  notify('An unclaimed vehicle reservation expired and its resources were released.');
  save();
}
function save() { state.lastUpdated = new Date().toISOString(); state.reservations.forEach(r => { r.createdAt ||= state.lastUpdated; }); const snapshot = JSON.stringify(state); try { localStorage.setItem('emotion-demo', snapshot); } catch { message('Could not save demo data in this browser.'); } if (location.protocol !== 'file:') saveQueue = saveQueue.then(async () => { const response = await fetch('/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: snapshot }); if (!response.ok) throw new Error('Save failed'); }).catch(() => message('Could not save demo data to the local server.')); renderFreshness(); if (document.getElementById('networkHubRows')) renderNetwork(); if (document.querySelector('#statistics .stats')) renderStatistics(); }
function renderFreshness() { const time = new Date(state.lastUpdated), stale = Date.now() - time > 5 * 60_000, label = `${stale ? 'Stale demo snapshot' : 'Demo snapshot updated'} · ${time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; document.querySelectorAll('#snapshotTime, #networkFreshness').forEach(el => { el.textContent = label; el.classList.toggle('warn', stale); }); }
function message(text) { toast.textContent = text; toast.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => toast.classList.remove('show'), 2600); }
function currentTariff(key, fallback) { return state.tariffs?.effective && state.tariffs.effective > new Date().toISOString().slice(0, 10) ? fallback : Number(state.tariffs?.[key] ?? fallback); }
function notify(text) { state.notifications.unshift({ text, when: 'Just now', read: false }); const bell = document.getElementById('notif'); if (bell && !bell.querySelector('.dot')) bell.insertAdjacentHTML('beforeend', '<i class="dot"></i>'); if (document.getElementById('notifications')) renderNotifications(); }
function showPage(id) {
  if (!pages[id] || !(`${state.role || 'User'}` === 'Operator' ? operatorPages : userPages).includes(id)) return;
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === id));
  document.querySelectorAll('.nav button[data-page], .mobile-nav button[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === id));
  document.getElementById('crumb').textContent = pages[id];
  if (id === 'hubs') { initHubMap(); requestAnimationFrame(() => hubMap?.invalidateSize()); }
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
  hubMap = L.map(element, { scrollWheelZoom: false, zoomControl: false, minZoom: window.innerWidth < 720 ? 11 : 12, maxBounds: [[10.71, 106.61], [10.90, 106.83]], maxBoundsViscosity: 1 });
  L.control.zoom({ position: 'topright' }).addTo(hubMap);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(hubMap);
  hubLocations.forEach(hub => L.marker([hub.lat, hub.lon]).addTo(hubMap).bindPopup(`<b>${hub.name}</b><br>Approximate demo location`));
  hubMap.fitBounds(hubLocations.map(hub => [hub.lat, hub.lon]), { padding: [28, 28] });
}
function renderRole() {
  document.querySelector('[data-role="User"]').hidden = state.role !== 'User';
  document.querySelector('[data-role="Operator"]').hidden = state.role !== 'Operator';
  const toggle = document.getElementById('roleToggle');
  toggle.innerHTML = state.role === 'User' ? '◉ &nbsp; User view &nbsp;⇄' : '◉ &nbsp; Operator view &nbsp;⇄';
  toggle.setAttribute('aria-label', `Switch to ${state.role === 'User' ? 'Operator' : 'User'} demo view`);
  toggle.setAttribute('aria-pressed', String(state.role === 'Operator'));
  const label = document.querySelector('.account small'); if (label) label.textContent = state.role === 'User' ? 'Mobility user' : 'System operator';
  const quick = state.role === 'User' ? [['overview', '⌂', 'Home'], ['hubs', '⌖', 'Hubs'], ['reservations', '▤', 'Bookings'], ['account', '◉', 'Account']] : [['network', '◫', 'Network'], ['alerts', '♧', 'Alerts'], ['schedule', 'ϟ', 'Schedule'], ['sessions', '⚡', 'Sessions']];
  document.querySelectorAll('.mobile-nav button[data-page]').forEach((button, index) => { const [page, icon, text] = quick[index]; button.dataset.page = page; button.querySelector('.ico').textContent = icon; button.lastElementChild.textContent = text; });
  if (state.profile) for (const [key, value] of Object.entries(state.profile)) { const field = document.querySelector(`#accountForm [name="${key}"]`); if (field) field.value = value; }
  if (state.tariffs) for (const [key, value] of Object.entries(state.tariffs)) { const field = document.querySelector(`#tariffForm [name="${key}"]`); if (field) field.value = value; }
}
function mountRolePages() {
  const content = document.querySelector('.content');
  content.insertAdjacentHTML('beforeend', `
    <section class="page" id="parking"><div class="heading"><div><div class="eyebrow">PRIVATE EV SERVICES</div><h1>Reserve parking</h1><p>Book a parking space at a hub for your private electric vehicle.</p></div></div><div class="bookinggrid"><form class="card formcard" id="parkingForm"><h3>Parking reservation</h3><div class="field"><label>HUB</label><select name="hub"><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></div><div class="field"><label>VEHICLE / PLATE</label><input name="vehicle" required placeholder="e.g. Honda Vision · 59A1-123.45"></div><div class="two"><div class="field"><label>START</label><input name="start" type="datetime-local" required></div><div class="field"><label>END</label><input name="end" type="datetime-local" required></div></div><button class="btn" type="submit">Check availability & reserve</button></form><div class="card panel"><div class="panelhead"><h3>Parking availability</h3><span class="badge">Simulated data</span></div><div class="hublist"><div class="hub"><div class="hubicon">▱</div><div><b>HCMUT Main Campus</b><small><span data-parking-free="HCMUT Main Campus">9 spaces available</span> · 30 total</small></div><span class="badge">Available</span></div><div class="hub"><div class="hubicon">▱</div><div><b>Metro Suoi Tien</b><small><span data-parking-free="Metro Suoi Tien">14 spaces available</span> · 28 total</small></div><span class="badge">Available</span></div><div class="hub"><div class="hubicon">▱</div><div><b>VNU Central Library</b><small><span data-parking-free="VNU Central Library">3 spaces available</span> · 30 total</small></div><span class="badge warn">Limited</span></div></div></div></div></section>
    <section class="page" id="notifications"><div class="heading"><div><div class="eyebrow">INBOX</div><h1>Notifications</h1><p>Booking confirmations, service changes, and incident updates.</p></div><button class="btn secondary" data-ui="read-notifications">Mark all as read</button></div><div class="card panel"><div class="activity"><div class="event"><div class="bubble">✓</div><div><b>Reservation confirmed</b><small>VinFast Evo200 · HCMUT Main Campus · Today, 8:42 AM</small></div></div><div class="event"><div class="bubble">⚠</div><div><b>Hub service update</b><small>VNU Central Library parking is near capacity · 9:42 AM</small></div></div><div class="event"><div class="bubble">ϟ</div><div><b>Charging session completed</b><small>VNU Central Library · Yesterday, 6:18 PM</small></div></div></div></div></section>
    <section class="page" id="reports"><div class="heading"><div><div class="eyebrow">USER SUPPORT</div><h1>My incident reports</h1><p>Submit a problem and follow its resolution.</p></div><button class="btn" data-ui="report">＋ Report a problem</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>REPORT</th><th>HUB</th><th>SUBMITTED</th><th>STATUS</th><th>OUTCOME</th></tr></thead><tbody id="myReports"><tr><td><b>Battery warning on EV-2048</b></td><td>HCMUT Main Campus</td><td>Today, 9:10 AM</td><td><span class="badge warn">In review</span></td><td>Operator notified</td></tr></tbody></table></div></section>
    <section class="page" id="account"><div class="heading"><div><div class="eyebrow">PROFILE</div><h1>My account</h1><p>Update contact details and mobility preferences.</p></div></div><form class="card formcard" id="accountForm"><div class="two"><div class="field"><label>FULL NAME</label><input value="Alex Le" name="name" required></div><div class="field"><label>EMAIL</label><input value="alex.le@student.edu.vn" type="email" name="email" required></div></div><div class="two"><div class="field"><label>PHONE</label><input value="090 000 0000" name="phone"></div><div class="field"><label>PREFERRED VEHICLE</label><select name="preference"><option>E-scooter</option><option>E-bike</option><option>No preference</option></select></div></div><button class="btn" type="submit">Save profile</button></form></section>
    <section class="page" id="statistics"><div class="heading"><div><div class="eyebrow">OPERATIONS ANALYTICS</div><h1>Usage statistics</h1><p>Review simulated resource use and demand by hub and period.</p></div><select class="select"><option>Last 7 days</option><option>Last 30 days</option><option>This semester</option></select></div><div class="stats"><div class="card stat"><div class="label">Vehicle trips</div><div class="value">1,284</div><div class="delta">↑ 8.2% vs prior period</div></div><div class="card stat"><div class="label">Parking utilization</div><div class="value">68%</div><div class="delta">Across 8 hubs</div></div><div class="card stat"><div class="label">Charging sessions</div><div class="value">426</div><div class="delta">Avg. wait 11 min</div></div><div class="card stat"><div class="label">Peak demand</div><div class="value">08:00</div><div class="delta">Metro Suoi Tien</div></div></div><div class="card panel"><div class="panelhead"><h3>Demand estimate by time</h3><select class="select"><option>All hubs</option><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option></select></div><div class="spark"><div class="barwrap"><div class="bar" style="height:35%"></div><small>06:00</small></div><div class="barwrap"><div class="bar hot" style="height:90%"></div><small>08:00</small></div><div class="barwrap"><div class="bar" style="height:62%"></div><small>10:00</small></div><div class="barwrap"><div class="bar" style="height:48%"></div><small>12:00</small></div><div class="barwrap"><div class="bar hot" style="height:82%"></div><small>17:00</small></div><div class="barwrap"><div class="bar" style="height:40%"></div><small>20:00</small></div></div></div></section>
    <section class="page" id="hubadmin"><div class="heading"><div><div class="eyebrow">NETWORK CONFIGURATION</div><h1>Hub & service management</h1><p>Update hub status and restrict individual services when needed.</p></div><button class="btn" data-ui="add-hub">＋ Add hub</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>HUB</th><th>VEHICLES</th><th>PARKING</th><th>CHARGERS</th><th>HUB STATUS</th><th>SERVICE STATUS</th></tr></thead><tbody id="hubSettingsBody"><tr><td><b>HCMUT Main Campus</b></td><td>18 / 30</td><td>21 / 30</td><td>8 / 12</td><td><select class="select" data-service><option>Open</option><option>Restricted</option><option>Suspended</option></select></td><td><select class="select" data-service><option>All services active</option><option>Restrict parking</option><option>Restrict charging</option><option>Restrict vehicle rentals</option></select></td></tr><tr><td><b>Metro Suoi Tien</b></td><td>26 / 34</td><td>20 / 28</td><td>10 / 14</td><td><select class="select" data-service><option>Open</option><option>Restricted</option><option>Suspended</option></select></td><td><select class="select" data-service><option>All services active</option><option>Restrict parking</option><option>Restrict charging</option><option>Restrict vehicle rentals</option></select></td></tr><tr><td><b>VNU Central Library</b></td><td>7 / 24</td><td>27 / 30</td><td>5 / 10</td><td><select class="select" data-service><option>Restricted</option><option>Open</option><option>Suspended</option></select></td><td><select class="select" data-service><option>All services active</option><option>Restrict parking</option><option>Restrict charging</option><option>Restrict vehicle rentals</option></select></td></tr></tbody></table></div><p class="notice" style="margin-top:14px">Changing service status may affect existing reservations. Review impacted bookings before applying in a connected system.</p></section>
    <section class="page" id="transfers"><div class="heading"><div><div class="eyebrow">RESOURCE REDISTRIBUTION</div><h1>Vehicle transfers</h1><p>Review proposals, source availability, and destination capacity.</p></div><button class="btn" data-ui="transfer">＋ Propose transfer</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>VEHICLES</th><th>FROM</th><th>TO</th><th>CAPACITY CHECK</th><th>STATUS</th><th></th></tr></thead><tbody id="transfersBody"><tr><td>3 e-scooters</td><td>Metro Suoi Tien</td><td>VNU Central Library</td><td>3 spaces available</td><td><span class="badge warn">Pending</span></td><td><button class="link" data-ui="approve-transfer">Approve</button> · <button class="link" data-ui="reject-transfer">Reject</button></td></tr></tbody></table></div></section>
    <section class="page" id="schedule"><div class="heading"><div><div class="eyebrow">ENERGY OPERATIONS</div><h1>Smart charging schedule</h1><p>Prioritize low batteries, upcoming trips, and compatible chargers.</p></div><button class="btn" data-ui="allocate">↻ Allocate slots</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>VEHICLE</th><th>BATTERY</th><th>NEXT USE</th><th>CHARGER</th><th>PRIORITY</th><th>SLOT</th><th></th></tr></thead><tbody><tr><td>EV-2048 · Evo200</td><td>18%</td><td>Today, 13:00</td><td>CP-08 · Type 2</td><td><span class="badge danger">High</span></td><td>10:00–11:00</td><td><button class="link" data-ui="adjust-slot">Adjust</button></td></tr><tr><td>EV-1132 · Weaver</td><td>34%</td><td>Today, 16:30</td><td>CP-11 · Type 2</td><td><span class="badge warn">Medium</span></td><td>11:00–12:00</td><td><button class="link" data-ui="adjust-slot">Adjust</button></td></tr><tr><td>EV-0971 · Feliz S</td><td>62%</td><td>Tomorrow</td><td>CP-03 · CCS</td><td><span class="badge">Low</span></td><td>14:00–15:00</td><td><button class="link" data-ui="adjust-slot">Adjust</button></td></tr></tbody></table></div></section>
    <section class="page" id="tariffs"><div class="heading"><div><div class="eyebrow">PRICING CONFIGURATION</div><h1>Prototype tariffs</h1><p>Set simulated prices and the date they take effect.</p></div></div><form class="card formcard" id="tariffForm"><div class="two"><div class="field"><label>VEHICLE RENTAL (₫ / HOUR)</label><input type="number" name="rental" min="0" value="25000" required></div><div class="field"><label>PARKING (₫ / HOUR)</label><input type="number" name="parking" min="0" value="5000" required></div><div class="field"><label>CHARGING (₫ / KWH)</label><input type="number" name="charging" min="0" value="3500" required></div><div class="field"><label>EFFECTIVE FROM</label><input type="date" name="effective" required></div></div><button class="btn" type="submit">Save tariff</button></form></section>
    <section class="page" id="notices"><div class="heading"><div><div class="eyebrow">CUSTOMER COMMUNICATION</div><h1>Service notices</h1><p>Publish, update, or withdraw notices for affected hubs and users.</p></div><button class="btn" data-ui="new-notice">＋ Create notice</button></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>NOTICE</th><th>TARGET</th><th>STATUS</th><th>UPDATED</th><th></th></tr></thead><tbody id="noticesBody"><tr><td><b>Parking at VNU Library near capacity</b></td><td>VNU Central Library users</td><td><span class="badge">Published</span></td><td>Today, 9:42 AM</td><td><button class="link" data-ui="withdraw-notice">Withdraw</button></td></tr></tbody></table></div></section>
    <section class="page" id="sessions"><div class="heading"><div><div class="eyebrow">CHARGER CONTROL</div><h1>Charging operations</h1><p>Confirm connections and record session start, stop, or interruption.</p></div></div><div class="card panel tablewrap"><table class="table"><thead><tr><th>SESSION</th><th>VEHICLE</th><th>CHARGER</th><th>STATUS</th><th>ENERGY</th><th></th></tr></thead><tbody><tr><td>CS-1024</td><td>EV-2048</td><td>HCMUT · CP-02</td><td><span class="badge">Connected · 68%</span></td><td>4.2 kWh</td><td><button class="link" data-ui="stop-session">Stop</button> · <button class="link" data-ui="interrupt-session">Interrupt</button></td></tr><tr><td>CS-1025</td><td>EV-1132</td><td>HCMUT · CP-08</td><td><span class="badge warn">Awaiting connection</span></td><td>—</td><td><button class="link" data-ui="start-session">Confirm & start</button></td></tr></tbody></table></div></section>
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
  document.querySelector('#reservations tbody').innerHTML = state.reservations.map(r => `<tr><td><b>${esc(r.name)}</b><br><small style="color:var(--muted)">${esc(r.type)}${r.finalCharge ? ` · Final charge ₫${r.finalCharge}k` : r.estimatedCost ? ` · Estimate ₫${Math.ceil(r.estimatedCost).toLocaleString()}` : ''}${r.serviceImpact ? ` · Service impact: ${esc(r.serviceImpact)}` : ''}${r.incidentUpdate ? ` · Incident update: ${esc(r.incidentUpdate)}` : ''}</small></td><td>${esc(r.hub)}${r.returnHub ? `<br><small>Return: ${esc(r.returnHub)}</small>` : ''}</td><td>${esc(r.when)}</td><td><span class="badge ${r.status === 'Cancelled' ? 'danger' : ''}">${esc(r.status)}</span></td><td>${r.status === 'Confirmed' && r.type.startsWith('Vehicle') ? `<button class="link" data-res-action="${r.id}" data-next="Picked up">Pick up</button> · ` : ''}${r.status === 'Picked up' ? `<button class="link" data-res-action="${r.id}" data-next="Completed">Return</button> · <button class="link" data-extend="${r.id}">Extend</button> · ` : ''}${r.status === 'Confirmed' ? `<button class="link" data-cancel="${r.id}">Cancel</button>` : ''}${r.status === 'Completed' ? `<button class="link" data-receipt="${r.id}">Receipt</button>` : ''}</td></tr>`).join('');
  renderVehicleAvailability();
  renderParkingAvailability();
}
function renderVehicleAvailability() {
  document.querySelectorAll('.vehicle').forEach(card => {
    const name = card.querySelector('h3').textContent, hub = card.querySelector('.sub').textContent.split(' · ').pop(), busy = state.reservations.some(r => r.name === name && ['Confirmed', 'Picked up'].includes(r.status) && r.pickupAt), settings = state.hubSettings[hub] || {}, unavailable = settings.status === 'Suspended' || settings.service === 'Restrict vehicle rentals';
    const badge = card.querySelector('.vehicle-art .badge'), button = card.querySelector('[data-book]');
    if (busy || unavailable) { badge.textContent = unavailable ? 'Hub unavailable' : 'Reserved'; badge.className = 'badge warn'; button.disabled = true; button.textContent = unavailable ? 'Unavailable' : 'Reserved'; }
    else if (badge.textContent === 'Reserved') { badge.textContent = '● Available'; badge.className = 'badge'; button.disabled = false; button.textContent = 'Reserve'; }
    else if (badge.textContent === 'Hub unavailable') { badge.textContent = '● Available'; badge.className = 'badge'; button.disabled = false; button.textContent = 'Reserve'; }
  });
}
function renderIncidents() {
  const rows = state.alerts;
  document.querySelector('#alerts tbody').innerHTML = rows.map(r => `<tr><td><span class="badge ${r.priority === 'High' ? 'danger' : 'warn'}">${esc(r.priority)}</span></td><td><b>${esc(r.title)}</b><br><small>${esc(r.detail)}</small></td><td>${esc(r.hub)}</td><td>${esc(r.when || 'Just now')}</td><td><span class="badge ${r.status === 'Resolved' ? '' : 'warn'}">${esc(r.status)}</span></td><td>${r.status === 'Resolved' ? esc(r.outcome || 'Resolved') : `<button class="link" data-resolve="${esc(r.id)}">Review</button>`}</td></tr>`).join('');
  document.querySelector('#alerts .notice').textContent = `⚠  ${rows.filter(r => r.status !== 'Resolved').length} open alert(s) need operator review. Resource status is updated as incidents are handled.`;
}
function renderTransfers() {
  const stock = { 'HCMUT Main Campus': 12, 'Metro Suoi Tien': 8, 'VNU Central Library': 17 }, spaces = { 'HCMUT Main Campus': 9, 'Metro Suoi Tien': 14, 'VNU Central Library': 3 };
  document.querySelector('#transfersBody').innerHTML = state.transfers.map(t => {
    const movedOut = state.transfers.filter(x => x.status === 'Approved' && x.from === t.from).reduce((n, x) => n + x.count, 0);
    const movedIn = state.transfers.filter(x => x.status === 'Approved' && x.to === t.to).reduce((n, x) => n + x.count, 0);
    const capacity = Math.max(0, spaces[t.to] - movedIn), available = Math.max(0, stock[t.from] - movedOut);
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
  const seedReport = '<tr><td><b>Battery warning on EV-2048</b></td><td>HCMUT Main Campus</td><td>Today, 9:10 AM</td><td><span class="badge warn">In review</span></td><td>Operator notified</td></tr>';
  body.innerHTML = [...state.incidents.map(i => `<tr><td><b>${esc(i.title)}</b></td><td>${esc(i.hub)}</td><td>Just now</td><td><span class="badge ${i.status === 'Resolved' ? '' : 'warn'}">${esc(i.status || 'Submitted')}</span></td><td>${esc(i.outcome || 'Awaiting operator review')}</td></tr>`), seedReport].join('');
}
function renderNotifications() {
  const list = document.querySelector('#notifications .activity');
  list.innerHTML = [...state.notifications.map(n => `<div class="event"><div class="bubble">♧</div><div><b>${esc(n.text)}</b><small>${esc(n.when)}</small></div></div>`), '<div class="event"><div class="bubble">✓</div><div><b>Reservation confirmed</b><small>VinFast Evo200 · HCMUT Main Campus · Today, 8:42 AM</small></div></div>', '<div class="event"><div class="bubble">⚠</div><div><b>Hub service update</b><small>VNU Central Library parking is near capacity · 9:42 AM</small></div></div>', '<div class="event"><div class="bubble">ϟ</div><div><b>Charging session completed</b><small>VNU Central Library · Yesterday, 6:18 PM</small></div></div>'].join('');
}
function renderHubSettings() {
  document.querySelector('#hubSettingsBody').innerHTML = state.hubs.map(h => { const saved = state.hubSettings[h.name] || {}, c = sampleHubCounts[h.name] || [0, 0, 0]; return `<tr><td><b>${esc(h.name)}</b><br><small>${esc(h.location)}</small><br><button class="link" data-ui="edit-hub" data-hub="${esc(h.name)}">Edit hub</button></td><td>${c[0]} / ${h.vehicles}</td><td>${c[1]} / ${h.parking}</td><td>${c[2]} / ${h.chargers}</td><td><select class="select" data-service><option ${(!saved.status || saved.status === 'Open') ? 'selected' : ''}>Open</option><option ${saved.status === 'Restricted' ? 'selected' : ''}>Restricted</option><option ${saved.status === 'Suspended' ? 'selected' : ''}>Suspended</option></select></td><td><select class="select" data-service><option ${(!saved.service || saved.service === 'All services active') ? 'selected' : ''}>All services active</option><option ${saved.service === 'Restrict parking' ? 'selected' : ''}>Restrict parking</option><option ${saved.service === 'Restrict charging' ? 'selected' : ''}>Restrict charging</option><option ${saved.service === 'Restrict vehicle rentals' ? 'selected' : ''}>Restrict vehicle rentals</option></select></td></tr>`; }).join('');
  renderHubDiscovery(sampleHubCounts);
  renderVehicleAvailability();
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
  const counts = sampleHubCounts;
  const operational = state.hubs.filter(h => !['Suspended', 'Restricted'].includes(state.hubSettings[h.name]?.status)).length;
  const totals = state.hubs.reduce((a, h) => { const c = counts[h.name] || [0, 0, 0]; a.available += c[0]; a.vehicles += h.vehicles; a.occupied += c[1]; a.parking += h.parking; a.chargers += c[2]; a.chargerTotal += h.chargers; return a; }, { available: 0, vehicles: 0, occupied: 0, parking: 0, chargers: 0, chargerTotal: 0 });
  const values = document.querySelectorAll('#network .stats .value');
  values[0].textContent = `${state.hubs.length ? Math.round(operational / state.hubs.length * 100) : 0}%`;
  values[0].nextElementSibling.textContent = `${operational} / ${state.hubs.length} hubs operational`;
  values[1].innerHTML = `${totals.available} <span style="font-size:13px;color:var(--muted)">/ ${totals.vehicles}</span>`;
  values[2].textContent = `${totals.parking ? Math.round(totals.occupied / totals.parking * 100) : 0}%`;
  values[2].nextElementSibling.textContent = `${totals.occupied} / ${totals.parking} parking occupied`;
  values[3].textContent = state.alerts.filter(a => a.status !== 'Resolved').length;
  document.querySelector('#networkHubRows').innerHTML = state.hubs.map(h => { const c = counts[h.name] || [0, 0, 0], status = state.hubSettings[h.name]?.status || 'Open'; return `<tr><td><b>${esc(h.name)}</b></td><td>${c[0]} / ${h.vehicles}</td><td>${Math.max(0, Math.round(c[0] * .12))} vehicles</td><td>${c[1]} / ${h.parking}</td><td>${c[2]} / ${h.chargers}</td><td><span class="badge ${status === 'Open' ? '' : 'warn'}">${esc(status)}</span></td></tr>`; }).join('');
  document.querySelector('#networkAlerts').innerHTML = state.alerts.filter(a => a.status !== 'Resolved').slice(0, 3).map(a => `<div class="alertrow"><span class="alertsymbol">⚠</span><div><b>${esc(a.title)}</b><div style="color:var(--muted);margin-top:3px">${esc(a.hub)} · ${esc(a.priority)}</div></div></div>`).join('') || '<p class="notice">No open operational alerts.</p>';
}
function renderHubDiscovery(counts = {}) {
  const container = document.getElementById('hubCards'); if (!container) return;
  const hubs = state.hubs.map(h => ({ ...h, ...(state.hubSettings[h.name] || {}) }));
  const matches = MobilityDomain.filterHubs(hubs, { query: document.querySelector('[data-hub-search]').value, service: document.getElementById('hubServiceFilter').value });
  container.innerHTML = matches.map(h => { const [vehicles, parking, chargers] = counts[h.name] || [0, 0, 0], status = h.status || 'Open'; return `<div class="card panel"><div class="panelhead"><h3>${esc(h.name)}</h3><span class="badge ${status === 'Open' ? '' : 'warn'}">${esc(status)}</span></div><small>${esc(h.location)}</small><div style="display:flex;gap:14px;font-size:11px;margin-top:12px"><span>🛵 ${vehicles}/${h.vehicles} vehicles</span><span>▱ ${Math.max(0, h.parking - parking)} parking free</span><span>ϟ ${chargers}/${h.chargers} chargers</span></div><div style="margin-top:14px"><button class="btn soft" data-go="find">View vehicles →</button></div></div>`; }).join('') || '<p class="notice">No hubs match these filters.</p>';
}
const parkingSpaces = { 'HCMUT Main Campus': 9, 'Metro Suoi Tien': 14, 'VNU Central Library': 3, 'Tan Son Nhat Airport': 11, 'Ben Thanh Station': 10, 'Saigon Central Post Office': 7, 'Landmark 81': 14, 'Thu Duc City Center': 8, 'Crescent Mall': 16, 'Cho Lon Market': 12, 'Dam Sen Park': 6 };
const chargingPoints = { 'HCMUT Main Campus': { 'Type 2': 2, CCS: 1 }, 'Metro Suoi Tien': { 'Type 2': 0, CCS: 1 }, 'VNU Central Library': { 'Type 2': 3, CCS: 0 } };
const sampleHubCounts = { 'HCMUT Main Campus': [18, 21, 8], 'Metro Suoi Tien': [26, 20, 10], 'VNU Central Library': [7, 27, 5], 'Tan Son Nhat Airport': [13, 11, 5], 'Ben Thanh Station': [9, 10, 4], 'Saigon Central Post Office': [7, 7, 4], 'Landmark 81': [17, 14, 7], 'Thu Duc City Center': [11, 8, 3], 'Crescent Mall': [12, 16, 5], 'Cho Lon Market': [8, 12, 2], 'Dam Sen Park': [10, 6, 3] };
function reservedChargingSlots(chargers) {
  return state.reservations.filter(r => r.status === 'Confirmed' && r.connector && r.chargingStart && r.chargingEnd)
    .flatMap(r => chargers.filter(c => c.connector === r.connector).map(c => {
      const time = value => { const d = new Date(value); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      return { charger: c.id, start: time(r.chargingStart), end: time(r.chargingEnd) };
    }));
}
function networkSnapshot() {
  return state.hubs.map(h => {
    const [availableVehicles, occupiedParking, availableChargers] = sampleHubCounts[h.name] || [0, 0, 0];
    return { ...h, availableVehicles, occupiedParking, availableChargers, ...(state.hubSettings[h.name] || {}) };
  });
}
function intervalOverlaps(start, end, otherStart, otherEnd) { return new Date(start) < new Date(otherEnd) && new Date(end) > new Date(otherStart); }
function freeParking(hub) { return Math.max(0, parkingSpaces[hub] - state.reservations.filter(r => r.hub === hub && r.status === 'Confirmed' && (r.type.startsWith('Parking') || r.type.includes('+ parking'))).length - state.reservations.filter(r => r.returnParkingHub === hub && ['Confirmed', 'Picked up', 'Completed'].includes(r.status)).length); }
function renderParkingAvailability() {
  document.querySelectorAll('[data-parking-free]').forEach(el => { const free = freeParking(el.dataset.parkingFree); el.textContent = `${free} spaces available`; });
}
function renderActiveSession() {
  if (state.sessionStatus !== 'Completed') return;
  const card = document.querySelector('#charging .dashboard-grid .card:last-child'), badge = card.querySelector('.panelhead .badge'), percent = card.querySelector('[style*="font-size:40px"]'), bar = card.querySelector('[style*="width:68%"]');
  badge.textContent = 'Completed'; badge.className = 'badge'; percent.textContent = '68%'; if (bar) bar.style.width = '68%';
  card.querySelector('#endCharge').disabled = true; card.querySelector('#endCharge').textContent = 'Session ended';
}
function filterVehicles() {
  const q = document.querySelector('#find .search').value.toLowerCase(), selects = document.querySelectorAll('#find .filters select');
  const type = selects[0].value, battery = Number(selects[1].value), range = Number(selects[2].value), sort = selects[3].value;
  const cards = [...document.querySelectorAll('.vehicle')];
  cards.forEach(c => { const text = c.innerText.toLowerCase(), pct = Number(text.match(/(\d+)%/)?.[1] || 0), km = Number(text.match(/~(\d+) km/)?.[1] || 0); c.hidden = (!!q && !text.includes(q)) || (type !== 'All vehicle types' && !text.includes(type.toLowerCase())) || pct < battery || km < range; });
  if (sort === 'Highest battery') cards.sort((a, b) => Number(b.innerText.match(/(\d+)%/)?.[1] || 0) - Number(a.innerText.match(/(\d+)%/)?.[1] || 0)).forEach(c => c.parentElement.append(c));
  if (sort === 'Longest range') cards.sort((a, b) => Number(b.innerText.match(/~(\d+) km/)?.[1] || 0) - Number(a.innerText.match(/~(\d+) km/)?.[1] || 0)).forEach(c => c.parentElement.append(c));
}
function openBooking(name) {
  const card = [...document.querySelectorAll('.vehicle')].find(c => c.querySelector('h3').textContent === name); if (!card) return;
  if (!card.querySelector('.vehicle-art .badge').textContent.includes('Available')) { modal(`${name} details`, 'This vehicle is currently charging and cannot be reserved yet.', 'info'); return; }
  const hub = card.querySelector('.sub').textContent.split(' · ').pop(), price = Number(card.querySelector('.vehicle-foot b').textContent.match(/\d+/)?.[0] || 0);
  const rate = currentTariff('rental', price * 1000) / 1000;
  const d = new Date(Date.now() + 15 * 60000), pickupAt = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16), range = Number(card.innerText.match(/~(\d+) km/)?.[1] || 0);
  modal(`Reserve ${name}`, `Check battery range and estimated tariff of ₫${rate}k per hour.`, 'reserve', `<form id="modalForm"><label>PICKUP HUB<select name="hub"><option>${esc(hub)}</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></label><label>RETURN HUB<select name="returnHub"><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></label><label>PICKUP TIME<input type="datetime-local" name="pickupAt" value="${pickupAt}" min="${pickupAt}" required></label><label>ESTIMATED TRIP DISTANCE (KM)<input type="number" name="distance" min="1" max="${range}" value="20" required></label><label>RENTAL PERIOD<select name="hours"><option value="1">1 hour · ₫${rate}k</option><option value="2">2 hours · ₫${rate * 2}k</option><option value="3">3 hours · ₫${rate * 3}k</option></select></label></form>`);
  action = { kind: 'reserve', name, price: rate, range };
}
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.page || b.dataset.go) { showPage(b.dataset.page || b.dataset.go); return; }
  if (b.id === 'menu') { document.getElementById('sidebar').classList.toggle('open'); return; }
  if (b.id === 'mobileMore') { document.getElementById('sidebar').classList.toggle('open'); return; }
  if (b.id === 'notif') { showPage(state.role === 'User' ? 'notifications' : 'alerts'); return; }
  if (b.id === 'viewToggle') { viewMode = viewMode === 'auto' ? (window.matchMedia('(max-width: 720px)').matches ? 'desktop' : 'mobile') : viewMode === 'mobile' ? 'desktop' : 'mobile'; renderViewMode(); if (hubMap) requestAnimationFrame(() => hubMap.invalidateSize()); return; }
  if (b.id === 'roleToggle') { state.role = state.role === 'User' ? 'Operator' : 'User'; save(); renderRole(); showPage(state.role === 'User' ? 'overview' : 'network'); message(`${state.role} workspace`); return; }
  if (b.dataset.book) { openBooking(b.dataset.book); return; }
  if (b.dataset.cancel) { modal('Cancel reservation?', 'This releases the selected resource for other users.', 'cancel'); action = { kind: 'cancel', id: Number(b.dataset.cancel) }; return; }
  if (b.dataset.receipt) { const r = state.reservations.find(x => String(x.id) === b.dataset.receipt); if (!r) return; const total = r.finalCharge ?? r.estimatedCost ?? (r.rate || 25) * Number(r.hours || 1); modal('Reservation receipt', `${r.name} · ${r.hub} · ${r.when} · sample total ₫${Math.ceil(total).toLocaleString()}.`, 'info'); return; }
  if (b.dataset.resAction) { const returning = b.dataset.next === 'Completed', reservation = state.reservations.find(r => r.id === Number(b.dataset.resAction)); if (!returning && reservation?.pickupAt) { const now = Date.now(), pickup = new Date(reservation.pickupAt).getTime(); if (now < pickup - 15 * 60000 || now > pickup + 15 * 60000) { message('Pickup is only available from 15 minutes before to 15 minutes after the reserved time.'); return; } } modal(returning ? 'Return vehicle?' : 'Confirm pickup?', returning ? 'Choose the eligible return hub.' : 'Confirm pickup at the reserved hub.', 'status', returning ? '<form id="modalForm"><label>RETURN HUB<select name="returnHub"><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></label></form>' : ''); action = { kind: 'status', id: Number(b.dataset.resAction), status: b.dataset.next }; return; }
  if (b.dataset.extend) { const rental = state.reservations.find(r => r.id === Number(b.dataset.extend)), rate = rental?.rate || 25; modal('Request rental extension', `Check availability. Additional cost: ₫${rate}k per hour.`, 'extension', `<form id="modalForm"><label>ADDITIONAL TIME<select name="hours"><option value="1">1 hour · ₫${rate}k</option><option value="2">2 hours · ₫${rate * 2}k</option><option value="3">3 hours · ₫${rate * 3}k</option></select></label></form>`); action = { kind: 'extension', id: Number(b.dataset.extend) }; return; }
  if (b.id === 'routeBtn') { const dest = document.getElementById('routeDestination'), origin = document.getElementById('routeOrigin').value; if (!dest.value.trim()) { dest.focus(); message('Enter a destination first.'); return; } let out = document.getElementById('routeResult'); if (!out) { out = document.createElement('div'); out.id = 'routeResult'; out.className = 'notice'; out.style.marginTop = '12px'; document.querySelector('#journey .bookinggrid .card.panel').append(out); } // shortcut: the demo routes only cover hubs with sample coordinates; add geocoding when a map service is connected.
    const points = Object.fromEntries(hubLocations.map(hub => [hub.route, { lat: hub.lat, lon: hub.lon }])), names = Object.fromEntries(hubLocations.map(hub => [hub.route, hub.name])), target = Object.keys(names).find(k => names[k].toLowerCase() === dest.value.trim().toLowerCase() || k.toLowerCase() === dest.value.trim().toLowerCase()); if (!target || !points[origin]) { out.textContent = 'Destination is not in the sample route map. Try HCMUT Main Campus, Metro Suoi Tien, or VNU Central Library.'; return; } const route = MobilityDomain.estimateRoute(points[origin], points[target]); out.textContent = origin === target ? 'Choose a destination different from the starting hub.' : `${origin} → ${names[target]}: ${route.distanceKm} km · ~${route.minutes} min · estimated battery ${route.batteryPercent}%. Sample-map estimate.`; message('Route estimate updated.'); return; }
  if (b.id === 'newCharge') { const rate = currentTariff('charging', 3500); modal('Request a charging session', `Select a compatible vehicle and point. Estimate: 4.2 kWh/hour × ₫${rate}/kWh.`, 'charge', '<form id="modalForm"><label>VEHICLE<select name="vehicle"><option>EV-2048 · VinFast Evo200</option><option>EV-1132 · Dat Bike Weaver</option><option>Private EV · CCS capable</option></select></label><label>CHARGER TYPE<select name="connector"><option>Type 2</option><option>CCS</option></select></label><label>HUB<select name="hub"><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></label><label>START TIME<input name="when" type="datetime-local" required></label><label>DURATION<select name="duration"><option value="1">1 hour</option><option value="2">2 hours</option><option value="3">3 hours</option></select></label><label>LINKED RESOURCE<select name="parking"><option value="yes">Charging point + parking space</option><option value="no">Charging point only</option></select></label></form>'); return; }
  if (b.id === 'endCharge') { modal('End charging session?', 'End the active session at 68% battery.', 'end'); return; }
  if (b.id === 'refresh') { save(); message('Demo network snapshot refreshed.'); return; }
  if (b.id === 'reportIncident' || b.dataset.ui === 'report') { modal('Report an incident', 'Describe the issue and its location.', 'incident', '<form id="modalForm"><label>ISSUE<input name="title" required maxlength="80" placeholder="e.g. Damaged vehicle"></label><label>HUB<select name="hub"><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option><option>VNU Central Library</option></select></label><label>DETAILS<textarea name="detail" required maxlength="240" rows="3" placeholder="What happened?"></textarea></label></form>'); return; }
  if (b.dataset.resolve !== undefined) {
    const id = b.dataset.resolve, incident = id.startsWith('incident-') ? state.incidents.find(i => String(i.id) === id.slice(9)) : null;
    const item = incident || state.alerts.find(a => String(a.id) === id);
    modal('Review incident', 'Classify the incident, update its status, and record the outcome.', 'update-alert', `<form id="modalForm"><label>PRIORITY<select name="priority"><option ${item.priority === 'High' ? 'selected' : ''}>High</option><option ${item.priority === 'Medium' ? 'selected' : ''}>Medium</option><option ${item.priority === 'Low' ? 'selected' : ''}>Low</option></select></label><label>STATUS<select name="status"><option>In progress</option><option>Resolved</option></select></label><label>RESOLUTION / OUTCOME<textarea name="outcome" required maxlength="240" rows="3" placeholder="Describe the action taken"></textarea></label></form>`);
    action = { kind: 'update-alert', id }; return;
  }
  if (b.dataset.ui === 'transfer') { modal('Propose vehicle transfer', 'Check source stock and destination capacity before submitting.', 'transfer', '<form id="modalForm"><label>FROM HUB<select name="from"><option>Metro Suoi Tien</option><option>HCMUT Main Campus</option><option>VNU Central Library</option></select></label><label>TO HUB<select name="to"><option>VNU Central Library</option><option>HCMUT Main Campus</option><option>Metro Suoi Tien</option></select></label><label>VEHICLE COUNT<input name="count" type="number" min="1" max="20" value="3" required></label></form>'); return; }
  if (b.dataset.ui === 'new-notice') { modal('Create service notice', 'Choose who should receive this notice.', 'notice', '<form id="modalForm"><label>NOTICE<input name="title" maxlength="100" required placeholder="Service update"></label><label>TARGET<select name="target"><option>All users</option><option>HCMUT Main Campus users</option><option>Metro Suoi Tien users</option><option>VNU Central Library users</option></select></label><label>MESSAGE<textarea name="message" maxlength="300" required rows="3"></textarea></label></form>'); return; }
  if (b.dataset.ui === 'add-hub') { modal('Add mobility hub', 'Enter a hub name and location for the network.', 'add-hub', '<form id="modalForm"><label>HUB NAME<input name="name" maxlength="80" required></label><label>LOCATION<input name="location" maxlength="120" required></label></form>'); return; }
  if (b.dataset.ui === 'edit-hub') { const hub = state.hubs.find(h => h.name === b.dataset.hub); if (!hub) return; modal('Edit mobility hub', 'Update the hub location.', 'edit-hub', `<form id="modalForm"><label>HUB NAME<input value="${esc(hub.name)}" readonly></label><label>LOCATION<input name="location" value="${esc(hub.location)}" maxlength="120" required></label></form>`); action = { kind: 'edit-hub', name: hub.name }; return; }
  if (b.dataset.ui === 'approve-transfer' || b.dataset.ui === 'reject-transfer') { const t = state.transfers.find(x => String(x.id) === b.dataset.id), accepted = b.dataset.ui === 'approve-transfer'; if (!t) return; t.status = accepted ? 'Approved' : 'Rejected'; t.decidedAt = 'Just now'; renderTransfers(); notify(`Vehicle transfer ${accepted ? 'approved' : 'rejected'}: ${t.from} → ${t.to}.`); save(); message(`Transfer ${accepted ? 'approved' : 'rejected'}.`); return; }
  if (b.dataset.ui === 'edit-notice') { const n = state.notices[Number(b.dataset.id)]; modal('Update service notice', 'Edit the published notice.', 'edit-notice', `<form id="modalForm"><label>NOTICE<input name="title" required maxlength="100" value="${esc(n.title)}"></label><label>TARGET<select name="target"><option>${esc(n.target)}</option><option>All users</option><option>HCMUT Main Campus users</option><option>Metro Suoi Tien users</option><option>VNU Central Library users</option></select></label><label>MESSAGE<textarea name="message" required maxlength="300" rows="3">${esc(n.message)}</textarea></label></form>`); action = { kind: 'edit-notice', id: Number(b.dataset.id) }; return; }
  if (b.dataset.ui === 'withdraw-notice') { if (b.dataset.id !== undefined) { const notice = state.notices[Number(b.dataset.id)]; notice.status = 'Withdrawn'; notify(`Service notice withdrawn: ${notice.title}.`); save(); renderNotices(); } else { b.closest('tr').cells[2].innerHTML = '<span class="badge warn">Withdrawn</span>'; b.remove(); notify('A service notice was withdrawn.'); } message('Notice withdrawn.'); return; }
  if (b.dataset.ui === 'read-notifications') { state.notifications = state.notifications.map(n => ({ ...n, read: true })); save(); b.textContent = 'All caught up'; b.disabled = true; document.querySelector('#notif .dot')?.remove(); message('Notifications marked as read.'); return; }
  if (b.dataset.ui === 'allocate') { const chargers = [{ id: 'CP-08', connector: 'Type 2' }, { id: 'CP-11', connector: 'Type 2' }, { id: 'CP-03', connector: 'CCS' }], requests = state.chargingSchedule.map(s => { const [start, end] = s.slot.split('–'); return { ...s, connector: s.charger.split(' · ').pop(), start, end }; }), allocated = MobilityDomain.allocateChargingSlots(requests, chargers, reservedChargingSlots(chargers)); allocated.forEach(a => { const item = state.chargingSchedule.find(s => s.id === a.id); item.charger = `${a.charger} · ${a.connector}`; }); renderChargingSchedule(); save(); notify(`Charging schedule allocated: ${allocated.length}/${requests.length} compatible sessions.`); message(`${allocated.length} sessions assigned without charger/time conflicts.`); return; }
  if (b.dataset.ui === 'adjust-slot') { const item = state.chargingSchedule.find(s => s.id === b.dataset.id); if (!item) return; const [chargerId, connector] = item.charger.split(' · '), slot = MobilityDomain.findChargingSlot(item, ['12:00–13:00', '13:00–14:00', '15:00–16:00'], state.chargingSchedule, reservedChargingSlots([{ id: chargerId, connector }])); if (!slot) { message('No conflict-free slot is available on this charger.'); return; } item.slot = slot; renderChargingSchedule(); save(); notify(`Charging slot adjusted for ${item.vehicle}.`); message(`Slot moved to ${slot}.`); return; }
  if (b.dataset.ui === 'interrupt-session') { const s = state.chargingSessions.find(x => x.id === b.dataset.id); if (!s) return; modal('Interrupt charging session?', 'Record the charging point condition after the interruption.', 'interrupt-session', '<form id="modalForm"><label>CHARGING POINT STATUS<select name="chargerStatus"><option>Out of service</option><option>Available</option></select></label></form>'); action = { kind: 'interrupt-session', id: s.id }; return; }
  if (b.dataset.ui === 'start-session' || b.dataset.ui === 'stop-session') { const s = state.chargingSessions.find(x => x.id === b.dataset.id); if (!s) return; try { Object.assign(s, MobilityDomain.transitionChargingSession(s, b.dataset.ui === 'start-session' ? 'start' : 'stop')); } catch (error) { message(error.message); return; } if (b.dataset.ui === 'start-session') s.energy = '0.0 kWh'; renderChargingSessions(); save(); notify(`${s.id} ${s.status.toLowerCase()}.`); message(`Session ${s.status.toLowerCase()}.`); return; }
  if (b.id === 'simulate') {
    const scenario = document.querySelector('.scenario button.chosen b')?.textContent || 'Metro arrival surge', selects = document.querySelectorAll('#simulation select'), hub = selects[0].value;
    const result = MobilityDomain.simulateScenario(networkSnapshot(), scenario, hub, Number(selects[1].value.match(/\d+/)?.[0] || 30));
    document.querySelectorAll('#simulation .bar').forEach((bar, i) => { bar.style.height = `${Math.round(result.baselineUtilization + i * (result.projectedUtilization - result.baselineUtilization) / 4)}%`; });
    document.querySelector('#simulation .notice').textContent = `Baseline ${result.baselineUtilization}% → projected ${result.projectedUtilization}% utilization at ${hub}. Available vehicles: ${result.baselineAvailableVehicles} → ${result.projectedAvailableVehicles}; chargers: ${result.projectedAvailableChargers}. ${result.recommendation} Simulated only; operational data was not changed.`; message('Simulation complete · demo data unchanged'); return;
  }
  if (b.closest('.scenario')) { document.querySelectorAll('.scenario button').forEach(x => x.classList.remove('chosen')); b.classList.add('chosen'); return; }
  if (b.classList.contains('link') && b.textContent.includes('support')) message('Support channel opened');
});
document.addEventListener('input', e => {
  if (e.target.matches('#find .search')) filterVehicles();
  if (e.target.matches('[data-hub-search]')) renderHubDiscovery();
});
document.addEventListener('change', e => {
  if (e.target.matches('#find .filters select')) filterVehicles();
  if (e.target.matches('#hubServiceFilter')) renderHubDiscovery();
  if (e.target.matches('#statistics select')) { renderStatistics(); }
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
  const form = e.target; if (form.id === 'modalForm') { e.preventDefault(); document.getElementById('modalOk').click(); return; } if (!['parkingForm', 'accountForm', 'tariffForm'].includes(form.id)) return;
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
    if (Number(data.distance) > a.range) { message(`Trip exceeds the vehicle range of ${a.range} km.`); return; }
    if (state.hubSettings[data.returnHub]?.status === 'Suspended' || state.hubSettings[data.returnHub]?.service === 'Restrict parking' || freeParking(data.returnHub) < 1) { message('Choose a return hub with available parking.'); return; }
    const start = new Date(data.pickupAt), end = new Date(start.getTime() + Number(data.hours) * 3600000);
    if (state.reservations.some(r => r.name === a.name && ['Confirmed', 'Picked up'].includes(r.status) && r.pickupAt && intervalOverlaps(start, end, r.pickupAt, new Date(new Date(r.pickupAt).getTime() + Number(r.hours || 1) * 3600000)))) { message('Vehicle is already reserved for that time.'); return; }
    data.pickupEnd = end.toISOString();
  }
  if (a.kind === 'status' && data.returnHub && freeParking(data.returnHub) < 1) { message('The selected return hub has no parking capacity.'); return; }
  if (a.kind === 'status' && data.returnHub && (state.hubSettings[data.returnHub]?.status === 'Suspended' || state.hubSettings[data.returnHub]?.service === 'Restrict parking')) { message('The selected return hub is not accepting vehicle returns.'); return; }
  if (a.kind === 'extension') { const r = state.reservations.find(x => x.id === a.id), start = new Date(r.pickupAt), newEnd = new Date(start.getTime() + (Number(r.hours || 1) + Number(data.hours)) * 3600000); if (state.reservations.some(x => x.id !== a.id && x.name === r.name && x.pickupAt && ['Confirmed', 'Picked up'].includes(x.status) && intervalOverlaps(start, newEnd, x.pickupAt, new Date(new Date(x.pickupAt).getTime() + Number(x.hours || 1) * 3600000)))) { message('The extension conflicts with another confirmed booking.'); return; } }
  if (a.kind === 'charge') {
    const compatible = data.vehicle.includes('CCS capable') ? 'CCS' : 'Type 2';
    if (data.connector !== compatible) { message(`${data.vehicle} is not compatible with ${data.connector}.`); return; }
    if (!chargingPoints[data.hub]?.[data.connector] || state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict charging') { message(`No ${data.connector} point is available at ${data.hub}.`); return; }
    const start = new Date(data.when), end = new Date(start.getTime() + Number(data.duration) * 3600000);
    if (start < new Date() || (data.parking === 'yes' && freeParking(data.hub) < 1)) { message('Choose a future slot with parking capacity.'); return; }
    if (state.reservations.some(r => r.hub === data.hub && r.connector === data.connector && r.status === 'Confirmed' && r.chargingStart && intervalOverlaps(start, end, r.chargingStart, r.chargingEnd))) { message('That charger time slot is already reserved.'); return; }
    data.chargingEnd = end.toISOString();
  }
  if (a.kind === 'transfer') {
    if (data.from === data.to) { message('Choose different source and destination hubs.'); return; }
    const stock = { 'HCMUT Main Campus': 12, 'Metro Suoi Tien': 8, 'VNU Central Library': 17 }, capacity = { 'HCMUT Main Campus': 9, 'Metro Suoi Tien': 14, 'VNU Central Library': 3 };
    if (Number(data.count) > stock[data.from] || Number(data.count) > capacity[data.to]) { message('Transfer exceeds source vehicles or destination capacity.'); return; }
  }
  closeModal();
  switch (a.kind || a) {
    case 'reserve': state.reservations.unshift({ id: Date.now(), name: a.name, type: 'Vehicle rental · demo', hub: data.hub, returnHub: data.returnHub, returnParkingHub: data.returnHub, when: `${data.pickupAt} · ${data.hours} hour(s)`, pickupAt: data.pickupAt, hours: data.hours, status: 'Confirmed', rate: a.price }); notify(`Reservation confirmed: ${a.name} at ${data.hub}.`); message(`Reserved ${a.name} · ${data.hub} → ${data.returnHub} · estimated ₫${a.price * Number(data.hours)}k`); showPage('reservations'); break;
    case 'cancel': state.reservations = state.reservations.map(r => r.id === a.id ? { ...r, status: 'Cancelled' } : r); notify('A reservation was cancelled and its resource released.'); message('Reservation cancelled.'); break;
    case 'status': state.reservations = state.reservations.map(r => r.id === a.id ? { ...r, status: a.status, ...(data.returnHub ? { returnHub: data.returnHub, returnParkingHub: data.returnHub, finalCharge: (r.rate || 25) * Number(r.hours || 1) } : {}) } : r); notify(`Vehicle reservation ${a.status.toLowerCase()}.`); message(`Vehicle ${a.status.toLowerCase()}.`); break;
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
mountRolePages(); const departure = document.querySelector('#journey input[type="datetime-local"]'); const departureTime = new Date(Date.now() + 60 * 60_000); departure.value = new Date(departureTime.getTime() - departureTime.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); renderRole(); renderViewMode(); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderParkingAvailability(); renderActiveSession(); renderFreshness(); renderNetwork(); renderStatistics(); setInterval(renderFreshness, 60_000); setInterval(() => { const expired = MobilityDomain.expireReservations(state.reservations); if (!expired) return; notify(`${expired} unclaimed vehicle reservation(s) expired; resources were released.`); message('Expired reservations released.'); save(); renderReservations(); renderParkingAvailability(); }, 60_000); showPage(state.role === 'User' ? 'overview' : 'network');

})();
