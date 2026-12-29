// Run with: node --test
const test = require('node:test');
const assert = require('node:assert/strict');
const { Game, slideLine } = require('./game.js');

const E = [0, 0, 0, 0];

function slide(values) {
  const line = values.map((value, id) => (value ? { id, value } : null));
  const out = slideLine(line).map((entry) => entry.value);
  return [...out, ...Array(4 - out.length).fill(0)];
}

function gameWith(values) {
  const game = new Game(() => 0); // new tile: always a 2 in the first empty cell
  game.clear();
  game.setValues(values);
  return game;
}

test('slides and merges a line', () => {
  assert.deepEqual(slide([2, 2, 2, 2]), [4, 4, 0, 0]);
  assert.deepEqual(slide([2, 2, 2, 0]), [4, 2, 0, 0]);
  assert.deepEqual(slide([2, 2, 4, 0]), [4, 4, 0, 0]);
  assert.deepEqual(slide([2, 0, 0, 2]), [4, 0, 0, 0]);
  assert.deepEqual(slide([2, 4, 2, 4]), [2, 4, 2, 4]);
  assert.deepEqual(slide([0, 0, 0, 2]), [2, 0, 0, 0]);
});

test('starts with two tiles', () => {
  assert.equal(new Game().tiles().length, 2);
});

test('moves in all four directions', () => {
  const start = [E, [0, 2, 2, 0], E, E];
  const after = (direction) => {
    const game = gameWith(start);
    game.move(direction);
    return game.values();
  };
  assert.deepEqual(after('left'), [[2, 0, 0, 0], [4, 0, 0, 0], E, E]);
  assert.deepEqual(after('right'), [[2, 0, 0, 0], [0, 0, 0, 4], E, E]);
  assert.deepEqual(after('up'), [[2, 2, 2, 0], E, E, E]);
  assert.deepEqual(after('down'), [[2, 0, 0, 0], E, E, [0, 2, 2, 0]]);
});

test('three equal tiles merge at the side they move towards', () => {
  const game = gameWith([E, [2, 2, 2, 0], E, E]);
  game.move('right');
  assert.deepEqual(game.values()[1], [0, 0, 2, 4]);
});

test('adds merged values to the score', () => {
  const game = gameWith([[2, 2, 4, 4], E, E, E]);
  game.move('left');
  assert.equal(game.score, 12);
});

test('a move that changes nothing adds no tile', () => {
  const game = gameWith([[2, 4, 0, 0], E, E, E]);
  assert.equal(game.move('left'), null);
  assert.equal(game.tiles().length, 2);
});

test('pauses on 2048 until the player keeps going', () => {
  const game = gameWith([[1024, 1024, 0, 0], E, E, E]);
  game.move('left');
  assert.equal(game.won, true);
  assert.equal(game.move('right'), null);
  game.keepPlaying = true;
  assert.ok(game.move('right'));
});

test('detects game over only when no merge is left', () => {
  const full = [[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]];
  assert.equal(gameWith(full).over, true);
  const mergeable = full.map((row) => [...row]);
  mergeable[3][3] = 4;
  assert.equal(gameWith(mergeable).over, false);
});

test('saves and loads, rejecting bad data', () => {
  const game = gameWith([[2, 2, 0, 0], E, E, E]);
  game.move('left');
  const copy = new Game();
  assert.equal(copy.load(JSON.parse(JSON.stringify(game.save()))), true);
  assert.deepEqual(copy.save(), game.save());
  for (const bad of [null, {}, { values: [[3]], score: 0 }, { values: [E, E, E, E], score: 0 }]) {
    assert.equal(copy.load(bad), false);
  }
  assert.deepEqual(copy.save(), game.save());
});

test('random play keeps the board valid until game over', () => {
  const directions = ['left', 'up', 'right', 'down'];
  for (let n = 0; n < 50; n++) {
    const game = new Game();
    game.keepPlaying = true;
    while (!game.over) {
      const before = game.values().flat().reduce((a, b) => a + b);
      const result = game.move(directions[Math.floor(Math.random() * 4)]);
      const after = game.values().flat().reduce((a, b) => a + b);
      assert.equal(after, before + (result ? result.added.value : 0));
      const ids = game.tiles().map((tile) => tile.id);
      assert.equal(new Set(ids).size, ids.length);
    }
  }
});
