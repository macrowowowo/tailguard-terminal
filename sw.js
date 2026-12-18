/* TailGuard offline app, main site (scope: the site root).
 *
 * Pages (index.html, data.html): network first, so a new release and its new
 *   ?v= tags load at once; the cached copy is used offline.
 * App files (css, js, vendor, icons, fonts): cache first, refreshed in the
 *   background. A new ?v= tag is a new address, so it is fetched fresh.
 * Data (java/data, data/, desa/data/live): network first, cached copy offline.
 * Map tiles from other hosts are never stored.
 * The Desa app under desa/ has its own worker; its pages are left to it.
 * Bump V on every release that changes this file's lists.
 */
const V = 'tg-main-v1218q1';
const SHELL = [
  './', 'index.html', 'data.html', 'start.html', 'reproduce.html', 'groundtruth.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png',
  'styles.css', 'theme.css', 'ui.css', 'i18n.js', 'app.js',
  'java/java.css', 'java/java.js', 'js/agro.js', 'js/hazards.js', 'js/area-report.js', 'js/level.js',
  'js/cache.js', 'js/cells.js', 'js/report-i18n.js', 'js/report.js', 'css/report.css', 'css/pages.css', 'css/start.css',
  'desa/sawah.js',
  'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'vendor/uPlot.iife.min.js', 'vendor/uPlot.min.css',
  'java/data/java.json', 'java/data/districts.json', 'java/data/cells/index.json',
  'desa/data/live/oni.json', 'docs/ground-truth/schema.json', 'docs/ground-truth/checks.csv',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];
const SCOPE = new URL('./', self.location.href);
const rel = (url) => url.pathname.slice(SCOPE.pathname.length);

self.addEventListener('install', (e) => {
  /* One missing file must not stop the install, so each is added on its own. */
  e.waitUntil(caches.open(V)
    .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.indexOf('tg-main-') === 0 && k !== V).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function kind(url, req) {
  if (url.origin !== SCOPE.origin) return FONT_HOSTS.indexOf(url.hostname) >= 0 ? 'font' : null;
  if (url.pathname.indexOf(SCOPE.pathname) !== 0) return null;
  const p = rel(url);
  if (/^desa\/data\/(live|villages)\//.test(p)) return 'data';
  if (/^docs\/ground-truth\//.test(p)) return 'data';
  if (p === 'desa/sawah.js') return 'app';
  if (/^desa(\/|$)/.test(p)) return null;            // the Desa app and its own worker
  if (/^(labelcheck|before|preview|docs)(\/|$)/.test(p)) return null;
  if (req.mode === 'navigate' || p === '' || /\.html$/.test(p)) return 'page';
  if (/^(java\/data|data)\//.test(p)) return 'data';
  if (/\.(js|css|svg|png|webmanifest|woff2?)$/.test(p)) return 'app';
  return null;
}

function put(req, res) {
  if (!res || !(res.ok || res.type === 'opaque')) return;
  const cp = res.clone();
  caches.open(V).then((c) => c.put(req, cp)).catch(() => null);
}

const OFFLINE = () => new Response('', { status: 504, statusText: 'offline' });

/** Exact address first, then the same file under another ?v= tag. */
async function fromCache(req) {
  return (await caches.match(req)) || (await caches.match(req, { ignoreSearch: true }));
}

/** Pages are revalidated with the server on every visit, so a release shows at once. */
async function networkFirst(req, isPage, isRoot) {
  try {
    let r = isPage ? await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : await fetch(req);
    /* A folder address without its slash comes back redirected, which a page load
       may not use. Hand those to the browser as they are. */
    if (isPage && r.redirected) return fetch(req);
    if (isPage && r.ok) put(new Request(req.url), r);
    else if (!isPage) put(req, r);
    return r;
  } catch (err) {
    const hit = await fromCache(isPage ? new Request(req.url) : req);
    if (hit) return hit;
    if (isRoot) {
      const shell = (await caches.match('./')) || (await caches.match('index.html', { ignoreSearch: true }));
      if (shell) return shell;
    }
    return OFFLINE();
  }
}

async function cacheFirst(req) {
  const hit = await caches.match(req);
  const net = fetch(req).then((r) => { put(req, r); return r; });
  if (hit) { net.catch(() => null); return hit; }
  try { return await net; } catch (err) { return (await caches.match(req, { ignoreSearch: true })) || OFFLINE(); }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const k = kind(url, req);
  if (!k) return;
  if (k === 'page') {
    const root = req.mode === 'navigate' && (rel(url) === '' || rel(url) === 'index.html');
    e.respondWith(networkFirst(req, true, root));
  } else if (k === 'data') {
    e.respondWith(networkFirst(req, false, false));
  } else {
    e.respondWith(cacheFirst(req));
  }
});

/* The page sends the files it loaded before this worker took control
   (the first visit), so they are kept as well. */
self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.type !== 'keep' || !Array.isArray(d.urls)) return;
  e.waitUntil(caches.open(V).then((c) => Promise.all(d.urls.slice(0, 400).map((u) => {
    let url;
    try { url = new URL(u); } catch (err) { return null; }
    if (!kind(url, { mode: 'no-cors' })) return null;
    return c.match(url.href).then((hit) => hit || fetch(url.href).then((r) => { if (r.ok) return c.put(url.href, r); return null; }).catch(() => null));
  }))));
});
