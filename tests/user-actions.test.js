const test = require('node:test');
const assert = require('node:assert/strict');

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
