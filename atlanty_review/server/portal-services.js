'use strict';

const { addEvent } = require('./audit');

const teams = {
  atencion: { role: 'seguridad', reply: 'Tu mensaje llegó a Atención al cliente. El equipo te responderá por aquí.' },
  caja: { role: 'caja', reply: 'Caja revisará tu consulta. Si es por una recarga, indica su referencia sin enviar claves ni datos de tarjeta.' },
  membresias: { role: 'marketing', reply: 'El equipo de Membresías te ayudará con planes y beneficios.' }
};

const messageBody = value => typeof value === 'string' ? value.trim() : '';
const validMessage = body => body.length > 0 && body.length <= 1500;
const visibleTeams = role => Object.keys(teams).filter(team => role === 'admin' || teams[team].role === role);
const LIMIT_CENTS = 50000;
const TODAY = "(date_trunc('day', now() AT TIME ZONE 'America/Lima') AT TIME ZONE 'America/Lima')";

async function messages(pool, condition, params) {
  const { rows } = await pool.query(`
    SELECT * FROM (
      SELECT m.id, m.sender, m.body, m.created_at
      FROM public.portal_messages m JOIN public.portal_conversations c ON c.id = m.conversation_id
      WHERE ${condition} ORDER BY m.id DESC LIMIT 100
    ) recent ORDER BY id
  `, params);
  return rows;
}

async function welcomeCampaign(db, accountId, code, lock = false) {
  const { rows } = await db.query(`
    SELECT p.id,p.payload,c.app_id,to_char(now() AT TIME ZONE 'America/Lima','YYYY-MM-DD') AS day
    FROM public.promotions p CROSS JOIN public.portal_accounts a
    JOIN public.clients c ON c.id=a.client_id
    WHERE a.id=$1 AND upper(p.payload->>'code')=$2 AND p.status='Activa' AND c.status='Activo'
      AND (now() AT TIME ZONE 'America/Lima')::date BETWEEN p.start_date AND p.end_date
      AND p.segment IN ('Todos',c.tier)
    ${lock ? 'FOR UPDATE OF p' : ''}`, [accountId, code]);
  const offer = rows.length === 1 ? rows[0] : null;
  const percent = Number(offer?.payload?.welcomePercent);
  return Number.isInteger(percent) && percent >= 1 && percent <= 100 ? { ...offer, percent } : null;
}

async function grantWelcomeBonus(db, recharge) {
  const { rows: [previous] } = await db.query(`
    SELECT 1 FROM public.portal_recharges WHERE account_id=$1 AND status='aprobada' AND id<>$2 LIMIT 1`,
    [recharge.account_id,recharge.id]);
  if (previous) return 0;
  const offer = await welcomeCampaign(db, recharge.account_id, recharge.welcome_code, true);
  if (!offer) return 0;
  // Para el bono se entrega un crédito por cada sol entero del beneficio calculado.
  const bonus = Math.min(25, Math.floor(recharge.amount_cents * offer.percent / 10000));
  const claims = Array.isArray(offer.payload.claims) ? offer.payload.claims : [];
  const cost = claims.reduce((total, entry) => total + Math.round(Number(entry.cost || 0) * 100), 0);
  if (!bonus || claims.some(entry => String(entry.clientId) === offer.app_id)
      || (offer.payload.limit > 0 && claims.length >= offer.payload.limit)
      || (offer.payload.budget > 0 && cost + bonus > Math.round(offer.payload.budget * 100))) return 0;
  claims.push({ clientId: Number(offer.app_id), date: offer.day, cost: bonus / 100 });
  await db.query('UPDATE public.portal_recharges SET welcome_bonus_credits=$2 WHERE id=$1', [recharge.id,bonus]);
  await db.query('UPDATE public.portal_accounts SET credits=credits+$2 WHERE id=$1', [recharge.account_id,bonus]);
  await db.query("UPDATE public.promotions SET payload=jsonb_set(payload,'{claims}',$2::jsonb) WHERE id=$1", [offer.id,JSON.stringify(claims)]);
  return bonus;
}

function portalServices(router, pool, customer, limit) {
  router.get('/support/:team', customer, async (req, res) => {
    if (!Object.hasOwn(teams, req.params.team)) return res.sendStatus(404);
    res.json(await messages(pool, 'c.account_id = $1 AND c.team = $2', [req.accountId, req.params.team]));
  });

  router.post('/support/:team', customer, limit(12, 60000), async (req, res) => {
    const { team } = req.params;
    if (!Object.hasOwn(teams, team)) return res.sendStatus(404);
    const body = messageBody(req.body?.message);
    if (!validMessage(body)) return res.status(400).json({ error: 'Escribe un mensaje de hasta 1.500 caracteres.' });
    await pool.query(`
      WITH thread AS (
        INSERT INTO public.portal_conversations(account_id, team) VALUES ($1, $2)
        ON CONFLICT (account_id, team) DO UPDATE SET updated_at = now(),
          review_status = CASE WHEN portal_conversations.review_status='resuelto' THEN 'pendiente'
            ELSE portal_conversations.review_status END
        RETURNING id
      )
      INSERT INTO public.portal_messages(conversation_id, sender, body)
      SELECT id, 'cliente', $3 FROM thread
      UNION ALL
      SELECT id, 'asistente', $4 FROM thread
      ON CONFLICT DO NOTHING
    `, [req.accountId, team, body, teams[team].reply]);
    res.json(await messages(pool, 'c.account_id = $1 AND c.team = $2', [req.accountId, team]));
  });

  router.get('/recharges', customer, async (req, res) => {
    const { rows } = await pool.query(`
      SELECT id, amount_cents, reference, payment_method, status, created_at, credited_credits, welcome_code, welcome_bonus_credits
      FROM public.portal_recharges WHERE account_id = $1 ORDER BY id DESC LIMIT 50
    `, [req.accountId]);
    res.json(rows);
  });

  router.post('/recharges', customer, limit(8, 60000), async (req, res) => {
    const amount = req.body?.amount_cents;
    const method = req.body?.payment_method;
    const welcomeCode = messageBody(req.body?.welcome_code).toUpperCase();
    if (welcomeCode && !/^[A-Z0-9_-]{1,24}$/.test(welcomeCode)) {
      return res.status(400).json({ error: 'El código del cupón no es válido.' });
    }
    if (!['yape','visa','mastercard'].includes(method)) {
      return res.status(400).json({ error: 'Selecciona Yape, Visa o Mastercard.' });
    }
    const reference = messageBody(req.body?.reference).toUpperCase();
    if (!Number.isInteger(amount) || amount < 1 || amount > LIMIT_CENTS || !/^[A-Z0-9-]{4,64}$/.test(reference)) {
      return res.status(400).json({ error: 'Indica un importe entre S/ 0,01 y S/ 500 y una referencia de pago válida.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM public.portal_accounts WHERE id = $1 FOR UPDATE', [req.accountId]);
      const { rows: [result] } = await client.query(`
        SELECT coalesce(sum(amount_cents), 0)::int AS total FROM public.portal_recharges
        WHERE account_id = $1 AND status <> 'rechazada' AND created_at >= ${TODAY}
      `, [req.accountId]);
      if (result.total + amount > LIMIT_CENTS) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Alcanzaste el límite diario de recargas de S/ 500.' });
      }
      if (welcomeCode) {
        const campaign = await welcomeCampaign(client, req.accountId, welcomeCode);
        const { rows: [previous] } = await client.query(
          "SELECT 1 FROM public.portal_recharges WHERE account_id=$1 AND status='aprobada' LIMIT 1", [req.accountId]);
        if (!campaign || previous) {
          await client.query('ROLLBACK');
          return res.status(409).json({ error: 'Ese cupón solo está disponible para la primera recarga aprobada.' });
        }
      }
      await client.query(`INSERT INTO public.portal_recharges(account_id,amount_cents,reference,payment_method,welcome_code)
        VALUES ($1,$2,$3,$4,$5)`, [req.accountId,amount,reference,method,welcomeCode || null]);
      await client.query('COMMIT');
      return res.status(201).json({ status: 'pendiente' });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      if (error.code === '23505') return res.status(409).json({ error: 'La referencia ya fue registrada.' });
      throw error;
    } finally {
      client.release();
    }
  });
}

function crmServices(app, pool, requireAuth, requireModule, ready) {
  const enabled = async (_req, res, next) => {
    if (!await ready) return res.status(503).json({ error: 'El módulo del portal no está disponible.' });
    return next();
  };
  app.get('/api/crm/portal/summary', requireAuth, enabled, async (req, res) => {
    const date = req.query.date;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({ error: 'Selecciona una fecha válida.' });
    }
    const parsed = new Date(date + 'T00:00:00Z');
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date.startsWith('0000')) {
      return res.status(400).json({ error: 'Selecciona una fecha válida.' });
    }
    const canSeeClients = Boolean(req.permissions.clients);
    const canSeePlays = Boolean(req.permissions.visits || req.permissions.transactions);
    const canSeeRecharges = Boolean(req.permissions.transactions);
    const { rows: [totals] } = await pool.query(`
      WITH day AS (
        SELECT $1::timestamp AT TIME ZONE 'America/Lima' AS start_at,
               ($1::date + 1)::timestamp AT TIME ZONE 'America/Lima' AS end_at
      ), registrations AS (
        SELECT count(*) AS accounts, count(*) FILTER (
          WHERE a.created_at >= day.start_at AND a.created_at < day.end_at
        ) AS new_accounts
        FROM public.portal_accounts a CROSS JOIN day WHERE $2::boolean
      ), plays AS (
        SELECT count(*) AS plays, coalesce(sum(p.bet), 0) AS wagered,
               coalesce(sum(p.prize), 0) AS prizes
        FROM public.portal_plays p CROSS JOIN day
        WHERE $3::boolean AND p.created_at >= day.start_at AND p.created_at < day.end_at
      ), recharges AS (
        SELECT coalesce(sum(r.amount_cents) FILTER (
                 WHERE r.status = 'aprobada' AND r.reviewed_at >= day.start_at AND r.reviewed_at < day.end_at
               ), 0) AS approved_cents,
               coalesce(sum(r.amount_cents) FILTER (
                 WHERE r.status = 'pendiente' AND r.created_at >= day.start_at AND r.created_at < day.end_at
               ), 0) AS pending_cents
        FROM public.portal_recharges r CROSS JOIN day
        WHERE $4::boolean AND (
          (r.reviewed_at >= day.start_at AND r.reviewed_at < day.end_at)
          OR (r.created_at >= day.start_at AND r.created_at < day.end_at)
        )
      )
      SELECT * FROM registrations CROSS JOIN plays CROSS JOIN recharges
    `, [date, canSeeClients, canSeePlays, canSeeRecharges]);
    res.json({
      ...(canSeeClients && { accounts: totals.accounts, new_accounts: totals.new_accounts }),
      ...(canSeePlays && { plays: totals.plays, wagered: totals.wagered, prizes: totals.prizes }),
      ...(canSeeRecharges && { approved_cents: totals.approved_cents, pending_cents: totals.pending_cents })
    });
  });

  app.get('/api/crm/portal/history', requireAuth, requireModule('visits'), enabled, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT p.id, c.name AS client, coalesce(g.name, p.game) AS game, m.name AS machine,
             p.bet, p.prize, p.created_at
      FROM public.portal_plays p JOIN public.portal_accounts a ON a.id = p.account_id
      JOIN public.clients c ON c.id = a.client_id
      LEFT JOIN public.portal_games g ON g.code = p.game
      LEFT JOIN public.portal_machines m ON m.game_code = p.game AND m.code = p.machine_code
      ORDER BY p.id DESC LIMIT 150
    `);
    res.json(rows);
  });

  app.patch('/api/crm/portal/accounts/:id', requireAuth, requireModule('users', 'rw'), enabled, async (req, res) => {
    const { action, amount, reason, requestKey } = req.body || {};
    const why = messageBody(reason);
    if (!/^-?\d{1,16}$/.test(req.params.id) || !['freeze','unfreeze','deduct'].includes(action)
        || why.length < 5 || why.length > 300 ||
        (action === 'deduct' && (!Number.isSafeInteger(amount) || amount < 1 || amount > 2147483647 ||
          typeof requestKey !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestKey)))) {
      return res.status(400).json({ error: 'Indica la acción, un motivo y, para descontar, una cantidad entera de créditos.' });
    }
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const { rows: [account] } = await db.query(`
        SELECT a.id,a.credits,a.frozen_at FROM public.portal_accounts a
        JOIN public.clients c ON c.id=a.client_id
        WHERE coalesce(c.app_id,c.id::text)=$1 FOR UPDATE OF a`, [req.params.id]);
      if (!account) return res.status(404).json({ error: 'No hay una cuenta del portal asociada a este cliente.' });
      let after;
      if (action === 'deduct') {
        const { rows: [existing] } = await db.query(
          'SELECT credits,reason FROM public.portal_credit_deductions WHERE account_id=$1 AND request_key=$2',
          [account.id,requestKey]);
        if (existing) {
          if (existing.credits !== amount || existing.reason !== why) return res.sendStatus(409);
          return res.json({ credits:account.credits, frozen:Boolean(account.frozen_at) });
        }
        if (account.credits < amount) return res.status(409).json({ error: 'El cliente no tiene créditos disponibles suficientes.' });
        await db.query(`INSERT INTO public.portal_credit_deductions(account_id,request_key,credits,reason,reviewed_by)
          VALUES ($1,$2,$3,$4,$5)`, [account.id,requestKey,amount,why,req.user]);
        ({ rows: [after] } = await db.query(
          'UPDATE public.portal_accounts SET credits=credits-$2 WHERE id=$1 RETURNING credits,frozen_at',
          [account.id,amount]));
      } else {
        const freeze = action === 'freeze';
        if (freeze === Boolean(account.frozen_at)) {
          return res.json({ credits:account.credits, frozen:freeze });
        }
        ({ rows: [after] } = await db.query(`
          UPDATE public.portal_accounts SET frozen_at=CASE WHEN $2 THEN now() ELSE NULL END,
            session_version=session_version+1 WHERE id=$1 RETURNING credits,frozen_at`, [account.id,freeze]));
      }
      await addEvent(db, { actor:req.user, role:req.role, action, resource:'cuentas_portal', recordId:req.params.id,
        fields: action === 'deduct' ? [amount + ' créditos', why] : [why] });
      await db.query('COMMIT');
      res.json({ credits:after.credits, frozen:Boolean(after.frozen_at) });
    } finally {
      await db.query('ROLLBACK').catch(() => {});
      db.release();
    }
  });

  app.get('/api/crm/portal/support', requireAuth, enabled, async (req, res) => {
    const { rows } = await pool.query(`
      SELECT t.id, t.team, c.name AS client, t.updated_at, t.review_status, t.topic,
             (SELECT body FROM public.portal_messages m WHERE m.conversation_id=t.id AND m.sender='cliente'
              ORDER BY m.id DESC LIMIT 1) AS preview
      FROM public.portal_conversations t JOIN public.portal_accounts a ON a.id = t.account_id
      JOIN public.clients c ON c.id = a.client_id
      WHERE t.team = ANY($1::text[]) ORDER BY t.updated_at DESC LIMIT 100
    `, [visibleTeams(req.role)]);
    res.json(rows);
  });

  app.get('/api/crm/portal/support/:id', requireAuth, enabled, async (req, res) => {
    if (!/^\d{1,18}$/.test(req.params.id)) return res.sendStatus(404);
    res.json(await messages(pool, 'c.id = $1 AND c.team = ANY($2::text[])', [req.params.id, visibleTeams(req.role)]));
  });

  app.patch('/api/crm/portal/support/:id', requireAuth, enabled, async (req, res) => {
    if (!/^\d{1,18}$/.test(req.params.id)) return res.sendStatus(404);
    const { status, topic } = req.body || {};
    if (!['pendiente','en_revision','resuelto'].includes(status) ||
        ![null,'consulta','reclamo','reserva','pedido'].includes(topic)) {
      return res.status(400).json({ error: 'Selecciona un estado y un tipo válidos.' });
    }
    const result = await pool.query(`
      WITH changed AS (
        UPDATE public.portal_conversations SET review_status=$3, topic=$4
        WHERE id=$1 AND team=ANY($2::text[]) RETURNING id
      )
      INSERT INTO public.crm_audit(actor,role,action,resource,record_id,fields)
      SELECT $5,$6,'revisar','atencion',id::text,ARRAY['estado','tipo'] FROM changed
      `, [req.params.id, visibleTeams(req.role), status, topic, req.user, req.role]);
    if (!result.rowCount) return res.sendStatus(404);
    res.json({ status, topic });
  });

  app.post('/api/crm/portal/support/:id', requireAuth, enabled, async (req, res) => {
    if (!/^\d{1,18}$/.test(req.params.id)) return res.sendStatus(404);
    const body = messageBody(req.body?.message);
    if (!validMessage(body)) return res.status(400).json({ error: 'Escribe un mensaje de hasta 1.500 caracteres.' });
    const result = await pool.query(`
      WITH thread AS (
        UPDATE public.portal_conversations SET updated_at = now()
        WHERE id = $1 AND team = ANY($2::text[]) RETURNING id
      ), sent AS (
        INSERT INTO public.portal_messages(conversation_id, sender, body)
        SELECT id, 'equipo', $3 FROM thread RETURNING conversation_id
      )
      INSERT INTO public.crm_audit(actor,role,action,resource,record_id)
      SELECT $4,$5,'responder','atencion',conversation_id::text FROM sent
    `, [req.params.id, visibleTeams(req.role), body, req.user, req.role]);
    if (!result.rowCount) return res.sendStatus(404);
    return res.status(201).json({ status: 'enviado' });
  });

  app.get('/api/crm/portal/balances', requireAuth, requireModule('transactions'), enabled, async (req, res) => {
    const search = typeof req.query.q === 'string' ? req.query.q.trim().slice(0, 120) : '';
    const { rows } = await pool.query(`
      WITH accounts AS (
        SELECT a.id, c.name AS client, a.credits
        FROM public.portal_accounts a JOIN public.clients c ON c.id = a.client_id
        WHERE strpos(lower(c.name), lower($1)) > 0
        ORDER BY lower(c.name), a.id
        LIMIT 100
      )
      SELECT a.id, a.client, a.credits,
             coalesce(plays.bet, 0) AS wagered_credits,
             coalesce(plays.prize, 0) AS prize_credits,
             coalesce(plays.bet - plays.prize, 0) AS net_credits,
             coalesce(recharges.approved, 0) AS approved_cents,
             coalesce(recharges.pending, 0) AS pending_cents
      FROM accounts a
      LEFT JOIN LATERAL (
        SELECT sum(p.bet) AS bet, sum(p.prize) AS prize
        FROM public.portal_plays p WHERE p.account_id = a.id
      ) plays ON true
      LEFT JOIN LATERAL (
        SELECT sum(r.amount_cents) FILTER (WHERE r.status = 'aprobada') AS approved,
               sum(r.amount_cents) FILTER (WHERE r.status = 'pendiente') AS pending
        FROM public.portal_recharges r WHERE r.account_id = a.id
      ) recharges ON true
      ORDER BY lower(a.client), a.id
    `, [search]);
    res.json(rows);
  });

  app.get('/api/crm/portal/recharges', requireAuth, requireModule('transactions'), enabled, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT r.id, c.name AS client, r.amount_cents, r.reference, r.payment_method, r.status, r.created_at, r.credited_credits, r.welcome_code, r.welcome_bonus_credits
      FROM public.portal_recharges r JOIN public.portal_accounts a ON a.id = r.account_id
      JOIN public.clients c ON c.id = a.client_id
      ORDER BY (r.status = 'pendiente') DESC, r.id DESC LIMIT 150
    `);
    res.json(rows);
  });

  app.patch('/api/crm/portal/recharges/:id', requireAuth, requireModule('transactions', 'rw'), enabled, async (req, res) => {
    const status = req.body?.status;
    if (!['aprobada', 'rechazada'].includes(status) || !/^\d{1,18}$/.test(req.params.id)) return res.sendStatus(400);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`
        SELECT a.id FROM public.portal_accounts a JOIN public.portal_recharges r ON r.account_id = a.id
        WHERE r.id = $1 FOR UPDATE OF a
      `, [req.params.id]);

      const { rows: [result] } = await client.query(`
        UPDATE public.portal_recharges AS r SET status = $2, reviewed_at = now(), reviewed_by = $3,
          credited_credits = CASE WHEN $2='aprobada' THEN r.amount_cents ELSE 0 END
        WHERE id = $1 AND status = 'pendiente'
          AND ($2 = 'rechazada' OR r.amount_cents + (
            SELECT coalesce(sum(previous.amount_cents), 0)
            FROM public.portal_recharges previous
            WHERE previous.account_id = r.account_id AND previous.status = 'aprobada'
              AND previous.reviewed_at >= ${TODAY}
          ) <= $4)
        RETURNING r.id,r.account_id,r.amount_cents,r.welcome_code,r.credited_credits
      `, [req.params.id, status, req.user, LIMIT_CENTS]);
      if (!result) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'La solicitud ya se revisó, no existe o excede el límite diario de S/ 500.' });
      }
      if (result.credited_credits > 0) {
        await client.query('UPDATE public.portal_accounts SET credits=credits+$2 WHERE id=$1',
          [result.account_id, result.credited_credits]);
      }
      const bonus = status === 'aprobada' && result.welcome_code ? await grantWelcomeBonus(client, result) : 0;
      await addEvent(client, { actor:req.user, role:req.role, action:status === 'aprobada' ? 'aprobar' : 'rechazar',
        resource:'recargas', recordId:String(result.id) });
      await client.query('COMMIT');
      return res.json({ status, credited_credits: result.credited_credits, welcome_bonus_credits: bonus });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  });
}

module.exports = { portalServices, crmServices };
