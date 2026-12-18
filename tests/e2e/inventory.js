'use strict';
/* Inventory test. One check per row of the feature inventory in STEP0.md:
 * the feature must be reachable from the main menu in at most 2 clicks (from
 * a fresh start page, typing in the search box and zooming the map do not
 * count as clicks) and must visibly render.
 *
 * Written against the shared contract (COMMON.md). Rows for features the
 * current code hides or removed are expected to fail until Phase 1 merges. */
const S = require('../lib/site');

const inv = (name, row, run, extra) => ({ name: 'inv.' + name, group: 'inventory', row, maxClicks: 2, run, ...(extra || {}) });

/* -------------------------------------------------------------- helpers */
async function fromMenu(t, key) {
  await S.openMain(t);
  await t.click(await S.menuItem(t, key), 'menu ' + key);
}
async function onMap(t) {
  await fromMenu(t, 'map');
  await S.expectPanel(t, 'panel-java');
  await t.waitVisible('#jv-map canvas', 'Java map canvas not visible', 15000);
}
/* Click one cell dot that lies over a kecamatan, inside the visible canvas. */
async function clickACell(t) {
  await S.waitCells(t, 20000);
  await t.page.locator('#jv-map').scrollIntoViewIfNeeded();
  await t.waitFn(() => { const m = JavaMap.state.map; return m.getLayer('kec-fill') && m.isSourceLoaded('kec'); }, null, 'kecamatan layer (kec-fill) not loaded', 15000);
  const pt = await t.page.evaluate(() => {
    const m = JavaMap.state.map, cv = m.getCanvas(), W = cv.clientWidth, H = cv.clientHeight, r = cv.getBoundingClientRect();
    const ids = m.getStyle().layers.filter((l) => /^(dots-|light-dots)/.test(l.id)).map((l) => l.id);
    const fs = m.queryRenderedFeatures([[W * 0.2, H * 0.2], [W * 0.8, H * 0.8]], { layers: ids });
    for (const f of fs) {
      if (f.properties.p > 4) continue;
      const p = m.project(f.geometry.coordinates);
      /* Not under a place-name label or a control: the tap must reach the map. */
      if (document.elementFromPoint(r.left + p.x, r.top + p.y) !== cv) continue;
      if (m.queryRenderedFeatures([p.x, p.y], { layers: ['kec-fill'] }).length) return { x: r.left + p.x, y: r.top + p.y };
    }
    return null;
  });
  t.ok(pt, 'no clickable cell found in the middle of the map');
  await t.page.mouse.click(pt.x, pt.y);
  t.clicks += 1;
}
/* Open a pilot village from the header search: type, then one click. */
async function villageFromSearch(t) {
  await S.openMain(t);
  const input = t.page.locator('#find-input');
  await t.waitVisible(input, 'header search #find-input not visible');
  await input.fill(S.VILLAGE.name);
  const hit = t.page.locator('#find-list li[data-go]').filter({ hasText: S.VILLAGE.name }).first();
  await t.waitVisible(hit, 'search for "' + S.VILLAGE.name + '" lists no village hit (the 32 pilot villages must be searchable)', 8000);
  await Promise.all([t.page.waitForURL(/desa\//, { timeout: 10000 }).catch(() => {}), t.click(hit, 'search hit ' + S.VILLAGE.name)]);
  t.ok(/\/desa\/.*#desa\/32\.12\.30\.2007/.test(t.page.url()), 'village search hit did not open desa/#desa/' + S.VILLAGE.kode + ' (now at ' + t.page.url().replace(t.base, '/') + ')');
  await S.waitDesaReady(t);
  await t.waitVisible('#v-desa', 'village page (#v-desa) not visible', 10000);
}
async function desaHome(t) {
  await fromMenu(t, 'desa');
  await t.page.waitForLoadState('domcontentloaded');
  await t.page.waitForTimeout(800);
  t.ok(/\/desa\/(index\.html)?(#beranda)?$/.test(t.page.url()), 'Desa menu item ended at ' + t.page.url().replace(t.base, '/') + ', expected desa/ (no redirect)');
  await S.waitDesaReady(t);
  await t.waitVisible('#v-beranda', 'Desa home (#v-beranda) not visible', 8000);
}
async function linkOnDesaHome(t, hash, view) {
  await desaHome(t);
  const a = t.page.locator('a[href$="' + hash + '"]:visible').first();
  if (!(await a.count())) t.fail('no visible link to ' + hash + ' on Desa home');
  await t.click(a, 'link ' + hash);
  await t.waitVisible(view, view + ' not visible after following ' + hash, 8000);
}
async function nonEmpty(t, sel, what, ms) {
  await t.waitFn((s) => { const e = document.querySelector(s); return e && e.innerText.trim().length > 20; }, sel, what + ' (' + sel + ') stays empty', ms || 10000);
}

/* ------------------------------------------------------- main site rows */
module.exports = [
  inv('map', 'Java shortfall map, 5 bands, 28 tiles', async (t) => {
    await onMap(t);
    await S.waitCells(t, 20000);
    await nonEmpty(t, '#jv-legend', 'map legend');
  }),
  inv('basemap-switch', 'Basemap switch Satellite / Plain', async (t) => {
    await onMap(t);
    if (t.vp === 'mobile' && !(await t.page.locator('#jv-base-sat').isVisible())) {
      /* Hidden on phones by java/java.css (max-width 900px), already so on 17 Dec.
         The automatic fallback to Plain still works there (basemap.main). */
      t.warn('basemap buttons are hidden on phones (java/java.css, max-width 900px), as on 17 Dec');
      return;
    }
    await t.waitVisible('#jv-base-sat', 'Satellite button #jv-base-sat not visible');
    await t.click('#jv-base-none', 'Plain basemap');
    await t.waitFn(() => document.getElementById('jv-base-none').getAttribute('aria-pressed') === 'true', null, 'Plain basemap button not pressed after click');
  }),
  inv('roads', 'Road names over satellite', async (t) => {
    await onMap(t);
    await t.waitFn(() => { const m = JavaMap.state.map; return m && m.getStyle() && m.getStyle().layers.some((l) => /road/.test(l.id)); }, null, 'no road-name layer in the map style');
  }),
  inv('place-names', 'Place names, province / kabupaten / kecamatan', async (t) => {
    await onMap(t);
    await t.waitVisible('#jv-map .place', 'no place name labels (.place) on the map', 15000);
  }),
  inv('cell-card', 'Cell card: chance, rank, what drives it, next step, share, print', async (t) => {
    await onMap(t);
    await clickACell(t);
    await nonEmpty(t, '#jv-sel', 'cell card');
    await t.waitFn(() => /80 m/.test(document.getElementById('jv-sel').innerText), null, 'cell card shows no cell section (80 m)');
    await t.waitVisible('#jv-sel .advice', 'cell card has no next-step advice');
    await t.waitVisible('#jv-share-wa', 'cell card has no WhatsApp share button');
    await t.waitVisible('#jv-share-print', 'cell card has no print button');
  }),
  inv('select-area', 'Select area: rice ha, chance, places to check, WhatsApp, CSV, GeoJSON, GPX, print', async (t) => {
    await onMap(t);
    await S.waitCells(t, 20000);
    /* Zoom in on Indramayu first, as a user pinching in (not a click). */
    await t.page.evaluate(() => new Promise((res) => { const m = JavaMap.state.map; m.jumpTo({ center: [108.2, -6.5], zoom: 11 }); m.once('idle', () => res(true)); setTimeout(() => res(false), 8000); }));
    await t.page.locator('#jv-map').scrollIntoViewIfNeeded();
    await t.click('#jv-tool-area', 'Select area');
    const box = await t.page.locator('#jv-map').boundingBox();
    const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
    await t.page.mouse.move(cx - 60, cy - 60); await t.page.mouse.down();
    await t.page.mouse.move(cx, cy, { steps: 5 }); await t.page.mouse.move(cx + 60, cy + 60, { steps: 5 }); await t.page.mouse.up();
    await t.waitFn(() => JavaMap.state.area, null, 'dragging a box did not start an area selection', 5000);
    await t.waitVisible('#jv-area dl.kv', 'area card shows no figures after dragging a box', 40000);
    for (const k of ['wa', 'csv', 'geojson', 'gpx', 'print']) await t.waitVisible('#jv-area [data-exp="' + k + '"]', 'area card has no ' + k + ' export', 5000);
  }),
  inv('search', 'Search: district, kecamatan, village, street', async (t) => {
    await S.openMain(t);
    const input = await t.waitVisible('#find-input', 'header search #find-input not visible');
    await input.fill('Indramayu');
    await t.waitVisible('#find-list li[data-go]', 'search lists no hit for Indramayu', 8000);
  }),
  inv('districts', 'Districts table with chance columns', async (t) => {
    await fromMenu(t, 'districts');
    await S.expectPanel(t, 'panel-jdist');
    await t.waitFn(() => document.querySelectorAll('#jv-dist-table tbody tr').length > 10, null, 'districts table has no rows');
    await t.waitVisible('#jv-dist-table tbody tr', 'districts table rows not visible');
  }),
  inv('model', 'Model tab: Java test, regions, later check, importance', async (t) => {
    await fromMenu(t, 'model');
    await S.expectPanel(t, 'panel-jmodel');
    await t.waitFn(() => document.querySelectorAll('#jv-region-table tr').length > 3, null, 'region table empty');
    await t.waitFn(() => document.querySelectorAll('#jv-adds tbody tr').length > 0, null, 'Java test table (#jv-adds) empty');
    await nonEmpty(t, '#jv-imp', 'importance');
  }),
  inv('evidence', 'Evidence: labels and numbers, impact, cost, status rows', async (t) => {
    await fromMenu(t, 'evidence');
    await S.expectPanel(t, 'panel-jevid');
    for (const id of ['jv-method', 'jv-checks', 'jv-limits', 'jv-impact', 'jv-cost']) {
      await t.waitFn((i) => document.querySelectorAll('#' + i + ' tr').length > 0, id, 'Evidence table #' + id + ' has no rows');
    }
    const cost = await t.text('#jv-cost');
    t.ok(/US\$7\b/.test(cost), 'Evidence cost rows do not state US$7 per season');
    await t.waitVisible('#jv-pilot', 'Evidence lost its "First pilot, Indramayu 2023" button (#jv-pilot)');
  }),
  inv('before', 'First published version /before/', async (t) => {
    await fromMenu(t, 'evidence');
    const a = await t.waitVisible('#jv-before', 'Evidence has no link to the first version (#jv-before)');
    await Promise.all([t.page.waitForURL(/\/before\//, { timeout: 10000 }).catch(() => {}), t.click(a, 'First version')]);
    t.ok(/\/before\//.test(t.page.url()), 'first-version link did not open before/');
    await t.waitFn(() => document.body && document.body.innerText.trim().length > 100, null, 'before/ page is empty');
  }),
  inv('export-csv', 'Export CSV (header, shown while the Indramayu pilot is open)', async (t) => {
    /* The CSV is the pilot's field ranking, so the button shows in the pilot
       scope only (ui.css, body[data-scope="java"] hides it), as on 17 Dec. */
    await fromMenu(t, 'pilot');
    await t.waitVisible('#export-csv', 'Export CSV button (#export-csv) not visible in the header with the pilot open');
  }),
  inv('data-page', 'Data page', async (t) => {
    await S.openMain(t);
    const item = await S.menuItem(t, 'data');
    await Promise.all([t.page.waitForURL(/data\.html/, { timeout: 10000 }).catch(() => {}), t.click(item, 'menu data')]);
    t.ok(/data\.html/.test(t.page.url()), 'Data menu item did not open data.html');
    await t.waitVisible('h1', 'data.html has no heading');
  }),
  inv('header-controls', 'Notes on/off, EN/ID, light/dark', async (t) => {
    await S.openMain(t);
    for (const id of ['notes-toggle', 'lang-en', 'lang-id', 'theme-toggle']) await t.waitVisible('#' + id, '#' + id + ' not visible');
    const before = await t.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await t.click('#theme-toggle', 'theme');
    const after = await t.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    t.ok(before !== after, 'light/dark toggle did not change data-theme');
  }, { maxClicks: 1 }),
  inv('my-field', 'My field (Sawah saya), Java-wide', async (t) => {
    await fromMenu(t, 'field');
    await S.expectPanel(t, 'panel-jfield');
    await t.waitVisible('#sw-body h1', 'My field heading not visible');
    await t.waitVisible('#sw-gps', 'Use my location button not visible');
    await t.waitVisible('#sw-mapbtn', 'Pick on the map button not visible');
  }),
  inv('ask', 'Tanya TailGuard, 5 fixed questions (inside My field)', async (t) => {
    /* A returning farmer: the field was saved on an earlier visit. */
    await t.page.addInitScript(() => { try { localStorage.setItem('tgd-sawah', JSON.stringify({ lat: -6.49993, lon: 108.20662, saved: '2026-12-01T00:00:00Z' })); } catch (e) { /* */ } });
    await fromMenu(t, 'field');
    await t.waitVisible('#sw-card .sw-ask summary, #sw-card details summary', 'Ask TailGuard (Tanya TailGuard) not shown on the field card', 15000);
    await t.click(t.page.locator('#sw-card .sw-ask summary, #sw-card details summary').first(), 'open Ask');
    t.ok(await t.page.locator('#sw-card [data-q]:visible').count() >= 5, 'fewer than 5 questions in Ask TailGuard');
  }),
  inv('user-test', 'User test form (Uji pengguna), inside My field', async (t) => {
    await fromMenu(t, 'field');
    await t.waitVisible('.sw-uji summary', 'user test form (Uji pengguna) not shown in My field');
    t.ok(await t.page.locator('#sw-uji').count() === 1, 'user test form #sw-uji missing');
  }),
  inv('sealed-2027', 'Sealed 2027 forecast files', async (t) => {
    for (const f of ['docs/seal-2027/SEAL.txt', 'docs/seal-2027/PROTOCOL.md']) {
      const r = await t.page.request.get(t.url(f));
      t.ok(r.status() === 200, f + ' returns ' + r.status());
    }
    await fromMenu(t, 'evidence');
    await t.waitFn(() => /2027/.test(document.getElementById('panel-jevid').innerText), null, 'Evidence does not mention the sealed 2027 forecast');
  }),

  /* ------------------------------------------------- Indramayu pilot rows */
  ...S.PILOT_SUBS.map((s) => inv('pilot.' + s.sub, 'Indramayu pilot (2023), ' + s.sub + ' sub-tab', async (t) => {
    await fromMenu(t, 'pilot');
    await t.waitVisible('#subtabs', 'pilot sub-tab row (#subtabs) not visible after opening the pilot');
    const n = await t.page.locator('#subtabs button[data-panel]:visible').count();
    t.ok(n === 7, 'pilot shows ' + n + ' sub-tabs, expected 7');
    if (s.sub !== 'map') await t.click('#subtabs [data-panel="' + s.panel + '"]', 'sub-tab ' + s.sub);
    await S.expectPanel(t, s.panel, 'pilot ' + s.sub);
    await t.waitVisible('#' + s.panel + ' h2', 'pilot ' + s.sub + ' panel heading not visible');
    if (s.sub === 'map') await t.waitVisible('#map canvas', 'pilot field map canvas not visible', 15000);
    else if (s.sub === 'book') await t.waitFn(() => document.querySelector('#book-chart canvas, #book-chart svg, #book-chart .u-wrap, #book-chart .empty'), null, 'planting dates chart empty', 15000);
    else await nonEmpty(t, s.body, 'pilot ' + s.sub + ' body', 15000);
  })),

  /* ------------------------------------------------------------ Desa rows */
  inv('desa.home', 'Desa home, village search and pick (32 pilot villages)', async (t) => {
    await desaHome(t);
    await t.waitVisible('#v-beranda input[type="search"]', 'Desa home has no village search box');
    await t.waitFn(() => document.querySelectorAll('#results [data-kode]').length >= 5, null, 'Desa home lists no villages');
  }),
  inv('desa.ranking', 'Village ranking list', async (t) => {
    await desaHome(t);
    await t.waitVisible('#results [data-kode]', 'village ranking list not visible');
  }),
  inv('desa.elnino', 'El Niño / ONI status', async (t) => {
    await desaHome(t);
    await t.waitVisible('#oni', 'El Niño status (#oni) not shown on Desa home');
    await nonEmpty(t, '#oni', 'El Niño status');
  }),
  inv('desa.village', 'Village page from Desa home: visit-first list, field map', async (t) => {
    await desaHome(t);
    await t.click(t.page.locator('#results [data-kode]').first(), 'first village');
    await t.waitVisible('#v-desa', 'village page (#v-desa) not visible', 8000);
    await t.waitVisible('#sub-visit [data-field]', 'visit-first list has no fields');
    await t.waitVisible('#v-desa .map canvas, #v-desa canvas', 'village field map not drawn', 15000);
  }),
  inv('desa.search', 'Header search opens the village page', async (t) => {
    await villageFromSearch(t);
    await t.waitVisible('#sub-visit [data-field]', 'visit-first list has no fields');
  }),
  inv('desa.planting', 'Planting progress from Sentinel-1 radar', async (t) => {
    await villageFromSearch(t);
    await t.click('#v-desa [data-sub="plant"]', 'planting progress tab');
    await t.waitVisible('#sub-plant .bar, #sub-plant .card', 'planting progress shows nothing');
    await nonEmpty(t, '#sub-plant', 'planting progress');
  }),
  inv('desa.bmkg', 'BMKG 3-day forecast per village', async (t) => {
    await villageFromSearch(t);
    await t.click('#v-desa [data-sub="wx"]', 'BMKG weather tab');
    await t.waitFn(() => document.querySelectorAll('#sub-wx .wx .card').length >= 2, null, 'BMKG forecast shows no day cards', 10000);
  }),
  inv('desa.share', 'Share to WhatsApp, printable map', async (t) => {
    await villageFromSearch(t);
    await t.click('#v-desa [data-sub="share"]', 'share tab');
    await t.waitVisible('#sub-share a[href^="https://wa.me/"]', 'no WhatsApp link on the village page');
    await t.waitVisible('#sub-share #s-print, #sub-share button:has-text("Print"), #sub-share button:has-text("Cetak")', 'no print button on the village page');
  }),
  inv('desa.lahan', 'Field page (Lahan)', async (t) => {
    await villageFromSearch(t);
    await t.click(t.page.locator('#sub-visit [data-field]').first(), 'first field');
    await t.waitVisible('#v-lahan', 'field page (#v-lahan) not visible');
    await nonEmpty(t, '#f-body', 'field page');
  }),
  inv('desa.cek', 'Field check (Cek lapangan)', async (t) => {
    await linkOnDesaHome(t, '#cek', '#v-cek');
    await t.waitVisible('#c-new', 'field check has no "new record" button');
  }),
  inv('desa.cek-direct', 'Field check at desa/#cek (old links)', async (t) => {
    await t.goto('desa/#cek');
    await S.waitDesaReady(t);
    await t.waitVisible('#v-cek', 'desa/#cek does not show the field check');
    await t.waitVisible('#c-new', 'field check has no "new record" button');
  }, { maxClicks: 0 }),
  inv('desa.metode', 'Metode (About)', async (t) => {
    await linkOnDesaHome(t, '#tentang', '#v-tentang');
    await nonEmpty(t, '#about', 'Metode page');
  }),
  inv('desa.jawa', 'Java test card and Tasikmalaya 2026 view', async (t) => {
    await linkOnDesaHome(t, '#jawa', '#v-jawa');
    await nonEmpty(t, '#j-body', 'Java test view');
  }),
  inv('desa.sawah-route', 'desa/#sawah online opens My field on the main site', async (t) => {
    await t.goto('desa/#sawah');
    await t.page.waitForURL(/#field$/, { timeout: 10000 }).catch(() => {});
    t.ok(/\/#field$/.test(t.page.url()) && !/\/desa\//.test(t.page.url()), 'desa/#sawah ended at ' + t.page.url().replace(t.base, '/') + ', expected ../#field');
    await S.expectPanel(t, 'panel-jfield');
  }, { maxClicks: 0 }),
  inv('desa.nilai', 'Blinded rating tool desa/nilai/', async (t) => {
    const r = await t.goto('desa/nilai/');
    t.ok(r && r.status() === 200, 'desa/nilai/ returns ' + (r && r.status()));
    await t.waitVisible('h1', 'desa/nilai/ has no heading');
  }, { maxClicks: 0 }),
  inv('labelcheck', 'Label check tool labelcheck/', async (t) => {
    const r = await t.goto('labelcheck/');
    t.ok(r && r.status() === 200, 'labelcheck/ returns ' + (r && r.status()));
    await t.waitVisible('h1', 'labelcheck/ has no heading');
  }, { maxClicks: 0 }),
];
