/* TailGuard, reading the Java-wide cell files for any box (shared contract C).
 *
 * The map (java/java.js) and My field (desa/sawah.js) read the same files; this
 * module gives the report one way to read them for a box anywhere in Java.
 *
 * File layouts (tools/build_java_map.py, tools/build_why.py, contract A and B)
 *   java/data/cells/index.json        step, regions, files {KEY: {n, lat0, lon0, bbox, shortfall}},
 *                                     chance {edges, mean}, and when present chance_0601,
 *                                     cutoffs ["0601", "0630"]
 *   cells/<TILE>_<YEAR>[_0601].bin     uint16 lat offsets (n), uint16 lon offsets (n), uint8 code (n)
 *                                     code bits 0-2 rank fifth 0..4, bit 3 shortfall seen,
 *                                     bits 4-6 chance band 0..4 (7 = no chance stated)
 *   cells/<KEY>.why + cells/why.json   three planes of n bytes, group (up | dn << 3, 63 = none),
 *                                     NDVI byte (v * 250), LSWI byte ((v + 0.5) * 250), 255 = no image.
 *                                     why.json files[KEY] = region typical {ndvi, lswi}
 *   series/<TILE>_<YEAR>.bin           contract B, 2025 and 2026, cells of the tile's 2026 30 June
 *                                     file in the same order, 24 bytes per cell (NDVI Jan..Dec,
 *                                     then LSWI Jan..Dec, same byte scales, 255 = no clear look).
 *                                     series/index.json may say "layout": "planar" for month planes,
 *                                     or "planar-chunks" with "chunk": blocks series/<TILE>_<YEAR>/<k>.bin
 *                                     of that many cells (tools/chunk_series.py).
 *
 * window.TGCells
 *   root                       site root URL (from this script's own address)
 *   setRoot(url)               override it
 *   HA                         hectares per cell (0.64, 80 m x 80 m)
 *   index()                    Promise of cells/index.json (fetched once)
 *   whyMeta()                  Promise of cells/why.json or null
 *   chance(cutoff)             {edges, mean} for a cutoff ('0601' falls back to the 30 June block)
 *   decode(code)               {q, short, band}
 *   bandOf(x)                  chance (0..1) to band 0..4 on the index edges (index() must have loaded)
 *   read(bbox, opts)           Promise of the cells inside bbox [w, s, e, n]
 *        opts {year = 2026, cutoff = '0630', why = true}
 *        result {year, cutoff, wanted, fellBack, keys, tiles, cells, dropped, whyMissing}
 *        cells[] {lat, lon, band, q, short, tile, key, i, why}
 *          why is TGLevel.decodeWhy(...) when js/level.js is loaded ({up, dn, ndvi, lswi, typ} or 'none'),
 *          null when the region has no reasons file.
 *        A box over two or more tiles reads every tile; a cell lying within 40 m of a cell
 *        already taken from another tile is counted once (dropped counts those).
 *        If any tile lacks the requested cutoff, the whole box falls back to 30 June
 *        (fellBack = true) so one box never mixes versions.
 *   series(bbox)               Promise of the monthly greenness and wetness of the box (contract B)
 *        {have, why, n, tiles, last, years: {2025: {ndvi: [12 x stat], lswi: [...]}, 2026: ...}}
 *        stat = null or {mean, sd, p25, p75, n}
 *   loadKey(key)               Promise of the decoded arrays of one cell file (kept in memory)
 */
(function (root) {
  'use strict';

  const HA = 0.64;
  const DEDUP_M = 40;
  const src = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
  let ROOT = src ? new URL('..', src).toString() : './';

  const memo = new Map();
  const once = (k, f) => { if (!memo.has(k)) memo.set(k, f().catch((e) => { memo.delete(k); throw e; })); return memo.get(k); };
  const url = (p) => ROOT + p;

  async function fetchJSON(p) {
    const r = await fetch(url(p));
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + p);
    return r.json();
  }
  async function fetchBuf(p) {
    const r = await fetch(url(p));
    if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + p);
    return r.arrayBuffer();
  }

  const index = () => once('index', () => fetchJSON('java/data/cells/index.json'));
  /* The 1 June reasons are listed in their own file, cells/why_0601.json. */
  const whyMeta = () => once('whymeta', async () => {
    const w = await fetchJSON('java/data/cells/why.json').catch(() => null);
    const ix = await index().catch(() => null);
    if (w && w.files && ix && ix.cutoffs && ix.cutoffs.indexOf('0601') >= 0) {
      const w1 = await fetchJSON('java/data/cells/why_0601.json').catch(() => null);
      if (w1 && w1.files) Object.keys(w1.files).forEach((k) => { if (!w.files[k]) w.files[k] = w1.files[k]; });
    }
    return w;
  });
  const seriesMeta = () => once('seriesmeta', () => fetchJSON('java/data/series/index.json').catch(() => null));

  let IX = null;
  index().then((x) => { IX = x; }).catch(() => {});

  function chance(cutoff) {
    if (!IX) return null;
    if (cutoff === '0601' && IX.chance_0601) return IX.chance_0601;
    return IX.chance || null;
  }
  function bandOf(x, cutoff) {
    const c = chance(cutoff);
    if (!c || typeof x !== 'number' || !isFinite(x)) return null;
    let b = 0; while (b < c.edges.length && x >= c.edges[b]) b++;
    return b;
  }
  const decode = (code) => ({ q: code & 7, short: (code >> 3) & 1, band: (code >> 4) & 7 });
  const keyOf = (tile, year, cutoff) => tile + '_' + year + (cutoff === '0601' ? '_0601' : '');

  async function loadKey(key) {
    const ix = await index();
    const meta = ix.files[key];
    if (!meta) throw new Error('no cell file ' + key);
    return once('bin:' + key, async () => {
      const buf = await fetchBuf('java/data/cells/' + key + '.bin');
      const n = meta.n;
      if (buf.byteLength < 5 * n) throw new Error('short cell file ' + key);
      return { meta, step: ix.step, la: new Uint16Array(buf, 0, n), lo: new Uint16Array(buf, 2 * n, n), co: new Uint8Array(buf, 4 * n, n) };
    });
  }

  async function loadWhy(key) {
    const wm = await whyMeta();
    if (!wm || !wm.files || !wm.files[key]) return null;
    return once('why:' + key, async () => {
      const ix = await index();
      const n = ix.files[key].n;
      const buf = await fetchBuf('java/data/cells/' + key + '.why');
      if (buf.byteLength < 3 * n) throw new Error('short why file ' + key);
      return { g: new Uint8Array(buf, 0, n), nd: new Uint8Array(buf, n, n), lw: new Uint8Array(buf, 2 * n, n), typ: wm.files[key] };
    }).catch(() => null);
  }

  const hit = (b, box) => b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1];

  /* Tiles whose cell file for the year touches the box, in the index's region order. */
  async function tilesFor(box, year) {
    const ix = await index();
    const order = ix.regions || [];
    const tiles = order.filter((t) => { const m = ix.files[t + '_' + year]; return m && m.bbox && hit(m.bbox, box); });
    Object.keys(ix.files).forEach((k) => {
      const p = k.split('_');
      if (p.length === 2 && p[1] === String(year) && order.indexOf(p[0]) < 0 && hit(ix.files[k].bbox, box)) tiles.push(p[0]);
    });
    return tiles;
  }

  async function read(bbox, opts) {
    const o = Object.assign({ year: 2026, cutoff: '0630', why: true }, opts || {});
    const box = [Math.min(bbox[0], bbox[2]), Math.min(bbox[1], bbox[3]), Math.max(bbox[0], bbox[2]), Math.max(bbox[1], bbox[3])];
    const ix = await index();
    IX = ix;
    const tiles = await tilesFor(box, o.year);
    let cutoff = o.cutoff === '0601' ? '0601' : '0630';
    let fellBack = false;
    if (cutoff === '0601' && tiles.some((t) => !ix.files[keyOf(t, o.year, '0601')])) { cutoff = '0630'; fellBack = true; }
    const keys = tiles.map((t) => keyOf(t, o.year, cutoff));
    const cells = [];
    const grid = new Map();
    const G = 0.0004;
    const gk = (a, b) => a + ',' + b;
    let dropped = 0, whyMissing = false;
    const cosLat = Math.cos(((box[1] + box[3]) / 2) * Math.PI / 180);
    for (let k = 0; k < keys.length; k++) {
      const key = keys[k], tile = tiles[k];
      const raw = await loadKey(key);
      const w = o.why ? await loadWhy(key) : null;
      if (o.why && !w) whyMissing = true;
      const m = raw.meta, step = raw.step;
      const i0 = Math.ceil((box[1] - m.lat0) / step), i1 = Math.floor((box[3] - m.lat0) / step);
      const j0 = Math.ceil((box[0] - m.lon0) / step), j1 = Math.floor((box[2] - m.lon0) / step);
      if (i1 < 0 || j1 < 0) continue;
      for (let i = 0; i < m.n; i++) {
        const a = raw.la[i], b = raw.lo[i];
        if (a < i0 || a > i1 || b < j0 || b > j1) continue;
        const lat = m.lat0 + a * step, lon = m.lon0 + b * step;
        const gy = Math.floor(lat / G), gx = Math.floor(lon / G);
        if (k > 0) {
          let dup = false;
          for (let dy = -1; dy <= 1 && !dup; dy++) {
            for (let dx = -1; dx <= 1 && !dup; dx++) {
              const list = grid.get(gk(gy + dy, gx + dx));
              if (!list) continue;
              for (let z = 0; z < list.length; z++) {
                const c = list[z];
                if (c.tile === tile) continue;
                const ddy = (c.lat - lat) * 111320, ddx = (c.lon - lon) * 111320 * cosLat;
                if (ddy * ddy + ddx * ddx < DEDUP_M * DEDUP_M) { dup = true; break; }
              }
            }
          }
          if (dup) { dropped++; continue; }
        }
        const d = decode(raw.co[i]);
        let why = null;
        if (w) {
          why = root.TGLevel ? root.TGLevel.decodeWhy(w.g[i], w.nd[i], w.lw[i], w.typ)
            : (w.g[i] === 63 ? 'none' : { up: w.g[i] & 7, dn: (w.g[i] >> 3) & 7, ndvi: w.nd[i] === 255 ? null : w.nd[i] / 250, lswi: w.lw[i] === 255 ? null : w.lw[i] / 250 - 0.5, typ: w.typ });
        }
        const cell = { lat, lon, band: d.band, q: d.q, short: d.short, tile, key, i, why };
        cells.push(cell);
        const gkey = gk(gy, gx);
        const list = grid.get(gkey);
        if (list) list.push(cell); else grid.set(gkey, [cell]);
      }
    }
    return { year: o.year, cutoff, wanted: o.cutoff, fellBack, keys, tiles, cells, dropped, whyMissing };
  }

  /* Byte statistics for one month: mean, sd and quartiles from a 251-bin count. */
  function stat(hist, n, sum, sum2, conv) {
    if (!n) return null;
    const q = (p) => {
      const want = p * (n - 1); let acc = 0;
      for (let v = 0; v < 251; v++) { acc += hist[v]; if (acc > want) return conv(v); }
      return conv(250);
    };
    const mean = sum / n, varr = Math.max(0, sum2 / n - mean * mean);
    return { mean: conv(mean), sd: Math.sqrt(varr) / 250, p25: q(0.25), p75: q(0.75), n };
  }

  async function series(bbox, cutoff) {
    const meta = await seriesMeta();
    if (!meta) return { have: false, why: 'nofiles' };
    const files = meta.files || meta;
    const planarAll = meta.layout === 'planar';
    /* Cell order of the 2026 files: the 1 June file has the same cells in the
       same order as the 30 June file, so either gives the series index. */
    const r = await read(bbox, { year: 2026, cutoff: cutoff === '0601' ? '0601' : '0630', why: false });
    if (!r.cells.length) return { have: false, why: 'nocells' };
    const byTile = {};
    r.cells.forEach((c) => { (byTile[c.tile] = byTile[c.tile] || []).push(c.i); });
    const out = { have: false, n: r.cells.length, tiles: Object.keys(byTile), last: null, years: {} };
    const ndv = (v) => v / 250, lsw = (v) => v / 250 - 0.5;
    for (const year of [2025, 2026]) {
      const acc = { ndvi: [], lswi: [] };
      for (let m = 0; m < 12; m++) {
        acc.ndvi.push({ h: new Uint32Array(251), n: 0, s: 0, s2: 0 });
        acc.lswi.push({ h: new Uint32Array(251), n: 0, s: 0, s2: 0 });
      }
      let any = false;
      for (const tile of Object.keys(byTile)) {
        const fk = tile + '_' + year;
        const fm = Array.isArray(files) ? files.find((f) => f.tile === tile && Number(f.year) === year) : files[fk];
        if (!fm) continue;
        const add = (b, n, i, planar) => {
          for (let m = 0; m < 12; m++) {
            const vn = planar ? b[m * n + i] : b[i * 24 + m];
            const vl = planar ? b[(12 + m) * n + i] : b[i * 24 + 12 + m];
            if (vn !== 255) { const A = acc.ndvi[m]; A.h[vn]++; A.n++; A.s += vn; A.s2 += vn * vn; }
            if (vl !== 255) { const A = acc.lswi[m]; A.h[vl]++; A.n++; A.s += vl; A.s2 += vl * vl; }
          }
        };
        const N = fm.n;
        if (meta.layout === 'planar-chunks' && meta.chunk && N) {
          /* Blocks of meta.chunk cells (tools/chunk_series.py). The cell files are
             sorted by latitude, so a small box needs one or two blocks. */
          const CH = meta.chunk, need = {};
          byTile[tile].forEach((i) => { if (i < N) (need[Math.floor(i / CH)] = need[Math.floor(i / CH)] || []).push(i); });
          let got = false;
          for (const k of Object.keys(need)) {
            let buf;
            try { buf = await once('ser:' + fk + '/' + k, () => fetchBuf('java/data/series/' + fk + '/' + k + '.bin')); } catch (e) { continue; }
            const s0 = Number(k) * CH, m = Math.min(CH, N - s0);
            if (buf.byteLength < 24 * m) continue;
            const b = new Uint8Array(buf);
            need[k].forEach((i) => add(b, m, i - s0, true));
            got = true;
          }
          if (!got) continue;
        } else {
          let buf;
          try { buf = await once('ser:' + fk, () => fetchBuf('java/data/series/' + fk + '.bin')); } catch (e) { continue; }
          const n = N || (buf.byteLength / 24);
          if (buf.byteLength < 24 * n) continue;
          const b = new Uint8Array(buf);
          const planar = planarAll || fm.layout === 'planar';
          for (const i of byTile[tile]) if (i < n) add(b, n, i, planar);
        }
        any = true;
        if (fm.last && (!out.last || fm.last > out.last)) out.last = fm.last;
      }
      if (!any) continue;
      out.have = true;
      out.years[year] = {
        ndvi: acc.ndvi.map((A) => stat(A.h, A.n, A.s, A.s2, ndv)),
        lswi: acc.lswi.map((A) => stat(A.h, A.n, A.s, A.s2, (v) => lsw(v))),
      };
    }
    if (!out.have) out.why = 'nofiles';
    return out;
  }

  root.TGCells = {
    get root() { return ROOT; },
    setRoot(u) { ROOT = u.endsWith('/') ? u : u + '/'; memo.clear(); IX = null; index().then((x) => { IX = x; }).catch(() => {}); },
    HA, index, whyMeta, seriesMeta, chance, bandOf, decode, read, series, loadKey, keyOf,
  };
})(typeof window !== 'undefined' ? window : globalThis);
