// Draws the cards and handles input. The rules live in game.js.
(function () {
  const { MemoryGame, LEVELS, isBetter } = window.Memory;
  const MISS_MS = 900; // how long two different cards stay visible
  const WIN_MS = 700; // lets the last card finish turning
  const BEST_KEY = 'memory-best';
  const LEVEL_KEY = 'memory-level';

  const $ = (id) => document.getElementById(id);
  const cardsEl = $('cards');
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

  let game;
  let cardEls = [];
  let actionTimer = null; // the pending "turn back" or "you won" step
  const bests = storage.get(BEST_KEY) || {};

  // ---------- Clock ----------
  // Starts on the first card, and stops while a window is open or the tab is hidden.

  const clock = {
    active: false,
    elapsed: 0,
    since: null,
    reset() {
      this.active = false;
      this.elapsed = 0;
      this.since = null;
    },
    update() {
      const now = performance.now();
      if (this.since !== null) this.elapsed += now - this.since;
      const paused = document.hidden || dialogs.some((dialog) => dialog.open);
      this.since = this.active && !paused ? now : null;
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
  // Every level has its own list. `rank` sorts by moves first, then by time.

  const MAX_SECONDS = 9999;
  const levelSelect = $('leaderboard-level');
  const boardPath = (level) => `memory/${level}/players`;

  function getResults() {
    return LEVELS.flatMap((_, i) => {
      const best = bests[i + 1];
      if (!best || best.moves > 999) return [];
      const seconds = Math.min(best.seconds, MAX_SECONDS);
      const values = { moves: best.moves, seconds, rank: best.moves * 10000 + seconds };
      return [{ path: boardPath(i + 1), values }];
    });
  }

  LEVELS.forEach((_, i) => levelSelect.add(new Option(`Level ${i + 1}`, i + 1)));

  const leaderboard = window.Leaderboard.create({
    storage,
    getResults,
    getBoard: () => ({ path: boardPath(levelSelect.value), sortBy: 'rank', direction: 'asc' }),
    formatResult: ({ moves, seconds }) => `${moves} moves, ${formatTime(seconds)}`,
  });

  // ---------- Drawing ----------

  function setBoardSize({ cols, rows }) {
    // On phones, wide boards are turned on their side.
    const turn = cols > 4;
    cardsEl.style.setProperty('--cols', cols);
    cardsEl.style.setProperty('--rows', rows);
    cardsEl.style.setProperty('--phone-cols', turn ? rows : cols);
    cardsEl.style.setProperty('--phone-rows', turn ? cols : rows);
  }

  function createCard(_, index) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'card';
    el.innerHTML =
      '<span class="card-inner"><span class="face back">?</span><span class="face front"></span></span>';
    el.addEventListener('click', () => flip(index));
    return el;
  }

  function drawCard(index) {
    const { symbol, faceUp, matched } = game.cards[index];
    const el = cardEls[index];
    if (faceUp) el.querySelector('.front').textContent = symbol.emoji;
    el.classList.toggle('is-up', faceUp);
    el.classList.toggle('is-matched', matched);
    const state = matched ? `${symbol.name}, matched` : faceUp ? symbol.name : 'face down';
    el.setAttribute('aria-label', `Card ${index + 1}, ${state}`);
  }

  function drawInfo() {
    $('moves').textContent = game.moves;
    const best = bests[game.level];
    $('best').textContent = best ? `${best.moves} moves in ${formatTime(best.seconds)}` : 'none yet';
    $('level').textContent = `Level ${game.level} of ${LEVELS.length}`;
    $('start-over').hidden = game.level === 1;
    // If the win window is closed without choosing, the main button still moves on.
    $('new-game').textContent = game.won && hasNext() ? 'Next level' : 'New game';
  }

  // ---------- Actions ----------

  const hasNext = () => game.level < LEVELS.length;

  function newGame(level) {
    clearTimeout(actionTimer);
    game = new MemoryGame(level);
    storage.set(LEVEL_KEY, level);
    setBoardSize(LEVELS[level - 1]);
    levelSelect.value = level; // the leaderboard opens on the level being played
    cardEls = game.cards.map(createCard);
    cardsEl.replaceChildren(...cardEls);
    game.cards.forEach((_, index) => drawCard(index));
    clock.reset();
    clock.update();
    drawInfo();
    $('announce').textContent = '';
  }

  function flip(index) {
    const result = game.flip(index);
    if (!result) return;
    if (!clock.active) {
      clock.active = true;
      clock.update();
    }
    result.cards.forEach(drawCard);
    drawInfo();

    const name = game.cards[index].symbol.name;
    $('announce').textContent =
      result.type === 'first' ? name : `${name}. ${result.type === 'match' ? 'Match!' : 'No match.'}`;

    if (result.type === 'miss') {
      actionTimer = setTimeout(() => game.hideMissed().forEach(drawCard), MISS_MS);
    } else if (game.won) {
      finish();
    }
  }

  function finish() {
    clock.update();
    clock.active = false;
    clock.since = null;
    const result = { moves: game.moves, seconds: clock.seconds() };
    const previous = bests[game.level];
    const isBest = isBetter(result, previous);
    if (isBest) {
      bests[game.level] = result;
      storage.set(BEST_KEY, bests);
      leaderboard.sync();
    }
    drawInfo();
    $('win-title').textContent = hasNext()
      ? `Level ${game.level} complete! 🎉`
      : 'You finished every level! 🏆';
    $('next-level').hidden = !hasNext();
    $('win-text').textContent =
      `You found all ${LEVELS[game.level - 1].pairs} pairs in ${result.moves} moves and ${formatTime(result.seconds)}.`;
    $('win-best').hidden = !(isBest && previous);
    actionTimer = setTimeout(() => $('win').showModal(), WIN_MS);
  }

  // ---------- Input ----------

  // Arrow keys move between cards; Enter or Space flips (built into buttons).
  cardsEl.addEventListener('keydown', (event) => {
    const index = cardEls.indexOf(document.activeElement);
    if (index < 0) return;
    const columns = getComputedStyle(cardsEl).gridTemplateColumns.split(' ').length;
    const column = index % columns;
    let next;
    if (event.key === 'ArrowLeft' && column > 0) next = index - 1;
    else if (event.key === 'ArrowRight' && column < columns - 1) next = index + 1;
    else if (event.key === 'ArrowUp') next = index - columns;
    else if (event.key === 'ArrowDown') next = index + columns;
    else if (!event.key.startsWith('Arrow')) return;
    event.preventDefault(); // stop the page from scrolling
    cardEls[next]?.focus();
  });

  $('new-game').addEventListener('click', () => {
    newGame(game.won && hasNext() ? game.level + 1 : game.level);
  });
  $('start-over').addEventListener('click', () => newGame(1));
  $('how-to').addEventListener('click', () => {
    $('rules').showModal();
    clock.update();
  });
  $('win-leaderboard').addEventListener('click', () => leaderboard.open());
  levelSelect.addEventListener('change', () => leaderboard.refresh());
  $('play-again').addEventListener('click', () => {
    $('win').close();
    newGame(game.level);
  });
  $('next-level').addEventListener('click', () => {
    $('win').close();
    newGame(game.level + 1);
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

  document.addEventListener('visibilitychange', () => clock.update());
  setInterval(() => clock.update(), 250);

  // ---------- Start ----------

  const savedLevel = storage.get(LEVEL_KEY);
  newGame(Number.isInteger(savedLevel) && LEVELS[savedLevel - 1] ? savedLevel : 1);
})();
