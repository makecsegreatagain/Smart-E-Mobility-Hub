export function initializeUserActions({ document, state, domain, apiRequest, modal, closeModal, setAction, message, save, getSaveQueue, notify, renderReservations, renderNotifications, showPage, currentTariff, chargerCount, intervalOverlaps, hubOptions, preferredReturnHub = () => '', requiredJourneyRange = () => 0, esc = String }) {
  let parkingPending = false;

  function openCharging({ hub, start, vehicle = document.getElementById('chargingVehicleType').value } = {}) {
    const types = ['Electric motorcycle', 'Pedal-assist electric bicycle'];
    const eligible = state.hubs.filter(({ name }) => chargerCount(name, 'Type 2') > 0 && state.hubSettings[name]?.status !== 'Suspended' && state.hubSettings[name]?.service !== 'Restrict charging');
    if (!eligible.length) { message('No Type 2 charging points are available.'); return; }
    const time = new Date(start || Date.now() + 60 * 60_000);
    const localTime = new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    const options = eligible.map(({ name }) => `<option value="${esc(name)}" ${name === hub ? 'selected' : ''}>${esc(name)}</option>`).join('');
    modal('Request charging', 'Reserve a Type 2 charging point and its parking space.', 'charge', `<form id="modalForm"><label>HUB<select name="hub">${options}</select></label><label>VEHICLE<select name="vehicle">${types.map(type => `<option ${type === vehicle ? 'selected' : ''}>${type}</option>`).join('')}</select></label><label>START TIME<input type="datetime-local" name="when" value="${localTime}" required></label><label>DURATION<select name="duration"><option value="1">1 hour</option><option value="2">2 hours</option><option value="3">3 hours</option></select></label><label>BATTERY (%)<input type="number" name="battery" min="0" max="100" placeholder="Optional"></label><input type="hidden" name="connector" value="Type 2"><input type="hidden" name="parking" value="yes"></form>`);
    setAction({ kind: 'charge' });
  }

  async function finishBooking(text) {
    notify(text, false);
    if (!await save()) return;
    renderReservations();
    renderNotifications();
    showPage('reservations');
    message(text);
  }

  function handleClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'newCharge') { event.stopImmediatePropagation(); openCharging(); return; }
    if (button.dataset.notification) {
      const id = button.dataset.notification, notice = id.startsWith('notice-') && state.notices.find(item => String(item.id) === id.slice(7)), item = state.notifications.find(entry => String(entry.id) === id);
      if (notice) state.noticeReads[notice.id] = notice.updated || true;
      if (item) item.read = true;
      if (!notice && !item) return;
      event.stopImmediatePropagation(); save(); renderNotifications(); modal(notice?.title || item?.title || item?.text, notice?.message || item?.body || item?.text, 'info'); return;
    }
    if (button.dataset.book) {
      event.stopImmediatePropagation();
      const hub = button.dataset.hub, name = button.dataset.book;
      if (!(state.hubSettings[hub]?.availableVehicles > 0)) { message('No vehicles are currently available at this hub.'); return; }
      const battery = Number(button.dataset.battery), rangeKm = Number(button.dataset.range);
      if (!new domain.Vehicle({ id: button.dataset.vehicleId, battery, rangeKm, status: 'Available' }).checkSuitability(requiredJourneyRange())) { message('This vehicle is not suitable for the selected trip.'); return; }
      const rate = currentTariff('rental', 25000) / 1000, d = new Date(Date.now() + 15 * 60000), pickupAt = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
      modal(`Reserve ${name}`, `Battery: ${battery}% · Estimated range: ${rangeKm} km · Estimated tariff: ₫${rate}k per hour.`, 'reserve', `<form id="modalForm"><label>PICKUP HUB<select name="hub"><option value="${esc(hub)}">${esc(hub)}</option></select></label><label>RETURN HUB<select name="returnHub">${hubOptions(preferredReturnHub() || hub)}</select></label><label>PICKUP TIME<input type="datetime-local" name="pickupAt" value="${pickupAt}" min="${pickupAt}" required></label><label>RENTAL PERIOD<select name="hours"><option value="1">1 hour · ₫${rate}k</option><option value="2">2 hours · ₫${rate * 2}k</option><option value="3">3 hours · ₫${rate * 3}k</option></select></label></form>`);
      setAction({ kind: 'reserve', name, vehicleId: button.dataset.vehicleId, battery, rangeKm, price: rate, tripPurpose: document.getElementById('findPurpose').value, tripDestination: document.getElementById('findDestination').value.trim() }); return;
    }
    if (button.dataset.pay) {
      event.stopImmediatePropagation();
      const reservation = state.reservations.find(item => String(item.id) === button.dataset.pay);
      if (!reservation || reservation.status !== 'AwaitingPayment') return;
      modal('Simulated QR payment', `Confirm the simulated payment within 5 minutes. Amount: ₫${Math.ceil((reservation.rate || 25) * Number(reservation.hours || 1))}k · ${reservation.hub}`, 'pay', '<div role="img" aria-label="Demo QR code; no real payment" style="margin:16px auto;padding:24px;width:180px;height:180px;background:repeating-conic-gradient(#16233a 0 25%,white 0 50%) 0/18px 18px;border:12px solid white;box-shadow:0 0 0 1px #dce3ed;display:grid;place-items:center"><b style="background:white;padding:6px">DEMO QR</b></div><p>This is a simulated payment. No bank or payment provider is connected.</p>');
      setAction({ kind: 'pay', id: reservation.id }); return;
    }
    if (button.dataset.cancel) { event.stopImmediatePropagation(); modal('Cancel reservation?', 'This releases the selected resource for other users.', 'cancel'); setAction({ kind: 'cancel', id: Number(button.dataset.cancel) }); return; }
    if (button.dataset.receipt) { event.stopImmediatePropagation(); const reservation = state.reservations.find(item => String(item.id) === button.dataset.receipt); if (reservation) modal('Reservation receipt', `${reservation.name} · ${reservation.hub} · ${reservation.when} · simulated total ${domain.reservationChargeLabel(reservation)}.`, 'info'); return; }
    if (button.dataset.resAction) {
      event.stopImmediatePropagation();
      const returning = button.dataset.next === 'Completed', reservation = state.reservations.find(item => item.id === Number(button.dataset.resAction));
      if (!returning && reservation?.pickupAt) { const now = Date.now(), pickup = new Date(reservation.pickupAt).getTime(); if (now < pickup - 15 * 60000 || now > pickup + 15 * 60000) { message('Pickup is only available from 15 minutes before to 15 minutes after the reserved time.'); return; } }
      modal(returning ? 'Return vehicle?' : 'Confirm pickup?', returning ? 'Choose the eligible return hub.' : 'Confirm pickup at the reserved hub.', 'status', returning ? `<form id="modalForm"><label>RETURN HUB<select name="returnHub">${hubOptions(reservation?.returnHub || reservation?.hub)}</select></label></form>` : '');
      setAction({ kind: 'status', id: Number(button.dataset.resAction), status: button.dataset.next }); return;
    }
    if (button.dataset.extend) {
      event.stopImmediatePropagation(); const reservation = state.reservations.find(item => item.id === Number(button.dataset.extend)), rate = reservation?.rate || 25;
      modal('Request rental extension', `Check availability. Additional cost: ₫${rate}k per hour.`, 'extension', `<form id="modalForm"><label>ADDITIONAL TIME<select name="hours"><option value="1">1 hour · ₫${rate}k</option><option value="2">2 hours · ₫${rate * 2}k</option><option value="3">3 hours · ₫${rate * 3}k</option></select></label></form>`);
      setAction({ kind: 'extension', id: Number(button.dataset.extend) }); return;
    }
    if (button.dataset.ui === 'read-notifications') {
      event.stopImmediatePropagation(); state.notifications = state.notifications.map(item => ({ ...item, read: true }));
      domain.noticesForUser(state.notices, state.reservations).forEach(notice => { state.noticeReads[notice.id] = notice.updated || true; });
      save(); renderNotifications();
    }
  }

  async function confirm(action, data) {
    if (!['reserve', 'pay', 'cancel', 'status', 'charge', 'extension'].includes(action?.kind)) return false;
    if (action.kind === 'pay') {
      const button = document.getElementById('modalOk'); button.disabled = true;
      try {
        await getSaveQueue();
        const result = await apiRequest(`/api/reservations/${encodeURIComponent(action.id)}/pay`, { method: 'POST' });
        const reservation = state.reservations.find(item => String(item.id) === String(action.id));
        if (!reservation || !state.hubSettings[reservation.hub]) throw new Error('Reservation state could not be updated. Refresh and try again.');
        const confirmed = new domain.Reservation(reservation).confirm();
        if (result.reservation.status !== confirmed.status) throw new Error('Payment status did not match the reservation. Refresh and try again.');
        Object.assign(reservation, confirmed, { paymentReference: result.reservation.paymentReference, paidAt: result.reservation.paidAt });
        state.hubSettings[reservation.hub].availableVehicles = Math.max(0, state.hubSettings[reservation.hub].availableVehicles - 1);
        closeModal(); notify(`Vehicle reservation confirmed · Demo payment ₫${result.amount}k.`); save(); renderReservations(); renderNotifications();
      } catch (error) { message(error.message); }
      finally { button.disabled = false; }
      return true;
    }
    if (action.kind === 'reserve') {
      if (!(state.hubSettings[data.hub]?.availableVehicles > 0) || state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict vehicle rentals') { message('No vehicles are currently available at this pickup hub.'); return true; }
      if (state.hubSettings[data.returnHub]?.status === 'Suspended' || state.hubSettings[data.returnHub]?.service === 'Restrict parking') { message('Choose a return hub with available parking.'); return true; }
      const start = new Date(data.pickupAt), end = new Date(start.getTime() + Number(data.hours) * 3600000);
      if (state.reservations.some(item => item.vehicleId === action.vehicleId && ['Confirmed', 'Picked up'].includes(item.status) && item.pickupAt && intervalOverlaps(start, end, item.pickupAt, new Date(new Date(item.pickupAt).getTime() + Number(item.hours || 1) * 3600000)))) { message('Vehicle is already reserved for that time.'); return true; }
      data.pickupStart = start.toISOString();
    }
    if (action.kind === 'status' && data.returnHub && (state.hubSettings[data.returnHub]?.status === 'Suspended' || state.hubSettings[data.returnHub]?.service === 'Restrict parking')) { message('The selected return hub is not accepting vehicle returns.'); return true; }
    if (action.kind === 'extension') {
      const reservation = state.reservations.find(item => item.id === action.id), start = new Date(reservation.pickupAt), end = new Date(start.getTime() + (Number(reservation.hours || 1) + Number(data.hours)) * 3600000);
      if (state.reservations.some(item => item.id !== action.id && item.name === reservation.name && item.pickupAt && ['Confirmed', 'Picked up'].includes(item.status) && intervalOverlaps(start, end, item.pickupAt, new Date(new Date(item.pickupAt).getTime() + Number(item.hours || 1) * 3600000)))) { message('The extension conflicts with another confirmed booking.'); return true; }
    }
    if (action.kind === 'charge') {
      if (!['Electric motorcycle', 'Pedal-assist electric bicycle'].includes(data.vehicle) || data.connector !== 'Type 2') { message('Choose one of the supported vehicle types and a Type 2 charger.'); return true; }
      if (!chargerCount(data.hub, data.connector) || state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict charging') { message(`No ${data.connector} point is available at ${data.hub}.`); return true; }
      const start = new Date(data.when), end = new Date(start.getTime() + Number(data.duration) * 3600000);
      if (!(start >= new Date() && end > start)) { message('Choose a future charging time and duration.'); return true; }
      data.chargingStart = start.toISOString();
      data.chargingEnd = end.toISOString();
    }
    closeModal();
    switch (action.kind) {
      case 'reserve': { const reservation = new domain.Reservation({ id: Date.now(), name: action.name, type: 'Vehicle rental', vehicleType: action.name, vehicleId: action.vehicleId, battery: action.battery, rangeKm: action.rangeKm, tripPurpose: action.tripPurpose, tripDestination: action.tripDestination, hub: data.hub, returnHub: data.returnHub, returnParkingHub: data.returnHub, when: `${data.pickupAt} · ${data.hours} hour(s)`, pickupAt: data.pickupStart, hours: data.hours, status: 'AwaitingPayment', rate: action.price }); state.reservations.unshift(reservation); if (!await save()) return true; renderReservations(); showPage('reservations'); modal('Simulated QR payment', `Confirm the simulated payment within 5 minutes. Amount: ₫${Math.ceil(action.price * Number(data.hours))}k · ${data.hub}`, 'pay', '<div role="img" aria-label="Demo QR code; no real payment" style="margin:16px auto;padding:24px;width:180px;height:180px;background:repeating-conic-gradient(#16233a 0 25%,white 0 50%) 0/18px 18px;border:12px solid white;box-shadow:0 0 0 1px #dce3ed;display:grid;place-items:center"><b style="background:white;padding:6px">DEMO QR</b></div><p>This is a simulated payment. No bank or payment provider is connected.</p>'); setAction({ kind: 'pay', id: reservation.id }); return true; }
      case 'cancel': { const reservation = state.reservations.find(item => item.id === action.id); if (reservation?.type.startsWith('Vehicle') && reservation.status === 'Confirmed') state.hubSettings[reservation.hub].availableVehicles = Math.min(state.hubs.find(hub => hub.name === reservation.hub).vehicles, (state.hubSettings[reservation.hub].availableVehicles || 0) + 1); if (reservation) Object.assign(reservation, new domain.Reservation(reservation).cancel()); notify('A reservation was cancelled and its resource released.'); break; }
      case 'status': state.reservations = state.reservations.map(item => item.id === action.id ? { ...item, status: action.status, ...(data.returnHub ? { returnHub: data.returnHub, returnParkingHub: data.returnHub, finalCharge: (item.rate || 25) * Number(item.hours || 1) } : {}) } : item); if (action.status === 'Completed' && data.returnHub) { const hub = state.hubs.find(item => item.name === data.returnHub); if (hub) { state.hubSettings[data.returnHub] ||= {}; state.hubSettings[data.returnHub].availableVehicles = Math.min(hub.vehicles, (state.hubSettings[data.returnHub].availableVehicles || 0) + 1); } } notify(`Vehicle reservation ${action.status.toLowerCase()}.`); break;
      case 'charge': { const rate = currentTariff('charging', 3500), cost = rate * 1.5 * Number(data.duration); state.reservations.unshift({ id: Date.now(), name: `Charging · ${data.vehicle}`, type: `Charging · ${data.connector}${data.parking === 'yes' ? ' + parking' : ''}`, hub: data.hub, when: `${data.when} · ${data.duration}h`, chargingStart: data.chargingStart, chargingEnd: data.chargingEnd, connector: data.connector, battery: data.battery ? Number(data.battery) : null, ratePerKwh: rate, status: 'Confirmed', estimatedCost: cost }); await finishBooking(`Charging request confirmed at ${data.hub}. Estimated ₫${Math.ceil(cost).toLocaleString()}.`); return true; }
      case 'extension': state.reservations = state.reservations.map(item => item.id === action.id ? { ...item, hours: Number(item.hours || 1) + Number(data.hours), when: `${item.when} + ${data.hours}h` } : item); notify(`Rental extended by ${data.hours} hour(s).`); break;
    }
    save(); renderReservations(); renderNotifications();
    return true;
  }

  async function handleSubmit(event) {
    const form = event.target;
    if (form.id !== 'parkingForm') return false;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (parkingPending || !form.reportValidity()) return true;
    const data = Object.fromEntries(new FormData(form));
    const start = new Date(data.start), end = new Date(data.end), now = new Date(); now.setSeconds(0, 0);
    if (!(start >= now && end > start)) { message('Choose a future start and an end time after it.'); return true; }
    if (state.hubSettings[data.hub]?.status === 'Suspended' || state.hubSettings[data.hub]?.service === 'Restrict parking') { message('Parking reservations are restricted at this hub.'); return true; }
    const hub = state.hubs.find(item => item.name === data.hub), capacity = Math.max(0, Number(hub?.parking || 0) - Number(state.hubSettings[data.hub]?.occupiedParking || 0));
    if (capacity < 1) { message('No parking capacity remains for this time slot.'); return true; }
    const hours = (end - start) / 3600000, rate = currentTariff('parking', 5000) / 1000;
    state.reservations.unshift({ id: Date.now(), name: `Parking · ${data.vehicle}`, type: 'Parking · Private EV', hub: data.hub, parkingStart: start.toISOString(), parkingEnd: end.toISOString(), when: `${data.start} – ${data.end}`, status: 'Confirmed', rate: rate * hours });
    parkingPending = true;
    try { await finishBooking(`Parking space reserved at ${data.hub}. Estimated cost ₫${Math.ceil(rate * hours)}k.`); }
    finally { parkingPending = false; }
    return true;
  }

  document.addEventListener('click', handleClick);
  document.addEventListener('submit', handleSubmit);
  return { handleClick, confirm, handleSubmit, openCharging };
}
