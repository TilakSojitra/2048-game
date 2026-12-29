// Shows the player's saved progress under each game.
(function () {
  function saved(key) {
    try {
      return Number(JSON.parse(localStorage.getItem(key))) || 0;
    } catch {
      return 0;
    }
  }

  function show() {
    const best = saved('2048-best');
    const level = saved('memory-level');
    document.getElementById('status-2048').textContent =
      best ? `Your best: ${best.toLocaleString()}` : '';
    document.getElementById('status-memory').textContent =
      level > 1 ? `You're on level ${level}` : '';
  }

  // Also runs when the player comes back with the browser's Back button.
  window.addEventListener('pageshow', show);
})();
