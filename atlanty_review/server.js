'use strict';

require('dotenv').config();
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');

const app = express();
const port = Number(process.env.PORT) || 10000;
const isProduction = process.env.NODE_ENV === 'production';
const cookieName = 'atlanty_session';
const sessionSecret = process.env.SESSION_SECRET || (!isProduction ? 'local-development-secret-change-me' : '');
const adminUsername = process.env.ADMIN_USERNAME || '';
const adminPassword = process.env.ADMIN_PASSWORD || '';

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000
}) : null;

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function signSession(username) {
  const payload = Buffer.from(JSON.stringify({ username, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString('base64url');
  const signature = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}
function readSession(req) {
  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map(part => {
    const i = part.indexOf('='); return [part.slice(0, i).trim(), decodeURIComponent(part.slice(i + 1).trim())];
  }));
  const token = cookies[cookieName];
  if (!token || !sessionSecret) return null;
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return null;
  const expected = crypto.createHmac('sha256', sessionSecret).update(payload).digest('base64url');
  if (!safeEqual(signature, expected)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return data.exp > Date.now() ? data : null;
  } catch { return null; }
}
function requireAuth(req, res, next) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: 'Tu sesión venció. Inicia sesión nuevamente.' });
  req.user = session.username;
  next();
}
const emptyState = () => ({ clients: [], promos: [], incidents: [], visits: [], transactions: [] });

app.get('/api/health', async (_req, res) => {
  if (!pool) return res.status(503).json({ status: 'degraded', database: 'unconfigured' });
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); }
  catch (_error) { res.status(503).json({ status: 'degraded', database: 'unavailable' }); }
});

app.post('/api/login', (req, res) => {
  if (!adminUsername || !adminPassword || !sessionSecret) return res.status(503).json({ error: 'Configura ADMIN_USERNAME, ADMIN_PASSWORD y SESSION_SECRET en Render.' });
  const { username, password } = req.body || {};
  if (!safeEqual(username || '', adminUsername) || !safeEqual(password || '', adminPassword)) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  }
  const token = signSession(adminUsername);
  res.cookie(cookieName, token, { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/', maxAge: 12 * 60 * 60 * 1000 });
  res.json({ user: adminUsername });
});
app.get('/api/me', requireAuth, (req, res) => res.json({ user: req.user }));
app.post('/api/logout', (_req, res) => {
  res.clearCookie(cookieName, { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/' });
  res.status(204).end();
});

app.get('/api/state', requireAuth, async (_req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  try {
    const { rows } = await pool.query('SELECT state FROM public.atlanty_app_state WHERE id = 1');
    res.json(rows[0]?.state || emptyState());
  } catch (error) {
    console.error('No se pudo leer el estado:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar los datos de Supabase.' });
  }
});
app.put('/api/state', requireAuth, async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  const state = req.body;
  const collections = ['clients', 'promos', 'incidents', 'visits', 'transactions'];
  if (!state || typeof state !== 'object' || Array.isArray(state) || collections.some(key => !Array.isArray(state[key]))) {
    return res.status(400).json({ error: 'Formato de datos inválido.' });
  }
  const normalized = Object.fromEntries(collections.map(key => [key, state[key]]));
  try {
    await pool.query(
      `INSERT INTO public.atlanty_app_state (id, state, updated_at)
       VALUES (1, $1::jsonb, now())
       ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [JSON.stringify(normalized)]
    );
    res.json({ saved: true, updatedAt: new Date().toISOString() });
  } catch (error) {
    console.error('No se pudo guardar el estado:', error.message);
    res.status(500).json({ error: 'No se pudieron guardar los datos en Supabase.' });
  }
});

app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', dotfiles: 'deny', maxAge: isProduction ? '1h' : 0 }));
app.get('/{*splat}', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, _req, res, _next) => {
  console.error('Error de solicitud:', err.message);
  res.status(400).json({ error: 'Solicitud inválida.' });
});

const server = app.listen(port, '0.0.0.0', () => console.log(`Atlanty escuchando en el puerto ${port}`));
async function shutdown() { server.close(async () => { if (pool) await pool.end(); process.exit(0); }); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
module.exports = { app, pool, safeEqual };
