'use strict';
/* Desa, batch 2: every village of Java, the visit plan and the weekly report.
 *
 *   desa2.grobogan, desa2.karawang  a non-pilot village found with the Desa
 *       search opens its page: latest estimate from data/villages, level word,
 *       rice cells, the cell map, places to check with Google Maps links, the
 *       pilot-only line, share and print
 *   desa2.pilot      a pilot village keeps its 2023 replay list next to the new block
 *   desa2.ranking    ranking inside a chosen kabupaten and kecamatan opens a village
 *   desa2.menu       Visit plan and Weekly report are 2 clicks from the main menu
 *   desa2.plan       3 villages in the visit plan, route order, CSV export, kept after reload
 *   desa2.report     2 field checks saved (one from a village place, one new)
 *                    become the weekly report, CSV and print layout
 *   desa2.console    the new routes give no own errors
 */
const S = require('../lib/site');

const GROBOGAN = { kode: '33.15.16.2026', name: 'Godong', q: 'Godong Grobogan' };
const KARAWANG = { kode: '32.15.06.2002', name: 'Rengasdengklok Utara', q: 'Rengasdengklok Utara' };

const T = (name, row, run, extra) => ({ name: 'desa2.' + name, group: 'desa2', row, run, ...(extra || {}) });

async function openDesa(t, hash) {
  await t.goto('desa/' + (hash || ''));
  await S.waitDesaReady(t);
}

/* Type in the Desa home search and click the hit for one village code. */
async function searchAndOpen(t, v) {
  await openDesa(t);
  await t.waitVisible('#v-beranda', 'Desa home not visible');
  await t.page.locator('#q').fill(v.q);
  const hit = t.page.locator('#results [data-kode="' + v.kode + '"]');
  await t.waitVisible(hit, 'Desa search for "' + v.q + '" does not list ' + v.kode, 10000);
  await t.click(hit, 'search hit ' + v.name);
  await t.waitVisible('#v-desa', 'village page (#v-desa) not visible');
  await t.waitFn((n) => document.getElementById('d-name').textContent.trim() === n, v.name, 'village page title is not ' + v.name);
  t.ok(new RegExp('#desa/' + v.kode.replace(/\./g, '\\.') + '$').test(t.page.url()), 'URL is not desa/#desa/' + v.kode);
}

async function checkVillagePage(t, v) {
  /* Latest estimate from the village file: a chance in 100 and a level word. */
  await t.waitFn(() => { const e = document.querySelector('#d-season .chance .cv .v'); return e && /\d/.test(e.textContent) && /(in|dari) 100/.test(e.textContent); },
    null, 'latest estimate shows no chance in 100', 15000);
  await t.waitVisible('#d-season .lvl b', 'no level word (TGLevel) on the village page');
  const lvl = await t.text('#d-season .lvl b');
  const words = ['Worth checking with your PPL', 'Worth watching', 'Low', 'Perlu dicek bersama PPL', 'Perlu dipantau', 'Rendah'];
  t.ok(words.includes(lvl), 'level word "' + lvl + '" is not a TGLevel word');
  /* Rice cells, area and shortfall seen. */
  await t.waitVisible('#c-head dl.strip', 'no rice-cell figures');
  const strip = await t.text('#c-head dl.strip');
  t.ok(/ha/.test(strip) && (strip.match(/\d/g) || []).length >= 4, 'rice-cell figures look empty: ' + strip.slice(0, 120));
  /* The cell map draws its cells (plain map is fine when the basemap is blocked). */
  await t.waitVisible('#cmap canvas', 'village cell map not drawn', 15000);
  await t.waitFn(() => { const m = document.querySelector('#cmap'); return m && m.querySelectorAll('.pin').length >= 0; }, null, 'cell map container missing');
  /* Places to check first with Google Maps links (or the one line saying there are none). */
  await t.waitFn(() => document.querySelectorAll('#d-places a[href^="https://maps.google.com/?q="]').length >= 1
    || /3 (in|dari) 100/.test((document.getElementById('d-places') || {}).textContent || ''), null, 'no places to check and no line saying why', 10000);
  /* Not a pilot village: one line about BMKG and radar, no 2023 replay list. */
  await t.waitVisible('#d-empty', 'non-pilot village has no line about BMKG and radar planting dates');
  const line = await t.text('#d-empty');
  t.ok(/32/.test(line) && /BMKG/.test(line), 'the pilot-only line does not name BMKG and the 32 pilot villages: ' + line);
  t.ok(!(await t.page.locator('#sub-visit [data-field]').isVisible().catch(() => false)), 'a non-pilot village shows the pilot visit list');
  /* Share and print. */
  const wa = await t.page.locator('#c-wa').getAttribute('href');
  t.ok(/^https:\/\/wa\.me\/\?text=/.test(wa || '') && decodeURIComponent(wa).includes(v.name), 'WhatsApp link missing or without the village name');
  await t.waitVisible('#c-print', 'no print button for the village');
  /* No sideways scroll on a phone. */
  const over = await t.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  t.ok(over <= 1, 'page scrolls sideways by ' + over + ' px');
}

async function csvFrom(t, buttonSel, textareaSel) {
  const dl = t.page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await t.click(buttonSel, 'CSV export');
  const d = await dl;
  let text = null;
  if (d) {
    const p = await d.path().catch(() => null);
    if (p) text = require('fs').readFileSync(p, 'utf8');
  }
  if (!text) text = await t.page.locator(textareaSel).inputValue().catch(() => '');
  return text || '';
}

module.exports = [
  T('grobogan', 'Non-pilot village in Grobogan from the Desa search', async (t) => {
    await searchAndOpen(t, GROBOGAN);
    await checkVillagePage(t, GROBOGAN);
  }),
  T('karawang', 'Non-pilot village in Karawang from the Desa search', async (t) => {
    await searchAndOpen(t, KARAWANG);
    await checkVillagePage(t, KARAWANG);
  }),
  T('pilot', 'Pilot village keeps the 2023 replay list, BMKG and planting tabs', async (t) => {
    await openDesa(t, '#desa/' + S.VILLAGE.kode);
    await t.waitVisible('#v-desa', 'pilot village page not visible');
    await t.waitVisible('#sub-visit [data-field]', 'pilot visit list missing');
    await t.waitVisible('#v-desa [data-sub="wx"]', 'pilot BMKG tab missing');
    await t.waitVisible('#v-desa [data-sub="plant"]', 'pilot planting tab missing');
    await t.waitFn(() => { const e = document.querySelector('#d-season .chance .cv .v'); return e && /\d/.test(e.textContent); }, null, 'pilot village has no latest estimate', 15000);
    t.ok(await t.page.locator('#d-empty').isHidden(), 'pilot village shows the non-pilot line');
    t.ok(/Uji coba|Pilot/.test(await t.text('#d-model')), 'pilot village is not marked as the pilot model');
  }),
  T('ranking', 'Village ranking inside a kabupaten and kecamatan', async (t) => {
    await openDesa(t);
    await t.waitVisible('#rk-kab', 'no kabupaten picker in the village ranking');
    await t.page.selectOption('#rk-kab', '33.15');
    await t.waitFn(() => document.querySelectorAll('#rk-body [data-kode^="33.15."]').length >= 10, null, 'ranking for Grobogan lists fewer than 10 villages', 10000);
    const vals = await t.page.$$eval('#rk-body button[data-kode] .c b', (els) => els.map((e) => Number(e.textContent.replace(',', '.').replace('<', ''))));
    t.ok(vals.every((v, i) => i === 0 || v <= vals[i - 1] + 1e-9), 'ranking is not ordered by chance: ' + vals.slice(0, 8).join(' '));
    await t.page.selectOption('#rk-kec', '33.15.16');
    await t.waitFn(() => { const b = document.querySelectorAll('#rk-body [data-kode]'); return b.length >= 3 && [...b].every((x) => x.dataset.kode.indexOf('33.15.16.') === 0); }, null, 'kecamatan Godong filter does not work', 10000);
    await t.click(t.page.locator('#rk-body [data-kode]').first(), 'first ranked village');
    await t.waitVisible('#v-desa', 'ranked village does not open');
    await t.waitVisible('#cmap canvas', 'ranked village has no cell map', 15000);
  }),
  T('menu', 'Visit plan and Weekly report two clicks from the main menu', async (t) => {
    for (const [hash, view] of [['#rencana', '#v-rencana'], ['#laporan', '#v-laporan']]) {
      t.clicks = 0;
      await S.openMain(t);
      await t.click(await S.menuItem(t, 'desa'), 'menu desa');
      await S.waitDesaReady(t);
      await t.click(t.page.locator('.dnav a[href="' + hash + '"]'), 'Desa row ' + hash);
      await t.waitVisible(view, view + ' not visible');
      t.ok(t.clicks <= 2, hash + ' needed ' + t.clicks + ' clicks');
    }
  }, { variants: ['desktop-en', 'mobile-id'] }),
  T('plan', 'Visit plan, 3 villages, route order, CSV, kept after reload', async (t) => {
    await openDesa(t, '#rencana');
    await t.page.evaluate(() => localStorage.removeItem('tgd-plan'));
    await t.page.reload({ waitUntil: 'domcontentloaded' });
    await S.waitDesaReady(t);
    await t.waitVisible('#p-q', 'visit plan has no village search');
    for (const v of [GROBOGAN, KARAWANG, { kode: S.VILLAGE.kode, q: S.VILLAGE.name }]) {
      await t.page.locator('#p-q').fill(v.q);
      const add = t.page.locator('#p-hits [data-padd="' + v.kode + '"]');
      await t.waitVisible(add, 'visit plan search does not offer ' + v.kode);
      await t.click(add, 'add ' + v.kode);
    }
    await t.waitFn(() => document.querySelectorAll('#p-out .plan > li.pv').length === 3, null, 'visit plan does not list 3 villages', 15000);
    /* Route order: stops 1, 2, 3, each village with Maps links for its places. */
    const stops = await t.page.$$eval('#p-out .plan .stop', (els) => els.map((e) => e.textContent.trim()));
    t.ok(stops.slice().sort().join() === '1,2,3', 'route stops are ' + stops.join(','));
    t.ok(await t.page.locator('#p-out a[href^="https://maps.google.com/?q="]').count() >= 3, 'fewer than 3 Google Maps links in the plan');
    const route = await t.page.locator('#p-route').getAttribute('href');
    t.ok(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&origin=/.test(route || ''), 'no Google Maps route link');
    const wa = await t.page.locator('#p-wa').getAttribute('href');
    t.ok(/^https:\/\/wa\.me\/\?text=/.test(wa || '') && decodeURIComponent(wa).includes('Godong'), 'WhatsApp export missing or incomplete');
    const csv = await csvFrom(t, '#p-csv', '#p-text');
    const lines = csv.trim().split('\n');
    t.ok(/^stop,priority,kode,desa/.test(lines[0]), 'CSV header is ' + lines[0]);
    for (const k of [GROBOGAN.kode, KARAWANG.kode, S.VILLAGE.kode]) t.ok(lines.some((l) => l.includes(k)), 'CSV has no row for ' + k);
    t.ok(lines.length >= 4, 'CSV has ' + (lines.length - 1) + ' rows');
    /* Priority order and places per village. */
    await t.click('#p-opts [data-po="prio"]', 'priority order');
    await t.waitFn(() => document.querySelector('#p-opts [data-po="prio"]').getAttribute('aria-pressed') === 'true', null, 'priority order not switched on');
    await t.click('#p-opts [data-pn="1"]', 'one place per village');
    await t.waitFn(() => [...document.querySelectorAll('#p-out .plan > li.pv')].every((li) => li.querySelectorAll('.places li').length <= 1), null, 'places per village not applied');
    await t.waitVisible('#p-print', 'no print button in the plan');
    /* Kept on this phone. */
    await t.page.reload({ waitUntil: 'domcontentloaded' });
    await S.waitDesaReady(t);
    await t.waitFn(() => document.querySelectorAll('#p-out .plan > li.pv').length === 3, null, 'visit plan lost after reload', 15000);
  }),
  T('report', 'Weekly report from 2 saved field checks, CSV and print', async (t) => {
    await t.context.grantPermissions([]);
    await openDesa(t, '#cek');
    /* Start clean: delete the checks this browser profile may hold. */
    await t.page.evaluate(async () => { for (const c of await Checks.all()) await Checks.del(c.record_id); });
    /* Check 1 from a place on a village page. */
    await t.goto('desa/#desa/' + GROBOGAN.kode);
    await S.waitDesaReady(t);
    const chk = t.page.locator('#d-places [data-chk="0"]');
    await t.waitVisible(chk, 'no Record check button at the first place', 15000);
    await t.click(chk, 'record check at place 1');
    await t.waitVisible('#c-form', 'field check form did not open from the place');
    const pid = await t.page.locator('#c-form input[name="point_id"]').inputValue();
    t.ok(pid === 'SEL-1', 'form point is ' + pid + ', expected SEL-1');
    await t.page.locator('#c-form input[name="kondisi_sekarang"][value="belum_tanam"]').check();
    await t.page.locator('#c-form input[name="sumber_air"][value="pompa"]').check();
    await t.page.locator('#c-form textarea[name="tindakan"]').fill('Atur giliran pompa dengan P3A');
    await t.page.locator('#c-form input[name="pengamat"]').fill('QA');
    await t.click('#c-form button[type="submit"]', 'save check 1');
    await t.waitFn(() => document.getElementById('c-form').hidden, null, 'check 1 not saved');
    /* Check 2, a new field from the check page. */
    await t.click('#c-new', 'new check');
    await t.waitVisible('#c-form', 'new check form did not open');
    await t.page.locator('#c-form input[name="point_id"]').fill('BARU-1');
    await t.page.locator('#c-form input[name="kondisi_sekarang"][value="tanam"]').check();
    await t.click('#c-form button[type="submit"]', 'save check 2');
    await t.waitFn(() => document.getElementById('c-form').hidden, null, 'check 2 not saved');
    const n = await t.page.evaluate(async () => (await Checks.all()).length);
    t.ok(n === 2, n + ' checks saved, expected 2');
    /* The weekly report. */
    await t.click(t.page.locator('.dnav a[href="#laporan"]'), 'weekly report');
    await t.waitVisible('#v-laporan', 'weekly report not visible');
    await t.waitVisible('#r-week', 'no week picker');
    const nums = await t.page.$$eval('#r-out dl.strip dd', (els) => els.map((e) => e.textContent.trim()));
    t.ok(nums[0] === '2' && nums[1] === '2', 'report summary is ' + nums.join(' | ') + ', expected 2 checks and 2 fields');
    t.ok(await t.page.locator('#r-out .wrl > li').count() === 2, 'report does not list 2 visits');
    const body = await t.text('#r-out');
    t.ok(body.includes('Atur giliran pompa dengan P3A'), 'the action is not in the report');
    t.ok(body.includes('Godong'), 'the village name is not in the report');
    const csv = await csvFrom(t, '#r-csv', '#r-text');
    const lines = csv.trim().split('\n');
    t.ok(lines.length === 3, 'report CSV has ' + (lines.length - 1) + ' rows, expected 2');
    t.ok(lines.some((l) => l.includes('SEL-1')) && lines.some((l) => l.includes('BARU-1')), 'report CSV misses a visit');
    /* Print layout: fill the print area without opening the dialog. */
    await t.page.evaluate(() => { window.print = () => { window.__printed = true; }; });
    await t.click('#r-print', 'print report');
    await t.waitFn(() => window.__printed && document.querySelector('#print .wr table'), null, 'print layout not built');
    const pr = await t.text('#print');
    t.ok(/(Weekly field visit report|Laporan kunjungan lapangan mingguan)/.test(await t.page.locator('#print h1').textContent()) && pr.length > 0, 'print layout has no title');
  }),
  T('console', 'No own errors on the new Desa routes', async (t) => {
    for (const r of ['desa/#desa/' + GROBOGAN.kode, 'desa/#desa/' + KARAWANG.kode, 'desa/#rencana', 'desa/#laporan', 'desa/#desa/' + S.VILLAGE.kode]) {
      await t.goto(r);
      await t.page.waitForTimeout(2500);
    }
    const s = t.sink;
    const own = [...new Set([...s.pageErrors.map((x) => 'page error ' + x), ...s.consoleErrors.map((x) => 'console ' + x),
      ...s.ownFailed.map((x) => 'request failed ' + x), ...s.ownHttp.map((x) => 'HTTP ' + x)])];
    t.ok(!own.length, own.length + ' own errors: ' + own.slice(0, 6).join(' | '));
  }),
];
