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

test('delivered service notices render once in the user notification list', async () => {
  const { createRenderers } = await import('../src/client/features/renderers.mjs');
  const list = { innerHTML: '' }, bell = { querySelector: () => null, insertAdjacentHTML() {} };
  const notice = { id: 'n1', title: 'Service update', message: 'Hub closed', target: 'All users', status: 'Published', updated: 'Today' };
  const feature = createRenderers({
    state: { role: 'User', notices: [notice], notifications: [{ id: 'notice-n1', noticeId: 'n1', title: notice.title, body: notice.message, when: notice.updated, read: false }], noticeReads: {}, reservations: [], alerts: [] },
    MobilityDomain: { noticesForUser: () => [notice] }, esc: String, freeParking() {}, currentTariff() {}, filterVehicles() {},
    document: { querySelector: selector => selector === '#notifications .activity' ? list : null, getElementById: id => id === 'notif' ? bell : null }
  });
  feature.renderNotifications();
  assert.equal((list.innerHTML.match(/class="event notification-event"/g) || []).length, 1);
});

test('service notices appear in the user overview activity feed', async () => {
  const { createRenderers } = await import('../src/client/features/renderers.mjs');
  const stats = Array.from({ length: 4 }, () => ({ textContent: '', innerHTML: '', nextElementSibling: { textContent: '' } }));
  const hubList = { innerHTML: '' }, activity = { innerHTML: '' }, ids = { overviewDate: {}, greetingText: {} };
  const notice = { id: 'n2', title: 'Hub service notice', message: 'Hub closed', target: 'All users', status: 'Published', updated: 'Today' };
  const feature = createRenderers({
    state: { role: 'User', hubs: [], hubSettings: {}, reservations: [], notifications: [], notices: [notice], noticeReads: {} },
    MobilityDomain: { noticesForUser: () => [notice] }, esc: String, freeParking() { return 0; }, currentTariff() {}, filterVehicles() {},
    document: { querySelectorAll: () => stats, querySelector: selector => selector.includes('.hublist') ? hubList : activity, getElementById: id => ids[id] }
  });
  feature.renderOverview();
  assert.match(activity.innerHTML, /Hub service notice/);
});
