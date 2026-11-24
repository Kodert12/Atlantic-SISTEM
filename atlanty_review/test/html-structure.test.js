const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root,'public/index.html'),'utf8');
const shell = fs.readFileSync(path.join(root,'public/assets/js/app-shell.js'),'utf8');
test('HTML contiene login, navegación, cabecera y zona de datos',()=>{
for(const marker of ['id="login-screen"','id="login"','id="system-screen"','id="main-navigation"','id="logout"','id="view"','data-route="promos"','data-route="incidents"']) assert.ok(html.includes(marker), marker);
});
test('navegación no sustituye todo el HTML principal',()=>{
assert.doesNotMatch(shell, /\$\('#app'\)\.innerHTML/);
assert.match(shell, /function render\(\)/);
assert.match(shell, /renderPage\(\)/);
});
