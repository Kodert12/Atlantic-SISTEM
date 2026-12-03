'use strict';
// Portal de clientes. Usa tu DATABASE_URL (igual que el resto del backend).
// .env necesita: DATABASE_URL (ya lo tienes) y PORTAL_SECRET (texto largo y secreto, 24+ caracteres)
// Requiere: npm install pg   (si ya lo usas en server.js, no hace falta)
const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');

const SECRET = process.env.PORTAL_SECRET;
if (!SECRET || SECRET.length < 24) throw new Error('Falta PORTAL_SECRET (24+ caracteres) en .env');

const url = process.env.DATABASE_URL || '';
const pool = new Pool({
  connectionString: url,
  ssl: process.env.DATABASE_SSL === 'false' || /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false }
});

const APUESTA = 50;
const SESION_MS = 8 * 3600 * 1000;

const router = express.Router();
router.use(express.json({ limit: '10kb' }));

// ---------- utilidades ----------
const scrypt = (p, s) => new Promise((ok, no) => crypto.scrypt(p, s, 64, (e, k) => (e ? no(e) : ok(k))));
async function hashPass(p) {
  const s = crypto.randomBytes(16);
  return s.toString('hex') + ':' + (await scrypt(p, s)).toString('hex');
}
async function checkPass(p, h) {
  const [s, k] = (h || '').split(':');
  if (!s || !k) return false;
  const d = await scrypt(p, Buffer.from(s, 'hex')), b = Buffer.from(k, 'hex');
  return d.length === b.length && crypto.timingSafeEqual(d, b);
}
function firmar(accountId) {
  const p = Buffer.from(JSON.stringify({ a: accountId, exp: Date.now() + SESION_MS })).toString('base64url');
  return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
}
function leer(token) {
  const [p, s] = (token || '').split('.');
  if (!p || !s) return null;
  const e = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
  const a = Buffer.from(s), b = Buffer.from(e);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url')); return d.exp > Date.now() ? d.a : null; } catch { return null; }
}
const hits = new Map();
function limitar(max, ms) {
  return (req, res, next) => {
    const k = req.ip + req.path, ahora = Date.now();
    const l = (hits.get(k) || []).filter(t => ahora - t < ms);
    if (l.length >= max) return res.status(429).json({ error: 'Demasiados intentos. Espera un momento.' });
    l.push(ahora); hits.set(k, l); next();
  };
}
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
function edad(f) {
  const d = new Date(f), h = new Date();
  if (isNaN(d)) return 0;
  let a = h.getFullYear() - d.getFullYear();
  const m = h.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && h.getDate() < d.getDate())) a--;
  return a;
}
const TIPOS_DOC = ['DNI', 'CE', 'Pasaporte'];

async function requiereSesion(req, res, next) {
  const id = leer((req.headers.authorization || '').replace('Bearer ', ''));
  if (!id) return res.status(401).json({ error: 'Sesión vencida. Ingresa de nuevo.' });
  req.accountId = id;
  next();
}
async function perfil(accountId) {
  const r = await pool.query(
    'select c.name as nombre, a.credits as creditos from public.portal_accounts a join public.clients c on c.id = a.client_id where a.id = $1', [accountId]);
  return r.rows[0];
}

// ---------- registro: crea el cliente en tu tabla clients (aparece en el CRM) ----------
router.post('/registro', limitar(5, 60_000), async (req, res) => {
  const nombre = texto(req.body.nombre, 120), email = texto(req.body.email, 160).toLowerCase();
  const tel = texto(req.body.telefono, 30), nac = texto(req.body.nacimiento, 10), pass = texto(req.body.password, 100);
  const tipoDoc = texto(req.body.tipoDoc, 20), doc = texto(req.body.documento, 20).toUpperCase();

  if (!nombre || !email || !tel || !nac || !pass || !doc) return res.status(400).json({ error: 'Completa todos los campos.' });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: 'Correo no válido.' });
  if (!TIPOS_DOC.includes(tipoDoc) || !/^[A-Z0-9]{4,20}$/.test(doc)) return res.status(400).json({ error: 'Documento no válido.' });
  if (req.body.acepta !== true) return res.status(400).json({error:'Acepta las condiciones de la demo.'});
  if (pass.length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  if (edad(nac) < 18) return res.status(400).json({ error: 'Debes ser mayor de 18 años.' });

  const db = await pool.connect();
  try {
    await db.query('begin');
    const appId = String(-crypto.randomInt(1, 2**47));
    const payload = JSON.stringify({id:Number(appId),name:nombre,doc,email,phone:tel,docType:tipoDoc,birthDate:nac,tier:'Silver',status:'Activo',visits:0});
    const cl = await db.query(
      `insert into public.clients (name, doc, doc_type, email, phone, birth_date, tier, status, app_id, payload)
       values ($1,$2,$3,$4,$5,$6,'Silver','Activo',$7,$8::jsonb) returning id`, [nombre, doc, tipoDoc, email, tel, nac, appId, payload]);
    const ac = await db.query(
      `insert into public.portal_accounts (client_id, email, password_hash) values ($1,$2,$3) returning id`,
      [cl.rows[0].id, email, await hashPass(pass)]);
    await db.query('commit');
    res.json({ token: firmar(ac.rows[0].id), ...(await perfil(ac.rows[0].id)) });
  } catch (e) {
    await db.query('rollback').catch(() => {});
    if (e.code === '23505') {
      const dup = /doc/.test(e.constraint || '') ? 'Ese documento ya está registrado. Pide ayuda en recepción.' : 'Ese correo ya tiene una cuenta.';
      return res.status(409).json({ error: dup });
    }
    console.error('registro portal:', e.message);
    res.status(500).json({ error: 'No se pudo completar el registro.' });
  } finally { db.release(); }
});

// ---------- login ----------
router.post('/login', limitar(10, 60_000), async (req, res) => {
  try {
    const r = await pool.query('select id, password_hash from public.portal_accounts where email = $1', [texto(req.body.email, 160).toLowerCase()]);
    const a = r.rows[0];
    if (!a || !(await checkPass(texto(req.body.password, 100), a.password_hash)))
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    res.json({ token: firmar(a.id), ...(await perfil(a.id)) });
  } catch (e) { console.error('login portal:', e.message); res.status(500).json({ error: 'Error del servidor.' }); }
});

router.get('/me', requiereSesion, async (req, res) => {
  const p = await perfil(req.accountId);
  p ? res.json(p) : res.status(401).json({ error: 'Cuenta no encontrada.' });
});

// ---------- jugar: resultado y saldo se calculan solo aquí ----------
const SIMBOLOS = ['🍒', '🍋', '🔔', '⭐', '7️⃣'];
const ROJOS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const azar = n => crypto.randomInt(n);

router.post('/jugar', limitar(60, 60_000), requiereSesion, async (req, res) => {
  let premio = 0, resultado, juego;
  if (req.body.juego === 'tragamonedas') {
    juego = 'tragamonedas';
    const r = [azar(5), azar(5), azar(5)].map(i => SIMBOLOS[i]);
    if (r[0] === r[1] && r[1] === r[2]) premio = r[0] === '7️⃣' ? 1000 : 300;
    else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) premio = 60;
    resultado = { rodillos: r };
  } else if (req.body.juego === 'ruleta' && ['rojo', 'negro'].includes(req.body.color)) {
    juego = 'ruleta';
    const n = azar(37), col = n === 0 ? 'verde' : ROJOS.has(n) ? 'rojo' : 'negro';
    if (col === req.body.color) premio = APUESTA * 2;
    resultado = { numero: n, color: col, eligio: req.body.color };
  } else return res.status(400).json({ error: 'Juego no válido.' });

  try {
    // Un solo UPDATE: descuenta la apuesta, suma el premio y rechaza si no alcanza el saldo.
    const u = await pool.query(
      'update public.portal_accounts set credits = credits - $2 + $3 where id = $1 and credits >= $2 returning credits',
      [req.accountId, APUESTA, premio]);
    if (!u.rowCount) return res.status(400).json({ error: 'No tienes créditos suficientes.' });
    await pool.query('insert into public.portal_plays (account_id, game, bet, prize, result) values ($1,$2,$3,$4,$5)',
      [req.accountId, juego, APUESTA, premio, JSON.stringify(resultado)]);
    res.json({ ...resultado, premio, creditos: u.rows[0].credits });
  } catch (e) { console.error('jugar portal:', e.message); res.status(500).json({ error: 'Error del servidor.' }); }
});

module.exports = router;