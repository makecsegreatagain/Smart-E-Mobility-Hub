const test = require('node:test');
const assert = require('node:assert/strict');
const domain = require('../src/shared/domain.js');

test('operator hub edit action opens the form for the selected hub', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  let clickHandler, modalArgs, selectedAction;
  const state = { hubs: [{ name: 'Campus', location: 'Thu Duc' }] };
  initializeOperatorActions({
    document: { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; } },
    state,
    modal: (...args) => { modalArgs = args; },
    setAction: value => { selectedAction = value; },
    esc: value => String(value)
  });
  clickHandler({ target: { closest: () => ({ dataset: { ui: 'edit-hub', hub: 'Campus' } }) } });
  assert.equal(modalArgs[0], 'Edit mobility hub');
  assert.deepEqual(selectedAction, { kind: 'edit-hub', name: 'Campus' });
  assert.match(modalArgs[3], /value="Thu Duc"/);
});

test('confirming a hub edit persists the selected location', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  const state = { hubs: [{ name: 'Campus', location: 'Old location' }] };
  let saved = 0;
  const feature = initializeOperatorActions({
    document: { addEventListener() {} }, state, modal() {}, setAction() {}, message() {}, notify() {},
    save() { saved++; }, closeModal() {}, renderHubSettings() {}
  });
  assert.equal(await feature.confirm({ kind: 'edit-hub', name: 'Campus' }, { location: 'New location' }), true);
  assert.equal(state.hubs[0].location, 'New location');
  assert.equal(saved, 1);
});

test('new operator hubs require VNU campus coordinates', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  const state = { hubs: [] };
  let saved = 0, notice = '';
  const feature = initializeOperatorActions({
    document: { addEventListener() {} }, state, domain, closeModal() {}, message(value) { notice = value; }, notify() {},
    save() { saved++; }, renderHubSettings() {}
  });
  assert.equal(await feature.confirm({ kind: 'add-hub' }, { name: 'VNU Gate Hub', location: 'VNU campus', lat: '10.8780', lon: '106.8070' }), true);
  assert.ok(state.hubs[0] instanceof domain.MobilityHub);
  assert.deepEqual({ ...state.hubs[0] }, { name: 'VNU Gate Hub', location: 'VNU campus', lat: 10.878, lon: 106.807, vehicles: 0, parking: 0, chargers: 0 });
  assert.equal(saved, 1);
  await feature.confirm({ kind: 'add-hub' }, { name: 'Outside Hub', location: 'District 10', lat: '10.7721', lon: '106.6597' });
  assert.equal(state.hubs.length, 1);
  assert.match(notice, /inside the VNU campus area/);
});

test('notice, transfer, and hub forms set actions accepted by confirm', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  let clickHandler;
  const actions = [];
  initializeOperatorActions({
    document: { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; } },
    state: { hubs: [{ name: 'Campus', location: 'Thu Duc' }] },
    modal() {}, setAction: action => actions.push(action), hubOptions: () => '<option>Campus</option>', esc: value => String(value)
  });
  for (const [ui, expected] of [['new-notice', 'notice'], ['transfer', 'transfer'], ['add-hub', 'add-hub']]) {
    clickHandler({ target: { closest: () => ({ dataset: { ui } }) } });
    assert.deepEqual(actions.at(-1), { kind: expected });
  }
});

test('confirming a service notice publishes and renders it', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  const state = { notices: [] };
  let saved = 0, rendered = 0;
  const feature = initializeOperatorActions({
    document: { addEventListener() {} }, state, closeModal() {}, message() {}, notify() {},
    save() { saved++; }, renderNotices() { rendered++; }
  });
  assert.equal(await feature.confirm({ kind: 'notice' }, { title: 'Service update', target: 'Campus users', message: 'Hub temporarily closed' }), true);
  assert.equal(state.notices[0].title, 'Service update');
  assert.equal(state.notices[0].target, 'Campus users');
  assert.equal(state.notices[0].message, 'Hub temporarily closed');
  assert.equal(state.notices[0].status, 'Published');
  assert.equal(saved, 1);
  assert.equal(rendered, 1);
});

test('approving a transfer checks capacity and leaves inventory changes to the server', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  let clickHandler;
  const transfer = { id: 1, from: 'A', to: 'B', count: 2, status: 'Pending' };
  const state = {
    transfers: [transfer], hubs: [{ name: 'B', vehicles: 5 }],
    hubSettings: { A: { resourceReported: true, availableVehicles: 3 }, B: { resourceReported: true, availableVehicles: 4 } }
  };
  initializeOperatorActions({
    document: { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; } }, state,
    message() {}, notify() {}, save: async () => true, renderTransfers() {}, renderHubSettings() {}, renderNetwork() {}, renderHubDiscovery() {}
  });
  clickHandler({ target: { closest: () => ({ dataset: { ui: 'approve-transfer', id: '1' } }) } });
  assert.equal(transfer.status, 'Pending');
  assert.equal(state.hubSettings.A.availableVehicles, 3);
  state.hubSettings.B.availableVehicles = 2;
  clickHandler({ target: { closest: () => ({ dataset: { ui: 'approve-transfer', id: '1' } }) } });
  assert.equal(transfer.status, 'Approved');
  assert.equal(state.hubSettings.A.availableVehicles, 3);
  assert.equal(state.hubSettings.B.availableVehicles, 2);
});
