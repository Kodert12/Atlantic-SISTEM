'use strict';

const plans = {
  Silver: { price: 49, food: 'Solicita ofertas de comida disponibles para socios.' },
  Gold: { price: 129, food: 'Solicita ofertas de comida y tarifas de hospedaje para socios.' },
  Platinum: { price: 299, food: 'Solicita ofertas de comida y hospedaje con atención preferente.' }
};

module.exports = function membershipRoutes(router, pool, session, ready, limit) {
  router.get('/membresias', session, ready, async (req, res) => {
    const { rows: [account] } = await pool.query(`
      SELECT c.tier,c.membership_status,c.membership_end,a.credits AS creditos,
        latest.cost_credits,latest.starts_on::text,latest.expires_on::text
      FROM public.portal_accounts a JOIN public.clients c ON c.id=a.client_id
      LEFT JOIN LATERAL (
        SELECT p.cost_credits,p.starts_on,p.expires_on FROM public.portal_membership_purchases p
        WHERE p.account_id=a.id AND c.membership_reference='PORTAL-' || p.id::text LIMIT 1
      ) latest ON true
      WHERE a.id=$1`, [req.accountId]);
    if (!account) return res.sendStatus(401);
    res.json({ account, plans });
  });

  router.post('/membresias', session, ready, limit(12,60000), async (req, res) => {
    const { plan, requestKey } = req.body || {};
    if (!Object.hasOwn(plans,plan) || typeof requestKey !== 'string' ||
        !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(requestKey)) {
      return res.status(400).json({ error: 'Elige un plan válido.' });
    }
    const price = plans[plan].price, cost = price * 100;
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const { rows: [account] } = await db.query(`
        SELECT a.credits,c.id,c.status,c.membership_status,
          c.membership_end >= (now() AT TIME ZONE 'America/Lima')::date AS current
        FROM public.portal_accounts a JOIN public.clients c ON c.id=a.client_id
        WHERE a.id=$1 FOR UPDATE OF a,c`, [req.accountId]);
      if (!account || account.status !== 'Activo') return res.sendStatus(403);
      const { rows: [existing] } = await db.query(
        'SELECT id,plan FROM public.portal_membership_purchases WHERE account_id=$1 AND request_key=$2',
        [req.accountId,requestKey]);
      if (existing) {
        if (existing.plan !== plan) return res.status(409).json({ error: 'La solicitud ya se usó para otro plan.' });
        return res.json({ creditos:account.credits, message:'Membresía ya confirmada.' });
      }
      if (account.membership_status === 'Activa' && account.current !== false) {
        return res.status(409).json({ error:'Ya tienes una membresía activa.' });
      }
      if (account.credits < cost) return res.status(400).json({ error:'No tienes créditos suficientes.' });
      const { rows: [purchase] } = await db.query(`
        INSERT INTO public.portal_membership_purchases(account_id,request_key,plan,cost_credits,starts_on,expires_on)
        SELECT $1,$2,$3,$4,day,day+364 FROM (SELECT (now() AT TIME ZONE 'America/Lima')::date AS day) d
        RETURNING id,starts_on::text,expires_on::text`, [req.accountId,requestKey,plan,cost]);
      await db.query('UPDATE public.portal_accounts SET credits=credits-$2 WHERE id=$1',[req.accountId,cost]);
      await db.query(`
        UPDATE public.clients SET tier=$2, membership_price=$3, membership_start=$4,membership_end=$5,
          membership_status='Activa',payment_status='Pagado',membership_payment='Créditos demo',
          membership_paid_at=$4,membership_reference=$6, updated_at=now(),
          payload=coalesce(payload,'{}'::jsonb)||jsonb_build_object(
            'tier',$2::text,'membershipPrice',$3::numeric,'membershipStart',$4::date,'membershipEnd',$5::date,
            'membershipStatus','Activa','paymentStatus','Pagado','membershipPayment','Créditos demo',
            'membershipPaidAt',$4::date,'membershipReference',$6::text,'membershipPurchaseId',$7::text)
        WHERE id=$1`, [account.id,plan,price,purchase.starts_on,purchase.expires_on,'PORTAL-' + purchase.id,purchase.id]);
      await db.query('COMMIT');
      res.status(201).json({ creditos:account.credits-cost, message:'Membresía ' + plan + ' activada por 365 días.' });
    } finally {
      await db.query('ROLLBACK').catch(() => {});
      db.release();
    }
  });
};
