const test = require('node:test');
const assert = require('node:assert/strict');

test('simulation feature displays validation beside the projection without a toast', async () => {
  const { initializeSimulation } = await import('../src/client/features/simulation.mjs');
  let click, change;
  const numberField = value => ({ value, setAttribute(key, result) { this[key] = result; }, removeAttribute(key) { delete this[key]; } });
  const fields = { simulationHub: { value: 'Hub A' }, scenarioVehicles: numberField('-1'), averageSpeed: numberField('25'), bookingDelta: numberField('10'), scenarioWeather: { value: 'Clear' }, simulationResult: { textContent: '' } };
  const document = { addEventListener(type, handler) { if (type === 'click') click = handler; else change = handler; }, getElementById: id => fields[id], querySelector: () => ({ textContent: 'Metro arrival surge' }), querySelectorAll: () => [] };
  initializeSimulation({ document, state: { reservations: [] }, domain: {}, networkSnapshot: () => [{ name: 'Hub A' }] });
  click({ target: { closest: () => ({ id: 'simulate', closest: () => null }) } });
  assert.equal(fields.simulationResult.textContent, 'Check vehicle, speed, and booking inputs.');
  assert.equal(typeof change, 'function');
});
