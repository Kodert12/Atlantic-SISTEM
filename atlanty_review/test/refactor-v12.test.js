const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..', 'public');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script defer src="\.\/assets\/js\/([^\"]+)"/g)].map(x => x[1]);
test('todas las dependencias JavaScript están vinculadas y existen', () => {
  assert.ok(scripts.length >= 30, 'se esperan módulos independientes');
  for (const name of scripts) assert.ok(fs.existsSync(path.join(root, 'assets/js', name)), name);
  assert.equal(new Set(scripts).size, scripts.length);
});
test('los módulos funcionales están separados por responsabilidad', () => {
  const req = ['clients/client-form.js','finance/metrics.js','finance/visit-form.js','promotions/eligibility.js','promotions/campaign-form.js','promotions/redemptions.js','incidents/contacts.js','incidents/form.js'];
  for (const name of req) assert.ok(fs.existsSync(path.join(root, 'assets/js', name)), name);
  const contacts = fs.readFileSync(path.join(root, 'assets/js/incidents/contacts.js'),'utf8');
  assert.match(contacts,/function openIncidentWhatsApp/);
  assert.doesNotMatch(contacts,/function openIncidentForm/);
});
test('el arranque ocurre después de cargar las pantallas', () => {
  const index = name => scripts.indexOf(name);
  assert.ok(index('shared/date.js') < index('core.js'));
  assert.ok(index('promotions/eligibility.js') < index('promotions/campaign-list.js'));
  assert.ok(index('views/dashboard.js') < index('page-router.js'));
  assert.equal(scripts[scripts.length-1], 'app-shell.js');
});
