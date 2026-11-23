const test = require('node:test');
const assert = require('node:assert/strict');

test('operator tables show explicit empty states for seeded-empty lists', async () => {
  const { createRenderers } = await import('../src/client/features/renderers.mjs');
  const rows = new Map(['#alerts tbody', '#alerts .notice', '#transfersBody', '#sessions tbody', '#schedule tbody'].map(selector => [selector, { innerHTML: '', textContent: '' }]));
  const ids = new Map([['noticesBody', { innerHTML: '' }]]);
  const feature = createRenderers({
    state: { alerts: [], incidents: [], transfers: [], chargingSessions: [], chargingSchedule: [], notices: [], reservations: [], hubs: [], hubSettings: {} },
    MobilityDomain: {}, esc: String, freeParking: () => 0, currentTariff: () => 0, filterVehicles() {},
    document: { querySelector: selector => rows.get(selector), getElementById: id => ids.get(id) }
  });
  feature.renderIncidents(); feature.renderTransfers(); feature.renderChargingSessions(); feature.renderChargingSchedule(); feature.renderNotices();
  for (const text of ['No alerts to review', 'No vehicle transfers', 'No charging sessions', 'No charging schedule', 'No published service notices']) {
    assert.match([...rows.values(), ...ids.values()].map(row => row.innerHTML).join(' '), new RegExp(text));
  }
});
