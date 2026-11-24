const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');

test('todas las vistas están en módulos identificables', () => {
  const pages = ['dashboard','visits','finance','clients-members','promos','incidents','reports','settings'];
  for (const name of pages) {
    assert.ok(fs.existsSync(path.join(root,'public/assets/js/views',name+'.js')), name);
    assert.ok(html.includes('assets/js/views/'+name+'.js'), name);
  }
});
test('todos los scripts y estilos referenciados existen', () => {
  for (const match of html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)) {
    assert.ok(fs.existsSync(path.join(root,'public',match[1])), match[1]);
  }
});
test('el archivo de enrutamiento no contiene las tablas financieras', () => {
  const router = fs.readFileSync(path.join(root,'public/assets/js/page-router.js'),'utf8');
  assert.ok(!router.includes('Consolidado diario de sala'));
  assert.match(router, /PAGE_RENDERERS/);
});
