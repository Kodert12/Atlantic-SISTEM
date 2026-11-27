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
const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/$/, '');
const supabaseKey = process.env.SUPABASE_ANON_KEY || '';

/* Verifica correo y clave contra Supabase Auth (devuelve true/false). */
async function supabaseSignIn(email, password) {
  if (!supabaseUrl || !supabaseKey) return false;
  try {
    const r = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
      signal: AbortSignal.timeout(10000)
    });
    return r.ok;
  } catch (error) {
    console.error('Error con Supabase Auth:', error.message);
    return false;
  }
}

/* ---------- Roles y permisos ----------
   'r'  = solo ver
   'rw' = ver y editar
   Cada clave es un módulo. Cambia los roles a tu gusto. */
const COLLECTIONS = ['clients', 'promos', 'incidents', 'visits', 'transactions'];
const ROLES = {
  admin:     { clients: 'rw', promos: 'rw', incidents: 'rw', visits: 'rw', transactions: 'rw', users: 'rw' },
  caja:      { clients: 'r', transactions: 'rw' },
  seguridad: { incidents: 'rw', visits: 'rw' },
  marketing: { clients: 'r', promos: 'rw' }
};

app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
app.use(express.json({ limit: '2mb' }));
app.use('/api', rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-7', legacyHeaders: false,
  skipSuccessfulRequests: true, // solo cuentan los intentos fallidos
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }
});

const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000
}) : null;

/* Crea las tablas si no existen (no borra nada). */
async function ensureSchema() {
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.atlanty_app_state (
        id integer PRIMARY KEY,
        state jsonb NOT NULL DEFAULT '{}'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS public.atlanty_users (
        id serial PRIMARY KEY,
        username text UNIQUE NOT NULL,
        password_hash text NOT NULL,
        role text NOT NULL,
        active boolean NOT NULL DEFAULT true,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
  } catch (error) {
    console.error('No se pudo preparar el esquema:', error.message);
  }
}

/* ---------- Utilidades ---------- */
function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [salt, hash] = String(stored).split(':');
  if (!salt || !hash) return false;
  const a = Buffer.from(hash, 'hex');
  const b = crypto.scryptSync(String(pw), salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function signSession(username, role) {
  const payload = Buffer.from(JSON.stringify({ username, role, exp: Date.now() + 12 * 60 * 60 * 1000 })).toString('base64url');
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
    return data.exp > Date.now() && ROLES[data.role] ? data : null;
  } catch { return null; }
}
function requireAuth(req, res, next) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: 'Tu sesión venció. Inicia sesión nuevamente.' });
  req.user = session.username;
  req.role = session.role;
  req.permissions = ROLES[session.role];
  next();
}
function requireModule(moduleName, level = 'r') {
  return (req, res, next) => {
    const p = req.permissions[moduleName];
    if (p === 'rw' || (level === 'r' && p === 'r')) return next();
    res.status(403).json({ error: 'No tienes permiso para esto.' });
  };
}
const emptyState = () => ({ clients: [], promos: [], incidents: [], visits: [], transactions: [] });
const cleanUsername = value => String(value || '').trim().toLowerCase();

/* ---------- Copia de clientes a la tabla public.clients ----------
   La web guarda todo su estado en atlanty_app_state (un JSON). Cada vez que se guardan
   cambios en clientes, esta función además refleja esos clientes en la tabla real
   public.clients, para que se vean en el Table Editor de Supabase.
   - Solo escribe las columnas que la tabla realmente tiene (las lee de information_schema).
   - Busca cada cliente por "doc" (documento): si existe lo actualiza, si no lo inserta.
   - Si un cliente se elimina en la web, también se elimina de la tabla.
   - Usa SAVEPOINT: si falla un cliente, se registra el error en los logs y el guardado
     principal de la web NO se pierde. */
const CLIENT_SKIP_COLUMNS = new Set(['id', 'created_at', 'updated_at']);
const toCamel = text => text.replace(/_([a-z])/g, (_m, c) => c.toUpperCase());
let clientColumnsCache = null;

async function getClientColumns(db) {
  if (clientColumnsCache) return clientColumnsCache;
  const { rows } = await db.query(
    `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'clients'`);
  const columns = rows.map(r => r.column_name).filter(c => !CLIENT_SKIP_COLUMNS.has(c));
  if (columns.length) clientColumnsCache = columns;
  return columns;
}

function clientValues(source, columns) {
  const out = {};
  for (const col of columns) {
    let value = source[col] !== undefined ? source[col] : source[toCamel(col)];
    if (value === undefined) continue;
    if (value === '') value = null;
    if (value !== null && typeof value === 'object') value = JSON.stringify(value);
    out[col] = value;
  }
  return out;
}

async function attempt(db, label, task) {
  await db.query('SAVEPOINT mirror_step');
  try {
    await task();
    await db.query('RELEASE SAVEPOINT mirror_step');
  } catch (error) {
    await db.query('ROLLBACK TO SAVEPOINT mirror_step').catch(() => {});
    console.error(`No se pudo copiar ${label} a public.clients:`, error.message);
  }
}

async function mirrorClients(db, previous, next) {
  const columns = await getClientColumns(db);
  if (!columns.includes('doc') || !columns.includes('name')) return; // la tabla no existe o es distinta
  const keptDocs = new Set();

  for (const item of next) {
    const values = clientValues(item || {}, columns);
    if (values.doc === undefined || values.doc === null) continue; // "doc" es obligatorio
    const doc = String(values.doc);
    keptDocs.add(doc);
    await attempt(db, `el cliente ${doc}`, async () => {
      const keys = Object.keys(values);
      const sets = keys.map((k, i) => `"${k}" = $${i + 1}`).join(', ');
      const updated = await db.query(
        `UPDATE public.clients SET ${sets} WHERE doc = $${keys.length + 1}`,
        [...keys.map(k => values[k]), doc]);
      if (!updated.rowCount) {
        const names = keys.map(k => `"${k}"`).join(', ');
        const params = keys.map((_k, i) => `$${i + 1}`).join(', ');
        await db.query(`INSERT INTO public.clients (${names}) VALUES (${params})`, keys.map(k => values[k]));
      }
    });
  }

  for (const old of previous) {
    const doc = old && old.doc != null ? String(old.doc) : '';
    if (doc && !keptDocs.has(doc)) {
      await attempt(db, `la eliminación del cliente ${doc}`, () =>
        db.query('DELETE FROM public.clients WHERE doc = $1', [doc]));
    }
  }
}

/* ---------- Salud ---------- */
app.get('/api/health', async (_req, res) => {
  if (!pool) return res.status(503).json({ status: 'degraded', database: 'unconfigured' });
  try { await pool.query('SELECT 1'); res.json({ status: 'ok', database: 'connected' }); }
  catch (_error) { res.status(503).json({ status: 'degraded', database: 'unavailable' }); }
});

/* ---------- Sesión ---------- */
app.post('/api/login', loginLimiter, async (req, res) => {
  if (!sessionSecret) return res.status(503).json({ error: 'Configura SESSION_SECRET en Render.' });
  const body = req.body || {};
  const rawUsername = String(body.username || '');
  const password = String(body.password || '');
  let role = null;
  let name = rawUsername.trim();
  let reason = 'faltan usuario o contraseña';

  // 1) Administrador definido en las variables de entorno de Render
  if (adminUsername && adminPassword && safeEqual(rawUsername, adminUsername) && safeEqual(password, adminPassword)) {
    role = 'admin';
    name = adminUsername;
  } else if (!pool) {
    reason = 'no hay conexión a la base de datos (falta DATABASE_URL) y no coincide con ADMIN_USERNAME / ADMIN_PASSWORD';
  } else if (name) {
    // 2) Usuarios guardados en la base de datos
    try {
      name = cleanUsername(rawUsername);
      const { rows } = await pool.query(
        'SELECT password_hash, role, active FROM public.atlanty_users WHERE username = $1', [name]);
      const u = rows[0];
      if (!u) {
        reason = adminUsername && name === adminUsername.toLowerCase()
          ? 'es el usuario de ADMIN_USERNAME pero la contraseña no coincide con ADMIN_PASSWORD'
          : 'el usuario no existe en atlanty_users';
      } else if (!u.active) {
        reason = 'el usuario está desactivado (active = false)';
      } else if (!ROLES[u.role]) {
        reason = `el rol "${u.role}" no es válido (usa admin, caja, seguridad o marketing)`;
      } else if (verifyPassword(password, u.password_hash)) {
        role = u.role;
      } else if (name.includes('@') && await supabaseSignIn(name, password)) {
        // Si el usuario es un correo, también se acepta la clave de Supabase Auth.
        role = u.role;
      } else {
        reason = /^[0-9a-f]{32}:[0-9a-f]{128}$/i.test(String(u.password_hash))
          ? 'la contraseña no coincide'
          : 'el hash guardado no tiene el formato salt:hash (¿se creó con bcrypt u otro método?)';
      }
    } catch (error) {
      reason = `error de base de datos: ${error.message}`;
      console.error('Error en login:', error.message);
    }
  }

  if (!role) {
    // El motivo real solo se ve en los logs del servidor; al navegador siempre le llega el mismo mensaje.
    console.warn(`Login rechazado para ${JSON.stringify(name.slice(0, 50))}: ${reason}`);
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  }
  res.cookie(cookieName, signSession(name, role), {
    httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/', maxAge: 12 * 60 * 60 * 1000
  });
  res.json({ user: name, role, permissions: ROLES[role] });
});
app.get('/api/me', requireAuth, (req, res) => res.json({ user: req.user, role: req.role, permissions: req.permissions }));
app.post('/api/logout', (_req, res) => {
  res.clearCookie(cookieName, { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/' });
  res.status(204).end();
});

/* ---------- Datos (filtrados por permisos) ---------- */
app.get('/api/state', requireAuth, async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  try {
    const { rows } = await pool.query('SELECT state FROM public.atlanty_app_state WHERE id = 1');
    const full = rows[0]?.state || emptyState();
    // Los módulos sin permiso se devuelven vacíos para no romper el frontend actual.
    res.json(Object.fromEntries(COLLECTIONS.map(k => [k, req.permissions[k] && Array.isArray(full[k]) ? full[k] : []])));
  } catch (error) {
    console.error('No se pudo leer el estado:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar los datos de Supabase.' });
  }
});

app.put('/api/state', requireAuth, async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  const state = req.body;
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return res.status(400).json({ error: 'Formato de datos inválido.' });
  }
  const editable = COLLECTIONS.filter(k => req.permissions[k] === 'rw');
  if (!editable.length) return res.status(403).json({ error: 'No tienes permiso para guardar cambios.' });
  if (editable.some(k => state[k] !== undefined && !Array.isArray(state[k]))) {
    return res.status(400).json({ error: 'Formato de datos inválido.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Asegura que la fila exista y la bloquea mientras se fusionan los cambios.
    await client.query(`INSERT INTO public.atlanty_app_state (id, state) VALUES (1, '{}'::jsonb) ON CONFLICT (id) DO NOTHING`);
    const { rows } = await client.query('SELECT state FROM public.atlanty_app_state WHERE id = 1 FOR UPDATE');
    const current = rows[0]?.state || {};
    // Solo se reemplazan los módulos donde el usuario tiene 'rw'; el resto se conserva.
    const merged = Object.fromEntries(COLLECTIONS.map(k => [
      k,
      editable.includes(k) && Array.isArray(state[k]) ? state[k] : (Array.isArray(current[k]) ? current[k] : [])
    ]));
    await client.query('UPDATE public.atlanty_app_state SET state = $1::jsonb, updated_at = now() WHERE id = 1', [JSON.stringify(merged)]);
    // Refleja los clientes en la tabla public.clients (solo si este usuario puede editarlos).
    if (editable.includes('clients') && Array.isArray(state.clients)) {
      await mirrorClients(client, Array.isArray(current.clients) ? current.clients : [], merged.clients);
    }
    await client.query('COMMIT');
    res.json({ saved: true, updatedAt: new Date().toISOString() });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('No se pudo guardar el estado:', error.message);
    res.status(500).json({ error: 'No se pudieron guardar los datos en Supabase.' });
  } finally {
    client.release();
  }
});

/* ---------- Administración de usuarios (solo módulo 'users') ---------- */
app.get('/api/roles', requireAuth, requireModule('users'), (_req, res) => res.json(ROLES));

app.get('/api/users', requireAuth, requireModule('users'), async (_req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  try {
    const { rows } = await pool.query('SELECT id, username, role, active, created_at FROM public.atlanty_users ORDER BY username');
    res.json(rows);
  } catch (error) {
    console.error('No se pudo listar usuarios:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar los usuarios.' });
  }
});

app.post('/api/users', requireAuth, requireModule('users', 'rw'), async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  const { password, role } = req.body || {};
  const username = cleanUsername(req.body?.username);
  if (!username || username.length > 50 || typeof password !== 'string' || password.length < 8 || !ROLES[role]) {
    return res.status(400).json({ error: 'Datos inválidos. La clave debe tener al menos 8 caracteres.' });
  }
  if (adminUsername && username === adminUsername.toLowerCase()) {
    return res.status(409).json({ error: 'Ese nombre está reservado.' });
  }
  try {
    await pool.query('INSERT INTO public.atlanty_users (username, password_hash, role) VALUES ($1, $2, $3)',
      [username, hashPassword(password), role]);
    res.status(201).json({ created: true });
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Ese usuario ya existe.' });
    console.error('No se pudo crear el usuario:', error.message);
    res.status(500).json({ error: 'No se pudo crear el usuario.' });
  }
});

app.patch('/api/users/:id', requireAuth, requireModule('users', 'rw'), async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  const id = Number(req.params.id);
  const { role, active, password } = req.body || {};
  if (!Number.isInteger(id)) return res.status(400).json({ error: 'Id inválido.' });
  if (role !== undefined && !ROLES[role]) return res.status(400).json({ error: 'Rol inválido.' });
  if (password !== undefined && (typeof password !== 'string' || password.length < 8)) {
    return res.status(400).json({ error: 'La clave debe tener al menos 8 caracteres.' });
  }
  try {
    const { rowCount } = await pool.query(
      `UPDATE public.atlanty_users SET
         role = COALESCE($2, role),
         active = COALESCE($3, active),
         password_hash = COALESCE($4, password_hash)
       WHERE id = $1`,
      [id, role ?? null, typeof active === 'boolean' ? active : null, password ? hashPassword(password) : null]);
    if (!rowCount) return res.status(404).json({ error: 'Usuario no encontrado.' });
    res.json({ updated: true });
  } catch (error) {
    console.error('No se pudo actualizar el usuario:', error.message);
    res.status(500).json({ error: 'No se pudo actualizar el usuario.' });
  }
});

/* ---------- Frontend ---------- */
app.use(express.static(path.join(__dirname, 'public'), { index: 'index.html', dotfiles: 'deny', maxAge: isProduction ? '1h' : 0 }));
app.get('/{*splat}', (_req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((err, _req, res, _next) => {
  console.error('Error de solicitud:', err.message);
  res.status(400).json({ error: 'Solicitud inválida.' });
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Atlanty escuchando en el puerto ${port}`);
  ensureSchema();
});
async function shutdown() { server.close(async () => { if (pool) await pool.end(); process.exit(0); }); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
module.exports = { app, pool, safeEqual };