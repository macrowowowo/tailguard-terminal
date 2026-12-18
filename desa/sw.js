/* Offline cache for TailGuard Desa. App files: cache first, updated in the
 * background. Data files: network first, cached copy when offline. */
const V = 'tgd-v16-1218q1';
/* Everything the restored views need offline: home, village page, field
   page, field check, method, Java test and the offline My field. The
   ../js/level.js file sits outside this folder, but a controlled page's
   requests still pass through this worker, so it can be cached too (a
   missing file is skipped). Village series and BMKG files are cached the
   first time they are opened. The all-Java village index is precached; one
   kabupaten file (data/villages/<KAB>.json) and the cell tiles of a village
   map are data, network first, then the cached copy offline. */
const APP = ['./', 'index.html', 'style.css', 'i18n.js', 'chart.js', 'store.js', 'app.js', 'sawah.js', 'villages.js', 'plan.js', 'wa.js', '../js/level.js', '../js/agro.js', '../js/hazards.js', '../css/report.css',
  'icon.svg', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest',
  'data/meta.json', 'data/wilayah.json', 'data/fields.json', 'data/desa_polys.geojson', 'data/tasik2026.json', 'data/villages/index.json',
  'data/live/status.json', 'data/live/oni.json',
  'data/series/32.10.15.2009.json', 'data/series/32.12.30.2007.json',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/qrcode.js',
  /* The shared report component (contract C), once its script tags are added. */
  '../js/cache.js', '../js/cells.js', '../js/report-i18n.js', '../js/report.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.all(APP.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.indexOf('tgd-') === 0 && k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isTile = url.hostname.includes('arcgisonline');
  /* Live services on other hosts (weather, soil, hazards) go straight to the
     network. Their answers depend on the place and the day, and the pages keep
     their own dated copies (js/cache.js), so this worker never hands back a
     stale or a wrong-place answer. */
  if (url.origin !== self.location.origin && !isTile) return;
  const isData = url.pathname.includes('/data/');
  if (isData) {
    e.respondWith(fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(req, cp)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || new Response('', { status: 404 }))));
    return;
  }
  /* Exact address first, so a new ?v= tag is fetched fresh. Another tag of the
     same file only when offline. Only this app's own caches (tgd-) are cleared on activate,
     so the main site's offline copy survives a visit to Desa. */
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((r) => {
      if (r.ok || r.type === 'opaque') {
        const cp = r.clone();
        caches.open(V).then(async (c) => {
          if (isTile) { const ks = await c.keys(); if (ks.length > 1500) return; }
          c.put(req, cp);
        });
      }
      return r;
    }).catch(() => hit || caches.match(req, { ignoreSearch: true }).then((r) => r || new Response('', { status: 504 })));
    return hit || net;
  }));
});
