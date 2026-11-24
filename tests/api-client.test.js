const test = require('node:test');
const assert = require('node:assert/strict');

test('API client returns parsed JSON and handles empty responses', async () => {
  const { apiRequest } = await import('../src/client/core/api-client.mjs');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response('{"saved":true}', { status: 200, headers: { 'content-type': 'application/json' } });
  try {
    assert.deepEqual(await apiRequest('/api/state'), { saved: true });
    global.fetch = async () => new Response(null, { status: 204 });
    assert.equal(await apiRequest('/api/logout'), null);
  } finally { global.fetch = originalFetch; }
});

test('API client exposes server errors to the feature action', async () => {
  const { apiRequest } = await import('../src/client/core/api-client.mjs');
  const originalFetch = global.fetch;
  global.fetch = async () => new Response('{"error":"No vehicles remain."}', { status: 409 });
  try { await assert.rejects(apiRequest('/api/reservations/x/pay'), /No vehicles remain\./); }
  finally { global.fetch = originalFetch; }
});

test('API client selects the session isolated to the current role tab', async () => {
  const { apiRequest } = await import('../src/client/core/api-client.mjs');
  const originalFetch = global.fetch, storage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage');
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: { getItem: key => key === 'mobility-role' ? 'Operator' : null } });
  global.fetch = async (_path, options) => {
    assert.equal(options.headers.get('x-app-role'), 'Operator');
    return new Response('{"role":"Operator"}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try { assert.deepEqual(await apiRequest('/api/session'), { role: 'Operator' }); }
  finally {
    global.fetch = originalFetch;
    if (storage) Object.defineProperty(globalThis, 'sessionStorage', storage);
    else delete globalThis.sessionStorage;
  }
});
