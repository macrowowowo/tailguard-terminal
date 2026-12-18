'use strict';
/* Late batch: the landing page, WhatsApp message drafts in Desa and the
 * consent tick of the field check.
 *
 *   late.start          start.html in EN and ID at 1280 and 360: research
 *                       numbers match java.json, coverage counts match the
 *                       data files, no colon, semicolon or em dash, fits the
 *                       screen, language and palette switch, no own errors
 *   late.start-demo     the kabupaten picker changes the 1 June and 30 June
 *                       chance and rank (checked against districts files), the
 *                       top villages belong to that kabupaten and open in Desa
 *   late.start-links    every link of the page resolves on the site, the
 *                       contact link is the public issues page, no form
 *   late.wa-pilot       Sukamulya (pilot), the four drafts, editable, wa.me
 *                       link follows the edit, BMKG weather, no Open-Meteo
 *   late.wa-nonpilot    Godong (not pilot) with the Open-Meteo host blocked,
 *                       the weather draft has no weather and the screen says so
 *   late.wa-openmeteo   Godong with a fixed stand-in Open-Meteo answer, the
 *                       draft sums the rain and names the hottest day
 *   late.wa-plan        the visit plan, one message for its villages in the
 *                       plan's order, parts switch on and off
 *   late.consent        the consent tick is off by default, stored with the
 *                       check, exported as the last CSV column setuju_publik
 */
const S = require('../lib/site');

const T = (name, row, run, extra) => ({ name: 'late.' + name, group: 'late', row, run, ...(extra || {}) });
const PILOT = { kode: S.VILLAGE.kode, name: S.VILLAGE.name };          // Sukamulya, Indramayu
const NONPILOT = { kode: '33.15.16.2026', name: 'Godong' };            // Grobogan
const OPEN_METEO = /open-meteo\.com/;

const H1 = { en: 'TailGuard, dry-season rice shortfall in Java', id: 'TailGuard, kekurangan tanam padi musim kemarau di Jawa' };
const loc = (lang) => (lang === 'en' ? 'en-US' : 'id-ID');
const dec2 = (v, lang) => (Math.round(v * 100 + 1e-9) / 100).toFixed(2).replace('.', lang === 'en' ? '.' : ',');
const big = (v, lang) => Math.round(v).toLocaleString(loc(lang));
const in100num = (x, lang) => {
  const v = x < 0.095 ? Math.round(x * 1000) / 10 : Math.round(x * 100);
  return v.toLocaleString(loc(lang), { maximumFractionDigits: 1 });
};

/* Visible text that breaks the UI text rule. Links written out and clock
   times are left out (same rule as extras.js). */
async function ruleBreaks(page, sel) {
  return page.evaluate((root) => {
    const bad = [];
    const walk = (n) => {
      for (const ch of n.childNodes) {
        if (ch.nodeType === 3) {
          const pe = ch.parentElement;
          if (pe.closest('pre, code, script, style, [hidden], textarea')) continue;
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
/* The same rule for a drafted message. */
const textBreaks = (s) => s.split('\n').map((l) => l.replace(/https?:\/\/\S+/g, '')).filter((l) => /[:;\u2014]/.test(l));

function ownErrors(t) {
  const s = t.sink;
  return [...new Set([...s.pageErrors.map((x) => 'page error ' + x), ...s.consoleErrors.map((x) => 'console ' + x),
    ...s.ownFailed.map((x) => 'request failed ' + x), ...s.ownHttp.map((x) => 'HTTP ' + x)])];
}
async function noOverflow(t, what) {
  const o = await t.page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  t.ok(o.sw <= o.cw + 1, what + ' is wider than the screen (' + o.sw + ' px on ' + o.cw + ' px)');
}
const getJSON = async (t, p) => (await t.page.request.get(t.url(p))).json();

/* ------------------------------------------------------------ start.html */
async function openStart(t) {
  await t.goto('start.html');
  await t.waitFn(() => document.querySelectorAll('#st-res-t tbody tr[data-set="test"]').length === 2
    && document.querySelectorAll('#st-counts-kv tr').length === 4
    && /\d/.test((document.querySelector('#st-counts-kv tr[data-k="villages"] td') || {}).textContent || '')
    && document.querySelectorAll('#st-demo-t td[data-v="chance"]').length >= 1
    && document.querySelectorAll('#st-top-list a').length === 3, null, 'start.html did not finish rendering', 20000);
}

const start = T('start', 'start.html renders in EN and ID, numbers from the data files, rule text, fits the screen, no errors', async (t) => {
  await openStart(t);
  const L = t.lang, other = L === 'en' ? 'id' : 'en';
  t.ok(await t.page.evaluate(() => document.documentElement.lang) === L, 'start.html did not open in the saved language ' + L);
  t.ok((await t.text('h1')) === H1[L], 'heading is "' + (await t.text('h1')) + '"');
  /* Results, exactly the numbers of java.json. */
  const J = await getJSON(t, 'java/data/java.json');
  const lead = (c) => J.lead.find((r) => r.cut === c);
  for (const [set, c, r] of [['test', '0601', lead('0601')], ['test', '0630', lead('0630')], ['later', '0601', J.later.cut['0601']], ['later', '0630', J.later.cut['0630']]]) {
    const cells = await t.page.locator('#st-res-t tbody tr[data-set="' + set + '"][data-cut="' + c + '"] td').allInnerTexts();
    t.ok(cells[1] === dec2(r.m, L) && cells[2] === dec2(r.r, L), set + ' ' + c + ' results row shows ' + cells.join(' | ') + ', java.json has ' + r.m + ' and ' + r.r);
    t.ok(cells[3].includes(String(r.won)) && cells[3].includes(String(r.T)), set + ' ' + c + ' regions ahead shows "' + cells[3] + '", java.json has ' + r.won + ' of ' + r.T);
  }
  const res = await t.text('#st-results');
  t.ok(/2027/.test(res) && /Tasikmalaya/.test(res), 'results box does not name the first field check (Tasikmalaya, 2027)');
  t.ok(String(J.later.cut['0601'].T) && res.includes(big(J.later.cut['0601'].T, L)), 'results box does not show the later check on ' + J.later.cut['0601'].T + ' tiles');
  /* Coverage, counted from the files. Static, no animated counters. */
  const idx = await getJSON(t, 'desa/data/villages/index.json');
  const scored = idx.d.filter((r) => r[2] & 1).length;
  const vill = await t.text('#st-counts-kv tr[data-k="villages"] td');
  t.ok(vill.includes(big(scored, L)) && vill.includes(big(idx.d.length, L)), 'villages count shows "' + vill + '", the index has ' + scored + ' of ' + idx.d.length);
  const cells = await t.text('#st-counts-kv tr[data-k="cells"] td');
  t.ok(cells === big(J.n_map['2026'], L), 'rice cells count shows "' + cells + '", java.json n_map has ' + J.n_map['2026']);
  const d30 = await getJSON(t, 'java/data/districts.json');
  const kabN = Object.keys(d30.years['2026'].kab).length;
  t.ok((await t.text('#st-counts-kv tr[data-k="kab"] td')) === big(kabN, L), 'kabupaten count is not ' + kabN);
  const c1 = await t.text('#st-counts'); await t.page.waitForTimeout(400);
  t.ok(c1 === await t.text('#st-counts'), 'coverage numbers change on screen (counters must be static)');
  /* Buttons, limits, contact. */
  for (const [id, href] of [['st-go-map', './#map'], ['st-go-desa', 'desa/'], ['st-go-field', './#field']]) {
    t.ok(await t.page.locator('#' + id).getAttribute('href') === href, '#' + id + ' does not link to ' + href);
  }
  const lim = (await t.text('#st-limits')).toLowerCase();
  for (const w of (L === 'en' ? ['fertiliser', 'tengkulak', 'ppl', 'insurance', 'puso', 'land'] : ['pupuk', 'tengkulak', 'ppl', 'asuransi', 'puso', 'lahan'])) {
    t.ok(lim.includes(w), 'limits box does not name "' + w + '"');
  }
  t.ok(await t.page.locator('form, input[type=email], a[href^="mailto:"]').count() === 0, 'start.html has a form or an email address');
  const bad = await ruleBreaks(t.page, 'body');
  t.ok(!bad.length, 'text with a colon, semicolon or em dash: ' + bad.slice(0, 4).join(' | '));
  await noOverflow(t, 'start.html');
  /* Language switch and back, every rendered part follows. */
  await t.click('#lang-' + other, 'language ' + other);
  await t.waitFn((h) => document.querySelector('h1').textContent === h, H1[other], 'heading did not switch to ' + other);
  t.ok(await t.page.evaluate(() => localStorage.getItem('tailguard-lang')) === other, 'language not saved for the main site');
  const cellsO = await t.page.locator('#st-res-t tbody tr[data-set="test"][data-cut="0601"] td').allInnerTexts();
  t.ok(cellsO[1] === dec2(lead('0601').m, other), 'results table did not follow the language switch, shows ' + cellsO[1]);
  const bad2 = await ruleBreaks(t.page, 'body');
  t.ok(!bad2.length, '(' + other + ') text with a colon, semicolon or em dash: ' + bad2.slice(0, 4).join(' | '));
  await noOverflow(t, 'start.html (' + other + ')');
  await t.click('#lang-' + L, 'language ' + L);
  await t.waitFn((h) => document.querySelector('h1').textContent === h, H1[L], 'heading did not switch back');
  /* Palette, both ways, still fits. */
  const before = await t.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  await t.click('#theme-toggle', 'palette');
  const after = await t.page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  t.ok(after && after !== before, 'palette button did not switch the palette');
  await noOverflow(t, 'start.html (' + after + ')');
  await t.click('#theme-toggle', 'palette back');
  const errs = ownErrors(t);
  t.ok(!errs.length, errs.length + ' own errors on start.html: ' + errs.slice(0, 6).join(' | '));
});

const startDemo = T('start-demo', 'start.html demo, picking a kabupaten changes its chance and rank, top villages open in Desa', async (t) => {
  await openStart(t);
  const L = t.lang;
  const d01 = await getJSON(t, 'java/data/districts_0601.json');
  const d30 = await getJSON(t, 'java/data/districts.json');
  const standing = (dist, code) => {
    const Y = dist.years['2026'].kab, ch = (v) => (v[0] ? v[4] / v[0] : -1);
    const order = Object.keys(Y).filter((k) => Y[k][0]).sort((a, b) => ch(Y[b]) - ch(Y[a]) || (a < b ? -1 : 1));
    return { c: ch(Y[code]), rank: order.indexOf(code) + 1, n: order.length };
  };
  const read = async () => ({
    a: await t.text('#st-demo-t tr[data-cut="0601"] td[data-v="chance"]'), ar: await t.text('#st-demo-t tr[data-cut="0601"] td[data-v="rank"]'),
    b: await t.text('#st-demo-t tr[data-cut="0630"] td[data-v="chance"]'), br: await t.text('#st-demo-t tr[data-cut="0630"] td[data-v="rank"]'),
  });
  const expect = (got, code) => {
    for (const [k, kr, dist] of [['a', 'ar', d01], ['b', 'br', d30]]) {
      const s = standing(dist, code);
      t.ok(got[k].includes(in100num(s.c, L)), code + ' ' + k + ' chance shows "' + got[k] + '", the districts file gives ' + in100num(s.c, L));
      t.ok(got[kr].includes(String(s.rank)) && got[kr].includes(String(s.n)), code + ' rank shows "' + got[kr] + '", the districts file gives ' + s.rank + ' of ' + s.n);
    }
  };
  const first = await t.page.locator('#st-kab').inputValue();
  const r1 = await read();
  expect(r1, first);
  /* Another kabupaten: Grobogan. */
  const code = first === '33.15' ? '32.12' : '33.15';
  await t.page.selectOption('#st-kab', code);
  await t.waitFn((v) => (document.querySelector('#st-demo-t tr[data-cut="0630"] td[data-v="rank"]') || {}).textContent !== v, r1.br, 'demo numbers did not change after picking ' + code);
  const r2 = await read();
  t.ok(JSON.stringify(r1) !== JSON.stringify(r2), 'demo numbers are the same for ' + first + ' and ' + code);
  expect(r2, code);
  await t.waitFn((c) => { const a = [...document.querySelectorAll('#st-top-list a')]; return a.length === 3 && a.every((x) => x.dataset.kode.startsWith(c + '.')); }, code,
    'top villages are not 3 villages of ' + code, 15000);
  const tops = await t.page.locator('#st-top-list a').evaluateAll((as) => as.map((a) => ({ href: a.getAttribute('href'), kode: a.dataset.kode, name: a.textContent.trim() })));
  tops.forEach((x) => t.ok(x.href === 'desa/#desa/' + x.kode && /^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(x.kode), 'top village link ' + x.href + ' is not a Desa village link'));
  /* The highest chance of the kabupaten file comes first. */
  const kf = await getJSON(t, 'desa/data/villages/' + code + '.json');
  const cut = ['0601', '0630'].find((c) => kf.cutoffs.indexOf(c) >= 0);
  const best = kf.d.filter((v) => v.n && v.n[cut] > 0).reduce((m, v) => (v.chance[cut] > m ? v.chance[cut] : m), -1);
  const firstRec = kf.d.find((v) => v.kode === tops[0].kode);
  t.ok(firstRec && firstRec.chance[cut] === best, 'first top village ' + tops[0].kode + ' is not the highest chance in ' + code);
  /* Open it in Desa. */
  await t.click('#st-top-list a >> nth=0', 'top village 1');
  await t.page.waitForURL(/desa\/#desa\//, { timeout: 15000 });
  await S.waitDesaReady(t);
  await t.waitFn((n) => document.getElementById('d-name').textContent.trim() === n, tops[0].name, 'Desa did not open ' + tops[0].name, 15000);
  const errs = ownErrors(t);
  t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
}, { variants: ['desktop-en', 'mobile-id'] });

const startLinks = T('start-links', 'start.html links resolve on the site, contact is the public issues page', async (t) => {
  await openStart(t);
  const links = await t.page.locator('a[href]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  const own = [...new Set(links.filter((h) => !/^(https?:|mailto:|#)/.test(h)).map((h) => h.split('#')[0] || 'start.html'))];
  for (const p of own) {
    const r = await t.page.request.get(t.url(p.replace(/^\.\//, '') || 'index.html'));
    t.ok(r.status() === 200, 'link ' + p + ' returns ' + r.status());
  }
  const hashes = [...new Set(links.filter((h) => /^\.\/#/.test(h)).map((h) => h.slice(2)))];
  hashes.forEach((h) => t.ok(['#map', '#field', '#districts', '#evidence', '#model', '#pilot'].includes(h), 'unknown main-site route ' + h));
  t.ok(await t.page.locator('#st-contact-link').getAttribute('href') === 'https://github.com/macrowowowo/tailguard-terminal/issues', 'contact link is not the public issues page');
  const ext = [...new Set(links.filter((h) => /^https?:/.test(h)))];
  ext.forEach((h) => t.ok(/^https:\/\//.test(h), 'link is not https ' + h));
  /* Open the map from the page. */
  await t.click('#st-go-map', 'Open the map');
  await t.page.waitForURL(/#map$/, { timeout: 15000 });
}, { variants: ['desktop-en'] });

/* ------------------------------------------------------------ WhatsApp drafts */
/* No service worker in these tests, so the page's own requests meet the
   route below (a worker's requests may not). */
async function noWorker(t) {
  await t.page.addInitScript(() => {
    try { if (navigator.serviceWorker) Object.defineProperty(navigator.serviceWorker, 'register', { value: () => Promise.reject(new Error('qa')) }); } catch (e) { /* */ }
  });
}
async function openVillage(t, v) {
  await t.goto('desa/#desa/' + v.kode);
  await S.waitDesaReady(t);
  await t.waitFn((n) => document.getElementById('d-name').textContent.trim() === n, v.name, 'village page is not ' + v.name, 15000);
  await t.waitVisible('#d-wa .wa-text', 'no WhatsApp block (#d-wa) on the village page', 20000);
}
async function draft(t, box, kind) {
  if (kind) {
    await t.click(box + ' [data-wa-kind="' + kind + '"]', 'draft ' + kind);
    await t.waitFn(([s, k]) => !!document.querySelector(s + ' [data-wa-kind="' + k + '"][aria-pressed="true"]'), [box, kind], 'draft ' + kind + ' not picked');
  }
  await t.waitFn((s) => { const x = document.querySelector(s + ' .wa-text'); return x && !x.disabled && x.value.length > 20; }, box, 'draft ' + (kind || '') + ' is empty', 25000);
  return t.page.evaluate((s) => ({
    text: document.querySelector(s + ' .wa-text').value,
    status: document.querySelector(s + ' .wa-status').textContent,
    href: document.querySelector(s + ' .wa-open').getAttribute('href'),
  }), box);
}
const HONEST = { en: 'Estimate from satellite images, not an official decision.', id: 'Perkiraan dari citra satelit, bukan keputusan resmi.' };
const decodeWa = (href) => decodeURIComponent((href || '').replace(/^https:\/\/wa\.me\/\?text=/, ''));

function commonDraft(t, d, what) {
  t.ok(/^https:\/\/wa\.me\/\?text=/.test(d.href) && decodeWa(d.href) === d.text, what + ' Open WhatsApp link does not carry the text');
  const tb = textBreaks(d.text);
  t.ok(!tb.length, what + ' has a colon, semicolon or em dash: ' + tb.slice(0, 3).join(' | '));
  t.ok(!/undefined|NaN|null|\{[a-z]+\}/.test(d.text), what + ' has an unfilled value: ' + d.text.slice(0, 160));
}

const waPilot = T('wa-pilot', 'WhatsApp drafts on a pilot village (Sukamulya), editable, BMKG weather, KATAM and El Nino, Open-Meteo blocked', async (t) => {
  await noWorker(t);
  let om = 0;
  await t.context.route(OPEN_METEO, (r) => { om++; return r.abort('internetdisconnected'); });
  await openVillage(t, PILOT);
  const L = t.lang;
  /* a, the chance and the places, the same as the page shows. */
  const a = await draft(t, '#d-wa', 'a');
  commonDraft(t, a, 'chance draft');
  t.ok(a.text.includes(PILOT.name) && a.text.includes(HONEST[L]), 'chance draft lacks the village name or the honesty line');
  t.ok(/(in|dari) 100/.test(a.text) && /(30 June|30 Juni|1 June|1 Juni)/.test(a.text), 'chance draft lacks the chance in 100 or the version');
  const pl = await t.page.locator('#d-places a[href^="https://maps.google.com/?q="]').evaluateAll((as) => as.map((x) => x.getAttribute('href')));
  t.ok(pl.length >= 1 && pl.every((h) => a.text.includes(h)), 'chance draft does not carry the Google Maps links of the places to check');
  /* Editable, the link follows the edit. */
  await t.page.locator('#d-wa .wa-text').fill(a.text + '\nQA edit');
  const href = await t.page.locator('#d-wa .wa-open').getAttribute('href');
  t.ok(decodeWa(href).endsWith('QA edit'), 'Open WhatsApp link does not follow the edited text');
  await t.waitVisible('#d-wa .wa-reset', 'no Rebuild button after an edit');
  /* b, the invitation, filled with what the user types. */
  const b0 = await draft(t, '#d-wa', 'b');
  t.ok(b0.status.length > 0, 'invitation draft does not ask for the day and the meeting place');
  await t.page.locator('#d-wa .wa-when').fill('Sabtu 9 Januari 2027, pukul 08.00');
  await t.page.locator('#d-wa .wa-where').fill('Balai desa QA');
  await t.waitFn(() => document.querySelector('#d-wa .wa-text').value.includes('Balai desa QA'), null, 'invitation draft does not carry the meeting place');
  const b = await draft(t, '#d-wa');
  commonDraft(t, b, 'invitation draft');
  t.ok(b.text.includes('Sabtu 9 Januari 2027') && /PPL/.test(b.text) && pl.every((h) => b.text.includes(h)), 'invitation draft lacks the date, PPL or the places');
  /* c, BMKG 3-day forecast for a pilot village. */
  const c = await draft(t, '#d-wa', 'c');
  commonDraft(t, c, 'weather draft');
  const bm = await (await t.page.request.get(t.url('desa/data/live/bmkg/' + PILOT.kode + '.json'))).json().catch(() => null);
  if (bm && bm.response) {
    t.ok(/BMKG/.test(c.text) && !/Open-Meteo/.test(c.text) && /°C/.test(c.text), 'pilot weather draft is not the BMKG forecast: ' + c.text.slice(0, 160));
    t.ok(om === 0, 'a pilot village with a BMKG file asked Open-Meteo');
  } else t.note('no BMKG file for ' + PILOT.kode + ', weather draft ' + c.text.slice(0, 80));
  /* d, planting window. KATAM by name, ONI from the file, no planting date. */
  const d = await draft(t, '#d-wa', 'd');
  commonDraft(t, d, 'planting draft');
  t.ok(/KATAM/.test(d.text) && /Kementerian Pertanian|Ministry of Agriculture/.test(d.text), 'planting draft does not name KATAM Terpadu');
  const oni = await getJSON(t, 'desa/data/live/oni.json').catch(() => null);
  if (oni && oni.latest) {
    const an = Number(oni.latest.anom), s = (an > 0 ? '+' : '') + an.toLocaleString(loc(L), { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    t.ok(d.text.includes(s), 'planting draft does not carry ONI ' + s);
  }
  t.ok(!/(tanam|plant)\w*\s+(pada|on|mulai|from)\s+\d/i.test(d.text), 'planting draft states a planting date: ' + d.text.slice(0, 200));
  t.ok(!/(hama|pest)/i.test(await t.text('#d-wa [data-wa-kind]')), 'there is a pest draft, TailGuard has no pest data');
  const bad = await ruleBreaks(t.page, '#d-wa');
  t.ok(!bad.length, 'WhatsApp block text with a colon, semicolon or em dash: ' + bad.slice(0, 4).join(' | '));
  await noOverflow(t, 'village page with the WhatsApp block');
  const errs = ownErrors(t);
  t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
});

const waNonPilot = T('wa-nonpilot', 'WhatsApp drafts on a non-pilot village (Godong) with Open-Meteo blocked, the weather draft says no weather', async (t) => {
  await noWorker(t);
  let om = 0;
  await t.context.route(OPEN_METEO, (r) => { om++; return r.abort('internetdisconnected'); });
  await openVillage(t, NONPILOT);
  const a = await draft(t, '#d-wa', 'a');
  commonDraft(t, a, 'chance draft');
  t.ok(a.text.includes(NONPILOT.name) && a.text.includes(HONEST[t.lang]), 'chance draft lacks the village name or the honesty line');
  const c = await draft(t, '#d-wa', 'c');
  commonDraft(t, c, 'weather draft');
  t.ok(om >= 1, 'a non-pilot village did not ask Open-Meteo');
  t.ok(!/\d\s*mm|°C/.test(c.text), 'weather draft has weather figures although the forecast was blocked: ' + c.text);
  t.ok(/https:\/\/www\.bmkg\.go\.id/.test(c.text), 'weather draft does not point to BMKG');
  t.ok(c.status.length > 0, 'the screen does not say the forecast could not load');
  const d = await draft(t, '#d-wa', 'd');
  commonDraft(t, d, 'planting draft');
  t.ok(/KATAM/.test(d.text), 'planting draft does not name KATAM');
  await noOverflow(t, 'village page with the WhatsApp block');
  const errs = ownErrors(t);
  t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
});

/* A fixed stand-in answer in Open-Meteo's shape, to test the sums. The test
   sets it, the site never shows it. */
const waOpenMeteo = T('wa-openmeteo', 'Weather draft from an Open-Meteo answer (fixed test answer), rain total and hottest day', async (t) => {
  await noWorker(t);
  await t.context.route(OPEN_METEO, (r) => {
    const u = new URL(r.request().url()), a = u.searchParams.get('start_date');
    const time = [...Array(7)].map((_, i) => new Date(Date.parse(a + 'T00:00:00Z') + i * 864e5).toISOString().slice(0, 10));
    return r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({
      latitude: Number(u.searchParams.get('latitude')), longitude: Number(u.searchParams.get('longitude')),
      daily: { time, precipitation_sum: [0, 1.5, 12, 0, 3.5, null, 0], temperature_2m_max: [31, 33.4, 30, 34.6, 32, 31, 29] } }) });
  });
  await openVillage(t, NONPILOT);
  const c = await draft(t, '#d-wa', 'c');
  commonDraft(t, c, 'weather draft');
  const n = (x) => x.toLocaleString(loc(t.lang), { maximumFractionDigits: 1 });
  t.ok(c.text.includes('Open-Meteo') && c.text.includes(n(17)) && c.text.includes(n(35)), 'weather draft does not sum 17 mm over the 6 days with a figure or name 35 °C: ' + c.text);
  t.ok(/6/.test(c.text), 'weather draft does not say only 6 of 7 days had a rain figure');
});

const waPlan = T('wa-plan', 'Visit plan, one WhatsApp message for its villages in the plan order, parts on and off', async (t) => {
  await noWorker(t);
  await t.context.route(OPEN_METEO, (r) => r.abort('internetdisconnected'));
  await t.page.addInitScript((v) => {
    try { if (!sessionStorage.getItem('qa-plan')) { localStorage.setItem('tgd-plan', JSON.stringify({ v, n: 3, order: 'prio' })); sessionStorage.removeItem('tgd-wa'); sessionStorage.setItem('qa-plan', '1'); } } catch (e) { /* */ }
  }, [PILOT.kode, NONPILOT.kode]);
  await t.goto('desa/#rencana');
  await S.waitDesaReady(t);
  await t.waitFn(() => document.querySelectorAll('#p-out .plan > li.pv').length === 2, null, 'visit plan does not list the 2 villages', 15000);
  await t.waitVisible('#p-wamsg .wa-text', 'no WhatsApp block (#p-wamsg) in the visit plan', 20000);
  const m = await draft(t, '#p-wamsg');
  commonDraft(t, m, 'plan message');
  const order = await t.page.locator('#p-out .plan > li.pv a.more-link').evaluateAll((as) => as.map((a) => a.getAttribute('href').replace('#desa/', '')));
  const names = { [PILOT.kode]: PILOT.name, [NONPILOT.kode]: NONPILOT.name };
  const pos = order.map((k) => m.text.indexOf(names[k] + ','));
  t.ok(pos.every((p) => p >= 0) && pos[0] < pos[1], 'plan message does not list ' + order.map((k) => names[k]).join(', ') + ' in the plan order');
  t.ok((m.text.match(/https:\/\/maps\.google\.com\/\?q=/g) || []).length >= 2 && m.text.includes(HONEST[t.lang]), 'plan message lacks places or the honesty line');
  t.ok(/KATAM/.test(m.text), 'plan message lacks the planting window part');
  /* Weather off: its part leaves the message. */
  const wx = t.lang === 'en' ? 'Weather' : 'Cuaca';
  t.ok(m.text.split('\n').includes(wx), 'plan message has no weather part');
  await t.page.locator('#p-wamsg [data-wa-part="c"]').uncheck();
  await t.waitFn((w) => !document.querySelector('#p-wamsg .wa-text').value.split('\n').includes(w), wx, 'weather part did not leave the message');
  await t.page.locator('#p-wamsg [data-wa-part="c"]').check();
  const bad = await ruleBreaks(t.page, '#p-wamsg');
  t.ok(!bad.length, 'plan WhatsApp block text with a colon, semicolon or em dash: ' + bad.slice(0, 4).join(' | '));
  await noOverflow(t, 'visit plan with the WhatsApp block');
  const errs = ownErrors(t);
  t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
});

/* ------------------------------------------------------------ consent */
const OLD_COLS = ['record_id', 'point_id', 'desa', 'lat', 'lon', 'gps_lat', 'gps_lon', 'gps_acc_m', 'kondisi_sekarang',
  'gadu_2023', 'sumber_air', 'golongan', 'keyakinan', 'cara', 'catatan', 'ada_foto', 'waktu_iso', 'pengamat', 'musim', 'gadu_2026', 'tindakan'];

async function csvFrom(t, buttonSel, textareaSel) {
  const dl = t.page.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await t.click(buttonSel, 'CSV export');
  const d = await dl;
  let text = null;
  if (d) { const p = await d.path().catch(() => null); if (p) text = require('fs').readFileSync(p, 'utf8'); }
  if (!text) text = await t.page.locator(textareaSel).inputValue().catch(() => '');
  return text || '';
}

const consent = T('consent', 'Field check consent tick, off by default, stored, last CSV column setuju_publik', async (t) => {
  await t.context.grantPermissions([]);
  await t.goto('desa/#cek');
  await S.waitDesaReady(t);
  await t.page.evaluate(async () => { for (const c of await Checks.all()) await Checks.del(c.record_id); });
  const save = async (pid, agree) => {
    await t.click('#c-new', 'new check');
    await t.waitVisible('#c-form', 'check form did not open');
    const box = t.page.locator('#c-form input[name="setuju_publik"]');
    await t.waitVisible(box, 'no consent tick in the check form');
    t.ok(!(await box.isChecked()), 'consent tick is on by default');
    const lbl = await t.text('#c-form fieldset.consent label');
    t.ok(lbl === (t.lang === 'en' ? 'I agree this check may be shared openly without names' : 'Setuju data ini dibagikan terbuka tanpa nama'), 'consent label is "' + lbl + '"');
    await t.page.locator('#c-form input[name="point_id"]').fill(pid);
    await t.page.locator('#c-form input[name="kondisi_sekarang"][value="tanam"]').check();
    if (agree) await box.check();
    await t.click('#c-form button[type="submit"]', 'save ' + pid);
    await t.waitFn(() => document.getElementById('c-form').hidden, null, pid + ' not saved');
  };
  await save('QA-NO', false);
  await save('QA-YES', true);
  const recs = await t.page.evaluate(async () => (await Checks.all()).map((c) => [c.point_id, c.setuju_publik]));
  t.ok(JSON.stringify(recs.sort()) === JSON.stringify([['QA-NO', 'tidak'], ['QA-YES', 'ya']]), 'stored consent is ' + JSON.stringify(recs));
  const bad = await ruleBreaks(t.page, '#v-cek');
  t.ok(!bad.length, 'check page text with a colon, semicolon or em dash: ' + bad.slice(0, 4).join(' | '));
  /* CSV, the old columns in their order, then setuju_publik. */
  const csv = await csvFrom(t, '#c-csv', '#c-out');
  const lines = csv.trim().split(/\r?\n/), head = lines[0].split(',');
  t.ok(JSON.stringify(head) === JSON.stringify(OLD_COLS.concat(['setuju_publik'])), 'CSV header is ' + lines[0]);
  const rows = lines.slice(1).map((l) => l.split(','));
  const of = (pid) => (rows.find((r) => r[1] === pid) || [])[head.length - 1];
  t.ok(of('QA-NO') === 'tidak' && of('QA-YES') === 'ya', 'CSV setuju_publik is ' + of('QA-NO') + ' and ' + of('QA-YES'));
  /* Editing keeps the tick. */
  const id = await t.page.evaluate(async () => (await Checks.all()).find((c) => c.point_id === 'QA-YES').record_id);
  await t.click('#c-list [data-edit="' + id + '"]', 'edit QA-YES');
  await t.waitVisible('#c-form', 'edit form did not open');
  t.ok(await t.page.locator('#c-form input[name="setuju_publik"]').isChecked(), 'consent tick lost when editing');
  await t.click('#c-cancel', 'cancel');
  await t.page.evaluate(async () => { for (const c of await Checks.all()) await Checks.del(c.record_id); });
  const errs = ownErrors(t);
  t.ok(!errs.length, errs.length + ' own errors: ' + errs.slice(0, 6).join(' | '));
});

module.exports = [start, startDemo, startLinks, waPilot, waNonPilot, waOpenMeteo, waPlan, consent];
