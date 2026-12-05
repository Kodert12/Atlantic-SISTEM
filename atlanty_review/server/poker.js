'use strict';

const shuffledDeck = require('./cards');
const { chipStake, writeChips } = require('./chips');

function rank(hand) {
  const values = hand.map(card => '23456789TJQKA'.indexOf(card.slice(0, -1).replace('10','T')) + 2)
    .sort((a,b) => b-a);
  const distinct = [...new Set(values)];
  const straight = distinct.length === 5 && (values[0] - values[4] === 4 ? values[0]
    : values.join(',') === '14,5,4,3,2' ? 5 : 0);
  const flush = hand.every(card => card.at(-1) === hand[0].at(-1));
  const groups = distinct.map(value => [values.filter(rank => rank === value).length,value])
    .sort(([a,x],[b,y]) => b-a || y-x);
  const [first,second] = groups;
  if (straight && flush) return [8,straight];
  if (first[0] === 4) return [7,first[1],second[1]];
  if (first[0] === 3 && second[0] === 2) return [6,first[1],second[1]];
  if (flush) return [5,...values];
  if (straight) return [4,straight];
  const category = first[0] === 3 ? 3 : first[0] === 2 ? (second[0] === 2 ? 2 : 1) : 0;
  return [category,...groups.map(([,value]) => value)];
}

module.exports = function registerPoker(router, pool, session, limit, ready, maxBet) {
  router.post('/poker', session, ready, limit(30, 60000), async (req, res) => {
    const { valorFicha, cantidad } = req.body || {};
    const apuesta = chipStake(valorFicha,cantidad,maxBet);
    if (!apuesta) return res.status(400).json({ error: 'Elige una apuesta válida en fichas.' });
    const db = await pool.connect();
    try {
      await db.query('BEGIN');
      const { rows: [account] } = await db.query('SELECT credits,chips FROM public.portal_accounts WHERE id=$1 FOR UPDATE',[req.accountId]);
      if (!account || (account.chips[valorFicha] || 0) < cantidad) {
        return res.status(400).json({ error: 'Canjea créditos para conseguir fichas de ese valor.' });
      }
      const deck = shuffledDeck();
      const jugador = deck.slice(0,5), crupier = deck.slice(5,10);
      const playerRank = rank(jugador), dealerRank = rank(crupier);
      const difference = playerRank.map((value,index) => value - (dealerRank[index] || 0)).find(value => value !== 0) || 0;
      const won = difference > 0 ? Math.floor(cantidad * 18 / 10) : difference === 0 ? cantidad : 0;
      account.chips[valorFicha] += won - cantidad;
      const prize = won * valorFicha;
      const result = { jugador, crupier, rangoJugador: playerRank[0], rangoCrupier: dealerRank[0],
        apuesta, premio: prize, resultado: Math.sign(difference), valorFicha, creditos: account.credits, fichas: account.chips };
      await writeChips(db,req.accountId,account.chips);
      await db.query(`INSERT INTO public.portal_plays(account_id,game,bet,prize,result,machine_code)
        VALUES ($1,'poker',$2,$3,$4,'poker-01')`,[req.accountId,apuesta,prize,JSON.stringify(result)]);
      await db.query('COMMIT');
      res.json(result);
    } finally {
      await db.query('ROLLBACK').catch(() => {});
      db.release();
    }
  });
};
