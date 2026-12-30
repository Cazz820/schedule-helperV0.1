// Stand-in for the Chrome extension APIs, so the real extension code can run in a normal web page.
// Used only by the clickable prototype. Data lives in memory and is shared between the
// mock portal (this page) and the side panel (an iframe of the same site).
(() => {
  window.__SB_PROTOTYPE = true;

  let host = window;
  try {
    if (window.parent !== window && window.parent.__sbStore) host = window.parent;
  } catch {
    /* not our page */
  }
  if (!host.__sbStore) host.__sbStore = { data: {}, listeners: [] };
  const store = host.__sbStore;

  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const emit = (changes) =>
    setTimeout(() => {
      for (const fn of [...store.listeners]) {
        try {
          fn(changes, 'local');
        } catch {
          /* listener from a reloaded frame */
        }
      }
    }, 0);

  const local = {
    async get(keys) {
      const d = store.data;
      if (keys == null) return clone(d);
      if (typeof keys === 'string') keys = [keys];
      const out = {};
      if (Array.isArray(keys)) {
        for (const k of keys) if (k in d) out[k] = clone(d[k]);
      } else {
        for (const [k, def] of Object.entries(keys)) out[k] = k in d ? clone(d[k]) : def;
      }
      return out;
    },
    async set(obj) {
      const changes = {};
      for (const [k, v] of Object.entries(obj)) {
        changes[k] = { oldValue: clone(store.data[k]), newValue: clone(v) };
        store.data[k] = clone(v);
      }
      emit(changes);
    },
    async remove(keys) {
      const changes = {};
      for (const k of [].concat(keys)) {
        changes[k] = { oldValue: store.data[k] };
        delete store.data[k];
      }
      emit(changes);
    },
    async clear() {
      const changes = {};
      for (const k of Object.keys(store.data)) changes[k] = { oldValue: store.data[k] };
      store.data = {};
      emit(changes);
    },
  };

  // Answers the side panel's questions the way the real background worker does in demo mode.
  async function handle(msg) {
    const [{ bestMatch }, demo] = await Promise.all([import('./src/lib/nameMatch.js'), import('./demo/sample.js')]);
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 350)); // feel like a network lookup
    switch (msg.type) {
      case 'RMP_SEARCH_SCHOOL':
        return [{ id: 'demo', name: 'Demo State University', city: 'Springfield', state: 'ST' }];
      case 'RMP_LOOKUP': {
        const t = bestMatch(msg.name, demo.DEMO_TEACHERS);
        return t ? { ...t, url: null } : null;
      }
      case 'RMP_REVIEWS':
        return demo.DEMO_REVIEWS[msg.teacherId] || [];
      default:
        throw new Error(`Unknown message ${msg.type}`);
    }
  }

  window.chrome = {
    storage: { local, onChanged: { addListener: (fn) => store.listeners.push(fn) } },
    runtime: {
      getManifest: () => ({ version: '0.1 (prototype)' }),
      getURL: (p) => new URL(p, location.href).href,
      sendMessage: async (msg) => {
        try {
          return { ok: true, data: await handle(msg) };
        } catch (e) {
          return { ok: false, error: e.message };
        }
      },
    },
  };
})();
