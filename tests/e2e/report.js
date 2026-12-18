'use strict';
/* The shared area report (js/report.js, window.TGReport, contract C).
 *
 * Opens the report for boxes in three parts of Java and for one pilot
 * village, at 1280 and 360 px, in EN and ID, and checks that
 *   - the summary is drawn from the model cells within a few seconds,
 *   - all 14 section headings render in the page language, in order,
 *   - every section settles (values or one clear line; the market section
 *     may be left out when there is no fresh official price file),
 *   - no text says an em dash, unknown, undefined, NaN, null or shows a raw
 *     string key,
 *   - on a phone the sheet fills the screen with no sideways scrolling.
 * Outside services may be blocked (CI, --block-external): each one must then
 * show one clear line, which these checks also cover.
 *
 * Until index.html loads the report scripts (the lead adds the tags at
 * merge), the test injects them into the main page. */
const S = require('../lib/site');

const SECTIONS = ['sum', 'land', 'model', 'hist', 'plant', 'wx', 'soil', 'sun', 'threat', 'crops', 'adv', 'places', 'market', 'read'];
const SCRIPTS = ['js/cache.js', 'js/cells.js', 'js/report-i18n.js', 'js/report.js'];
const BOXES = {
  indramayu: { bbox: [108.25, -6.56, 108.28, -6.53], plant: 'ok' },     // pilot area, radar planting dates
  grobogan: { bbox: [110.90, -7.10, 110.93, -7.07], plant: 'line' },    // Central Java
  karawang: { bbox: [107.30, -6.30, 107.33, -6.27], plant: 'line' },    // West Java, north coast
  tasik: { bbox: [108.12, -7.20, 108.15, -7.17], plant: 'line' },       // Tasikmalaya, south hills
};
/* Text that must never show. Whole words only: Indonesian words such as
   "genangan" contain the letters nan. */
const BAD = [
  [/\u2014/, 'an em dash'], [/\bundefined\b/i, 'undefined'], [/\bNaN\b/, 'NaN'], [/\bunknown\b/i, 'unknown'],
  [/\bnull\b/, 'null'], [/\[object /, '[object'], [/\{[a-z0-9]+\}/i, 'an unfilled {placeholder}'],
  [/\b(sum|land|model|hist|plant|wx|soil|sun|th|crop|adv|pl|mk|rd|sec|ix|why|what|oni|cover|slope|light|age|share|name)\.[a-z][a-zA-Z0-9.]*\b/, 'a raw string key'],
];
/* Files other agents deliver at merge (contracts B and D). Until they land,
   asking for them is a 404 that is not a fault of the report. */
const OPTIONAL_404 = [/java\/data\/series\/index\.json/, /desa\/data\/villages\/index\.json/];

async function loadReport(t) {
  const has = await t.page.evaluate(() => !!(window.TGReport && window.TGCells && window.TGCache && window.TGReportI18n));
  if (has) { t.note('report scripts loaded by the page'); return; }
  for (const s of SCRIPTS) await t.page.addScriptTag({ url: t.url(s + '?e2e=' + Date.now()) });
  await t.page.addStyleTag({ url: t.url('css/report.css?e2e=' + Date.now()) });
  await t.waitFn(() => window.TGReport && window.TGCells && window.TGCache && window.TGReportI18n, null, 'report scripts did not load', 10000);
}

function quietOptional404(t) {
  const keep = [];
  t.sink.consoleErrors.forEach((x) => { if (/404/.test(x) && OPTIONAL_404.some((r) => r.test(x))) t.note('optional file not delivered yet ' + x.split('@').pop().trim()); else keep.push(x); });
  t.sink.consoleErrors.length = 0; keep.forEach((x) => t.sink.consoleErrors.push(x));
  const kh = t.sink.ownHttp.filter((x) => !OPTIONAL_404.some((r) => r.test(x)));
  t.sink.ownHttp.length = 0; kh.forEach((x) => t.sink.ownHttp.push(x));
}

/* Open, wait, check. Returns the report state. */
async function openAndCheck(t, ctx, label, expect) {
  const t0 = Date.now();
  await t.page.evaluate((c) => { window.__tgrErr = null; try { TGReport.open(c.inline ? document.querySelector(c.inline) : document.body, c); } catch (e) { window.__tgrErr = String(e && e.message); } }, ctx);
  const err = await t.page.evaluate(() => window.__tgrErr);
  t.ok(!err, label + ' TGReport.open threw ' + err);
  await t.waitFn(() => { const s = window.TGReport.state(); return s.open && s.sections.sum && s.sections.sum !== 'loading'; }, null, label + ' summary not drawn within 8 s', 8000);
  const tSum = Date.now() - t0;
  t.note(label + ' summary in ' + tSum + ' ms');
  /* Outside sources fill in as they land. */
  const settled = await t.page.waitForFunction(() => Object.values(window.TGReport.state().sections).every((x) => x !== 'loading'), null, { timeout: 85000, polling: 250 }).then(() => true, () => false);
  const st = await t.page.evaluate(() => window.TGReport.state());
  if (!settled) t.warn(label + ' still loading after 85 s ' + SECTIONS.filter((s) => st.sections[s] === 'loading').join(' '));
  t.note(label + ' all settled in ' + (Date.now() - t0) + ' ms, sources ' + Object.entries(st.sources).map(([k, v]) => k + ' ' + v).join(', '));

  const info = await t.page.evaluate((secs) => {
    const root = document.querySelector('.tgr');
    const dict = window.TGReportI18n[window.TGReport.state().lang];
    const heads = secs.map((s) => { const h = root.querySelector('#tgr-sec-' + s + ' > h2'); return h ? h.textContent.replace(/^\d+/, '').trim() : null; });
    const order = Array.from(root.querySelectorAll('.tgr-sec')).map((x) => x.dataset.sec);
    const visible = Array.from(root.querySelectorAll('.tgr-sec')).filter((x) => !x.hidden).map((x) => x.dataset.sec);
    const r = root.getBoundingClientRect(), sc = root.querySelector('.tgr-scroll');
    return {
      heads, want: secs.map((s) => dict['sec.' + s]), order, visible, text: root.innerText, lang: window.TGReport.state().lang, pageLang: document.documentElement.lang,
      width: r.width, vw: window.innerWidth, overflow: sc ? sc.scrollWidth - sc.clientWidth : 0, mode: root.dataset.mode,
    };
  }, SECTIONS);

  t.ok(info.lang === t.lang, label + ' report language ' + info.lang + ', page language ' + t.lang);
  t.ok(JSON.stringify(info.order) === JSON.stringify(SECTIONS), label + ' sections out of order ' + info.order.join(' '));
  SECTIONS.forEach((s, i) => {
    if (s === 'market' && info.visible.indexOf('market') < 0) return;   // left out, no fresh official prices
    t.ok(info.heads[i] && info.heads[i] === info.want[i], label + ' section ' + s + ' heading "' + info.heads[i] + '", expected "' + info.want[i] + '"');
    t.ok(info.visible.indexOf(s) >= 0, label + ' section ' + s + ' is hidden');
  });
  if (info.visible.indexOf('market') < 0) t.note(label + ' market prices left out (no official price file younger than 14 days)');
  for (const [re, what] of BAD) {
    const m = info.text.match(re);
    t.ok(!m, label + ' shows ' + what + ' near "' + (m ? info.text.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ') : '') + '"');
  }
  ['sum', 'model', 'places'].forEach((s) => t.ok(st.sections[s] === 'ok' || st.sections[s] === 'line', label + ' ' + s + ' did not draw from the model cells (' + st.sections[s] + ')'));
  if (expect && expect.plant) t.ok(st.sections.plant === expect.plant, label + ' planting section is ' + st.sections.plant + ', expected ' + expect.plant);
  if (t.vp === 'mobile' && info.mode === 'sheet') {
    t.ok(info.width >= info.vw - 1, label + ' sheet is ' + Math.round(info.width) + ' px on a ' + info.vw + ' px phone, expected full width');
    t.ok(info.overflow <= 1, label + ' report scrolls sideways by ' + info.overflow + ' px on a phone');
  }
  return { st, info };
}

const boxTest = (name, row) => ({
  name: 'report.' + name, group: 'report', row,
  async run(t) {
    await S.openMain(t, '#map');
    await loadReport(t);
    const lang = await t.page.evaluate(() => document.documentElement.lang);
    await openAndCheck(t, { kind: 'area', bbox: BOXES[name].bbox, lang, year: 2026 }, name, BOXES[name]);
    /* the report follows the page's language switch without reloading */
    const other = t.lang === 'id' ? 'en' : 'id';
    await t.page.evaluate((l) => { document.documentElement.lang = l; }, other);
    await t.waitFn((l) => window.TGReport.state().lang === l, other, name + ' report did not follow the language switch to ' + other, 5000);
    const h = await t.text('#tgr-sec-sum > h2');
    const want = await t.page.evaluate((l) => window.TGReportI18n[l]['sec.sum'], other);
    t.ok(h.indexOf(want) >= 0, name + ' after switching to ' + other + ' the summary heading reads "' + h + '"');
    await t.page.evaluate((l) => { document.documentElement.lang = l; }, t.lang);
    /* close returns the page as it was */
    await t.page.evaluate(() => window.TGReport.close());
    t.ok(await t.count('.tgr') === 0, name + ' report still on the page after close');
    quietOptional404(t);
  },
});

module.exports = [
  boxTest('indramayu', 'Area report, 3 km box in the Indramayu pilot (radar planting dates, BMKG)'),
  boxTest('grobogan', 'Area report, 3 km box in Grobogan, Central Java'),
  boxTest('karawang', 'Area report, 3 km box in Karawang, West Java'),
  boxTest('tasik', 'Area report, 3 km box in Tasikmalaya, West Java'),
  {
    name: 'report.village', group: 'report', row: 'Village report for a pilot village (Desa use), with the BMKG 3-day forecast',
    async run(t) {
      await S.openMain(t, '#map');
      await loadReport(t);
      const v = await t.page.evaluate(async (kode) => {
        const w = await (await fetch('desa/data/wilayah.json')).json();
        return w.find((x) => x.kode === kode);
      }, S.VILLAGE.kode);
      t.ok(v && Array.isArray(v.bbox), 'pilot village ' + S.VILLAGE.kode + ' not in desa/data/wilayah.json');
      const lang = await t.page.evaluate(() => document.documentElement.lang);
      const { st, info } = await openAndCheck(t, { kind: 'village', bbox: v.bbox, center: [v.lat, v.lng], name: v.nama, kode: v.kode, lang }, 'village');
      t.ok(info.text.indexOf(v.nama) >= 0, 'village report does not name ' + v.nama);
      t.ok(st.sources.bmkg === 'ok', 'BMKG forecast for pilot village ' + v.kode + ' is ' + st.sources.bmkg + ', expected ok');
      t.ok(st.sections.plant === 'ok', 'radar planting section for a pilot village is ' + st.sections.plant);
      await t.page.evaluate(() => window.TGReport.close());
      quietOptional404(t);
    },
  },
  {
    name: 'report.inline', group: 'report', row: 'Report placed inside a page element (inline), Save field writes tg-fields',
    async run(t) {
      await S.openMain(t, '#map');
      await loadReport(t);
      await t.page.evaluate(() => { const d = document.createElement('div'); d.id = 'e2e-report-host'; document.body.appendChild(d); localStorage.removeItem('tg-fields'); });
      const lang = await t.page.evaluate(() => document.documentElement.lang);
      const { info } = await openAndCheck(t, { kind: 'field', bbox: BOXES.karawang.bbox, lang, inline: '#e2e-report-host', name: 'E2E sawah' }, 'inline');
      t.ok(info.mode === 'inline', 'report in a page element opened as ' + info.mode);
      await t.page.locator('#tgr-sec-read [data-act="save"]').scrollIntoViewIfNeeded();
      await t.page.locator('#tgr-sec-read [data-act="save"]').click();
      const saved = await t.page.evaluate(() => JSON.parse(localStorage.getItem('tg-fields') || '[]'));
      t.ok(saved.length === 1 && saved[0].name === 'E2E sawah' && typeof saved[0].lat === 'number' && typeof saved[0].lon === 'number' && saved[0].id && saved[0].created,
        'Save field did not write one contract E entry to tg-fields ' + JSON.stringify(saved).slice(0, 200));
      await t.page.evaluate(() => { window.TGReport.close(); localStorage.removeItem('tg-fields'); });
      quietOptional404(t);
    },
  },
  {
    name: 'report.pilot-button', group: 'report', row: 'Indramayu pilot area report offers the full report when it is loaded, and keeps its own sections',
    async run(t) {
      await S.openMain(t, '#map');
      await loadReport(t);
      t.ok(await t.page.evaluate(() => !!window.AreaReport), 'window.AreaReport (pilot area report) missing');
      await t.page.evaluate(() => { const d = document.createElement('div'); d.id = 'e2e-area'; document.body.appendChild(d);
        window.AreaReport.render(d, { bbox: [108.255, -6.555, 108.265, -6.545], fields: [], centre: { lat: -6.55, lon: 108.26 }, hasModel: true, hasLabels: true }); });
      await t.waitVisible('#e2e-area #ar-root', 'pilot area report did not render');
      t.ok(await t.count('#e2e-area #ar-root section, #e2e-area #ar-root .ar-sec, #e2e-area #ar-root h3') > 0, 'pilot area report has no sections');
      await t.click('#ar-full', 'Open the full area report');
      await t.waitFn(() => window.TGReport.state().open, null, 'full report did not open from the pilot area report', 5000);
      await t.waitFn(() => window.TGReport.state().sections.sum !== 'loading', null, 'full report summary not drawn', 8000);
      await t.page.evaluate(() => window.TGReport.close());
      t.ok(await t.count('#e2e-area #ar-root') === 1, 'pilot area report gone after closing the full report');
      quietOptional404(t);
    },
  },
];
