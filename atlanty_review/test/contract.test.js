'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'public/index.html'), 'utf8');
const sql = fs.readFileSync(path.join(root, 'database/schema.sql'), 'utf8');
const server = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

test('dependencias y comandos de despliegue', () => {
  for (const dep of ['express', 'helmet', 'express-rate-limit', 'pg', 'dotenv']) assert.ok(pkg.dependencies[dep], dep);
  assert.equal(pkg.scripts.start, 'node server.js');
  assert.equal(pkg.scripts.test, 'node --test');
});
test('servidor compatible con Render', () => {
  assert.match(server, /process\.env\.PORT/);
  assert.match(server, /0\.0\.0\.0/);
  assert.match(server, /api\/health/);
});
test('esquema Supabase contiene las entidades principales', () => {
  for (const name of ['clients','promotions','incidents','customer_visits','financial_movements','daily_financial_summary']) assert.match(sql, new RegExp(name));
});
test('no se distribuyen secretos', () => {
  assert.ok(!fs.existsSync(path.join(root, '.env')));
  assert.ok(fs.existsSync(path.join(root, '.env.example')));
});
