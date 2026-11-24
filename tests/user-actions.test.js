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
