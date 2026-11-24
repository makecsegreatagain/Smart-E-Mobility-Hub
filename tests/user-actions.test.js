const test = require('node:test');
const assert = require('node:assert/strict');
const domain = require('../src/shared/domain.js');

test('reservation feature owns cancellation prompts and exposes confirm handling', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  let clickHandler, opened, savedAction;
  const document = { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; } };
  const feature = initializeUserActions({ document, state: { reservations: [{ id: 7 }] }, domain: {}, modal: (...args) => { opened = args; }, setAction: value => { savedAction = value; } });
  clickHandler({ target: { closest: () => ({ dataset: { cancel: '7' } }) }, stopImmediatePropagation() {} });
  assert.equal(opened[0], 'Cancel reservation?');
  assert.deepEqual(savedAction, { kind: 'cancel', id: 7 });
  assert.equal(typeof feature.confirm, 'function');
});

test('vehicle suitability blocks a vehicle with no usable range before booking', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  let notice = '', opened = false;
  const feature = initializeUserActions({
    document: { addEventListener() {} }, state: { hubSettings: { Campus: { availableVehicles: 1 } } }, domain,
    modal() { opened = true; }, message(value) { notice = value; }
  });
  feature.handleClick({ target: { closest: () => ({ dataset: { book: 'Electric motorcycle', vehicleId: 'v1', hub: 'Campus', battery: '0', range: '0' } }) }, stopImmediatePropagation() {} });
  assert.equal(opened, false);
  assert.match(notice, /not suitable/);
});

test('reservation cancel action uses the Reservation state transition', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  const reservation = { id: 7, type: 'Vehicle rental', status: 'AwaitingPayment' };
  const feature = initializeUserActions({
    document: { addEventListener() {} }, state: { reservations: [reservation] }, domain,
    closeModal() {}, save() {}, renderReservations() {}, renderNotifications() {}, notify() {}
  });
  assert.equal(await feature.confirm({ kind: 'cancel', id: 7 }, {}), true);
  assert.equal(reservation.status, 'Cancelled');
});

test('parking accepts a start time in the current datetime-local minute', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  const fixed = new Date(2026, 10, 24, 14, 9, 45);
  const localMinute = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const start = localMinute(fixed), end = localMinute(new Date(fixed.getTime() + 3 * 60 * 60_000));
  const RealDate = global.Date, RealFormData = global.FormData;
  global.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [fixed])); } static now() { return fixed.getTime(); } };
  global.FormData = class { constructor() {} [Symbol.iterator]() { return [['start', start], ['end', end], ['hub', 'Campus'], ['vehicle', 'Electric']][Symbol.iterator](); } };
  const state = { hubs: [{ name: 'Campus', parking: 10 }], reservations: [], hubSettings: {} };
  let notice = '', page;
  const feature = initializeUserActions({
    document: { addEventListener() {} }, state, domain: {},
    message(value) { notice = value; }, freeParking: () => 1,
    intervalOverlaps: () => false, currentTariff: () => 5000,
    save: async () => true, renderReservations() {}, renderNotifications() {}, notify() {}, showPage(value) { page = value; }
  });
  try {
    assert.equal(await feature.handleSubmit({ target: { id: 'parkingForm', reportValidity: () => true }, preventDefault() {}, stopImmediatePropagation() {} }), true);
    assert.match(notice, /Parking space reserved at Campus/);
    assert.equal(page, 'reservations');
    assert.equal(state.reservations.length, 1);
  } finally {
    global.Date = RealDate;
    global.FormData = RealFormData;
  }
});

test('parking allows overlapping bookings while the hub still has slot capacity', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  const startDate = new Date(Date.now() + 10 * 60_000); startDate.setSeconds(0, 0);
  const endDate = new Date(startDate.getTime() + 2 * 60 * 60_000);
  const localMinute = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}T${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const start = localMinute(startDate), end = localMinute(endDate);
  const RealFormData = global.FormData;
  global.FormData = class { constructor() {} [Symbol.iterator]() { return [['start', start], ['end', end], ['hub', 'Campus'], ['vehicle', 'Electric']][Symbol.iterator](); } };
  const state = { hubs: [{ name: 'Campus', parking: 10 }], hubSettings: { Campus: { occupiedParking: 0 } }, reservations: [{ hub: 'Campus', type: 'Parking · Private EV', status: 'Confirmed', parkingStart: start, parkingEnd: end }] };
  let notice = '';
  const feature = initializeUserActions({
    document: { addEventListener() {} }, state, domain: {},
    message(value) { notice = value; }, freeParking: () => 8,
    intervalOverlaps: (a, b, c, d) => new Date(a) < new Date(d) && new Date(b) > new Date(c), currentTariff: () => 5000,
    save() {}, renderReservations() {}, notify() {}, showPage() {}
  });
  try {
    await feature.handleSubmit({ target: { id: 'parkingForm', reportValidity: () => true }, preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(notice, '');
    assert.equal(state.reservations.length, 2);
  } finally { global.FormData = RealFormData; }
});

test('charging confirms and opens bookings only after a successful server save', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  for (const saved of [false, true]) {
    const messages = [], pages = [], inbox = [];
    let finishSave;
    const pending = new Promise(resolve => { finishSave = resolve; });
    const feature = initializeUserActions({
      document: { addEventListener() {} }, state: { reservations: [], hubSettings: {} }, domain,
      chargerCount: () => 1, currentTariff: () => 3500,
      save: () => pending, closeModal() {}, renderReservations() {}, renderNotifications() {},
      notify(text, announce = true) { inbox.push(text); if (announce) messages.push(text); },
      message: text => messages.push(text), showPage: page => pages.push(page)
    });
    const confirmation = feature.confirm({ kind: 'charge' }, {
      hub: 'Campus', vehicle: 'Electric motorcycle', connector: 'Type 2',
      when: new Date(Date.now() + 3_600_000).toISOString(), duration: '1'
    });
    assert.equal(inbox.length, 1);
    assert.deepEqual(messages, []);
    assert.deepEqual(pages, []);
    finishSave(saved);
    await confirmation;
    if (saved) assert.match(messages[0], /Charging request confirmed at Campus/);
    else assert.deepEqual(messages, []);
    assert.deepEqual(pages, saved ? ['reservations'] : []);
  }
});

test('the request charging button opens a booking form at an eligible Hub', async () => {
  const { initializeUserActions } = await import('../src/client/features/user-actions.mjs');
  let opened, action;
  const feature = initializeUserActions({
    document: { addEventListener() {}, getElementById: () => ({ value: 'Electric motorcycle' }) },
    state: { hubs: [{ name: 'Campus' }, { name: 'Unavailable' }], hubSettings: {} },
    chargerCount: hub => hub === 'Campus' ? 1 : 0,
    modal(...args) { opened = args; }, setAction(value) { action = value; }
  });
  feature.handleClick({ target: { closest: () => ({ id: 'newCharge', dataset: {} }) }, stopImmediatePropagation() {} });
  assert.deepEqual(action, { kind: 'charge' });
  assert.match(opened[3], /<option[^>]*>Campus<\/option>/);
  assert.doesNotMatch(opened[3], /Unavailable/);
});
