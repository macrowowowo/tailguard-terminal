/* TailGuard Desa: every village in Java (contract D).
 *
 * Reads the files built by tools/build_villages.py:
 *   data/villages/index.json    search index, [kode, nama, flags] per village,
 *                               with code tables for kecamatan and kabupaten names
 *   data/villages/<KAB>.json    one kabupaten: boundary, rice cells and the
 *                               stated chance per cutoff for each village
 * A page loads the index once and then only the kabupaten file it needs.
 * No DOM here. Used by app.js (home, ranking, village page) and plan.js
 * (visit plan). Exposes window.Villages.
 */
(function () {
  'use strict';
  const BASE = 'data/villages/';
  const CUT_ORDER = ['0601', '0630'];
  const F_SCORED = 1, F_PILOT = 2, F_NOBND = 4;

  let idxP = null;
  const I = { rows: [], by: {}, kab: {}, kec: {}, prov: {}, cutoffs: [], meta: null };
  const kabP = {};

  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  /* Kemendagri names keep "Kabupaten" and "Kota". Lists show the short form. */
  const shortKab = (s) => String(s || '').replace(/^Kabupaten /, '');

  async function getJSON(url) {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(url + ' ' + r.status);
    return r.json();
  }

  function index() {
    if (!idxP) {
      idxP = getJSON(BASE + 'index.json').then((d) => {
        I.meta = d; I.kab = d.kab || {}; I.kec = d.kec || {}; I.prov = d.prov || {};
        I.cutoffs = CUT_ORDER.filter((c) => (d.cutoffs || []).indexOf(c) >= 0);
        I.rows = d.d.map((r) => {
          const kode = r[0], kec = I.kec[kode.slice(0, 8)] || '', kab = I.kab[kode.slice(0, 5)] || '';
          return { kode, nama: r[1], kec, kab, flags: r[2], pilot: !!(r[2] & F_PILOT), scored: !!(r[2] & F_SCORED), nobnd: !!(r[2] & F_NOBND),
            hay: norm(r[1] + ' ' + kec + ' ' + shortKab(kab) + ' ' + kode), nm: norm(r[1]) };
        });
        I.rows.forEach((r) => { I.by[r.kode] = r; });
        return I;
      });
      idxP.catch(() => { idxP = null; });
    }
    return idxP;
  }

  /* The index row of a village, once index() has resolved. */
  const row = (kode) => I.by[kode] || null;
  const ready = () => I.rows.length > 0;

  /* Village search. Every word must match the name, kecamatan, kabupaten or
     code. Names that start with the first word come first, then pilot
     villages, then the rest in code order. */
  function search(q, limit) {
    const words = norm(q).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const out = [];
    for (const r of I.rows) if (words.every((w) => r.hay.indexOf(w) >= 0)) out.push(r);
    const w0 = words[0];
    const score = (r) => (r.nm === w0 ? 0 : r.nm.indexOf(w0) === 0 ? 1 : r.nm.indexOf(w0) >= 0 ? 2 : 3) * 2 + (r.pilot ? 0 : 1);
    out.sort((a, b) => score(a) - score(b) || (a.kode < b.kode ? -1 : 1));
    return out.slice(0, limit || 60);
  }

  /* One kabupaten file, cached for the session. */
  function kab(code) {
    if (!kabP[code]) {
      kabP[code] = getJSON(BASE + code + '.json').then((d) => {
        d.by = {};
        d.cutoffs = CUT_ORDER.filter((c) => (d.cutoffs || []).indexOf(c) >= 0);
        d.d.forEach((v) => { d.by[v.kode] = v; v.kabFile = d; });
        return d;
      });
      kabP[code].catch(() => { delete kabP[code]; });
    }
    return kabP[code];
  }
  async function get(kode) {
    const d = await kab(kode.slice(0, 5));
    return d.by[kode] || null;
  }

  /* Boundary as polygons of rings of [lon, lat]. The file holds flat
     integers in 1e-5 degrees, the first pair absolute, then differences
     (tools/build_villages.py). Decoded once per village. */
  function polys(v) {
    if (!v || !v.poly) return [];
    if (!v._polys) {
      v._polys = v.poly.map((poly) => poly.map((r) => {
        const ring = []; let x = 0, y = 0;
        for (let i = 0; i + 1 < r.length; i += 2) { x += r[i]; y += r[i + 1]; ring.push([x / 1e5, y / 1e5]); }
        return ring;
      }).filter((ring) => ring.length >= 4)).filter((p) => p.length);
    }
    return v._polys;
  }
  const rings = (v) => [].concat(...polys(v));
  /* GeoJSON MultiPolygon of the boundary, for drawing. */
  function geometry(v) {
    const P = polys(v);
    return P.length ? { type: 'MultiPolygon', coordinates: P } : null;
  }
  /* Even-odd rule over every ring, as in the build. */
  function inRings(R, x, y) {
    let inside = false;
    for (const r of R) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
        if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
      }
    }
    return inside;
  }

  /* Cutoffs a village (or file) has numbers for, in date order. */
  function cutsOf(v) {
    if (!v || !v.chance) return [];
    return CUT_ORDER.filter((c) => typeof v.chance[c] === 'number');
  }
  /* The cutoff to show: the one asked for if the village has it, else the
     first the site prefers (1 June, the map's default), else any. */
  function pickCut(v, want) {
    const cs = cutsOf(v);
    if (want && cs.indexOf(want) >= 0) return want;
    return cs[0] || null;
  }
  /* Chance band of a mean chance, with the cell edges of that cutoff. */
  function bandOf(x, edges) {
    if (typeof x !== 'number' || !edges) return 7;
    let b = 0; while (b < edges.length && x >= edges[b]) b++;
    return b;
  }

  /* Distance in km between two [lat, lon] points (equirectangular, fine at village scale). */
  function km(a, b) {
    const k = Math.cos(((a[0] + b[0]) / 2) * Math.PI / 180);
    return Math.hypot((b[1] - a[1]) * 111.32 * k, (b[0] - a[0]) * 110.57);
  }

  /* Rank villages: higher stated chance first, in steps of 0.5 in 100 because
     smaller differences say nothing, then a larger share of cells in the
     highest fifth of their region, then more rice cells. Villages with less
     than 20 ha of rice come after the others, and those without a number for
     the cutoff go last. cut is a cutoff, or a function that gives it.
     start.html orders its three villages the same way. */
  const MIN_CELLS = 20 / 0.64;
  function rankCmp(cut) {
    const of = typeof cut === 'function' ? cut : () => cut;
    const c = (v) => (v.chance && typeof v.chance[of(v)] === 'number' ? Math.round(v.chance[of(v)] * 200) : -1);
    const tp = (v) => (v.top && typeof v.top[of(v)] === 'number' ? v.top[of(v)] : -1);
    const tier = (v) => (c(v) < 0 ? 0 : (v.rice || 0) < MIN_CELLS ? 1 : 2);
    return (a, b) => tier(b) - tier(a) || c(b) - c(a) || tp(b) - tp(a) || (b.rice || 0) - (a.rice || 0) || (a.kode < b.kode ? -1 : 1);
  }

  window.Villages = {
    index, row, ready, search, kab, get, rings, geometry, inRings, cutsOf, pickCut, bandOf, km, rankCmp, norm, shortKab,
    get rows() { return I.rows; }, get kabs() { return I.kab; }, get kecs() { return I.kec; }, get provs() { return I.prov; },
    get cutoffs() { return I.cutoffs; }, get meta() { return I.meta; },
    CUT_ORDER, F_SCORED, F_PILOT, F_NOBND,
  };
})();
