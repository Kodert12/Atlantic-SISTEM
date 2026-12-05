'use strict';
// Portal de clientes. Usa tu DATABASE_URL (igual que el resto del backend).
// .env necesita: DATABASE_URL (ya lo tienes) y PORTAL_SECRET (texto largo y secreto, 24+ caracteres)
// Requiere: npm install pg   (si ya lo usas en server.js, no hace falta)
const express = require('express');
const crypto = require('crypto');
const { Pool } = require('pg');
const { recordLogin } = require('./audit');

const SECRET = process.env.PORTAL_SECRET;
if (!SECRET || SECRET.length < 24) throw new Error('Falta PORTAL_SECRET (24+ caracteres) en .env');

const url = process.env.DATABASE_URL || '';
const pool = new Pool({
  connectionString: url,
  ssl: process.env.DATABASE_SSL === 'false' || /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false }
});
pool.on('error', error => {
  console.error('Conexión inactiva del portal interrumpida:', error.code || error.message);
});

const APUESTA_PREDETERMINADA = 50;
const APUESTA_MAXIMA = 1000;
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
function firmar(accountId, version = 0) {
  const p = Buffer.from(JSON.stringify({ a: accountId, version, exp: Date.now() + SESION_MS })).toString('base64url');
  return p + '.' + crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
}
function leer(token) {
  const [p, s] = (token || '').split('.');
  if (!p || !s) return null;
  const e = crypto.createHmac('sha256', SECRET).update(p).digest('base64url');
  const a = Buffer.from(s), b = Buffer.from(e);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const d = JSON.parse(Buffer.from(p, 'base64url')); return d.exp > Date.now() && d.a ? d : null; } catch { return null; }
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
const errorNombre = "Escribe un nombre válido: usa letras y, si corresponde, espacios, guiones o apóstrofos.";
const nombreValido = (nombre) => nombre.length <= 120 && !/\p{Default_Ignorable_Code_Point}/u.test(nombre) && /^(?:\p{L}\p{M}*)+(?:(?: +|['\u2019\u002d])(?:\p{L}\p{M}*)+)*$/u.test(nombre);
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
  const session = leer((req.headers.authorization || '').replace('Bearer ', ''));
  if (!session) return res.status(401).json({ error: 'Sesión vencida. Ingresa de nuevo.' });
  const { rows: [account] } = await pool.query(`
    SELECT to_jsonb(a)->>'frozen_at' AS frozen_at,
      coalesce((to_jsonb(a)->>'session_version')::int,0) AS session_version
    FROM public.portal_accounts a WHERE id=$1`, [session.a]);
  if (account?.frozen_at) return res.status(403).json({ error: 'Tu cuenta está congelada. Comunícate con Atención al cliente.', code: 'ACCOUNT_FROZEN' });
  if (!account || account.session_version !== (session.version ?? 0)) {
    return res.status(401).json({ error: 'Sesión vencida. Ingresa de nuevo.' });
  }
  req.accountId = session.a;
  next();
}
async function perfil(accountId) {
  const r = await pool.query(
    `SELECT c.name AS nombre, a.email, c.phone AS telefono, a.credits AS creditos,
      CASE WHEN c.membership_status='Activa' AND (c.membership_end IS NULL OR
        c.membership_end >= (now() AT TIME ZONE 'America/Lima')::date) THEN c.tier END AS membresia_activa
     FROM public.portal_accounts a JOIN public.clients c ON c.id = a.client_id
     WHERE a.id = $1`, [accountId]);
  return r.rows[0];
}

// ---------- registro: crea el cliente en tu tabla clients (aparece en el CRM) ----------
router.post('/registro', limitar(5, 60_000), async (req, res) => {
  const apellidos = typeof req.body.apellidos === 'string' ? req.body.apellidos.trim().normalize('NFC') : '';
  const address = texto(req.body.direccion, 200), district = texto(req.body.ciudad, 100);
  const gender = req.body.genero;
  const nombres = typeof req.body.nombre === 'string' ? req.body.nombre.trim().normalize('NFC') : '';
  const email = texto(req.body.email, 160).toLowerCase();
  const tel = texto(req.body.telefono, 30), nac = texto(req.body.nacimiento, 10), pass = texto(req.body.password, 100);
  const tipoDoc = texto(req.body.tipoDoc, 20), doc = texto(req.body.documento, 20).toUpperCase();

  const nombre = [nombres, apellidos].filter(Boolean).join(" ");
  if (!nombres || !apellidos || !address || !district || !email || !tel || !nac || !pass || !doc) return res.status(400).json({ error: 'Completa todos los campos.' });
  if (!["Masculino", "Femenino", "Prefiero no indicar"].includes(gender)) return res.status(400).json({ error: "Selecciona una opción de género." });
  if (!nombreValido(nombres) || !nombreValido(apellidos) || !nombreValido(nombre)) return res.status(400).json({ error: errorNombre });
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email)) return res.status(400).json({ error: 'Correo no válido.' });
  if (!TIPOS_DOC.includes(tipoDoc) || !/^[A-Z0-9]{4,20}$/.test(doc)) return res.status(400).json({ error: 'Documento no válido.' });
  if (req.body.acepta !== true) return res.status(400).json({error:'Acepta las condiciones de la demo.'});
  if (pass.length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
  if (edad(nac) < 18) return res.status(400).json({ error: 'Debes ser mayor de 18 años.' });

  const db = await pool.connect();
  try {
    await db.query('begin');
    const appId = String(-crypto.randomInt(1, 2**47));
    const payload = JSON.stringify({id:Number(appId),name:nombre,firstName:nombres,lastName:apellidos,address,district,gender,doc,email,phone:tel,docType:tipoDoc,birthDate:nac,tier:null,status:'Activo',visits:0});
    const cl = await db.query(
      `insert into public.clients (name, doc, doc_type, email, phone, birth_date, tier, status, app_id, payload, address, district, gender)
       values ($1,$2,$3,$4,$5,$6,NULL,'Activo',$7,$8::jsonb,$9,$10,$11) returning id`, [nombre, doc, tipoDoc, email, tel, nac, appId, payload, address, district, gender]);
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
    const r = await pool.query( `SELECT id,password_hash,to_jsonb(a)->>'frozen_at' AS frozen_at,
      coalesce((to_jsonb(a)->>'session_version')::int,0) AS session_version
      FROM public.portal_accounts a WHERE email=$1`, [texto(req.body.email, 160).toLowerCase()]);
    const a = r.rows[0];
    if (!a || !(await checkPass(texto(req.body.password, 100), a.password_hash)))
      return res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
    if (a.frozen_at) return res.status(403).json({ error: "Tu cuenta está congelada. Comunícate con Atención al cliente." });
    const profile = await perfil(a.id);
    await recordLogin(pool, profile?.nombre || 'Cliente', 'cliente', String(a.id));
    res.json({ token: firmar(a.id, a.session_version), ...profile });
  } catch (e) { console.error('login portal:', e.message); res.status(500).json({ error: 'Error del servidor.' }); }
});

// El enlace caduca y su firma cambia en cuanto se cambia la contraseña.
function resetSignature(account, expires) {
  return crypto.createHmac('sha256', SECRET)
    .update(JSON.stringify(['portal-password-reset', account.id, account.email, account.password_hash, expires]))
    .digest('hex');
}

router.post('/recuperar', limitar(4, 15 * 60_000), async (req, res) => {
  const { RESEND_API_KEY, PORTAL_RESET_FROM, PORTAL_PUBLIC_URL } = process.env;
  if (!RESEND_API_KEY || !PORTAL_RESET_FROM || !PORTAL_PUBLIC_URL) {
    return res.status(503).json({ error: 'La recuperación por correo todavía no está habilitada.' });
  }
  const email = texto(req.body?.email, 160).toLowerCase();
  const { rows: [account] } = await pool.query(
    'SELECT id,email,password_hash FROM public.portal_accounts WHERE email=$1', [email]);
  if (account) {
    const expires = Date.now() + 15 * 60_000;
    const link = new URL('/recuperar', PORTAL_PUBLIC_URL);
    link.hash = 'restablecer=' + [account.id, expires, resetSignature(account, expires)].join('.');
    try {
      const delivery = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + RESEND_API_KEY, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ from: PORTAL_RESET_FROM, to: [account.email],
          subject: 'Restablece tu contraseña de ATLANTY CITY',
          text: 'Abre este enlace en los próximos 15 minutos: ' + link.href })
      });
      if (!delivery.ok) console.error('Entrega de recuperación rechazada:', delivery.status);
    } catch (error) {
      console.error('Falló la entrega de recuperación:', error.name);
    }
  }
  res.json({ message: 'Si existe una cuenta con ese correo, recibirás un enlace para cambiar la contraseña.' });
});

router.post('/restablecer', limitar(6, 15 * 60_000), async (req, res) => {
  const { token, password } = req.body || {};
  const match = typeof token === 'string' && /^(\d{1,18})\.(\d{13})\.([a-f0-9]{64})$/.exec(token);
  const invalid = () => res.status(400).json({ error: 'El enlace venció o ya fue usado. Solicita otro.' });
  if (!match || Number(match[2]) <= Date.now()) return invalid();
  if (typeof password !== 'string' || password.trim() !== password || password.length < 8 || password.length > 100) {
    return res.status(400).json({ error: 'Usa entre 8 y 100 caracteres, sin espacios al principio o al final.' });
  }
  const [, id, expires, signature] = match;
  const { rows: [account] } = await pool.query(
    'SELECT id,email,password_hash FROM public.portal_accounts WHERE id=$1', [id]);
  if (!account || !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(resetSignature(account, Number(expires))))) return invalid();
  const newHash = await hashPass(password);
  const changed = await pool.query(
    'UPDATE public.portal_accounts SET password_hash=$1 WHERE id=$2 AND password_hash=$3 AND email=$4 AND clock_timestamp() < to_timestamp($5::double precision / 1000)',
    [newHash, id, account.password_hash, account.email, expires]);
  if (!changed.rowCount) return invalid();
  res.json({ message: 'Contraseña actualizada. Ya puedes ingresar.' });
});

router.post('/cupon', requiereSesion, limitar(8, 60_000), async (req, res) => {
  const code = texto(req.body?.code, 64).toUpperCase();
  if (!code) return res.status(400).json({ error: 'Ingresa el código del cupón.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(`
      SELECT p.id,p.payload,c.app_id,c.tier,c.status AS client_status,
             to_char(now() AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS day
      FROM public.promotions p CROSS JOIN public.portal_accounts a
      JOIN public.clients c ON c.id=a.client_id
      WHERE a.id=$1 AND upper(p.payload->>'code')=$2 AND p.status='Activa'
        AND (now() AT TIME ZONE 'America/Lima')::date BETWEEN p.start_date AND p.end_date
        AND p.segment IN ('Todos',c.tier)
      FOR UPDATE OF p`, [req.accountId, code]);
    const offer = rows.length === 1 ? rows[0] : null;
    if (!offer || offer.client_status !== 'Activo') {
      return res.status(404).json({ error: 'Ese cupón no está disponible para tu cuenta.' });
    }
    if (Number(offer.payload.welcomePercent) > 0) {
      return res.status(400).json({ error: 'Ingresa este código en el formulario de tu primera recarga.' });
    }
    const claims = Array.isArray(offer.payload.claims) ? offer.payload.claims : [];
    const cost = Number(offer.payload.unitCost || 0);
    const spent = claims.reduce((sum, claim) => sum + Number(claim.cost || 0), 0);
    if (claims.some(claim => String(claim.clientId) === offer.app_id)) {
      return res.status(409).json({ error: 'Ya activaste este cupón.' });
    }
    if ((offer.payload.limit > 0 && claims.length >= offer.payload.limit)
        || (offer.payload.budget > 0 && Math.round((spent + cost) * 100) > Math.round(offer.payload.budget * 100))) {
      return res.status(409).json({ error: 'El cupón se agotó.' });
    }
    claims.push({ clientId: Number(offer.app_id), date: offer.day, cost });
    await client.query("UPDATE public.promotions SET payload=jsonb_set(payload,'{claims}',$2::jsonb) WHERE id=$1",
      [offer.id, JSON.stringify(claims)]);
    await client.query('COMMIT');
    res.json({ message: 'Cupón activado. Beneficio: ' + (offer.payload.discount || offer.payload.name) });
  } finally {
    await client.query('ROLLBACK').catch(() => {});
    client.release();
  }
});

router.get('/me', requiereSesion, async (req, res) => {
  const p = await perfil(req.accountId);
  p ? res.json(p) : res.status(401).json({ error: 'Cuenta no encontrada.' });
});

router.patch('/me', requiereSesion, limitar(8, 60_000), async (req, res) => {
  const fields = req.body || {};
  const nombre = typeof fields.nombre === 'string' ? fields.nombre.trim().normalize('NFC') : '';
  const email = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '';
  const telefono = typeof fields.telefono === 'string' ? fields.telefono.trim() : '';
  const actual = typeof fields.passwordActual === 'string' ? fields.passwordActual.trim() : '';
  const nueva = typeof fields.passwordNueva === 'string' ? fields.passwordNueva.trim() : '';

  if (!nombreValido(nombre)) return res.status(400).json({ error: errorNombre });
  if (!telefono || telefono.length > 30) {
    return res.status(400).json({ error: 'Escribe un teléfono válido.' });
  }
  if (!/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/u.test(email) || email.length > 160) {
    return res.status(400).json({ error: 'Escribe un correo válido.' });
  }
  if (!actual || actual.length > 100 || (fields.passwordNueva && (nueva.length < 8 || nueva.length > 100))) {
    return res.status(400).json({ error: 'Ingresa tu contraseña actual. La nueva debe tener entre 8 y 100 caracteres.' });
  }

  try {
    const { rows: [cuenta] } = await pool.query(
      'SELECT password_hash FROM public.portal_accounts WHERE id = $1', [req.accountId]);
    if (!cuenta) return res.status(401).json({ error: 'Cuenta no encontrada.' });
    if (!await checkPass(actual, cuenta.password_hash)) {
      return res.status(403).json({ error: 'La contraseña actual es incorrecta.' });
    }

    const passwordHash = nueva ? await hashPass(nueva) : cuenta.password_hash;
    // Actualiza la cuenta y su ficha en una sola sentencia.
    const { rows: [updated] } = await pool.query(`
      WITH cuenta AS (
        UPDATE public.portal_accounts SET email = $3, password_hash = $4
        WHERE id = $1 AND password_hash = $2
        RETURNING client_id, credits, email
      )
      UPDATE public.clients AS cliente
      SET name = $5, email = cuenta.email, phone = $6, updated_at = now(),
          payload = CASE WHEN jsonb_typeof(cliente.payload) = 'object' THEN
            cliente.payload || jsonb_build_object('name', $5::text, 'email', cuenta.email, 'phone', $6::text)
          ELSE cliente.payload END
      FROM cuenta WHERE cliente.id = cuenta.client_id
      RETURNING cliente.name AS nombre, cuenta.email, cliente.phone AS telefono, cuenta.credits AS creditos
    `, [req.accountId, cuenta.password_hash, email, passwordHash, nombre, telefono]);
    if (!updated) return res.status(409).json({ error: 'La cuenta cambió. Vuelve a cargar tus datos.' });
    return res.json(updated);
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Ese correo ya tiene una cuenta.' });
    console.error('actualizar perfil portal:', error.code || 'error');
    return res.status(500).json({ error: 'No se pudieron guardar tus datos.' });
  }
});

// ---------- jugar: resultado y saldo se calculan solo aquí ----------
const SIMBOLOS = ['🍒', '🍋', '🔔', '⭐', '7️⃣'];
const ROJOS = new Set([1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36]);
const azar = n => crypto.randomInt(n);

router.post('/jugar', limitar(60, 60_000), requiereSesion, async (req, res) => {
  const { apuesta = APUESTA_PREDETERMINADA } = req.body || {};
  if (!Number.isInteger(apuesta) || apuesta < 1 || apuesta > APUESTA_MAXIMA) {
    return res.status(400).json({ error: `Elige una cantidad entera entre 1 y ${APUESTA_MAXIMA} créditos.` });
  }
  let premio = 0, resultado, juego;
  if (req.body?.juego === 'tragamonedas') {
    juego = 'tragamonedas';
    const r = [azar(5), azar(5), azar(5)].map(i => SIMBOLOS[i]);
    if (r[0] === r[1] && r[1] === r[2]) premio = apuesta * (r[0] === '7️⃣' ? 15 : 5);
    else if (r[0] === r[1] || r[1] === r[2] || r[0] === r[2]) premio = apuesta;
    resultado = { rodillos: r };
  } else if (req.body?.juego === 'ruleta' && ['rojo', 'negro'].includes(req.body.color)) {
    juego = 'ruleta';
    const n = azar(37), col = n === 0 ? 'verde' : ROJOS.has(n) ? 'rojo' : 'negro';
    if (col === req.body.color) premio = Math.floor(apuesta * 185 / 100);
    resultado = { numero: n, color: col, eligio: req.body.color };
  } else if (req.body?.juego === 'dados' && ['bajo', 'alto'].includes(req.body.color)) {
    juego = 'dados';
    const dados = [azar(6) + 1, azar(6) + 1];
    const suma = dados[0] + dados[1];
    if ((suma < 7 && req.body.color === 'bajo') || (suma > 7 && req.body.color === 'alto')) {
      premio = Math.floor(apuesta * 21 / 10);
    }
    resultado = { dados, suma, eligio: req.body.color };
  } else if (req.body?.juego === 'moneda' && ['cara', 'sello'].includes(req.body.color)) {
    juego = 'moneda';
    const lado = azar(2) === 0 ? 'cara' : 'sello';
    if (lado === req.body.color) premio = Math.floor(apuesta * 18 / 10);
    resultado = { lado, eligio: req.body.color };
  } else return res.status(400).json({ error: 'Juego no válido.' });

  try {
    // El saldo y el historial se guardan juntos. El UPDATE bloquea la fila al jugar en paralelo.
    const hasCatalog = res.locals.portalServicesReady;
    const { rows } = await pool.query(`
      WITH saldo AS (
        UPDATE public.portal_accounts
        SET credits = credits - $2 + $3
        WHERE id = $1 AND credits >= $2
        RETURNING id, credits
      ), partida AS (
        INSERT INTO public.portal_plays (account_id, game, bet, prize, result${hasCatalog ? ', machine_code' : ''})
        SELECT id, $4, $2, $3, $5::jsonb${hasCatalog ? `, (
          SELECT m.code FROM public.portal_machines m
          JOIN public.portal_games g ON g.code = m.game_code
          WHERE m.game_code = $4 AND m.enabled AND g.enabled ORDER BY m.code LIMIT 1
        )` : ''} FROM saldo
        RETURNING account_id
      )
      SELECT credits FROM saldo JOIN partida ON partida.account_id = saldo.id
    `, [req.accountId, apuesta, premio, juego, JSON.stringify(resultado)]);
    if (!rows.length) return res.status(400).json({ error: 'No tienes créditos suficientes.' });
    res.json({ ...resultado, apuesta, premio, creditos: rows[0].credits });
  } catch (e) { console.error('jugar portal:', e.message); res.status(500).json({ error: 'Error del servidor.' }); }
});

function tableReady(_req, res, next) {
  if (!res.locals.portalServicesReady) return res.status(503).json({ error: 'Las mesas de fichas no están disponibles.' });
  next();
}
require('./portal-memberships')(router, pool, requiereSesion, tableReady, limitar);
require('./chips').registerChips(router, pool, requiereSesion, limitar, tableReady);
require('./blackjack')(router, pool, requiereSesion, limitar, tableReady, APUESTA_MAXIMA);
require('./poker')(router, pool, requiereSesion, limitar, tableReady, APUESTA_MAXIMA);

require('./portal-services').portalServices(router, pool, requiereSesion, limitar);

module.exports = router;