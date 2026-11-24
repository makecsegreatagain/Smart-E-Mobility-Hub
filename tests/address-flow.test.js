const test = require('node:test');
const assert = require('node:assert/strict');

test('journey planning requires confirming origin and destination before enabling route search', async () => {
  const { initializeAddressFlows } = await import('../src/client/features/address-flow.mjs');
  const elements = Object.fromEntries(['routeOrigin', 'routeDestination', 'routeDestinationGroup', 'confirmRouteOrigin', 'confirmRouteDestination', 'routeOriginStatus', 'routeDestinationStatus', 'routeBtn', 'journeyResult'].map(id => [id, { id, dataset: {}, value: '', hidden: id === 'routeDestinationGroup', disabled: id === 'routeBtn', textContent: '', setAttribute() {}, removeAttribute() {}, focus() {} }]));
  let clickHandler;
  const document = { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; }, getElementById: id => elements[id] };
  const addressSearch = { async pointForAddress(value) { return { lat: value === 'Campus' ? 10.87 : 10.88, lon: 106.8, label: value }; } };
  initializeAddressFlows({ document, window: {}, state: { hubs: [], hubSettings: {} }, addressSearch, domain: {}, esc: String, freeParking() {}, chargerCount() {}, availableChargingSlots() {}, showPage() {}, filterVehicles() {}, message() {}, initJourneyMap() {}, getJourneyMap() {}, getJourneyOverlays() {} });
  const click = async id => clickHandler({ target: { closest: () => elements[id] }, stopImmediatePropagation() {} });
  elements.routeOrigin.value = 'Campus';
  await click('confirmRouteOrigin');
  assert.equal(elements.routeDestinationGroup.hidden, false);
  assert.equal(elements.routeOrigin.disabled, true);
  assert.equal(elements.routeBtn.disabled, true);
  elements.routeDestination.value = 'Suoi Tien';
  await click('confirmRouteDestination');
  assert.equal(elements.routeDestination.disabled, true);
  assert.equal(elements.routeBtn.disabled, false);
});
