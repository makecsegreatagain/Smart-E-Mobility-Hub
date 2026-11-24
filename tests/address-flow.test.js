const test = require('node:test');
const assert = require('node:assert/strict');

test('journey planning requires confirming origin and destination before enabling route search', async () => {
  const { initializeAddressFlows } = await import('../src/client/features/address-flow.mjs');
  const elements = Object.fromEntries(['routeOrigin', 'routeDestination', 'routeDestinationGroup', 'confirmRouteOrigin', 'confirmRouteDestination', 'routeOriginStatus', 'routeDestinationStatus', 'routeBtn', 'journeyResult', 'journeyFindVehicle', 'pickOriginOnMap', 'pickDestinationOnMap'].map(id => [id, { id, dataset: {}, value: '', hidden: ['routeDestinationGroup', 'journeyFindVehicle'].includes(id), disabled: id === 'routeBtn', textContent: '', setAttribute() {}, removeAttribute() {}, focus() {} }]));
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

test('map-picked A and B route to nearby hubs, then prefill Find a vehicle', async () => {
  const { initializeAddressFlows } = await import('../src/client/features/address-flow.mjs');
  const ids = ['routeOrigin', 'routeDestination', 'routeDestinationGroup', 'confirmRouteOrigin', 'confirmRouteDestination', 'routeOriginStatus', 'routeDestinationStatus', 'routeBtn', 'journeyResult', 'journeyFindVehicle', 'pickOriginOnMap', 'pickDestinationOnMap', 'findAddress', 'findDestination', 'findPurpose', 'vehicleTypeFilter', 'minimumBattery', 'minimumRange', 'journeyVehicleType', 'findHubResults'];
  const elements = Object.fromEntries(ids.map(id => [id, { id, dataset: {}, value: id === 'journeyVehicleType' ? 'Electric motorcycle' : '', hidden: ['routeDestinationGroup', 'journeyFindVehicle', 'findHubResults'].includes(id), disabled: id === 'routeBtn', textContent: '', setAttribute() {}, removeAttribute() {}, focus() {} }]));
  const originHub = { name: 'Hub A prime', lat: 10.87, lon: 106.8 }, destinationHub = { name: 'Hub B prime', lat: 10.88, lon: 106.8 };
  const hubs = [originHub, destinationHub];
  const state = { hubs, hubSettings: { 'Hub A prime': { availableVehicles: 2 }, 'Hub B prime': { availableVehicles: 1 } } };
  let clickHandler, mapClick, selectedPage, filteredHub;
  const map = { on(type, handler) { if (type === 'click') mapClick = handler; }, fitBounds() {} };
  const overlays = { clearLayers() {} };
  const leaflet = { marker() { return { bindPopup() { return this; }, addTo() { return this; } }; }, polyline() { return { addTo() { return this; } }; } };
  const document = { addEventListener(type, handler) { if (type === 'click') clickHandler = handler; }, getElementById: id => elements[id] };
  const addressSearch = {
    nearestHubs(point, predicate) { const hub = point.lat < 10.875 ? originHub : destinationHub; return predicate(hub) ? [{ hub, distance: 0.4 }] : []; },
    async getRoadRoute(points) { return { geometry: { coordinates: points.map(({ lon, lat }) => [lon, lat]) }, distance: 4500, duration: 900 }; }
  };
  const flow = initializeAddressFlows({ document, window: { L: leaflet }, state, addressSearch, domain: { isCampusPoint: () => true }, esc: String, freeParking: () => 3, chargerCount() {}, availableChargingSlots() {}, showPage(page) { selectedPage = page; }, filterVehicles(hub) { filteredHub = hub; }, message() {}, initJourneyMap() {}, getJourneyMap: () => map, getJourneyOverlays: () => overlays });
  const click = async id => clickHandler({ target: { closest: () => elements[id] }, stopImmediatePropagation() {} });
  await click('pickOriginOnMap');
  mapClick({ latlng: { lat: 10.87, lng: 106.799 } });
  await click('pickDestinationOnMap');
  mapClick({ latlng: { lat: 10.88, lng: 106.801 } });
  await click('routeBtn');
  assert.match(elements.journeyResult.textContent, /A′.*Hub A prime.*B′.*Hub B prime/s);
  assert.equal(elements.journeyFindVehicle.hidden, false);
  await click('journeyFindVehicle');
  assert.equal(selectedPage, 'find');
  assert.match(elements.findAddress.value, /^Map pin/);
  assert.match(elements.findDestination.value, /^Map pin/);
  assert.equal(filteredHub, 'Hub A prime');
  assert.equal(flow.preferredReturnHub(), 'Hub B prime');
  assert.equal(flow.requiredJourneyRange(), 4.5);
});
