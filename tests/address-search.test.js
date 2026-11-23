const test = require('node:test');
const assert = require('node:assert/strict');

test('address suggestions are unique and stay inside the Ho Chi Minh City search area', async () => {
  const { addressCandidates } = await import('../src/client/features/address-search.mjs');
  const features = [
    { properties: { name: 'Campus Gate', street: 'Linh Trung' }, geometry: { coordinates: [106.8, 10.87] } },
    { properties: { name: 'Campus Gate', street: 'Linh Trung' }, geometry: { coordinates: [106.8, 10.87] } },
    { properties: { name: 'Outside HCMC' }, geometry: { coordinates: [107.1, 11.2] } }
  ];
  assert.deepEqual(addressCandidates(features), [{ lat: 10.87, lon: 106.8, label: 'Campus Gate, Linh Trung' }]);
});

test('short address queries clear suggestions and hide the campus fallback', async () => {
  const { createAddressSearch } = await import('../src/client/features/address-search.mjs');
  const search = createAddressSearch({ getHubs: () => [], estimateRoute: () => ({ distanceKm: 0 }) });
  let suggestions, fallback;
  search.suggestFindAddresses('', value => { suggestions = value; }, value => { fallback = value; });
  assert.deepEqual(suggestions, []);
  assert.equal(fallback, false);
});
