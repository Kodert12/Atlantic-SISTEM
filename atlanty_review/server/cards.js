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

module.exports = shuffledDeck;
