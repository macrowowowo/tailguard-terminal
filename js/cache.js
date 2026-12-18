/* TailGuard, one cache for every outside source (shared contract C).
 *
 * window.TGCache.getJSON(url, opts) -> Promise<{data, fetchedAt, stale, error, cached}>
 *   Never rejects. Answers from IndexedDB while the saved copy is younger than
 *   opts.ttlHours, otherwise asks the network. When the network fails and a
 *   saved copy exists, that copy comes back with stale = true and the error,
 *   so the page can show the value with its real age ("stale on error").
 *   opts
 *     ttlHours   hours a saved copy counts as fresh (default 3)
 *     key        cache key (default the URL; use it for POST bodies)
 *     timeoutMs  per attempt (default 20000)
 *     tries      attempts before giving up (default 2)
 *     method, body, headers   for POST (Overpass)
 *     accept(data) -> true when the answer is usable (default any JSON).
 *                An answer it rejects counts as an error and is not saved.
 *   result
 *     data       parsed JSON or null
 *     fetchedAt  ms since epoch of the copy returned, or null
 *     stale      true when an expired copy was returned because the network failed
 *     error      null, or { kind: 'timeout' | 'network' | 'http' | 'parse' | 'shape', status }
 *     cached     true when the answer came from the cache without a network call
 *
 * TTLs used by the report (js/report.js): forecasts 3 h, hazards and air 6 h,
 * archive, soil, elevation and OpenStreetMap 30 days (720 h). This year's
 * rainfall to date is an archive call that changes every day, so it is kept 24 h.
 *
 * Storage is IndexedDB database "tg-cache", store "json". Where IndexedDB is
 * not available (private windows, old browsers) a memory map is used, so the
 * page works the same and only forgets on reload. Same-origin files are not
 * cached here; the service worker and the browser cache handle those.
 */
(function (root) {
  'use strict';

  const DB = 'tg-cache', STORE = 'json', VERSION = 1;
  const mem = new Map();
  const inflight = new Map();
  let dbp = null;

  function openDb() {
    if (dbp) return dbp;
    dbp = new Promise((resolve) => {
      try {
        if (!root.indexedDB) { resolve(null); return; }
        const req = root.indexedDB.open(DB, VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbp;
  }

  async function get(key) {
    if (mem.has(key)) return mem.get(key);
    const db = await openDb();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const r = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
        r.onsuccess = () => { const v = r.result || null; if (v) mem.set(key, v); resolve(v); };
        r.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
  }

  async function put(key, data, fetchedAt) {
    const rec = { key, data, fetchedAt: fetchedAt || Date.now() };
    mem.set(key, rec);
    const db = await openDb();
    if (!db) return rec;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(rec);
        tx.oncomplete = () => resolve(rec);
        tx.onerror = () => resolve(rec);
        tx.onabort = () => resolve(rec);
      } catch (e) { resolve(rec); }
    });
  }

  async function clear() {
    mem.clear();
    const db = await openDb();
    if (!db) return;
    await new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).clear();
        tx.oncomplete = resolve; tx.onerror = resolve; tx.onabort = resolve;
      } catch (e) { resolve(); }
    });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function fetchOnce(url, o) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; if (ctrl) ctrl.abort(); }, o.timeoutMs);
    try {
      const init = { method: o.method || 'GET', headers: Object.assign({ Accept: 'application/json' }, o.headers || {}) };
      if (o.body != null) init.body = o.body;
      if (ctrl) init.signal = ctrl.signal;
      let r;
      try { r = await fetch(url, init); } catch (e) { throw { kind: timedOut ? 'timeout' : 'network' }; }
      if (!r.ok) throw { kind: 'http', status: r.status };
      let data;
      try { data = await r.json(); } catch (e) { throw { kind: timedOut ? 'timeout' : 'parse' }; }
      return data;
    } finally { clearTimeout(timer); }
  }

  async function network(url, o) {
    let last = { kind: 'network' };
    for (let n = 1; n <= o.tries; n++) {
      try {
        const data = await fetchOnce(url, o);
        if (o.accept && !o.accept(data)) throw { kind: 'shape' };
        return { data };
      } catch (e) {
        last = e && e.kind ? e : { kind: 'network' };
        /* A bad request or a missing page will not get better by asking again. */
        if (last.kind === 'http' && [400, 401, 403, 404, 422].indexOf(last.status) >= 0) break;
        if (last.kind === 'shape') break;
        if (n < o.tries) await sleep(o.backoffMs * n + Math.floor(Math.random() * 300));
      }
    }
    return { error: last };
  }

  async function getJSON(url, opts) {
    const o = Object.assign({ ttlHours: 3, timeoutMs: 20000, tries: 2, backoffMs: 1200 }, opts || {});
    const key = o.key || url;
    if (inflight.has(key)) return inflight.get(key);
    const job = (async () => {
      const saved = await get(key);
      const fresh = saved && Date.now() - saved.fetchedAt < o.ttlHours * 3600e3;
      if (fresh && !o.refresh) return { data: saved.data, fetchedAt: saved.fetchedAt, stale: false, error: null, cached: true };
      const r = await network(url, o);
      if (!r.error) {
        const rec = await put(key, r.data);
        return { data: r.data, fetchedAt: rec.fetchedAt, stale: false, error: null, cached: false };
      }
      if (saved) return { data: saved.data, fetchedAt: saved.fetchedAt, stale: true, error: r.error, cached: true };
      return { data: null, fetchedAt: null, stale: false, error: r.error, cached: false };
    })();
    inflight.set(key, job);
    try { return await job; } finally { inflight.delete(key); }
  }

  /* Hours since a fetchedAt time, for "fetched 3 h ago" lines. */
  const ageHours = (fetchedAt) => (fetchedAt ? (Date.now() - fetchedAt) / 3600e3 : null);

  root.TGCache = { getJSON, get, put, clear, ageHours, DB, STORE };
})(typeof window !== 'undefined' ? window : globalThis);
