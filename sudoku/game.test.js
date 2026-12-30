// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { SudokuGame, LEVELS, PEERS, createPuzzle, solve } = require('./game.js');

// A separate brute-force solver, to check the puzzles without trusting solve().
function solutions(board, limit = 2) {
  const cells = [...board];
  const found = [];
  (function search() {
    let cell = -1;
    let best = null;
    for (let i = 0; i < 81; i++) {
      if (cells[i]) continue;
      const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => PEERS[i].every((j) => cells[j] !== n));
      if (!best || free.length < best.length) [cell, best] = [i, free];
    }
    if (!best) return found.push([...cells]);
    for (const n of best) {
      cells[cell] = n;
      search();
      if (found.length >= limit) break;
    }
    cells[cell] = 0;
  })();
  return found;
}

const newGame = () => {
  const game = new SudokuGame('easy');
  const [solution] = solutions(game.givens);
  const empty = game.givens.flatMap((n, i) => (n ? [] : [i]));
  return { game, solution, empty };
};

test('every cell shares a row, column or box with 20 others', () => {
  assert.ok(PEERS.every((peers) => peers.length === 20));
});

for (const [level, { clues, maxClues = clues, advanced }] of Object.entries(LEVELS)) {
  test(`${level} puzzles have one solution and the right difficulty`, () => {
    for (let n = 0; n < 15; n++) {
      const puzzle = createPuzzle(level);
      const count = puzzle.filter(Boolean).length;
      assert.ok(count >= clues && count <= maxClues, `${count} clues`);
      assert.equal(solutions(puzzle).length, 1);
      assert.equal(solve(puzzle), !advanced);
      assert.ok(solve(puzzle, true));
    }
  });
}

test('solve() rejects boards with many solutions', () => {
  assert.equal(solve(new Array(81).fill(0), true), false);
});

test('starting numbers cannot be changed', () => {
  const { game } = newGame();
  const given = game.givens.findIndex(Boolean);
  const before = [...game.values];
  assert.equal(game.setValue(given, (before[given] % 9) + 1), false);
  assert.equal(game.toggleNote(given, 1), false);
  assert.equal(game.erase(given), false);
  assert.deepEqual(game.values, before);
});

test('repeated numbers are reported', () => {
  const { game, empty } = newGame();
  assert.equal(game.conflicts.size, 0);
  const cell = empty[0];
  const peer = PEERS[cell].find((j) => game.values[j]);
  game.setValue(cell, game.values[peer]);
  assert.ok(game.conflicts.has(cell) && game.conflicts.has(peer));
});

test('placing a number clears matching notes, and undo brings them back', () => {
  const { game, empty } = newGame();
  const a = empty.find((i) => PEERS[i].some((j) => !game.givens[j]));
  const b = PEERS[a].find((j) => !game.givens[j]);
  game.toggleNote(a, 3);
  game.toggleNote(b, 5);
  game.toggleNote(b, 7);
  const notes = [...game.notes];
  game.setValue(a, 5);
  assert.equal(game.notes[a], 0);
  assert.equal(game.notes[b], 1 << 6);
  assert.equal(game.undo(), a);
  assert.deepEqual(game.notes, notes);
  assert.equal(game.values[a], 0);
  while (game.undo() !== null);
  assert.equal(game.started, false);
});

test('erase clears numbers and notes', () => {
  const { game, empty: [cell] } = newGame();
  assert.equal(game.erase(cell), false);
  game.toggleNote(cell, 2);
  assert.ok(game.erase(cell));
  game.setValue(cell, 4);
  assert.ok(game.erase(cell));
  assert.equal(game.values[cell], 0);
});

test('the game is won only when the board is full and correct, then it locks', () => {
  const { game, solution, empty } = newGame();
  const last = empty.at(-1);
  for (const i of empty.slice(0, -1)) game.setValue(i, solution[i]);
  game.setValue(last, (solution[last] % 9) + 1);
  assert.equal(game.won, false);
  game.setValue(last, solution[last]);
  assert.equal(game.won, true);
  assert.equal(game.erase(last), false);
  assert.equal(game.undo(), null);
});

test('a saved game continues where it stopped, and bad data is ignored', () => {
  const { game, empty: [cell, other] } = newGame();
  game.setValue(cell, 4);
  game.toggleNote(other, 9);
  game.seconds = 75;
  const saved = JSON.parse(JSON.stringify(game));
  const copy = SudokuGame.restore('easy', saved);
  assert.deepEqual(copy, game);
  copy.undo();
  copy.undo();
  assert.equal(copy.started, false);

  const changedGivens = [...saved.values];
  changedGivens[saved.givens.findIndex(Boolean)] = 0;
  for (const bad of [null, {}, 5, { givens: [1], values: [1] },
    { ...saved, givens: new Array(81).fill(0) }, { ...saved, values: changedGivens }]) {
    assert.equal(SudokuGame.restore('easy', bad), null);
  }
});
