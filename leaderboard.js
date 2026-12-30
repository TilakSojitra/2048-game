// Online top 10, stored in Firebase and shared by all games.
// The games work normally without it. Each game says what to save and show:
//   getResults()    the player's best results: [{ path, values }]
//   getBoard()      the list to show: { path, sortBy, direction }
//   formatResult()  the text shown next to a name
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
  const SENT_KEY = 'leaderboard-sent'; // what was last saved online, by path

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

  async function fetchTop({ path, sortBy, direction }) {
    const { auth, db, dbSdk } = await connect();
    const { query, collection, orderBy, limit, getDocs } = dbSdk;
    const result = await getDocs(
      query(collection(db, path), orderBy(sortBy, direction), limit(TOP))
    );
    const uid = auth.currentUser?.uid;
    return result.docs.map((doc) => ({
      name: String(doc.data().name),
      values: doc.data(),
      mine: doc.id === uid,
    }));
  }

  // Each player has one entry per list, stored under their anonymous user id.
  async function saveResult(path, entry) {
    const { auth, authSdk, db, dbSdk } = await connect();
    if (!auth.currentUser) await authSdk.signInAnonymously(auth);
    await dbSdk.setDoc(dbSdk.doc(db, path, auth.currentUser.uid), {
      ...entry,
      updatedAt: dbSdk.serverTimestamp(),
    });
  }

  // ---------- Window ----------

  function create({ storage, getResults, getBoard, formatResult }) {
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

    // Sends each best result that changed (or whose nickname changed) since last time.
    function sync() {
      const run = async () => {
        const name = getName();
        if (!name) return;
        let failure = null;
        for (const { path, values } of getResults()) {
          const entry = { name, ...values };
          const sent = storage.get(SENT_KEY) || {};
          if (JSON.stringify(sent[path]) === JSON.stringify(entry)) continue;
          try {
            await saveResult(path, entry);
            storage.set(SENT_KEY, { ...sent, [path]: entry });
          } catch (error) {
            failure = error; // still try the other results
          }
        }
        if (failure) throw failure;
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
        ...entries.map(({ name, values, mine }) => {
          const row = document.createElement('li');
          row.classList.toggle('mine', mine);
          const nameEl = document.createElement('span');
          nameEl.textContent = mine ? `${name} (you)` : name; // textContent keeps names safe
          const resultEl = document.createElement('strong');
          resultEl.textContent = formatResult(values);
          row.append(nameEl, resultEl);
          return row;
        })
      );
    }

    function describe(entries, path, saveFailed) {
      if (saveFailed) return "Your score couldn't be saved. It will be tried again later.";
      if (!entries.length) return 'No scores yet. Be the first!';
      const rank = entries.findIndex((entry) => entry.mine) + 1;
      if (rank) return `You're number ${rank}!`;
      const own = getResults().find((result) => result.path === path);
      if (getName() && own) {
        return `Your best is ${formatResult(own.values)}. Beat ${formatResult(entries.at(-1).values)} to reach the top ${TOP}.`;
      }
      return '';
    }

    async function refresh() {
      const id = ++latestRefresh;
      const board = getBoard();
      listEl.replaceChildren();
      statusEl.textContent = 'Loading...';
      let saveFailed = false;
      try {
        await sync();
      } catch (error) {
        saveFailed = true;
        console.warn('Score not saved online yet:', error);
      }
      try {
        const entries = await fetchTop(board);
        if (id !== latestRefresh) return;
        drawList(entries);
        statusEl.textContent = describe(entries, board.path, saveFailed);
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
      open,
      refresh,
      sync: syncQuietly,
      gameOver() {
        if (!getName() && getResults().length && !storage.get(SKIP_KEY)) open();
        else syncQuietly();
      },
    };
  }

  window.Leaderboard = { create };
})();
