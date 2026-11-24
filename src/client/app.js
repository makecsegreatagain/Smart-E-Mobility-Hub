import { apiRequest } from './core/api-client.mjs';
import { createRouter } from './core/router.mjs';
import { initializeViewMode } from './core/view-mode.mjs';
import { initializeAuth } from './features/auth.mjs';
import { createAddressSearch } from './features/address-search.mjs';
import { initializeAddressFlows } from './features/address-flow.mjs';
import { initializeSimulation } from './features/simulation.mjs';
import { initializeUserActions } from './features/user-actions.mjs';
import { initializeOperatorActions } from './features/operator-actions.mjs';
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

state.role = currentAccount?.role || 'User'; state.notices ||= []; state.notifications ||= []; state.noticeReads ||= {}; state.alerts ||= []; state.hubSettings ||= {};
state.notifications.forEach((n, index) => { n.id ||= `saved-${index}`; n.title ||= n.text?.slice(0, 80) || 'Service update'; n.body ||= n.text || n.title; });

state.hubs = MobilityDomain.mergeHubs(state.hubs, hubLocations);
state.transfers ||= [];
state.chargingSessions ||= [];
state.chargingSessions.forEach(s => { s.chargerStatus ||= s.status === 'Charging' ? 'Charging' : s.status === 'Interrupted' ? 'Out of service' : 'Available'; });
state.chargingSchedule ||= [];
state.lastUpdated ||= new Date().toISOString();
const addressSearch = createAddressSearch({ getHubs: () => state.hubs, estimateRoute: MobilityDomain.estimateRoute, isCampusPoint: MobilityDomain.isCampusPoint });
state.incidents.forEach(i => { if (!state.alerts.some(a => String(a.id) === `incident-${i.id}`)) state.alerts.unshift({ id: `incident-${i.id}`, title: i.title, detail: i.detail, hub: i.hub, priority: i.priority || 'Medium', status: i.status === 'Resolved' ? 'Resolved' : 'Open', outcome: i.outcome || '' }); });
let saveQueue = Promise.resolve(), saveRevision = 0, savedRevision = 0, syncing = false;
const sharedUpdates = currentAccount && typeof BroadcastChannel === 'function' ? new BroadcastChannel('mobility-state-updated') : null;
function save(...fields) {
  const revision = ++saveRevision;
  state.lastUpdated = new Date().toISOString();
  const storageKey = `emotion-demo-${currentAccount?.id || 'local'}`, snapshot = JSON.stringify(state);
  const operatorChanges = state.role === 'Operator' ? structuredClone(Object.fromEntries(fields.map(key => [key, state[key]]))) : null;
  try { localStorage.setItem(storageKey, snapshot); } catch { message('Could not save demo data in this browser.'); }
  if (location.protocol !== 'file:') saveQueue = saveQueue
    .then(() => apiRequest('/api/state', {
      method: 'PUT',
      body: operatorChanges ? JSON.stringify({ ...operatorChanges, sharedRevision: state.sharedRevision ?? 0 }) : snapshot
    }))
    .then(result => {
      if (operatorChanges && fields.some(key => !['profile', 'notifications', 'noticeReads'].includes(key))) state.sharedRevision = result.sharedRevision;
      savedRevision = revision;
      sharedUpdates?.postMessage('saved');
      return true;
    })
    .catch(async error => {
      if (revision === saveRevision) try {
        const remote = await apiRequest('/api/state');
        if (remote && revision === saveRevision) {
          for (const key of Object.keys(state)) if (!(key in remote)) delete state[key];
          Object.assign(state, remote);
          try { localStorage.setItem(storageKey, JSON.stringify(state)); } catch {}
          savedRevision = revision;
          renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderActiveSession(); renderHubDiscovery(); renderNetwork(); renderStatistics(); renderFreshness(); renderRole();
        }
      } catch {}
      message(`Could not save demo data to the local server: ${error.message}`);
      return false;
    });
  renderFreshness();
  if (document.getElementById('networkHubRows')) renderNetwork();
  if (document.querySelector('#statistics .stats')) renderStatistics();
  return location.protocol === 'file:' ? Promise.resolve(true) : saveQueue;
}
async function syncSharedState() {
  const revision = saveRevision;
  if (!currentAccount || syncing || savedRevision !== revision) return false;
  syncing = true;
  let remote;
  try { remote = await apiRequest('/api/state'); } finally { syncing = false; }
  if (!remote || revision !== saveRevision || savedRevision !== revision) return false;
  const fields = ['sharedRevision', 'hubs', 'hubSettings', 'vehicleLocations', 'transfers', 'chargingSessions', 'chargingSchedule', 'tariffs', 'notices', 'alerts', 'incidents', 'reservations', 'notifications', 'noticeReads', 'profile', 'lastUpdated'];
  const changed = fields.filter(key => key in remote && JSON.stringify(state[key]) !== JSON.stringify(remote[key]));
  const updates = MobilityDomain.operationalNotifications({ role: state.role, previousHubSettings: state.hubSettings, hubSettings: remote.hubSettings || state.hubSettings, previousIncidents: state.incidents, incidents: remote.incidents || state.incidents, reservations: remote.reservations || state.reservations, when: remote.lastUpdated || new Date().toISOString() });
  if (!changed.length && !updates.length) return true;
  changed.forEach(key => { state[key] = remote[key]; });
  let addedNotifications = false;
  for (const update of updates) if (!state.notifications.some(item => item.id === update.id)) { state.notifications.unshift(update); addedNotifications = true; }
  if (addedNotifications && !changed.includes('notifications')) changed.push('notifications');
  const has = (...keys) => keys.some(key => changed.includes(key));
  if (has('hubs', 'hubSettings', 'vehicleLocations')) { renderHubSettings(); renderNetwork(); renderParkingAvailability(); renderStatistics(); renderTransfers(); renderVehicleAvailability(); }
  if (has('transfers')) renderTransfers();
  if (has('chargingSessions')) { renderChargingSessions(); renderActiveSession(); }
  if (has('chargingSchedule')) renderChargingSchedule();
  if (has('reservations')) { renderReservations(); renderParkingAvailability(); renderActiveSession(); renderOverview(); renderStatistics(); renderNotifications(); }
  if (has('incidents', 'alerts')) { renderIncidents(); renderUserReports(); renderNetwork(); renderNotifications(); }
  if (has('notices', 'noticeReads', 'notifications')) { renderNotices(); renderNotifications(); renderOverview(); }
  if (has('tariffs')) renderVehicleAvailability();
  if (has('profile')) renderRole();
  if (has('lastUpdated')) renderFreshness();
  if (addedNotifications) save();
  return true;
}
function refreshVisibleState() {
  if (document.visibilityState === 'visible') syncSharedState().catch(() => {});
}
function renderFreshness() { const time = new Date(state.lastUpdated), stale = Date.now() - time > 5 * 60_000, label = `${stale ? 'Stale demo snapshot' : 'Demo snapshot updated'} · ${time.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`; document.querySelectorAll('#snapshotTime, #networkFreshness').forEach(el => { el.textContent = label; el.classList.toggle('warn', stale); }); }
function message(text) { toast.textContent = text; toast.classList.add('show'); clearTimeout(timer); timer = setTimeout(() => toast.classList.remove('show'), 2600); }
function currentTariff(key, fallback) { return state.tariffs?.effective && state.tariffs.effective > new Date().toISOString().slice(0, 10) ? fallback : Number(state.tariffs?.[key] ?? fallback); }
function notify(text, announce = true) {
  if (state.role === 'Operator') return;
  state.notifications.unshift({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, title: text.slice(0, 80), body: text, text, when: new Date().toLocaleString(), read: false });
  if (!announce) return;
  if (document.getElementById('notifications')) renderNotifications();
  message(text);
}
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
  element.setAttribute('aria-label', `Map of ${state.hubs.length} simulated mobility hubs on the VNU-HCM campus`);
  hubMap.fitBounds(state.hubs.filter(hub => Number.isFinite(hub.lat) && Number.isFinite(hub.lon)).map(hub => [hub.lat, hub.lon]), { padding: [28, 28] });
}
function renderHubPopup(hub) {
  const saved = state.hubSettings[hub.name] || {}, chargers = saved.chargerTypes || {}, availableChargers = (Number(chargers['Type 2']) || 0) + (Number(chargers.CCS) || 0), status = saved.resourceReported ? saved.status || 'Open' : 'Not reported';
  return `<div class="hub-popup"><b>${esc(hub.name)}</b><br><small>${esc(hub.location)}</small><div style="margin:8px 0;line-height:1.8">Status: ${esc(status)}<br>Vehicles: ${Number(saved.availableVehicles) || 0} / ${hub.vehicles}<br>Vehicle types: Electric motorcycle · Pedal-assist electric bicycle<br>Parking free: ${freeParking(hub.name)} / ${hub.parking}<br>Chargers: ${availableChargers} / ${hub.chargers}</div><button class="link" data-view-hub="${esc(hub.name)}">View vehicles →</button></div>`;
}
function initJourneyMap() {
  const element = document.getElementById('journeyMap');
  if (!element || !window.L || journeyMap) return;
  journeyMap = L.map(element, { scrollWheelZoom: false }).setView([10.875, 106.799], 14);
  L.tileLayer('https://tile.openstreetmap.de/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(journeyMap);
  journeyOverlays = L.layerGroup().addTo(journeyMap);
}
const { showPage } = createRouter({ pages, userPages, operatorPages, getRole: () => state.role, document, window, onPageEnter: {
  notifications: () => renderNotifications(),
  statistics: refreshVisibleState,
  hubs: () => { initHubMap(); requestAnimationFrame(() => hubMap?.invalidateSize()); },
  journey: () => { initJourneyMap(); requestAnimationFrame(() => journeyMap?.invalidateSize()); }
} });
function renderRole() {
  document.querySelectorAll('[data-role="User"]').forEach(element => { element.hidden = state.role !== 'User'; });
  document.querySelectorAll('[data-role="Operator"]').forEach(element => { element.hidden = state.role !== 'Operator'; });
  const label = document.querySelector('.account small'); if (label) label.textContent = state.role === 'User' ? 'Mobility user' : 'System operator';
  const accountName = state.profile?.name?.trim() || currentAccount?.email?.split('@')[0]?.trim() || '', displayName = accountName || 'Signed out', name = document.querySelector('.account b');
  if (name) name.textContent = displayName;
  document.querySelectorAll('.avatar').forEach(avatar => { avatar.textContent = displayName.split(/[\s._-]+/).filter(Boolean).slice(0, 2).map(part => part[0].toUpperCase()).join('') || '—'; });
  const quick = state.role === 'User' ? [['overview', '⌂', 'Home'], ['hubs', '⌖', 'Hubs'], ['reservations', '▤', 'Bookings'], ['account', '◉', 'Account']] : [['network', '◫', 'Network'], ['alerts', '♧', 'Alerts'], ['schedule', 'ϟ', 'Schedule'], ['sessions', '⚡', 'Sessions']];
  document.querySelectorAll('.mobile-nav button[data-page]').forEach((button, index) => { const [page, icon, text] = quick[index]; button.dataset.page = page; button.querySelector('.ico').textContent = icon; button.lastElementChild.textContent = text; });
  const accountEmail = document.querySelector('#accountForm [name="email"]'), accountRole = document.getElementById('accountRole');
  if (accountEmail) accountEmail.value = currentAccount?.email || '';
  if (accountRole) accountRole.textContent = currentAccount?.role || state.role;
  const accountNameField = document.querySelector('#accountForm [name="name"]');
  if (accountNameField) accountNameField.value = accountName;
  const greetingName = document.getElementById('greetingName');
  if (greetingName) greetingName.textContent = accountName || 'there';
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
function intervalOverlaps(start, end, otherStart, otherEnd) { return new Date(start) < new Date(otherEnd) && new Date(end) > new Date(otherStart); }
function freeParking(name) {
  const hub = state.hubs.find(h => h.name === name), settings = state.hubSettings[name], now = Date.now();
  if (!settings?.resourceReported || settings.status === 'Suspended' || settings.service === 'Restrict parking') return 0;
  const currentBookings = state.reservations.filter(r => r.hub === name && r.status === 'Confirmed' && (r.type.startsWith('Parking') || r.type.includes('+ parking')) && Date.parse(r.parkingStart || r.chargingStart) <= now && now < Date.parse(r.parkingEnd || r.chargingEnd)).length;
  return Math.max(0, Number(hub?.parking || 0) - (Number(settings.occupiedParking) || 0) - currentBookings);
}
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
  const session = [...(state.chargingSessions || [])].sort((a, b) => String(b.startedAt || b.estimatedCompletion || '').localeCompare(String(a.startedAt || a.estimatedCompletion || '')))[0];
  card.innerHTML = session ? `<div class="panelhead"><h3>Charging session</h3><span class="badge">${esc(session.status)}</span></div><p class="notice">${esc(session.vehicle)} · ${esc(session.hub)}<br>Estimated completion: ${session.estimatedCompletion ? esc(new Date(session.estimatedCompletion).toLocaleString()) : 'Not available'}<br>Energy: ${esc(session.energy || '0.0 kWh')}${session.finalCharge ? ` · Final charge: ₫${Number(session.finalCharge).toLocaleString()}` : ''}</p>` : '<div class="panelhead"><h3>Charging session</h3><span class="badge">No session</span></div><p class="notice">Reserve a charging slot to track its status here.</p>';
}
function filterVehicles(selectedHub = addressFlow?.selectedVehicleHub() || '') {
  const search = document.querySelector('#find .filters .search'); if (!search) return;
  const q = search.value.toLowerCase(), type = document.getElementById('vehicleTypeFilter').value, battery = Number(document.getElementById('minimumBattery').value), range = Math.max(Number(document.getElementById('minimumRange').value), addressFlow?.requiredJourneyRange() || 0);
  document.querySelectorAll('.vehicle').forEach(card => { card.hidden = (!!q && !card.innerText.toLowerCase().includes(q)) || (selectedHub && card.dataset.hub !== selectedHub) || (type !== 'All vehicle types' && card.dataset.type !== type) || Number(card.dataset.battery) < battery || Number(card.dataset.range) < range; });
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
addressFlow = initializeAddressFlows({ document, window, state, addressSearch, domain: MobilityDomain, esc, freeParking, chargerCount, availableChargingSlots, openCharging: options => userActions.openCharging(options), showPage, filterVehicles, message, initJourneyMap, getJourneyMap: () => journeyMap, getJourneyOverlays: () => journeyOverlays });
initializeSimulation({ document, state, domain: MobilityDomain, networkSnapshot: () => state.hubs.map(hub => ({ ...hub, ...(state.hubSettings[hub.name] || {}) })) });
const { renderReservations, renderVehicleAvailability, renderIncidents, renderTransfers, renderChargingSessions, renderChargingSchedule, renderNotices, renderUserReports, renderNotifications, renderHubSettings, renderOverview, renderStatistics, renderNetwork, renderHubDiscovery } = createRenderers({ state, MobilityDomain, esc, freeParking, currentTariff, filterVehicles: () => filterVehicles(), document });
const userActions = initializeUserActions({ document, state, domain: MobilityDomain, apiRequest, modal, closeModal, setAction: value => { action = value; }, message, save, getSaveQueue: () => saveQueue, notify, renderReservations, renderNotifications, showPage, currentTariff, chargerCount, intervalOverlaps, hubOptions, esc, preferredReturnHub: addressFlow.preferredReturnHub, requiredJourneyRange: addressFlow.requiredJourneyRange });
const operatorActions = initializeOperatorActions({ document, state, domain: MobilityDomain, modal, closeModal, setAction: value => { action = value; }, message, notify, save, renderTransfers, renderHubSettings, renderNetwork, renderHubDiscovery, renderIncidents, renderUserReports, renderNotices, renderNotifications, renderChargingSchedule, renderChargingSessions, hubOptions, esc });
document.addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'refresh') { b.disabled = true; try { await saveQueue; if (savedRevision !== saveRevision) throw new Error('Pending changes could not be saved.'); await syncSharedState(); message('Latest shared data refreshed.'); } catch (error) { message(error.message); } finally { b.disabled = false; } return; }
  if (b.id === 'reportIncident' || b.dataset.ui === 'report') { modal('Report an incident', 'Describe the issue and its location.', 'incident', `<form id="modalForm"><label>ISSUE<input name="title" required maxlength="80" placeholder="e.g. Damaged vehicle"></label><label>HUB<select name="hub">${hubOptions()}</select></label><label>DETAILS<textarea name="detail" required maxlength="240" rows="3" placeholder="What happened?"></textarea></label></form>`); return; }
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
    save('hubSettings'); renderHubSettings(); renderNetwork(); renderParkingAvailability(); renderStatistics(); renderTransfers();
    if (document.getElementById('simulationHub').value === hub.name) document.getElementById('scenarioVehicles').value = saved.availableVehicles || 0;
  }
  if (e.target.matches('[data-service]')) {
    const row = e.target.closest('tr'), hub = row.cells[0].innerText.trim().split('\n')[0], key = e.target.parentElement.cellIndex === 4 ? 'status' : 'service';
    state.hubSettings[hub] ||= {}; state.hubSettings[hub][key] = e.target.value; save('hubSettings');
    const service = state.hubSettings[hub].service, kind = service === 'Restrict parking' ? 'Parking' : service === 'Restrict charging' ? 'Charging' : service === 'Restrict vehicle rentals' ? 'Vehicle rental' : null;
    const statusBlocked = ['Restricted', 'Suspended'].includes(state.hubSettings[hub].status);
    const restrictive = statusBlocked || Boolean(kind);
    const affected = restrictive ? state.reservations.filter(r => r.hub === hub && r.status === 'Confirmed' && (statusBlocked || !kind || r.type.startsWith(kind))) : [];
    state.reservations.forEach(r => { if (r.hub === hub) delete r.serviceImpact; });
    affected.forEach(r => { r.serviceImpact = e.target.value; notify(`Reservation #${r.id} at ${hub} may be affected by ${e.target.value}.`); });
    renderHubSettings(); renderNetwork(); renderReservations(); renderNotifications();
    message(`Service setting updated: ${e.target.value}. ${affected.length} booking(s) may be affected.`);
  }
});
document.addEventListener('submit', e => {
  const form = e.target;
  if (form.id === 'modalForm') { e.preventDefault(); document.getElementById('modalOk').click(); return; } if (!['accountForm', 'tariffForm'].includes(form.id)) return;
  e.preventDefault(); if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  if (form.id === 'accountForm') {
    delete data.email;
    try { state.profile = { ...new MobilityDomain.User(state.profile || {}).updateProfile(data) }; }
    catch (error) { message(error.message); return; }
    save('profile'); document.querySelector('.account b').textContent = state.profile.name; message('Profile updated.');
  } else {
    state.tariffs = data; save('tariffs'); message('Prototype tariffs saved with the selected effective date.');
  }
});
document.getElementById('modalCancel').onclick = closeModal;
back.onclick = e => { if (e.target === back) closeModal(); };
document.addEventListener('keydown', e => { if (!back.classList.contains('open')) return; if (e.key === 'Escape') closeModal(); if (e.key === 'Tab') { const focusable = [...back.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])')]; const first = focusable[0], last = focusable.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } });
document.getElementById('modalOk').onclick = async () => {
  const form = document.getElementById('modalForm'); if (form && !form.reportValidity()) return;
  const data = form ? Object.fromEntries(new FormData(form)) : {}, a = action; if (!a) return;
  if (await userActions.confirm(a, data)) return;
  if (await operatorActions.confirm(a, data)) return;
  if (a === 'info') { closeModal(); return; }
  closeModal();
  switch (a.kind || a) {
    case 'incident': { const id = Date.now(); state.incidents.unshift({ id, title: data.title, detail: data.detail, hub: data.hub, priority: 'Medium', status: 'Submitted', outcome: 'Awaiting operator review' }); state.alerts.unshift({ id: `incident-${id}`, title: data.title, detail: data.detail, hub: data.hub, priority: 'Medium', status: 'Open', outcome: '' }); notify(`Incident report received: ${data.title}.`); message('Incident report submitted.'); break; }
  }
  save(); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications();
};
await mountRolePages(); addressFlow.populateCampusPicker(); document.querySelector('#parkingForm select[name=hub]').innerHTML = hubOptions('VNU Central Library'); document.getElementById('simulationHub').innerHTML = hubOptions('VNU Central Library'); document.getElementById('scenarioVehicles').value = state.hubSettings['VNU Central Library']?.availableVehicles || 0; const statsHub = document.querySelector('#statistics .panelhead select'); statsHub.innerHTML = `<option>All hubs</option>${state.hubs.map(h => `<option>${esc(h.name)}</option>`).join('')}`; const departure = document.querySelector('#journey input[type="datetime-local"]'); const departureTime = new Date(Date.now() + 60 * 60_000); departure.value = new Date(departureTime.getTime() - departureTime.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); renderRole(); initializeViewMode({ document, window, onChange: () => { if (hubMap) requestAnimationFrame(() => hubMap.invalidateSize()); } }); renderReservations(); renderIncidents(); renderNotices(); renderUserReports(); renderNotifications(); renderHubSettings(); renderTransfers(); renderChargingSessions(); renderChargingSchedule(); renderParkingAvailability(); renderActiveSession(); renderHubDiscovery(); renderFreshness(); renderNetwork(); renderStatistics(); setInterval(renderFreshness, 60_000); setInterval(refreshVisibleState, 1_000);  showPage(state.role === 'User' ? 'overview' : 'network'); document.querySelector('.shell').hidden = !currentAccount; document.querySelector('.mobile-nav').hidden = !currentAccount; document.body.classList.remove('app-loading');

document.addEventListener('visibilitychange', refreshVisibleState);
sharedUpdates?.addEventListener('message', refreshVisibleState);
})();
