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
  assert.match(html, /11 sample hubs/);
  assert.match(app, /tile\.openstreetmap\.de/);
  assert.match(app, /openstreetmap\.org\/copyright/);
  assert.match(app, /L\.marker\(/);
  assert.match(app, /maxBoundsViscosity: 1/);
  assert.match(app, /maxBounds: \[\[10\.71, 106\.61\], \[10\.90, 106\.83\]\]/);
  assert.match(app, /renderHubDiscovery\(sampleHubCounts\)/);
  assert.match(app, /HCMUT Main Campus/);
  assert.match(app, /VNU Central Library/);
});

test('Mobility hub cards live in a height-limited scroll list', () => {
  const html = readFileSync(new URL('../ui/Submit2-UI-Design.html', `file://${__dirname}/`), 'utf8');
  assert.ok(html.includes('class="hub-list-panel card"'), 'hub cards should sit inside their own panel');
  assert.ok(html.includes('#hubCards{flex:1;min-height:0;overflow-y:auto'), 'the hub list should scroll inside that panel');
});
