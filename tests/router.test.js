const test = require('node:test');
const assert = require('node:assert/strict');

test('router blocks pages outside the active role and updates the current page', async () => {
  const { createRouter } = await import('../src/client/core/router.mjs');
  const pages = ['overview', 'network'].map(id => ({ id, classList: { toggle(name, value) { this[name] = value; } } }));
  const crumb = { textContent: '' }, sidebar = { classList: { remove() {} } };
  const document = { querySelectorAll(selector) { return selector === '.page' ? pages : []; }, getElementById(id) { return id === 'crumb' ? crumb : sidebar; }, addEventListener() {} };
  const router = createRouter({ pages: { overview: 'Overview', network: 'Network' }, userPages: ['overview'], operatorPages: ['network'], getRole: () => 'User', document, window: { scrollTo() {} } });
  router.showPage('network');
  assert.equal(pages[1].classList.active, undefined);
  router.showPage('overview');
  assert.equal(pages[0].classList.active, true);
  assert.equal(crumb.textContent, 'Overview');
});
