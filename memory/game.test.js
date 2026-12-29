// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { MemoryGame, LEVELS, SYMBOLS, isBetter } = require('./game.js');

// Finds the other card with the same picture, or one with a different picture.
const partner = (game, i) =>
  game.cards.findIndex((card, j) => j !== i && card.symbol === game.cards[i].symbol);
const stranger = (game, i) =>
  game.cards.findIndex((card) => card.symbol !== game.cards[i].symbol);

test('every level has exactly two of each picture, all face down', () => {
  for (const [i, { pairs }] of LEVELS.entries()) {
    const { cards } = new MemoryGame(i + 1);
    assert.equal(cards.length, pairs * 2);
    const counts = new Map();
    for (const { symbol } of cards) counts.set(symbol, (counts.get(symbol) || 0) + 1);
    assert.equal(counts.size, pairs);
    assert.ok([...counts.values()].every((count) => count === 2));
    assert.ok(cards.every((card) => !card.faceUp && !card.matched));
  }
});

test('every level is bigger than the one before', () => {
  for (let i = 1; i < LEVELS.length; i++) {
    assert.ok(LEVELS[i].pairs > LEVELS[i - 1].pairs);
  }
  assert.ok(LEVELS.every(({ pairs }) => Number.isInteger(pairs)));
});

test('pictures are all different and enough for the hardest level', () => {
  assert.equal(new Set(SYMBOLS.map((s) => s.emoji)).size, SYMBOLS.length);
  assert.ok(SYMBOLS.length >= LEVELS.at(-1).pairs);
});

test('a match stays face up and counts one move', () => {
  const game = new MemoryGame(3);
  assert.equal(game.flip(0).type, 'first');
  assert.equal(game.moves, 0);
  assert.equal(game.flip(partner(game, 0)).type, 'match');
  assert.equal(game.moves, 1);
  assert.ok(game.cards[0].matched && game.cards[0].faceUp);
});

test('the same card twice is not a match', () => {
  const game = new MemoryGame(3);
  game.flip(0);
  assert.equal(game.flip(0), null);
  assert.equal(game.moves, 0);
  assert.equal(game.cards[0].matched, false);
});

test('no third card can be flipped until a miss is hidden', () => {
  const game = new MemoryGame(3);
  const other = stranger(game, 0);
  game.flip(0);
  assert.equal(game.flip(other).type, 'miss');
  const third = game.cards.findIndex((card) => !card.faceUp);
  assert.equal(game.flip(third), null);
  assert.deepEqual(game.hideMissed(), [0, other]);
  assert.ok(game.cards.every((card) => !card.faceUp));
  assert.equal(game.flip(third).type, 'first');
});

test('matched cards and invalid positions are ignored', () => {
  const game = new MemoryGame(3);
  game.flip(0);
  game.flip(partner(game, 0));
  assert.equal(game.flip(0), null);
  assert.equal(game.flip(-1), null);
  assert.equal(game.flip(99), null);
});

test('wins when every pair is found', () => {
  const game = new MemoryGame(LEVELS.length);
  game.cards.forEach((card, i) => {
    if (card.matched) return;
    assert.equal(game.won, false);
    game.flip(i);
    game.flip(partner(game, i));
  });
  assert.equal(game.won, true);
  assert.equal(game.moves, LEVELS.at(-1).pairs);
});

test('best result: fewer moves first, then less time', () => {
  const best = { moves: 10, seconds: 30 };
  assert.equal(isBetter(best, undefined), true);
  assert.equal(isBetter({ moves: 9, seconds: 99 }, best), true);
  assert.equal(isBetter({ moves: 11, seconds: 5 }, best), false);
  assert.equal(isBetter({ moves: 10, seconds: 29 }, best), true);
  assert.equal(isBetter(best, best), false);
});
