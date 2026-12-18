#!/usr/bin/env node
'use strict';
/* TailGuard end-to-end test runner.
 *
 *   node tests/run.js [--base URL] [--only name[,name]] [--variant desktop-en,...]
 *                     [--workers N (default 2)] [--block-external] [--json file] [--artifacts dir]
 *                     [--no-unit] [--list]
 *
 * Starts no server: it expects the site at --base (default http://localhost:8101/).
 * Every test runs at desktop 1280x800 and mobile 360x740 (touch), each in EN
 * and ID, unless the test limits itself (e.g. the phone speed test). Prints a
 * PASS/FAIL table and exits 1 when anything fails.
 *
 * --only takes test names or prefixes: --only inv.desa  --only bug.a-same-level,basemap
 */
const path = require('path');
const fs = require('fs');
const { spawnSync } = require('child_process');
const { chromium } = require('playwright');
const H = require('./lib/harness');

/* ----------------------------------------------------------- arguments */
const argv = process.argv.slice(2);
const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : def; };
const flag = (name) => argv.includes('--' + name);
let BASE = opt('base', process.env.TG_BASE || 'http://localhost:8101/');
if (!BASE.endsWith('/')) BASE += '/';
const ONLY = (opt('only', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const VARIANT_FILTER = (opt('variant', '') || '').split(',').map((s) => s.trim()).filter(Boolean);
const WORKERS = Math.max(1, Number(opt('workers', 2)));
const TIMEOUT = Number(opt('timeout', 120000));
const ARTIFACTS = opt('artifacts', path.join(require('os').tmpdir(), 'tg-test-artifacts'));
const JSON_OUT = opt('json', null);
const BLOCK_EXTERNAL = flag('block-external');

const VARIANTS = [
  { id: 'desktop-en', vp: 'desktop', lang: 'en' },
  { id: 'desktop-id', vp: 'desktop', lang: 'id' },
  { id: 'mobile-en', vp: 'mobile', lang: 'en' },
  { id: 'mobile-id', vp: 'mobile', lang: 'id' },
];

/* --------------------------------------------------------------- tests */
const TESTS = [
  ...require('./e2e/routes'),
  ...require('./e2e/inventory'),
  ...require('./e2e/bugs'),
  ...require('./e2e/console'),
  ...require('./e2e/map2'),
  ...require('./e2e/report'),
  ...require('./e2e/desa2'),
  ...require('./e2e/extras'),
  ...require('./e2e/late'),
];
const UNIT = { name: 'unit.level', group: 'unit', row: 'js/level.js (window.TGLevel) unit tests, node --test' };

const matches = (name) => !ONLY.length || ONLY.some((o) => name === o || name.startsWith(o.endsWith('.') ? o : o + '.') || name.startsWith(o));

if (flag('list')) {
  [...TESTS, UNIT].forEach((x) => console.log(x.name.padEnd(28) + ' ' + (x.row || '')));
  process.exit(0);
}

/* ---------------------------------------------------------------- run */
async function runJob(browser, test, v) {
  const sink = H.newSink();
  const context = await H.makeContext(browser, { vp: v.vp, lang: v.lang, base: BASE, blockExternal: BLOCK_EXTERNAL });
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  H.attachCollectors(page, BASE, sink);
  context.on('page', (p) => { if (p !== page) H.attachCollectors(p, BASE, sink); });
  const t = H.makeT({ page, context, base: BASE, lang: v.lang, vp: v.vp, sink, browser, args: argv });
  const t0 = Date.now();
  let status = 'PASS', reason = '';
  try {
    let timer;
    await Promise.race([
      test.run(t),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new H.TestFailure('timed out after ' + TIMEOUT / 1000 + ' s')), TIMEOUT); }),
    ]).finally(() => clearTimeout(timer));
    if (test.maxClicks !== undefined && t.clicks > test.maxClicks) throw new H.TestFailure('needed ' + t.clicks + ' clicks, limit ' + test.maxClicks);
    if (t.warnings.length) status = 'WARN';
  } catch (e) {
    if (e instanceof H.TestSkip) { status = 'SKIP'; reason = e.message; }
    else {
      status = 'FAIL';
      reason = e instanceof H.TestFailure ? e.message : 'error: ' + (e.message || String(e)).split('\n')[0];
      try {
        fs.mkdirSync(ARTIFACTS, { recursive: true });
        await page.screenshot({ path: path.join(ARTIFACTS, test.name + '_' + v.id + '.png') });
      } catch (err) { /* page gone */ }
    }
  }
  /* Own errors seen during any test are shown with it, without failing it
     (console.* tests are the ones that fail on them). */
  if (!/^console\./.test(test.name)) {
    const own = [...new Set([...sink.pageErrors.map((x) => 'page error ' + x), ...sink.consoleErrors.map((x) => 'console ' + x)])];
    own.slice(0, 3).forEach((x) => t.warnings.push(x));
  }
  await context.close().catch(() => {});
  return { test: test.name, group: test.group, row: test.row, variant: v.id, status, reason, ms: Date.now() - t0, clicks: t.clicks,
    warnings: t.warnings, notes: t.notes, external: [...new Set(sink.external.map((x) => x.split(' ').slice(0, 2).join(' ')))] };
}

async function pool(jobs, n, fn) {
  const out = []; let at = 0;
  await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, async () => {
    while (at < jobs.length) { const j = jobs[at++]; out.push(await fn(j)); }
  }));
  return out;
}

function runUnit() {
  const dir = path.join(__dirname, 'unit');
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', path.join(dir, '*.test.js')], { encoding: 'utf8', env: { ...process.env, TG_BASE: BASE } });
  const out = (r.stdout || '') + (r.stderr || '');
  const skipped = /(#|ℹ) skipped [1-9]/.test(out) && /(#|ℹ) pass 0\b/.test(out);
  const lines = out.split('\n').filter((l) => /✖|not ok|SKIP|skip|# (pass|fail|skipped)/i.test(l)).slice(0, 12);
  return { test: UNIT.name, group: 'unit', row: UNIT.row, variant: 'node', status: r.status === 0 ? (skipped ? 'SKIP' : 'PASS') : 'FAIL',
    reason: r.status === 0 ? (skipped ? 'js/level.js not found, unit tests skipped' : '') : lines.join(' | '), warnings: [], notes: lines, external: [], ms: 0 };
}

function pad(s, n) { s = String(s); return s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length); }

function report(results) {
  const names = [...new Set(results.map((r) => r.test))];
  const cols = [...VARIANTS.map((v) => v.id), 'node'].filter((c) => results.some((r) => r.variant === c));
  const W = Math.max(28, ...names.map((n) => n.length + 1));
  const line = pad('test', W) + cols.map((c) => pad(c, 11)).join('');
  console.log('\n' + line + '\n' + '-'.repeat(line.length));
  for (const n of names) {
    console.log(pad(n, W) + cols.map((c) => { const r = results.find((x) => x.test === n && x.variant === c); return pad(r ? r.status : '-', 11); }).join(''));
  }
  const fails = results.filter((r) => r.status === 'FAIL');
  if (fails.length) {
    console.log('\nFAILURES');
    const byTest = new Map();
    fails.forEach((f) => { const k = f.test + ' :: ' + f.reason; byTest.set(k, (byTest.get(k) || []).concat(f.variant)); });
    for (const [k, vs] of byTest) console.log('  ' + k + '  [' + vs.join(', ') + ']');
  }
  const notes = new Map();
  results.forEach((r) => [...r.notes.map((x) => 'note ' + x), ...r.warnings.map((x) => 'warn ' + x)].forEach((x) => { const k = r.test + ' :: ' + x; notes.set(k, (notes.get(k) || []).concat(r.variant)); }));
  if (notes.size) {
    console.log('\nNOTES AND WARNINGS');
    let shown = 0;
    for (const [k, vs] of notes) { if (shown++ < 120) console.log('  ' + k.slice(0, 220) + '  [' + vs.join(', ') + ']'); }
    if (notes.size > 120) console.log('  ... ' + (notes.size - 120) + ' more (see --json)');
  }
  const ext = new Map();
  results.forEach((r) => r.external.forEach((x) => ext.set(x, (ext.get(x) || 0) + 1)));
  if (ext.size) {
    console.log('\nEXTERNAL FAILURES (listed, not failed)');
    [...ext.entries()].sort((a, b) => b[1] - a[1]).forEach(([k, n]) => console.log('  ' + k + '  (' + n + ' tests)'));
  }
  const c = (s) => results.filter((r) => r.status === s).length;
  console.log('\n' + results.length + ' runs: ' + c('PASS') + ' pass, ' + c('WARN') + ' pass with warnings, ' + c('FAIL') + ' fail, ' + c('SKIP') + ' skipped');
  if (fails.length) console.log('Screenshots of failures in ' + ARTIFACTS);
}

(async () => {
  try {
    const r = await fetch(BASE);
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } catch (e) {
    console.error('No site at ' + BASE + ' (' + e.message + '). Start one first, e.g. python3 -m http.server 8101');
    process.exit(2);
  }
  const tests = TESTS.filter((x) => matches(x.name));
  const jobs = [];
  for (const test of tests) {
    for (const v of VARIANTS) {
      if (VARIANT_FILTER.length && !VARIANT_FILTER.includes(v.id)) continue;
      if (test.variants && !test.variants.includes(v.vp) && !test.variants.includes(v.id)) continue;
      jobs.push({ test, v });
    }
  }
  console.log('TailGuard tests against ' + BASE + ', ' + jobs.length + ' runs, ' + WORKERS + ' workers' + (BLOCK_EXTERNAL ? ', external hosts blocked' : ''));
  const browser = await chromium.launch();
  const results = [];
  const step = async (j) => {
    const r = await runJob(browser, j.test, j.v);
    process.stdout.write(pad(r.status, 5) + ' ' + pad(r.test, 30) + pad(r.variant, 11) + (r.ms / 1000).toFixed(1) + ' s' + (r.reason ? '  ' + r.reason.slice(0, 140) : '') + '\n');
    return r;
  };
  results.push(...await pool(jobs.filter((j) => !j.test.serial), WORKERS, step));
  for (const j of jobs.filter((x) => x.test.serial)) results.push(await step(j));
  await browser.close();
  if (!flag('no-unit') && matches(UNIT.name)) results.push(runUnit());
  const order = [...TESTS, UNIT].map((x) => x.name);
  results.sort((a, b) => order.indexOf(a.test) - order.indexOf(b.test) || a.variant.localeCompare(b.variant));
  report(results);
  if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, when: new Date().toISOString(), results }, null, 1));
  process.exit(results.some((r) => r.status === 'FAIL') ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(3); });
