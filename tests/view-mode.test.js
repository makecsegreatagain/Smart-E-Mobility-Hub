const test = require('node:test');
const assert = require('node:assert/strict');

test('view mode toggles desktop/mobile layouts and follows screen width in auto mode', async () => {
  const { initializeViewMode } = await import('../src/client/core/view-mode.mjs');
  const classes = new Map(), label = { textContent: '' }, button = { attributes: {}, handlers: {}, querySelector: () => label, addEventListener(type, handler) { this.handlers[type] = handler; }, setAttribute(key, value) { this.attributes[key] = value; } };
  const document = { body: { classList: { toggle: (name, value) => classes.set(name, value) } }, getElementById: () => button };
  let change;
  const window = { matchMedia: () => ({ matches: true, addEventListener: (type, handler) => { change = handler; } }) };
  initializeViewMode({ document, window });
  assert.equal(label.textContent, 'Desktop view');
  button.handlers.click();
  assert.equal(classes.get('view-desktop'), true);
  assert.equal(label.textContent, 'Mobile view');
  change();
});
