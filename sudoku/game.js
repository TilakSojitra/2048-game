// Sudoku rules only: no page code here, so it can be tested in Node.
// A board is an array of 81 numbers, row by row. 0 means empty.
(function (root) {
  // `clues` is how many starting numbers to aim for.
  // Easy and Medium only need the two basic steps in solve(). Hard needs more.
  const LEVELS = {
    easy: { name: 'Easy', clues: 40 },
    medium: { name: 'Medium', clues: 32 },
    hard: { name: 'Hard', clues: 26, maxClues: 30, advanced: true },
  };

  const ALL = 0b111111111; // one bit for each number, 1 to 9
  const CELLS = Array.from({ length: 81 }, (_, i) => i);
  const rowOf = (i) => Math.floor(i / 9);
  const colOf = (i) => i % 9;
  const boxOf = (i) => Math.floor(rowOf(i) / 3) * 3 + Math.floor(colOf(i) / 3);

  // The 27 rows, columns and boxes, and the 20 cells that share one with each cell.
  const UNITS = [rowOf, colOf, boxOf].flatMap((unitOf) =>
    Array.from({ length: 9 }, (_, n) => CELLS.filter((i) => unitOf(i) === n)));
  const PEERS = CELLS.map((i) =>
    CELLS.filter((j) => j !== i &&
      (rowOf(i) === rowOf(j) || colOf(i) === colOf(j) || boxOf(i) === boxOf(j))));

  function countBits(mask) {
    let count = 0;
    for (; mask; mask &= mask - 1) count++;
    return count;
  }

  // Fisher-Yates: every order is equally likely.
  function shuffle(items, random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  // ---------- Solving like a person, without guessing ----------

  // Returns true if the board can be finished with logic alone.
  // That also proves the puzzle has exactly one solution.
  function solve(board, advanced = false) {
    const options = new Array(81).fill(ALL); // numbers still possible in each cell
    let left = 81;

    function place(i, bit) {
      options[i] = 0;
      left--;
      for (const j of PEERS[i]) options[j] &= ~bit;
    }

    // Basic steps: a cell with one possible number, or a number with one possible cell.
    function basicStep() {
      let changed = false;
      for (const i of CELLS) {
        if (options[i] && !(options[i] & (options[i] - 1))) {
          place(i, options[i]);
          changed = true;
        }
      }
      if (changed) return true;
      for (const unit of UNITS) {
        let once = 0;
        let twice = 0;
        for (const i of unit) {
          twice |= once & options[i];
          once |= options[i];
        }
        const only = once & ~twice;
        if (!only) continue;
        const bit = only & -only;
        place(unit.find((i) => options[i] & bit), bit);
        return true;
      }
      return false;
    }

    function remove(cells, mask) {
      let changed = false;
      for (const i of cells) {
        if (options[i] & mask) {
          options[i] &= ~mask;
          changed = true;
        }
      }
      return changed;
    }

    // Harder steps: these only rule numbers out.
    function advancedStep() {
      for (const unit of UNITS) {
        // A number whose cells here all share another unit can't be elsewhere in that unit.
        for (let bit = 1; bit <= ALL; bit <<= 1) {
          const spots = unit.filter((i) => options[i] & bit);
          if (spots.length < 2 || spots.length > 3) continue;
          const seenByAll = PEERS[spots[0]].filter((j) =>
            !unit.includes(j) && spots.every((i) => PEERS[i].includes(j)));
          if (remove(seenByAll, bit)) return true;
        }
        const open = unit.filter((i) => options[i]);
        for (let a = 0; a < open.length; a++) {
          for (let b = a + 1; b < open.length; b++) {
            const others = open.filter((_, n) => n !== a && n !== b);
            const pair = options[open[a]] | options[open[b]];
            // Two cells with the same two numbers use them both up.
            if (countBits(pair) === 2 && remove(others, pair)) return true;
            // Two numbers that only fit in the same two cells fill those cells.
            const elsewhere = others.reduce((mask, i) => mask | options[i], 0);
            const hidden = pair & ~elsewhere;
            if (countBits(hidden) === 2 && remove([open[a], open[b]], ALL & ~hidden)) return true;
          }
        }
      }
      return false;
    }

    for (const i of CELLS) if (board[i]) place(i, 1 << (board[i] - 1));
    while (left && (basicStep() || (advanced && advancedStep())));
    return left === 0;
  }

  // ---------- Making puzzles ----------

  // Fills an empty board at random, always working on the cell with the fewest options.
  function randomSolution(random) {
    const board = new Array(81).fill(0);
    function fill() {
      let cell = -1;
      let best = null;
      for (const i of CELLS) {
        if (board[i]) continue;
        const used = new Set(PEERS[i].map((j) => board[j]));
        const free = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((n) => !used.has(n));
        if (!best || free.length < best.length) [cell, best] = [i, free];
        if (!free.length) return false;
      }
      if (!best) return true;
      for (const n of shuffle(best, random)) {
        board[cell] = n;
        if (fill()) return true;
      }
      board[cell] = 0;
      return false;
    }
    fill();
    return board;
  }

  // Starts from a full board and takes numbers away while it can still be solved.
  function createPuzzle(level, random = Math.random) {
    const { clues, maxClues = clues, advanced = false } = LEVELS[level];
    for (;;) {
      const board = randomSolution(random);
      let count = 81;
      for (const i of shuffle(CELLS, random)) {
        if (count === clues) break;
        const value = board[i];
        board[i] = 0;
        if (solve(board, advanced)) count--;
        else board[i] = value;
      }
      if (count <= maxClues && !(advanced && solve(board))) return board;
    }
  }

  // ---------- Playing ----------

  const isBoard = (board) =>
    Array.isArray(board) && board.length === 81 &&
    board.every((n) => Number.isInteger(n) && n >= 0 && n <= 9);

  class SudokuGame {
    constructor(level, givens = createPuzzle(level)) {
      this.level = level;
      this.givens = givens;
      this.values = [...givens];
      this.notes = new Array(81).fill(0); // one bit for each noted number
      this.history = []; // for undo: what the changed cells held before each move
      this.seconds = 0;
    }

    // Continues a saved game. Returns null if the saved data is not usable.
    static restore(level, saved) {
      if (!saved || !isBoard(saved.givens) || !isBoard(saved.values)) return null;
      if (!solve(saved.givens, true)) return null;
      if (saved.givens.some((n, i) => n && n !== saved.values[i])) return null;
      const game = new SudokuGame(level, saved.givens);
      game.values = saved.values;
      if (Array.isArray(saved.notes) && saved.notes.length === 81) {
        game.notes = saved.notes.map((mask) => mask & ALL);
      }
      if (Array.isArray(saved.history)) game.history = saved.history;
      if (saved.seconds > 0) game.seconds = Math.floor(saved.seconds);
      return game;
    }

    // Cells that repeat a number in their row, column or box.
    get conflicts() {
      return new Set(CELLS.filter((i) =>
        this.values[i] && PEERS[i].some((j) => this.values[j] === this.values[i])));
    }

    get won() {
      return this.values.every(Boolean) && this.conflicts.size === 0;
    }

    get started() {
      return this.values.some((n, i) => n !== this.givens[i]) || this.notes.some(Boolean);
    }

    canEdit(i) {
      return !this.givens[i] && !this.won;
    }

    count(number) {
      return this.values.filter((n) => n === number).length;
    }

    remember(cells) {
      this.history.push(cells.map((i) => [i, this.values[i], this.notes[i]]));
    }

    // Each move returns true if it changed something.
    setValue(i, number) {
      if (!this.canEdit(i) || this.values[i] === number) return false;
      const bit = 1 << (number - 1);
      const noted = PEERS[i].filter((j) => this.notes[j] & bit);
      this.remember([i, ...noted]);
      this.values[i] = number;
      this.notes[i] = 0;
      for (const j of noted) this.notes[j] &= ~bit; // that number no longer fits there
      return true;
    }

    toggleNote(i, number) {
      if (!this.canEdit(i) || this.values[i]) return false;
      this.remember([i]);
      this.notes[i] ^= 1 << (number - 1);
      return true;
    }

    erase(i) {
      if (!this.canEdit(i) || !(this.values[i] || this.notes[i])) return false;
      this.remember([i]);
      this.values[i] = 0;
      this.notes[i] = 0;
      return true;
    }

    // Returns the cell that was changed back, or null.
    undo() {
      if (this.won || !this.history.length) return null;
      const cells = this.history.pop();
      for (const [i, value, notes] of cells) {
        this.values[i] = value;
        this.notes[i] = notes;
      }
      return cells[0][0];
    }
  }

  const api = { SudokuGame, LEVELS, PEERS, createPuzzle, solve };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sudoku = api;
})(globalThis);
