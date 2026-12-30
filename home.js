// Shows the player's saved progress under each game.
(function () {
  function read(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch {
      return null;
    }
  }
  const saved = (key) => Number(read(key)) || 0;

  // The level of the last Sudoku puzzle, if it was started but not finished.
  function openSudoku() {
    const { level, games } = read('sudoku-state') || {};
    const game = games?.[level];
    const started = game?.history?.length > 0;
    return started && game.values.includes(0) ? level : null;
  }

  function show() {
    const best = saved('2048-best');
    const level = saved('memory-level');
    document.getElementById('status-2048').textContent =
      best ? `Your best: ${best.toLocaleString()}` : '';
    document.getElementById('status-memory').textContent =
      level > 1 ? `You're on level ${level}` : '';
    const sudoku = openSudoku();
    document.getElementById('status-sudoku').textContent =
      sudoku ? `Continue your ${sudoku} puzzle` : '';
  }

  // Also runs when the player comes back with the browser's Back button.
  window.addEventListener('pageshow', show);
})();
