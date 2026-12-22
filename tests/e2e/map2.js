'use strict';
/* Batch 2 map features (java/java.js, js/level.js):
 *   map2.cutoff.*     the 1 June / 30 June switch (shared contract A)
 *   map2.box-popup    the "why" popup on a Select area box
 *   map2.first-view   Rank first, season line, legend and Districts limits
 *   map2.area-panel   highest-fifth rows, order of places and CSV of a box
 *   map2.report.*     "Full report" from the box and the cell card (contract C, TGReport)
 *   map2.village.*    any Java village in the header search (contract D)
 *
 * The tests read what the served data offers and check the matching case: with
 * 1 June cell files the map must open on 1 June; without them it must show
 * 30 June with the "not published yet" line and a 1 June button that says so.
 * TGReport is stubbed in the page so the button and the context it gets can
 * be checked without js/report.js. */
const S = require('../lib/site');

const BAD_TEXT = /[:;\u2014]/;

/* Served data: which 2026 tiles have a 1 June file. */
async function served(t) {
  const r = await t.page.request.get(t.url('java/data/cells/index.json'));
  const idx = await r.json();
  const keys = Object.keys(idx.files);
  const t26 = keys.filter((k) => /^[0-9A-Z]+_2026$/.test(k)).map((k) => k.split('_')[0]);
  const with0601 = t26.filter((tile) => idx.files[tile + '_2026_0601']);
  return { idx, has0601: keys.some((k) => /_0601$/.test(k)), with0601, without0601: t26.filter((x) => !with0601.includes(x)) };
}

/* Record every tg-cutoff event, and stub the shared report. */
async function instrument(t, opts) {
  await t.page.addInitScript((o) => {
    window.__cutEvents = [];
    window.addEventListener('tg-cutoff', (e) => window.__cutEvents.push(e.detail));
    if (o && o.cut) { try { localStorage.setItem('tg-cutoff', o.cut); } catch (e) { /* */ } }
    if (o && o.report) {
      /* The page loads the real js/report.js too. The stub stays in place
         (the page's own assignment is kept aside), so the context passed can
         be read back. */
      const stub = {
        open(container, ctx) { window.__rep = ctx; window.__repIn = !!(container && container.nodeType === 1); container.innerHTML = '<p id="qa-report">report stub</p>'; },
        close() { window.__repClosed = (window.__repClosed || 0) + 1; },
      };
      Object.defineProperty(window, 'TGReport', { configurable: true, get() { return stub; }, set(v) { window.__realTGReport = v; } });
    }
  }, opts || {});
}

async function openMap(t) {
  await S.openMain(t, '#map');
  await S.expectPanel(t, 'panel-java');
  await t.waitVisible('#jv-map canvas', 'Java map canvas not visible', 15000);
  await S.waitCells(t, 20000);
}

const word = (lang, c) => (lang === 'id' ? { '0601': '1 Juni', '0630': '30 Juni' } : { '0601': '1 June', '0630': '30 June' })[c];

async function jump(t, center, zoom) {
  await t.page.evaluate((a) => new Promise((res) => {
    const m = JavaMap.state.map; m.jumpTo({ center: a.c, zoom: a.z });
    m.once('idle', () => res(true)); setTimeout(() => res(false), 9000);
  }), { c: center, z: zoom });
}

/* Drag a box in the middle of the map, as the inventory test does. */
async function dragBox(t, half) {
  const h = half || 60;
  await t.page.locator('#jv-map').scrollIntoViewIfNeeded();
  await t.click('#jv-tool-area', 'Select area');
  const box = await t.page.locator('#jv-map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await t.page.mouse.move(cx - h, cy - h); await t.page.mouse.down();
  await t.page.mouse.move(cx, cy, { steps: 5 }); await t.page.mouse.move(cx + h, cy + h, { steps: 5 }); await t.page.mouse.up();
  await t.waitFn(() => JavaMap.state.area && JavaMap.state.area.state === 'done', null, 'the box was not counted', 40000);
}

/* Click one scored cell near the middle of the map. */
async function clickCell(t) {
  await t.page.locator('#jv-map').scrollIntoViewIfNeeded();
  await t.waitFn(() => { const m = JavaMap.state.map; return m.getLayer('kec-fill') && m.isSourceLoaded('kec'); }, null, 'kecamatan layer not loaded', 15000);
  const pt = await t.page.evaluate(() => {
    const m = JavaMap.state.map, cv = m.getCanvas(), W = cv.clientWidth, H = cv.clientHeight, r = cv.getBoundingClientRect();
    const ids = m.getStyle().layers.filter((l) => /^dots-/.test(l.id) && l.id !== 'dots-overview').map((l) => l.id);
    const fs = m.queryRenderedFeatures([[W * 0.25, H * 0.25], [W * 0.75, H * 0.75]], { layers: ids });
    for (const f of fs) {
      if (f.properties.p > 4) continue;
      const p = m.project(f.geometry.coordinates);
      if (document.elementFromPoint(r.left + p.x, r.top + p.y) !== cv) continue;
      if (m.queryRenderedFeatures([p.x, p.y], { layers: ['kec-fill'] }).length) return { x: r.left + p.x, y: r.top + p.y, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] };
    }
    return null;
  });
  t.ok(pt, 'no clickable 80 m cell near the middle of the map');
  await t.page.mouse.click(pt.x, pt.y);
  await t.waitFn(() => /80 m/.test(document.getElementById('jv-sel').innerText), null, 'the cell card did not open', 8000);
  return pt;
}

/* Visible text of an element, for the text rule. */
async function visible(t, sel) {
  return t.page.evaluate((s) => { const e = document.querySelector(s); return e ? e.innerText : ''; }, sel);
}

/* A village to search for: one outside the 32 pilot villages, with scored rice
 * cells, when the Java village list (contract D) is served, else the pilot
 * village. Its position comes from its kabupaten file or desa/data/wilayah.json. */
async function javaVillage(t) {
  const get = async (p) => { const r = await t.page.request.get(t.url(p)); return r.status() === 200 ? r.json() : null; };
  const idx = await get('desa/data/villages/index.json');
  const rows = idx && (Array.isArray(idx) ? idx : idx.d || idx.villages || idx.rows || null);
  if (rows && rows.length) {
    const f = idx.fields || (Array.isArray(rows[0]) && rows[0].length === 3 ? ['kode', 'nama', 'flags'] : ['kode', 'nama', 'kec', 'kab', 'lat', 'lon']);
    const all = rows.map((x) => (Array.isArray(x) ? Object.fromEntries(f.map((k, i) => [k, x[i]])) : x));
    const ok = (x) => x.kode && !(x.flags & 2) && (x.nama || '').length > 6 && all.filter((y) => y.nama === x.nama).length === 1;
    const pick = all.find((x) => ok(x) && /^32\.12\./.test(x.kode) && (x.flags & 1)) || all.find((x) => ok(x) && (x.flags & 1)) || all.find(ok);
    if (pick) {
      let at = typeof pick.lat === 'number' ? [pick.lat, pick.lon] : null;
      if (!at) {
        const kab = await get('desa/data/villages/' + pick.kode.slice(0, 5) + '.json');
        const d = kab && (kab.d || kab.villages || []).find((x) => x.kode === pick.kode);
        if (d) at = [d.lat, d.lon];
      }
      t.note('Java village list served, checking ' + pick.nama + ' ' + pick.kode);
      return { kode: pick.kode, name: pick.nama, at };
    }
  }
  t.note('desa/data/villages/index.json not served, checking the pilot fallback');
  const w = await get('desa/data/wilayah.json');
  const p = (w || []).find((x) => x.kode === S.VILLAGE.kode);
  return { kode: S.VILLAGE.kode, name: S.VILLAGE.name, at: p ? [p.lat, p.lng !== undefined ? p.lng : p.lon] : null };
}

module.exports = [
  {
    name: 'map2.cutoff.default', group: 'map2', row: 'Map opens on the 1 June version (30 June with a clear line while no 1 June file is published)',
    async run(t) {
      const d = await served(t);
      await instrument(t);
      await openMap(t);
      const st = await t.page.evaluate(() => ({ c: JavaMap.cutoff(), state: JavaMap.state.cutoff, ev: window.__cutEvents,
        b1: document.getElementById('jv-cut-0601') && [document.getElementById('jv-cut-0601').getAttribute('aria-pressed'), document.getElementById('jv-cut-0601').getAttribute('aria-disabled'), document.getElementById('jv-cut-0601').textContent],
        b2: document.getElementById('jv-cut-0630') && [document.getElementById('jv-cut-0630').getAttribute('aria-pressed'), document.getElementById('jv-cut-0630').textContent],
        note: (document.getElementById('jv-cut-note') || {}).innerText || '', legend: document.getElementById('jv-legend').innerText,
        head: (document.querySelector('#jv-headline tr.on') || {}).innerText || '' }));
      t.ok(st.b1 && st.b2, 'no 1 June / 30 June switch (#jv-cut-0601, #jv-cut-0630) in the map toolbar');
      t.ok(st.b1[2] === word(t.lang, '0601') && st.b2[1] === word(t.lang, '0630'), 'switch labels are ' + st.b1[2] + ' / ' + st.b2[1]);
      t.ok(st.state === '0601', 'JavaMap.state.cutoff is ' + st.state + ' on a first visit, expected 0601');
      t.ok(st.ev.length >= 1 && st.ev[0].cutoff === '0601', 'no tg-cutoff event after the data loaded: ' + JSON.stringify(st.ev));
      const shown = d.has0601 ? '0601' : '0630';
      t.ok(st.c.shown === shown, 'shown version is ' + st.c.shown + ', expected ' + shown + (d.has0601 ? '' : ' (no 1 June files served)'));
      t.ok(st.b1[0] === String(shown === '0601') && st.b2[0] === String(shown === '0630'), 'switch pressed state does not match the version shown: ' + JSON.stringify([st.b1, st.b2]));
      t.ok(st.note.includes(word(t.lang, shown)), 'the note over the map does not name the version shown: ' + st.note);
      t.ok(st.legend.includes(word(t.lang, shown)), 'the legend does not name the version shown');
      t.ok(st.head.includes(t.lang === 'id' ? 'Di peta' : 'On the map') && st.head.includes(word(t.lang, shown)), 'the model-vs-rule table does not mark the version on the map: ' + st.head);
      if (!d.has0601) {
        t.ok(st.b1[1] === 'true', '1 June button is not marked unavailable while no 1 June file is served');
        t.ok(/(not published|belum terbit)/.test(st.note), 'no "not published yet" line over the map: ' + st.note);
        t.note('no 1 June files served: checked the 30 June fallback');
      } else t.note(d.with0601.length + ' of ' + (d.with0601.length + d.without0601.length) + ' tiles have 1 June files');
      if (t.vp === 'desktop') t.ok((await t.text('#jv-map-src')).includes(word(t.lang, shown)), 'map header source does not say data to ' + word(t.lang, shown));
      t.ok(!BAD_TEXT.test(st.note + st.legend), 'colon, semicolon or em dash in the version note or legend');
    },
  },
  {
    name: 'map2.cutoff.switch', group: 'map2', row: '30 June switch: map, legend, card, check table and Districts follow; kept on reload and in the link',
    async run(t) {
      const d = await served(t);
      await instrument(t);
      await openMap(t);
      await t.click('#jv-cut-0630', '30 June');
      await t.waitFn(() => JavaMap.cutoff().shown === '0630' && document.getElementById('jv-cut-0630').getAttribute('aria-pressed') === 'true', null, '30 June did not switch on', 8000);
      const a = await t.page.evaluate(() => ({ store: localStorage.getItem('tg-cutoff'), url: location.href, ev: window.__cutEvents.map((e) => e.cutoff), legend: document.getElementById('jv-legend').innerText, hit: document.querySelector('#jv-hit').previousElementSibling.previousElementSibling.innerText }));
      t.ok(a.store === '0630', 'choice not kept in localStorage tg-cutoff (' + a.store + ')');
      t.ok(/[?&]cut=0630/.test(a.url), 'address has no ?cut=0630: ' + a.url);
      t.ok(a.ev.includes('0630'), 'no tg-cutoff event with cutoff 0630');
      t.ok(a.legend.includes(word(t.lang, '0630')), 'legend does not say 30 June after the switch');
      t.ok(a.hit.includes(word(t.lang, '0630')), 'chance-vs-seen heading does not name the 30 June version: ' + a.hit);
      /* Cell card names its version. */
      await jump(t, [108.2, -6.5], 12.5);
      await S.waitCells(t, 15000);
      await clickCell(t);
      const card = await visible(t, '#jv-sel');
      t.ok(card.includes(t.lang === 'id' ? 'Versi' : 'Version') && card.includes(word(t.lang, '0630')), 'cell card does not name the 30 June version');
      /* Districts tab follows. */
      await t.page.evaluate(() => { location.hash = '#districts'; });
      await S.expectPanel(t, 'panel-jdist');
      t.ok((await t.page.locator('#jv-dcut-0630').getAttribute('aria-pressed')) === 'true', 'Districts switch does not show 30 June');
      t.ok((await visible(t, '#panel-jdist .ph')).includes(word(t.lang, '0630')), 'Districts header does not name the 30 June version');
      /* A later visit without the link parameter keeps it (localStorage). */
      await t.goto('./#map');
      await t.waitFn(() => window.JavaMap && JavaMap.state.data && JavaMap.state.index, null, 'the second visit did not load', 20000);
      t.ok((await t.page.evaluate(() => JavaMap.cutoff().shown)) === '0630', '30 June not kept on the next visit');
      if (d.has0601) {
        /* A link with ?cut=0601 opens 1 June whatever was kept. */
        await t.goto('./?cut=0601#map');
        await t.waitFn(() => window.JavaMap && JavaMap.state.index && JavaMap.cutoff().shown === '0601', null, '?cut=0601 did not open the 1 June version', 20000);
        await t.click('#jv-cut-0601', '1 June');
        t.ok((await t.page.evaluate(() => localStorage.getItem('tg-cutoff'))) === '0601', '1 June choice not kept');
      } else {
        await t.page.locator('#jv-map').scrollIntoViewIfNeeded();
        /* aria-disabled, so Playwright's own click would wait for it to be enabled. */
        await t.page.locator('#jv-cut-0601').click({ force: true });
        t.clicks += 1;
        await t.waitVisible('#jv-maphint', 'pressing the unavailable 1 June button says nothing', 4000);
        t.ok((await t.page.evaluate(() => JavaMap.cutoff().shown)) === '0630', '1 June switched on without 1 June files');
      }
    },
  },
  {
    name: 'map2.cutoff.fallback', group: 'map2', row: 'A region without a 1 June file shows its 30 June cells with a visible line, never a blank map',
    async run(t) {
      const d = await served(t);
      if (!d.has0601) t.skip('no 1 June files served, the whole map is the 30 June fallback (map2.cutoff.default)');
      if (!d.without0601.length) t.skip('every 2026 tile has a 1 June file, no per-tile fallback to check');
      const tile = d.without0601.sort((x, y) => d.idx.files[y + '_2026'].n - d.idx.files[x + '_2026'].n)[0];
      const bb = d.idx.files[tile + '_2026'].bbox;
      await instrument(t);
      await openMap(t);
      await jump(t, [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], 11);
      await t.waitFn((k) => JavaMap.state.detail[k] === 'ready', tile + '_2026', 'the 30 June cells of ' + tile + ' were not drawn', 20000);
      const n = await S.renderedCells(t.page);
      t.ok(n > 0, 'no cells drawn where the 1 June file is missing');
      const note = await t.text('#jv-cut-note');
      t.ok(/(30 June version is shown there|versi 30 Juni yang ditampilkan)/.test(note), 'no fallback line over the map for ' + tile + ': ' + note);
      t.note('fallback tile ' + tile);
    },
  },
  {
    name: 'map2.box-popup', group: 'map2', row: 'Select area box: popup with chance, level, reasons, Places to check; Esc and close',
    async run(t) {
      await instrument(t);
      await openMap(t);
      await jump(t, [108.2, -6.5], 11);
      await dragBox(t);
      await t.waitVisible('#jv-boxpop', 'no popup on the box after counting', 8000);
      const txt = await visible(t, '#jv-boxpop');
      t.ok(new RegExp(t.lang === 'id' ? 'dari 100' : 'in 100').test(txt), 'popup gives no chance in 100: ' + txt.slice(0, 200));
      const levels = t.lang === 'id' ? ['Perlu dicek bersama PPL', 'Perlu dipantau', 'Rendah'] : ['Worth checking with your PPL', 'Worth watching', 'Low'];
      t.ok(levels.some((l) => txt.includes(l)), 'popup has no level word from TGLevel');
      t.ok(txt.includes(t.lang === 'id' ? 'Versi' : 'version'), 'popup does not name the version');
      const reasons = await t.page.locator('#jv-boxpop .bp-why li').count();
      if (reasons) t.ok(new RegExp(t.lang === 'id' ? '% sel' : '% of cells').test(txt), 'reasons are not given as a share of cells');
      else t.warn('no reason lines in the popup (no .why file for this box?)');
      t.ok(!BAD_TEXT.test(txt.replace(/\d+[.,]\d+/g, '')), 'colon, semicolon or em dash in the popup: ' + txt);
      const hasRep = await t.page.evaluate(() => !!window.TGReport);
      const btn = await t.page.locator('#jv-boxpop [data-bp="report"]').count();
      t.ok(hasRep ? btn > 0 : !btn, hasRep ? 'no Full report button although js/report.js is loaded' : 'Full report button shown without window.TGReport');
      /* On screen: inside the map on a desktop, inside the viewport on a phone. */
      const fit = await t.page.evaluate(() => {
        const p = document.getElementById('jv-boxpop').getBoundingClientRect(), m = document.getElementById('jv-map').getBoundingClientRect();
        return { p: [p.left, p.top, p.right, p.bottom], m: [m.left, m.top, m.right, m.bottom], vw: innerWidth };
      });
      t.ok(fit.p[0] >= fit.m[0] - 1 && fit.p[2] <= fit.m[2] + 1 && fit.p[2] <= fit.vw, 'popup sticks out of the map sideways ' + JSON.stringify(fit));
      t.ok(fit.p[1] >= fit.m[1] - 1, 'popup sticks out above the map ' + JSON.stringify(fit));
      /* Places to check scrolls to the list in the side card. */
      await t.click('#jv-boxpop [data-bp="places"]', 'Places to check');
      await t.waitFn(() => document.activeElement && document.activeElement.id === 'jv-scout-h', null, 'Places to check did not move to the list', 4000);
      /* Esc closes it, a new box opens it, the close button and Clear close it. */
      await t.page.keyboard.press('Escape');
      await t.waitFn(() => !document.querySelector('#jv-boxpop') || !document.querySelector('#jv-boxpop').offsetParent, null, 'Esc did not close the popup', 3000);
      await jump(t, [108.25, -6.45], 11);
      await dragBox(t, 50);
      await t.waitVisible('#jv-boxpop', 'no popup on the second box', 8000);
      await t.click('#jv-boxpop [data-bp="close"]', 'close');
      await t.waitFn(() => !document.querySelector('#jv-boxpop') || !document.querySelector('#jv-boxpop').offsetParent, null, 'close button did not close the popup', 3000);
      t.ok(await t.page.locator('#jv-area dl.kv').count() > 0, 'the side card under Selected area is gone');
    },
  },
  {
    name: 'map2.first-view', group: 'map2', row: 'Map opens on Rank, says the season is over and gives the share the highest fifth held; Chance and Districts carry their limits',
    async run(t) {
      await instrument(t);
      await openMap(t);
      const id = t.lang === 'id';
      t.ok((await t.page.getAttribute('#jv-mode-rank', 'aria-pressed')) === 'true' && (await t.page.getAttribute('#jv-mode-chance', 'aria-pressed')) === 'false', 'the map does not open on Rank');
      const over = Date.now() >= Date.UTC(2026, 11, 1);
      const line = async () => t.page.evaluate(() => { const e = document.getElementById('jv-season'); return e && !e.hidden && e.offsetParent ? e.innerText : ''; });
      if (over) {
        t.ok((id ? /Musim 2026 sudah selesai.*hasil lampau.*1 Juni 2026/ : /2026 season is over.*past results.*1 June 2026/).test(await line()), 'no season line over the map: ' + await line());
        await t.click('#jv-cut-0630', '30 June');
        await t.waitFn((w) => document.getElementById('jv-season').innerText.includes(w), word(t.lang, '0630') + ' 2026', 'the season line does not follow the version', 10000);
        await t.click('#jv-mode-outcome', 'Observed outcome');
        t.ok((id ? /terlihat satelit/ : /satellite saw/).test(await line()), 'the season line does not follow Observed outcome: ' + await line());
        await t.click('#jv-cut-0601', '1 June'); await t.click('#jv-mode-rank', 'Rank');
      } else t.ok(!(await line()), 'the season line shows before the season is over');
      /* The share is read again from the district table, not from the page. */
      const K = (await (await t.page.request.get(t.url('java/data/districts_0601.json'))).json()).years['2026'].kab, v = Object.values(K);
      const sum = (i) => v.reduce((x, r) => x + r[i], 0), held = Math.round(100 * sum(3) / sum(2)) + '%';
      await t.waitFn((h) => document.getElementById('jv-legend').innerText.includes(h), held, 'the legend does not give ' + held + ' in the highest 20%', 10000);
      const leg = await visible(t, '#jv-legend'), normal = id ? /tahun normal/ : /normal year/;
      t.ok(normal.test(leg), 'the legend does not say the chance is lower in a normal year');
      await t.click('#jv-mode-chance', 'Chance');
      const leg2 = await visible(t, '#jv-legend');
      t.ok(normal.test(leg2) && (id ? /Rata-rata Jawa/ : /Java average/).test(leg2), 'the chance legend lacks the Java average or the normal-year line: ' + leg2);
      t.ok(!BAD_TEXT.test(leg + leg2), 'colon, semicolon or em dash in the legend');
      /* Districts: how far the expected shortfall was off, counted here again. */
      const big = v.filter((r) => r[0] * 0.64 >= 1000), off = (f) => big.filter((r) => r[4] > f * r[2] || r[2] > f * r[4]).length;
      const acc = await t.page.evaluate(() => document.getElementById('jv-dist-acc').textContent);
      for (const n of [off(2), big.length, off(5)]) t.ok(new RegExp('\\b' + n + '\\b').test(acc), 'the Districts line does not give ' + n + ': ' + acc);
      t.ok(!BAD_TEXT.test(acc), 'colon, semicolon or em dash in the Districts line');
    },
  },
  {
    name: 'map2.area-panel', group: 'map2', row: 'Selected area: highest-fifth rows match the cell file, too-few state, order of places, CSV columns',
    async run(t) {
      const id = t.lang === 'id';
      await instrument(t);
      await openMap(t);
      await jump(t, [110.92, -7.08], 11.5);
      await dragBox(t);
      const r = await t.page.evaluate(() => { const a = JavaMap.state.area; return { box: [a.w, a.s, a.e, a.n], res: a.res['2026'], pts: a.pts, cut: a.cut }; });
      /* Count the box again from the published files. */
      const idx = await (await t.page.request.get(t.url('java/data/cells/index.json'))).json();
      const c = { n: 0, short: 0, ntop: 0, stop: 0 };
      for (const k of Object.keys(idx.files).filter((x) => /_2026_0601$/.test(x))) {
        const m = idx.files[k], b = m.bbox;
        if (b[0] > r.box[2] || b[2] < r.box[0] || b[1] > r.box[3] || b[3] < r.box[1]) continue;
        const buf = await (await t.page.request.get(t.url('java/data/cells/' + k + '.bin'))).body();
        for (let i = 0; i < m.n; i++) {
          const lat = m.lat0 + buf.readUInt16LE(2 * i) * idx.step, lon = m.lon0 + buf.readUInt16LE(2 * (m.n + i)) * idx.step;
          if (lat < r.box[1] || lat > r.box[3] || lon < r.box[0] || lon > r.box[2]) continue;
          const code = buf[4 * m.n + i], s = (code >> 3) & 1, q4 = (code & 7) === 4;
          c.n++; c.short += s; if (q4) { c.ntop++; c.stop += s; }
        }
      }
      t.ok(c.n > 0 && ['n', 'short', 'ntop', 'stop'].every((k) => c[k] === r.res[k]), 'the box counts differ from the cell file ' + JSON.stringify([c, { n: r.res.n, short: r.res.short, ntop: r.res.ntop, stop: r.res.stop }]));
      const label = id ? 'Kekurangan di dalam seperlima tertinggi 2026' : 'Shortfalls inside the highest fifth 2026';
      const row = () => t.page.evaluate((l) => { const d = [...document.querySelectorAll('#jv-area dt')].find((x) => x.textContent === l); return d ? d.nextElementSibling.textContent : null; }, label);
      t.ok(c.short >= 20 && (await row() || '').startsWith(Math.round(100 * c.stop / c.short) + '%'), 'the highest-fifth row says ' + await row() + ' for ' + c.stop + ' of ' + c.short);
      /* Highest rank fifth first, then highest chance. */
      const ok = r.pts.every((p, i) => !i || r.pts[i - 1].q > p.q || (r.pts[i - 1].q === p.q && r.pts[i - 1].band >= p.band));
      t.ok(r.pts.length > 1 && ok, 'the places are not in order ' + JSON.stringify(r.pts.map((p) => [p.q, p.band])));
      const [dl] = await Promise.all([t.page.waitForEvent('download', { timeout: 10000 }), t.click('#jv-area [data-exp="csv"]', 'CSV')]);
      const csv = require('fs').readFileSync(await dl.path(), 'utf8').trim().split('\n').map((x) => x.match(/("([^"]|"")*"|[^,]*)(,|$)/g).slice(0, x.endsWith(',') ? undefined : -1).length);
      t.ok(csv.length === r.pts.length + 1 && csv.every((n) => n === csv[0]), 'the CSV rows do not have as many values as the header ' + csv);
      /* A box with few shortfall cells gives the count, not a share. */
      await t.page.evaluate(() => { JavaMap.state.area.res['2026'].short = 3; JavaMap.refresh(); });
      t.ok((id ? /terlalu sedikit.*\(3\)/ : /Too few.*\(3\)/).test(await row() || ''), 'no too-few text for a box with 3 shortfall cells: ' + await row());
    },
  },
  {
    name: 'map2.report.box', group: 'map2', row: 'Full report from the box popup and the area card calls TGReport.open with the box (contract C)',
    async run(t) {
      await instrument(t, { report: true });
      await openMap(t);
      await jump(t, [108.2, -6.5], 11);
      await dragBox(t);
      await t.waitVisible('#jv-boxpop [data-bp="report"]', 'no Full report button in the popup with TGReport present', 8000);
      await t.click('#jv-boxpop [data-bp="report"]', 'Full report');
      await t.waitVisible('#jv-report #qa-report', 'the report panel did not open with the report inside', 5000);
      const c = await t.page.evaluate(() => ({ ctx: window.__rep, inEl: window.__repIn, a: JavaMap.state.area, shown: JavaMap.cutoff().shown }));
      const b = c.ctx.bbox;
      t.ok(c.inEl, 'TGReport.open got no container element');
      t.ok(c.ctx.kind === 'area' && Array.isArray(b) && b.length === 4 && b[0] < b[2] && b[1] < b[3], 'bad ctx ' + JSON.stringify(c.ctx));
      t.ok(Math.abs(b[0] - c.a.w) < 1e-9 && Math.abs(b[3] - c.a.n) < 1e-9, 'ctx bbox is not the box');
      t.ok(c.ctx.lang === t.lang && c.ctx.cutoff === c.shown && c.ctx.year === 2026 && Array.isArray(c.ctx.center) && c.ctx.name, 'ctx lang, cutoff, year, center or name wrong ' + JSON.stringify(c.ctx));
      await t.page.keyboard.press('Escape');
      await t.waitFn(() => document.getElementById('jv-report').hidden && window.__repClosed >= 1, null, 'Esc did not close the report and call TGReport.close', 3000);
      await t.waitVisible('#jv-area-report', 'no Full report button in the area card', 5000);
    },
  },
  {
    name: 'map2.report.cell', group: 'map2', row: 'Full report on the cell card covers about 3 km around the cell',
    async run(t) {
      await instrument(t, { report: true });
      await openMap(t);
      await jump(t, [108.2, -6.5], 12.5);
      await S.waitCells(t, 15000);
      const pt = await clickCell(t);
      await t.waitVisible('#jv-sel-report', 'no Full report button on the cell card', 5000);
      await t.click('#jv-sel-report', 'Full report');
      await t.waitFn(() => window.__rep, null, 'TGReport.open was not called', 5000);
      const c = await t.page.evaluate(() => window.__rep);
      const b = c.bbox, km = (b[2] - b[0]) * 111.32 * Math.cos(c.center[0] * Math.PI / 180), kmN = (b[3] - b[1]) * 111.32;
      t.ok(km > 2.5 && km < 3.5 && kmN > 2.5 && kmN < 3.5, 'report box is ' + km.toFixed(2) + ' by ' + kmN.toFixed(2) + ' km, expected about 3');
      t.ok(Math.abs(c.center[0] - pt.lat) < 0.002 && Math.abs(c.center[1] - pt.lon) < 0.002, 'report centre is not the cell');
      t.ok(c.kind === 'area' && c.lang === t.lang && (c.cutoff === '0601' || c.cutoff === '0630'), 'bad ctx ' + JSON.stringify(c));
      await t.click('#jv-report-close', 'Close');
      await t.waitFn(() => document.getElementById('jv-report').hidden, null, 'Close did not close the report', 3000);
    },
  },
  {
    name: 'map2.village.search', group: 'map2', row: 'Header search lists villages as Village / Desa and opens desa/#desa/<kode>',
    async run(t) {
      const v = await javaVillage(t);
      await S.openMain(t);
      const input = t.page.locator('#find-input');
      await t.waitVisible(input, 'header search not visible');
      await input.fill(v.name);
      const hit = t.page.locator('#find-list li[data-go="desa' + v.kode + '"]');
      await t.waitVisible(hit, 'no search hit for village ' + v.name + ' (' + v.kode + ')', 20000);
      const label = await hit.locator('.kind').innerText();
      t.ok(new RegExp('^' + (t.lang === 'id' ? 'Desa' : 'Village') + ', ').test(label), 'village hit labelled "' + label + '"');
      t.ok(!/[:;\u2014]/.test(label), 'colon, semicolon or em dash in the hit label');
      await Promise.all([t.page.waitForURL(/desa\//, { timeout: 10000 }).catch(() => {}), hit.click()]);
      t.ok(t.page.url().includes('desa/#desa/' + v.kode), 'village hit opened ' + t.page.url().replace(t.base, '/'));
    },
  },
  {
    name: 'map2.village.field', group: 'map2', row: 'A village hit on My field places the field there and stays on My field',
    async run(t) {
      const v = await javaVillage(t);
      await S.openMain(t, '#field');
      await S.expectPanel(t, 'panel-jfield');
      await t.waitVisible('#sw-body h1', 'My field did not render');
      const input = t.page.locator('#find-input');
      await input.fill(v.name);
      const hit = t.page.locator('#find-list li[data-go="desa' + v.kode + '"]');
      await t.waitVisible(hit, 'no village hit on My field', 20000);
      await hit.click();
      await t.page.waitForTimeout(3000);
      t.ok((await S.activePanel(t.page)) === 'panel-jfield', 'village search on My field left My field');
      t.ok(v.at, 'village ' + v.kode + ' has no position in the served data');
      const r = await t.page.evaluate(() => {
        let p = null; try { p = JSON.parse(localStorage.getItem('tgd-sawah') || 'null'); } catch (e) { /* */ }
        const m = window.Sawah && Sawah.state && Sawah.state.map, c = m && m.getCenter();
        return { p, c: c ? [c.lat, c.lng] : null };
      });
      /* With a scored cell near the village the point is saved, else My field
         shows the place on its map with a line that no cell is near. */
      const near = (a) => a && Math.abs(a[0] - v.at[0]) < 0.05 && Math.abs(a[1] - v.at[1]) < 0.05;
      const placed = r.p && near([r.p.lat, r.p.lon]);
      t.ok(placed || near(r.c), 'the field was not placed at the village (saved ' + JSON.stringify(r.p) + ', map at ' + JSON.stringify(r.c) + ', village at ' + JSON.stringify(v.at) + ')');
      if (!placed) t.note('no scored cell near ' + v.name + ', My field shows the place without saving it');
    },
  },
];
