// Memory rules only: no page code here, so it can be tested in Node.
(function (root) {
  // Board size for each level, starting at level 1. Each is bigger than the last.
  const LEVELS = [
    { cols: 3, rows: 2 },
    { cols: 4, rows: 2 },
    { cols: 4, rows: 3 },
    { cols: 4, rows: 4 },
    { cols: 5, rows: 4 },
    { cols: 6, rows: 4 },
    { cols: 6, rows: 5 },
    { cols: 6, rows: 6 },
  ].map((size) => ({ ...size, pairs: (size.cols * size.rows) / 2 }));

  // Pictures chosen to look clearly different from each other.
  const SYMBOLS = [
    ['🐶', 'dog'], ['🐸', 'frog'], ['🦋', 'butterfly'], ['🐙', 'octopus'],
    ['🍕', 'pizza'], ['🍉', 'watermelon'], ['🍩', 'doughnut'], ['🍌', 'banana'],
    ['🚀', 'rocket'], ['🚲', 'bicycle'], ['🚂', 'train'], ['⛵', 'sailboat'],
    ['⚽', 'football'], ['🎸', 'guitar'], ['🎁', 'present'], ['🎈', 'balloon'],
    ['🌈', 'rainbow'], ['🌵', 'cactus'], ['🌙', 'moon'], ['🔑', 'key'],
  ].map(([emoji, name]) => ({ emoji, name }));

  // Fisher-Yates: every order is equally likely.
  function shuffle(items, random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  class MemoryGame {
    constructor(level, random = Math.random) {
      const { pairs } = LEVELS[level - 1]; // levels count from 1
      const chosen = shuffle(SYMBOLS, random).slice(0, pairs);
      this.level = level;
      this.cards = shuffle([...chosen, ...chosen], random).map((symbol) => ({
        symbol,
        faceUp: false,
        matched: false,
      }));
      this.moves = 0; // one move = two cards turned over
      this.first = null; // index of the first card of this turn
      this.missed = null; // two cards that didn't match and are still showing
    }

    get won() {
      return this.cards.every((card) => card.matched);
    }

    // Returns null if the card can't be flipped now, otherwise what happened:
    // { type: 'first' | 'match' | 'miss', cards: [indexes] }
    flip(index) {
      const card = this.cards[index];
      if (!card || card.faceUp || this.missed) return null;
      card.faceUp = true;

      if (this.first === null) {
        this.first = index;
        return { type: 'first', cards: [index] };
      }

      const pair = [this.first, index];
      this.first = null;
      this.moves++;
      if (this.cards[pair[0]].symbol === card.symbol) {
        for (const i of pair) this.cards[i].matched = true;
        return { type: 'match', cards: pair };
      }
      this.missed = pair;
      return { type: 'miss', cards: pair };
    }

    // Turns the two missed cards face down again.
    hideMissed() {
      const pair = this.missed || [];
      for (const i of pair) this.cards[i].faceUp = false;
      this.missed = null;
      return pair;
    }
  }

  // Fewer moves wins; time decides a tie.
  function isBetter(result, best) {
    if (!best) return true;
    if (result.moves !== best.moves) return result.moves < best.moves;
    return result.seconds < best.seconds;
  }

  const api = { MemoryGame, LEVELS, SYMBOLS, shuffle, isBetter };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Memory = api;
})(globalThis);
