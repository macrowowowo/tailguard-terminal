'use strict';
/* Tests for the 18 Dec bugs (BRIEF.md Part 1.3), the basemap fallback, the
 * console-error check and the text rule. */
const S = require('../lib/site');
const { pixelStats } = require('../lib/harness');

/* ------------------------------------------------------------- helpers */

/* A band-3 cell ("10 to 25 in 100") with a reason, read from the served
 * cell files, nearest to Indramayu. Computed once per run. */
let cellPromise = null;
function band3Cell(base) {
  if (cellPromise) return cellPromise;
  cellPromise = (async () => {
    const get = async (p, kind) => { const r = await fetch(new URL(p, base)); if (!r.ok) throw new Error(p + ' ' + r.status); return kind === 'bin' ? Buffer.from(await r.arrayBuffer()) : r.json(); };
    const idx = await get('java/data/cells/index.json');
    const why = await get('java/data/cells/why.json');
    const key = ['48MZT_2026', ...Object.keys(idx.files).filter((k) => /_2026$/.test(k))].find((k) => idx.files[k] && why.files[k]);
    const m = idx.files[key], n = m.n;
    const bin = await get('java/data/cells/' + key + '.bin', 'bin');
    const wb = await get('java/data/cells/' + key + '.why', 'bin');
    let best = null, bd = 1e9;
    for (let i = 0; i < n; i++) {
      const code = bin[4 * n + i], g = wb[i];
      if (((code >> 4) & 7) !== 3 || g === 63 || (g & 7) >= 7) continue;
      const lat = m.lat0 + bin.readUInt16LE(2 * i) * idx.step, lon = m.lon0 + bin.readUInt16LE(2 * n + 2 * i) * idx.step;
      const d = (lat + 6.5) ** 2 + (lon - 108.2) ** 2;
      if (d < bd) { bd = d; best = { key, i, lat, lon, band: 3, q: code & 7, up: g & 7, dn: (g >> 3) & 7 }; }
    }
    if (!best) throw new Error('no band-3 cell with a reason in ' + key);
    return best;
  })();
  return cellPromise;
}

/* Visible text of an element, text nodes only, skipping hidden ones and the
 * map attribution. */
async function visibleText(page, sel) {
  return page.evaluate((s) => {
    const root = document.querySelector(s); if (!root) return '';
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      const n = w.currentNode, el = n.parentElement;
      if (!el || !n.textContent.trim()) continue;
      if (el.closest('.maplibregl-ctrl, script, style, noscript, [hidden], [aria-hidden="true"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || !el.getClientRects().length) continue;
      out.push(n.textContent.trim());
    }
    return out.join('\n');
  }, sel);
}

const lc = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

module.exports = [
  /* ---------------------------------------------- 1.3 (a) same level */
  {
    name: 'bug.a-same-level', group: 'bugs', row: 'Map cell card and My field show the same chance, rank and reason for one spot',
    async run(t) {
      const c = await band3Cell(t.base);
      t.note('cell ' + c.key + ' ' + c.lat.toFixed(5) + ', ' + c.lon.toFixed(5) + ' band 3, rank fifth ' + c.q + ', raised by group ' + c.up);
      /* The cell is picked from the 30 June file, so the map and My field are
         set to the 30 June version (the map opens on 1 June by default). */
      await t.page.addInitScript(() => { try { localStorage.setItem('tg-cutoff', '0630'); } catch (e) { /* private mode */ } });
      await S.openMain(t, '#map');
      await S.waitCells(t, 20000);
      await t.page.evaluate((cc) => JavaMap.state.map.jumpTo({ center: [cc.lon, cc.lat], zoom: 16 }), c);
      await t.waitFn((cc) => {
        const m = JavaMap.state.map; const p = m.project([cc.lon, cc.lat]);
        const ids = m.getStyle().layers.filter((l) => l.id === 'dots-' + cc.key).map((l) => l.id);
        return ids.length && m.queryRenderedFeatures([[p.x - 3, p.y - 3], [p.x + 3, p.y + 3]], { layers: ids }).length > 0;
      }, c, 'full cell set for ' + c.key + ' not drawn at the spot', 20000);
      await t.page.locator('#jv-map').scrollIntoViewIfNeeded();
      const p = await t.page.evaluate((cc) => { const m = JavaMap.state.map, r = m.getCanvas().getBoundingClientRect(), q = m.project([cc.lon, cc.lat]); return { x: r.left + q.x, y: r.top + q.y }; }, c);
      await t.page.mouse.click(p.x, p.y);
      await t.waitFn((s) => document.getElementById('jv-sel').innerText.includes(s), c.lat.toFixed(4), 'map card did not open on the cell', 8000);
      await t.page.waitForTimeout(1500);   // the reasons file loads after the click
      const main = await t.page.evaluate(() => {
        const pairs = Array.from(document.querySelectorAll('#jv-sel dt')).map((dt) => [dt.innerText.trim(), (dt.nextElementSibling ? dt.nextElementSibling.innerText : '').split('\n')[0].trim()]);
        const find = (re) => (pairs.find((x) => re.test(x[0])) || [])[1] || null;
        return { chance: find(/^(chance|peluang)/i), rank: find(/^(rank|peringkat)/i), reason: find(/(raised|menaikkan|reason|alasan)/i), pairs };
      });
      t.ok(main.chance && main.rank, 'could not read chance and rank from the map card: ' + JSON.stringify(main.pairs).slice(0, 300));
      /* My field, same point, as a farmer who saved it. */
      await t.page.evaluate((cc) => localStorage.setItem('tgd-sawah', JSON.stringify({ lat: cc.lat, lon: cc.lon, saved: new Date().toISOString() })), c);
      await t.page.evaluate(() => { location.hash = '#field'; });
      await S.expectPanel(t, 'panel-jfield');
      await t.waitFn(() => { const e = document.getElementById('sw-card'); return e && e.innerText.trim().length > 40 && !e.querySelector('.loading'); }, null, 'My field card did not render for the saved point', 15000);
      await t.page.waitForTimeout(800);
      const field = lc(await t.text('#sw-card'));
      const miss = [];
      if (!field.includes(lc(main.chance))) miss.push('chance "' + main.chance + '"');
      if (!field.includes(lc(main.rank))) miss.push('rank "' + main.rank + '"');
      if (main.reason && !field.includes(lc(main.reason))) miss.push('reason "' + main.reason + '"');
      const low = /(^|\n)\s*(low|rendah)\s*(\n|$)/i.test(await t.text('#sw-card'));
      if (low) miss.push('My field calls a band-3 cell "Low"');
      if (/fields around it looks/i.test(field)) miss.push('grammar "Fields around it looks"');
      t.ok(!miss.length, 'My field differs from the map card: ' + miss.join(', ') + '. My field says "' + field.slice(0, 160) + '"');
    },
  },
  {
    name: 'bug.a-field-1june', group: 'bugs', row: 'My field on the 1 June version gives reasons and quotes the 1 June score of its region',
    async run(t) {
      /* A scored cell in the Demak region, read from the published 1 June files. */
      await t.page.addInitScript(() => { try { localStorage.setItem('tgd-sawah', JSON.stringify({ lat: -7.0975, lon: 110.9635, saved: new Date().toISOString() })); } catch (e) { /* private mode */ } });
      await S.openMain(t, '#field');
      await S.expectPanel(t, 'panel-jfield');
      await t.waitVisible('#sw-card .sw-card', 'My field card did not render for the saved point', 20000);
      const id = t.lang === 'id', card = await t.text('#sw-card');
      t.ok((id ? /1 Juni 2026/ : /1 June 2026/).test(card), 'My field does not open on the 1 June version: ' + card.slice(0, 200));
      t.ok((id ? /menaikkan skor/i : /raised the score/i).test(card), 'no reasons on the 1 June version: ' + card.slice(0, 300));
      const java = await (await t.page.request.get(t.url('java/data/java.json'))).json();
      const c = java.regions.find((r) => r.tile === '49MDN').cut['0601'], all = java.lead.find((x) => x.cut === '0601');
      const f = (v) => { const x = v.toFixed(2); return id ? x.replace('.', ',') : x; };
      await t.page.evaluate(() => { document.querySelector('.sw-ask').open = true; });
      await t.click('.sw-ask [data-q="1"]', 'How sure is this');
      await t.waitFn(() => document.getElementById('sw-ans').innerText.length > 40, null, 'no answer', 5000);
      const a = await t.text('#sw-ans');
      t.ok(a.includes(f(c.m) + (id ? ' lawan ' : ' vs ') + f(c.r)), 'the answer does not quote ' + f(c.m) + ' and ' + f(c.r) + ': ' + a);
      t.ok(a.includes(all.won + (id ? ' dari ' : ' of ') + all.T), 'the answer does not give the regions won at 1 June: ' + a);
    },
  },
  /* ---------------------------------------- 1.3 (b) search on My field */
  {
    name: 'bug.b-search-on-field', group: 'bugs', row: 'Searching on My field stays on My field and places the field',
    async run(t) {
      await S.openMain(t, '#field');
      await S.expectPanel(t, 'panel-jfield');
      await t.waitVisible('#sw-body h1', 'My field did not render');
      const kec = await t.page.evaluate(() => { const d = JavaMap.state.dist.kec; const k = Object.keys(d).find((x) => d[x][0] === 'Tukdana'); return k ? { k, lat: d[k][1], lon: d[k][2] } : null; });
      t.ok(kec, 'kecamatan Tukdana not in districts.json');
      const input = t.page.locator('#find-input');
      await t.waitVisible(input, 'header search not visible');
      await input.fill('Tukdana');
      const hit = t.page.locator('#find-list li[data-go]').filter({ hasText: 'Tukdana' }).first();
      await t.waitVisible(hit, 'no search hit for Tukdana', 8000);
      await hit.click();
      await t.page.waitForTimeout(2500);
      const a = await S.activePanel(t.page);
      t.ok(a === 'panel-jfield', 'search on My field jumped to ' + a);
      const placed = await t.page.evaluate((kk) => {
        let p = null; try { p = JSON.parse(localStorage.getItem('tgd-sawah') || 'null'); } catch (e) { /* */ }
        const near = p && Math.abs(p.lat - kk.lat) < 0.3 && Math.abs(p.lon - kk.lon) < 0.3;
        const marker = !!document.querySelector('#sw-map .maplibregl-marker');
        return { near: !!near, marker, p };
      }, kec);
      t.ok(placed.near || placed.marker, 'the field was not placed at the search result (saved point ' + JSON.stringify(placed.p) + ', marker ' + placed.marker + ')');
    },
  },
  /* ---------------------------------------------- 1.3 (c) service worker */
  {
    name: 'bug.c-sw', group: 'bugs', row: 'GET /sw.js is 200 and a service worker registers on the main site',
    async run(t) {
      const r = await t.page.request.get(t.url('sw.js'));
      t.ok(r.status() === 200, 'sw.js returns ' + r.status());
      await S.openMain(t);
      await t.waitFn(async () => !!(navigator.serviceWorker && await navigator.serviceWorker.getRegistration()), null, 'no service worker registered on the main site', 10000);
      const man = await t.page.evaluate(() => { const l = document.querySelector('link[rel="manifest"]'); return l ? l.href : null; });
      if (!man) t.warn('main site has no <link rel="manifest">');
      else { const m = await t.page.request.get(man); if (m.status() !== 200) t.warn('manifest ' + man + ' returns ' + m.status()); }
    },
  },
  /* -------------------------------------------- 1.3 (d) mobile map speed */
  {
    name: 'bug.d-mobile-speed', group: 'bugs', row: 'Phone map draws cells within 4 s (1.6 Mbps, 150 ms) with a progress bar first',
    variants: ['mobile'], serial: true,
    async run(t) {
      await t.page.addInitScript(() => {
        window.__qa = { progress: null, cells: null, note: null };
        const tick = () => {
          const now = performance.now();
          const vis = (e) => e && !e.hidden && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
          if (window.__qa.progress === null && Array.from(document.querySelectorAll('[role="progressbar"], progress, .progress, .progressbar')).some(vis)) window.__qa.progress = now;
          if (window.__qa.note === null && vis(document.getElementById('jv-map-note'))) window.__qa.note = now;
          try {
            const m = window.JavaMap && JavaMap.state && JavaMap.state.map;
            if (window.__qa.cells === null && m && m.isStyleLoaded()) {
              const ids = m.getStyle().layers.filter((l) => /^(dots-|light-dots|cells|overview)/.test(l.id) && l.type !== 'raster').map((l) => l.id);
              if (ids.length && m.queryRenderedFeatures({ layers: ids }).length) window.__qa.cells = now;
            }
          } catch (e) { /* not ready */ }
          if (window.__qa.cells === null) setTimeout(tick, 100);
        };
        tick();
      });
      const cdp = await t.context.newCDPSession(t.page);
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: 1.6e6 / 8, uploadThroughput: 0.75e6 / 8 });
      await t.goto('./');
      await t.page.waitForFunction(() => window.__qa && window.__qa.cells !== null, null, { timeout: 45000, polling: 250 }).catch(() => {});
      const r = await t.page.evaluate(() => ({ ...window.__qa, dcl: performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart }));
      const f = (x) => (x === null ? 'never' : (x / 1000).toFixed(1) + ' s');
      t.note('DOM ready ' + f(r.dcl) + ', progress bar ' + f(r.progress) + ', text note ' + f(r.note) + ', first cells ' + f(r.cells) + ' (from navigation)');
      t.ok(r.cells !== null, 'no cells within 45 s');
      const afterDom = r.cells - r.dcl;
      t.ok(afterDom <= 4000, 'cells drawn ' + (afterDom / 1000).toFixed(1) + ' s after the page is ready (' + f(r.cells) + ' from navigation), limit 4 s');
      t.ok(r.progress !== null && r.progress <= r.cells, 'no progress bar ([role=progressbar] or <progress>) shown before the cells' + (r.note !== null ? ' (only the text note #jv-map-note)' : ''));
    },
  },
  /* ------------------------------------------------ 1.3 (e) compute cost */
  {
    name: 'bug.e-cost', group: 'bugs', row: 'Per-season compute cost is US$7 / Rp 129,000 everywhere', variants: ['desktop'],
    async run(t) {
      /* Served text: the entry pages, every script they load, and README. */
      const pages = ['index.html', 'desa/index.html', 'data.html', 'README.md', 'js/level.js'];
      const seen = new Set(), files = [];
      const fetchText = async (u) => { const r = await t.page.request.get(u); return r.status() === 200 ? r.text() : null; };
      for (const p of pages) {
        const u = t.url(p); if (seen.has(u)) continue; seen.add(u);
        const txt = await fetchText(u); if (txt === null) continue;
        files.push([p, txt]);
        if (/\.html$/.test(p)) {
          for (const m of txt.matchAll(/<script[^>]+src="([^"]+)"/g)) {
            const su = new URL(m[1], u); su.search = '';
            if (/vendor\//.test(su.pathname) || seen.has(su.href)) continue;
            seen.add(su.href);
            const st = await fetchText(su.href);
            if (st !== null) files.push([su.pathname.replace(new URL(t.base).pathname, ''), st]);
          }
        }
      }
      const bad = [], hits = [];
      const okRp = /^(129[.,]000|18[.,]417|0)$/;
      for (const [name, txt] of files) {
        txt.split('\n').forEach((line, i) => {
          if (!/(compute|komputasi|computer|komputer|cloud|server)/i.test(line) || !/(season|musim)/i.test(line)) return;
          const usd = [...line.matchAll(/US\$\s?([0-9][0-9.,]*)/g)].map((m) => m[1].replace(/[.,]$/, ''));
          const rp = [...line.matchAll(/Rp\s?([0-9][0-9.,]*)/g)].map((m) => m[1].replace(/[.,]$/, ''));
          if (!usd.length && !rp.length) return;
          hits.push(name + ':' + (i + 1));
          usd.filter((v) => v !== '7').forEach((v) => bad.push(name + ':' + (i + 1) + ' US$' + v));
          rp.filter((v) => !okRp.test(v)).forEach((v) => bad.push(name + ':' + (i + 1) + ' Rp ' + v));
        });
      }
      t.note('checked ' + files.length + ' served files, cost lines at ' + hits.join(', '));
      /* Since Phase 1 the figure lives once, as numbers, in js/level.js (TGLevel.COST). */
      const lv = (files.find(([n]) => /js\/level\.js$/.test(n)) || [])[1] || '';
      const single = /usdPerSeason:\s*7\b/.test(lv) && /rpPerUsd:\s*18417\b/.test(lv);
      t.ok(hits.length > 0 || single, 'no per-season compute cost found in served files (neither text nor TGLevel.COST)');
      t.ok(!bad.length, 'other per-season compute cost figures: ' + bad.join('; '));
      /* And as shown, in this language. */
      await S.openMain(t, '#evidence');
      await t.waitFn(() => document.querySelectorAll('#jv-cost tr').length > 0, null, 'Evidence cost table empty');
      const shown = await t.text('#panel-jevid');
      const rp = t.lang === 'id' ? 'Rp 129.000' : 'Rp 129,000';
      t.ok(shown.includes('US$7') && shown.includes(rp), 'Evidence does not show US$7 and ' + rp);
    },
  },
  /* -------------------------------------------------- 1.3 (f) text rule */
  {
    name: 'bug.f-text-rule', group: 'bugs', row: 'No colon, semicolon or em dash in visible text of main tabs (warnings only)',
    async run(t) {
      await S.openMain(t);
      const tabs = [['header', null, '#statusbar'], ...S.MENU.filter((m) => m.hash && m.key !== 'pilot').map((m) => [m.key, m.hash, '#' + m.panel]),
        ...S.PILOT_SUBS.map((s) => ['pilot/' + s.sub, '#pilot/' + s.sub, '#' + s.panel])];
      const found = new Map();
      for (const [name, hash, sel] of tabs) {
        if (hash) {
          await t.page.evaluate((h) => { location.hash = h; }, hash);
          await t.page.waitForTimeout(name === 'field' || name === 'map' ? 2000 : 900);
          /* Old code has no #pilot route; open the sub-tab directly so the text is still checked. */
          if (name.startsWith('pilot/')) await t.page.evaluate((s) => { const b = document.querySelector('#subtabs [data-panel="' + s.slice(1) + '"]'); if (b && document.querySelector(s).getAttribute('data-active') !== 'true') b.click(); }, sel);
        }
        const txt = await visibleText(t.page, sel);
        txt.split('\n').forEach((line) => {
          const clean = line.replace(/https?:\/\/\S+/g, '').replace(/\b\d{1,2}:\d{2}(:\d{2})?(?!\d)/g, '').replace(/\b\d+:\d+\b/g, '');
          if (/[:;\u2014]/.test(clean)) {
            const key = name + ' | ' + line.slice(0, 90);
            if (!found.has(key)) found.set(key, true);
          }
        });
      }
      for (const k of found.keys()) t.warn('text rule: ' + k);
      t.note(found.size + ' lines with a colon, semicolon or em dash');
    },
  },
  /* --------------------------------- language switch while still loading */
  {
    name: 'bug.lang-early', group: 'bugs', row: 'Pressing EN/ID while the page is still loading throws no error',
    async run(t) {
      /* Press the other language and back the moment the page is parsed,
         before the data files have arrived (a user on a slow phone). */
      await t.page.addInitScript((lang) => {
        document.addEventListener('DOMContentLoaded', () => {
          const o = document.getElementById('lang-' + (lang === 'en' ? 'id' : 'en')), b = document.getElementById('lang-' + lang);
          if (o) o.click(); if (b) b.click();
        });
      }, t.lang);
      await t.goto('./');
      await t.page.waitForTimeout(4000);
      const errs = [...new Set(t.sink.pageErrors)];
      t.ok(!errs.length, 'page error after an early language switch: ' + errs.join(' | '));
    },
  },
  /* ------------------------------------------------- basemap failure */
  {
    name: 'basemap.main', group: 'basemap', row: 'Main map draws cells and borders with server.arcgisonline.com blocked',
    async run(t) {
      await t.context.route(/arcgisonline\.com/, (r) => r.abort('connectionrefused'));
      await S.openMain(t, '#map');
      await t.waitVisible('#jv-map canvas', 'map canvas missing');
      await S.waitCells(t, 20000);
      await t.waitFn(() => { const m = JavaMap.state.map; return m.getLayer('kab-line') && m.getSource('kab') && m.isSourceLoaded('kab'); }, null, 'district borders (kab-line) not loaded', 15000);
      await t.page.waitForTimeout(4000);
      const st = await pixelStats(t, '#jv-map');
      t.note('main map, most common colour ' + Math.round(100 * st.dominant) + '% of pixels, ' + st.colours + ' colours');
      t.ok(st.ok && st.dominant < 0.9, 'main map looks blank with the satellite blocked (' + JSON.stringify(st) + ')');
    },
  },
  {
    name: 'basemap.field', group: 'basemap', row: 'My field map (Pick on the map) is not blank with server.arcgisonline.com blocked',
    async run(t) {
      await t.context.route(/arcgisonline\.com/, (r) => r.abort('connectionrefused'));
      await S.openMain(t, '#field');
      await S.expectPanel(t, 'panel-jfield');
      await t.click('#sw-mapbtn', 'Pick on the map');
      await t.waitVisible('#sw-map', 'My field map (#sw-map) not shown');
      await t.waitVisible('#sw-map canvas', 'My field map has no canvas', 10000);
      await t.page.waitForTimeout(6000);
      const st = await pixelStats(t, '#sw-map');
      t.note('My field map, most common colour ' + Math.round(100 * st.dominant) + '% of pixels, ' + st.colours + ' colours');
      t.ok(st.ok && st.dominant < 0.9, 'My field map is blank with the satellite blocked (' + Math.round(100 * (st.dominant || 1)) + '% one colour)');
    },
  },
];
