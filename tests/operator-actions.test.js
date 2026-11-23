const test = require('node:test');
const assert = require('node:assert/strict');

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

test('approving a transfer moves inventory only when destination capacity is available', async () => {
  const { initializeOperatorActions } = await import('../src/client/features/operator-actions.mjs');
  let clickHandler;
  const transfer = { id: 1, from: 'A', to: 'B', count: 2, status: 'Pending' };
  const state = {
    transfers: [transfer], hubs: [{ name: 'B', vehicles: 5 }],
    hubSettings: { A: { resourceReported: true, availableVehicles: 3 }, B: { resourceReported: true, availableVehicles: 4 } }
  };
  initializeOperatorActions({
    document: { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; } }, state,
    message() {}, notify() {}, save() {}, renderTransfers() {}, renderHubSettings() {}, renderNetwork() {}, renderHubDiscovery() {}
  });
  clickHandler({ target: { closest: () => ({ dataset: { ui: 'approve-transfer', id: '1' } }) } });
  assert.equal(transfer.status, 'Pending');
  assert.equal(state.hubSettings.A.availableVehicles, 3);
  state.hubSettings.B.availableVehicles = 2;
  clickHandler({ target: { closest: () => ({ dataset: { ui: 'approve-transfer', id: '1' } }) } });
  assert.equal(transfer.status, 'Approved');
  assert.equal(state.hubSettings.A.availableVehicles, 1);
  assert.equal(state.hubSettings.B.availableVehicles, 4);
});
