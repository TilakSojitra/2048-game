// Game rules only: no DOM code here, so it can be tested in Node.
(function (root) {
  const SIZE = 4;
  const WIN_VALUE = 2048;

  // Slides one line of tiles towards index 0. Each tile merges at most once.
  // `line` is an array of tiles ({ id, value }) or nulls.
  function slideLine(line) {
    const tiles = line.filter(Boolean);
    const result = [];
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i];
      const next = tiles[i + 1];
      if (next && next.value === tile.value) {
        result.push({ tile, absorbed: next, value: tile.value * 2 });
        i++; // the next tile is used up
      } else {
        result.push({ tile, absorbed: null, value: tile.value });
      }
    }
    return result;
  }

  // Cells of line `n`, ordered from the wall the tiles move towards.
  function lineCells(direction, n) {
    const cells = [];
    for (let i = 0; i < SIZE; i++) {
      const far = SIZE - 1 - i;
      if (direction === 'left') cells.push([n, i]);
      else if (direction === 'right') cells.push([n, far]);
      else if (direction === 'up') cells.push([i, n]);
      else if (direction === 'down') cells.push([far, n]);
      else throw new Error(`Unknown direction: ${direction}`);
    }
    return cells;
  }

  class Game {
    constructor(random = Math.random) {
      this.random = random;
      this.reset();
    }

    reset() {
      this.clear();
      this.addRandomTile();
      this.addRandomTile();
    }

    clear() {
      this.grid = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
      this.nextId = 1;
      this.score = 0;
      this.won = false;
      this.keepPlaying = false;
      this.over = false;
    }

    tiles() {
      return this.grid.flat().filter(Boolean);
    }

    values() {
      return this.grid.map((row) => row.map((tile) => (tile ? tile.value : 0)));
    }

    setValues(values) {
      this.grid = values.map((row, r) =>
        row.map((value, c) =>
          value ? { id: this.nextId++, value, row: r, col: c } : null
        )
      );
      this.over = !this.canMove();
    }

    addRandomTile() {
      const empty = [];
      for (let row = 0; row < SIZE; row++) {
        for (let col = 0; col < SIZE; col++) {
          if (!this.grid[row][col]) empty.push([row, col]);
        }
      }
      if (!empty.length) return null;
      const [row, col] = empty[Math.floor(this.random() * empty.length)];
      const value = this.random() < 0.9 ? 2 : 4;
      const tile = { id: this.nextId++, value, row, col };
      this.grid[row][col] = tile;
      return tile;
    }

    isPaused() {
      return this.over || (this.won && !this.keepPlaying);
    }

    // Returns null if nothing moved, otherwise what changed (for animation).
    move(direction) {
      if (this.isPaused()) return null;

      const newGrid = Array.from({ length: SIZE }, () => Array(SIZE).fill(null));
      const merges = [];
      let moved = false;
      let gained = 0;

      for (let n = 0; n < SIZE; n++) {
        const cells = lineCells(direction, n);
        const line = cells.map(([r, c]) => this.grid[r][c]);

        slideLine(line).forEach(({ tile, absorbed, value }, i) => {
          const [row, col] = cells[i];
          if (absorbed || tile.row !== row || tile.col !== col) moved = true;
          newGrid[row][col] = { id: tile.id, value, row, col };
          if (absorbed) {
            merges.push({ id: tile.id, absorbedId: absorbed.id, value, row, col });
            gained += value;
          }
        });
      }

      if (!moved) return null;

      this.grid = newGrid;
      this.score += gained;
      if (merges.some((merge) => merge.value >= WIN_VALUE)) this.won = true;
      const added = this.addRandomTile();
      this.over = !this.canMove();
      return { merges, added, gained };
    }

    canMove() {
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          const tile = this.grid[r][c];
          if (!tile) return true;
          const right = c + 1 < SIZE && this.grid[r][c + 1];
          const below = r + 1 < SIZE && this.grid[r + 1][c];
          if (right && right.value === tile.value) return true;
          if (below && below.value === tile.value) return true;
        }
      }
      return false;
    }

    save() {
      return {
        values: this.values(),
        score: this.score,
        won: this.won,
        keepPlaying: this.keepPlaying,
      };
    }

    // Restores a saved game. Returns false (and changes nothing) if it's invalid.
    load(state) {
      const validValue = (v) =>
        v === 0 || (Number.isInteger(v) && v >= 2 && Number.isInteger(Math.log2(v)));
      const valid =
        state &&
        Array.isArray(state.values) &&
        state.values.length === SIZE &&
        state.values.every(
          (row) => Array.isArray(row) && row.length === SIZE && row.every(validValue)
        ) &&
        state.values.flat().some(Boolean) &&
        Number.isInteger(state.score) &&
        state.score >= 0;
      if (!valid) return false;

      this.clear();
      this.score = state.score;
      this.won = Boolean(state.won);
      this.keepPlaying = Boolean(state.keepPlaying);
      this.setValues(state.values);
      return true;
    }
  }

  const api = { Game, slideLine, SIZE, WIN_VALUE };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Game2048 = api;
})(globalThis);
