const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtemp, mkdir, rm, rmdir } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');

let createServer;
try { ({ createServer } = require('../server.js')); } catch {}

test('state API persists a submitted demo state and returns it on reload', async t => {
  assert.equal(typeof createServer, 'function', 'server should expose createServer');
  const dir = await mkdtemp(join(tmpdir(), 'mobility-api-'));
  const server = createServer({ dataFile: join(dir, 'state.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const demoState = { role: 'Operator', reservations: [{ id: 7, status: 'Confirmed' }] };

  const saved = await fetch(`${base}/api/state`, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(demoState)
  });
  assert.equal(saved.status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), demoState);
});

test('state API returns null when the demo state file does not exist', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mobility-api-'));
  const server = createServer({ dataFile: join(dir, 'missing', 'state.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });

  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/state`);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'null');
});

test('state API rejects malformed JSON without replacing the saved state', async t => {
  assert.equal(typeof createServer, 'function', 'server should expose createServer');
  const dir = await mkdtemp(join(tmpdir(), 'mobility-api-'));
  const server = createServer({ dataFile: join(dir, 'state.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const initial = { role: 'User', reservations: [] };
  await fetch(`${base}/api/state`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(initial) });
  const invalid = await fetch(`${base}/api/state`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: '{bad json' });
  assert.equal(invalid.status, 400);
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), initial);
});

test('server serves the standalone UI from the project', async t => {
  assert.equal(typeof createServer, 'function', 'server should expose createServer');
  const dir = await mkdtemp(join(tmpdir(), 'mobility-api-'));
  const server = createServer({ dataFile: join(dir, 'state.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
  });
  const response = await fetch(`http://127.0.0.1:${server.address().port}/ui/Submit2-UI-Design.html`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>.*Mobility/i);
  assert.match(html, /<script src="\/ui\/domain.js"><\/script>/);
  assert.match(html, /<script type="module" src="\/ui\/app.js"><\/script>/);
  assert.match(html, /id="hubServiceFilter"/);
});


test('server does not expose its persisted state file as a static asset', async t => {
  assert.equal(typeof createServer, 'function', 'server should expose createServer');
  const dataRoot = join(__dirname, '..', 'data');
  await mkdir(dataRoot, { recursive: true });
  const dir = await mkdtemp(join(dataRoot, 'test-'));
  const server = createServer({ dataFile: join(dir, 'state.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    await rm(dir, { recursive: true, force: true });
    await rmdir(dataRoot).catch(() => {});
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  await fetch(`${base}/api/state`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ profile: { email: 'demo@example.test' } }) });
  const filePath = `/data/${dir.split('/').pop()}/state.json`;
  assert.equal((await fetch(`${base}${filePath}`)).status, 404);
});

test('ephemeral demo state is writable without creating a state file', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'mobility-ephemeral-'));
  const dataFile = join(dir, 'state.json');
  const server = createServer({ dataFile, ephemeral: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/api/state`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ role: 'User' }) })).status, 200);
  assert.deepEqual(await (await fetch(`${base}/api/state`)).json(), { role: 'User' });
  await assert.rejects(import('node:fs/promises').then(fs => fs.stat(dataFile)), { code: 'ENOENT' });
});

test('registration grants operator access only to configured operator emails', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true, operatorEmails: ['operator@example.test'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const register = email => fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct horse battery' }) });
  const operatorResponse = await register('Operator@example.test');
  const operator = await operatorResponse.json();
  assert.equal(operator.role, 'Operator');
  const userResponse = await register('user@example.test');
  assert.equal((await userResponse.json()).role, 'User');
});

test('user and operator sessions remain isolated in separate tabs on one domain', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true, operatorEmails: ['operator@example.test'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signUp = async email => {
    const response = await fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct horse battery' }) });
    return response.headers.get('set-cookie').split(';')[0];
  };
  const userCookie = await signUp('rider@example.test'), operatorCookie = await signUp('operator@example.test'), cookies = `${userCookie}; ${operatorCookie}`;
  const session = role => fetch(`${base}/api/session`, { headers: { cookie: cookies, 'x-app-role': role } }).then(response => response.json());
  assert.equal((await session('none')).error, 'Sign in required');
  assert.equal((await session('User')).role, 'User');
  assert.equal((await session('Operator')).role, 'Operator');
  const logout = await fetch(`${base}/api/logout`, { method: 'POST', headers: { cookie: cookies, 'x-app-role': 'Operator' } });
  assert.match(logout.headers.get('set-cookie'), /^sid-operator=/);
  assert.equal((await session('User')).role, 'User');
  assert.equal((await session('Operator')).error, 'Sign in required');
});

test('operator service notices reach user notification inboxes and survive a stale user save', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true, operatorEmails: ['operator@example.test'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signUp = async email => {
    const response = await fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct horse battery' }) });
    return { cookie: response.headers.get('set-cookie').split(';')[0], account: await response.json() };
  };
  const operator = await signUp('operator@example.test'), user = await signUp('rider@example.test');
  const request = (account, method = 'GET', body) => fetch(`${base}/api/state`, { method, headers: { cookie: account.cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const staleUserState = await (await request(user)).json();
  const operatorState = await (await request(operator)).json();
  operatorState.notices = [{ id: 'notice-1', title: 'Metro service update', target: 'All users', message: 'Service resumes at 5 PM.', status: 'Published', updated: '2026-11-24 10:00' }];
  assert.equal((await request(operator, 'PUT', operatorState)).status, 200);
  let delivered = await (await request(user)).json();
  assert.equal(delivered.notifications.some(item => item.noticeId === 'notice-1' && item.body === 'Service resumes at 5 PM.'), true);
  assert.equal((await request(user, 'PUT', staleUserState)).status, 200);
  delivered = await (await request(user)).json();
  assert.equal(delivered.notifications.some(item => item.noticeId === 'notice-1'), true);
});

test('operator service and incident changes reach the affected user inbox', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true, operatorEmails: ['operator@example.test'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signUp = async email => {
    const response = await fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct horse battery' }) });
    return { cookie: response.headers.get('set-cookie').split(';')[0], account: await response.json() };
  };
  const operator = await signUp('operator@example.test'), user = await signUp('rider@example.test');
  const request = (account, method = 'GET', body) => fetch(`${base}/api/state`, { method, headers: { cookie: account.cookie, 'x-app-role': account.account.role, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const hub = 'HCMUT Main Campus', userState = await (await request(user)).json();
  userState.reservations.push({ id: 'watch-hub', type: 'Parking', hub, status: 'Confirmed' });
  userState.incidents.push({ id: 'incident-1', title: 'Broken charger', hub, status: 'Submitted', outcome: 'Awaiting operator review' });
  assert.equal((await request(user, 'PUT', userState)).status, 200);
  const operatorState = await (await request(operator)).json();
  operatorState.hubSettings[hub].status = 'Suspended';
  operatorState.incidents[0].status = 'Resolved';
  operatorState.incidents[0].outcome = 'Charger replaced';
  assert.equal((await request(operator, 'PUT', operatorState)).status, 200);
  const inbox = (await (await request(user)).json()).notifications;
  assert.equal(inbox.some(item => item.type === 'service-change' && item.body.includes(hub)), true);
  assert.equal(inbox.some(item => item.type === 'incident-update' && item.body.includes('Charger replaced')), true);
});

test('operator inventory and user vehicle reservations stay in sync across accounts', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true, operatorEmails: ['operator@example.test'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signUp = async email => {
    const response = await fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct horse battery' }) });
    return { cookie: response.headers.get('set-cookie').split(';')[0], account: await response.json() };
  };
  const operator = await signUp('operator@example.test'), user = await signUp('user@example.test');
  const request = (account, method = 'GET', body) => fetch(`${base}/api/state`, { method, headers: { cookie: account.cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const initialUserState = await (await request(user)).json();
  assert.equal(initialUserState.hubs.length, 33);
  assert.equal(initialUserState.hubSettings['HCMUT Main Campus'].resourceReported, true);
  const hub = { name: 'Campus', vehicles: 4, parking: 3, chargers: 2 };
  await request(operator, 'PUT', { hubs: [hub], hubSettings: { Campus: { resourceReported: true, availableVehicles: 2, occupiedParking: 0, chargerTypes: {} } } });
  const userState = await (await request(user)).json();
  assert.equal(userState.hubSettings.Campus.availableVehicles, 2);
  userState.hubSettings.Campus.availableVehicles = 99;
  userState.reservations.push({ id: 'r1', name: 'EV-1', type: 'Vehicle rental', hub: 'Campus', status: 'AwaitingPayment' });
  userState.incidents.push({ id: 'i1', title: 'Fault', detail: 'Battery warning', hub: 'Campus', status: 'Resolved' });
  await request(user, 'PUT', userState);
  const payment = await fetch(`${base}/api/reservations/r1/pay`, { method: 'POST', headers: { cookie: user.cookie, 'content-type': 'application/json' }, body: '{}' });
  assert.equal(payment.status, 200);
  const operatorState = await (await request(operator)).json();
  assert.equal(operatorState.hubSettings.Campus.availableVehicles, 1);
  assert.equal(operatorState.reservations.some(reservation => reservation.id === 'r1'), true);
  assert.equal(operatorState.incidents.find(incident => incident.id === 'i1').status, 'Submitted');
  operatorState.incidents[0].status = 'Resolved';
  operatorState.incidents[0].outcome = 'Replaced battery';
  operatorState.alerts[0].status = 'Resolved';
  operatorState.alerts[0].outcome = 'Replaced battery';
  await request(operator, 'PUT', operatorState);
  const savedUserState = await (await request(user)).json();
  assert.equal(savedUserState.incidents[0].status, 'Resolved');
  savedUserState.reservations[0].status = 'Cancelled';
  await request(user, 'PUT', savedUserState);
  assert.equal((await (await request(operator)).json()).hubSettings.Campus.availableVehicles, 2);
});

test('vehicle inventory changes only after one successful simulated payment', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const registered = await fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'rider@example.test', password: 'correct horse battery' }) });
  const cookie = registered.headers.get('set-cookie').split(';')[0];
  const request = (path, method = 'GET', body) => fetch(`${base}${path}`, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const state = await (await request('/api/state')).json();
  const initialVehicles = state.hubSettings['HCMUT Main Campus'].availableVehicles;
  state.reservations.push({ id: 'payment-1', name: 'Xe máy điện', type: 'Vehicle rental', hub: 'HCMUT Main Campus', status: 'AwaitingPayment', when: 'Today' });
  assert.equal((await request('/api/state', 'PUT', state)).status, 200);
  assert.equal((await (await request('/api/state')).json()).hubSettings['HCMUT Main Campus'].availableVehicles, initialVehicles);
  assert.equal((await request('/api/reservations/payment-1/pay', 'POST', {})).status, 200);
  const paidState = await (await request('/api/state')).json();
  assert.equal(paidState.reservations[0].status, 'Confirmed');
  assert.equal(paidState.hubSettings['HCMUT Main Campus'].availableVehicles, initialVehicles - 1);
  assert.equal((await request('/api/reservations/payment-1/pay', 'POST', {})).status, 409);
  assert.equal((await (await request('/api/state')).json()).hubSettings['HCMUT Main Campus'].availableVehicles, initialVehicles - 1);
});

test('vehicle booking with the form return hub completes across user and operator accounts', async t => {
  const server = createServer({ ephemeral: true, requireAuth: true, operatorEmails: ['operator@example.test'] });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  const signUp = async email => {
    const response = await fetch(`${base}/api/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'correct horse battery' }) });
    return { cookie: response.headers.get('set-cookie').split(';')[0], account: await response.json() };
  };
  const operator = await signUp('operator@example.test'), user = await signUp('rider@example.test');
  assert.equal(operator.account.role, 'Operator');
  const request = (account, path, method = 'GET', body) => fetch(`${base}${path}`, { method, headers: { cookie: account.cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const state = await (await request(user, '/api/state')).json();
  const hub = 'HCMUT Main Campus', vehiclesBefore = state.hubSettings[hub].availableVehicles;
  state.reservations.push({ id: 'form-reservation', name: 'Xe máy điện', type: 'Vehicle rental', hub, returnHub: hub, returnParkingHub: hub, pickupAt: new Date(Date.now() + 30 * 60_000).toISOString(), hours: '1', status: 'AwaitingPayment', rate: 25, when: 'Upcoming' });
  assert.equal((await request(user, '/api/state', 'PUT', state)).status, 200);
  assert.equal((await request(user, '/api/reservations/form-reservation/pay', 'POST', {})).status, 200);
  let userState = await (await request(user, '/api/state')).json();
  assert.equal(userState.reservations[0].status, 'Confirmed');
  assert.equal(userState.hubSettings[hub].availableVehicles, vehiclesBefore - 1);
  const operatorState = await (await request(operator, '/api/state')).json();
  assert.equal(operatorState.reservations[0].id, 'form-reservation');
  userState.reservations[0].status = 'Picked up';
  assert.equal((await request(user, '/api/state', 'PUT', userState)).status, 200);
  userState = await (await request(user, '/api/state')).json();
  userState.reservations[0].status = 'Completed';
  assert.equal((await request(user, '/api/state', 'PUT', userState)).status, 200);
  assert.equal((await (await request(user, '/api/state')).json()).hubSettings[hub].availableVehicles, vehiclesBefore);
});

test('static server exposes only demo assets, not repository documents', async t => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/report/main.pdf`)).status, 404);
  assert.equal((await fetch(`${base}/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/ui/domain.js`)).status, 200);
  assert.equal((await fetch(`${base}/ui/styles.css`)).status, 200);
  assert.equal((await fetch(`${base}/ui/role-pages.html`)).status, 200);
  assert.equal((await fetch(`${base}/ui/core/api-client.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/address-search.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/renderers.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/auth.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/address-flow.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/simulation.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/user-actions.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/features/operator-actions.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/core/router.mjs`)).status, 200);
  assert.equal((await fetch(`${base}/ui/core/view-mode.mjs`)).status, 200);
});
