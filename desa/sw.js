/* Offline cache for TailGuard Desa. App files: cache first, updated in the
 * background. Data files: network first, cached copy when offline. */
const V = 'tgd-v13';
const APP = ['./', 'index.html', 'style.css', 'i18n.js', 'chart.js', 'store.js', 'app.js', 'sawah.js', 'icon.svg', 'icon-192.png',
  'manifest.webmanifest', 'data/meta.json', 'data/wilayah.json', 'data/fields.json', 'data/desa_polys.geojson', 'data/series/32.10.15.2009.json', 'data/series/32.12.30.2007.json',
  'vendor/maplibre-gl.js', 'vendor/qrcode.js',
  'vendor/maplibre-gl.css'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(V).then((c) => Promise.all(APP.map((u) => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isData = url.pathname.includes('/data/');
  const isTile = url.hostname.includes('arcgisonline');
  if (isData) {
    e.respondWith(fetch(req).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(V).then((c) => c.put(req, cp)); } return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || new Response('', { status: 404 }))));
    return;
  }
  e.respondWith(caches.match(req, { ignoreSearch: true }).then((hit) => {
    const net = fetch(req).then((r) => {
      if (r.ok || r.type === 'opaque') {
        const cp = r.clone();
        caches.open(V).then(async (c) => {
          if (isTile) { const ks = await c.keys(); if (ks.length > 1500) return; }
          c.put(req, cp);
        });
      }
      return r;
    }).catch(() => hit || new Response('', { status: 504 }));
    return hit || net;
  }));
});
