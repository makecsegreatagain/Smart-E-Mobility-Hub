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
  assert.match(html, /<script src="domain.js"><\/script>/);
  assert.match(html, /<script src="app.js"><\/script>/);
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

test('static server exposes only demo assets, not repository documents', async t => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${base}/report/main.pdf`)).status, 404);
  assert.equal((await fetch(`${base}/server.js`)).status, 404);
  assert.equal((await fetch(`${base}/ui/domain.js`)).status, 200);
});
