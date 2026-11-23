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
