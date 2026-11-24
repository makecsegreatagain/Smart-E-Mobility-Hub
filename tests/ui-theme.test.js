const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

test('UI theme uses the two blues from the HCMUT logo', () => {
  const css = readFileSync(new URL('../src/client/styles.css', `file://${__dirname}/`), 'utf8');
  assert.match(css, /--brand:\s*#032b91/i);
  assert.match(css, /--brand-bright:\s*#1488db/i);
  assert.match(css, /--brand-hover:\s*#022575/i);
  assert.doesNotMatch(css, /--green:\s*#167a54/i);
});

test('user-only sidebar content stays hidden in the operator workspace', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const css = readFileSync(new URL('../src/client/styles.css', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(html, /<div class="help" data-role="User">/);
  assert.match(css, /\.sidebar \[data-role\]\[hidden\]\{display:none!important\}/);
  assert.match(app, /querySelectorAll\('\[data-role="User"\]'\)\.forEach/);
});

test('shared refresh does not repaint every operator panel for one changed field', () => {
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /const changed = fields\.filter\(/);
  assert.match(app, /if \(has\('hubs', 'hubSettings', 'vehicleLocations'\)\)/);
  assert.doesNotMatch(app, /renderReservations\(\); renderIncidents\(\); renderNotices\(\); renderUserReports\(\); renderNotifications\(\); renderHubSettings\(\); renderTransfers\(\); renderChargingSessions\(\); renderChargingSchedule\(\); renderParkingAvailability\(\); renderChargingPoints\(\); renderNetwork\(\); renderStatistics\(\); renderFreshness\(\); renderRole\(\);/);
});

test('Mobility hubs page shows only the VNU campus hub catalog on its OpenStreetMap map', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  const renderers = readFileSync(new URL('../src/client/features/renderers.mjs', `file://${__dirname}/`), 'utf8');
  const userActions = readFileSync(new URL('../src/client/features/user-actions.mjs', `file://${__dirname}/`), 'utf8');
  assert.match(html, /id="hubMap"/);
  assert.match(html, /16 demo hubs/);
  assert.match(html, /Hubs on the VNU-HCM campus/);
  assert.doesNotMatch(html, /Hubs around Ho Chi Minh City|HCMUT Main Campus/);
  assert.match(app, /tile\.openstreetmap\.de/);
  assert.match(app, /openstreetmap\.org\/copyright/);
  assert.match(app, /L\.marker\(/);
  assert.match(app, /minZoom: window\.innerWidth < 720 \? 11 : 12/);
  assert.doesNotMatch(app, /maxBounds(?:Viscosity)?:/);
  assert.match(renderers, /function renderHubDiscovery\(\)/);
  assert.doesNotMatch(app, /sampleHubCounts|roleToggle|seedReport/);
  assert.match(html, /id="findPurpose"/);
  assert.match(app, /data-view-hub=/);
  assert.match(userActions, /tripDestination: action\.tripDestination/);
  assert.doesNotMatch(app, /HCMUT Main Campus/);
  assert.match(app, /VNU Central Library/);
  assert.doesNotMatch(html, /HCMUT · CP-08|Estimated 24 min remaining/);
});

test('Mobility hub cards live in a height-limited scroll list', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const css = readFileSync(new URL('../src/client/styles.css', `file://${__dirname}/`), 'utf8');
  assert.ok(html.includes('class="hub-list-panel card"'), 'hub cards should sit inside their own panel');
  assert.ok(css.includes('#hubCards{flex:1;min-height:0;overflow-y:auto'), 'the hub list should scroll inside that panel');
});

test('vehicle UI exposes electric motorcycles and pedal-assist electric bicycles without model names', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  const renderers = readFileSync(new URL('../src/client/features/renderers.mjs', `file://${__dirname}/`), 'utf8');
  const domain = readFileSync(new URL('../src/shared/domain.js', `file://${__dirname}/`), 'utf8');
  const combined = `${html}${app}${renderers}${domain}`;
  assert.match(combined, /Electric motorcycle/);
  assert.match(combined, /Pedal-assist electric bicycle/);
  for (const source of [html, app, renderers, domain]) {
    assert.doesNotMatch(source, /Xe máy điện|Xe đạp điện/);
    assert.doesNotMatch(source, /Ô tô điện|CCS capable/);
    assert.doesNotMatch(source, /VinFast|Dat Bike|E-scooter|E-bike|E-car|EV-2048|EV-1132|EV-0971/);
  }
  assert.match(html, /id="minimumBattery"/);
  assert.match(html, /id="minimumRange"/);
  assert.match(renderers, /data-battery=/);
  assert.match(renderers, /data-range=/);
});

test('hub map pins expose live inventory and a vehicle-list action', () => {
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /function renderHubPopup\(hub\)/);
  assert.match(app, /\.bindPopup\(\(\) => renderHubPopup\(hub\), \{/);
  assert.match(app, /data-view-hub="\$\{esc\(hub\.name\)\}"/);
  assert.match(app, /freeParking\(hub\.name\)/);
  assert.match(app, /availableChargers/);
});

test('account details use the signed-in identity instead of demo identity', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const pages = readFileSync(new URL('../src/client/role-pages.html', `file://${__dirname}/`), 'utf8');
  assert.doesNotMatch(`${html}${pages}`, /Alex Le|alex\.le@student\.edu\.vn|090 000 0000/);
  assert.match(pages, /name="email"[^>]*readonly/);
  assert.match(pages, /id="accountRole"/);
});

test('vehicle booking requires the simulated QR payment flow', () => {
  const actions = readFileSync(new URL('../src/client/features/user-actions.mjs', `file://${__dirname}/`), 'utf8');
  assert.match(actions, /AwaitingPayment/);
  assert.match(actions, /\/api\/reservations\/.*\/pay/);
  assert.match(actions, /QR payment|QR demo/i);
});

test('reservation table has no enabled sample actions without reservations', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  assert.doesNotMatch(html, /data-cancel(?:=|\s|>)/);
  assert.doesNotMatch(html, /<button class="link">Receipt<\/button>/);
});

test('payment modal keeps its confirmation button reachable on short screens', () => {
  const css = readFileSync(new URL('../src/client/styles.css', `file://${__dirname}/`), 'utf8');
  assert.match(css, /\.modal\{[^}]*max-height:calc\(100dvh - 40px\)[^}]*overflow-y:auto/);
});

test('overview and operator inbox do not show a fake account or stale sample activity', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const pages = readFileSync(new URL('../src/client/role-pages.html', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  const renderers = readFileSync(new URL('../src/client/features/renderers.mjs', `file://${__dirname}/`), 'utf8');
  assert.doesNotMatch(html, /Alex|02 NOVEMBER 2026|Reservation confirmed|Today, 10:30/);
  assert.doesNotMatch(`${html}${pages}`, /1,284|8\.2%|3 e-scooters|Parking at VNU Library|CS-1024|06:00|9:42 AM|92\.4%|64 spaces available|Only 7 vehicles available/);
  assert.match(html, /id="greetingName"/);
  assert.match(app, /function notify\(text, announce = true\) \{\s*if \(state\.role === 'Operator'\) return;/);
  assert.match(app, /if \(b\.id === 'refresh'\) \{[^}]*syncSharedState/);
  assert.match(renderers, /state\.noticeReads\[n\.id\] === n\.updated/);
});

test('overview greeting has a useful fallback and ignores whitespace-only profile names', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(html, /id="greetingText">Hello<\/span>, <span id="greetingName">there<\/span>/);
  assert.match(app, /state\.profile\?\.name\?\.trim\(\)/);
});

test('role pages are isolated', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const rolePages = readFileSync(new URL('../src/client/role-pages.html', `file://${__dirname}/`), 'utf8');
  const css = readFileSync(new URL('../src/client/styles.css', `file://${__dirname}/`), 'utf8');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(html, /<body class="app-loading">/);
  assert.match(html, /<div data-role="Operator" hidden>/);
  for (const id of ['overview', 'find', 'journey', 'charging', 'reservations', 'hubs', 'parking', 'notifications', 'reports']) {
    assert.match(`${html}${rolePages}`, new RegExp(`<section class="page(?: active)?" id="${id}" data-role="User"`));
  }
  for (const id of ['network', 'alerts', 'statistics', 'hubadmin', 'transfers', 'schedule', 'tariffs', 'notices', 'sessions', 'simulation']) {
    assert.match(`${html}${rolePages}`, new RegExp(`<section class="page" id="${id}" data-role="Operator"`));
  }
  assert.match(css, /\.page\[data-role\]\[hidden\]\{display:none!important\}/);
  assert.match(app, /document\.querySelector\('\.shell'\)\.hidden = !currentAccount/);
  assert.match(app, /document\.body\.classList\.remove\('app-loading'\)/);
  assert.match(app, /notifications:\s*\(\)\s*=>\s*renderNotifications\(\)/);
});

test('resolved address is shown with nearby hub results', () => {
  const addressFlow = readFileSync(new URL('../src/client/features/address-flow.mjs', `file://${__dirname}/`), 'utf8');
  assert.match(addressFlow, /<b>Start A:<\/b> \$\{esc\(origin\.label\)\}/);
  assert.match(addressFlow, /Nearest pickup hubs A′/);
});

test('main app delegates data rendering to the rendering feature', () => {
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /from '\.\/features\/renderers\.mjs'/);
  assert.match(app, /createRenderers\(/);
});

test('main app delegates address actions and local state to the address feature', () => {
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /from '\.\/features\/address-flow\.mjs'/);
  assert.match(app, /initializeAddressFlows\(/);
  assert.doesNotMatch(app, /if \(b\.id === 'findNearbyBtn'/);
});

test('main app delegates operator actions to their feature module', () => {
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /from '\.\/features\/operator-actions\.mjs'/);
  assert.match(app, /initializeOperatorActions\(/);
  assert.match(app, /operatorActions\.confirm\(/);
  assert.doesNotMatch(app, /if \(b\.dataset\.resolve/);
});

test('address errors are announced beside the affected journey inputs', () => {
  const html = readFileSync(new URL('../src/client/index.html', `file://${__dirname}/`), 'utf8');
  const css = readFileSync(new URL('../src/client/styles.css', `file://${__dirname}/`), 'utf8');
  assert.match(html, /id="journeyResult"[^>]*aria-live="polite"/);
  assert.match(css, /\[aria-invalid="true"\]/);
  assert.match(html, /id="routeOriginSuggestions"/);
  assert.match(html, /id="confirmRouteOrigin"/);
  assert.match(html, /id="routeDestinationGroup" hidden/);
  assert.match(html, /id="confirmRouteDestination"/);
  assert.match(html, /id="routeBtn" disabled/);
  assert.match(css, /\.field\[hidden\]\{display:none!important\}/);
});

test('failed server saves restore the authoritative snapshot before notifying the user', () => {
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  assert.match(app, /catch\(async error => \{[\s\S]*?apiRequest\('\/api\/state'\)[\s\S]*?Object\.assign\(state, remote\)[\s\S]*?Could not save demo data to the local server/);
});

test('shared sync lets one request run at a time and discards a snapshot overtaken by a save', async () => {
  const { runInNewContext } = require('node:vm');
  const app = readFileSync(new URL('../src/client/app.js', `file://${__dirname}/`), 'utf8');
  const sync = app.slice(app.indexOf('async function syncSharedState()'), app.indexOf('function renderFreshness()'));
  let respond, requests = 0, statistics = 0;
  const context = {
    currentAccount: {}, saveRevision: 0, savedRevision: 0, syncing: false,
    state: { reservations: [] },
    apiRequest() { requests++; return new Promise(resolve => { respond = resolve; }); },
    MobilityDomain: require('../src/shared/domain.js'),
    renderReservations() {}, renderParkingAvailability() {}, renderActiveSession() {},
    renderOverview() {}, renderNotifications() {}, renderStatistics() { statistics++; }
  };
  const syncSharedState = runInNewContext(`${sync}; syncSharedState`, context);
  const stale = syncSharedState();
  const overlap = syncSharedState();
  assert.equal(requests, 1);
  assert.equal(await overlap, false);
  context.saveRevision = context.savedRevision = 1;
  respond({ reservations: [{ id: 'stale' }] });
  assert.equal(await stale, false);
  assert.equal(statistics, 0);
  const fresh = syncSharedState();
  respond({ reservations: [{ id: 'fresh' }] });
  assert.equal(await fresh, true);
  assert.equal(context.state.reservations[0].id, 'fresh');
  assert.equal(statistics, 1);
});
