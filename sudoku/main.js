// Draws the board and handles input. The rules live in game.js.
(function () {
  const { SudokuGame, LEVELS, PEERS } = window.Sudoku;
  const STATE_KEY = 'sudoku-state'; // the chosen level, and one saved puzzle per level
  const BEST_KEY = 'sudoku-best'; // best time in seconds for each level
  const NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  const levelIds = Object.keys(LEVELS);

  const $ = (id) => document.getElementById(id);
  const boardEl = $('board');
  const dialogs = [...document.querySelectorAll('dialog')];

  // localStorage can be unavailable (e.g. blocked by the browser).
  const storage = {
    get(key) {
      try {
        return JSON.parse(localStorage.getItem(key));
      } catch {
        return null;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch {
        // The game still works, it just won't be remembered.
      }
    },
  };

  const saved = storage.get(STATE_KEY) || {};
  const games = saved.games || {};
  const bests = storage.get(BEST_KEY) || {};
  let game;
  let selected = 40; // the middle cell
  let noting = false;

  function save() {
    game.seconds = clock.seconds();
    games[game.level] = game;
    storage.set(STATE_KEY, { level: game.level, games });
  }

  // ---------- Clock ----------
  // Stops while a window is open, the tab is hidden, or the puzzle is solved.

  const clock = {
    elapsed: 0,
    since: null,
    reset(seconds) {
      this.elapsed = seconds * 1000;
      this.since = null;
    },
    update() {
      const now = performance.now();
      if (this.since !== null) this.elapsed += now - this.since;
      const paused = document.hidden || dialogs.some((dialog) => dialog.open);
      this.since = game.won || paused ? null : now;
      $('time').textContent = formatTime(this.seconds());
    },
    seconds() {
      return Math.floor(this.elapsed / 1000);
    },
  };

  function formatTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  // ---------- Leaderboard ----------
  // Every level has its own list, with the fastest time first.
  // The database (firestore.rules) only accepts times between these limits.

  const MIN_SECONDS = 20;
  const MAX_SECONDS = 99999;
  const levelSelect = $('leaderboard-level');
  const boardPath = (level) => `sudoku/${level}/players`;

  function getResults() {
    return levelIds
      .filter((level) => bests[level] >= MIN_SECONDS && bests[level] <= MAX_SECONDS)
      .map((level) => ({ path: boardPath(level), values: { seconds: bests[level] } }));
  }

  levelIds.forEach((level) => levelSelect.add(new Option(LEVELS[level].name, level)));

  const leaderboard = window.Leaderboard.create({
    storage,
    getResults,
    getBoard: () => ({ path: boardPath(levelSelect.value), sortBy: 'seconds', direction: 'asc' }),
    formatResult: ({ seconds }) => formatTime(seconds),
  });

  // ---------- Drawing ----------

  const cellEls = Array.from({ length: 81 }, (_, i) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.addEventListener('click', () => select(i));
    return el;
  });
  boardEl.append(...cellEls);

  const padEls = NUMBERS.map((number) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.addEventListener('click', () => enter(number));
    return el;
  });
  $('pad').append(...padEls);

  const levelEls = levelIds.map((level) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'quiet';
    el.textContent = LEVELS[level].name;
    el.addEventListener('click', () => {
      if (level === game.level) return;
      clock.update();
      save();
      openLevel(level);
    });
    return el;
  });
  $('levels').append(...levelEls);

  const notesIn = (i) => NUMBERS.filter((n) => game.notes[i] & (1 << (n - 1)));

  function draw() {
    const { values, givens, conflicts, won } = game;
    const near = new Set(PEERS[selected]);

    cellEls.forEach((el, i) => {
      const value = values[i];
      const notes = notesIn(i);
      const classes = ['cell'];
      if (givens[i]) classes.push('is-given');
      if (near.has(i)) classes.push('is-near');
      if (value && value === values[selected]) classes.push('is-same');
      if (conflicts.has(i)) classes.push('is-conflict');
      if (i === selected) classes.push('is-selected');
      el.className = classes.join(' ');
      el.tabIndex = i === selected ? 0 : -1; // Tab reaches the board once, arrows move inside it

      if (value || !notes.length) {
        el.textContent = value || '';
      } else {
        el.innerHTML = `<span class="marks">${NUMBERS.map((n) =>
          `<span>${notes.includes(n) ? n : ''}</span>`).join('')}</span>`;
      }

      let state = 'empty';
      if (value) state = `${value}${givens[i] ? ', starting number' : ''}`;
      else if (notes.length) state = `notes ${notes.join(' ')}`;
      if (conflicts.has(i)) state += ', repeated';
      el.setAttribute('aria-label', `Row ${Math.floor(i / 9) + 1}, column ${(i % 9) + 1}: ${state}`);
    });
    boardEl.classList.toggle('is-won', won);

    padEls.forEach((el, index) => {
      const number = index + 1;
      const left = Math.max(0, 9 - game.count(number));
      el.innerHTML = `${number}<small>${left || '✓'}</small>`;
      el.setAttribute('aria-label', `${number}, ${left} left`);
      el.disabled = won;
    });

    levelEls.forEach((el, index) =>
      el.setAttribute('aria-pressed', levelIds[index] === game.level));
    $('notes').textContent = `Notes: ${noting ? 'on' : 'off'}`;
    $('notes').setAttribute('aria-pressed', noting);
    $('notes').disabled = won;
    $('erase').disabled = won;
    $('undo').disabled = won || !game.history.length;
    const best = bests[game.level];
    $('best').textContent = best === undefined ? '–' : formatTime(best);
  }

  // ---------- Actions ----------

  function show(newGame) {
    game = newGame;
    noting = false;
    levelSelect.value = game.level; // the leaderboard opens on the level being played
    clock.reset(game.seconds);
    clock.update();
    save();
    draw();
  }

  // Continues the saved puzzle for this level, if there is an unfinished one.
  function openLevel(level) {
    const old = SudokuGame.restore(level, games[level]);
    show(old && !old.won ? old : new SudokuGame(level));
  }

  function select(i) {
    selected = i;
    draw();
  }

  function moved() {
    clock.update(); // also stops the clock if that was the last number
    save();
    draw();
    if (game.won) finish();
  }

  function enter(number) {
    const i = selected;
    if (game.givens[i]) {
      $('announce').textContent = 'Starting numbers cannot be changed.';
      return;
    }
    if (noting ? !game.toggleNote(i, number) : !game.setValue(i, number)) return;
    $('announce').textContent = noting
      ? `Notes: ${notesIn(i).join(' ') || 'none'}`
      : `${number}${game.conflicts.has(i) ? ', repeated' : ''}`;
    moved();
  }

  function erase() {
    if (!game.erase(selected)) return;
    $('announce').textContent = 'Erased';
    moved();
  }

  function undo() {
    const cell = game.undo();
    if (cell === null) return;
    selected = cell;
    $('announce').textContent = 'Undone';
    moved();
  }

  function toggleNotes() {
    if (game.won) return;
    noting = !noting;
    draw();
  }

  function finish() {
    const seconds = clock.seconds();
    const previous = bests[game.level];
    const isBest = previous === undefined || seconds < previous;
    if (isBest) {
      bests[game.level] = seconds;
      storage.set(BEST_KEY, bests);
      leaderboard.sync();
      draw();
    }
    const harder = LEVELS[levelIds[levelIds.indexOf(game.level) + 1]];
    $('win-text').textContent =
      `You finished ${LEVELS[game.level].name} in ${formatTime(seconds)}.`;
    $('win-best').hidden = !(isBest && previous !== undefined);
    $('harder').hidden = !harder;
    if (harder) $('harder').textContent = `Try ${harder.name}`;
    $('win').showModal();
  }

  // ---------- Input ----------

  const ARROWS = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] };

  document.addEventListener('keydown', (event) => {
    if (dialogs.some((dialog) => dialog.open)) return;
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && key === 'z') {
      event.preventDefault();
      undo();
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    if (ARROWS[event.key]) {
      const [down, right] = ARROWS[event.key];
      const row = Math.min(8, Math.max(0, Math.floor(selected / 9) + down));
      const column = Math.min(8, Math.max(0, (selected % 9) + right));
      select(row * 9 + column);
      cellEls[selected].focus();
    } else if (/^[1-9]$/.test(key)) {
      enter(Number(key));
    } else if (['backspace', 'delete', '0'].includes(key)) {
      erase();
    } else if (key === 'n' && !event.repeat) {
      toggleNotes();
    } else {
      return;
    }
    event.preventDefault(); // stop the page from scrolling
  });

  $('undo').addEventListener('click', undo);
  $('erase').addEventListener('click', erase);
  $('notes').addEventListener('click', toggleNotes);

  $('new-game').addEventListener('click', () => {
    if (game.won || !game.started) {
      show(new SudokuGame(game.level));
      return;
    }
    $('confirm-text').textContent =
      `Your unfinished ${LEVELS[game.level].name} puzzle will be lost.`;
    $('confirm').showModal();
    clock.update();
  });
  $('confirm-new').addEventListener('click', () => {
    $('confirm').close();
    show(new SudokuGame(game.level));
  });
  $('how-to').addEventListener('click', () => {
    $('rules').showModal();
    clock.update();
  });
  $('win-leaderboard').addEventListener('click', () => leaderboard.open());
  levelSelect.addEventListener('change', () => leaderboard.refresh());
  $('play-again').addEventListener('click', () => {
    $('win').close();
    show(new SudokuGame(game.level));
  });
  $('harder').addEventListener('click', () => {
    $('win').close();
    openLevel(levelIds[levelIds.indexOf(game.level) + 1]);
  });

  for (const dialog of dialogs) {
    dialog.addEventListener('close', () => clock.update());
    dialog.addEventListener('click', (event) => {
      // Clicks on the dimmed background land on the dialog itself, outside its box.
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      const inside =
        event.clientX >= box.left && event.clientX <= box.right &&
        event.clientY >= box.top && event.clientY <= box.bottom;
      if (!inside) dialog.close();
    });
  }

  // Keeps the time when the player leaves the page.
  function pause() {
    clock.update();
    save();
  }
  document.addEventListener('visibilitychange', pause);
  window.addEventListener('pagehide', pause);
  setInterval(() => clock.update(), 250);

  // ---------- Start ----------

  openLevel(LEVELS[saved.level] ? saved.level : 'easy');
})();
