'use strict';
/* Console-error check. Visits every page and tab, then fails on page errors,
 * console errors from our own origin, own requests that failed and own HTTP
 * errors (4xx/5xx). Failures of external hosts (arcgisonline, photon,
 * soilgrids, open-meteo, ...) are listed but never fail the test. */
const S = require('../lib/site');

function verdict(t) {
  const s = t.sink, own = [];
  /* A page error like "maplibregl is not defined" right after an external
     script failed to load (blocked network) is a consequence of that host,
     not of our code: listed as a warning then. */
  const extScripts = [...new Set(s.externalScripts.map((u) => { try { return new URL(u).host; } catch (e) { return u; } }))];
  s.pageErrors.forEach((x) => {
    if (extScripts.length && /is not defined/.test(x)) t.warn('page error after external script failed (' + extScripts.join(', ') + ') ' + x);
    else own.push('page error ' + x);
  });
  s.consoleErrors.forEach((x) => own.push('console ' + x));
  s.ownFailed.forEach((x) => own.push('request failed ' + x));
  s.ownHttp.forEach((x) => own.push('HTTP ' + x));
  const uniq = [...new Set(own)];
  t.ok(!uniq.length, uniq.length + ' own errors: ' + uniq.slice(0, 8).join(' | ') + (uniq.length > 8 ? ' ...' : ''));
}

module.exports = [
  {
    name: 'console.main', group: 'console', row: 'Main site, every tab and pilot sub-tab',
    async run(t) {
      await S.openMain(t);
      await S.waitCells(t, 20000).catch(() => {});
      const hashes = ['#map', '#districts', '#field', '#model', '#evidence', '#pilot', ...S.PILOT_SUBS.map((s) => '#pilot/' + s.sub)];
      for (const h of hashes) {
        await t.page.evaluate((x) => { location.hash = x; }, h);
        await t.page.waitForTimeout(1200);
      }
      /* The old pilot has no route: open its tabs directly too. */
      for (const s of S.PILOT_SUBS) {
        await t.page.evaluate((p) => { const b = document.querySelector('#subtabs [data-panel="' + p + '"]'); if (b) b.click(); }, s.panel);
        await t.page.waitForTimeout(800);
      }
      verdict(t);
    },
  },
  {
    name: 'console.desa', group: 'console', row: 'Desa app: home, village, field, check, Metode, Java view',
    async run(t) {
      const routes = ['desa/', 'desa/#desa/32.12.30.2007', 'desa/#cek', 'desa/#tentang', 'desa/#jawa'];
      for (const r of routes) {
        await t.goto(r);
        await t.page.waitForTimeout(2000);
      }
      verdict(t);
    },
  },
  {
    name: 'console.pages', group: 'console', row: 'data.html, before/, labelcheck/, desa/nilai/',
    async run(t) {
      for (const r of ['data.html', 'before/', 'labelcheck/', 'desa/nilai/']) {
        await t.goto(r);
        await t.page.waitForTimeout(1500);
      }
      verdict(t);
    },
  },
];
