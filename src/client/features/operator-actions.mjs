export function initializeOperatorActions({ document, state, domain, modal, closeModal, setAction, message, notify, save, renderTransfers, renderHubSettings, renderNetwork, renderHubDiscovery, renderIncidents, renderUserReports, renderNotices, renderNotifications, renderChargingSchedule, renderChargingSessions, hubOptions, esc }) {
  async function handleClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    const { ui, id, hub: hubName } = button.dataset;
    if (button.dataset.resolve !== undefined) {
      const incidentId = button.dataset.resolve, incident = incidentId.startsWith('incident-') && state.incidents.find(item => String(item.id) === incidentId.slice(9));
      const item = incident || state.alerts.find(alert => String(alert.id) === incidentId);
      if (!item) return;
      modal('Review incident', 'Classify the incident, update its status, and record the outcome.', 'update-alert', `<form id="modalForm"><label>PRIORITY<select name="priority"><option ${item.priority === 'High' ? 'selected' : ''}>High</option><option ${item.priority === 'Medium' ? 'selected' : ''}>Medium</option><option ${item.priority === 'Low' ? 'selected' : ''}>Low</option></select></label><label>STATUS<select name="status"><option>In progress</option><option>Resolved</option></select></label><label>RESOLUTION / OUTCOME<textarea name="outcome" required maxlength="240" rows="3" placeholder="Describe the action taken"></textarea></label></form>`);
      setAction({ kind: 'update-alert', id: incidentId }); return;
    }
    if (ui === 'transfer') { modal('Propose vehicle transfer', 'Check reported stock and destination capacity before submitting.', 'transfer', `<form id="modalForm"><label>FROM HUB<select name="from">${hubOptions()}</select></label><label>TO HUB<select name="to">${hubOptions()}</select></label><label>VEHICLE COUNT<input name="count" type="number" min="1" max="20" value="3" required></label></form>`); setAction({ kind: 'transfer' }); return; }
    if (ui === 'new-notice') { modal('Create service notice', 'Choose who should receive this notice.', 'notice', `<form id="modalForm"><label>NOTICE<input name="title" maxlength="100" required placeholder="Service update"></label><label>TARGET<select name="target"><option>All users</option>${state.hubs.map(item => `<option>${esc(item.name)} users</option>`).join('')}</select></label><label>MESSAGE<textarea name="message" maxlength="300" required rows="3"></textarea></label></form>`); setAction({ kind: 'notice' }); return; }
    if (ui === 'add-hub') { modal('Add VNU campus hub', 'Enter a hub name, location, and campus coordinates.', 'add-hub', '<form id="modalForm"><label>HUB NAME<input name="name" maxlength="80" required></label><label>LOCATION<input name="location" maxlength="120" required></label><div class="two"><label>LATITUDE<input name="lat" type="number" min="10.863" max="10.887" step="0.0001" required></label><label>LONGITUDE<input name="lon" type="number" min="106.775" max="106.814" step="0.0001" required></label></div></form>'); setAction({ kind: 'add-hub' }); return; }
    if (ui === 'edit-hub') {
      const hub = state.hubs.find(item => item.name === hubName); if (!hub) return;
      modal('Edit mobility hub', 'Update the hub location.', 'edit-hub', `<form id="modalForm"><label>HUB NAME<input value="${esc(hub.name)}" readonly></label><label>LOCATION<input name="location" value="${esc(hub.location)}" maxlength="120" required></label></form>`);
      setAction({ kind: 'edit-hub', name: hub.name }); return;
    }
    if (ui === 'approve-transfer' || ui === 'reject-transfer') {
      const transfer = state.transfers.find(item => String(item.id) === id), accepted = ui === 'approve-transfer'; if (!transfer) return;
      if (accepted) {
        const source = state.hubSettings[transfer.from], target = state.hubSettings[transfer.to], destination = state.hubs.find(item => item.name === transfer.to);
        if (!source?.resourceReported || !target?.resourceReported || source.availableVehicles < transfer.count || !destination || destination.vehicles - target.availableVehicles < transfer.count) { message('Transfer exceeds reported source stock or destination capacity.'); return; }
      }
      transfer.status = accepted ? 'Approved' : 'Rejected'; transfer.decidedAt = new Date().toLocaleString();
      renderTransfers(); renderHubSettings(); renderNetwork(); renderHubDiscovery();
      if (await save('transfers')) message(`Transfer ${accepted ? 'approved' : 'rejected'}.`);
      return;
    }
    if (ui === 'edit-notice') {
      const index = Number(id), notice = state.notices[index]; if (!notice) return;
      modal('Update service notice', 'Edit the published notice.', 'edit-notice', `<form id="modalForm"><label>NOTICE<input name="title" required maxlength="100" value="${esc(notice.title)}"></label><label>TARGET<select name="target">${[notice.target, 'All users', ...state.hubs.map(item => `${item.name} users`)].filter((value, i, list) => list.indexOf(value) === i).map(value => `<option>${esc(value)}</option>`).join('')}</select></label><label>MESSAGE<textarea name="message" required maxlength="300" rows="3">${esc(notice.message)}</textarea></label></form>`);
      setAction({ kind: 'edit-notice', id: index }); return;
    }
    if (ui === 'withdraw-notice') { const notice = state.notices[Number(id)]; if (!notice) return; notice.status = 'Withdrawn'; renderNotices(); if (await save('notices')) message('Notice withdrawn.'); return; }
    if (ui === 'allocate' || ui === 'adjust-slot') {
      const rows = state.chargingSchedule.filter(item => item.start && item.end && Date.parse(item.end) > Date.now());
      const waiting = rows.filter(item => state.chargingSessions.some(session => session.id === item.id && session.status === 'Awaiting connection'));
      const selected = ui === 'adjust-slot' ? waiting.find(item => item.id === id) : null;
      const requests = ui === 'allocate' ? waiting.filter(item => !item.charger) : selected ? [selected] : [];
      const occupied = rows.filter(item => item.charger && item !== selected && state.chargingSessions.some(session => session.id === item.id && session.status !== 'Completed'));
      const chargers = domain.chargingPoints(state.hubs, state.hubSettings).filter(point => point.id !== selected?.charger);
      const assigned = domain.allocateChargingSlots(requests, chargers, occupied);
      if (!assigned.length) { message(requests.length ? 'No compatible charging point is free for the booked time.' : 'No charging requests to assign.'); return; }
      for (const assignment of assigned) {
        const item = waiting.find(row => row.id === assignment.id);
        item.charger = assignment.charger;
        state.chargingSessions.find(session => session.id === item.id).charger = assignment.charger;
      }
      if (await save('chargingSchedule')) {
        renderChargingSchedule(); renderChargingSessions();
        message(`${assigned.length} of ${requests.length} charging request(s) assigned.`);
      }
      return;
    }
    if (ui === 'interrupt-session') { const session = state.chargingSessions.find(item => item.id === id); if (!session) return; modal('Interrupt charging session?', 'Record the charging point condition after the interruption.', 'interrupt-session', '<form id="modalForm"><label>CHARGING POINT STATUS<select name="chargerStatus"><option>Out of service</option><option>Available</option></select></label></form>'); setAction({ kind: 'interrupt-session', id: session.id }); return; }
    if (ui === 'start-session' || ui === 'stop-session') {
      const session = state.chargingSessions.find(item => item.id === id); if (!session) return;
      if (ui === 'start-session' && !state.chargingSchedule.some(row => row.id === id && row.charger)) { message('Assign a charging point in Smart charging schedule first.'); return; }
      try { Object.assign(session, domain.transitionChargingSession(session, ui === 'start-session' ? 'start' : 'stop')); } catch (error) { message(error.message); return; }
      if (ui === 'start-session') session.energy = '0.0 kWh'; renderChargingSessions();
      if (await save('chargingSessions')) message(`Session ${session.status.toLowerCase()}.`);
    }
  }
  async function confirm(action, data) {
    if (!['update-alert', 'transfer', 'notice', 'edit-notice', 'add-hub', 'edit-hub', 'interrupt-session'].includes(action?.kind)) return false;
    if (action.kind === 'transfer') {
      const count = Number(data.count), source = state.hubSettings[data.from], target = state.hubSettings[data.to], destination = state.hubs.find(item => item.name === data.to);
      if (data.from === data.to) { message('Choose different source and destination hubs.'); return true; }
      if (!Number.isInteger(count) || count < 1 || !source?.resourceReported || !target?.resourceReported || count > source.availableVehicles || !destination || count > destination.vehicles - target.availableVehicles) { message('Transfer exceeds reported source stock or destination capacity.'); return true; }
    }
    closeModal();
    switch (action.kind) {
      case 'update-alert': {
        const incidentId = action.id.startsWith('incident-') ? action.id.slice(9) : null, record = incidentId ? state.incidents.find(item => String(item.id) === incidentId) : state.alerts.find(item => String(item.id) === action.id);
        if (record) {
          try { Object.assign(record, new domain.Incident(record).resolve(data)); }
          catch (error) { message(error.message); return true; }
        }
        const alert = state.alerts.find(item => String(item.id) === action.id);
        if (alert && incidentId) Object.assign(alert, new domain.Incident(alert).resolve(data));
        if (data.status === 'Resolved') { notify(`Incident resolved: ${record?.title || 'Network alert'}. ${data.outcome}`); state.reservations.filter(item => item.hub === record?.hub && item.status === 'Confirmed').forEach(item => { item.incidentUpdate = record.title; notify(`Update for reservation #${item.id} at ${item.hub}: ${record.title} resolved.`); }); }
        message(`Incident updated: ${data.status.toLowerCase()}.`); break;
      }
      case 'transfer': state.transfers.unshift({ id: Date.now(), count: Number(data.count), from: data.from, to: data.to, status: 'Pending' }); renderTransfers(); message('Transfer proposal submitted.'); break;
      case 'notice': state.notices.unshift({ id: Date.now(), title: data.title, target: data.target, message: data.message, status: 'Published', updated: new Date().toLocaleString() }); notify(`Service notice: ${data.title} · ${data.target}.`); message('Service notice published.'); break;
      case 'edit-notice': { const notice = state.notices[action.id]; if (notice) Object.assign(notice, { title: data.title, target: data.target, message: data.message, updated: new Date().toLocaleString() }); notify(`Service notice updated: ${data.title}.`); message('Service notice updated.'); break; }
      case 'add-hub': { const lat = Number(data.lat), lon = Number(data.lon); if (lat < 10.863 || lat > 10.887 || lon < 106.775 || lon > 106.814) { message('Hub coordinates must be inside the VNU campus area.'); return true; } if (state.hubs.some(item => item.name.toLowerCase() === data.name.trim().toLowerCase())) { message('A hub with that name already exists.'); return true; } state.hubs.push(new domain.MobilityHub({ name: data.name.trim(), location: data.location.trim(), lat, lon, vehicles: 0, parking: 0, chargers: 0 })); renderHubSettings(); message('Hub added to this demo view.'); break; }
      case 'edit-hub': { const hub = state.hubs.find(item => item.name === action.name); if (hub) hub.location = data.location.trim(); renderHubSettings(); message('Hub location updated.'); break; }
      case 'interrupt-session': { const session = state.chargingSessions.find(item => item.id === action.id); if (!session) break; try { Object.assign(session, domain.transitionChargingSession(session, 'interrupt', data.chargerStatus)); } catch (error) { message(error.message); return true; } renderChargingSessions(); notify(`${session.id} interrupted; charging point is ${session.chargerStatus.toLowerCase()}.`); message(`Session interrupted · point ${session.chargerStatus.toLowerCase()}.`); break; }
    }
    const fields = {
      'update-alert': ['incidents', 'alerts'], transfer: ['transfers'], notice: ['notices'], 'edit-notice': ['notices'],
      'add-hub': ['hubs'], 'edit-hub': ['hubs'], 'interrupt-session': ['chargingSessions']
    };
    save(...fields[action.kind]); renderIncidents?.(); renderNotices?.(); renderUserReports?.(); renderNotifications?.();
    return true;
  }
  document.addEventListener('click', handleClick);
  return { handleClick, confirm };
}
