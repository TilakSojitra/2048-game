// Online top 10, stored in Firebase. The game works normally without it.
(function () {
  // These values are public by design. firestore.rules is what protects the data.
  const CONFIG = {
    apiKey: 'AIzaSyCIaPJxOO0C5h4_zX7gbyGu7UXHNVQa390',
    authDomain: 'game-2048-ad4fe.firebaseapp.com',
    projectId: 'game-2048-ad4fe',
    storageBucket: 'game-2048-ad4fe.firebasestorage.app',
    messagingSenderId: '628092617039',
    appId: '1:628092617039:web:b2386681a9ab6e058a453a',
  };
  const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
  const TOP = 10;
  const NAME_KEY = '2048-name';
  const SKIP_KEY = '2048-name-skipped';
  const SENT_KEY = '2048-sent'; // the last { name, score } saved online

  // ---------- Database ----------

  let connection = null;

  // Firebase is only downloaded when it's first needed.
  function connect() {
    connection ??= (async () => {
      const [appSdk, authSdk, dbSdk] = await Promise.all(
        ['app', 'auth', 'firestore-lite'].map((part) => import(`${SDK}/firebase-${part}.js`))
      );
      const app = appSdk.initializeApp(CONFIG);
      const auth = authSdk.getAuth(app);
      await auth.authStateReady();
      return { auth, authSdk, db: dbSdk.getFirestore(app), dbSdk };
    })().catch((error) => {
      connection = null; // try again next time
      throw error;
    });
    return connection;
  }

  async function fetchTop() {
    const { auth, db, dbSdk } = await connect();
    const { query, collection, orderBy, limit, getDocs } = dbSdk;
    const result = await getDocs(
      query(collection(db, 'scores'), orderBy('score', 'desc'), limit(TOP))
    );
    const uid = auth.currentUser?.uid;
    return result.docs.map((doc) => ({
      name: String(doc.data().name),
      score: Number(doc.data().score),
      mine: doc.id === uid,
    }));
  }

  // Each player has one entry, stored under their anonymous user id.
  async function saveScore(entry) {
    const { auth, authSdk, db, dbSdk } = await connect();
    if (!auth.currentUser) await authSdk.signInAnonymously(auth);
    await dbSdk.setDoc(dbSdk.doc(db, 'scores', auth.currentUser.uid), {
      ...entry,
      updatedAt: dbSdk.serverTimestamp(),
    });
  }

  // ---------- Window ----------

  function create({ storage, getBest }) {
    const dialog = document.getElementById('leaderboard');
    const listEl = document.getElementById('leaderboard-list');
    const statusEl = document.getElementById('leaderboard-status');
    const form = document.getElementById('name-form');
    const input = document.getElementById('name-input');
    const playerEl = document.getElementById('player');
    const playerNameEl = document.getElementById('player-name');

    const getName = () => storage.get(NAME_KEY) || '';
    let queue = Promise.resolve();
    let latestRefresh = 0;

    // Sends the best score if it (or the nickname) changed since last time.
    function sync() {
      const run = async () => {
        const entry = { name: getName(), score: getBest() };
        const sent = storage.get(SENT_KEY);
        if (!entry.name || !entry.score) return;
        if (sent && sent.name === entry.name && sent.score >= entry.score) return;
        await saveScore(entry);
        storage.set(SENT_KEY, entry);
      };
      const result = queue.then(run);
      queue = result.catch(() => {}); // one failure must not block later saves
      return result;
    }

    // For automatic saves: if offline, it's sent on the next visit or reconnect.
    function syncQuietly() {
      sync().catch((error) => console.warn('Score not saved online yet:', error));
    }

    function showForm(show) {
      form.hidden = !show;
      playerEl.hidden = show;
      playerNameEl.textContent = getName();
      input.value = getName();
    }

    function drawList(entries) {
      listEl.replaceChildren(
        ...entries.map(({ name, score, mine }) => {
          const row = document.createElement('li');
          row.classList.toggle('mine', mine);
          const nameEl = document.createElement('span');
          nameEl.textContent = mine ? `${name} (you)` : name; // textContent keeps names safe
          const scoreEl = document.createElement('strong');
          scoreEl.textContent = score.toLocaleString();
          row.append(nameEl, scoreEl);
          return row;
        })
      );
    }

    function describe(entries, saveFailed) {
      if (saveFailed) return "Your score couldn't be saved. It will be tried again later.";
      if (!entries.length) return 'No scores yet. Be the first!';
      const rank = entries.findIndex((entry) => entry.mine) + 1;
      if (rank) return `You're number ${rank}!`;
      if (getName() && getBest()) {
        return `Your best is ${getBest().toLocaleString()}. Beat ${entries.at(-1).score.toLocaleString()} to reach the top ${TOP}.`;
      }
      return '';
    }

    async function refresh() {
      const id = ++latestRefresh;
      statusEl.textContent = 'Loading...';
      let saveFailed = false;
      try {
        await sync();
      } catch (error) {
        saveFailed = true;
        console.warn('Score not saved online yet:', error);
      }
      try {
        const entries = await fetchTop();
        if (id !== latestRefresh) return;
        drawList(entries);
        statusEl.textContent = describe(entries, saveFailed);
      } catch (error) {
        if (id !== latestRefresh) return;
        console.warn('Leaderboard not loaded:', error);
        listEl.replaceChildren();
        statusEl.textContent = "The leaderboard couldn't be loaded. Check your connection and try again.";
      }
    }

    function open() {
      showForm(!getName());
      if (!dialog.open) dialog.showModal();
      refresh();
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = input.value.trim().replace(/\s+/g, ' ');
      if (!name) {
        input.value = '';
        input.focus();
        return;
      }
      storage.set(NAME_KEY, name);
      showForm(false);
      refresh();
    });

    document.getElementById('change-name').addEventListener('click', () => {
      showForm(true);
      input.focus();
    });
    document.getElementById('open-leaderboard').addEventListener('click', open);

    // Closing without a nickname means "don't ask me after every game".
    dialog.addEventListener('close', () => {
      if (!getName()) storage.set(SKIP_KEY, true);
    });

    window.addEventListener('online', syncQuietly);
    syncQuietly();

    return {
      sync: syncQuietly,
      gameOver() {
        if (!getName() && getBest() && !storage.get(SKIP_KEY)) open();
        else syncQuietly();
      },
    };
  }

  window.Leaderboard = { create };
})();
