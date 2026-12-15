/* TailGuard Desa: field-check records saved on this phone.
 * Records live in IndexedDB (photos included). If IndexedDB is not available,
 * records go to localStorage without photos. Nothing leaves the phone until
 * the user exports. */
(function () {
  'use strict';
  const DB = 'tailguard-desa', STORE = 'checks', LS = 'tgd-checks';
  let dbp = null;

  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res) => {
      if (!('indexedDB' in window)) return res(null);
      let req;
      try { req = indexedDB.open(DB, 1); } catch (e) { return res(null); }
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'record_id' });
      req.onsuccess = () => res(req.result);
      req.onerror = () => res(null);
    });
    return dbp;
  }

  function lsAll() { try { return JSON.parse(localStorage.getItem(LS) || '[]'); } catch (e) { return []; } }
  function lsPut(list) { try { localStorage.setItem(LS, JSON.stringify(list)); } catch (e) { /* full */ } }

  async function all() {
    const db = await open();
    if (!db) return lsAll();
    return new Promise((res) => {
      const out = [];
      const tx = db.transaction(STORE, 'readonly');
      tx.objectStore(STORE).openCursor().onsuccess = (e) => {
        const c = e.target.result;
        if (c) { out.push(c.value); c.continue(); } else res(out.sort((a, b) => a.waktu_iso < b.waktu_iso ? 1 : -1));
      };
      tx.onerror = () => res(lsAll());
    });
  }

  async function put(rec) {
    const db = await open();
    if (!db) {
      const list = lsAll().filter((r) => r.record_id !== rec.record_id);
      const copy = Object.assign({}, rec); delete copy.photo;
      list.push(copy); lsPut(list); return;
    }
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(rec);
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  }

  async function del(id) {
    const db = await open();
    if (!db) { lsPut(lsAll().filter((r) => r.record_id !== id)); return; }
    return new Promise((res) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => res();
    });
  }

  window.Checks = { all, put, del };
})();
