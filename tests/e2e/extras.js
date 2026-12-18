'use strict';
/* Extras (batch 2): the Reproduce our results page, the open ground-truth
 * data page, the Data page, and saved fields (Lahan saya, contract E) in My
 * field. Every test runs in each variant (EN and ID, 1280 and 360). */
const fs = require('fs');
const S = require('../lib/site');

const PAGES = [
  { path: 'reproduce.html', h1: { en: 'Reproduce our results', id: 'Ulangi hasil kami' }, ready: () => document.querySelectorAll('#rp-res tbody tr').length >= 4 && document.querySelectorAll('#rp-hashes tbody tr').length >= 10 },
  { path: 'groundtruth.html', h1: { en: 'Open ground-truth data', id: 'Data cek lapangan terbuka' }, ready: () => !!document.getElementById('gt-table') && document.querySelectorAll('#gt-schema-t tbody tr').length >= 10 },
  { path: 'data.html', h1: { en: 'Data files', id: 'Berkas data' }, ready: () => document.querySelectorAll('#dt-rows tr').length >= 12 && document.querySelectorAll('#dt-research a').length >= 4 },
];

/* Visible text of the page that breaks the UI text rule. Code and commands
   (pre, code), links written out (http...) and clock times are left out. */
async function ruleBreaks(page, sel) {
  return page.evaluate((root) => {
    const bad = [];
    const walk = (n) => {
      for (const ch of n.childNodes) {
        if (ch.nodeType === 3) {
          const pe = ch.parentElement;
          if (pe.closest('pre, code, script, style, [hidden]')) continue;
          const st = getComputedStyle(pe);
          if (st.display === 'none' || st.visibility === 'hidden') continue;
          const tx = ch.textContent.replace(/https?:\/\/\S+/g, '').replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, '');
          if (/[:;\u2014]/.test(tx)) bad.push(tx.trim().slice(0, 90));
        } else if (ch.nodeType === 1 && !ch.hidden) walk(ch);
      }
    };
    const r = document.querySelector(root); if (r) walk(r);
    return bad;
  }, sel);
}

function ownErrors(t) {
  const s = t.sink;
  const own = [...s.pageErrors.map((x) => 'page error ' + x), ...s.consoleErrors.map((x) => 'console ' + x),
    ...s.ownFailed.map((x) => 'request failed ' + x), ...s.ownHttp.map((x) => 'HTTP ' + x)];
  return [...new Set(own)];
}

async function noOverflow(t, what) {
  const o = await t.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  t.ok(o.sw <= o.cw + 1, what + ' is wider than the screen (' + o.sw + ' px on ' + o.cw + ' px)');
}

const pageTests = PAGES.map((pg) => ({
  name: 'extras.page.' + pg.path.replace('.html', ''), group: 'extras',
  row: pg.path + ' renders in EN and ID, no errors, no colon, semicolon or em dash, fits the screen',
  async run(t) {
    await t.goto(pg.path);
    await t.waitFn(pg.ready, null, pg.path + ' did not finish rendering its tables', 15000);
    const other = t.lang === 'en' ? 'id' : 'en';
    t.ok(await t.page.evaluate(() => document.documentElement.lang) === t.lang, pg.path + ' did not open in the saved language ' + t.lang);
    t.ok((await t.text('h1')) === pg.h1[t.lang], pg.path + ' heading is "' + (await t.text('h1')) + '", expected "' + pg.h1[t.lang] + '"');
    t.ok((await t.text('#tabs a[aria-current="page"]')).length > 0, pg.path + ' header menu has no current item');
    const bad = await ruleBreaks(t.page, 'body');
    t.ok(!bad.length, pg.path + ' text with a colon, semicolon or em dash: ' + bad.slice(0, 4).join(' | '));
    await noOverflow(t, pg.path);
    /* Switch language and back. Every rendered part follows. */
    await t.click('#lang-' + other, 'language ' + other);
    await t.waitFn((h) => document.querySelector('h1').textContent === h, pg.h1[other], pg.path + ' heading did not switch to ' + other);
    t.ok(await t.page.evaluate(() => localStorage.getItem('tailguard-lang')) === other, pg.path + ' did not save the language for the main site');
    const bad2 = await ruleBreaks(t.page, 'body');
    t.ok(!bad2.length, pg.path + ' (' + other + ') text with a colon, semicolon or em dash: ' + bad2.slice(0, 4).join(' | '));
    await noOverflow(t, pg.path + ' (' + other + ')');
    await t.click('#lang-' + t.lang, 'language ' + t.lang);
    await t.waitFn((h) => document.querySelector('h1').textContent === h, pg.h1[t.lang], pg.path + ' heading did not switch back');
    /* The palette button works here too. */
    const before = await t.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    await t.click('#theme-toggle', 'palette');
    const after = await t.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
    t.ok(after && after !== before, pg.path + ' palette button did not switch the palette');
    await t.click('#theme-toggle', 'palette back');
    const errs = ownErrors(t);
    t.ok(!errs.length, errs.length + ' own errors on ' + pg.path + ': ' + errs.slice(0, 6).join(' | '));
  },
}));

const reachTests = [['reproduce', 'reproduce.html', 'rp-results'], ['groundtruth', 'groundtruth.html', 'gt-checks']].map(([key, href, box]) => ({
  name: 'extras.reach.' + key, group: 'extras', maxClicks: 2,
  row: href + ' reached from the main menu in 2 clicks (Data, then the link)',
  async run(t) {
    await S.openMain(t);
    t.clicks = 0;
    await t.click(await S.menuItem(t, 'data'), 'menu Data');
    await t.page.waitForURL(/data\.html/, { timeout: 15000 });
    await t.click('#dt-research a[href="' + href + '"]', 'link ' + href);
    await t.page.waitForURL(new RegExp(href.replace('.', '\\.')), { timeout: 15000 });
    await t.waitVisible('#' + box, href + ' main box not visible');
  },
}));

/* The ground-truth page today: an empty table that says why. */
const gtEmpty = {
  name: 'extras.gt-empty', group: 'extras', row: 'Ground-truth page shows 0 checks and the planned first field check, files are served',
  async run(t) {
    for (const f of ['docs/ground-truth/checks.csv', 'docs/ground-truth/schema.json', 'docs/ground-truth/README.md']) {
      const r = await t.page.request.get(t.url(f));
      t.ok(r.status() === 200, f + ' returns ' + r.status());
    }
    const csv = await (await t.page.request.get(t.url('docs/ground-truth/checks.csv'))).text();
    const schema = await (await t.page.request.get(t.url('docs/ground-truth/schema.json'))).json();
    const head = csv.split(/\r?\n/)[0].split(',');
    t.ok(JSON.stringify(head) === JSON.stringify(schema.fields.map((f) => f.name)), 'checks.csv header and schema.json fields differ');
    t.ok(!head.some((h) => /name|nama|nik|phone|telp|pengamat|catatan/i.test(h)), 'checks.csv has a column that could hold a name or note');
    await t.goto('groundtruth.html');
    await t.waitVisible('#gt-table', 'checks table not shown', 15000);
    const rows = csv.split(/\r?\n/).filter((l) => l.trim()).length - 1;
    if (rows === 0) {
      const msg = await t.text('#gt-empty');
      t.ok(/^0 /.test(msg) && /2027/.test(msg), 'empty message missing or without the planned date, got "' + msg + '"');
      t.ok(await t.page.locator('#gt-table tbody tr').count() === 0, 'empty table shows rows');
    } else t.note(rows + ' checks in checks.csv');
  },
};

/* ------------------------------------------------------------ saved fields */
const PT = { lat: -6.49993, lon: 108.20662 };   // a scored rice cell, Indramayu (48MZT)

async function openField(t) {
  /* A farmer who marked a field before. Only on the first load, so a reload
     keeps what the test saved. */
  await t.page.addInitScript((pt) => {
    try { if (!sessionStorage.getItem('qa-field')) { localStorage.setItem('tgd-sawah', JSON.stringify(pt)); localStorage.removeItem('tg-fields'); sessionStorage.setItem('qa-field', '1'); } } catch (e) { /* */ }
  }, PT);
  /* A stand-in for the report component (contract C) when the page has none. */
  await t.page.addInitScript(() => {
    window.__qaReport = { open(el, ctx) { window.__qaCtx = ctx; el.textContent = 'report ' + ctx.kind; }, close() { /* */ } };
    window.TGReport = window.TGReport || window.__qaReport;
  });
  await S.openMain(t, '#field');
  await S.expectPanel(t, 'panel-jfield');
  await t.waitVisible('#sw-fields', 'My fields block (#sw-fields) not shown', 15000);
  await t.waitVisible('#sw-card .sw-card', 'field card not shown for the saved point', 20000);
}
const stored = (t) => t.page.evaluate(() => JSON.parse(localStorage.getItem('tg-fields') || '[]'));
const items = (t) => t.page.locator('#sw-flist li.sw-fitem');

const fieldsTest = {
  name: 'extras.fields', group: 'extras', row: 'My fields, save, rename, full report, export, reload, import, delete',
  async run(t) {
    await openField(t);
    /* Save, with a name. */
    await t.waitVisible('#sw-fsave-btn', 'Save this field button not shown');
    await t.page.fill('#sw-fname', 'QA field one');
    await t.click('#sw-fsave-btn', 'save field');
    await t.waitFn(() => document.querySelectorAll('#sw-flist li.sw-fitem').length === 1, null, 'saved field not listed');
    const s1 = await stored(t);
    t.ok(s1.length === 1 && s1[0].name === 'QA field one', 'tg-fields does not hold the saved field');
    const f = s1[0];
    t.ok(typeof f.id === 'string' && Math.abs(f.lat - PT.lat) < 0.001 && Math.abs(f.lon - PT.lon) < 0.001 && typeof f.created === 'string' && 'notes' in f,
      'tg-fields entry is not {id, name, lat, lon, created, notes}, got ' + JSON.stringify(f));
    /* Mini status, level word and chance, and the cutoff it uses. */
    await t.waitFn(() => { const s = document.querySelector('#sw-flist .sw-fst'); return s && s.dataset.key && s.textContent.trim().length > 3; }, null, 'saved field has no status line', 15000);
    t.ok(/2026/.test(await t.text('#sw-flist .sw-fcut')), 'saved field does not show the data date');
    /* Rename. */
    await t.click('#sw-flist li.sw-fitem [data-act="rename"]', 'rename');
    await t.page.fill('#sw-flist input[name="rename"]', 'QA field renamed');
    await t.page.press('#sw-flist input[name="rename"]', 'Enter');
    await t.waitFn(() => (document.querySelector('#sw-flist .sw-fname') || {}).textContent === 'QA field renamed', null, 'rename not shown');
    t.ok((await stored(t))[0].name === 'QA field renamed', 'rename not stored');
    /* Full report (contract C). */
    if (await t.page.locator('#sw-flist [data-act="report"]').count()) {
      await t.click('#sw-flist li.sw-fitem [data-act="report"]', 'full report');
      await t.waitVisible('#sw-report', 'report container not shown');
      const ctx = await t.page.evaluate(() => (window.TGReport === window.__qaReport ? window.__qaCtx : null));
      if (ctx) {
        t.ok(ctx.kind === 'field' && Array.isArray(ctx.bbox) && ctx.bbox.length === 4 && Array.isArray(ctx.center) && ctx.name === 'QA field renamed'
          && ctx.lang === t.lang && (ctx.cutoff === '0601' || ctx.cutoff === '0630') && ctx.year === 2026, 'report context does not follow contract C, got ' + JSON.stringify(ctx));
      } else t.note('the real report component answered the Full report button');
    } else t.fail('no Full report button although window.TGReport exists');
    /* Export. */
    const [dl] = await Promise.all([t.page.waitForEvent('download', { timeout: 10000 }), t.click('#sw-fexport', 'export')]);
    const gj = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    t.ok(/\.geojson$/.test(dl.suggestedFilename()), 'export file name ' + dl.suggestedFilename());
    t.ok(gj.type === 'FeatureCollection' && gj.features.length === 1 && gj.features[0].geometry.type === 'Point'
      && gj.features[0].properties.name === 'QA field renamed', 'export is not a FeatureCollection with the saved point');
    /* Reload, the list survives. */
    await t.page.reload({ waitUntil: 'domcontentloaded' });
    await S.expectPanel(t, 'panel-jfield');
    await t.waitFn(() => document.querySelectorAll('#sw-flist li.sw-fitem').length === 1, null, 'saved field gone after reload', 15000);
    t.ok((await t.text('#sw-flist .sw-fname')) === 'QA field renamed', 'saved name changed after reload');
    /* Import, the exported field again plus a point and an area. */
    const file = { type: 'FeatureCollection', features: gj.features.concat([
      { type: 'Feature', geometry: { type: 'Point', coordinates: [108.2, -7.35] }, properties: { name: 'QA imported point' } },
      { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[110.6, -6.9], [110.61, -6.9], [110.61, -6.91], [110.6, -6.91], [110.6, -6.9]]] }, properties: { name: 'QA area <b>x</b>' } },
      { type: 'Feature', geometry: { type: 'LineString', coordinates: [[108, -7], [108.1, -7.1]] }, properties: {} },
    ]) };
    await t.page.setInputFiles('#sw-fimport', { name: 'fields.geojson', mimeType: 'application/geo+json', buffer: Buffer.from(JSON.stringify(file)) });
    await t.waitFn(() => document.querySelectorAll('#sw-flist li.sw-fitem').length === 3, null, 'import did not add the 2 new fields');
    t.ok(await t.page.locator('#sw-flist b').count() === 0, 'an imported name was read as HTML');
    t.ok((await t.text('#sw-fmsg')).length > 0, 'import gave no message');
    /* A file that is not GeoJSON changes nothing and says so. */
    await t.page.setInputFiles('#sw-fimport', { name: 'bad.geojson', mimeType: 'application/json', buffer: Buffer.from('not json') });
    await t.page.waitForTimeout(400);
    t.ok(await items(t).count() === 3, 'a bad file changed the list');
    t.ok((await t.text('#sw-fmsg')).length > 0, 'a bad file gave no message');
    /* Delete takes two taps. */
    const del = t.page.locator('#sw-flist li.sw-fitem').nth(2).locator('[data-act="delete"]');
    await t.click(del, 'delete');
    t.ok(await items(t).count() === 3, 'one tap deleted the field');
    await t.click(t.page.locator('#sw-flist li.sw-fitem').nth(2).locator('[data-act="delete"]'), 'delete again');
    await t.waitFn(() => document.querySelectorAll('#sw-flist li.sw-fitem').length === 2, null, 'second tap did not delete');
    t.ok((await stored(t)).length === 2, 'delete not stored');
    const bad = await ruleBreaks(t.page, '#sw-fields');
    t.ok(!bad.length, 'My fields text with a colon, semicolon or em dash: ' + bad.slice(0, 4).join(' | '));
    await noOverflow(t, 'My field');
    const errs = ownErrors(t);
    t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
  },
};

/* The cutoff the map shows (contract A). The list follows a tg-cutoff event.
   Until the 1 June files exist it says it shows 30 June. */
const cutoffTest = {
  name: 'extras.fields-cutoff', group: 'extras', row: 'My fields follow the map cutoff (tg-cutoff event), with a clear line when 1 June is missing',
  async run(t) {
    await openField(t);
    await t.page.fill('#sw-fname', 'QA cutoff');
    await t.click('#sw-fsave-btn', 'save field');
    await t.waitFn(() => { const s = document.querySelector('#sw-flist .sw-fst'); return s && s.dataset.key; }, null, 'no status line', 15000);
    const has0601 = await t.page.evaluate(async () => { const ix = await (await fetch('java/data/cells/index.json')).json(); return !!(ix.chance_0601 && ix.files['48MZT_2026_0601']); });
    const june1 = t.lang === 'id' ? '1 Juni' : '1 June', june30 = t.lang === 'id' ? '30 Juni' : '30 June';
    const cutText = () => t.page.evaluate(() => (document.querySelector('#sw-flist .sw-fcut') || {}).textContent || '');
    /* The map opens on 1 June by default, so first switch to 30 June and back. */
    /* Switch through the map when it is on the page (it fires the event), else send the event. */
    const setCut = (c) => t.page.evaluate((cc) => {
      if (window.JavaMap && JavaMap.setCutoff) JavaMap.setCutoff(cc);
      else window.dispatchEvent(new CustomEvent('tg-cutoff', { detail: { cutoff: cc } }));
    }, c);
    await setCut('0630');
    await t.waitFn((w) => ((document.querySelector('#sw-flist .sw-fcut') || {}).textContent || '').indexOf(w) >= 0, june30, 'list did not follow the 30 June cutoff', 10000);
    t.ok((await cutText()).indexOf(june1) < 0, 'list names 1 June under the 30 June cutoff');
    await setCut('0601');
    /* With 1 June files the line names 1 June only. Without them it names
       30 June and says the 1 June estimate is not available. */
    await t.waitFn(([a, b, both]) => { const x = (document.querySelector('#sw-flist .sw-fcut') || {}).textContent || ''; return x.indexOf(a) >= 0 && (both ? x.indexOf(b) >= 0 : x.indexOf(b) < 0); },
      [june1, june30, !has0601], 'list did not follow the 1 June cutoff, shows "' + (await cutText()) + '"', 10000);
    const card = await t.text('#sw-card .sw-when');
    t.ok(card.indexOf(june1) >= 0, 'field card does not name the 1 June cutoff, got "' + card.split('\n')[0] + '"');
    if (!has0601) t.ok(card.indexOf(june30) >= 0, 'field card does not say it uses data to 30 June');
    await setCut('0630');
    await t.waitFn(([a, b]) => { const x = (document.querySelector('#sw-flist .sw-fcut') || {}).textContent || ''; return x.indexOf(b) >= 0 && x.indexOf(a) < 0; },
      [june1, june30], 'list did not go back to 30 June', 10000);
    t.note(has0601 ? '1 June files present' : '1 June files not published yet, fallback line checked');
    const errs = ownErrors(t);
    t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
  },
};

module.exports = [...pageTests, ...reachTests, gtEmpty, fieldsTest, cutoffTest];
