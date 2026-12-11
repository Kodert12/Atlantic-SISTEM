'use strict';

require('dotenv').config();
const path = require('node:path');
const { readFileSync } = require('node:fs');
const crypto = require('node:crypto');
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const { recordLogin } = require('./server/audit');
const { createAuditAccess, auditDepartments } = require('./server/audit-access');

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
  admin:     { clients: 'rw', promos: 'rw', incidents: 'rw', visits: 'rw', transactions: 'rw', users: 'rw', audit: 'r' },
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
  message: { error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' }
});

const pool = process.env.DATABASE_URL ? new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  max: 5, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000
}) : null;
pool?.on('error', error => {
  console.error('Conexión inactiva del CRM interrumpida:', error.code || error.message);
});

/* Prepara autenticación y respaldo. Las tablas de módulos se crean con database/schema.sql. */
async function ensureSchema() {
  if (!pool) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS public.atlanty_app_state (
        id integer PRIMARY KEY, state jsonb NOT NULL DEFAULT '{}'::jsonb,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
      CREATE TABLE IF NOT EXISTS public.atlanty_users (
        id serial PRIMARY KEY, username text UNIQUE NOT NULL, password_hash text NOT NULL,
        role text NOT NULL, active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
    await pool.query(`SELECT pg_advisory_xact_lock(72159, 3);
      ${readFileSync(path.join(__dirname, 'database', 'crm-audit.sql'), 'utf8')}`);
    return true;
  } catch (error) {
    console.error('No se pudo preparar autenticación o auditoría:', error.message);
    return false;
  }
}

const auditReady = ensureSchema();
const auditAccess = createAuditAccess(pool);
async function staffPermissions(role) {
  if (role === 'admin' || !await auditAccess.granted(role)) return ROLES[role];
  return { ...ROLES[role], audit: 'r' };
}
async function setAuditActor(db, req) {
  if (!await auditReady) throw new Error('La bitácora no está disponible.');
  await db.query("SELECT set_config('atlanty.audit_actor',$1,true),set_config('atlanty.audit_role',$2,true)",
    [req.user,req.role]);
}
async function writeStaffAccount(req, sql, params) {
  if (!await auditReady) throw new Error('La bitácora no está disponible.');
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await setAuditActor(db,req);
    const result = await db.query(sql,params);
    await db.query('COMMIT');
    return result;
  } finally {
    await db.query('ROLLBACK').catch(() => {});
    db.release();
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
    return data.exp > Date.now() && Object.hasOwn(ROLES, data.role) ? data : null;
  } catch { return null; }
}
async function requireAuth(req, res, next) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ error: 'Tu sesión venció. Inicia sesión nuevamente.' });
  req.user = session.username;
  req.role = session.role;
  if (!(session.role === 'admin' && adminUsername && adminPassword && session.username === adminUsername)) {
    try {
      const { rows: [staff] } = await pool.query(
        'SELECT role FROM public.atlanty_users WHERE username = $1 AND active', [session.username]);
      if (!staff || !Object.hasOwn(ROLES, staff.role)) return res.status(401).json({ error: 'La cuenta no está activa.' });
      req.role = staff.role;
    } catch (error) {
      return next(error);
    }
  }
  req.permissions = ROLES[req.role];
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

/* ---------- Salud ---------- */
app.get('/api/health', async (_req, res) => {
  if (!pool) return res.status(503).json({ status: 'degraded', database: 'unconfigured' });
  try {
    const { rows } = await pool.query(`SELECT to_regclass('public.clients') AS clients, to_regclass('public.promotions') AS promotions, to_regclass('public.incidents') AS incidents, to_regclass('public.customer_visits') AS visits, to_regclass('public.financial_movements') AS movements`);
    const schemaReady = Object.values(rows[0] || {}).every(Boolean);
    if (!schemaReady) return res.status(503).json({ status: 'degraded', database: 'connected', schema: 'missing_tables' });
    res.json({ status: 'ok', database: 'connected', schema: 'ready' });
  } catch (_error) { res.status(503).json({ status: 'degraded', database: 'unavailable' }); }
});

/* ---------- Sesión ---------- */
async function authenticateStaff(rawUsername, password) {
  if (!sessionSecret || !rawUsername || !password) return null;
  let role = null;
  let name = rawUsername.trim();

  // 1) Administrador definido en las variables de entorno de Render
  if (adminUsername && adminPassword && safeEqual(rawUsername, adminUsername) && safeEqual(password, adminPassword)) {
    role = 'admin';
    name = adminUsername;
  } else if (pool && name) {
    // 2) Usuarios guardados en la base de datos
    try {
      name = cleanUsername(rawUsername);
      const { rows } = await pool.query(
        'SELECT password_hash, role FROM public.atlanty_users WHERE username = $1 AND active', [name]);
      const u = rows[0];
      if (u && Object.hasOwn(ROLES, u.role)) {
        // Clave local (si existe) o, si el usuario es un correo, Supabase Auth.
        const ok = verifyPassword(password, u.password_hash)
          || (name.includes('@') && await supabaseSignIn(name, password));
        if (ok) role = u.role;
      }
    } catch (error) { console.error('Error en login:', error.message); }
  }

  return role ? { user: name, role, permissions: await staffPermissions(role) } : null;
}

async function respondWithStaffSession(res, staff) {
  if (await auditReady) await recordLogin(pool, staff.user, staff.role);
  res.cookie(cookieName, signSession(staff.user, staff.role), {
    httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/', maxAge: 12 * 60 * 60 * 1000
  });
  return res.json({ ...staff, redirect: '/admin/dashboard' });
}

app.post('/api/login', loginLimiter, async (req, res) => {
  if (!sessionSecret) return res.status(503).json({ error: 'Configura SESSION_SECRET en Render.' });
  const { username, password } = req.body || {};
  const staff = await authenticateStaff(String(username || ''), String(password || ''));
  if (!staff) return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  return respondWithStaffSession(res, staff);
});

app.post('/api/portal/login', loginLimiter, async (req, res, next) => {
  // El formulario común envía username. Conservamos el login anterior por email.
  const { username, password } = req.body || {};
  if (typeof username !== 'string') return next();
  const staff = await authenticateStaff(username.trim(), String(password || ''));
  if (staff) return respondWithStaffSession(res, staff);
  if (!username.includes('@')) return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  req.body.email = username;
  return next();
});
app.get('/api/me', requireAuth, async (req, res) => {
  res.set('Cache-Control', 'no-store').json({
    user: req.user, role: req.role, permissions: await staffPermissions(req.role)
  });
});
app.post('/api/logout', (_req, res) => {
  res.clearCookie(cookieName, { httpOnly: true, secure: isProduction, sameSite: 'strict', path: '/' });
  res.status(204).end();
});

/* ---------- Persistencia por tablas (filtrada por permisos) ---------- */
const TABLES = {
  clients: 'clients', promos: 'promotions', incidents: 'incidents',
  visits: 'customer_visits', transactions: 'financial_movements'
};
const asNumberId = value => /^-?\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
function payloadFromRow(row) {
  if (row.payload && typeof row.payload === 'object') return { ...row.payload, id: asNumberId(row.app_id || row.id) };
  // Compatibilidad con filas creadas directamente en las tablas antes de esta versión.
  return { id: asNumberId(row.app_id || row.id), ...(row.email ? {email:row.email, phone:row.phone, docType:row.doc_type, birthDate:row.birth_date instanceof Date ? row.birth_date.toISOString().slice(0,10) : row.birth_date, tier:row.tier,status:row.status,visits:row.visits} : {}), ...(row.name ? { name: row.name } : {}), ...(row.doc ? { doc: row.doc } : {}), ...(row.type ? { type: row.type } : {}) };
}
async function readCollection(client, key) {
  const table = TABLES[key];
  const { rows } = await client.query(`SELECT * FROM public.${table} ORDER BY id`);
  return rows.map(payloadFromRow);
}
async function writeCollection(client, key, records, isAdmin) {
  const table = TABLES[key];
  if (key === "visits" || key === "transactions") records = records.filter(row => !/^-\d+$/.test(String(row.id)));
  const ids = records.map((r, i) => String(r.id ?? `legacy-${i + 1}`));
  if (isAdmin) {
    await client.query(`DELETE FROM public.${table} WHERE app_id IS NOT NULL AND NOT (app_id = ANY($1::text[]))${['clients','visits','transactions'].includes(key) ? " AND app_id NOT LIKE '-%'" : ''}`, [ids]);
  } else {
    const { rows } = await client.query(
      `SELECT app_id FROM public.${table} WHERE app_id = ANY($1::text[]) FOR UPDATE`, [ids]);
    const existing = new Set(rows.map(row => row.app_id));
    if (ids.some(id => !existing.has(id))) {
      const error = new Error('Esta gerencia solo puede editar registros existentes.');
      error.status = 403;
      throw error;
    }
  }
  for (let i = 0; i < records.length; i++) {
    const r = records[i] || {};
    const appId = ids[i];
    if (key === 'clients') {
      delete r.portalBalance;
      delete r.membershipSpending;
      const { rows: [current] } = await client.query(
        'SELECT payload FROM public.clients WHERE app_id=$1 FOR UPDATE', [appId]);
      const data = current?.payload;
      if (data?.membershipPurchaseId && data.membershipPurchaseId !== r.membershipPurchaseId) {
        for (const field of ['tier','membershipPrice','membershipStart','membershipEnd','membershipStatus',
          'paymentStatus','membershipPayment','membershipPaidAt','membershipReference','membershipPurchaseId']) {
          r[field] = data[field];
        }
      }
    }
    if (key === 'promos') {
      const { rows: [current] } = await client.query(
        'SELECT payload FROM public.promotions WHERE app_id=$1 FOR UPDATE', [appId]);
      const claims = new Map((current?.payload?.claims || []).map(claim => [String(claim.clientId), claim]));
      for (const claim of r.claims || []) if (!claims.has(String(claim.clientId))) claims.set(String(claim.clientId), claim);
      r.claims = [...claims.values()];
    }
    const payload = JSON.stringify({ ...r, id: asNumberId(appId) });
    if (key === 'clients') {
      const doc = String(r.doc || `ATLANTY-${appId}`);
      await client.query(`INSERT INTO public.clients (app_id,payload,name,doc,email,phone,doc_type,birth_date,nationality,gender,address,district,occupation,contact_preference,client_notes,marketing_consent,membership_price,membership_start,membership_end,membership_status,payment_status,membership_payment,membership_paid_at,membership_reference,tier,status,visits,updated_at)
        VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,now())
        ON CONFLICT (app_id) WHERE app_id IS NOT NULL DO UPDATE SET payload=EXCLUDED.payload,name=EXCLUDED.name,doc=EXCLUDED.doc,email=EXCLUDED.email,phone=EXCLUDED.phone,doc_type=EXCLUDED.doc_type,birth_date=EXCLUDED.birth_date,nationality=EXCLUDED.nationality,gender=EXCLUDED.gender,address=EXCLUDED.address,district=EXCLUDED.district,occupation=EXCLUDED.occupation,contact_preference=EXCLUDED.contact_preference,client_notes=EXCLUDED.client_notes,marketing_consent=EXCLUDED.marketing_consent,membership_price=EXCLUDED.membership_price,membership_start=EXCLUDED.membership_start,membership_end=EXCLUDED.membership_end,membership_status=EXCLUDED.membership_status,payment_status=EXCLUDED.payment_status,membership_payment=EXCLUDED.membership_payment,membership_paid_at=EXCLUDED.membership_paid_at,membership_reference=EXCLUDED.membership_reference,tier=EXCLUDED.tier,status=EXCLUDED.status,visits=EXCLUDED.visits,updated_at=now()`,
        [appId,payload,String(r.name||'Cliente'),doc,r.email||null,r.phone||null,r.docType||null,r.birthDate||null,r.nationality||null,r.gender||null,r.address||null,r.district||null,r.occupation||null,r.contactPreference||null,r.clientNotes||null,!!r.marketingConsent,r.membershipPrice??null,r.membershipStart||null,r.membershipEnd||null,r.membershipStatus||null,r.paymentStatus||null,r.membershipPayment||null,r.membershipPaidAt||null,r.membershipReference||null,r.tier||null,r.status||'Activo',Number(r.visits||0)]);
    } else if (key === 'promos') {
      await client.query(`INSERT INTO public.promotions (app_id,payload,name,segment,discount,start_date,end_date,status) VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7,$8) ON CONFLICT (app_id) WHERE app_id IS NOT NULL DO UPDATE SET payload=EXCLUDED.payload,name=EXCLUDED.name,segment=EXCLUDED.segment,discount=EXCLUDED.discount,start_date=EXCLUDED.start_date,end_date=EXCLUDED.end_date,status=EXCLUDED.status`, [appId,payload,String(r.name||'Promoción'),r.segment||null,r.discount||null,r.start||null,r.end||null,r.status||'Borrador']);
    } else if (key === 'incidents') {
      await client.query(`INSERT INTO public.incidents (app_id,payload,client_name,type,detail,owner,status) VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7) ON CONFLICT (app_id) WHERE app_id IS NOT NULL DO UPDATE SET payload=EXCLUDED.payload,client_name=EXCLUDED.client_name,type=EXCLUDED.type,detail=EXCLUDED.detail,owner=EXCLUDED.owner,status=EXCLUDED.status`, [appId,payload,r.client||null,String(r.type||'Consulta'),r.detail||null,r.owner||null,r.status||'Pendiente']);
    } else if (key === 'visits') {
      await client.query(`INSERT INTO public.customer_visits (app_id,payload,client_id,visit_date,visit_time,game,payment,chip_buyin,chip_cashout,service_sales,notes) VALUES ($1,$2::jsonb,(SELECT id FROM public.clients WHERE app_id=$11),$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (app_id) WHERE app_id IS NOT NULL DO UPDATE SET payload=EXCLUDED.payload,client_id=EXCLUDED.client_id,visit_date=EXCLUDED.visit_date,visit_time=EXCLUDED.visit_time,game=EXCLUDED.game,payment=EXCLUDED.payment,chip_buyin=EXCLUDED.chip_buyin,chip_cashout=EXCLUDED.chip_cashout,service_sales=EXCLUDED.service_sales,notes=EXCLUDED.notes`, [appId,payload,r.date||null,r.time||null,r.game||null,r.payment||null,Number(r.buyin||0),Number(r.cashout||0),Number(r.services||0),r.notes||null,String(r.clientId ?? '')]);
    } else {
      await client.query(`INSERT INTO public.financial_movements (app_id,payload,movement_date,type,category,amount,description) VALUES ($1,$2::jsonb,$3,$4,$5,$6,$7) ON CONFLICT (app_id) WHERE app_id IS NOT NULL DO UPDATE SET payload=EXCLUDED.payload,movement_date=EXCLUDED.movement_date,type=EXCLUDED.type,category=EXCLUDED.category,amount=EXCLUDED.amount,description=EXCLUDED.description`, [appId,payload,r.date||null,r.type==='income'?'income':'expense',r.category||null,Number(r.amount||0),r.description||null]);
    }
  }
}
app.get('/api/state', requireAuth, async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  const portalAvailable = await portalServicesReady;
  const client = await pool.connect();
  try {
    const result = {};
    for (const key of COLLECTIONS) result[key] = req.permissions[key] ? await readCollection(client,key) : [];
    if (req.role !== 'admin') {
      result.clients = result.clients.map(({ id, name, tier, status, marketingConsent, membershipStatus }) =>
        ({ id, name, tier, status, marketingConsent, membershipStatus }));
    }
    if (req.permissions.clients && req.permissions.transactions && portalAvailable) {
      const accounts = await client.query(`
        SELECT coalesce(c.app_id,c.id::text) AS id,a.credits,a.frozen_at,
               coalesce(sum(r.amount_cents),0) AS funded
        FROM public.portal_accounts a JOIN public.clients c ON c.id=a.client_id
        LEFT JOIN public.portal_recharges r ON r.account_id=a.id AND r.status='aprobada'
        GROUP BY c.id,a.id`);
      const balances = new Map(accounts.rows.map(row => [row.id, row]));
      for (const customer of result.clients) {
        const account = balances.get(String(customer.id));
        if (account) customer.portalBalance = { soles: Number(account.funded)/100, credits: account.credits, frozen: Boolean(account.frozen_at) };
      }
    }
    if (portalAvailable && req.permissions.clients && req.permissions.transactions) {
      const { rows } = await client.query(`
        WITH purchases AS (
          SELECT p.*,row_number() OVER (PARTITION BY p.account_id ORDER BY p.id DESC) AS position
          FROM public.portal_membership_purchases p
        )
        SELECT coalesce(c.app_id,c.id::text) AS id, sum(p.cost_credits) AS spent_credits,
          jsonb_agg(jsonb_build_object('plan',p.plan,'credits',p.cost_credits,'date',p.starts_on)
            ORDER BY p.id DESC) FILTER (WHERE p.position <= 10) AS recent
        FROM purchases p JOIN public.portal_accounts a ON a.id=p.account_id
        JOIN public.clients c ON c.id=a.client_id GROUP BY c.id`);
      const spending = new Map(rows.map(row => [row.id,{ credits:Number(row.spent_credits), recent:row.recent }]));
      for (const customer of result.clients) {
        const summary = spending.get(String(customer.id));
        if (summary) customer.membershipSpending = summary;
      }
    }
    res.set('Cache-Control', 'no-store').json(result);
  } catch (error) {
    console.error('No se pudo leer el estado:', error.message);
    res.status(500).json({ error: 'No se pudieron cargar los datos de las tablas de Supabase.' });
  } finally { client.release(); }
});
app.put('/api/state', requireAuth, async (req, res) => {
  if (!pool) return res.status(503).json({ error: 'La base de datos no está configurada.' });
  const state = req.body;
  if (!state || typeof state !== 'object' || Array.isArray(state)) return res.status(400).json({ error: 'Formato de datos inválido.' });
  const editable = COLLECTIONS.filter(k => req.permissions[k] === 'rw');
  if (!editable.length) return res.status(403).json({ error: 'No tienes permiso para guardar cambios.' });
  if (editable.some(k => state[k] !== undefined && !Array.isArray(state[k]))) return res.status(400).json({ error: 'Formato de datos inválido.' });
  if (!await auditReady) return res.status(503).json({ error: 'La bitácora no está disponible.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await setAuditActor(client,req);
    for (const key of editable) if (Array.isArray(state[key])) await writeCollection(client,key,state[key],req.role === 'admin');
    await client.query('COMMIT');
    res.json({ saved: true, storage: 'tables', updatedAt: new Date().toISOString() });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (error.status === 403) return res.status(403).json({ error: error.message });
    console.error('No se pudo guardar en tablas:', error.message);
    res.status(500).json({ error: 'No se pudieron guardar los datos en las tablas de Supabase.' });
  } finally { client.release(); }
});

/* ---------- Bitácora ---------- */
app.get('/api/audit/access', requireAuth, requireModule('users', 'rw'), async (_req, res) => {
  if (!await auditAccess.ready) return res.status(503).json({ error: 'El control de acceso no está disponible.' });
  res.set('Cache-Control', 'no-store').json(await auditAccess.list());
});
app.patch('/api/audit/access/:role', requireAuth, requireModule('users', 'rw'), async (req, res) => {
  const { role } = req.params;
  const { enabled } = req.body || {};
  if (!auditDepartments.includes(role) || typeof enabled !== 'boolean') {
    return res.status(400).json({ error: 'Gerencia o estado inválido.' });
  }
  if (!await auditAccess.ready || !await auditReady) {
    return res.status(503).json({ error: 'El control de acceso no está disponible.' });
  }
  await auditAccess.set(role, enabled, req.user);
  res.json({ role, enabled });
});
app.get('/api/audit', requireAuth, async (req, res) => {
  if (req.role !== 'admin' && !await auditAccess.granted(req.role)) {
    return res.status(403).json({ error: 'No tienes acceso a la bitácora.' });
  }
  if (!await auditReady) return res.status(503).json({ error: 'La bitácora no está disponible.' });
  const before = typeof req.query.before === 'string' && /^\d{1,18}$/.test(req.query.before) ? req.query.before : null;
  const kind = ['cliente','personal'].includes(req.query.kind) ? req.query.kind : null;
  const { rows } = await pool.query(`
    SELECT id,occurred_at,actor,role,action,resource,record_id,fields
    FROM public.crm_audit
    WHERE ($1::bigint IS NULL OR id<$1)
      AND ($2::text IS NULL OR ($2='cliente' AND role='cliente') OR ($2='personal' AND role<>'cliente'))
    ORDER BY id DESC LIMIT 51`, [before,kind]);
  res.set('Cache-Control','no-store').json({ events: rows.slice(0,50), next: rows.length > 50 ? rows[49].id : null });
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
  if (!username || username.length > 50 || typeof password !== 'string' || password.length < 8 || !Object.hasOwn(ROLES, role)) {
    return res.status(400).json({ error: 'Datos inválidos. La clave debe tener al menos 8 caracteres.' });
  }
  if (adminUsername && username === adminUsername.toLowerCase()) {
    return res.status(409).json({ error: 'Ese nombre está reservado.' });
  }
  try {
    await writeStaffAccount(req, 'INSERT INTO public.atlanty_users (username, password_hash, role) VALUES ($1, $2, $3)',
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
  if (role !== undefined && !Object.hasOwn(ROLES, role)) return res.status(400).json({ error: 'Rol inválido.' });
  if (password !== undefined && (typeof password !== 'string' || password.length < 8)) {
    return res.status(400).json({ error: 'La clave debe tener al menos 8 caracteres.' });
  }
  try {
    const { rowCount } = await writeStaffAccount(req,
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

async function preparePortal() {
  if (!pool || (process.env.PORTAL_SECRET || '').length < 24) return false;

  try {
    const { rows: [tables] } = await pool.query(`
      SELECT to_regclass('public.portal_accounts') AS accounts,
             to_regclass('public.portal_plays') AS plays
    `);
    if (!tables.accounts || !tables.plays) {
      const migration = readFileSync(path.join(__dirname, 'database', 'portal.sql'), 'utf8');
      await pool.query(`
        SELECT pg_advisory_xact_lock(72159, 1);
        ${migration}
      `);
      console.log('Tablas del portal preparadas.');
    }
    return true;
  } catch (error) {
    console.error('No se pudo preparar el esquema del portal:', error.code || error.message);
    return false;
  }
}

const portalReady = preparePortal();

const portalServicesReady = (async () => {
  if (!await portalReady || !await auditReady) return false;
  try {
    const migration = readFileSync(path.join(__dirname, 'database', 'portal-services.sql'), 'utf8');
    await pool.query(`SELECT pg_advisory_xact_lock(72159, 2); ${migration}`);
    return true;
  } catch (error) {
    console.error('No se pudieron preparar los servicios del portal:', error.code || error.message);
    return false;
  }
})();
app.use('/api/crm/portal', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});
require('./server/portal-services').crmServices(app, pool, requireAuth, requireModule, portalServicesReady);


/* ---------- Frontend ---------- */
app.use('/api/portal', async (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (!pool || !process.env.PORTAL_SECRET || process.env.PORTAL_SECRET.length < 24) return res.status(503).json({error:'Portal no configurado.'});
  if (!await portalReady) return res.status(503).json({ error: 'El portal no está disponible temporalmente.' });
  res.locals.portalServicesReady = await portalServicesReady;
  if (!res.locals.portalServicesReady && /^\/(support|recharges)(?:\/|$)/.test(req.path)) {
    return res.status(503).json({ error: 'Este servicio no está disponible temporalmente.' });
  }
  return require('./server/portal-rautes')(req,res,next);
});
app.use('/api', (_req,res) => res.status(404).json({error:'Ruta no encontrada.'}));
app.get(['/login', '/registro'], (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  if (readSession(req)) return res.redirect('/admin/dashboard');
  return next();
});
app.get(['/', '/registro', '/login', '/juegos', '/mi-cuenta', '/recuperar'], (_req, res) =>
  res.sendFile(path.join(__dirname, 'public', 'portal.html')));
app.get(['/solitario', '/solitaire.html'], (_req, res) => res.redirect('/juegos'));
app.get('/admin/login', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (readSession(req)) return res.redirect('/admin/dashboard');
  res.sendFile(path.join(__dirname, 'server', 'admin-login.html'));
});
const crmPage = readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
const release = process.env.RENDER_GIT_COMMIT;
const crmPageWithAssets = /^[a-f0-9]{40}$/i.test(release || '')
  ? crmPage.replace(/((?:src|href)="\.\/assets\/[^"?]+)"/g, `$1?v=${release}"`)
  : crmPage;

app.get(['/admin', '/admin/dashboard', '/index.html'], (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!readSession(req)) return res.redirect('/admin/login');
  return res.type('html').send(crmPageWithAssets);
});
app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), {
  index: false, dotfiles: 'deny', maxAge: isProduction ? '1h' : 0
}));
app.get('/{*splat}', (_req, res) => res.status(404).send('Página no encontrada')); 
app.use((err, _req, res, _next) => {
  console.error('Error de solicitud:', err.message);
  res.status(400).json({ error: 'Solicitud inválida.' });
});

const server = app.listen(port, '0.0.0.0', () => {
  console.log(`Atlanty escuchando en el puerto ${port}`);
});
async function shutdown() { server.close(async () => { if (pool) await pool.end(); process.exit(0); }); }
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
module.exports = { app, pool, safeEqual };