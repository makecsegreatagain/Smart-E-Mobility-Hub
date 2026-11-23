const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

test('UI theme uses the two blues from the HCMUT logo', () => {
  const html = readFileSync(new URL('../ui/Submit2-UI-Design.html', `file://${__dirname}/`), 'utf8');
  assert.match(html, /--brand:\s*#032b91/i);
  assert.match(html, /--brand-bright:\s*#1488db/i);
  assert.match(html, /--brand-hover:\s*#022575/i);
  assert.doesNotMatch(html, /--green:\s*#167a54/i);
});

test('Mobility hubs page includes a keyless OpenStreetMap map with HCMC-bounded demo markers', () => {
  const html = readFileSync(new URL('../ui/Submit2-UI-Design.html', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../ui/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(html, /id="hubMap"/);
  assert.match(html, /33 demo hubs/);
  assert.match(app, /tile\.openstreetmap\.de/);
  assert.match(app, /openstreetmap\.org\/copyright/);
  assert.match(app, /L\.marker\(/);
  assert.match(app, /maxBoundsViscosity: 1/);
  assert.match(app, /maxBounds: \[\[10\.71, 106\.61\], \[10\.90, 106\.83\]\]/);
  assert.match(app, /function renderHubDiscovery\(\)/);
  assert.doesNotMatch(app, /sampleHubCounts|roleToggle|seedReport/);
  assert.match(html, /id="findPurpose"/);
  assert.match(app, /data-view-hub=/);
  assert.match(app, /tripDestination: a\.tripDestination/);
  assert.match(app, /HCMUT Main Campus/);
  assert.match(app, /VNU Central Library/);
  assert.doesNotMatch(html, /HCMUT · CP-08|Estimated 24 min remaining/);
});

test('Mobility hub cards live in a height-limited scroll list', () => {
  const html = readFileSync(new URL('../ui/Submit2-UI-Design.html', `file://${__dirname}/`), 'utf8');
  assert.ok(html.includes('class="hub-list-panel card"'), 'hub cards should sit inside their own panel');
  assert.ok(html.includes('#hubCards{flex:1;min-height:0;overflow-y:auto'), 'the hub list should scroll inside that panel');
});

test('vehicle UI exposes electric motorcycles and pedal-assist electric bicycles without model names', () => {
  const html = readFileSync(new URL('../ui/Submit2-UI-Design.html', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../ui/app.js', `file://${__dirname}/`), 'utf8');
  for (const source of [html, app]) {
    assert.match(source, /Xe máy điện/);
    assert.match(source, /Xe đạp điện/);
    assert.doesNotMatch(source, /Ô tô điện|CCS capable/);
    assert.doesNotMatch(source, /VinFast|Dat Bike|E-scooter|E-bike|E-car|EV-2048|EV-1132|EV-0971/);
  }
});

test('hub map pins expose live inventory and a vehicle-list action', () => {
  const app = readFileSync(new URL('../ui/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /function renderHubPopup\(hub\)/);
  assert.match(app, /marker\.bindPopup\(\(\) => renderHubPopup\(hub\)\)/);
  assert.match(app, /data-view-hub="\$\{esc\(hub\.name\)\}"/);
  assert.match(app, /freeParking\(hub\.name\)/);
  assert.match(app, /availableChargers/);
});
