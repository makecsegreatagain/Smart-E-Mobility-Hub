import { apiRequest } from './core/api-client.mjs';
import { createRouter } from './core/router.mjs';
import { initializeViewMode } from './core/view-mode.mjs';
import { initializeAuth } from './features/auth.mjs';
import { createAddressSearch } from './features/address-search.mjs';
import { initializeAddressFlows } from './features/address-flow.mjs';
import { initializeSimulation } from './features/simulation.mjs';
import { initializeUserActions } from './features/user-actions.mjs';
import { createRenderers } from './features/renderers.mjs';

(async function init() {
const pages = { overview: 'Overview', find: 'Find a vehicle', journey: 'Plan a journey', charging: 'Charging', reservations: 'My reservations', hubs: 'Mobility hubs', parking: 'Reserve parking', notifications: 'Notifications', reports: 'My incident reports', account: 'My account', network: 'Network monitor', alerts: 'Alerts & incidents', statistics: 'Usage statistics', hubadmin: 'Hub & service management', transfers: 'Vehicle transfers', schedule: 'Smart charging schedule', tariffs: 'Tariff settings', notices: 'Service notices', sessions: 'Charging operations', simulation: 'What-if simulation' };
const userPages = ['overview', 'find', 'journey', 'charging', 'reservations', 'hubs', 'parking', 'notifications', 'reports', 'account'];
const operatorPages = ['network', 'alerts', 'statistics', 'hubadmin', 'transfers', 'schedule', 'tariffs', 'notices', 'sessions', 'simulation', 'account'];
const hubLocations = MobilityDomain.demoHubs;
const toast = document.getElementById('toast'), back = document.getElementById('modalback');
let timer, action, previousFocus, hubMap, journeyMap, journeyOverlays, addressFlow;
const seed = { reservations: [], incidents: [], resolved: [], alerts: [] };
const currentAccount = await initializeAuth({ apiRequest, document, location: window.location, readFormValues: form => Object.fromEntries(new FormData(form)), onError: message });
let backendState = null;
if (currentAccount) try { backendState = await apiRequest('/api/state'); } catch {}
let state;
try { state = { ...seed, ...(backendState || JSON.parse(localStorage.getItem(`emotion-demo-${currentAccount?.id || 'local'}`) || '{}')) }; } catch { state = seed; }

// shortcut: legacy sample bookings get a session date; persist real event timestamps when real history is connected.
state.reservations.forEach(r => { r.createdAt ||= new Date().toISOString(); });
state.role = currentAccount?.role || 'User'; state.notices ||= []; state.notifications ||= []; state.noticeReads ||= {}; state.alerts ||= []; state.hubSettings ||= {};
state.notifications.forEach((n, index) => { n.id ||= `saved-${index}`; n.title ||= n.text?.slice(0, 80) || 'Service update'; n.body ||= n.text || n.title; });

state.hubs = MobilityDomain.mergeHubs(state.hubs, hubLocations);
state.transfers ||= [];
state.chargingSessions ||= [];
state.chargingSessions.forEach(s => { s.chargerStatus ||= s.status === 'Charging' ? 'Charging' : s.status === 'Interrupted' ? 'Out of service' : 'Available'; });
state.chargingSchedule ||= [];
state.lastUpdated ||= new Date().toISOString();
const addressSearch = createAddressSearch({ getHubs: () => state.hubs, estimateRoute: MobilityDomain.estimateRoute });
state.incidents.forEach(i => { if (!state.alerts.some(a => String(a.id) === `incident-${i.id}`)) state.alerts.unshift({ id: `incident-${i.id}`, title: i.title, detail: i.detail, hub: i.hub, priority: i.priority || 'Medium', status: i.status === 'Resolved' ? 'Resolved' : 'Open', outcome: i.outcome || '' }); });
let saveQueue = Promise.resolve(), saveRevision = 0, savedRevision = 0;
if (MobilityDomain.expireReservations(state.reservations)) {
  notify('An unclaimed vehicle reservation expired and its resources were released.');
  save();
}
function save() { const revision = ++saveRevision; state.lastUpdated = new Date().toISOString(); state.reservations.forEach(r => { r.createdAt ||= state.lastUpdated; }); const snapshot = JSON.stringify(state); try { localStorage.setItem(`emotion-demo-${currentAccount?.id || 'local'}`, snapshot); } catch { message('Could not save demo data in this browser.'); } if (location.protocol !== 'file:') saveQueue = saveQueue.then(() => apiRequest('/api/state', { method: 'PUT', body: snapshot })).then(() => { savedRevision = revision; }).catch(() => message('Could not save demo data to the local server.')); renderFreshness(); if (document.getElementById('networkHubRows')) renderNetwork(); if (document.querySelector('#statistics .stats')) renderStatistics(); }
async function syncSharedState() { if (!currentAccount || savedRevision !== saveRevision) return false; const remote = await apiRequest('/api/state'); if (!remote) return false; const fields = ['hubs', 'hubSettings', 'transfers', 'chargingSessions', 'chargingSchedule', 'tariffs', 'notices', 'alerts', 'incidents', 'reservations', 'notifications', 'noticeReads', 'profile', 'lastUpdated']; if (!fields.some(key => key in remote && JSON.stringify(state[key]) !== JSON.stringify(remote[key]))) return true; fields.forEach(key => { if (key in remote) state[key] = remote[key]; }); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderParkingAvailability(); renderChargingPoints(); renderNetwork(); renderStatistics(); renderFreshness(); renderRole(); return true; }
function renderFreshness() { const time = new Date(state.lastUpdated), stale = Date.now() - time > 5 * 60_000, label = `${stale ? 'Stale demo snapshot' : 'Demo snapshot updated'} · ${time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; document.querySelectorAll('#snapshotTime, #networkFreshness').forEach(el => { el.textContent = label; el.classList.toggle('warn', stale); }); }
function message(text) { toast.textContent = text; toast.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => toast.classList.remove('show'), 2600); }
function currentTariff(key, fallback) { return state.tariffs?.effective && state.tariffs.effective > new Date().toISOString().slice(0, 10) ? fallback : Number(state.tariffs?.[key] ?? fallback); }
function notify(text) { if (state.role === 'Operator') return; state.notifications.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: text.slice(0, 80), body: text, text, when: new Date().toLocaleString(), read: false }); if (document.getElementById('notifications')) renderNotifications(); }
function initHubMap() {
  const element = document.getElementById('hubMap');
  if (!element || !window.L || hubMap) return;
  hubMap = L.map(element, { scrollWheelZoom: false, zoomControl: false, minZoom: window.innerWidth < 720 ? 11 : 12 });
  L.control.zoom({ position: 'topright' }).addTo(hubMap);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(hubMap);
  state.hubs.filter(hub => Number.isFinite(hub.lat) && Number.isFinite(hub.lon)).forEach(hub => {
    const marker = L.marker([hub.lat, hub.lon]).addTo(hubMap).bindPopup(() => renderHubPopup(hub), { direction: 'top', maxWidth: 280, maxHeight: 240, autoPanPadding: [20, 64] });
    marker.on('popupopen', event => event.popup.getElement().querySelector('[data-view-hub]')?.addEventListener('click', () => addressFlow.selectHub(hub.name)));
  });
  element.setAttribute('aria-label', `Map of ${state.hubs.length} simulated mobility hubs in Ho Chi Minh City`);
  hubMap.fitBounds(state.hubs.filter(hub => Number.isFinite(hub.lat) && Number.isFinite(hub.lon)).map(hub => [hub.lat, hub.lon]), { padding: [28, 28] });
}
function renderHubPopup(hub) {
  const saved = state.hubSettings[hub.name] || {}, chargers = saved.chargerTypes || {}, availableChargers = (Number(chargers['Type 2']) || 0) + (Number(chargers.CCS) || 0), status = saved.resourceReported ? saved.status || 'Open' : 'Not reported';
  return `<div class="hub-popup"><b>${esc(hub.name)}</b><br><small>${esc(hub.location)}</small><div style="margin:8px 0;line-height:1.8">Status: ${esc(status)}<br>Vehicles: ${Number(saved.availableVehicles) || 0} / ${hub.vehicles}<br>Vehicle types: Xe máy điện · Xe đạp điện trợ lực<br>Parking free: ${freeParking(hub.name)} / ${hub.parking}<br>Chargers: ${availableChargers} / ${hub.chargers}</div><button class="link" data-view-hub="${esc(hub.name)}">View vehicles →</button></div>`;
}
function initJourneyMap() {
  const element = document.getElementById('journeyMap');
  if (!element || !window.L || journeyMap) return;
  journeyMap = L.map(element, { scrollWheelZoom: false }).setView([10.7769, 106.7009], 12);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(journeyMap);
  journeyOverlays = L.layerGroup().addTo(journeyMap);
}
const { showPage } = createRouter({ pages, userPages, operatorPages, getRole: () => state.role, document, window, onPageEnter: {
  hubs: () => { initHubMap(); requestAnimationFrame(() => hubMap?.invalidateSize()); },
  journey: () => { initJourneyMap(); requestAnimationFrame(() => journeyMap?.invalidateSize()); }
} });
function renderRole() {
  document.querySelector('[data-role="User"]').hidden = state.role !== 'User';
  document.querySelector('[data-role="Operator"]').hidden = state.role !== 'Operator';
  const label = document.querySelector('.account small'); if (label) label.textContent = state.role === 'User' ? 'Mobility user' : 'System operator';
  const displayName = state.profile?.name || currentAccount?.email?.split('@')[0] || 'Signed out', name = document.querySelector('.account b');
  if (name) name.textContent = displayName;
  document.querySelectorAll('.avatar').forEach(avatar => { avatar.textContent = displayName.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || '—'; });
  const quick = state.role === 'User' ? [['overview', '⌂', 'Home'], ['hubs', '⌖', 'Hubs'], ['reservations', '▤', 'Bookings'], ['account', '◉', 'Account']] : [['network', '◫', 'Network'], ['alerts', '♧', 'Alerts'], ['schedule', 'ϟ', 'Schedule'], ['sessions', '⚡', 'Sessions']];
  document.querySelectorAll('.mobile-nav button[data-page]').forEach((button, index) => { const [page, icon, text] = quick[index]; button.dataset.page = page; button.querySelector('.ico').textContent = icon; button.lastElementChild.textContent = text; });
  const accountEmail = document.querySelector('#accountForm [name="email"]'), accountRole = document.getElementById('accountRole');
  if (accountEmail) accountEmail.value = currentAccount?.email || '';
  if (accountRole) accountRole.textContent = currentAccount?.role || state.role;
  const accountName = document.querySelector('#accountForm [name="name"]');
  if (accountName) accountName.value = state.profile?.name || currentAccount?.email?.split('@')[0] || '';
  const greetingName = document.getElementById('greetingName');
  if (greetingName) greetingName.textContent = state.profile?.name || currentAccount?.email?.split('@')[0] || 'there';
  for (const key of ['phone', 'preference']) { const field = document.querySelector(`#accountForm [name="${key}"]`); if (field && state.profile?.[key]) field.value = state.profile[key]; }
  if (state.tariffs) for (const [key, value] of Object.entries(state.tariffs)) { const field = document.querySelector(`#tariffForm [name="${key}"]`); if (field) field.value = value; }
}
async function mountRolePages() {
  const content = document.querySelector('.content');
  const response = await fetch('/ui/role-pages.html');
  if (!response.ok) throw new Error('Role pages could not be loaded.');
  content.insertAdjacentHTML('beforeend', await response.text());
}
function modal(title, text, kind, fields = '') {
  previousFocus = document.activeElement;
  action = kind; document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalText').textContent = text; document.getElementById('modalFields').innerHTML = fields;
  document.getElementById('modalOk').textContent = kind === 'info' ? 'Close' : kind === 'pay' ? 'I have paid' : 'Confirm';
  back.classList.add('open'); document.getElementById('modalOk').focus();
}
function closeModal() { back.classList.remove('open'); action = null; previousFocus?.focus(); }
function esc(value) { return String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function chargerCount(hub, connector) { return Number(state.hubSettings[hub]?.chargerTypes?.[connector]) || 0; }
function reservedChargingSlots(chargers) {
  return state.reservations.filter(r => r.status === 'Confirmed' && r.connector && r.chargingStart && r.chargingEnd)
    .flatMap(r => chargers.filter(c => c.connector === r.connector).map(c => {
      const time = value => { const d = new Date(value); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
      return { charger: c.id, start: time(r.chargingStart), end: time(r.chargingEnd) };
    }));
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
function filterVehicles(selectedHub = addressFlow?.selectedVehicleHub() || '') {
  const search = document.querySelector('#find .filters .search'); if (!search) return;
  const q = search.value.toLowerCase(), type = document.querySelector('#find .filters select').value;
  document.querySelectorAll('.vehicle').forEach(card => { card.hidden = (!!q && !card.innerText.toLowerCase().includes(q)) || (selectedHub && card.dataset.hub !== selectedHub) || (type !== 'All vehicle types' && card.dataset.type !== type); });
}
function hubOptions(selected = '') { return state.hubs.map(h => `<option value="${esc(h.name)}" ${h.name === selected ? 'selected' : ''}>${esc(h.name)}</option>`).join(''); }
function availableChargingSlots(hub, connector) {
  const capacity = chargerCount(hub, connector), start = new Date();
  start.setMinutes(0, 0, 0); start.setHours(start.getHours() + 1);
  if (!capacity || state.hubSettings[hub]?.status === 'Suspended' || state.hubSettings[hub]?.service === 'Restrict charging') return [];
  return Array.from({ length: 12 }, (_, i) => new Date(start.getTime() + i * 3600000)).filter(slot => {
    const end = new Date(slot.getTime() + 3600000), booked = state.reservations.filter(r => r.hub === hub && r.connector === connector && r.status === 'Confirmed' && r.chargingStart && intervalOverlaps(slot, end, r.chargingStart, r.chargingEnd)).length;
    return booked < capacity;
  });
}
addressFlow = initializeAddressFlows({ document, window, state, addressSearch, domain: MobilityDomain, esc, freeParking, chargerCount, availableChargingSlots, showPage, filterVehicles, message, initJourneyMap, getJourneyMap: () => journeyMap, getJourneyOverlays: () => journeyOverlays });
initializeSimulation({ document, state, domain: MobilityDomain, networkSnapshot: () => state.hubs.map(hub => ({ ...hub, ...(state.hubSettings[hub.name] || {}) })) });
const { renderReservations, renderVehicleAvailability, renderIncidents, renderTransfers, renderChargingSessions, renderChargingSchedule, renderNotices, renderUserReports, renderNotifications, renderHubSettings, renderOverview, renderStatistics, renderNetwork, renderHubDiscovery } = createRenderers({ state, MobilityDomain, esc, freeParking, currentTariff, filterVehicles: () => filterVehicles(), document });
const userActions = initializeUserActions({ document, state, domain: MobilityDomain, apiRequest, modal, closeModal, setAction: value => { action = value; }, message, save, getSaveQueue: () => saveQueue, notify, renderReservations, renderNotifications, showPage, currentTariff, freeParking, chargerCount, intervalOverlaps, hubOptions });
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'refresh') { b.disabled = true; try { await saveQueue; if (savedRevision !== saveRevision) throw new Error('Pending changes could not be saved.'); await syncSharedState(); message('Latest shared data refreshed.'); } catch (error) { message(error.message); } finally { b.disabled = false; } return; }
  if (b.id === 'reportIncident' || b.dataset.ui === 'report') { modal('Report an incident', 'Describe the issue and its location.', 'incident', `<form id="modalForm"><label>ISSUE<input name="title" required maxlength="80" placeholder="e.g. Damaged vehicle"></label><label>HUB<select name="hub">${hubOptions()}</select></label><label>DETAILS<textarea name="detail" required maxlength="240" rows="3" placeholder="What happened?"></textarea></label></form>`); return; }
  if (b.dataset.resolve !== undefined) {
    const id = b.dataset.resolve, incident = id.startsWith('incident-') ? state.incidents.find(i => String(i.id) === id.slice(9)) : null;
    const item = incident || state.alerts.find(a => String(a.id) === id);
    modal('Review incident', 'Classify the incident, update its status, and record the outcome.', 'update-alert', `<form id="modalForm"><label>PRIORITY<select name="priority"><option ${item.priority === 'High' ? 'selected' : ''}>High</option><option ${item.priority === 'Medium' ? 'selected' : ''}>Medium</option><option ${item.priority === 'Low' ? 'selected' : ''}>Low</option></select></label><label>STATUS<select name="status"><option>In progress</option><option>Resolved</option></select></label><label>RESOLUTION / OUTCOME<textarea name="outcome" required maxlength="240" rows="3" placeholder="Describe the action taken"></textarea></label></form>`);
    action = { kind: 'update-alert', id }; return;
  }
  if (b.dataset.ui === 'transfer') { const options = hubOptions(); modal('Propose vehicle transfer', 'Check reported stock and destination capacity before submitting.', 'transfer', `<form id="modalForm"><label>FROM HUB<select name="from">${options}</select></label><label>TO HUB<select name="to">${options}</select></label><label>VEHICLE COUNT<input name="count" type="number" min="1" max="20" value="3" required></label></form>`); return; }
  if (b.dataset.ui === 'new-notice') { modal('Create service notice', 'Choose who should receive this notice.', 'notice', `<form id="modalForm"><label>NOTICE<input name="title" maxlength="100" required placeholder="Service update"></label><label>TARGET<select name="target"><option>All users</option>${state.hubs.map(h => `<option>${esc(h.name)} users</option>`).join('')}</select></label><label>MESSAGE<textarea name="message" maxlength="300" required rows="3"></textarea></label></form>`); return; }
  if (b.dataset.ui === 'add-hub') { modal('Add mobility hub', 'Enter a hub name and location for the network.', 'add-hub', '<form id="modalForm"><label>HUB NAME<input name="name" maxlength="80" required></label><label>LOCATION<input name="location" maxlength="120" required></label></form>'); return; }
  if (b.dataset.ui === 'edit-hub') { const hub = state.hubs.find(h => h.name === b.dataset.hub); if (!hub) return; modal('Edit mobility hub', 'Update the hub location.', 'edit-hub', `<form id="modalForm"><label>HUB NAME<input value="${esc(hub.name)}" readonly></label><label>LOCATION<input name="location" value="${esc(hub.location)}" maxlength="120" required></label></form>`); action = { kind: 'edit-hub', name: hub.name }; return; }
  if (b.dataset.ui === 'approve-transfer' || b.dataset.ui === 'reject-transfer') { const t = state.transfers.find(x => String(x.id) === b.dataset.id), accepted = b.dataset.ui === 'approve-transfer'; if (!t) return; if (accepted) { const from = state.hubSettings[t.from], to = state.hubSettings[t.to], destination = state.hubs.find(h => h.name === t.to); if (!from?.resourceReported || !to?.resourceReported || from.availableVehicles < t.count || destination.vehicles - to.availableVehicles < t.count) { message('Transfer exceeds reported source stock or destination capacity.'); return; } from.availableVehicles -= t.count; to.availableVehicles += t.count; } t.status = accepted ? 'Approved' : 'Rejected'; t.decidedAt = new Date().toLocaleString(); renderTransfers(); renderHubSettings(); renderNetwork(); renderHubDiscovery(); notify(`Vehicle transfer ${accepted ? 'approved' : 'rejected'}: ${t.from} → ${t.to}.`); save(); message(`Transfer ${accepted ? 'approved' : 'rejected'}.`); return; }
  if (b.dataset.ui === 'edit-notice') { const n = state.notices[Number(b.dataset.id)]; modal('Update service notice', 'Edit the published notice.', 'edit-notice', `<form id="modalForm"><label>NOTICE<input name="title" required maxlength="100" value="${esc(n.title)}"></label><label>TARGET<select name="target">${[n.target, 'All users', ...state.hubs.map(h => `${h.name} users`)].filter((value, index, list) => list.indexOf(value) === index).map(value => `<option>${esc(value)}</option>`).join('')}</select></label><label>MESSAGE<textarea name="message" required maxlength="300" rows="3">${esc(n.message)}</textarea></label></form>`); action = { kind: 'edit-notice', id: Number(b.dataset.id) }; return; }
  if (b.dataset.ui === 'withdraw-notice') { if (b.dataset.id !== undefined) { const notice = state.notices[Number(b.dataset.id)]; notice.status = 'Withdrawn'; notify(`Service notice withdrawn: ${notice.title}.`); save(); renderNotices(); } else { b.closest('tr').cells[2].innerHTML = '<span class="badge warn">Withdrawn</span>'; b.remove(); notify('A service notice was withdrawn.'); } message('Notice withdrawn.'); return; }
  if (b.dataset.ui === 'read-notifications') { state.notifications = state.notifications.map(n => ({ ...n, read: true })); MobilityDomain.noticesForUser(state.notices, state.reservations).forEach(n => { state.noticeReads[n.id] = n.updated || true; }); save(); renderNotifications(); message('Notifications marked as read.'); return; }
  if (b.dataset.ui === 'allocate') { const chargers = [{ id: 'CP-08', connector: 'Type 2' }, { id: 'CP-11', connector: 'Type 2' }, { id: 'CP-03', connector: 'CCS' }], requests = state.chargingSchedule.map(s => { const [start, end] = s.slot.split('–'); return { ...s, connector: s.charger.split(' · ').pop(), start, end }; }), allocated = MobilityDomain.allocateChargingSlots(requests, chargers, reservedChargingSlots(chargers)); allocated.forEach(a => { const item = state.chargingSchedule.find(s => s.id === a.id); item.charger = `${a.charger} · ${a.connector}`; }); renderChargingSchedule(); save(); notify(`Charging schedule allocated: ${allocated.length}/${requests.length} compatible sessions.`); message(`${allocated.length} sessions assigned without charger/time conflicts.`); return; }
  if (b.dataset.ui === 'adjust-slot') { const item = state.chargingSchedule.find(s => s.id === b.dataset.id); if (!item) return; const [chargerId, connector] = item.charger.split(' · '), slot = MobilityDomain.findChargingSlot(item, ['12:00–13:00', '13:00–14:00', '15:00–16:00'], state.chargingSchedule, reservedChargingSlots([{ id: chargerId, connector }])); if (!slot) { message('No conflict-free slot is available on this charger.'); return; } item.slot = slot; renderChargingSchedule(); save(); notify(`Charging slot adjusted for ${item.vehicle}.`); message(`Slot moved to ${slot}.`); return; }
  if (b.dataset.ui === 'interrupt-session') { const s = state.chargingSessions.find(x => x.id === b.dataset.id); if (!s) return; modal('Interrupt charging session?', 'Record the charging point condition after the interruption.', 'interrupt-session', '<form id="modalForm"><label>CHARGING POINT STATUS<select name="chargerStatus"><option>Out of service</option><option>Available</option></select></label></form>'); action = { kind: 'interrupt-session', id: s.id }; return; }
  if (b.dataset.ui === 'start-session' || b.dataset.ui === 'stop-session') { const s = state.chargingSessions.find(x => x.id === b.dataset.id); if (!s) return; try { Object.assign(s, MobilityDomain.transitionChargingSession(s, b.dataset.ui === 'start-session' ? 'start' : 'stop')); } catch (error) { message(error.message); return; } if (b.dataset.ui === 'start-session') s.energy = '0.0 kWh'; renderChargingSessions(); save(); notify(`${s.id} ${s.status.toLowerCase()}.`); message(`Session ${s.status.toLowerCase()}.`); return; }
});
document.addEventListener('input', e => {
  if (e.target.matches('#find .filters .search')) filterVehicles();
  if (e.target.matches('[data-hub-search]')) renderHubDiscovery();
});
document.addEventListener('change', e => {
  if (e.target.matches('#find .filters select')) filterVehicles();
  if (e.target.matches('#hubServiceFilter')) renderHubDiscovery();
  if (e.target.matches('#statistics select')) { renderStatistics(); }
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
  if (form.id === 'modalForm') { e.preventDefault(); document.getElementById('modalOk').click(); return; } if (!['accountForm', 'tariffForm'].includes(form.id)) return;
  e.preventDefault(); if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'accountForm') {
    delete data.email; state.profile = data; save(); document.querySelector('.account b').textContent = data.name; message('Profile updated.');
  } else {
    state.tariffs = data; save(); message('Prototype tariffs saved with the selected effective date.');
  }
});
document.getElementById('modalCancel').onclick = closeModal;
back.onclick = e => { if (e.target === back) closeModal(); };
document.addEventListener('keydown', e => { if (!back.classList.contains('open')) return; if (e.key === 'Escape') closeModal(); if (e.key === 'Tab') { const focusable = [...back.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')]; const first = focusable[0], last = focusable.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } });
document.getElementById('modalOk').onclick = async () => {
  const form = document.getElementById('modalForm'); if (form && !form.reportValidity()) return;
  const data = form ? Object.fromEntries(new FormData(form)) : {}, a = action; if (!a) return;
  if (await userActions.confirm(a, data)) return;
  if (a === 'info') { closeModal(); return; }
  if (a.kind === 'transfer') {
    if (data.from === data.to) { message('Choose different source and destination hubs.'); return; }
    const count = Number(data.count), source = state.hubSettings[data.from], target = state.hubSettings[data.to], destination = state.hubs.find(h => h.name === data.to);
    if (!Number.isInteger(count) || count < 1 || !source?.resourceReported || !target?.resourceReported || count > source.availableVehicles || count > destination.vehicles - target.availableVehicles) { message('Transfer exceeds reported source stock or destination capacity.'); return; }
  }
  closeModal();
  switch (a.kind || a) {
    case 'incident': { const id = Date.now(); state.incidents.unshift({ id, title: data.title, detail: data.detail, hub: data.hub, priority: 'Medium', status: 'Submitted', outcome: 'Awaiting operator review' }); state.alerts.unshift({ id: `incident-${id}`, title: data.title, detail: data.detail, hub: data.hub, priority: 'Medium', status: 'Open', outcome: '' }); notify(`Incident report received: ${data.title}.`); message('Incident report submitted.'); break; }
    case 'update-alert': { const incidentId = a.id.startsWith('incident-') ? a.id.slice(9) : null, record = incidentId ? state.incidents.find(i => String(i.id) === incidentId) : state.alerts.find(i => String(i.id) === a.id); if (record) Object.assign(record, { priority: data.priority, status: data.status, outcome: data.outcome }); const alert = state.alerts.find(i => String(i.id) === a.id); if (alert && incidentId) Object.assign(alert, { priority: data.priority, status: data.status, outcome: data.outcome }); if (data.status === 'Resolved') { notify(`Incident resolved: ${record?.title || 'Network alert'}. ${data.outcome}`); state.reservations.filter(r => r.hub === record?.hub && r.status === 'Confirmed').forEach(r => { r.incidentUpdate = record.title; notify(`Update for reservation #${r.id} at ${r.hub}: ${record.title} resolved.`); }); } message(`Incident updated: ${data.status.toLowerCase()}.`); break; }
    case 'extension': state.reservations = state.reservations.map(r => r.id === a.id ? { ...r, hours: Number(r.hours || 1) + Number(data.hours), when: `${r.when} + ${data.hours}h` } : r); notify(`Rental extended by ${data.hours} hour(s).`); message(`Rental extension confirmed · estimated ₫${(state.reservations.find(r => r.id === a.id).rate || 25) * Number(data.hours)}k.`); break;
    case 'transfer': state.transfers.unshift({ id: Date.now(), count: Number(data.count), from: data.from, to: data.to, status: 'Pending' }); renderTransfers(); message('Transfer proposal submitted.'); break;
    case 'notice': state.notices.unshift({ id: Date.now(), title: data.title, target: data.target, message: data.message, status: 'Published', updated: new Date().toLocaleString() }); notify(`Service notice: ${data.title} · ${data.target}.`); message('Service notice published.'); break;
    case 'edit-notice': state.notices[a.id] = { ...state.notices[a.id], title: data.title, target: data.target, message: data.message, updated: new Date().toLocaleString() }; notify(`Service notice updated: ${data.title}.`); message('Service notice updated.'); break;
    case 'add-hub': if (state.hubs.some(h => h.name.toLowerCase() === data.name.trim().toLowerCase())) { message('A hub with that name already exists.'); return; } state.hubs.push({ name: data.name.trim(), location: data.location.trim(), vehicles: 0, parking: 0, chargers: 0 }); renderHubSettings(); message('Hub added to this demo view.'); break;
    case 'edit-hub': { const hub = state.hubs.find(h => h.name === a.name); if (hub) hub.location = data.location.trim(); renderHubSettings(); message('Hub location updated.'); break; }
    case 'end': state.sessionStatus = 'Completed'; message('Charging session ended.'); notify('Charging session ended.'); renderActiveSession(); break;
    case 'interrupt-session': { const s = state.chargingSessions.find(x => x.id === a.id); if (!s) break; try { Object.assign(s, MobilityDomain.transitionChargingSession(s, 'interrupt', data.chargerStatus)); } catch (error) { message(error.message); return; } renderChargingSessions(); notify(`${s.id} interrupted; charging point is ${s.chargerStatus.toLowerCase()}.`); message(`Session interrupted · point ${s.chargerStatus.toLowerCase()}.`); break; }
  }
  save(); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications();
};
await mountRolePages(); addressFlow.populateCampusPicker(); document.querySelector('#parkingForm select[name=hub]').innerHTML = hubOptions('HCMUT Main Campus'); document.getElementById('simulationHub').innerHTML = hubOptions('VNU Central Library'); document.getElementById('scenarioVehicles').value = state.hubSettings['VNU Central Library']?.availableVehicles || 0; const statsHub = document.querySelector('#statistics .panelhead select'); statsHub.innerHTML = `<option>All hubs</option>${state.hubs.map(h => `<option>${esc(h.name)}</option>`).join('')}`; const departure = document.querySelector('#journey input[type="datetime-local"]'); const departureTime = new Date(Date.now() + 60 * 60_000); departure.value = new Date(departureTime.getTime() - departureTime.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); renderRole(); initializeViewMode({ document, window, onChange: () => { if (hubMap) requestAnimationFrame(() => hubMap.invalidateSize()); } }); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderParkingAvailability(); renderActiveSession(); renderHubDiscovery(); renderFreshness(); renderNetwork(); renderStatistics(); setInterval(renderFreshness, 60_000); setInterval(() => { if (document.visibilityState === 'visible') syncSharedState().catch(() => {}); }, 3000); setInterval(() => { const expiring = state.reservations.filter(r => r.status === 'Confirmed' && r.pickupAt && Date.now() > new Date(r.pickupAt).getTime() + 15 * 60000), expired = MobilityDomain.expireReservations(state.reservations); if (!expired) return; expiring.filter(r => r.type.startsWith('Vehicle')).forEach(r => { state.hubSettings[r.hub] ||= {}; const hub = state.hubs.find(h => h.name === r.hub); if (hub) state.hubSettings[r.hub].availableVehicles = Math.min(hub.vehicles, (state.hubSettings[r.hub].availableVehicles || 0) + 1); }); notify(`${expired} unclaimed vehicle reservation(s) expired; resources were released.`); message('Expired reservations released.'); save(); renderReservations(); renderParkingAvailability(); renderHubSettings(); }, 60_000); showPage(state.role === 'User' ? 'overview' : 'network');

})();
