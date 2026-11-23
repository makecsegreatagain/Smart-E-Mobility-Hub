const test = require('node:test');
const assert = require('node:assert/strict');

test('auth feature restores the session and switches between login and registration', async () => {
  const { initializeAuth } = await import('../src/client/features/auth.mjs');
  const elements = Object.fromEntries(['authGate', 'authForm', 'authSwitch', 'authTitle', 'authDescription', 'authSubmit', 'authError', 'logoutBtn'].map(id => [id, { hidden: false, textContent: '', dataset: {}, handlers: {}, addEventListener(type, handler) { this.handlers[type] = handler; } }]));
  elements.authForm.dataset.mode = 'login';
  const document = { getElementById: id => elements[id], querySelector: () => ({ autocomplete: '' }) };
  const auth = await initializeAuth({ apiRequest: async path => path === '/api/session' ? { email: 'rider@example.test' } : null, document, location: { reload() {} } });
  assert.equal(auth.email, 'rider@example.test');
  assert.equal(elements.authGate.hidden, true);
  elements.authSwitch.handlers.click();
  assert.equal(elements.authForm.dataset.mode, 'register');
  assert.equal(elements.authSubmit.textContent, 'Create account');
});
