'use strict';

const { randomInt } = require('node:crypto');

function shuffledDeck() {
  const cards = ['♠', '♥', '♦', '♣'].flatMap(suit =>
    ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'].map(rank => rank + suit));
  for (let index = cards.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [cards[index], cards[other]] = [cards[other], cards[index]];
  }
  return cards;
}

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

function view(hand, credits, prize = null) {
  return {
    jugador: hand.player, total: total(hand.player),
    crupier: prize === null ? hand.dealer.slice(0, 1) : hand.dealer,
    apuesta: hand.bet, premio: prize, creditos: credits
  };
}

module.exports = function registerBlackjack(router, pool, requireSession, limit, ready, maxBet) {
  router.get('/blackjack', requireSession, ready, async (req, res) => {
    const { rows: [hand] } = await pool.query(`
      SELECT h.*, a.credits FROM public.portal_blackjack_hands h
      JOIN public.portal_accounts a ON a.id=h.account_id WHERE h.account_id=$1`, [req.accountId]);
    res.json(hand ? view(hand, hand.credits) : null);
  });

  router.post('/blackjack', requireSession, ready, limit(60, 60_000), async (req, res) => {
    const { action, apuesta } = req.body || {};
    if (!['deal', 'hit', 'stand'].includes(action)) return res.status(400).json({ error: 'Acción no válida.' });
    if (action === 'deal' && (!Number.isInteger(apuesta) || apuesta < 1 || apuesta > maxBet)) {
      return res.status(400).json({ error: 'Elige una apuesta válida en fichas.' });
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [account] } = await client.query(
        'SELECT credits FROM public.portal_accounts WHERE id=$1 FOR UPDATE', [req.accountId]);
      if (!account) return res.status(401).json({ error: 'Cuenta no encontrada.' });
      const { rows: [current] } = await client.query(
        'SELECT * FROM public.portal_blackjack_hands WHERE account_id=$1', [req.accountId]);
      let hand = current;
      if (action === 'deal') {
        if (current) return res.status(409).json({ error: 'Termina la mano actual.' });
        if (account.credits < apuesta) return res.status(400).json({ error: 'No tienes créditos suficientes.' });
        const deck = shuffledDeck();
        hand = { deck, player: [deck.pop(), deck.pop()], dealer: [deck.pop(), deck.pop()], bet: apuesta };
        await client.query('UPDATE public.portal_accounts SET credits=credits-$2 WHERE id=$1', [req.accountId, apuesta]);
        account.credits -= apuesta;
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
        else if (natural && !dealerNatural) prize = Math.floor(hand.bet * 11 / 5);
        else if (dealer > 21 || player > dealer) prize = hand.bet * 2;
        else prize = player === dealer ? hand.bet : 0;

        await client.query('UPDATE public.portal_accounts SET credits=credits+$2 WHERE id=$1', [req.accountId, prize]);
        const result = view(hand, account.credits + prize, prize);
        await client.query(`
          INSERT INTO public.portal_plays(account_id,game,bet,prize,result,machine_code)
          VALUES ($1,'blackjack',$2,$3,$4,'blackjack-01')`, [req.accountId, hand.bet, prize, JSON.stringify(result)]);
        await client.query('DELETE FROM public.portal_blackjack_hands WHERE account_id=$1', [req.accountId]);
      } else {
        await client.query(`
          INSERT INTO public.portal_blackjack_hands(account_id,bet,deck,player,dealer)
          VALUES ($1,$2,$3,$4,$5) ON CONFLICT(account_id) DO UPDATE
          SET deck=EXCLUDED.deck,player=EXCLUDED.player`,
        [req.accountId, hand.bet, hand.deck, hand.player, hand.dealer]);
      }
      await client.query('COMMIT');
      res.json(view(hand, account.credits + (prize || 0), prize));
    } finally {
      await client.query('ROLLBACK').catch(() => {});
      client.release();
    }
  });
};
