// Draws the board and handles input. The rules live in game.js.
(function () {
  const { Game } = window.Game2048;
  const SLIDE_MS = 110; // keep in sync with --slide in style.css
  const SWIPE_PX = 30;
  const STATE_KEY = '2048-state';
  const BEST_KEY = '2048-best';
  const ONLINE_KEY = '2048-online'; // the best game that may go on the leaderboard

  const boardEl = document.getElementById('board');
  const tilesEl = document.getElementById('tiles');
  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const overlayEl = document.getElementById('overlay');
  const messageEl = document.getElementById('message');
  const continueBtn = document.getElementById('continue');
  const retryBtn = document.getElementById('retry');
  const rulesEl = document.getElementById('rules');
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

  const game = new Game();
  let best = Number(storage.get(BEST_KEY)) || 0;
  const leaderboard = window.Leaderboard.create({
    storage,
    getResults,
    getBoard: () => ({ path: 'scores', sortBy: 'score', direction: 'desc' }),
    formatResult: ({ score }) => Number(score).toLocaleString(),
    onRemoved({ score }) {
      storage.set(ONLINE_KEY, null);
      // The game that made the deleted score may still be on the board.
      if (game.score >= score) {
        removed = true;
        saveGame();
      }
    },
  });

  // ---------- Fair play ----------
  // Bots can play and keep their own best score, but don't get on the leaderboard.

  let fair;
  let removed = false; // this game's score was deleted from the leaderboard

  function startFairPlay(saved) {
    fair = new window.FairPlay(saved, window.FairPlay.isTool(navigator));
  }

  function saveGame() {
    storage.set(STATE_KEY, { ...game.save(), play: fair.save(), removed });
  }

  // Games saved before moves were counted: work out about how many it took.
  // Each move adds 2.2 to the board on average.
  function estimatePlay() {
    const total = game.tiles().reduce((sum, tile) => sum + tile.value, 0);
    const moves = Math.max(1, Math.round((total - 4) / 2.2));
    return { moves, ms: moves * 500 };
  }

  function getResults() {
    let online = storage.get(ONLINE_KEY);
    if (game.score > (online?.score || 0) && !fair.automated && !removed) {
      online = { score: game.score, moves: fair.moves, seconds: fair.seconds };
      storage.set(ONLINE_KEY, online);
    }
    // Scores already online from before moves were counted stay as they are.
    const sent = storage.get('leaderboard-sent')?.scores;
    if (sent && !sent.moves && sent.score >= (online?.score || 0)) online = { score: sent.score };
    return online ? [{ path: 'scores', values: online }] : [];
  }

  const tileEls = new Map(); // tile id -> element
  let pending = null; // second half of the current move animation

  // ---------- Drawing ----------

  function setValue(el, value) {
    el.dataset.value = value;
    el.dataset.digits = String(value).length;
    el.firstChild.textContent = value;
  }

  function setPosition(el, { row, col }) {
    el.style.setProperty('--row', row);
    el.style.setProperty('--col', col);
  }

  function createTile(tile) {
    const el = document.createElement('div');
    el.className = 'tile is-new';
    el.appendChild(document.createElement('div')).className = 'tile-face';
    setValue(el, tile.value);
    setPosition(el, tile);
    tilesEl.appendChild(el);
    tileEls.set(tile.id, el);
  }

  function pop(el) {
    el.classList.remove('is-new', 'is-merged');
    void el.offsetWidth; // restart the animation
    el.classList.add('is-merged');
  }

  function finishPending() {
    if (!pending) return;
    clearTimeout(pending.timer);
    const { finish } = pending;
    pending = null;
    finish();
  }

  function drawAll() {
    if (pending) clearTimeout(pending.timer);
    pending = null;
    tilesEl.replaceChildren();
    tileEls.clear();
    game.tiles().forEach(createTile);
    updateInfo();
    updateOverlay();
  }

  function animateMove({ merges, added }) {
    // 1. Slide everything, including tiles about to be absorbed.
    for (const tile of game.tiles()) {
      const el = tileEls.get(tile.id);
      if (el) setPosition(el, tile);
    }
    for (const merge of merges) setPosition(tileEls.get(merge.absorbedId), merge);

    // 2. Then show merged values and the new tile.
    const finish = () => {
      for (const merge of merges) {
        tileEls.get(merge.absorbedId).remove();
        tileEls.delete(merge.absorbedId);
        const el = tileEls.get(merge.id);
        setValue(el, merge.value);
        pop(el);
      }
      if (added) createTile(added);
      updateOverlay();
      if (game.over) leaderboard.gameOver();
    };
    pending = { finish, timer: setTimeout(finishPending, SLIDE_MS) };
  }

  function updateInfo() {
    if (game.score > best) {
      best = game.score;
      storage.set(BEST_KEY, best);
    }
    scoreEl.textContent = game.score;
    bestEl.textContent = best;
    const rows = game.values().map((row) => row.map((v) => v || 'empty').join(', '));
    boardEl.setAttribute('aria-label', `2048 board. ${rows.join('; ')}`);
    for (const note of document.querySelectorAll('.automated-note')) note.hidden = !fair.automated;
  }

  function updateOverlay() {
    const paused = game.isPaused();
    overlayEl.hidden = !paused;
    if (!paused) return;
    messageEl.textContent = game.over ? 'Game over' : 'You made 2048!';
    continueBtn.hidden = game.over;
    (game.over ? retryBtn : continueBtn).focus({ preventScroll: true });
  }

  // ---------- Actions ----------

  function move(direction, event) {
    if (game.isPaused()) return;
    finishPending(); // fast key presses skip the rest of the last animation
    const result = game.move(direction);
    fair.press({
      time: performance.now(),
      trusted: event.isTrusted,
      held: event.repeat,
      moved: Boolean(result),
    });
    if (!result) return;
    animateMove(result);
    updateInfo();
    saveGame();
  }

  function newGame() {
    leaderboard.sync(); // keep a good score even if the game wasn't finished
    game.reset();
    startFairPlay();
    removed = false;
    saveGame();
    drawAll();
  }

  // ---------- Input ----------

  const KEYS = {
    ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down',
    KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down',
  };

  document.addEventListener('keydown', (event) => {
    if (dialogs.some((dialog) => dialog.open)) return; // don't move tiles behind a window
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const direction = KEYS[event.code];
    if (!direction) return;
    event.preventDefault(); // stop the page from scrolling
    move(direction, event);
  });

  let swipeStart = null;

  boardEl.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.target.closest('button')) return;
    swipeStart = { x: event.clientX, y: event.clientY };
  });

  window.addEventListener('pointermove', (event) => {
    if (!swipeStart || !event.isPrimary) return;
    const dx = event.clientX - swipeStart.x;
    const dy = event.clientY - swipeStart.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    swipeStart = null; // one move per swipe
    if (Math.abs(dx) > Math.abs(dy)) move(dx > 0 ? 'right' : 'left', event);
    else move(dy > 0 ? 'down' : 'up', event);
  });

  for (const type of ['pointerup', 'pointercancel']) {
    window.addEventListener(type, () => { swipeStart = null; });
  }

  document.getElementById('new-game').addEventListener('click', newGame);
  retryBtn.addEventListener('click', newGame);
  continueBtn.addEventListener('click', () => {
    game.keepPlaying = true;
    saveGame();
    updateOverlay();
  });

  document.getElementById('how-to').addEventListener('click', () => rulesEl.showModal());
  for (const dialog of dialogs) {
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

  // ---------- Start ----------

  const saved = storage.get(STATE_KEY);
  const continued = game.load(saved); // keeps the fresh game if nothing was saved
  removed = Boolean(continued && saved.removed);
  startFairPlay(continued ? saved.play || estimatePlay() : null);
  drawAll();
})();
