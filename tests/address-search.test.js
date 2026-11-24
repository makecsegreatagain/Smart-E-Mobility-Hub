const test = require('node:test');
const assert = require('node:assert/strict');

test('address suggestions are unique and stay inside the VNU campus area', async () => {
  const { addressCandidates } = await import('../src/client/features/address-search.mjs');
  const features = [
    { properties: { name: 'Campus Gate', street: 'Linh Trung' }, geometry: { coordinates: [106.8, 10.87] } },
    { properties: { name: 'Campus Gate', street: 'Linh Trung' }, geometry: { coordinates: [106.8, 10.87] } },
    { properties: { name: 'HCMUT District 10' }, geometry: { coordinates: [106.6597, 10.7721] } },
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

test('route address lookup resolves campus Hub names locally without calling a geocoder', async () => {
  const { createAddressSearch } = await import('../src/client/features/address-search.mjs');
  const hubs = [
    { name: 'University of Economics and Law Hub', lat: 10.8704, lon: 106.7798 },
    { name: 'Metro Suoi Tien', lat: 10.8798, lon: 106.8042 }
  ];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Should resolve this Hub locally'); };
  try {
    const search = createAddressSearch({ getHubs: () => hubs, estimateRoute: () => ({ distanceKm: 0 }) });
    assert.deepEqual(await search.geocodeAddress('University of Economics and Law Hub'), { lat: 10.8704, lon: 106.7798, label: 'University of Economics and Law Hub' });
    assert.deepEqual(await search.geocodeAddress('Suối Tiên'), { lat: 10.8798, lon: 106.8042, label: 'Metro Suoi Tien' });
  } finally { globalThis.fetch = originalFetch; }
});

test('Vietnamese HCMUT alias resolves only to the Thu Duc campus hub', async () => {
  const { createAddressSearch } = await import('../src/client/features/address-search.mjs');
  const hubs = [{ name: 'HCMUT Thu Duc Campus Hub', aliases: ['Đại học Bách khoa'], lat: 10.8762, lon: 106.7985 }];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Campus aliases should resolve locally'); };
  try {
    const search = createAddressSearch({ getHubs: () => hubs, estimateRoute: () => ({ distanceKm: 0 }) });
    assert.equal((await search.geocodeAddress('Đại học Bách khoa')).label, 'HCMUT Thu Duc Campus Hub');
    let suggestions;
    search.suggestFindAddresses('Bách khoa', value => { suggestions = value; }, () => {});
    await new Promise(resolve => setTimeout(resolve, 550));
    assert.deepEqual(suggestions, ['HCMUT Thu Duc Campus Hub']);
  } finally { globalThis.fetch = originalFetch; }
});

test('nearest hubs excludes locations outside the VNU campus boundary', async () => {
  const { createAddressSearch } = await import('../src/client/features/address-search.mjs');
  const hubs = [
    { name: 'Campus Hub', lat: 10.8762, lon: 106.7985 },
    { name: 'District 10 Hub', lat: 10.7721, lon: 106.6597 }
  ];
  const search = createAddressSearch({
    getHubs: () => hubs,
    estimateRoute: () => ({ distanceKm: 1 }),
    isCampusPoint: point => point.lat >= 10.863 && point.lat <= 10.887 && point.lon >= 106.775 && point.lon <= 106.814
  });
  assert.deepEqual(search.nearestHubs({ lat: 10.876, lon: 106.799 }).map(({ hub }) => hub.name), ['Campus Hub']);
});

test('street geocoding rejects locations outside VNU and searches the campus bounds', async () => {
  const { createAddressSearch } = await import('../src/client/features/address-search.mjs');
  const originalFetch = globalThis.fetch;
  let requestUrl;
  globalThis.fetch = async url => { requestUrl = new URL(url); return { ok: true, async json() { return [{ lat: '10.7721', lon: '106.6597', display_name: 'HCMUT, District 10' }]; } }; };
  try {
    const withinCampus = point => point.lat >= 10.863 && point.lat <= 10.887 && point.lon >= 106.775 && point.lon <= 106.814;
    const search = createAddressSearch({ getHubs: () => [], estimateRoute() {}, isCampusPoint: withinCampus });
    await assert.rejects(search.geocodeAddress('268 Ly Thuong Kiet'), /inside the VNU-HCM campus area/);
    assert.equal(requestUrl.searchParams.get('viewbox'), '106.775,10.887,106.814,10.863');
  } finally { globalThis.fetch = originalFetch; }
});

test('address suggestions include matching campus Hubs without a network request', async () => {
  const { createAddressSearch } = await import('../src/client/features/address-search.mjs');
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('Campus Hub suggestions should be local'); };
  try {
    const search = createAddressSearch({ getHubs: () => [{ name: 'Metro Suoi Tien', lat: 10.8798, lon: 106.8042 }], estimateRoute: () => ({ distanceKm: 0 }) });
    let suggestions;
    search.suggestFindAddresses('Suoi Tien', value => { suggestions = value; }, () => {});
    await new Promise(resolve => setTimeout(resolve, 550));
    assert.deepEqual(suggestions, ['Metro Suoi Tien']);
  } finally { globalThis.fetch = originalFetch; }
});
