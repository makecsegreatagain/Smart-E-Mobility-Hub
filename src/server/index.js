const http = require('node:http');
const { readFile, mkdir, rename, writeFile } = require('node:fs/promises');
const path = require('node:path');
const { randomBytes, randomUUID, scryptSync, timingSafeEqual } = require('node:crypto');
const { demoHubs, demoVehicles, mergeHubs, campusHubs, chargingPoints, allocateChargingSlots, transitionChargingSession, noticesForUser, expireReservations: expireReservationRows } = require('../shared/domain.js');

const root = path.resolve(__dirname, '../..');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

function paymentExpiry(reservation) {
  return Date.parse(reservation.paymentExpiresAt || '') || (Date.parse(reservation.createdAt || '') || 0) + 5 * 60_000;
}

function expectedReturn(reservation, fallback) {
  const pickup = Date.parse(reservation.pickupAt);
  return Number.isFinite(pickup) ? pickup + (Number(reservation.hours) || 1) * 3_600_000 : fallback;
}

function needsParking(reservation) {
  return reservation.type?.startsWith('Parking') || reservation.type?.endsWith(' + parking');
}

function hasParking(hub, inventory, reservations, start, end, now) {
  if (!hub || !inventory?.resourceReported || inventory.status === 'Suspended' || inventory.service === 'Restrict parking') return false;
  const capacity = hub.parking - (Number(inventory.occupiedParking) || 0), events = [];
  if (capacity < 1) return false;
  for (const reservation of reservations) {
    let from, to;
    if (reservation.hub === hub.name && reservation.status === 'Confirmed' && needsParking(reservation)) {
      from = Date.parse(reservation.parkingStart || reservation.chargingStart);
      to = Date.parse(reservation.parkingEnd || reservation.chargingEnd);
    } else if (reservation.returnHub === hub.name && ['Confirmed', 'Picked up'].includes(reservation.status)) {
      from = Math.max(now, expectedReturn(reservation, now));
      to = from + 60_000;
    }
    if (from < end && to > start) events.push([Math.max(from, start), 1], [Math.min(to, end), -1]);
  }
  let occupied = 0;
  return events.sort(([a, changeA], [b, changeB]) => a - b || changeA - changeB).every(([, change]) => (occupied += change) < capacity);
}

function createServer({ dataFile = path.join(root, 'data', 'state.json'), ephemeral = false, requireAuth = false, operatorEmails = [], now = Date.now } = {}) {
  let memoryState = null;
  let memoryAccounts = [];
  const demoInventory = Object.fromEntries(demoHubs.map(hub => [hub.name, { resourceReported: true, status: 'Open', service: 'All services active', availableVehicles: Math.floor(hub.vehicles * 0.6), occupiedParking: Math.floor(hub.parking * 0.4), chargerTypes: { 'Type 2': Math.ceil(hub.chargers * 0.6), CCS: Math.floor(hub.chargers * 0.4) } }]));
  const defaultShared = () => ({ sharedRevision: 0, hubs: demoHubs.map(hub => ({ ...hub })), hubSettings: structuredClone(demoInventory), vehicleLocations: {}, reservations: [], incidents: [], alerts: [], transfers: [], chargingSessions: [], chargingSchedule: [], notices: [] });
  const mergeShared = state => {
    const hubs = mergeHubs(state.hubs || [], demoHubs), settings = state.hubSettings || {};
    const shared = { ...defaultShared(), ...state, hubs, hubSettings: Object.fromEntries(hubs.map(hub => [hub.name, settings[hub.name] || demoInventory[hub.name] || { resourceReported: true, status: 'Open', service: 'All services active', availableVehicles: 0, occupiedParking: 0, chargerTypes: {} }])) };
    const scheduled = new Set(shared.chargingSchedule.map(row => row.id));
    const bookings = new Map(shared.reservations.map(item => [`${item.ownerId}/${item.id}`, item]));
    shared.chargingSchedule = [...shared.chargingSchedule];
    for (const session of shared.chargingSessions) {
      const item = bookings.get(`${session.ownerId}/${session.reservationId}`);
      if (scheduled.has(session.id) || item?.status !== 'Confirmed' || !item.chargingStart || !item.chargingEnd || session.status !== 'Awaiting connection') continue;
      shared.chargingSchedule.push({ id: session.id, reservationId: String(item.id), vehicle: session.vehicle, hub: item.hub, connector: item.connector, battery: item.battery ?? null, next: item.chargingStart, start: item.chargingStart, end: item.chargingEnd, charger: '' });
    }
    return shared;
  };
  let memoryShared = defaultShared();
  let stateWrites = Promise.resolve();
  const sessions = new Map(), authAttempts = new Map();
  const accountsFile = path.join(path.dirname(dataFile), 'accounts.json');
  const sharedFile = path.join(path.dirname(dataFile), 'shared-state.json');
  const sharedKeys = ['hubs', 'hubSettings', 'transfers', 'chargingSessions', 'chargingSchedule', 'tariffs', 'notices', 'alerts', 'incidents'];
  const readJson = async (file, fallback = null) => JSON.parse(await readFile(file, 'utf8').catch(error => error.code === 'ENOENT' ? JSON.stringify(fallback) : Promise.reject(error)));
  const writeJson = async (file, value) => { await mkdir(path.dirname(file), { recursive: true }); const temp = `${file}.${process.pid}.tmp`; await writeFile(temp, JSON.stringify(value)); await rename(temp, file); };
  const readShared = async () => mergeShared(ephemeral ? structuredClone(memoryShared) : await readJson(sharedFile, {}));
  const writeShared = async state => { state.sharedRevision++; state.lastUpdated = new Date(now()).toISOString(); const merged = mergeShared(state); if (ephemeral) memoryShared = merged; else await writeJson(sharedFile, merged); };
  const userFile = id => path.join(path.dirname(dataFile), 'users', `${id}.json`);
  const readUserState = async id => ephemeral ? memoryState?.[id] || {} : readJson(userFile(id), {});
  const writeUserState = async (id, state) => { if (ephemeral) memoryState = { ...memoryState, [id]: state }; else await writeJson(userFile(id), state); };
  const serializeStateWrite = operation => { const next = stateWrites.then(operation); stateWrites = next.catch(() => {}); return next; };
  const stateFor = (user, shared, personal) => ({ notifications: [], noticeReads: {}, ...personal, ...shared, role: user.role, reservations: user.role === 'Operator' ? shared.reservations || [] : (shared.reservations || []).filter(item => item.ownerId === user.id).map(({ ownerId, ...item }) => item), incidents: user.role === 'Operator' ? shared.incidents || [] : (shared.incidents || []).filter(item => item.ownerId === user.id).map(({ ownerId, ...item }) => item), chargingSessions: user.role === 'Operator' ? shared.chargingSessions || [] : (shared.chargingSessions || []).filter(item => item.ownerId === user.id).map(({ ownerId, ...item }) => item) });
  const saveAccountState = async (user, input) => serializeStateWrite(async () => {
    const shared = await readShared(), personal = await readUserState(user.id);
    if (user.role === 'Operator') {
      const changed = sharedKeys.filter(key => key in input);
      if (changed.length && input.sharedRevision !== undefined && input.sharedRevision !== shared.sharedRevision) throw Object.assign(new Error('Shared resources changed. Review the latest values and try again.'), { status: 409 });
      const previousNotices = shared.notices || [], reassignments = [];
      const currentTime = now();
      const previousHubSettings = structuredClone(shared.hubSettings || {}), previousIncidents = shared.incidents || [];
      for (const key of changed) {
        if (key === 'hubs' && (!Array.isArray(input.hubs) || campusHubs(input.hubs).length !== input.hubs.length)) throw Object.assign(new Error('Every Hub must have coordinates inside the VNU campus area.'), { status: 400 });
        if (key === 'transfers') {
          if (!Array.isArray(input.transfers)) throw Object.assign(new Error('Transfers must be a list.'), { status: 400 });
          const previous = new Map(shared.transfers.map(item => [String(item.id), item]));
          for (const transfer of input.transfers) {
            const old = previous.get(String(transfer.id));
            if (old?.status !== 'Pending' || transfer.status !== 'Approved') continue;
            const source = shared.hubSettings[old.from], target = shared.hubSettings[old.to], destination = shared.hubs.find(hub => hub.name === old.to);
            const count = Number(old.count);
            if (!Number.isInteger(count) || count < 1 || !source?.resourceReported || !target?.resourceReported || source.availableVehicles < count || !destination || destination.vehicles - target.availableVehicles < count) throw Object.assign(new Error('Transfer exceeds available vehicles or destination capacity.'), { status: 409 });
            const held = new Set(shared.reservations.filter(item => item.vehicleId && ['AwaitingPayment', 'Confirmed', 'Picked up'].includes(item.status)).map(item => item.vehicleId));
            const available = demoVehicles(shared.hubs, shared.vehicleLocations).filter(vehicle => vehicle.hub === old.from && !held.has(vehicle.id)).slice(0, count);
            if (available.length < count) throw Object.assign(new Error('Not enough identified vehicles are available to transfer.'), { status: 409 });
            for (const vehicle of available) (shared.vehicleLocations ||= {})[vehicle.id] = old.to;
            source.availableVehicles -= count;
            target.availableVehicles += count;
          }
          shared.transfers = input.transfers;
        } else if (key === 'chargingSchedule') {
          if (!Array.isArray(input[key])) throw Object.assign(new Error('A charging schedule must be a list.'), { status: 400 });
          const assignments = new Map(input[key].map(item => [item.id, item.charger]));
          const points = chargingPoints(shared.hubs, shared.hubSettings), occupied = [];
          for (const item of shared.chargingSchedule.filter(item => item.reservationId)) {
            const charger = assignments.get(item.id) || item.charger;
            const session = shared.chargingSessions.find(session => session.id === item.id);
            if (!charger || session?.status === 'Completed' || Date.parse(item.end) <= currentTime) continue;
            if (charger !== item.charger && session?.status !== 'Awaiting connection') throw Object.assign(new Error('Only a waiting charging session can change points.'), { status: 409 });
            if (!allocateChargingSlots([item], points.filter(point => point.id === charger), occupied).length) throw Object.assign(new Error('An assigned charging point is unavailable or has a conflicting session.'), { status: 409 });
            occupied.push({ charger, start: item.start, end: item.end });
            if (charger !== item.charger && session?.ownerId) reassignments.push({ item, charger, ownerId: session.ownerId });
            item.charger = charger;
            if (session) session.charger = charger;
          }
        } else if (key === 'chargingSessions') {
          if (!Array.isArray(input[key])) throw Object.assign(new Error('Charging sessions must be a list.'), { status: 400 });
          const proposals = new Map(input[key].map(item => [item.id, item]));
          for (const session of shared.chargingSessions) {
            const proposed = proposals.get(session.id);
            if (!proposed || proposed.status === session.status) continue;
            const action = { Charging: 'start', Completed: 'stop', Interrupted: 'interrupt' }[proposed.status];
            if (!action) throw Object.assign(new Error('Invalid charging session status.'), { status: 409 });
            if (action === 'start') {
              const point = shared.chargingSchedule.find(row => row.id === session.id)?.charger;
              const available = chargingPoints(shared.hubs, shared.hubSettings).some(charger => charger.id === point);
              if (!available || shared.chargingSessions.some(other => other !== session && other.charger === point && other.status === 'Charging')) throw Object.assign(new Error('Assign an available charging point before starting the session.'), { status: 409 });
            }
            try { Object.assign(session, transitionChargingSession(session, action, proposed.chargerStatus, new Date(currentTime))); }
            catch (error) { throw Object.assign(error, { status: 409 }); }
            if (action === 'stop') {
              const booking = shared.reservations.find(item => String(item.id) === session.reservationId && item.ownerId === session.ownerId);
              if (booking?.status === 'Confirmed') booking.status = 'Completed';
            }
          }
        } else if (['incidents', 'alerts'].includes(key) && Array.isArray(input[key])) {
          const incoming = new Map(input[key].map(item => [String(item.id), item]));
          for (const item of shared[key] || []) if (!incoming.has(String(item.id))) incoming.set(String(item.id), item);
          shared[key] = [...incoming.values()];
        } else shared[key] = input[key];
      }
      if (changed.length) {
        await writeShared(shared);
      }
      const deliver = async (recipientId, notification) => {
        const recipientState = await readUserState(recipientId), notifications = new Map((recipientState.notifications || []).map(item => [String(item.id), item]));
        notifications.set(String(notification.id), notification);
        await writeUserState(recipientId, { ...recipientState, notifications: [...notifications.values()] });
      };
      for (const { item, charger, ownerId } of reassignments) {
        await deliver(ownerId, { id: `charging-${item.id}-${shared.sharedRevision}`, title: 'Charging point assigned', body: `Your charging reservation at ${item.hub} has been assigned to ${charger} for its booked time.`, when: shared.lastUpdated, read: false });
      }
      const published = (shared.notices || []).filter(notice => {
        const old = previousNotices.find(item => String(item.id) === String(notice.id));
        return notice.status === 'Published' && (!old || ['title', 'target', 'message', 'status', 'updated'].some(key => old[key] !== notice[key]));
      });
      if (published.length) for (const recipient of (await readAccounts()).filter(account => account.role === 'User')) {
        const reservations = (shared.reservations || []).filter(item => item.ownerId === recipient.id);
        for (const notice of published) if (noticesForUser([notice], reservations).length) {
          await deliver(recipient.id, { id: `notice-${notice.id}`, noticeId: notice.id, title: notice.title, body: notice.message, when: notice.updated, read: false });
        }
      }
      for (const [hub, settings] of Object.entries(shared.hubSettings || {})) {
        const old = previousHubSettings[hub] || {}, changes = [];
        if (old.status !== settings.status) changes.push(`Status: ${settings.status || 'Open'}`);
        if (old.service !== settings.service) changes.push(`Services: ${settings.service || 'All services active'}`);
        if (!changes.length) continue;
        const recipients = new Set((shared.reservations || []).filter(item => item.hub === hub && item.ownerId && ['Confirmed', 'Picked up'].includes(item.status)).map(item => item.ownerId));
        for (const recipientId of recipients) await deliver(recipientId, { id: `service-${hub}-${shared.lastUpdated}`, type: 'service-change', title: `Service update at ${hub}`, body: `${hub} · ${changes.join(' · ')}`, when: shared.lastUpdated, read: false });
      }
      const previousIncidentsById = new Map(previousIncidents.map(item => [String(item.id), item]));
      for (const incident of shared.incidents || []) {
        const old = previousIncidentsById.get(String(incident.id));
        if (old && incident.ownerId && (old.status !== incident.status || old.outcome !== incident.outcome)) await deliver(incident.ownerId, { id: `incident-${incident.id}-${shared.lastUpdated}`, type: 'incident-update', title: `Incident update: ${incident.title}`, body: `${incident.status} · ${incident.outcome || incident.title}`, when: shared.lastUpdated, read: false });
      }
      await writeUserState(user.id, { ...personal, notifications: input.notifications || personal.notifications || [], noticeReads: input.noticeReads || personal.noticeReads || {}, profile: input.profile || personal.profile, tariffs: undefined });
      return shared.sharedRevision;
    }
    const previous = (shared.reservations || []).filter(item => item.ownerId === user.id), next = Array.isArray(input.reservations) ? input.reservations : previous;
    const oldById = new Map(previous.map(item => [String(item.id), item])), nextById = new Map(next.map(item => [String(item.id), item]));
    for (const old of previous) if (!nextById.has(String(old.id)) && ['AwaitingPayment', 'Confirmed', 'Picked up'].includes(old.status)) throw Object.assign(new Error('An active reservation cannot be removed.'), { status: 400 });
    const settings = shared.hubSettings || {}, hubs = shared.hubs || [], currentTime = now();
    const otherUsers = shared.reservations.filter(reservation => reservation.ownerId !== user.id);
    for (const item of next) {
      if (typeof item?.type !== 'string') throw Object.assign(new Error('Reservation type is required.'), { status: 400 });
      const old = oldById.get(String(item.id));
      const active = () => [...otherUsers, ...next.filter(reservation => reservation && reservation !== item)];
      if (!old && (item.type.startsWith('Parking') || item.type.startsWith('Charging')) && item.status !== 'Confirmed') throw Object.assign(new Error('Parking and charging reservations must be confirmed when created.'), { status: 400 });
      if (old && (old.type.startsWith('Parking') || old.type.startsWith('Charging')) && old.status !== item.status && !(old.status === 'Confirmed' && item.status === 'Cancelled')) throw Object.assign(new Error('Invalid parking or charging reservation status change.'), { status: 400 });
      if (!old && item.status === 'Confirmed' && (item.type.startsWith('Parking') || item.type.startsWith('Charging'))) {
        const hub = hubs.find(value => value.name === item.hub), start = Date.parse(item.parkingStart || item.chargingStart), end = Date.parse(item.parkingEnd || item.chargingEnd);
        const earliest = item.type.startsWith('Parking') ? Math.floor(currentTime / 60_000) * 60_000 : currentTime;
        if (!hub || !Number.isFinite(start) || !Number.isFinite(end) || start < earliest || end <= start) throw Object.assign(new Error('Choose a valid future reservation interval and Hub.'), { status: 400 });
        const overlaps = (reservation, from, to) => {
          const otherStart = Date.parse(reservation.parkingStart || reservation.chargingStart), otherEnd = Date.parse(reservation.parkingEnd || reservation.chargingEnd);
          return Number.isFinite(otherStart) && Number.isFinite(otherEnd) && otherStart < to && otherEnd > from && reservation.status === 'Confirmed';
        };
        const otherBookings = active();
        if (needsParking(item) && !hasParking(hub, settings[item.hub], otherBookings, start, end, currentTime)) throw Object.assign(new Error('No parking capacity remains for this time slot.'), { status: 409 });
        if (item.type.startsWith('Charging')) {
          const inventory = settings[item.hub] || {}, capacity = Number(inventory.chargerTypes?.[item.connector]) || 0;
          if (!inventory.resourceReported || inventory.status === 'Suspended' || inventory.service === 'Restrict charging' || capacity < 1) throw Object.assign(new Error('This charging point is unavailable at the selected Hub.'), { status: 409 });
          if (otherBookings.filter(reservation => reservation.hub === item.hub && reservation.connector === item.connector && reservation.type?.startsWith('Charging') && overlaps(reservation, start, end)).length >= capacity) throw Object.assign(new Error('No compatible charging point remains for this time slot.'), { status: 409 });
        }
      }
      if (old && ['name', 'type', 'hub', 'pickupAt', 'connector', 'chargingStart', 'chargingEnd', 'parkingStart', 'parkingEnd'].some(key => old[key] !== item[key])) throw Object.assign(new Error('Reservation details cannot be changed after booking.'), { status: 400 });
      if (old && old.vehicleId !== item.vehicleId) throw Object.assign(new Error('The reserved vehicle cannot be changed.'), { status: 400 });
      if (old && old.returnHub !== item.returnHub && item.status !== 'Completed') throw Object.assign(new Error('Return hub can only change when returning the vehicle.'), { status: 400 });
      if (!old && item.type.startsWith('Vehicle') && item.status !== 'AwaitingPayment') throw Object.assign(new Error('Vehicle reservations must be paid before confirmation.'), { status: 400 });
      if (!old && item.type.startsWith('Vehicle')) {
        if (item.vehicleId && active().some(reservation => {
          if (reservation.vehicleId !== item.vehicleId) return false;
          if (['Confirmed', 'Picked up'].includes(reservation.status)) return true;
          const previousHold = next.includes(reservation) ? oldById.get(String(reservation.id)) : reservation;
          return reservation.status === 'AwaitingPayment' && (!previousHold || paymentExpiry(previousHold) > currentTime);
        })) throw Object.assign(new Error('This vehicle is already held or reserved. Choose another vehicle.'), { status: 409 });
        item.paymentExpiresAt = new Date(currentTime + 5 * 60_000).toISOString();
      } else if (old?.paymentExpiresAt) item.paymentExpiresAt = old.paymentExpiresAt;
      if (old?.status === 'Confirmed' && item.status === 'Picked up' && old.type.startsWith('Vehicle')) {
        const pickup = Date.parse(old.pickupAt || '');
        if (!Number.isFinite(pickup) || currentTime < pickup - 15 * 60000 || currentTime > pickup + 15 * 60000) throw Object.assign(new Error('Pickup is only allowed within 15 minutes of the reserved time.'), { status: 409 });
      }
      if (old?.status === 'Picked up' && Number(item.hours) !== Number(old.hours)) {
        const addedHours = Number(item.hours) - Number(old.hours), end = Date.parse(old.pickupAt) + Number(item.hours) * 3600000;
        if (!Number.isInteger(addedHours) || addedHours < 1 || addedHours > 3 || !Number.isFinite(end)) throw Object.assign(new Error('Choose a valid extension of up to 3 hours.'), { status: 400 });
        if (next.some(other => String(other.id) !== String(item.id) && (other.vehicleId === old.vehicleId || other.name === old.name) && ['Confirmed', 'Picked up'].includes(other.status) && Date.parse(other.pickupAt) < end && Date.parse(other.pickupAt) + Number(other.hours || 1) * 3600000 > Date.parse(old.pickupAt))) throw Object.assign(new Error('The extension conflicts with another confirmed booking.'), { status: 409 });
        const destination = hubs.find(hub => hub.name === (old.returnHub || old.hub));
        if (!hasParking(destination, settings[destination?.name], active(), end, end + 60_000, currentTime)) throw Object.assign(new Error('The return Hub has no parking at the extended return time.'), { status: 409 });
      }
      if (old && old.status === 'Confirmed' && ['Cancelled', 'Expired'].includes(item.status) && old.type.startsWith('Vehicle')) {
        const hub = hubs.find(value => value.name === old.hub), inventory = settings[old.hub] ||= {};
        inventory.availableVehicles = Math.min(hub?.vehicles || 0, (inventory.availableVehicles || 0) + 1);
      } else if (old && old.status === 'Picked up' && item.status === 'Completed' && old.type.startsWith('Vehicle')) {
        const destination = item.returnHub || old.returnHub || old.hub, hub = hubs.find(value => value.name === destination), inventory = settings[destination] ||= {};
        if (!hub || hub.vehicles - (inventory.availableVehicles || 0) < 1 || !hasParking(hub, inventory, active(), currentTime, currentTime + 60_000, currentTime)) throw Object.assign(new Error('No parking capacity remains at the return hub.'), { status: 409 });
        inventory.availableVehicles++;
        if (old.vehicleId) (shared.vehicleLocations ||= {})[old.vehicleId] = destination;
      } else if (old && old.status !== item.status && !((old.status === 'AwaitingPayment' && item.status === 'Cancelled') || (old.status === 'Confirmed' && item.status === 'Picked up') || (old.status === 'Picked up' && item.status === 'Completed') || (old.status === 'Confirmed' && ['Cancelled', 'Expired'].includes(item.status)))) {
        throw Object.assign(new Error('Invalid reservation status change.'), { status: 400 });
      }
      item.ownerId = user.id;
      item.createdAt = old ? old.createdAt : new Date(now()).toISOString();
    }
    shared.reservations = [...otherUsers, ...next];
    shared.chargingSessions ||= [];
    for (const item of next.filter(value => value.type.startsWith('Charging'))) {
      const reservationId = String(item.id), id = `session-${user.id}-${reservationId}`;
      const old = oldById.get(reservationId);
      if (!old) {
        const vehicle = item.name.replace(/^Charging · /, '');
        shared.chargingSessions.push({ id, reservationId, ownerId: user.id, vehicle, hub: item.hub, charger: `${item.hub} · ${item.connector}`, chargerStatus: 'Available', status: 'Awaiting connection', energy: '0.0 kWh', ratePerKwh: Number(item.ratePerKwh) || 3500, estimatedCompletion: item.chargingEnd });
      } else if (old.status !== 'Cancelled' && item.status === 'Cancelled') {
        const session = shared.chargingSessions.find(session => session.ownerId === user.id && session.reservationId === reservationId);
        if (session?.status === 'Charging') throw Object.assign(new Error('An active charging session must be stopped by an operator.'), { status: 409 });
        if (session?.status === 'Awaiting connection') session.status = 'Cancelled';
        shared.chargingSchedule = shared.chargingSchedule.filter(row => row.id !== session?.id);
      }
    }
    const previousIncidents = (shared.incidents || []).filter(item => item.ownerId === user.id), oldIncidents = new Map(previousIncidents.map(item => [String(item.id), item]));
    const incidents = Array.isArray(input.incidents) ? input.incidents : [];
    for (const item of previousIncidents) if (!incidents.some(value => String(value.id) === String(item.id))) incidents.push(item);
    shared.incidents = [...(shared.incidents || []).filter(item => item.ownerId !== user.id), ...incidents.map(item => oldIncidents.get(String(item.id)) || { ...item, ownerId: user.id, priority: 'Medium', status: 'Submitted', outcome: 'Awaiting operator review' })];
    for (const incident of incidents.filter(item => !oldIncidents.has(String(item.id)))) shared.alerts = [...(shared.alerts || []), { id: `incident-${incident.id}`, title: incident.title, detail: incident.detail, hub: incident.hub, priority: 'Medium', status: 'Open', outcome: '', ownerId: user.id }];
    await writeShared(shared);
    const notifications = new Map((personal.notifications || []).map(item => [String(item.id), item]));
    for (const item of Array.isArray(input.notifications) ? input.notifications : []) notifications.set(String(item.id), { ...notifications.get(String(item.id)), ...item });
    const savedPersonal = { ...personal, notifications: [...notifications.values()], noticeReads: input.noticeReads || personal.noticeReads || {}, profile: input.profile, sessionStatus: input.sessionStatus };
    await writeUserState(user.id, savedPersonal);
    return shared.sharedRevision;
  });
  const readAccounts = async () => ephemeral ? memoryAccounts : JSON.parse(await readFile(accountsFile, 'utf8').catch(error => error.code === 'ENOENT' ? '[]' : Promise.reject(error)));
  const writeAccounts = async accounts => {
    if (ephemeral) { memoryAccounts = accounts; return; }
    await mkdir(path.dirname(accountsFile), { recursive: true });
    const temp = `${accountsFile}.${process.pid}.tmp`;
    await writeFile(temp, JSON.stringify(accounts)); await rename(temp, accountsFile);
  };
  const roleCookie = role => role === 'Operator' ? 'sid-operator' : 'sid-user';
  const cookieValue = (req, name) => req.headers.cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(`${name}=`))?.slice(name.length + 1);
  const userFor = req => {
    const role = req.headers['x-app-role'];
    if (role === 'none') return null;
    if (role && !['User', 'Operator'].includes(role)) return null;
    const roleSessions = [cookieValue(req, 'sid-user'), cookieValue(req, 'sid-operator')].filter(Boolean);
    const id = role
      ? cookieValue(req, roleCookie(role)) || cookieValue(req, 'sid')
      : cookieValue(req, 'sid') || (roleSessions.length === 1 ? roleSessions[0] : null), session = id && sessions.get(id);
    if (!session || session.expires < Date.now() || role && session.user.role !== role) return null;
    return session.user;
  };
  const setSession = (req, res, user) => {
    const id = randomBytes(32).toString('hex'), secure = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https' ? '; Secure' : '';
    sessions.set(id, { user, expires: Date.now() + 86400000 });
    res.setHeader('set-cookie', [`${roleCookie(user.role)}=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400${secure}`, `sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure}`]);
  };
  const readBody = async req => {
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) throw Object.assign(new Error('Request is too large'), { status: 413 }); }
    try { return JSON.parse(raw); } catch { throw Object.assign(new Error('Invalid JSON'), { status: 400 }); }
  };
  const expireServerReservations = () => serializeStateWrite(async () => {
    const shared = await readShared(), currentTime = now(), expiring = (shared.reservations || []).filter(item => item.status === 'Confirmed' && item.pickupAt && currentTime > new Date(item.pickupAt).getTime() + 15 * 60000);
    const expired = expireReservationRows(shared.reservations, currentTime);
    const unpaid = shared.reservations.filter(item => item.status === 'AwaitingPayment' && paymentExpiry(item) <= currentTime);
    if (!expired && !unpaid.length) return;
    unpaid.forEach(item => { item.status = 'Expired'; });
    for (const item of expiring.filter(value => value.type.startsWith('Vehicle'))) {
      const hub = shared.hubs.find(value => value.name === item.hub), inventory = shared.hubSettings[item.hub] ||= {};
      inventory.availableVehicles = Math.min(hub?.vehicles || 0, (Number(inventory.availableVehicles) || 0) + 1);
    }
    await writeShared(shared);
  });
  const expiryTimer = setInterval(() => expireServerReservations().catch(() => {}), 5_000);
  expiryTimer.unref?.();
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) res.setHeader('cache-control', 'no-store');
    if (url.pathname === '/api/session' && req.method === 'GET') {
      const user = userFor(req); res.writeHead(user ? 200 : 401, { 'content-type': 'application/json' }); res.end(JSON.stringify(user || { error: 'Sign in required' })); return;
    }
    if (url.pathname === '/api/register' && req.method === 'POST' || url.pathname === '/api/login' && req.method === 'POST') {
      const key = req.socket.remoteAddress || 'unknown', recent = authAttempts.get(key) || [];
      const active = recent.filter(time => time > Date.now() - 60000);
      if (active.length >= 8) { res.writeHead(429, { 'content-type': 'application/json' }); res.end('{"error":"Too many attempts. Try again shortly."}'); return; }
      active.push(Date.now()); authAttempts.set(key, active);
      try {
        const data = await readBody(req);
        if (!data || typeof data !== 'object' || Array.isArray(data)) throw Object.assign(new Error('Invalid account data.'), { status: 400 });
        const email = String(data.email || '').trim().toLowerCase(), password = String(data.password || ''), accounts = await readAccounts();
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length > 256) throw Object.assign(new Error('Enter a valid email address and password.'), { status: 400 });
        let account;
        if (url.pathname === '/api/register') {
          if (password.length < 10) throw Object.assign(new Error('Password must contain at least 10 characters.'), { status: 400 });
          if (accounts.some(item => item.email === email)) throw Object.assign(new Error('An account already exists for this email.'), { status: 409 });
          const salt = randomBytes(16).toString('hex');
          account = { id: randomUUID(), email, role: operatorEmails.includes(email) ? 'Operator' : 'User', salt, passwordHash: scryptSync(password, salt, 64).toString('hex') };
          accounts.push(account); await writeAccounts(accounts);
        } else {
          account = accounts.find(item => item.email === email);
          const salt = account?.salt || 'invalid-account-salt', actual = scryptSync(password, salt, 64), expected = Buffer.from(account?.passwordHash || '00'.repeat(64), 'hex');
          if (!account || !timingSafeEqual(actual, expected)) throw Object.assign(new Error('Email or password is incorrect.'), { status: 401 });
        }
        const user = { id: account.id, email: account.email, role: account.role };
        setSession(req, res, user); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(user));
      } catch (error) { res.writeHead(error.status || 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: error.status ? error.message : 'Account service unavailable.' })); }
      return;
    }
    if (url.pathname === '/api/logout' && req.method === 'POST') {
      const role = req.headers['x-app-role'], names = role && ['User', 'Operator'].includes(role) ? [roleCookie(role), 'sid'] : ['sid'];
      names.map(name => cookieValue(req, name)).filter(Boolean).forEach(id => sessions.delete(id));
      res.setHeader('set-cookie', names.map(name => `${name}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`)); res.writeHead(204); res.end(); return;
    }
    const payment = url.pathname.match(/^\/api\/reservations\/([^/]+)\/pay$/);
    if (payment) {
      if (req.method !== 'POST') { res.writeHead(405, { allow: 'POST' }); res.end(); return; }
      const user = userFor(req);
      if (requireAuth && !user) { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":"Sign in required"}'); return; }
      try {
        const result = await serializeStateWrite(async () => {
          const shared = await readShared(), id = decodeURIComponent(payment[1]);
          const reservation = (shared.reservations || []).find(item => String(item.id) === id && item.ownerId === user?.id);
          if (!reservation) throw Object.assign(new Error('Reservation not found.'), { status: 404 });
          if (reservation.status !== 'AwaitingPayment' || !reservation.type.startsWith('Vehicle')) throw Object.assign(new Error('Reservation is not awaiting payment.'), { status: 409 });
          if (paymentExpiry(reservation) <= now()) throw Object.assign(new Error('The payment hold expired. Create a new reservation.'), { status: 409 });
          if (reservation.pickupAt && Date.now() > Date.parse(reservation.pickupAt) + 15 * 60000) throw Object.assign(new Error('The pickup window has passed. Create a new reservation.'), { status: 409 });
          if (reservation.vehicleId) {
            const vehicle = demoVehicles(shared.hubs, shared.vehicleLocations).find(item => item.id === reservation.vehicleId);
            if (!vehicle || vehicle.hub !== reservation.hub || vehicle.type !== reservation.vehicleType || vehicle.battery !== Number(reservation.battery) || vehicle.rangeKm !== Number(reservation.rangeKm) || shared.reservations.some(item => item !== reservation && item.vehicleId === reservation.vehicleId && ['Confirmed', 'Picked up'].includes(item.status))) throw Object.assign(new Error('The selected vehicle is no longer available. Choose another vehicle.'), { status: 409 });
          }
          const hub = shared.hubs.find(item => item.name === reservation.hub), inventory = shared.hubSettings[reservation.hub];
          if (!hub || !inventory?.resourceReported || inventory.availableVehicles < 1 || inventory.status === 'Suspended' || inventory.service === 'Restrict vehicle rentals') throw Object.assign(new Error('No vehicles remain at this hub.'), { status: 409 });
          const returnHub = shared.hubs.find(item => item.name === reservation.returnHub), returnSettings = shared.hubSettings[reservation.returnHub];
          const currentTime = now(), returnTime = Math.max(currentTime, expectedReturn(reservation, currentTime));
          if (!hasParking(returnHub, returnSettings, shared.reservations, returnTime, returnTime + 60_000, currentTime)) throw Object.assign(new Error('The selected return Hub has no available parking.'), { status: 409 });
          inventory.availableVehicles--;
          reservation.status = 'Confirmed';
          reservation.paymentStatus = 'Paid';
          reservation.paymentReference = randomUUID().slice(0, 8).toUpperCase();
          reservation.paidAt = new Date().toISOString();
          await writeShared(shared);
          return { reservation, amount: Math.ceil((Number(reservation.rate) || 25) * Number(reservation.hours || 1)) };
        });
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(result));
      } catch (error) {
        res.writeHead(error.status || 500, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: error.status ? error.message : 'Payment could not be recorded.' }));
      }
      return;
    }
    if (url.pathname === '/api/state') {
      const user = requireAuth ? userFor(req) : null;
      if (requireAuth && !user) { res.writeHead(401, { 'content-type': 'application/json' }); res.end('{"error":"Sign in required"}'); return; }
      if (req.method === 'GET') {
        if (user) {
          try {
            await expireServerReservations();
            const [shared, personal] = await Promise.all([readShared(), readUserState(user.id)]);
            const state = Object.keys(shared).length || Object.keys(personal).length ? stateFor(user, shared, personal) : null;
            res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(state));
          } catch { res.writeHead(500); res.end('Could not read account state'); }
          return;
        }
        if (ephemeral) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(memoryState)); return; }
        try { const state = await readFile(dataFile, 'utf8'); res.writeHead(200, { 'content-type': 'application/json' }); res.end(state); }
        catch (error) { if (error.code === 'ENOENT') { res.writeHead(200, { 'content-type': 'application/json' }); res.end('null'); } else { res.writeHead(500); res.end('Could not read demo state'); } }
        return;
      }
      if (req.method !== 'PUT') { res.writeHead(405, { allow: 'GET, PUT' }); res.end(); return; }
      let raw = '';
      try {
        for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) { res.writeHead(413); res.end('State is too large'); return; } }
        const state = JSON.parse(raw);
        if (!state || typeof state !== 'object' || Array.isArray(state)) { res.writeHead(400); res.end('State must be a JSON object'); return; }
        if (user) {
          const sharedRevision = await saveAccountState(user, state);
          res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ saved: true, sharedRevision })); return;
        }
        if (ephemeral) { if (user) memoryState = { ...memoryState, [user.id]: state }; else memoryState = state; res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"saved":true}'); return; }
        await mkdir(path.dirname(dataFile), { recursive: true });
        const tempFile = `${dataFile}.${process.pid}.tmp`;
        await writeFile(tempFile, JSON.stringify(state));
        await rename(tempFile, dataFile);
        res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"saved":true}');
      } catch (error) { const status = error.status || (error instanceof SyntaxError ? 400 : 500); res.writeHead(status); res.end(error.status || error instanceof SyntaxError ? error.message : 'Could not save demo state'); }
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname === '/' ? '/ui/Submit2-UI-Design.html' : url.pathname); }
    catch { res.writeHead(400); res.end(); return; }
    const assets = { '/ui/Submit2-UI-Design.html': 'src/client/index.html', '/ui/app.js': 'src/client/app.js', '/ui/core/api-client.mjs': 'src/client/core/api-client.mjs', '/ui/core/router.mjs': 'src/client/core/router.mjs', '/ui/core/view-mode.mjs': 'src/client/core/view-mode.mjs', '/ui/features/address-search.mjs': 'src/client/features/address-search.mjs', '/ui/features/address-flow.mjs': 'src/client/features/address-flow.mjs', '/ui/features/renderers.mjs': 'src/client/features/renderers.mjs', '/ui/features/auth.mjs': 'src/client/features/auth.mjs', '/ui/features/simulation.mjs': 'src/client/features/simulation.mjs', '/ui/features/user-actions.mjs': 'src/client/features/user-actions.mjs', '/ui/features/operator-actions.mjs': 'src/client/features/operator-actions.mjs', '/ui/role-pages.html': 'src/client/role-pages.html', '/ui/styles.css': 'src/client/styles.css', '/ui/domain.js': 'src/shared/domain.js', '/app.js': 'src/client/app.js', '/domain.js': 'src/shared/domain.js' };
    if (!assets[pathname]) { res.writeHead(404); res.end('Not found'); return; }
    const file = path.resolve(root, assets[pathname]);
    if (file !== root && !file.startsWith(`${root}${path.sep}`)) { res.writeHead(403); res.end(); return; }
    try {
      const content = await readFile(file);
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(req.method === 'HEAD' ? undefined : content);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  server.on('close', () => clearInterval(expiryTimer));
  return server;
}

module.exports = { createServer };
