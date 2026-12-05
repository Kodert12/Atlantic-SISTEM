'use strict';

const VALUES = [1, 5, 10, 25, 100];

function chipStake(value, count, maximum) {
  if (!VALUES.includes(value) || !Number.isSafeInteger(count) || count < 1 || count > maximum / value) return 0;
  return value * count;
}

function writeChips(client, id, chips) {
  return client.query('UPDATE public.portal_accounts SET chips=$2::jsonb WHERE id=$1', [id, JSON.stringify(chips)]);
}

function registerChips(router, pool, session, limit, ready) {
  router.get('/fichas', session, ready, async (req, res) => {
    const { rows: [balance] } = await pool.query('SELECT credits AS creditos,chips AS fichas FROM public.portal_accounts WHERE id=$1', [req.accountId]);
    if (!balance) return res.sendStatus(401);
    res.json(balance);
  });
  router.post('/fichas', session, ready, limit(30, 60000), async (req, res) => {
    const { valorFicha, cantidad, action } = req.body || {};
    const amount = chipStake(valorFicha, cantidad, 10000);
    if (!amount || !['buy','redeem'].includes(action)) return res.status(400).json({ error: 'Indica un canje válido.' });
    const delta = action === 'buy' ? cantidad : -cantidad;
    const { rows: [balance] } = await pool.query(`
      UPDATE public.portal_accounts
      SET credits=credits-$2, chips=jsonb_set(chips,ARRAY[$3::text],to_jsonb(coalesce((chips->>$3)::int,0)+$4::int))
      WHERE id=$1 AND credits >= $2 AND coalesce((chips->>$3)::int,0)+$4 >= 0
      RETURNING credits AS creditos,chips AS fichas`, [req.accountId, delta * valorFicha, String(valorFicha), delta]);
    if (!balance) return res.status(400).json({ error: 'Saldo insuficiente para el canje.' });
    res.json(balance);
  });
}

module.exports = { chipStake, writeChips, registerChips };
