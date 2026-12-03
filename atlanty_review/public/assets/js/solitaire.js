'use strict';

const suits = ['♠', '♥', '♦', '♣'];
const ranks = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const byId = id => document.getElementById(id);
const isRed = card => card.suit === 1 || card.suit === 2;
const status = byId('game-status');

let stock, waste, columns, foundations, selected;
function deal() {
  const deck = suits.flatMap((_, suit) => ranks.slice(1).map((_, index) => ({ suit, rank: index + 1, open: false })));
  for (let i = deck.length - 1; i > 0; i--) {
    const swap = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[swap]] = [deck[swap], deck[i]];
  }
  columns = Array.from({ length: 7 }, (_, index) => {
    const column = deck.splice(0, index + 1);
    column.at(-1).open = true;
    return column;
  });
  stock = deck;
  waste = [];
  foundations = suits.map(() => []);
  selected = null;
  status.textContent = 'Selecciona una carta y luego su destino.';
  renderSolitaire();
}

function fromSelection() {
  if (!selected) return [];
  return selected.waste ? waste.slice(-1) : columns[selected.column].slice(selected.index);
}
function removeSelection() {
  if (selected.waste) return [waste.pop()];
  const column = columns[selected.column];
  const moved = column.splice(selected.index);
  if (column.length) column.at(-1).open = true;
  return moved;
}

function chooseColumn(column, index) {
  const dest = columns[column];
  const head = fromSelection()[0];
  const tail = dest.at(-1);
  if (head && (selected.waste || selected.column !== column) &&
      (tail ? tail.rank === head.rank + 1 && isRed(tail) !== isRed(head) : head.rank === 13)) {
    dest.push(...removeSelection());
    selected = null;
    status.textContent = 'Carta o secuencia movida.';
  } else if (dest[index]?.open) {
    selected = { column, index };
    status.textContent = 'Elige la última carta de otra columna o el palo de destino.';
  } else {
    status.textContent = 'En una columna vacía solo puedes colocar un rey.';
  }
  renderSolitaire();
}

function chooseFoundation(suit) {
  const cards = fromSelection();
  if (cards.length !== 1 || cards[0].suit !== suit || cards[0].rank !== foundations[suit].length + 1) {
    status.textContent = 'Para ese palo, empieza por el as y continúa en orden.';
    return;
  }
  foundations[suit].push(...removeSelection());
  selected = null;
  status.textContent = foundations.every(stack => stack.length === 13)
    ? '¡Ganaste! Completaste los cuatro palos.' : 'Carta colocada en su palo.';
  renderSolitaire();
}

function cardButton(card, label, action, active = false) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'solitaire-card';
  if (!card) button.classList.add('empty');
  if (card && !card.open) button.classList.add('face-down');
  if (card?.open && isRed(card)) button.classList.add('is-red');
  button.classList.toggle('is-selected', active);
  button.textContent = card ? (card.open ? ranks[card.rank] + suits[card.suit] : '◆') : label;
  button.setAttribute('aria-label', label);
  if (action) button.onclick = action;
  else button.disabled = true;
  return button;
}
const cardLabel = card => ranks[card.rank] + ' de ' + ['picas', 'corazones', 'diamantes', 'tréboles'][card.suit];

function renderSolitaire() {
  byId('stock').textContent = stock.length ? `Robar (${stock.length})` : 'Volver a pasar';
  byId('stock').disabled = !stock.length && !waste.length;
  const top = waste.at(-1);
  byId('waste').replaceChildren(cardButton(top, top ? cardLabel(top) : '—', top && (() => {
    selected = { waste: true };
    status.textContent = 'Elige una columna o el palo de destino.';
    renderSolitaire();
  }), selected?.waste));
  byId('foundations').replaceChildren(...foundations.map((stack, suit) =>
    cardButton(stack.at(-1), suits[suit], () => chooseFoundation(suit))));
  byId('tableau').replaceChildren(...columns.map((column, position) => {
    const box = document.createElement('div');
    box.className = 'solitaire-column';
    box.append(...(column.length ? column.map((card, index) =>
      cardButton(card, card.open ? cardLabel(card) : 'Carta boca abajo',
        card.open && (() => chooseColumn(position, index)),
        selected?.column === position && selected.index === index))
      : [cardButton(null, '+', () => chooseColumn(position, 0))]));
    return box;
  }));
}

byId('stock').onclick = () => {
  if (stock.length) {
    const card = stock.pop();
    card.open = true;
    waste.push(card);
  } else {
    stock = waste.reverse();
    waste = [];
  }
  selected = null;
  renderSolitaire();
};
byId('new-game').onclick = deal;
deal();
