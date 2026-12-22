'use strict';
/* Unit tests for js/level.js (window.TGLevel), the one function for level,
 * rank and reasons that the map card, select area and My field share.
 *
 * Run: node --test tests/unit
 *
 * js/level.js is loaded in a bare Node vm with a fake `window` (no DOM), the
 * way a plain script tag would run it. If the file does not exist yet, every
 * test is skipped with a clear message.
 *
 * The API is discovered, not assumed: the first function on TGLevel named
 * describe / forCell / cell / of / level / get / info that accepts one of the
 * input shapes below is used. Inputs follow the cell file codes
 * (tools/build_java_map.py): band 0..4 (7 = none), rank fifth 0..4, reason
 * groups 0..5 (7 = none). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const FILE = process.env.TG_LEVEL_FILE || path.join(__dirname, '..', '..', 'js', 'level.js');
const HAVE = fs.existsSync(FILE);
const SKIP = HAVE ? false : 'js/level.js not found (window.TGLevel not built yet)';

function load() {
  const win = { navigator: { language: 'en' }, location: { href: 'http://localhost/' } };
  win.window = win; win.self = win; win.globalThis = win;
  const ctx = vm.createContext({ window: win, self: win, console, Math, JSON, Intl, Number, String, Array, Object });
  vm.runInContext(fs.readFileSync(FILE, 'utf8'), ctx, { filename: 'js/level.js' });
  return win.TGLevel || ctx.TGLevel;
}

const NAMES = ['describe', 'forCell', 'cell', 'of', 'level', 'get', 'info'];
const SHAPES = [
  /* The real API, pinned first: TGLevel.describe({band, q, why}, lang), why as from TGLevel.decodeWhy. */
  (b, q, up, dn, lang) => [{ band: b, q, why: { up, dn } }, lang],
  (b, q, up, dn, lang) => [{ p: b, q, why: { up, dn } }, lang],
  (b, q, up, dn, lang) => [{ band: b, rank: q, up, dn }, lang],
  (b, q, up, dn, lang) => [{ band: b, q, why: { up, dn }, lang }],
  (b, q, up, dn, lang) => [b, q, { up, dn }, lang],
];

/* Find a callable and an input shape that work. */
function api(L) {
  const fns = typeof L === 'function' ? [['(TGLevel)', L]] : NAMES.filter((n) => L && typeof L[n] === 'function').map((n) => [n, L[n]]);
  for (const [name, fn] of fns) {
    for (const shape of SHAPES) {
      try {
        const out = fn.apply(L, shape(3, 4, 2, 3, 'en'));
        if (out && (typeof out === 'object' || typeof out === 'string')) return { name, call: (b, q, up, dn, lang) => fn.apply(L, shape(b, q, up, dn, lang)) };
      } catch (e) { /* try the next shape */ }
    }
  }
  return null;
}
const text = (x) => (typeof x === 'string' ? x : JSON.stringify(x));
const strings = (x, out = []) => { if (typeof x === 'string') out.push(x); else if (x && typeof x === 'object') Object.values(x).forEach((v) => strings(v, out)); return out; };

test('js/level.js loads without a DOM and defines window.TGLevel', { skip: SKIP }, () => {
  const L = load();
  assert.ok(L, 'window.TGLevel is not defined after loading js/level.js');
});

test('TGLevel has a usable describe function', { skip: SKIP }, () => {
  const L = load();
  const a = api(L);
  assert.ok(a, 'no function on TGLevel accepted a cell (keys: ' + Object.keys(L || {}).join(', ') + '). Expected one of ' + NAMES.join(', '));
});

test('same input gives the same output (deterministic)', { skip: SKIP }, () => {
  const a = api(load()); if (!a) return;
  for (const lang of ['en', 'id']) assert.equal(text(a.call(3, 4, 2, 3, lang)), text(a.call(3, 4, 2, 3, lang)));
});

test('band 3 and 4 are never called Low / Rendah', { skip: SKIP }, () => {
  const a = api(load()); if (!a) return;
  for (const lang of ['en', 'id']) for (const b of [3, 4]) {
    const s = strings(a.call(b, 4, 2, 3, lang));
    assert.ok(!s.some((x) => /^(low|rendah)$/i.test(x.trim())), 'band ' + b + ' (' + lang + ') gives level Low: ' + text(s));
  }
});

test('low and high bands give different levels', { skip: SKIP }, () => {
  const a = api(load()); if (!a) return;
  assert.notEqual(text(a.call(0, 0, 7, 3, 'en')), text(a.call(3, 4, 2, 3, 'en')));
});

test('EN and ID differ, and every band 0..4 and none (7) works', { skip: SKIP }, () => {
  const a = api(load()); if (!a) return;
  for (const b of [0, 1, 2, 3, 4, 7]) {
    const en = a.call(b, 2, 1, 3, 'en'), id = a.call(b, 2, 1, 3, 'id');
    assert.ok(en && id, 'no output for band ' + b);
    assert.notEqual(text(en), text(id), 'EN and ID are the same for band ' + b);
  }
});

test('the 1 June version names 1 June and May in its reason, not June', { skip: SKIP }, () => {
  const L = load(); if (!L.describe) return;
  for (const [lang, may, june] of [['en', /in May/, /in June/], ['id', /bulan Mei/, /bulan Juni/]]) {
    const up = (cutoff) => L.describe({ band: 2, q: 4, why: { up: 0, dn: 3 } }, lang, { cutoff }).reasons.up;
    assert.match(up('0601').hint, may); assert.doesNotMatch(up('0601').hint, june);
    assert.match(up('0630').hint, june);
  }
});

test('text rule: no colon, semicolon or em dash; grammar "Fields around it look"', { skip: SKIP }, () => {
  const a = api(load()); if (!a) return;
  const bad = [];
  for (const lang of ['en', 'id']) for (const b of [0, 1, 2, 3, 4]) for (const g of [0, 1, 2, 3, 4, 5]) {
    for (const s of strings(a.call(b, b, g, g, lang))) {
      if (/[:;\u2014]/.test(s.replace(/https?:\/\/\S+/g, ''))) bad.push(lang + ' ' + s);
      if (/fields around it looks/i.test(s)) bad.push('grammar ' + s);
    }
  }
  assert.deepEqual([...new Set(bad)], []);
});
