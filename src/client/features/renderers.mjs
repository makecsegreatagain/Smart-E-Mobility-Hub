export function createRenderers({ state, MobilityDomain, esc, freeParking, currentTariff, filterVehicles, document }) {
  function renderReservations() {
    const body = document.querySelector('#reservations tbody');
    body.innerHTML = state.reservations.length ? state.reservations.map(r => `<tr><td><b>${esc(r.name)}</b><br><small style="color:var(--muted)">${esc(r.type)}${r.tripPurpose ? ` · ${esc(r.tripPurpose)}` : ''}${r.tripDestination ? ` · To: ${esc(r.tripDestination)}` : ''}${r.finalCharge ? ` · Final charge ₫${r.finalCharge}k` : r.estimatedCost ? ` · Estimate ₫${Math.ceil(r.estimatedCost).toLocaleString()}` : ''}${r.serviceImpact ? ` · Service impact: ${esc(r.serviceImpact)}` : ''}${r.incidentUpdate ? ` · Incident update: ${esc(r.incidentUpdate)}` : ''}</small></td><td>${esc(r.hub)}${r.returnHub ? `<br><small>Return: ${esc(r.returnHub)}</small>` : ''}</td><td>${esc(r.when)}</td><td><span class="badge ${r.status === 'Cancelled' ? 'danger' : ''}">${esc(r.status)}</span></td><td>${r.status === 'AwaitingPayment' ? `<button class="link" data-pay="${esc(r.id)}">Pay · QR demo</button> · ` : ''}${r.status === 'Confirmed' && r.type.startsWith('Vehicle') ? `<button class="link" data-res-action="${r.id}" data-next="Picked up">Pick up</button> · ` : ''}${r.status === 'Picked up' ? `<button class="link" data-res-action="${r.id}" data-next="Completed">Return</button> · <button class="link" data-extend="${r.id}">Extend</button> · ` : ''}${['Confirmed', 'AwaitingPayment'].includes(r.status) ? `<button class="link" data-cancel="${esc(r.id)}">Cancel</button>` : ''}${r.status === 'Completed' ? `<button class="link" data-receipt="${esc(r.id)}">Receipt</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="5">No reservations yet.</td></tr>';
    renderVehicleAvailability();
    renderParkingAvailability();
    renderOverview();
  }
  function renderVehicleAvailability() {
    const grid = document.getElementById('vehicleCards'); if (!grid) return;
    const fleet = MobilityDomain.demoVehicles(state.hubs, state.vehicleLocations), assigned = new Set(state.reservations.filter(item => item.vehicleId && ['AwaitingPayment', 'Confirmed', 'Picked up'].includes(item.status)).map(item => item.vehicleId));
    const cards = state.hubs.flatMap(hub => {
      const settings = state.hubSettings[hub.name] || {}, blocked = !settings.resourceReported || settings.status === 'Suspended' || settings.service === 'Restrict vehicle rentals', rate = currentTariff('rental', 25000) / 1000;
      const vehicles = blocked ? [] : fleet.filter(vehicle => vehicle.hub === hub.name && !assigned.has(vehicle.id)).slice(0, Math.max(0, Number(settings.availableVehicles) || 0));
      return vehicles.map(vehicle => `<article class="card vehicle" data-type="${esc(vehicle.type)}" data-hub="${esc(hub.name)}" data-battery="${vehicle.battery}" data-range="${vehicle.rangeKm}"><div class="vehicle-art">${vehicle.type === 'Electric motorcycle' ? '🛵' : '🚲'}<span class="badge">● Available</span></div><div class="vehicle-body"><h3>${esc(vehicle.type)}</h3><div class="sub">${esc(hub.name)}</div><div class="vehicle-meta">Battery: ${vehicle.battery}% · Estimated range: ${vehicle.rangeKm} km</div><div class="vehicle-foot"><div><b>₫${rate}k <small>/ hour</small></b></div><button class="btn" data-book="${esc(vehicle.type)}" data-vehicle-id="${esc(vehicle.id)}" data-hub="${esc(hub.name)}" data-battery="${vehicle.battery}" data-range="${vehicle.rangeKm}">Reserve</button></div></div></article>`);
    });
    grid.innerHTML = cards.join('') || '<p class="notice">No vehicles match this Hub’s current availability.</p>';
    filterVehicles();
  }
  function renderIncidents() {
    const rows = state.alerts;
    document.querySelector('#alerts tbody').innerHTML = rows.map(r => `<tr><td><span class="badge ${r.priority === 'High' ? 'danger' : 'warn'}">${esc(r.priority)}</span></td><td><b>${esc(r.title)}</b><br><small>${esc(r.detail)}</small></td><td>${esc(r.hub)}</td><td>${esc(r.when || 'Just now')}</td><td><span class="badge ${r.status === 'Resolved' ? '' : 'warn'}">${esc(r.status)}</span></td><td>${r.status === 'Resolved' ? esc(r.outcome || 'Resolved') : `<button class="link" data-resolve="${esc(r.id)}">Review</button>`}</td></tr>`).join('') || '<tr><td colspan="6">No alerts to review.</td></tr>';
    const open = rows.filter(r => r.status !== 'Resolved').length;
    document.querySelector('#alerts .notice').textContent = open ? `⚠  ${open} open alert(s) need operator review. Resource status is updated as incidents are handled.` : rows.length ? 'All alerts are resolved.' : 'No alerts to review.';
  }
  function renderTransfers() {
    document.querySelector('#transfersBody').innerHTML = state.transfers.map(t => {
      const movedOut = state.transfers.filter(x => x.status === 'Approved' && x.from === t.from).reduce((n, x) => n + x.count, 0);
      const movedIn = state.transfers.filter(x => x.status === 'Approved' && x.to === t.to).reduce((n, x) => n + x.count, 0);
      const destination = state.hubs.find(h => h.name === t.to), capacity = Math.max(0, (destination?.vehicles || 0) - (state.hubSettings[t.to]?.availableVehicles || 0) - movedIn), available = Math.max(0, (state.hubSettings[t.from]?.availableVehicles || 0) - movedOut);
      return `<tr><td>${esc(t.count)} e-scooters</td><td>${esc(t.from)}</td><td>${esc(t.to)}</td><td>${capacity} spaces · ${available} vehicles at source</td><td><span class="badge ${t.status === 'Pending' ? 'warn' : t.status === 'Approved' ? '' : 'danger'}">${esc(t.status)}</span></td><td>${t.status === 'Pending' ? `<button class="link" data-ui="approve-transfer" data-id="${t.id}" ${t.count > capacity || t.count > available ? 'disabled title="Insufficient capacity"' : ''}>Approve</button> · <button class="link" data-ui="reject-transfer" data-id="${t.id}">Reject</button>` : esc(t.decidedAt || 'Decision recorded')}</td></tr>`;
    }).join('') || '<tr><td colspan="6">No vehicle transfers.</td></tr>';
  }
  function renderChargingSessions() {
    document.querySelector('#sessions tbody').innerHTML = state.chargingSessions.map(s => `<tr><td>${esc(s.id)}</td><td>${esc(s.vehicle)}</td><td>${esc(s.charger)}<br><small>${esc(s.chargerStatus)}</small></td><td><span class="badge ${['Interrupted', 'Awaiting connection'].includes(s.status) ? 'warn' : ''}">${esc(s.status)}</span></td><td>${esc(s.energy)}${s.finalCharge ? `<br>Final charge ₫${Number(s.finalCharge).toLocaleString()}` : ''}</td><td>${s.status === 'Awaiting connection' ? `<button class="link" data-ui="start-session" data-id="${esc(s.id)}" ${s.chargerStatus !== 'Available' ? 'disabled title="Charging point unavailable"' : ''}>Confirm & start</button>` : s.status === 'Charging' ? `<button class="link" data-ui="stop-session" data-id="${esc(s.id)}">Stop</button> · <button class="link" data-ui="interrupt-session" data-id="${esc(s.id)}">Interrupt</button>` : 'Session updated'}</td></tr>`).join('') || '<tr><td colspan="6">No charging sessions.</td></tr>';
  }
  function renderChargingSchedule() {
    const rank = item => item.battery == null ? 3 : item.battery <= 20 ? 0 : item.battery <= 40 ? 1 : 2;
    const time = value => new Date(value).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });
    document.querySelector('#schedule tbody').innerHTML = [...state.chargingSchedule].sort((a, b) => rank(a) - rank(b) || String(a.next).localeCompare(String(b.next))).map(item => {
      const session = state.chargingSessions.find(session => session.id === item.id);
      const adjustable = session?.status === 'Awaiting connection' && Date.parse(item.end) > Date.now();
      return `<tr><td>${esc(item.vehicle)}${item.hub ? `<br><small>${esc(item.hub)}</small>` : ''}</td><td>${item.battery == null ? '—' : `${esc(item.battery)}%`}</td><td>${esc(item.start ? time(item.next) : item.next)}</td><td>${esc(item.charger || 'Awaiting assignment')}</td><td><span class="badge ${rank(item) === 0 ? 'danger' : rank(item) === 1 ? 'warn' : ''}">${['High', 'Medium', 'Low', 'Unknown'][rank(item)]}</span></td><td>${esc(item.start ? `${time(item.start)} – ${time(item.end)}` : item.slot)}</td><td>${adjustable && item.charger ? `<button class="link" data-ui="adjust-slot" data-id="${esc(item.id)}">Change point</button>` : ''}</td></tr>`;
    }).join('') || '<tr><td colspan="7">No charging schedule items.</td></tr>';
  }
  function renderNotices() {
    const body = document.getElementById('noticesBody');
    body.innerHTML = state.notices.map((n, i) => `<tr><td><b>${esc(n.title)}</b><br><small>${esc(n.message)}</small></td><td>${esc(n.target)}</td><td><span class="badge ${n.status === 'Withdrawn' ? 'warn' : ''}">${esc(n.status)}</span></td><td>${esc(n.updated || 'Just now')}</td><td>${n.status === 'Published' ? `<button class="link" data-ui="edit-notice" data-id="${i}">Edit</button> · <button class="link" data-ui="withdraw-notice" data-id="${i}">Withdraw</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="5">No published service notices.</td></tr>';
  }
  function renderUserReports() {
    const body = document.getElementById('myReports');
    body.innerHTML = state.incidents.map(i => `<tr><td><b>${esc(i.title)}</b></td><td>${esc(i.hub)}</td><td>${esc(i.createdAt || 'Just now')}</td><td><span class="badge ${i.status === 'Resolved' ? '' : 'warn'}">${esc(i.status || 'Submitted')}</span></td><td>${esc(i.outcome || 'Awaiting operator review')}</td></tr>`).join('') || '<tr><td colspan="5">No incident reports yet.</td></tr>';
  }
  function renderNotifications() {
    const list = document.querySelector('#notifications .activity');
    const delivered = new Set((state.notifications || []).map(item => String(item.noticeId)).filter(Boolean));
    const notices = state.role === 'User' ? MobilityDomain.noticesForUser(state.notices, state.reservations).filter(n => !delivered.has(String(n.id))).map(n => ({ id: `notice-${n.id}`, noticeId: n.id, title: n.title, body: n.message, when: n.updated || 'Service notice', read: state.noticeReads[n.id] === true || state.noticeReads[n.id] === n.updated })) : [];
    const items = state.role === 'User' ? [...notices, ...state.notifications] : [];
    list.innerHTML = items.length ? items.map(n => `<button class="event notification-event" data-notification="${esc(n.id)}"><span class="bubble">${n.read ? '✓' : '♧'}</span><span><b>${esc(n.title || n.text)}</b><small>${esc(n.when)}</small></span></button>`).join('') : '<p class="notice">No notifications yet. Updates will appear here.</p>';
    const bell = document.getElementById('notif');
    if (bell) bell.querySelector('.dot')?.remove();
    if (bell && (state.role === 'Operator' ? state.alerts.some(a => a.status !== 'Resolved') : items.some(n => !n.read))) bell.insertAdjacentHTML('beforeend', '<i class="dot"></i>');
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
    const delivered = new Set((state.notifications || []).map(item => String(item.noticeId)).filter(Boolean));
    const notices = state.role === 'User' ? MobilityDomain.noticesForUser(state.notices, state.reservations).filter(n => !delivered.has(String(n.id))).map(n => ({ title: n.title, when: n.updated || 'Service notice', read: state.noticeReads[n.id] === true || state.noticeReads[n.id] === n.updated })) : [];
    const recent = [...notices, ...(state.notifications || [])].slice(0, 3);
    document.querySelector('#overview .dashboard-grid .activity').innerHTML = recent.length ? recent.map(n => `<div class="event"><span class="bubble">${n.read ? '✓' : '♧'}</span><span><b>${esc(n.title || n.text)}</b><small>${esc(n.when)}</small></span></div>`).join('') : '<p class="notice">No recent activity.</p>';
    document.getElementById('overviewDate').textContent = new Date().toLocaleDateString([], { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).toUpperCase();
    const hour = new Date().getHours();
    document.getElementById('greetingText').textContent = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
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
    document.querySelector('#statistics .panelhead h3').textContent = `Reservation activity · ${hub} · ${period}`;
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
    values[3].nextElementSibling.textContent = 'Require operator review';
    document.querySelector('#networkHubRows').innerHTML = state.hubs.map(h => { const s = state.hubSettings[h.name] || {}, chargers = s.chargerTypes || {}, totalChargers = (chargers['Type 2'] || 0) + (chargers.CCS || 0), status = s.resourceReported ? s.status || 'Open' : 'Not reported'; return `<tr><td><b>${esc(h.name)}</b></td><td>${s.availableVehicles || 0} / ${h.vehicles}</td><td>${s.resourceReported ? `${s.occupiedParking || 0} / ${h.parking}` : 'Not reported'}</td><td>${totalChargers} / ${h.chargers}</td><td><span class="badge ${status === 'Open' ? '' : 'warn'}">${esc(status)}</span></td></tr>`; }).join('');
    document.querySelector('#networkAlerts').innerHTML = state.alerts.filter(a => a.status !== 'Resolved').slice(0, 3).map(a => `<div class="alertrow"><span class="alertsymbol">⚠</span><div><b>${esc(a.title)}</b><div style="color:var(--muted);margin-top:3px">${esc(a.hub)} · ${esc(a.priority)}</div></div></div>`).join('') || '<p class="notice">No open operational alerts.</p>';
  }
  function renderHubDiscovery() {
    const container = document.getElementById('hubCards'); if (!container) return;
    const hubs = state.hubs.map(h => ({ ...h, ...(state.hubSettings[h.name] || {}) }));
    const matches = MobilityDomain.filterHubs(hubs, { query: document.querySelector('[data-hub-search]').value, service: document.getElementById('hubServiceFilter').value });
    document.querySelector('.hubmap-head .badge').textContent = `${state.hubs.length} demo hubs`;
    document.querySelector('.hub-list-head span').textContent = `${matches.length} campus hubs`;
    container.innerHTML = matches.map(h => { const saved = state.hubSettings[h.name] || {}, chargers = saved.chargerTypes || {}, availableChargers = (chargers['Type 2'] || 0) + (chargers.CCS || 0), status = saved.resourceReported ? saved.status || 'Open' : 'Not reported'; return `<div class="card panel"><div class="panelhead"><h3>${esc(h.name)}</h3><span class="badge ${status === 'Open' ? '' : 'warn'}">${esc(status)}</span></div><small>${esc(h.location)}</small><div style="display:flex;gap:14px;font-size:11px;margin-top:12px"><span>🛵 ${saved.availableVehicles || 0}/${h.vehicles} vehicles</span><span>▱ ${freeParking(h.name)} parking free</span><span>ϟ ${availableChargers}/${h.chargers} chargers</span></div><div style="margin-top:14px"><button class="btn soft" data-view-hub="${esc(h.name)}">View vehicles →</button></div></div>`; }).join('') || '<p class="notice">No hubs match these filters.</p>';
  }
  return { renderReservations, renderVehicleAvailability, renderIncidents, renderTransfers, renderChargingSessions, renderChargingSchedule, renderNotices, renderUserReports, renderNotifications, renderHubSettings, renderOverview, renderStatistics, renderNetwork, renderHubDiscovery };
}
