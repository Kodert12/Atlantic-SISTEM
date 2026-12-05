'use strict';

const shuffledDeck = require('./cards');
const { chipStake, writeChips } = require('./chips');

function total(cards) {
  let value = 0;
  let aces = 0;
  for (const card of cards) {
    const rank = card.slice(0, -1);
    if (rank === 'A') aces++;
    value += rank === 'A' ? 11 : Number(rank) || 10;
  }
  while (value > 21 && aces > 0) {
    value -= 10;
    aces--;
  }
  return value;
}

function view(hand, account, prize = null) {
  return {
    jugador: hand.player, total: total(hand.player),
    crupier: prize === null ? hand.dealer.slice(0, 1) : hand.dealer,
    apuesta: hand.bet, premio: prize, creditos: account.credits, fichas: account.chips, valorFicha: hand.chip_value
  };
}

module.exports = function registerBlackjack(router, pool, requireSession, limit, ready, maxBet) {
  router.get('/blackjack', requireSession, ready, async (req, res) => {
    const { rows: [hand] } = await pool.query(`
      SELECT h.*, a.credits, a.chips FROM public.portal_blackjack_hands h
      JOIN public.portal_accounts a ON a.id=h.account_id WHERE h.account_id=$1`, [req.accountId]);
    res.json(hand ? view(hand, hand) : null);
  });

  router.post('/blackjack', requireSession, ready, limit(60, 60_000), async (req, res) => {
    const { action, valorFicha, cantidad } = req.body || {};
    if (!['deal', 'hit', 'stand'].includes(action)) return res.status(400).json({ error: 'Acción no válida.' });
    const apuesta = chipStake(valorFicha, cantidad, maxBet);
    if (action === 'deal' && !apuesta) return res.status(400).json({ error: 'Elige una apuesta válida en fichas.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [account] } = await client.query(
        'SELECT credits,chips FROM public.portal_accounts WHERE id=$1 FOR UPDATE', [req.accountId]);
      if (!account) return res.status(401).json({ error: 'Cuenta no encontrada.' });
      const { rows: [current] } = await client.query(
        'SELECT * FROM public.portal_blackjack_hands WHERE account_id=$1', [req.accountId]);
      let hand = current;
      if (action === 'deal') {
        if (current) return res.status(409).json({ error: 'Termina la mano actual.' });
        if ((account.chips[valorFicha] || 0) < cantidad) return res.status(400).json({ error: 'Canjea créditos para conseguir fichas de ese valor.' });
        const deck = shuffledDeck();
        hand = { deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], bet: apuesta, chip_value: valorFicha };
        account.chips[valorFicha] -= cantidad;
      } else {
        if (!hand) return res.status(409).json({ error: 'Reparte una mano primero.' });
        if (action === 'hit') hand.player.push(hand.deck.pop());
      }

      const player = total(hand.player);
      const natural = player === 21 && hand.player.length === 2;
      const dealerNatural = hand.dealer.length === 2 && total(hand.dealer) === 21;
      let prize = null;
      if (action === 'stand' || player >= 21 || dealerNatural) {
        if (player <= 21 && !natural && !dealerNatural) {
          while (total(hand.dealer) < 17) hand.dealer.push(hand.deck.pop());
        }
        const dealer = total(hand.dealer);
        if (player > 21 || (dealerNatural && !natural)) prize = 0;
        else if (natural && !dealerNatural) prize = Math.floor((hand.bet / (hand.chip_value || 1)) * 11 / 5) * (hand.chip_value || 1);
        else if (dealer > 21 || player > dealer) prize = hand.bet * 2;
        else prize = player === dealer ? hand.bet : 0;

        if (hand.chip_value) {
          account.chips[hand.chip_value] = (account.chips[hand.chip_value] || 0) + prize / hand.chip_value;
        } else {
          await client.query('UPDATE public.portal_accounts SET credits=credits+$2 WHERE id=$1', [req.accountId, prize]);
          account.credits += prize;
        }
        const result = view(hand, account, prize);
        await client.query(`
          INSERT INTO public.portal_plays(account_id,game,bet,prize,result,machine_code)
          VALUES ($1,'blackjack',$2,$3,$4,'blackjack-01')`, [req.accountId, hand.bet, prize, JSON.stringify(result)]);
        await client.query('DELETE FROM public.portal_blackjack_hands WHERE account_id=$1', [req.accountId]);
      } else {
        await client.query(`
          INSERT INTO public.portal_blackjack_hands(account_id,bet,deck,player,dealer,chip_value)
          VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT(account_id) DO UPDATE
          SET deck=EXCLUDED.deck,player=EXCLUDED.player`,
        [req.accountId, hand.bet, hand.deck, hand.player, hand.dealer, hand.chip_value]);
      }
      if (hand.chip_value) await writeChips(client, req.accountId, account.chips);
      await client.query('COMMIT');
      res.json(view(hand, account, prize));
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });
};
