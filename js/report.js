/* TailGuard, the shared area report (brief Part 2, shared contract C).
 *
 *   window.TGReport.open(container, ctx)   open (or replace) the report
 *   window.TGReport.close()                close it and stop reading aloud
 *   window.TGReport.setLang('en' | 'id')   redraw in another language, no refetch
 *   window.TGReport.state()                {open, kind, lang, sections: {id: state}} for tests
 *
 *   ctx = { kind: 'area' | 'village' | 'field', bbox: [w, s, e, n], center: [lat, lon],
 *           name, kode (village code, optional), lang: 'en' | 'id', cutoff: '0601' | '0630',
 *           year: 2026, mode: 'sheet' | 'inline' (optional) }
 *   container  document.body (or nothing) opens a right-side sheet over the page,
 *              full screen on phones. Any other element gets the report inline.
 *
 * Fourteen sections in the brief's order. The summary is drawn from the model
 * cells as soon as they are read; every outside source then fills its own
 * section as it lands, so nothing waits for the slowest service. Each number
 * says where it is from and how old it is. When a source fails the section
 * says in one line what did not load and why, never a dash or "unknown".
 *
 * Needs, loaded before this file: js/level.js (TGLevel), js/cells.js (TGCells),
 * js/cache.js (TGCache), js/report-i18n.js (TGReportI18n), js/agro.js (Agro,
 * crop needs and FAO formulas), js/hazards.js (Hazards.around). Styles in
 * css/report.css. Each missing piece only takes out the sections that need it.
 *
 * Section states (data-state on each <section>): loading, ok, line (one clear
 * line instead of values), fail (the source did not load), hidden (market
 * prices with no fresh official file, left out with no placeholder).
 */
(function (root) {
  'use strict';

  const doc = root.document;
  const SCRIPT = (doc && doc.currentScript && doc.currentScript.src) || '';
  const ROOT = SCRIPT ? new URL('..', SCRIPT).toString() : './';
  const own = (p) => ROOT + p;

  const SECTIONS = ['sum', 'land', 'model', 'hist', 'plant', 'wx', 'soil', 'sun', 'threat', 'crops', 'adv', 'places', 'market', 'read'];
  const RISK = ['#1f6f54', '#35997a', '#ffb000', '#f0701e', '#ff5a5f'];
  const PILOT_AOI = [108.22, -6.60, 108.32, -6.50];
  /* Kabupaten covered by desa/data/wilayah.json (village boxes, no outlines):
     Tasikmalaya, Cirebon, Majalengka, Indramayu, Kota Tasikmalaya. */
  const WILAYAH_KAB = ['32.06', '32.09', '32.10', '32.12', '32.78'];
  const RICE_KC_MID = 1.2;          // FAO-56 Table 12, rice, mid season
  const PRICE_MAX_DAYS = 14;
  const HA = 0.64;

  let S = null;                     // the open report

  /* =============================================================== text */
  const L = () => (S && S.lang === 'id' ? 'id' : 'en');
  const DICT = () => (root.TGReportI18n || { en: {}, id: {} });
  function t(k, v) {
    const d = DICT();
    let s = d[L()] && d[L()][k] !== undefined ? d[L()][k] : (d.en ? d.en[k] : undefined);
    if (s === undefined) s = '';
    if (typeof s === 'string' && v) Object.keys(v).forEach((x) => { s = s.split('{' + x + '}').join(v[x]); });
    return s;
  }
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const locale = () => (L() === 'id' ? 'id-ID' : 'en-GB');
  function nf(v, d) {
    if (!isNum(v)) return '';
    const k = d || 0;
    return v.toLocaleString(locale(), { minimumFractionDigits: k, maximumFractionDigits: k });
  }
  const signed = (v, d) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + nf(Math.abs(v), d);
  const pct = (x, d) => nf(100 * x, d || 0) + '%';
  function in100(x) {
    if (!isNum(x)) return '';
    if (x < 0.005) return t('sum.under1');
    const v = x < 0.095 ? Math.round(x * 1000) / 10 : Math.round(x * 100);
    return t('sum.in100', { x: nf(v, x < 0.095 && v % 1 ? 1 : 0) });
  }
  function toDate(x) {
    if (x instanceof Date) return x;
    if (isNum(x)) return new Date(x);
    if (typeof x === 'string') {
      if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return new Date(x + 'T00:00:00');
      const d = new Date(x); if (!isNaN(d)) return d;
    }
    return null;
  }
  function fmtDate(x, withYear) {
    const d = toDate(x); if (!d || isNaN(d)) return '';
    const m = t('m.short')[d.getMonth()];
    return d.getDate() + ' ' + m + (withYear === false ? '' : ' ' + d.getFullYear());
  }
  const isoDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function ageText(ms) {
    if (!isNum(ms)) return '';
    const h = (Date.now() - ms) / 3600e3;
    if (h < 1 / 30) return t('age.now');
    if (h < 1) return t('age.min', { n: Math.max(1, Math.round(h * 60)) });
    if (h < 36) return t('age.h', { n: Math.round(h) });
    const d = Math.round(h / 24);
    return d === 1 ? t('age.d1') : t('age.d', { n: d });
  }
  const fetched = (ms) => t('age.fetched', { age: ageText(ms) });
  const dirWord = (oct) => t('dir')[((oct % 8) + 8) % 8];
  const kmText = (km, oct) => t('th.km', { v: nf(km, km < 10 ? 1 : 0), dir: dirWord(oct) });
  function whyText(err) {
    const e = err || {};
    if (e.kind === 'http') return t('why.http', { code: e.status || '' });
    return t('why.' + (['timeout', 'network', 'parse', 'shape', 'file'].indexOf(e.kind) >= 0 ? e.kind : 'network'));
  }
  const listJoin = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ' + t('and') + ' ' + a[a.length - 1]);
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
  const low = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);

  /* =========================================================== geometry */
  function boxInfo(b) {
    const mid = (b[1] + b[3]) / 2;
    const wkm = Math.abs(b[2] - b[0]) * 111.32 * Math.cos(mid * Math.PI / 180);
    const hkm = Math.abs(b[3] - b[1]) * 110.57;
    return { wkm, hkm, ha: wkm * hkm * 100 };
  }
  const intersects = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
  function inRing(x, y, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > y) !== (yj > y)) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function inGeom(x, y, g) {
    if (!g) return false;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];
    return polys.some((p) => p.length && inRing(x, y, p[0]) && !p.slice(1).some((h) => inRing(x, y, h)));
  }
  function geomBox(g) {
    let w = 180, s = 90, e = -180, n = -90;
    const walk = (c) => { if (typeof c[0] === 'number') { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; } else c.forEach(walk); };
    if (g && g.coordinates) walk(g.coordinates);
    return [w, s, e, n];
  }
  const km = (a, b, c, d) => (root.Hazards && Hazards.distanceKm ? Hazards.distanceKm(a, b, c, d)
    : 6371 * 2 * Math.asin(Math.sqrt(Math.sin((c - a) * Math.PI / 360) ** 2 + Math.cos(a * Math.PI / 180) * Math.cos(c * Math.PI / 180) * Math.sin((d - b) * Math.PI / 360) ** 2)));
  const octOf = (a, b, c, d) => (root.Hazards && Hazards.bearingDeg ? Hazards.octant(Hazards.bearingDeg(a, b, c, d)) : 0);

  /* ============================================================ loading */
  async function ownJSON(path) {
    let r;
    try { r = await fetch(own(path)); } catch (e) { throw { kind: 'network' }; }
    if (r.status === 404) throw { kind: 'file' };
    if (!r.ok) throw { kind: 'http', status: r.status };
    try { return await r.json(); } catch (e) { throw { kind: 'parse' }; }
  }
  const fromCache = (r) => (r && r.data != null ? { st: 'ok', data: r.data, at: r.fetchedAt, stale: r.stale, err: r.error } : { st: 'fail', err: (r && r.error) || { kind: 'network' } });
  const errOf = (e) => (e && e.kind ? e : { kind: e && /HTTP 404/.test(String(e.message)) ? 'file' : 'network' });

  /* Loader registry. Each loader returns {st, data, at, stale, err}; st is
     ok, fail, none (nothing to show here, with a reason) or out. */
  const LOADERS = {};
  function def(name, secs, fn) { LOADERS[name] = { secs, fn }; }
  function run(name, refresh) {
    const me = S; if (!me) return Promise.resolve(null);
    const L0 = LOADERS[name];
    me.D[name] = { st: 'loading' };
    L0.secs.forEach((s) => paint(s));
    const p = Promise.resolve().then(() => L0.fn(me, !!refresh)).then((r) => r || { st: 'fail', err: { kind: 'shape' } }, (e) => ({ st: 'fail', err: errOf(e) }));
    me.P[name] = p;
    return p.then((r) => {
      if (S !== me) return r;
      me.D[name] = r;
      L0.secs.concat(['adv', 'read']).forEach((s) => paint(s));
      if (name === 'admin' || name === 'desa') head();
      return r;
    });
  }
  const need = (me, name) => me.P[name] || Promise.resolve(null);

  /* ------------------------------------------------------- model cells */
  function aggCells(cells, mean) {
    const a = { n: cells.length, np: 0, exp: 0, bands: [0, 0, 0, 0, 0], top: 0, short: 0, up: [0, 0, 0, 0, 0, 0], dn: [0, 0, 0, 0, 0, 0],
      nWhy: 0, nd: 0, nn: 0, tnd: 0, lw: 0, ln: 0, tlw: 0 };
    for (const c of cells) {
      if (c.band <= 4) { a.np++; a.bands[c.band]++; if (mean) a.exp += mean[c.band]; }
      if (c.q === 4) a.top++;
      a.short += c.short;
      const w = c.why;
      if (w && w !== 'none') {
        a.nWhy++;
        if (isNum(w.up) && w.up < 6) a.up[w.up]++;
        if (isNum(w.dn) && w.dn < 6) a.dn[w.dn]++;
        const typ = w.typ || {};
        if (isNum(w.ndvi)) { a.nd += w.ndvi; a.nn++; if (isNum(typ.ndvi)) a.tnd += typ.ndvi; }
        if (isNum(w.lswi)) { a.lw += w.lswi; a.ln++; if (isNum(typ.lswi)) a.tlw += typ.lswi; }
      }
    }
    return a;
  }

  def('cells', ['sum', 'land', 'model', 'places'], async (me) => {
    if (!root.TGCells) return { st: 'fail', err: { kind: 'file' } };
    const r = await TGCells.read(me.box, { year: me.ctx.year, cutoff: me.ctx.cutoff });
    const ch = TGCells.chance(r.cutoff);
    const mean = ch && ch.mean;
    const a = aggCells(r.cells, mean);
    a.chance = a.np && mean ? a.exp / a.np : null;
    a.band = a.chance != null ? TGCells.bandOf(a.chance, r.cutoff) : null;
    return { st: 'ok', data: { r, a, mean, pts: scoutPoints(r.cells) } };
  });

  def('hist', ['hist'], async (me) => {
    if (!root.TGCells) return { st: 'fail', err: { kind: 'file' } };
    const out = {};
    for (const y of [2023, 2026]) {
      /* The 1 June files hold the same cells, in the same order, with the same
         shortfall bit, so the files of the version shown are read (already loaded). */
      const r = await TGCells.read(me.box, { year: y, cutoff: me.ctx.cutoff === '0601' ? '0601' : '0630', why: false });
      const n = r.cells.length, s = r.cells.reduce((x, c) => x + c.short, 0);
      out[y] = { n, short: s };
    }
    return { st: 'ok', data: out };
  });

  def('series', ['hist'], async (me) => {
    if (!root.TGCells) return { st: 'none' };
    const s = await TGCells.series(me.box, me.ctx.cutoff === '0601' ? '0601' : '0630');
    return s.have ? { st: 'ok', data: s } : { st: 'none', data: s };
  });

  def('dist', ['sum'], async () => ({ st: 'ok', data: await ownJSON('java/data/districts.json') }));

  /* ----------------------------------------------------- where is this */
  def('admin', ['land', 'market'], async (me) => {
    /* A village already knows its kecamatan from its code, so the 1 MB
       kecamatan outline file is not needed. */
    const kode = me.ctx && me.ctx.kind === 'village' && /^\d\d\.\d\d\.\d\d\./.test(me.ctx.kode || '') ? me.ctx.kode : null;
    if (kode) {
      const dist0 = await need(me, 'dist').then((r) => (r && r.data) || null);
      const kc = kode.slice(0, 8), kb = kode.slice(0, 5);
      if (dist0 && dist0.kec && dist0.kec[kc]) {
        return { st: 'ok', data: { kec: dist0.kec[kc][0], kecCode: kc, kabCode: kb, kab: dist0.kab && dist0.kab[kb] ? dist0.kab[kb][0] : null, prov: kode.slice(0, 2), near: false } };
      }
    }
    const [gj, dist] = await Promise.all([ownJSON('java/data/admin/kec.geojson'), need(me, 'dist').then((r) => (r && r.data) || null)]);
    const [lat, lon] = me.center;
    let hit = null, near = false;
    for (const f of gj.features) {
      const p = f.properties || {};
      const bb = f._bb || (f._bb = geomBox(f.geometry));
      if (lon < bb[0] || lon > bb[2] || lat < bb[1] || lat > bb[3]) continue;
      if (inGeom(lon, lat, f.geometry)) { hit = p; break; }
    }
    if (!hit) {
      let best = null, bd = 1e9;
      gj.features.forEach((f) => { const p = f.properties || {}; if (isNum(p.lat)) { const d = km(lat, lon, p.lat, p.lon); if (d < bd) { bd = d; best = p; } } });
      if (best && bd < 15) { hit = best; near = true; }
    }
    if (!hit) return { st: 'none' };
    const kabCode = hit.k.slice(0, 5);
    const kab = dist && dist.kab && dist.kab[kabCode] ? dist.kab[kabCode][0] : null;
    return { st: 'ok', data: { kec: hit.n, kecCode: hit.k, kabCode, kab, prov: hit.k.slice(0, 2), near } };
  });

  function ringsOf(v) {
    /* The all-Java village files (tools/build_villages.py) hold "poly" as
       polygons of flat integer rings in 1e-5 degrees, the first pair absolute,
       then differences. */
    if (Array.isArray(v.poly) && Array.isArray(v.poly[0]) && Array.isArray(v.poly[0][0]) && typeof v.poly[0][0][0] === 'number') {
      const P = v.poly.map((poly) => poly.map((r) => {
        const ring = []; let x = 0, y = 0;
        for (let i = 0; i + 1 < r.length; i += 2) { x += r[i]; y += r[i + 1]; ring.push([x / 1e5, y / 1e5]); }
        return ring;
      }).filter((ring) => ring.length >= 4)).filter((p) => p.length);
      return P.length ? { type: 'MultiPolygon', coordinates: P } : null;
    }
    const g = v.geometry || v.polygon || v.poly || v.geom;
    if (!g) return null;
    if (g.type) return g;
    if (Array.isArray(g) && Array.isArray(g[0]) && typeof g[0][0] === 'number') return { type: 'Polygon', coordinates: [g] };
    if (Array.isArray(g) && Array.isArray(g[0]) && Array.isArray(g[0][0]) && typeof g[0][0][0] === 'number') return { type: 'Polygon', coordinates: g };
    if (Array.isArray(g)) return { type: 'MultiPolygon', coordinates: g };
    return null;
  }
  const vLat = (v) => (isNum(v.lat) ? v.lat : null);
  const vLon = (v) => (isNum(v.lon) ? v.lon : isNum(v.lng) ? v.lng : null);

  def('desa', ['land', 'wx', 'read'], async (me) => {
    const [lat, lon] = me.center;
    if (me.ctx.kode && me.ctx.name && me.ctx.kind === 'village') return { st: 'ok', data: { kode: me.ctx.kode, nama: me.ctx.name, how: 'given' } };
    const adm = await need(me, 'admin');
    const kabCode = adm && adm.data ? adm.data.kabCode : null;
    /* 1. the pilot villages, exact outlines */
    if (intersects(me.box, PILOT_AOI)) {
      try {
        const gj = await ownJSON('desa/data/desa_polys.geojson');
        const f = gj.features.find((x) => inGeom(lon, lat, x.geometry));
        if (f) return { st: 'ok', data: { kode: f.properties.kode, nama: f.properties.nama, how: 'poly', pilot: true } };
      } catch (e) { /* go on */ }
    }
    /* 2. all Java villages (contract D), outline when present, else box */
    if (kabCode) {
      try {
        /* One kabupaten file (about 200 kB); a missing file means no village data. */
        {
          const raw = await ownJSON('desa/data/villages/' + kabCode + '.json');
          const list = Array.isArray(raw) ? raw : (raw.d || raw.villages || raw.desa || []);
          let pick = null;
          for (const v of list) { const g = ringsOf(v); if (g && inGeom(lon, lat, g)) { pick = { v, how: 'poly' }; break; } }
          if (!pick) {
            const inBox = list.filter((v) => Array.isArray(v.bbox) && lon >= v.bbox[0] && lon <= v.bbox[2] && lat >= v.bbox[1] && lat <= v.bbox[3]);
            const near = inBox.sort((a, b) => km(lat, lon, vLat(a), vLon(a)) - km(lat, lon, vLat(b), vLon(b)))[0];
            if (near) pick = { v: near, how: 'box' };
          }
          if (pick) return { st: 'ok', data: { kode: pick.v.kode, nama: pick.v.nama || pick.v.name, how: pick.how } };
        }
      } catch (e) { /* no all-Java village file yet */ }
    }
    /* 3. village boxes of the five kabupaten in desa/data/wilayah.json */
    if (kabCode && WILAYAH_KAB.indexOf(kabCode) >= 0) {
      try {
        const w = await ownJSON('desa/data/wilayah.json');
        const inBox = w.filter((v) => v.kode.indexOf(kabCode) === 0 && Array.isArray(v.bbox) && lon >= v.bbox[0] && lon <= v.bbox[2] && lat >= v.bbox[1] && lat <= v.bbox[3]);
        const near = inBox.sort((a, b) => km(lat, lon, vLat(a), vLon(a)) - km(lat, lon, vLat(b), vLon(b)))[0];
        if (near) return { st: 'ok', data: { kode: near.kode, nama: near.nama, how: 'box' } };
      } catch (e) { /* go on */ }
    }
    return { st: 'none' };
  });

  /* Ground height on a 3 by 3 grid over the box, one call. */
  def('elev', ['land'], async (me, refresh) => {
    const b = me.box, fr = [0.15, 0.5, 0.85], la = [], lo = [];
    fr.forEach((fy) => fr.forEach((fx) => { la.push((b[1] + (b[3] - b[1]) * fy).toFixed(4)); lo.push((b[0] + (b[2] - b[0]) * fx).toFixed(4)); }));
    const url = 'https://api.open-meteo.com/v1/elevation?latitude=' + la.join(',') + '&longitude=' + lo.join(',');
    const r = await TGCache.getJSON(url, { ttlHours: 720, timeoutMs: 20000, refresh, accept: (d) => d && Array.isArray(d.elevation) && d.elevation.length === 9 && d.elevation.every(isNum) });
    if (r.data) r.data._pts = la.map((y, i) => [Number(y), Number(lo[i])]);
    return fromCache(r);
  });

  /* Canals, rivers and land use from OpenStreetMap, one Overpass call. */
  const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
  const OSM_PAD = 0.03;
  def('osm', ['land'], async (me, refresh) => {
    const b = me.box.map((v) => Number(v.toFixed(4)));
    const s = b[1], w = b[0], n = b[3], e = b[2];
    const S2 = (s - OSM_PAD).toFixed(4), W2 = (w - OSM_PAD).toFixed(4), N2 = (n + OSM_PAD).toFixed(4), E2 = (e + OSM_PAD).toFixed(4);
    const q = '[out:json][timeout:60];'
      + 'way["waterway"~"^(canal|drain|ditch|river|stream)$"](' + [S2, W2, N2, E2].join(',') + ')->.w;'
      + '.w out tags geom(' + [S2, W2, N2, E2].join(',') + ');'
      + '(way["landuse"](' + [s, w, n, e].join(',') + ');way["natural"~"^(water|wood|scrub|wetland)$"](' + [s, w, n, e].join(',') + '););'
      + 'out tags geom;';
    const key = 'osm|v1|' + b.join(',');
    let r = null;
    for (const ep of OVERPASS) {
      r = await TGCache.getJSON(ep, { key, method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        ttlHours: 720, timeoutMs: 60000, tries: 1, refresh, accept: (d) => d && Array.isArray(d.elements) });
      if (r.data) break;
    }
    return fromCache(r);
  });

  /* --------------------------------------------------- pilot planting */
  def('pilot', ['plant'], async (me) => {
    if (!intersects(me.box, PILOT_AOI)) return { st: 'out' };
    const [fields, meta, status] = await Promise.all([ownJSON('desa/data/fields.json'), ownJSON('desa/data/meta.json').catch(() => null), ownJSON('desa/data/live/status.json').catch(() => null)]);
    const b = me.box;
    const inside = fields.filter((f) => f.lon >= b[0] && f.lon <= b[2] && f.lat >= b[1] && f.lat <= b[3]);
    let rend = null;
    if (status && status.last_success_utc && status.last_success_utc.rendeng) rend = await ownJSON('desa/data/rendeng_2026.json').catch(() => null);
    return { st: inside.length ? 'ok' : 'none', data: { inside, meta, rend } };
  });

  /* ------------------------------------------------------ weather */
  const ll = (me, d) => 'latitude=' + me.center[0].toFixed(d) + '&longitude=' + me.center[1].toFixed(d);
  def('fc', ['wx', 'sun'], async (me, refresh) => {
    const url = 'https://api.open-meteo.com/v1/forecast?' + ll(me, 3)
      + '&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,et0_fao_evapotranspiration,shortwave_radiation_sum,sunshine_duration'
      + '&forecast_days=16&timezone=auto';
    return fromCache(await TGCache.getJSON(url, { ttlHours: 3, timeoutMs: 25000, refresh, accept: (d) => d && d.daily && Array.isArray(d.daily.time) && d.daily.time.length > 0 }));
  });
  const lastYear = () => new Date().getFullYear() - 1;
  def('arch', ['wx', 'crops'], async (me, refresh) => {
    const url = 'https://archive-api.open-meteo.com/v1/archive?' + ll(me, 2)
      + '&start_date=1991-01-01&end_date=' + lastYear() + '-12-31'
      + '&daily=precipitation_sum,et0_fao_evapotranspiration,temperature_2m_mean&timezone=auto';
    const r = await TGCache.getJSON(url, { ttlHours: 720, timeoutMs: 60000, refresh, accept: (d) => d && d.daily && Array.isArray(d.daily.time) && d.daily.time.length > 3000 });
    const out = fromCache(r);
    if (out.st === 'ok') out.norm = normals(out.data.daily);
    return out;
  });
  def('ytd', ['wx'], async (me, refresh) => {
    const now = new Date(), end = new Date(now.getTime() - 6 * 86400e3);
    if (end.getFullYear() !== now.getFullYear()) return { st: 'none' };
    const url = 'https://archive-api.open-meteo.com/v1/archive?' + ll(me, 2)
      + '&start_date=' + now.getFullYear() + '-01-01&end_date=' + isoDay(end) + '&daily=precipitation_sum&timezone=auto';
    return fromCache(await TGCache.getJSON(url, { ttlHours: 24, timeoutMs: 40000, refresh, accept: (d) => d && d.daily && Array.isArray(d.daily.time) && d.daily.time.length > 0 }));
  });
  def('flood', ['wx'], async (me, refresh) => {
    const url = 'https://flood-api.open-meteo.com/v1/flood?' + ll(me, 3) + '&daily=river_discharge&past_days=31&forecast_days=30';
    const r = await TGCache.getJSON(url, { ttlHours: 3, timeoutMs: 25000, refresh, accept: (d) => d && d.daily && Array.isArray(d.daily.time) });
    const out = fromCache(r);
    if (out.st === 'ok' && !(out.data.daily.river_discharge || []).some(isNum)) return { st: 'none', at: out.at };
    return out;
  });
  def('oni', ['wx'], async () => {
    const d = await ownJSON('desa/data/live/oni.json');
    if (!d || !d.latest || !isNum(Number(d.latest.anom))) return { st: 'fail', err: { kind: 'shape' } };
    return { st: 'ok', data: d, at: Date.parse(d.fetched_utc) };
  });
  def('bmkg', ['wx'], async (me) => {
    const dz = await need(me, 'desa');
    const kode = me.ctx.kode || (dz && dz.data && dz.data.kode);
    const st = await ownJSON('desa/data/live/status.json').catch(() => null);
    const have = st && st.bmkg ? (st.bmkg.ok || []).concat(st.bmkg.skipped_fresh || []) : [];
    const pilotKodes = st && st.bmkg ? have.concat(Object.keys(st.bmkg.failed || {})) : [];
    if (!kode || pilotKodes.indexOf(kode) < 0) return { st: 'out' };
    if (have.indexOf(kode) < 0) return { st: 'fail', err: { kind: 'file' } };
    const d = await ownJSON('desa/data/live/bmkg/' + kode + '.json');
    return { st: 'ok', data: d, at: Date.parse(d.fetched_utc) };
  });

  /* ------------------------------------------------------------ soil */
  def('soil', ['soil', 'crops'], async (me, refresh) => {
    const lat = me.center[0].toFixed(3), lon = me.center[1].toFixed(3);
    const url = (props) => 'https://rest.isric.org/soilgrids/v2.0/properties/query?lon=' + lon + '&lat=' + lat
      + props.map((p) => '&property=' + p).join('') + '&depth=0-5cm&depth=5-15cm&depth=15-30cm&value=mean';
    const ok = (d) => d && d.properties && Array.isArray(d.properties.layers) && d.properties.layers.length > 0;
    const opts = { ttlHours: 720, timeoutMs: 40000, tries: 2, backoffMs: 3000, refresh, accept: ok };
    const all = ['clay', 'sand', 'silt', 'phh2o', 'soc'];
    let r = await TGCache.getJSON(url(all), opts);
    let layers = r.data ? r.data.properties.layers : [];
    let at = r.fetchedAt, stale = r.stale, err = r.error;
    /* One property that the service cannot serve can sink the whole call
       (measured at Indramayu for phh2o), so ask for the parts on their own. */
    const split = r.error && ((r.error.kind === 'http' && r.error.status >= 500) || r.error.kind === 'shape' || r.error.kind === 'parse');
    if (!r.data && split) {
      for (const part of [['clay', 'sand', 'silt', 'soc'], ['phh2o']]) {
        const x = await TGCache.getJSON(url(part), Object.assign({}, opts, { tries: 1 }));
        if (x.data) { layers = layers.concat(x.data.properties.layers); at = x.fetchedAt; stale = stale || x.stale; }
        else err = x.error;
      }
    }
    if (!layers.length) return { st: 'fail', err: err || { kind: 'network' } };
    const W = { '0-5cm': 5, '5-15cm': 10, '15-30cm': 15 }, top = {};
    layers.forEach((Ly) => {
      const f = Ly.unit_measure && isNum(Ly.unit_measure.d_factor) && Ly.unit_measure.d_factor ? Ly.unit_measure.d_factor : 1;
      let num = 0, den = 0;
      (Ly.depths || []).forEach((d) => { const v = d.values && d.values.mean; if (isNum(v) && W[d.label]) { num += (v / f) * W[d.label]; den += W[d.label]; } });
      top[Ly.name] = den ? num / den : null;
    });
    if (!all.some((k) => isNum(top[k]))) return { st: 'fail', err: { kind: 'shape' }, at };
    return { st: 'ok', data: top, at, stale, err: null };
  });

  /* ---------------------------------------------------------- threats */
  def('ctx', ['threat'], async () => {
    const d = await ownJSON('data/context.json');
    return { st: 'ok', data: d, at: Date.parse(d.generated_utc) };
  });
  def('air', ['threat'], async (me, refresh) => {
    const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?' + ll(me, 2) + '&hourly=pm2_5,pm10&past_days=1&forecast_days=1&timezone=GMT';
    return fromCache(await TGCache.getJSON(url, { ttlHours: 6, timeoutMs: 25000, refresh, accept: (d) => d && d.hourly && Array.isArray(d.hourly.time) }));
  });
  def('quake', ['threat'], async (me, refresh) => {
    const start = new Date(Date.now() - 30 * 86400e3);
    const url = 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=' + me.center[0].toFixed(2) + '&longitude=' + me.center[1].toFixed(2)
      + '&maxradiuskm=300&minmagnitude=4&starttime=' + isoDay(start) + '&orderby=time';
    return fromCache(await TGCache.getJSON(url, { ttlHours: 6, timeoutMs: 25000, refresh, accept: (d) => d && Array.isArray(d.features) }));
  });

  def('prices', ['market'], async () => {
    const d = await ownJSON('data/live/prices.json');
    return { st: 'ok', data: d, at: Date.parse(d.generated_utc) };
  });

  /* ======================================================= derived data */
  /* Monthly and yearly normals from ERA5 days. A normal is the plain mean
     over the whole years 1991 to 2020 (WMO standard period). */
  function normals(dy) {
    const t0 = dy.time, P = dy.precipitation_sum || [], E = dy.et0_fao_evapotranspiration || [], T = dy.temperature_2m_mean || [];
    const yrs = {};
    for (let i = 0; i < t0.length; i++) {
      const y = +t0[i].slice(0, 4), m = +t0[i].slice(5, 7) - 1;
      const Y = yrs[y] || (yrs[y] = { days: 0, rain: 0, et0: 0, mr: new Array(12).fill(0), me: new Array(12).fill(0), ts: 0, tn: 0 });
      Y.days++;
      if (isNum(P[i])) { Y.rain += P[i]; Y.mr[m] += P[i]; }
      if (isNum(E[i])) { Y.et0 += E[i]; Y.me[m] += E[i]; }
      if (isNum(T[i])) { Y.ts += T[i]; Y.tn++; }
    }
    const whole = Object.keys(yrs).map(Number).filter((y) => yrs[y].days >= 365).sort();
    let base = whole.filter((y) => y >= 1991 && y <= 2020);
    if (base.length < 10) base = whole;
    if (!base.length) return null;
    const mean = (f) => base.reduce((a, y) => a + f(yrs[y]), 0) / base.length;
    const monthRain = [], monthEt0 = [];
    for (let m = 0; m < 12; m++) { monthRain.push(mean((Y) => Y.mr[m])); monthEt0.push(mean((Y) => Y.me[m])); }
    const tAll = base.reduce((a, y) => a + yrs[y].ts, 0), nAll = base.reduce((a, y) => a + yrs[y].tn, 0);
    return {
      years: base.length, first: base[0], last: base[base.length - 1],
      annual: mean((Y) => Y.rain), monthRain, monthEt0, temp: nAll ? tAll / nAll : null,
      byYear: whole.map((y) => ({ y, rain: yrs[y].rain })),
      /* normal rain from 1 January to a month and day, for "this year to date" */
      toDate(m, d) {
        let s = 0;
        base.forEach((y) => {
          for (let i = 0; i < t0.length; i++) {
            if (+t0[i].slice(0, 4) !== y) continue;
            const mm = +t0[i].slice(5, 7), dd = +t0[i].slice(8, 10);
            if ((mm < m || (mm === m && dd <= d)) && isNum(P[i])) s += P[i];
          }
        });
        return s / base.length;
      },
    };
  }

  /* Up to 10 places to visit, the highest-scored cells in the box at least
     300 m apart (the same rule as the map's Select area card). */
  function scoutPoints(cells) {
    const cand = cells.filter((c) => c.band >= 2 && c.band <= 4).map((c) => [c.band * 8 + c.q, c]);
    cand.sort((x, y) => y[0] - x[0]);
    const out = [];
    for (const [, c] of cand) {
      if (out.length >= 10) break;
      const far = out.every((o) => {
        const dx = (c.lon - o.lon) * 111320 * Math.cos(c.lat * Math.PI / 180), dy = (c.lat - o.lat) * 111320;
        return dx * dx + dy * dy >= 300 * 300;
      });
      if (far) out.push({ lat: c.lat, lon: c.lon, band: c.band, q: c.q, region: c.tile });
    }
    return out;
  }

  /* ========================================================== drawing */
  const kv = (rows) => '<dl class="tgr-kv">' + rows.filter(Boolean).map((r) => '<dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl>';
  const P = (cls, s) => '<p class="' + cls + '">' + esc(s) + '</p>';
  const srcP = (s) => P('tgr-src', s);
  const h3 = (s) => '<h3>' + esc(s) + '</h3>';
  const waitP = () => P('tgr-wait', t('loading'));
  const staleP = (r) => (r && r.stale ? P('tgr-stale', t('stale', { age: ageText(r.at) })) : '');
  const failP = (what, r, retry) => P('tgr-fail', t('fail.line', { what: t('what.' + what), why: whyText(r && r.err) }))
    + (retry ? '<button type="button" class="btn tgr-retry" data-retry="' + retry + '">' + esc(t('retry')) + '</button>' : '');
  const lineP = (s) => P('tgr-line', s);
  /* A table, labels left and numbers right. textCols lists the columns, after
     the first, that hold words and so stay left aligned. */
  const tbl = (head, rows, cls, textCols) => {
    const al = (i) => (!i ? '' : (textCols || []).indexOf(i) >= 0 ? 'txt' : 'num');
    return '<div class="tgr-tw"><table class="tgr-t' + (cls ? ' ' + cls : '') + '"><thead><tr>' + head.map((h, i) => '<th' + (i ? ' class="' + al(i) + '"' : '') + ' scope="col">' + esc(h) + '</th>').join('') + '</tr></thead><tbody>'
      + rows.map((r) => '<tr>' + r.map((c, i) => (i ? '<td class="' + al(i) + '" data-label="' + esc(head[i]) + '">' : '<th scope="row">') + c + (i ? '</td>' : '</th>')).join('') + '</tr>').join('') + '</tbody></table></div>';
  };
  const D = (name) => (S && S.D[name]) || { st: 'loading' };
  const st = (name) => D(name).st;

  /* Bars, label left, bar, value right. */
  function barList(rows) {
    const max = Math.max(1, ...rows.map((r) => r.v));
    return '<ul class="tgr-bars">' + rows.map((r) => '<li><span class="tgr-bl">' + esc(r.label) + '</span><span class="tgr-bb"><i style="width:'
      + (100 * r.v / max).toFixed(1) + '%' + (r.color ? ';background:' + r.color : '') + '"></i></span><span class="tgr-bv">' + esc(r.text) + '</span></li>').join('') + '</ul>';
  }

  /* ------------------------------------------------------------- 1 */
  function levelOf(a, cut) {
    if (!a || !isNum(a.chance) || !root.TGLevel) return null;
    const ch = TGCells.chance(cut);
    return TGLevel.describe({ band: a.band, q: null, why: null }, L(), { mean: ch && ch.mean });
  }
  function topReason(a) {
    const tot = a.up.reduce((x, y) => x + y, 0);
    if (!tot) return null;
    let g = 0; a.up.forEach((n, i) => { if (n > a.up[g]) g = i; });
    return { g, share: a.up[g] / tot };
  }
  /* Reason names carry the version shown (1 June reasons read the last clear
     image before 1 June). */
  const shownCut = () => { const c = D('cells'); return (c && c.data && c.data.r && c.data.r.cutoff) || (S.ctx && S.ctx.cutoff) || '0630'; };
  const groupName = (g) => (root.TGLevel ? (TGLevel.groupLabel ? TGLevel.groupLabel(g, L(), shownCut()) : TGLevel.strings[L()].group[g]) : String(g));
  const versionDate = (cut, y) => t('cut.' + (cut === '0601' ? '0601' : '0630'), { y });

  function secSum() {
    const c = D('cells');
    if (c.st === 'loading') return { st: 'loading', html: waitP() };
    if (c.st !== 'ok') return { st: 'fail', html: failP('cells', c) };
    const { r, a } = c.data;
    const year = r.year;
    let h = '';
    if (r.fellBack) h += P('tgr-warn', t('sum.fell'));
    if (!a.n || !a.np) return { st: 'line', html: h + lineP(t('sum.none')) };
    const d = levelOf(a, r.cutoff);
    const light = d && d.light;
    h += '<div class="tgr-sumtop"><div class="tgr-light" role="img" aria-label="' + esc(t('light.label') + ' ' + (light ? t('light.' + light) : t('light.none'))) + '">'
      + ['aman', 'waspada', 'bahaya'].map((k, i) => '<span class="tgr-lamp l' + i + (light === k ? ' on' : '') + '"></span>').join('') + '</div>'
      + '<div class="tgr-lvl"><span class="tgr-lw">' + esc(light ? t('light.' + light) : t('light.none')) + '</span>'
      + (d ? '<span class="tgr-ll">' + esc(d.level) + '</span>' : '') + '</div></div>';
    const dist = D('dist');
    let java = null;
    if (dist.st === 'ok' && r.cutoff === '0630' && dist.data.years && dist.data.years[String(year)]) {
      let n = 0, e = 0; const Y = dist.data.years[String(year)].kab;
      Object.keys(Y).forEach((k) => { n += Y[k][0]; e += Y[k][4]; });
      java = n ? e / n : null;
    }
    h += kv([
      [t('sum.chance'), esc(t('sum.about', { x: in100(a.chance) }))],
      java != null ? [t('sum.java'), esc(t('sum.about', { x: in100(java) }))] : null,
      [t('sum.top'), esc(pct(a.top / a.n))],
      [t('sum.rice'), esc(nf(a.n * HA) + ' ha (' + t('sum.cells', { n: nf(a.n) }) + ')')],
      [t('sum.exp'), esc(nf(a.exp * HA, a.exp * HA < 10 ? 1 : 0) + ' ha')],
    ]);
    const tr = topReason(a);
    const reason = tr ? t('sum.reason', { g: low(groupName(tr.g)), p: pct(tr.share) }) : t('sum.noreason');
    const adv = isNum(a.band) ? t('adv')[a.band] : null;
    h += '<p class="tgr-say">' + esc(reason) + '</p>';
    if (adv) h += '<p class="tgr-act"><span class="tgr-acth">' + esc(adv[0]) + '</span> ' + esc(adv[1]) + '</p>';
    if (a.n < 20) h += P('tgr-warn', t('sum.small', { n: nf(a.n) }));
    h += srcP(t('sum.src', { d: versionDate(r.cutoff, year), y: year }));
    return { st: 'ok', html: h };
  }

  /* ------------------------------------------------------------- 2 */
  function osmDigest(data, me) {
    const [lat0, lon0] = me.center;
    const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
    const P2 = (lat, lon) => [(lon - lon0) * kx, (lat - lat0) * ky];
    const segDist = (p, a, b) => {
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
      let u = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0; u = Math.max(0, Math.min(1, u));
      const x = a[0] + u * dx - p[0], y = a[1] + u * dy - p[1];
      return [Math.sqrt(x * x + y * y), a[0] + u * dx, a[1] + u * dy];
    };
    const best = { canal: null, river: null };
    const polys = [];
    for (const el of data.elements || []) {
      const tg = el.tags || {}, g = el.geometry;
      if (!Array.isArray(g) || g.length < 2) continue;
      const pts = g.filter((x) => x && isNum(x.lat)).map((x) => P2(x.lat, x.lon));
      if (tg.waterway) {
        const grp = /^(canal|drain|ditch)$/.test(tg.waterway) ? 'canal' : 'river';
        for (let i = 1; i < pts.length; i++) {
          const [d, x, y] = segDist([0, 0], pts[i - 1], pts[i]);
          if (!best[grp] || d < best[grp].d) best[grp] = { d, name: tg.name || null, kind: tg.waterway, oct: Math.round(((Math.atan2(x, y) * 180 / Math.PI) + 360) % 360 / 45) % 8 };
        }
      } else {
        const closed = g.length > 3 && g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon;
        if (!closed) continue;
        const cls = coverClass(tg);
        let x0 = 1e12, y0 = 1e12, x1 = -1e12, y1 = -1e12, area = 0;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i], q = pts[(i + 1) % pts.length];
          if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1];
          area += p[0] * q[1] - q[0] * p[1];
        }
        polys.push({ cls, pts, bb: [x0, y0, x1, y1], area: Math.abs(area / 2) });
      }
    }
    /* Land use share by sampling a 50 by 50 grid over the box. Where shapes
       overlap the smallest one wins, so a village drawn inside farmland
       counts as village. */
    polys.sort((a, b) => a.area - b.area);
    const b = me.box, N = 50, counts = {};
    let mapped = 0;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const lat = b[1] + (b[3] - b[1]) * (i + 0.5) / N, lon = b[0] + (b[2] - b[0]) * (j + 0.5) / N;
        const p = P2(lat, lon);
        for (const pg of polys) {
          if (p[0] < pg.bb[0] || p[0] > pg.bb[2] || p[1] < pg.bb[1] || p[1] > pg.bb[3]) continue;
          if (inRing(p[0], p[1], pg.pts)) { counts[pg.cls] = (counts[pg.cls] || 0) + 1; mapped++; break; }
        }
      }
    }
    return { canal: best.canal, river: best.river, cover: counts, total: N * N, mapped };
  }
  function coverClass(tg) {
    const lu = tg.landuse, na = tg.natural;
    if (/^(farmland|paddy|rice|farmyard|allotments)$/.test(lu || '') || tg.crop === 'rice') return 'farm';
    if (/^(residential|village|garages)$/.test(lu || '')) return 'houses';
    if (/^(orchard|plantation|vineyard)$/.test(lu || '')) return 'trees';
    if (lu === 'forest' || /^(wood|scrub)$/.test(na || '')) return 'forest';
    if (/^(reservoir|basin|aquaculture|salt_pond)$/.test(lu || '') || /^(water|wetland)$/.test(na || '')) return 'water';
    if (/^(industrial|commercial|retail|quarry)$/.test(lu || '')) return 'industry';
    if (/^(grass|meadow|village_green|recreation_ground)$/.test(lu || '')) return 'grass';
    return 'other';
  }

  function secLand() {
    const me = S, bi = boxInfo(me.box);
    const rows = [
      [t('land.area'), esc(nf(bi.ha) + ' ha')],
      [t('land.size'), esc(t('sub.box', { w: nf(bi.wkm, 1), h: nf(bi.hkm, 1) }))],
    ];
    const c = D('cells');
    if (c.st === 'ok') {
      rows.push([t('land.rice'), esc(nf(c.data.a.n * HA) + ' ha (' + t('sum.cells', { n: nf(c.data.a.n) }) + ')')]);
      rows.push([t('land.riceShare'), esc(pct(Math.min(1, c.data.a.n * HA / Math.max(bi.ha, 1e-9))))]);
    }
    rows.push([t('land.centre'), '<a href="https://maps.google.com/?q=' + me.center[0].toFixed(5) + ',' + me.center[1].toFixed(5) + '" target="_blank" rel="noopener">'
      + me.center[0].toFixed(5) + ', ' + me.center[1].toFixed(5) + '</a>']);
    let h = '';
    let state = 'ok';
    const adm = D('admin'), dz = D('desa');
    let lines = '';
    if (adm.st === 'loading') state = 'loading';
    else if (adm.st === 'ok') {
      const A = adm.data;
      rows.push([t('land.prov'), esc(t('prov')[A.prov] || A.prov)]);
      if (A.kab) rows.push([t('land.kab'), esc(A.kab)]);
      rows.push([t('land.kec'), esc(A.near ? t('land.nearKec', { n: A.kec }) : A.kec)]);
    } else if (adm.st === 'fail') lines += failP('admin', adm);
    if (dz.st === 'ok') rows.push([t('land.desa'), esc(dz.data.how === 'box' ? t('land.boxDesa', { n: dz.data.nama }) : dz.data.nama)]);
    else if (dz.st !== 'loading') lines += lineP(t('land.nodesa'));
    h += kv(rows) + lines;
    if (adm.st === 'ok') h += srcP(t('land.adminSrc'));

    /* height and slope */
    const ev = D('elev');
    if (ev.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (ev.st === 'ok') {
      const z = ev.data.elevation, pts = ev.data._pts;
      const lat0 = me.center[0], kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
      /* least-squares plane z = a + bx + cy over the nine points */
      const X = pts.map((p) => (p[1] - me.center[1]) * kx), Y = pts.map((p) => (p[0] - me.center[0]) * ky);
      const n = 9, mx = X.reduce((s, v) => s + v, 0) / n, my = Y.reduce((s, v) => s + v, 0) / n, mz = z.reduce((s, v) => s + v, 0) / n;
      let sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0;
      for (let i = 0; i < n; i++) { const dx = X[i] - mx, dy = Y[i] - my, dz2 = z[i] - mz; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; sxz += dx * dz2; syz += dy * dz2; }
      const det = sxx * syy - sxy * sxy;
      const gb = det ? (sxz * syy - syz * sxy) / det : 0, gc = det ? (syz * sxx - sxz * sxy) / det : 0;
      const slope = 100 * Math.sqrt(gb * gb + gc * gc);
      const word = slope < 0.5 ? 'flat' : slope < 2 ? 'gentle' : slope < 5 ? 'sloping' : 'steep';
      h += kv([
        [t('land.elev'), esc(nf(z[4]) + ' m')],
        [t('land.elevRange'), esc(nf(Math.min(...z)) + ' ' + (L() === 'id' ? 'sampai' : 'to') + ' ' + nf(Math.max(...z)) + ' m')],
        [t('land.slope'), esc(nf(slope, 1) + '%, ' + t('slope.' + word))],
      ]) + staleP(ev) + srcP(t('land.elevSrc', { age: fetched(ev.at) }));
    } else h += failP('elev', ev, 'elev');

    /* land use and water */
    const os = D('osm');
    if (os.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (os.st === 'ok') {
      const g = os.data._dig || (os.data._dig = osmDigest(os.data, me));
      h += h3(t('land.cover'));
      if (!g.mapped) h += lineP(t('land.coverNone'));
      else {
        const order = ['farm', 'houses', 'trees', 'forest', 'water', 'industry', 'grass', 'other'];
        const rowsC = order.filter((k) => g.cover[k]).map((k) => ({ label: t('cover.' + k), v: g.cover[k], text: pct(g.cover[k] / g.total) }));
        rowsC.push({ label: t('cover.unmapped'), v: g.total - g.mapped, text: pct((g.total - g.mapped) / g.total) });
        h += barList(rowsC);
      }
      const w = (x) => (x ? esc(nf(x.d / 1000, x.d < 10000 ? 1 : 0) + ' km ' + dirWord(x.oct) + ', ' + (x.name || t('land.unnamed'))) : esc(t('land.noWater', { km: 3 })));
      h += kv([[t('land.canal'), w(g.canal)], [t('land.river'), w(g.river)]]) + staleP(os) + srcP(t('land.osmSrc', { age: fetched(os.at) }));
    } else h += failP('osm', os, 'osm');
    return { st: state, html: h };
  }

  /* ------------------------------------------------------------- 3 */
  function secModel() {
    const c = D('cells');
    if (c.st === 'loading') return { st: 'loading', html: waitP() };
    if (c.st !== 'ok') return { st: 'fail', html: failP('cells', c) };
    const { r, a } = c.data;
    if (!a.n) return { st: 'line', html: lineP(t('sum.none')) };
    let h = '';
    if (!a.nWhy) h += lineP(t('sum.noreason'));
    else {
      const rowsFor = (arr) => {
        const tot = arr.reduce((x, y) => x + y, 0);
        return arr.map((n, g) => [n, g]).filter((x) => x[0]).sort((x, y) => y[0] - x[0]).slice(0, 3).map(([n, g]) => [esc(groupName(g)), esc(pct(n / tot))]);
      };
      h += tbl([t('model.up'), t('model.share')], rowsFor(a.up));
      h += tbl([t('model.dn'), t('model.share')], rowsFor(a.dn));
      const two = (v) => nf(v, 2);
      h += tbl(['', t('model.box'), t('model.typ')], [
        [esc(t('model.green')), a.nn ? esc(two(a.nd / a.nn)) : esc(t('model.noimg')), a.nn ? esc(two(a.tnd / a.nn)) : ''],
        [esc(t('model.wet')), a.ln ? esc(two(a.lw / a.ln)) : esc(t('model.noimg')), a.ln ? esc(two(a.tlw / a.ln)) : ''],
      ]);
      h += srcP(t('model.src', { v: t('ver.' + (r.cutoff === '0601' ? '0601' : '0630')) }));
    }
    if (a.np) {
      const lab = root.TGLevel ? TGLevel.strings[L()].chance : ['0', '1', '2', '3', '4'];
      h += h3(t('model.bands')) + barList([4, 3, 2, 1, 0].map((b) => ({ label: lab[b], v: a.bands[b], color: RISK[b],
        text: nf(a.bands[b]) + ' ' + (L() === 'id' ? 'sel' : 'cells') + ', ' + nf(a.bands[b] * HA) + ' ha, ' + pct(a.bands[b] / a.np) })));
    }
    return { st: 'ok', html: h };
  }

  /* ------------------------------------------------------------- 4 */
  function seriesChart(s, which) {
    const W = Math.max(300, Math.min(600, ((S && S.el.clientWidth) || 600) - 32)), H = W < 420 ? 190 : 170, m = { l: 34, r: 16, t: 10, b: 22 };
    const all = [];
    [2025, 2026].forEach((y) => (s.years[y] ? s.years[y][which] : []).forEach((x) => { if (x) all.push(x.p25, x.p75, x.mean); }));
    if (!all.length) return '';
    let lo = Math.min(...all), hi = Math.max(...all);
    const step = hi - lo > 0.6 ? 0.2 : 0.1;
    lo = Math.floor((lo - 0.02) / step) * step; hi = Math.ceil((hi + 0.02) / step) * step;
    const X = (i) => m.l + i * (W - m.l - m.r) / 11, Yv = (v) => m.t + (hi - v) * (H - m.t - m.b) / (hi - lo);
    let g = '';
    for (let k = 0; k <= Math.round((hi - lo) / step); k++) {
      const v = Math.round((lo + step * k) * 10) / 10 || 0;
      g += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + Yv(v).toFixed(1) + '" y2="' + Yv(v).toFixed(1) + '" class="grid"/>'
        + '<text x="' + (m.l - 4) + '" y="' + (Yv(v) + 4).toFixed(1) + '" text-anchor="end">' + esc(nf(v, 1)) + '</text>';
    }
    t('m.short').forEach((mo, i) => { g += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(mo) + '</text>'; });
    const line = (arr, cls) => {
      let d = '', pen = false;
      arr.forEach((x, i) => { if (x) { d += (pen ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Yv(x.mean).toFixed(1); pen = true; } else pen = false; });
      return d ? '<path d="' + d + '" class="' + cls + '"/>' : '';
    };
    const band = (arr) => {
      const idx = arr.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
      if (idx.length < 2) return '';
      const top = idx.map((i) => X(i).toFixed(1) + ' ' + Yv(arr[i].p75).toFixed(1));
      const bot = idx.slice().reverse().map((i) => X(i).toFixed(1) + ' ' + Yv(arr[i].p25).toFixed(1));
      return '<path d="M' + top.join('L') + 'L' + bot.join('L') + 'Z" class="band"/>';
    };
    const a25 = s.years[2025] ? s.years[2025][which] : [], a26 = s.years[2026] ? s.years[2026][which] : [];
    return '<svg class="tgr-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(t(which === 'ndvi' ? 'hist.ndvi' : 'hist.lswi')) + '">'
      + g + band(a26) + line(a25, 'y25') + line(a26, 'y26') + '</svg>'
      + '<p class="tgr-legend"><span class="it"><span class="k y26"></span>2026, ' + esc(t('hist.mean')) + '</span> <span class="it"><span class="k band"></span>2026, ' + esc(t('hist.band'))
      + '</span> <span class="it"><span class="k y25"></span>2025, ' + esc(t('hist.mean')) + '</span></p>';
  }

  function secHist() {
    const hi = D('hist');
    let h = '', state = 'ok';
    if (hi.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (hi.st !== 'ok') { h += failP('cells', hi); state = 'fail'; }
    else {
      const rows = [2023, 2026].filter((y) => hi.data[y].n).map((y) => {
        const v = hi.data[y];
        return [esc(t('hist.ds', { y })), esc(nf(v.n)), esc(nf(v.n - v.short)), esc(nf(v.short)), esc(pct(v.short / v.n, v.short / v.n < 0.1 ? 1 : 0))];
      });
      if (rows.length) h += tbl([t('hist.season'), t('hist.scored'), t('hist.crop'), t('hist.short'), t('hist.share')], rows) + srcP(t('hist.src'));
      else h += lineP(t('sum.none'));
      h += lineP(t('hist.y2019'));
    }
    const se = D('series');
    h += h3(t('hist.series'));
    if (se.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (se.st !== 'ok') h += lineP(t('hist.noseries'));
    else {
      const s = se.data;
      const y25 = s.years[2025], y26 = s.years[2026];
      /* greenness now against the same month last season, as numbers */
      /* The latest month that is complete in 2026 (not the month of the last
         image) and has a clear image for at least 30% of the cells in both
         years. Wet-season months with few clear images are passed over. */
      let m = -1;
      const lastM = s.last ? Number(String(s.last).slice(5, 7)) - 1 : 11, lastD = s.last ? Number(String(s.last).slice(8, 10)) : 31;
      const upTo = lastD >= 28 ? lastM : lastM - 1;
      const enough = (x) => x && x.n >= Math.max(3, 0.3 * s.n);
      if (y25 && y26) for (let i = Math.min(11, upTo); i >= 0; i--) { if (enough(y26.ndvi[i]) && enough(y25.ndvi[i])) { m = i; break; } }
      h += h3(t('hist.now'));
      if (m < 0) h += lineP(t('hist.nocommon'));
      else {
        const a = y26.ndvi[m].mean, b = y25.ndvi[m].mean, dlt = a - b;
        const dtext = Math.abs(dlt) < 0.005 ? t('hist.same') : t(dlt > 0 ? 'hist.higher' : 'hist.lower', { v: nf(Math.abs(dlt), 2) });
        h += '<p class="tgr-say">' + esc(t('hist.nowv', { m: t('m.long')[m], y: 2026, y0: 2025, a: nf(a, 2), b: nf(b, 2), d: dtext })) + '</p>';
      }
      h += h3(t('hist.ndvi')) + seriesChart(s, 'ndvi') + h3(t('hist.lswi')) + seriesChart(s, 'lswi');
      const cellv = (x) => (x ? esc(nf(x.mean, 2)) : '');
      h += tbl([t('hist.month'), 'NDVI 2025', 'NDVI 2026', 'LSWI 2025', 'LSWI 2026'], t('m.short').map((mo, i) => [esc(mo),
        cellv(y25 && y25.ndvi[i]), cellv(y26 && y26.ndvi[i]), cellv(y25 && y25.lswi[i]), cellv(y26 && y26.lswi[i])]), 'tgr-months');
      h += srcP(t('hist.seriesSrc', { n: nf(s.n), d: s.last ? fmtDate(s.last) : '' }).replace(', .', '.'));
    }
    return { st: state, html: h };
  }

  /* ------------------------------------------------------------- 5 */
  const doyDate = (y, d) => new Date(y, 0, 1 + Math.round(d) - 1);
  function secPlant() {
    const p = D('pilot');
    if (p.st === 'loading') return { st: 'loading', html: waitP() };
    if (p.st === 'out') return { st: 'line', html: lineP(t('plant.out')) };
    if (p.st === 'none') return { st: 'line', html: lineP(t('plant.none')) };
    if (p.st !== 'ok') return { st: 'fail', html: failP('fields', p) };
    const { inside, meta, rend } = p.data;
    let h = '';
    const block = (title, year, key) => {
      const dd = inside.map((f) => f[key]).filter(isNum).sort((x, y) => x - y);
      if (!dd.length) return h3(title) + kv([[t('plant.fields'), esc(t('plant.of', { a: nf(0), b: nf(inside.length) }))]]);
      const med = dd[Math.floor(dd.length / 2)];
      const bins = {};
      dd.forEach((d) => { const k = Math.floor((d - 1) / 14); bins[k] = (bins[k] || 0) + 1; });
      const ks = Object.keys(bins).map(Number).sort((x, y) => x - y);
      const rows = [];
      for (let k = ks[0]; k <= ks[ks.length - 1]; k++) rows.push({ label: t('plant.from', { d: fmtDate(doyDate(year, k * 14 + 1), false) }), v: bins[k] || 0, text: nf(bins[k] || 0) });
      return h3(title) + kv([
        [t('plant.fields'), esc(t('plant.of', { a: nf(dd.length), b: nf(inside.length) }) + ' (' + pct(dd.length / inside.length) + ')')],
        [t('plant.median'), esc(fmtDate(doyDate(year, med)))],
      ]) + '<p class="tgr-cap">' + esc(t('plant.histo')) + '</p>' + barList(rows);
    };
    h += block(t('plant.g26'), 2026, 'plant26');
    h += block(t('plant.g23'), 2023, 'plant23');
    h += h3(t('plant.rend'));
    if (rend && rend.fields) {
      const rs = inside.map((f) => rend.fields[f.id]).filter(Boolean), tan = rs.filter((x) => x.status === 'tanam');
      h += kv([[t('plant.fields'), esc(t('plant.of', { a: nf(tan.length), b: nf(rs.length) }))]]);
    } else h += lineP(t('plant.norend'));
    const last = meta && meta.data_dates && meta.data_dates.sentinel1_last_2026;
    h += srcP(t('plant.src', { d: last ? fmtDate(last) : '' }));
    return { st: 'ok', html: h };
  }

  /* ------------------------------------------------------------- 6 */
  function bmkgDays(doc0) {
    const steps = [];
    const walk = (x) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (x && typeof x === 'object') {
        if (x.local_datetime && (x.t !== undefined || x.weather_desc !== undefined)) { steps.push(x); return; }
        Object.values(x).forEach(walk);
      }
    };
    walk(doc0);
    const days = {};
    steps.sort((a, b) => (a.local_datetime < b.local_datetime ? -1 : 1)).forEach((s) => {
      const d = s.local_datetime.slice(0, 10);
      const x = days[d] || (days[d] = { rain: 0, nr: 0, tmax: null, tmin: null, hu: 0, nh: 0, desc: {} });
      if (isNum(s.tp)) { x.rain += s.tp; x.nr++; }
      if (isNum(s.t)) { x.tmax = x.tmax == null ? s.t : Math.max(x.tmax, s.t); x.tmin = x.tmin == null ? s.t : Math.min(x.tmin, s.t); }
      if (isNum(s.hu)) { x.hu += s.hu; x.nh++; }
      const ds = L() === 'en' ? (s.weather_desc_en || s.weather_desc) : s.weather_desc;
      if (ds) x.desc[ds] = (x.desc[ds] || 0) + 1;
    });
    return Object.keys(days).sort().slice(0, 3).map((d) => {
      const x = days[d];
      return { d, rain: x.nr ? x.rain : null, tmax: x.tmax, tmin: x.tmin, hu: x.nh ? x.hu / x.nh : null, desc: Object.keys(x.desc).sort((a, b) => x.desc[b] - x.desc[a])[0] || '' };
    });
  }
  const oniInfo = (o) => {
    const a = Number(o.latest.anom), abs = Math.abs(a);
    const phase = a >= 0.5 ? 'el' : a <= -0.5 ? 'la' : 'neu';
    const strength = abs >= 2 ? 'vstrong' : abs >= 1.5 ? 'strong' : abs >= 1 ? 'moderate' : 'weak';
    const ss = 'DJFMAMJJASONDJ', i = ss.indexOf(o.latest.season), y = Number(o.latest.year), M = t('m.short');
    let season = o.latest.season + ' ' + y;
    if (i >= 0) {
      const m0 = (i + 11) % 12, m2 = (i + 1) % 12;
      const y0 = i === 0 ? y - 1 : y, y2 = i === 11 ? y + 1 : y;
      season = M[m0] + (y0 !== y2 ? ' ' + y0 : '') + ' ' + (L() === 'id' ? 'sampai' : 'to') + ' ' + M[m2] + ' ' + y2;
    }
    return { a, phase, strength, season };
  };

  function secWx() {
    const me = S;
    let h = '', state = 'ok';
    const loading = () => { state = 'loading'; return waitP(); };
    /* BMKG */
    const bm = D('bmkg');
    h += h3(t('wx.bmkg'));
    if (bm.st === 'loading') h += loading();
    else if (bm.st === 'out') h += lineP(t('wx.bmkgOnly'));
    else if (bm.st !== 'ok') h += failP('bmkg', bm);
    else {
      const days = bmkgDays(bm.data.response || bm.data);
      if (!days.length) h += failP('bmkg', { err: { kind: 'shape' } });
      else {
        const anyRain = days.some((d) => d.rain != null);
        const head = [t('wx.date'), '', t('wx.tmax'), t('wx.tmin')].concat(anyRain ? [t('wx.rain')] : []);
        h += tbl(head, days.map((d) => [esc(fmtDate(d.d)), esc(d.desc), d.tmax != null ? esc(nf(d.tmax)) : '', d.tmin != null ? esc(nf(d.tmin)) : '']
          .concat(anyRain ? [d.rain != null ? esc(nf(d.rain, 1)) : ''] : [])), 'tgr-bmkg', [1]);
        if ((Date.now() - bm.at) / 3600e3 > 24) h += P('tgr-warn', t('wx.bmkgOld'));
        h += srcP(t('wx.bmkgSrc', { d: ageText(bm.at) }));
      }
    }
    /* 16 days */
    const fc = D('fc');
    h += h3(t('wx.f16'));
    if (fc.st === 'loading') h += loading();
    else if (fc.st !== 'ok') h += failP('fc', fc, 'fc');
    else {
      const d = fc.data.daily, n = d.time.length;
      const v = (k, i, dg) => (d[k] && isNum(d[k][i]) ? esc(nf(d[k][i], dg)) : '');
      const rows = [];
      for (let i = 0; i < n; i++) rows.push([esc(fmtDate(d.time[i], false)), v('precipitation_sum', i, 1),
        d.precipitation_probability_max && isNum(d.precipitation_probability_max[i]) ? esc(nf(d.precipitation_probability_max[i]) + '%') : '',
        v('temperature_2m_max', i, 0), v('temperature_2m_min', i, 0)]);
      const sum = (k) => (d[k] || []).filter(isNum).reduce((a, b) => a + b, 0);
      rows.push([esc(t('wx.total')), esc(nf(sum('precipitation_sum'), 0)), '', '', '']);
      h += tbl([t('wx.date'), t('wx.rain'), t('wx.prob'), t('wx.tmax'), t('wx.tmin')], rows, 'tgr-fc') + staleP(fc) + srcP(t('wx.f16src', { age: fetched(fc.at) }));
      /* water balance */
      const rain = sum('precipitation_sum'), et0 = sum('et0_fao_evapotranspiration');
      if (et0 > 0) {
        const need0 = RICE_KC_MID * et0;
        h += h3(t('wx.bal')) + kv([
          [t('wx.balRain'), esc(nf(rain) + ' mm')],
          [t('wx.balNeed'), esc(nf(need0) + ' mm')],
          [t('wx.balDiff'), esc(signed(rain - need0) + ' mm')],
        ]) + srcP(t('wx.balSrc'));
      }
    }
    /* normals, dry season balance, year by year */
    const ar = D('arch');
    h += h3(t('wx.years'));
    if (ar.st === 'loading') h += loading();
    else if (ar.st !== 'ok' || !ar.norm) h += failP('arch', ar, 'arch');
    else {
      const N = ar.norm;
      const vs = (x, nrm) => { const p = Math.round(100 * (x - nrm) / nrm); return Math.abs(p) < 5 ? t('wx.same') : t(p > 0 ? 'wx.above' : 'wx.below', { p: nf(Math.abs(p)) }); };
      const yrs = N.byYear.slice(-10).reverse();
      h += tbl([t('wx.year'), t('wx.mm'), t('wx.vs')], [[esc(t('wx.normal')), esc(nf(N.annual)), '']].concat(yrs.map((y) => [esc(String(y.y)), esc(nf(y.rain)), esc(vs(y.rain, N.annual))])));
      const yt = D('ytd');
      if (yt.st === 'loading') h += loading();
      else if (yt.st === 'ok') {
        const dd = yt.data.daily, lastI = dd.time.length - 1;
        const tot = (dd.precipitation_sum || []).filter(isNum).reduce((a, b) => a + b, 0);
        const lastD = dd.time[lastI], mm = +lastD.slice(5, 7), day = +lastD.slice(8, 10);
        const nrm = N.toDate(mm, day);
        h += kv([[t('wx.ytd'), esc(t('wx.ytdv', { a: nf(tot), d: fmtDate(lastD), b: nf(nrm), v: vs(tot, nrm) }))]]) + staleP(yt);
      } else if (yt.st === 'fail') h += failP('ytd', yt, 'ytd');
      h += staleP(ar) + srcP(t('wx.yearsSrc', { age: fetched(ar.at) }));
      if (root.Agro && Agro.waterBalance) {
        const wb = Agro.waterBalance(N.monthRain, N.monthEt0, RICE_KC_MID, 120, { season: 'driest' });
        if (wb) {
          const M = t('m.long');
          h += h3(t('wx.dry')) + kv([
            [t('wx.months'), esc(M[wb.start_month - 1] + ' ' + (L() === 'id' ? 'sampai' : 'to') + ' ' + M[wb.end_month - 1])],
            [t('wx.dryRain'), esc(nf(wb.rain_mm) + ' mm')],
            [t('wx.dryEff'), esc(nf(wb.rain_effective_mm) + ' mm')],
            [t('wx.dryNeed'), esc(nf(wb.crop_need_mm) + ' mm')],
            [t('wx.dryGap'), esc(nf(wb.irrigation_need_mm) + ' mm')],
          ]) + srcP(t('wx.drySrc'));
        }
      }
    }
    /* El Nino */
    const on = D('oni');
    h += h3(t('wx.oni'));
    if (on.st === 'loading') h += loading();
    else if (on.st !== 'ok') h += failP('oni', on);
    else {
      const o = oniInfo(on.data);
      const v = (o.a > 0 ? '+' : o.a < 0 ? '\u2212' : '') + nf(Math.abs(o.a), 1);
      h += '<p class="tgr-say">' + esc(o.phase === 'neu' ? t('oni.vn', { v, season: o.season }) : t('oni.v', { phase: t('oni.' + o.phase), strength: t('oni.' + o.strength), v, season: o.season }))
        + ' ' + esc(t('oni.' + o.phase + 'x')) + '</p>' + srcP(t('oni.src', { d: ageText(on.at) }));
    }
    /* river */
    const fl = D('flood');
    h += h3(t('wx.river'));
    if (fl.st === 'loading') h += loading();
    else if (fl.st === 'none') h += lineP(t('wx.qNone'));
    else if (fl.st !== 'ok') h += failP('flood', fl, 'flood');
    else {
      const d = fl.data.daily, today = isoDay(new Date());
      let ti = d.time.indexOf(today); if (ti < 0) ti = Math.min(d.time.length - 1, 31);
      const q = d.river_discharge;
      const past = q.slice(Math.max(0, ti - 30), ti).filter(isNum);
      let pk = -1; for (let i = ti; i < q.length; i++) if (isNum(q[i]) && (pk < 0 || q[i] > q[pk])) pk = i;
      const dg = (x) => (x < 10 ? 2 : x < 100 ? 1 : 0);
      h += kv([
        isNum(q[ti]) ? [t('wx.qNow'), esc(t('wx.qv', { v: nf(q[ti], dg(q[ti])) }))] : null,
        past.length ? [t('wx.q30'), esc(t('wx.qr', { a: nf(Math.min(...past), dg(Math.min(...past))), b: nf(Math.max(...past), dg(Math.max(...past))) }))] : null,
        pk >= 0 ? [t('wx.qPeak'), esc(t('wx.qon', { v: nf(q[pk], dg(q[pk])), d: fmtDate(d.time[pk]) }))] : null,
      ]) + staleP(fl) + srcP(t('wx.qSrc', { age: fetched(fl.at) }));
    }
    void me;
    return { st: state, html: h };
  }

  /* ------------------------------------------------------------- 7 */
  function secSoil() {
    const so = D('soil');
    if (so.st === 'loading') return { st: 'loading', html: waitP() };
    if (so.st !== 'ok') return { st: 'fail', html: failP('soil', so, 'soil') };
    const s = so.data;
    const rows = [], miss = [];
    const tex = root.Agro && Agro.usdaTexture && [s.sand, s.silt, s.clay].every(isNum) && Math.abs(s.sand + s.silt + s.clay - 100) < 8
      ? Agro.usdaTexture(s.sand * 100 / (s.sand + s.silt + s.clay), s.silt * 100 / (s.sand + s.silt + s.clay), s.clay * 100 / (s.sand + s.silt + s.clay)) : null;
    if (tex) rows.push([t('soil.tex'), esc(cap(t('tex')[tex] || tex))]);
    [['clay', 'soil.clay'], ['sand', 'soil.sand'], ['silt', 'soil.silt']].forEach(([k, lab]) => { if (isNum(s[k])) rows.push([t(lab), esc(nf(s[k], 0) + '%')]); else miss.push(t(lab)); });
    if (isNum(s.phh2o)) {
      const ci = root.Agro && Agro.phClass ? Agro.phClass(s.phh2o) : null;
      rows.push([t('soil.ph'), esc(nf(s.phh2o, 1) + (ci != null ? ', ' + t('phc')[ci] : ''))]);
    } else miss.push(t('soil.ph'));
    if (isNum(s.soc)) rows.push([t('soil.soc'), esc(t('soil.socv', { v: nf(s.soc, 1) }))]); else miss.push(t('soil.soc'));
    let h = kv(rows) + P('tgr-cap', t('soil.depth'));
    if (!tex && [s.sand, s.silt, s.clay].every(isNum)) h += lineP(t('soil.notex'));
    if (isNum(s.phh2o)) h += '<p class="tgr-say">' + esc(t(s.phh2o < 5.5 ? 'soil.phLow' : s.phh2o > 7 ? 'soil.phHigh' : 'soil.phGood')) + '</p>';
    if (miss.length) h += lineP(t('soil.partial', { list: listJoin(miss) }));
    h += staleP(so) + srcP(t('soil.src', { age: fetched(so.at) }));
    return { st: 'ok', html: h };
  }

  /* ------------------------------------------------------------- 8 */
  function secSun() {
    const fc = D('fc');
    if (fc.st === 'loading') return { st: 'loading', html: waitP() };
    if (fc.st !== 'ok') return { st: 'fail', html: failP('fc', fc, 'fc') };
    const d = fc.data.daily;
    const vals = (k) => (d[k] || []).filter(isNum);
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const rad = avg(vals('shortwave_radiation_sum')), sun = avg(vals('sunshine_duration'));
    const tx = (d.temperature_2m_max || []).map((v, i) => [v, d.time[i]]).filter((x) => isNum(x[0]));
    const hot = tx.slice().sort((a, b) => b[0] - a[0]).slice(0, 3);
    const rows = [
      rad != null ? [t('sun.rad'), esc(t('sun.radv', { v: nf(rad, 1) }))] : null,
      sun != null ? [t('sun.hours'), esc(t('sun.hoursv', { v: nf(sun / 3600, 1) }))] : null,
      hot.length ? [t('sun.hot'), hot.map((x) => esc(t('sun.tv', { v: nf(x[0], 1), d: fmtDate(x[1], false) }))).join('<br>')] : null,
      tx.length ? [t('sun.d35'), esc(nf(tx.filter((x) => x[0] >= 35).length))] : null,
    ];
    return { st: 'ok', html: kv(rows) + '<p class="tgr-say">' + esc(t('sun.note')) + '</p>' + staleP(fc) + srcP(t('sun.src', { age: fetched(fc.at) })) };
  }

  /* ------------------------------------------------------------- 9 */
  function secThreat() {
    const me = S, [lat, lon] = me.center;
    let h = '', state = 'ok';
    const cx = D('ctx'), around = cx.st === 'ok' && root.Hazards && Hazards.around ? Hazards.around(cx.data, lat, lon, { fireKm: [25, 100], quakeKm: 300, floodKm: 300 }) : null;
    /* fires */
    h += h3(t('th.fire'));
    if (cx.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (!around || !around.fires) h += failP('ctx', cx.st === 'ok' ? { err: { kind: 'shape' } } : cx);
    else {
      const F = around.fires, nr = F.near;
      h += kv([
        [t('th.fire25'), esc(nf(F.within[0].n))],
        [t('th.fire100'), esc(nf(F.within[1].n))],
        [t('th.fireNear'), nr && nr.km <= 100 ? esc(t('th.at', { km: kmText(nr.km, nr.oct), d: fmtDate(nr.acq_date) })) : esc(t('th.fireNone'))],
      ]) + srcP(t('th.fireSrc', { d: ageText(cx.at) }));
    }
    /* air */
    const ai = D('air');
    h += h3(t('th.air'));
    if (ai.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (ai.st !== 'ok') h += failP('air', ai, 'air');
    else {
      const H0 = ai.data.hourly, now = Date.now();
      const past = (k) => H0.time.map((x, i) => [Date.parse(/Z$|[+-]\d\d:?\d\d$/.test(x) ? x : x + 'Z'), H0[k] && H0[k][i]]).filter((x) => isNum(x[1]) && x[0] <= now && x[0] > now - 24 * 3600e3).map((x) => x[1]);
      const p25 = past('pm2_5'), p10 = past('pm10');
      const av = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const row = (lab, arr, who) => {
        if (!arr.length) return null;
        const v = av(arr);
        return [lab, esc(t('th.ug', { v: nf(v, 0) }) + ', ' + (v > who ? t('th.over', { v: nf(v / who, 1) }) : t('th.under')))];
      };
      const rows = [row(t('th.pm25'), p25, 15), row(t('th.pm10'), p10, 45)].filter(Boolean);
      h += rows.length ? kv(rows) + P('tgr-cap', t('th.who', { a: '15', b: '45' })) + staleP(ai) + srcP(t('th.airSrc', { age: fetched(ai.at) }))
        : failP('air', { err: { kind: 'shape' } }, 'air');
    }
    /* earthquakes */
    const qk = D('quake');
    h += h3(t('th.quake'));
    if (qk.st === 'loading') { h += waitP(); state = 'loading'; }
    else {
      let ev = null, srcLine = '';
      if (qk.st === 'ok') {
        ev = qk.data.features.map((f) => {
          const c = f.geometry && f.geometry.coordinates, p = f.properties || {};
          if (!c || !isNum(c[0])) return null;
          return { mag: p.mag, place: p.place || '', time: p.time, km: km(lat, lon, c[1], c[0]), oct: octOf(lat, lon, c[1], c[0]) };
        }).filter(Boolean);
        srcLine = staleP(qk) + srcP(t('th.qSrc', { age: fetched(qk.at) }));
      } else if (around && around.quakes) {
        const cut = Date.now() - 30 * 86400e3;
        ev = around.quakes.events.filter((e) => Date.parse(e.time_utc) >= cut).map((e) => ({ mag: e.magnitude, place: e.place || '', time: Date.parse(e.time_utc), km: e.km, oct: e.oct }));
        srcLine = srcP(t('th.qSrcFile', { d: ageText(cx.at) }));
      }
      if (!ev) h += failP('quake', qk, 'quake');
      else {
        const big = ev.slice().sort((a, b) => b.mag - a.mag)[0];
        h += kv([
          [t('th.qCount'), esc(ev.length ? nf(ev.length) : t('th.qNone'))],
          big ? [t('th.qBig'), esc(t('th.qv', { m: nf(big.mag, 1), place: big.place, d: fmtDate(big.time), km: kmText(big.km, big.oct) }))] : null,
        ]) + srcLine;
      }
    }
    /* floods */
    h += h3(t('th.flood'));
    if (cx.st === 'loading') { h += waitP(); state = 'loading'; }
    else if (!around || !around.floods) h += failP('ctx', cx.st === 'ok' ? { err: { kind: 'shape' } } : cx);
    else {
      const ev = around.floods.events;
      const lvl = (e) => { const x = (e.detail && e.detail.gdacs_alert_level) || ''; return t('th.lvl')[x] || x; };
      h += ev.length ? kv(ev.slice(0, 3).map((e) => [esc(fmtDate(e.when)), esc(cap(t('th.floodv', { lvl: lvl(e), km: kmText(e.km, e.oct) })))]))
        : lineP(t('th.floodNone'));
      h += srcP(t('th.floodSrc', { d: ageText(cx.at) }));
    }
    return { st: state, html: h };
  }

  /* ------------------------------------------------------------ 10 */
  function nextStart(month) {
    const now = new Date();
    let d = new Date(now.getFullYear(), month - 1, 1);
    if (d < new Date(now.getTime() - 15 * 86400e3)) d = new Date(now.getFullYear() + 1, month - 1, 1);
    return d;
  }
  function secCrops() {
    if (!root.Agro || !Agro.CROPS) return { st: 'fail', html: failP('arch', { err: { kind: 'file' } }) };
    const ar = D('arch'), so = D('soil');
    if (ar.st === 'loading' || so.st === 'loading') return { st: 'loading', html: waitP() };
    const N = ar.st === 'ok' ? ar.norm : null;
    const ph = so.st === 'ok' && isNum(so.data.phh2o) ? so.data.phh2o : null;
    const have = [], miss = [];
    (N && isNum(N.temp) ? have : miss).push(t('crop.list.temp'));
    (N && isNum(N.annual) ? have : miss).push(t('crop.list.rain'));
    (ph != null ? have : miss).push(t('crop.list.ph'));
    if (!have.length) return { st: 'fail', html: lineP(t('crop.none')) + (ar.st !== 'ok' ? failP('arch', ar, 'arch') : '') + (so.st !== 'ok' ? failP('soil', so, 'soil') : '') };
    const site = { climate: { normals: N ? { mean_temp_c: N.temp, annual_rain_mm: N.annual } : null }, soil: ph != null ? { topsoil: { phh2o: ph } } : null, available: { normals: 'x', soil: 'x' } };
    const wet = N && Agro.wetSeason ? Agro.wetSeason(N.monthRain, N.monthEt0) : null;
    const startM = wet && wet.months > 0 ? (wet.months === 12 ? (new Date().getMonth() + 2 - 1) % 12 + 1 : wet.start_month) : null;
    const plantD = startM ? nextStart(startM) : null;
    const held = (byF) => {
      const out = [];
      ['poor', 'marginal'].forEach((v) => ['temp', 'rain', 'ph'].forEach((f) => { if (byF[f] && byF[f].verdict === v) out.push(t('crop.lim.' + v, { f: t('crop.list.' + f) })); }));
      const scored = ['temp', 'rain', 'ph'].some((f) => byF[f] && byF[f].verdict && byF[f].verdict !== 'unknown');
      return out.length ? cap(out.join(', ')) : scored ? cap(t('crop.heldNone')) : '';
    };
    const rows = Agro.CROPS.map((c) => {
      const s = Agro.suitability(site, c.id);
      const byF = {}; (s.bands || []).forEach((b) => { byF[b.factor] = b; });
      const cyc = c.cycle_days_fao && isNum(c.cycle_days_fao.min) ? Math.round((c.cycle_days_fao.min + c.cycle_days_fao.max) / 2)
        : c.cycle_days && isNum(c.cycle_days.min) ? Math.round((c.cycle_days.min + c.cycle_days.max) / 2) : null;
      let water = '';
      if (c.water_mm) water = t('crop.waterFao', { a: nf(c.water_mm.min), b: nf(c.water_mm.max) });
      else if (N && startM && c.kc && isNum(c.kc.mid) && cyc) {
        const wb = Agro.waterBalance(N.monthRain, N.monthEt0, c.kc.mid, cyc, { season: startM });
        if (wb) water = t('crop.waterKc', { a: nf(Math.round(wb.crop_need_mm / 10) * 10) });
      }
      if (!water) water = t('crop.noWater');
      const row = [esc(L() === 'id' ? c.name_id : c.name_en), isNum(s.score) ? esc(nf(s.score)) : '', esc(held(byF))];
      if (plantD) row.push(esc(fmtDate(plantD, false)), cyc ? esc(fmtDate(new Date(plantD.getTime() + cyc * 86400e3), false)) : '');
      row.push(esc(water));
      return row;
    });
    const head = [t('crop.crop'), t('crop.fit'), t('crop.held')].concat(plantD ? [t('crop.plant'), t('crop.harvest')] : []).concat([t('crop.water')]);
    let h = kv([[t('crop.inputs'), esc([N && isNum(N.temp) ? t('crop.tempv', { v: nf(N.temp, 1) }) : null, N && isNum(N.annual) ? t('crop.rainv', { v: nf(N.annual) }) : null,
      ph != null ? t('crop.phv', { v: nf(ph, 1) }) : null].filter(Boolean).join(', '))]]);
    h += tbl(head, rows, 'tgr-crops', [2]);
    h += P('tgr-say', t('crop.scored', { list: listJoin(have) }));
    if (miss.length) h += lineP(t('crop.missing', { list: cap(listJoin(miss)) }));
    if (!N) h += lineP(t('crop.noPlant'));
    else if (!startM) h += lineP(t('crop.noWet'));
    h += srcP(t('crop.method')) + (plantD ? srcP(t('crop.plantMethod')) : '') + srcP(t('crop.waterNote'));
    return { st: 'ok', html: h };
  }

  /* ------------------------------------------------------------ 11 */
  function secAdv() {
    const c = D('cells');
    if (c.st === 'loading') return { st: 'loading', html: waitP() };
    const items = [];
    if (c.st === 'ok' && isNum(c.data.a.band)) {
      const a = t('adv')[c.data.a.band];
      items.push({ h: t('adv.lvl'), text: a[0] + ' ' + a[1], src: t('adv.lvlSrc') });
      const tr = topReason(c.data.a);
      if (tr) items.push({ h: t('adv.why') + ', ' + low(groupName(tr.g)), text: t('adv.r')[tr.g], src: t('adv.rSrc')[tr.g] });
    }
    const on = D('oni'), fc = D('fc');
    if (on.st === 'ok' && Number(on.data.latest.anom) >= 0.5) items.push({ h: t('adv.oni'), text: t('adv.el'), src: t('adv.elSrc') });
    else if (fc.st === 'ok') {
      const d = fc.data.daily, sum = (k) => (d[k] || []).filter(isNum).reduce((x, y) => x + y, 0);
      if (sum('et0_fao_evapotranspiration') > 0 && sum('precipitation_sum') < RICE_KC_MID * sum('et0_fao_evapotranspiration')) items.push({ h: t('adv.oni'), text: t('adv.dry'), src: t('adv.drySrc') });
    }
    if (!items.length) return { st: 'line', html: lineP(t('sum.none')) };
    return { st: 'ok', html: '<ol class="tgr-adv">' + items.slice(0, 3).map((x) => '<li><h3>' + esc(x.h) + '</h3><p>' + esc(x.text) + '</p>' + srcP(t('adv.src', { s: x.src })) + '</li>').join('') + '</ol>'
      + P('tgr-cap', t('adv.note')) };
  }

  /* ------------------------------------------------------------ 12 */
  function chanceWords(b) { return root.TGLevel ? TGLevel.strings[L()].chance[b] : String(b); }
  function rankWords(q) { return root.TGLevel ? TGLevel.strings[L()].rank[q] : String(q); }
  function secPlaces() {
    const c = D('cells');
    if (c.st === 'loading') return { st: 'loading', html: waitP() };
    if (c.st !== 'ok') return { st: 'fail', html: failP('cells', c) };
    const pts = c.data.pts;
    if (!pts.length) return { st: 'line', html: lineP(t('pl.none')) };
    const rows = pts.map((p, i) => [esc(String(i + 1)), esc(chanceWords(p.band)), esc(rankWords(p.q)),
      '<a href="https://maps.google.com/?q=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5) + '" target="_blank" rel="noopener">' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + '</a>']);
    return { st: 'ok', html: tbl(['#', t('pl.chance'), t('pl.rank'), t('pl.where')], rows, 'tgr-places') + srcP(t('pl.note'))
      + '<div class="tgr-btns"><button type="button" class="btn" data-exp="wa">' + esc(t('pl.wa')) + '</button><button type="button" class="btn" data-exp="csv">CSV</button>'
      + '<button type="button" class="btn" data-exp="geojson">GeoJSON</button><button type="button" class="btn" data-exp="gpx">GPX</button>'
      + '<button type="button" class="btn" data-exp="print">' + esc(t('pl.print')) + '</button></div>' };
  }
  function download(name, text, type) {
    const a = doc.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; doc.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportPts(kind) {
    const c = D('cells'); if (c.st !== 'ok' || !c.data.pts.length) return;
    const pts = c.data.pts, y = c.data.r.year, cut = c.data.r.cutoff, name = 'tailguard_points_' + y;
    const model = 'Java-wide LightGBM, data to ' + (cut === '0601' ? '1 June' : '30 June');
    if (kind === 'csv') {
      download(name + '.csv', ['rank,lat,lon,chance_band,rank_fifth,region,season,model'].concat(pts.map((p, i) =>
        [i + 1, p.lat.toFixed(5), p.lon.toFixed(5), '"' + chanceWords(p.band) + '"', p.q + 1, p.region, y, model].join(','))).join('\n'), 'text/csv');
    } else if (kind === 'geojson') {
      download(name + '.geojson', JSON.stringify({ type: 'FeatureCollection', properties: { season: y, model: 'TailGuard ' + model, box: S.box },
        features: pts.map((p, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [+p.lon.toFixed(5), +p.lat.toFixed(5)] },
          properties: { rank: i + 1, chance_band: chanceWords(p.band), rank_fifth: p.q + 1, region: p.region } })) }, null, 1), 'application/geo+json');
    } else if (kind === 'gpx') {
      download(name + '.gpx', '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="TailGuard" xmlns="http://www.topografix.com/GPX/1/1">\n'
        + pts.map((p, i) => '<wpt lat="' + p.lat.toFixed(5) + '" lon="' + p.lon.toFixed(5) + '"><name>TG ' + (i + 1) + '</name><desc>' + esc(chanceWords(p.band)) + '</desc></wpt>').join('\n')
        + '\n</gpx>\n', 'application/gpx+xml');
    } else if (kind === 'wa') {
      const msg = t('pl.msg') + ' ' + y + '\n' + pts.map((p, i) => (i + 1) + '. ' + chanceWords(p.band) + ' https://maps.google.com/?q=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5)).join('\n')
        + '\n' + t('pl.honest', { d: versionDate(cut, y) });
      root.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    } else if (kind === 'print') {
      const w = root.open('', '_blank'); if (!w) return;
      w.document.write('<!DOCTYPE html><meta charset="utf-8"><title>TailGuard</title><style>body{font:14px sans-serif;margin:24px}td,th{border:1px solid #999;padding:4px 8px}table{border-collapse:collapse}</style>'
        + '<h2>' + esc(t('sec.places')) + ', ' + y + '</h2><table><tr><th>#</th><th>' + esc(t('pl.chance')) + '</th><th>lat, lon</th><th>' + esc(t('pl.done')) + '</th></tr>'
        + pts.map((p, i) => '<tr><td>' + (i + 1) + '</td><td>' + esc(chanceWords(p.band)) + '</td><td>' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + '</td><td></td></tr>').join('')
        + '</table><p>' + esc(t('pl.honest', { d: versionDate(cut, y) })) + '</p>');
      w.document.close(); w.print();
    }
  }

  /* ------------------------------------------------------------ 13 */
  function marketItems() {
    const pr = D('prices'), adm = D('admin');
    if (pr.st !== 'ok' || adm.st !== 'ok') return null;
    const p = pr.data;
    if (!p || !p.generated_utc || (Date.now() - Date.parse(p.generated_utc)) / 86400e3 > PRICE_MAX_DAYS) return null;
    const prov = p.provinces && p.provinces[adm.data.prov];
    if (!prov || !Array.isArray(prov.items)) return null;
    const fresh = prov.items.filter((x) => isNum(x.price) && x.price > 0 && x.date && (Date.now() - Date.parse(x.date)) / 86400e3 <= PRICE_MAX_DAYS);
    return fresh.length ? { items: fresh, prov: adm.data.prov, name: prov.name, gen: p.generated_utc } : null;
  }
  function secMarket() {
    const pr = D('prices'), adm = D('admin');
    if (pr.st === 'loading' || adm.st === 'loading') return { st: 'hidden', html: '' };
    const m = marketItems();
    if (!m) return { st: 'hidden', html: '' };
    const chg = (a, b) => {
      if (!isNum(a) || !isNum(b) || !b) return '';
      const p = 100 * (a - b) / b;
      return Math.abs(p) < 0.05 ? t('mk.flat') : t(p > 0 ? 'mk.up' : 'mk.down', { p: nf(Math.abs(p), 1) });
    };
    /* The price about `days` before the latest one: the last recorded on or
       before that day, and no more than a few days older, or none. */
    const back = (x, days) => {
      if (!Array.isArray(x.series) || !x.series.length) return null;
      const cut = Date.parse(x.date) - days * 86400e3, slack = (days > 10 ? 5 : 3) * 86400e3;
      const old = x.series.filter((s) => Date.parse(s[0]) <= cut).pop();
      return old && Date.parse(old[0]) >= cut - slack ? old[1] : null;
    };
    const ORDER = ['gkp', 'gkg', 'beras_mill', 'beras_premium', 'beras_medium', 'beras'];
    const rank = (x) => { const i = ORDER.indexOf(x.key); return i < 0 ? 99 : i; };
    const K = t('mk.k'), LV = t('mk.lvl');
    const groups = {};
    m.items.forEach((x) => { const k = x.source + '|' + x.level; (groups[k] = groups[k] || []).push(x); });
    let h = '';
    Object.keys(groups).forEach((k) => {
      const [src, lvl] = k.split('|'), items = groups[k].slice().sort((a, b) => rank(a) - rank(b));
      const any7 = items.some((x) => back(x, 7) != null), any30 = items.some((x) => back(x, 30) != null);
      const head = [t('mk.item'), t('mk.price'), t('mk.date'), t('mk.chg')].concat(any7 ? [t('mk.d7')] : []).concat(any30 ? [t('mk.d30')] : []);
      h += tbl(head, items.map((x) => [esc(K[x.key] || x.official || x.key), esc(nf(x.price)), esc(fmtDate(x.date)),
        esc(isNum(x.prev) ? chg(x.price, x.prev) : '')].concat(any7 ? [esc(chg(x.price, back(x, 7)))] : []).concat(any30 ? [esc(chg(x.price, back(x, 30)))] : [])), 'tgr-market');
      h += srcP(t('mk.src.' + (src === 'pihps' ? 'pihps' : 'bapanas'), { lvl: LV[lvl] || lvl, prov: t('prov')[m.prov] || m.name || m.prov, d: ageText(Date.parse(m.gen)) }));
    });
    return { st: 'ok', html: h };
  }

  /* ------------------------------------------------------------ 14 */
  function placeName() {
    const dz = D('desa'), adm = D('admin');
    if (S.ctx.name) return S.ctx.name;
    if (dz.st === 'ok') return dz.data.nama + (adm.st === 'ok' ? ', ' + adm.data.kec : '');
    if (adm.st === 'ok') return t('name.near', { n: adm.data.kec + (adm.data.kab ? ', ' + adm.data.kab : '') });
    return t('name.box');
  }
  function spoken() {
    const out = [t('rd.say.place', { n: placeName() })];
    const c = D('cells');
    if (c.st === 'ok' && c.data.a.np) {
      const d = levelOf(c.data.a, c.data.r.cutoff);
      if (d && d.light) out.push(t('rd.say.level', { l: t('light.' + d.light), w: low(d.level) }));
      out.push(t('rd.say.chance', { x: in100(c.data.a.chance) }));
      const tr = topReason(c.data.a);
      if (tr) out.push(t('sum.reason', { g: low(groupName(tr.g)), p: pct(tr.share) }).replace(/\s*\([^)]*\)/, ''));
      if (isNum(c.data.a.band)) out.push(t('adv')[c.data.a.band].join(' '));
    }
    const fc = D('fc');
    if (fc.st === 'ok') {
      const r = (fc.data.daily.precipitation_sum || []).filter(isNum).reduce((a, b) => a + b, 0);
      out.push(t('rd.say.rain', { v: nf(r) }));
    }
    const on = D('oni');
    if (on.st === 'ok') { const o = oniInfo(on.data); out.push(t('oni.' + o.phase + 'x')); }
    out.push(t('rd.say.end'));
    return out.filter(Boolean).join(' ');
  }
  function secRead() {
    const can = 'speechSynthesis' in root;
    const h = h3(t('rd.text')) + '<p class="tgr-speak">' + esc(spoken()) + '</p>'
      + '<div class="tgr-btns">' + (can ? '<button type="button" class="btn" data-act="say">' + esc(t('rd.play')) + '</button><button type="button" class="btn" data-act="hush">' + esc(t('rd.stop')) + '</button>' : '')
      + '<button type="button" class="btn" data-act="save">' + esc(t('rd.save')) + '</button>'
      + '<button type="button" class="btn" data-act="wa">' + esc(t('rd.share')) + '</button>'
      + '<button type="button" class="btn" data-act="print">' + esc(t('rd.print')) + '</button></div>'
      + (can ? '' : lineP(t('rd.none'))) + '<p class="tgr-status" role="status" aria-live="polite">' + esc(S.status || '') + '</p>';
    return { st: 'ok', html: h };
  }
  function say() {
    if (!('speechSynthesis' in root)) return;
    const u = new SpeechSynthesisUtterance(spoken());
    u.lang = L() === 'id' ? 'id-ID' : 'en-GB';
    const vs = speechSynthesis.getVoices() || [];
    const v = vs.find((x) => x.lang && x.lang.replace('_', '-').toLowerCase() === u.lang.toLowerCase()) || vs.find((x) => x.lang && x.lang.toLowerCase().indexOf(L()) === 0);
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  }
  function saveField() {
    let list = [];
    try { list = JSON.parse(localStorage.getItem('tg-fields') || '[]'); if (!Array.isArray(list)) list = []; } catch (e) { list = []; }
    const [lat, lon] = S.center;
    if (list.some((f) => isNum(f.lat) && Math.abs(f.lat - lat) < 1e-4 && Math.abs(f.lon - lon) < 1e-4)) { status(t('rd.already')); return; }
    list.push({ id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: placeName(), lat: +lat.toFixed(5), lon: +lon.toFixed(5),
      created: new Date().toISOString(), notes: '', bbox: S.box.map((v) => +v.toFixed(5)) });
    try { localStorage.setItem('tg-fields', JSON.stringify(list)); status(t('rd.saved')); } catch (e) { status(t('rd.saveFail')); }
  }
  function shareWa() {
    const c = D('cells'), lines = [t('share.head', { n: placeName() })];
    if (c.st === 'ok' && c.data.a.np) {
      const d = levelOf(c.data.a, c.data.r.cutoff);
      if (d && d.light) lines.push(t('share.light', { l: t('light.' + d.light), w: d.level }));
      lines.push(t('share.chance', { x: t('sum.about', { x: in100(c.data.a.chance) }) }));
      const tr = topReason(c.data.a); if (tr) lines.push(t('sum.reason', { g: low(groupName(tr.g)), p: pct(tr.share) }));
      if (isNum(c.data.a.band)) lines.push(t('adv')[c.data.a.band].join(' '));
    }
    lines.push(t('share.src', { y: S.ctx.year, v: versionDate(shownCut(), S.ctx.year) }), 'https://maps.google.com/?q=' + S.center[0].toFixed(5) + ',' + S.center[1].toFixed(5), location.href.split('#')[0]);
    root.open('https://wa.me/?text=' + encodeURIComponent(lines.join('\n')), '_blank', 'noopener');
  }
  function status(s) { if (!S) return; S.status = s; const el = S.el.querySelector('.tgr-status'); if (el) el.textContent = s; }
  function printReport() {
    doc.body.classList.add('tgr-printing');
    const off = () => { doc.body.classList.remove('tgr-printing'); root.removeEventListener('afterprint', off); };
    root.addEventListener('afterprint', off);
    root.print();
    setTimeout(off, 1000);
  }

  /* ========================================================= the shell */
  const RENDER = { sum: secSum, land: secLand, model: secModel, hist: secHist, plant: secPlant, wx: secWx, soil: secSoil, sun: secSun,
    threat: secThreat, crops: secCrops, adv: secAdv, places: secPlaces, market: secMarket, read: secRead };

  function paint(id) {
    if (!S) return;
    const sec = S.el.querySelector('#tgr-sec-' + id); if (!sec) return;
    let r;
    try { r = RENDER[id](); } catch (e) { r = { st: 'fail', html: P('tgr-fail', t('fail.line', { what: t('sec.' + id), why: t('why.parse') })) }; if (root.console) console.warn('TGReport', id, e); }
    sec.querySelector('.tgr-body').innerHTML = r.html;
    sec.dataset.state = r.st;
    sec.hidden = r.st === 'hidden';
    const ix = S.el.querySelector('.tgr-index [data-go="' + id + '"]');
    if (ix) ix.hidden = r.st === 'hidden';
  }
  function head() {
    if (!S) return;
    const bi = boxInfo(S.box), adm = D('admin');
    const parts = [];
    if (adm.st === 'ok') parts.push([adm.data.kec, adm.data.kab, t('prov')[adm.data.prov]].filter(Boolean).join(', '));
    parts.push(t('sub.box', { w: nf(bi.wkm, 1), h: nf(bi.hkm, 1) }));
    S.el.querySelector('.tgr-title').textContent = S.ctx.name || t('title.' + (S.ctx.kind || 'area'));
    S.el.querySelector('.tgr-kind').textContent = S.ctx.name ? t('title.' + (S.ctx.kind || 'area')) : '';
    S.el.querySelector('.tgr-sub').textContent = parts.join(' \u00b7 ');
  }
  function shell() {
    const el = S.el;
    el.setAttribute('lang', L());
    el.innerHTML = '<div class="tgr-head"><div class="tgr-titles"><p class="tgr-kind"></p><h2 class="tgr-title" tabindex="-1" id="tgr-title"></h2><p class="tgr-sub"></p></div>'
      + '<div class="tgr-acts"><button type="button" class="btn" data-act="print">' + esc(t('print')) + '</button>'
      + (S.mode === 'sheet' ? '<button type="button" class="btn" data-act="close">' + esc(t('close')) + '</button>' : '') + '</div></div>'
      + '<nav class="tgr-index" aria-label="' + esc(t('idx.label')) + '">' + SECTIONS.map((s) => '<button type="button" data-go="' + s + '">' + esc(t('ix.' + s)) + '</button>').join('') + '</nav>'
      + '<div class="tgr-scroll">' + SECTIONS.map((s, i) => '<section class="tgr-sec" id="tgr-sec-' + s + '" data-sec="' + s + '" data-state="loading" aria-labelledby="tgr-h-' + s + '">'
        + '<h2 id="tgr-h-' + s + '"><span class="tgr-n">' + (i + 1) + '</span>' + esc(t('sec.' + s)) + '</h2><div class="tgr-body"></div></section>').join('') + '</div>';
    head();
    SECTIONS.forEach(paint);
    watchIndex();
  }
  /* The index marks the section at the top of the view, and keeps its tab
     in sight on narrow screens. */
  function watchIndex() {
    if (S.unscroll) S.unscroll();
    const me = S, sc = S.mode === 'sheet' ? S.el.querySelector('.tgr-scroll') : root;
    let raf = 0, cur = null;
    const mark = () => {
      raf = 0;
      if (S !== me) return;
      const nav = me.el.querySelector('.tgr-index'); if (!nav) return;
      const line = nav.getBoundingClientRect().bottom + 72;
      let id = SECTIONS[0];
      me.el.querySelectorAll('.tgr-sec').forEach((s) => { if (!s.hidden && s.getBoundingClientRect().top <= line) id = s.dataset.sec; });
      if (id === cur) return;
      cur = id;
      nav.querySelectorAll('button').forEach((b) => {
        if (b.dataset.go !== id) { b.removeAttribute('aria-current'); return; }
        b.setAttribute('aria-current', 'true');
        const l = b.offsetLeft, r = l + b.offsetWidth;
        if (l < nav.scrollLeft) nav.scrollLeft = l - 12;
        else if (r > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = r - nav.clientWidth + 12;
      });
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(mark); };
    sc.addEventListener('scroll', on, { passive: true });
    S.unscroll = () => sc.removeEventListener('scroll', on);
    mark();
  }

  function onClick(e) {
    const b = e.target.closest('button'); if (!b || !S || !S.el.contains(b)) return;
    if (b.dataset.go) { const s = S.el.querySelector('#tgr-sec-' + b.dataset.go); if (s) { s.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } return; }
    if (b.dataset.retry) { run(b.dataset.retry, true); return; }
    if (b.dataset.exp) { exportPts(b.dataset.exp); return; }
    const a = b.dataset.act;
    if (a === 'close') close();
    else if (a === 'print') printReport();
    else if (a === 'say') say();
    else if (a === 'hush') { if ('speechSynthesis' in root) speechSynthesis.cancel(); }
    else if (a === 'save') saveField();
    else if (a === 'wa') shareWa();
  }
  function onKey(e) { if (e.key === 'Escape' && S && S.mode === 'sheet') close(); }

  function open(container, ctx) {
    close();
    const c = Object.assign({ kind: 'area', year: 2026, cutoff: '0630' }, ctx || {});
    let b = Array.isArray(c.bbox) && c.bbox.length === 4 ? c.bbox.map(Number) : null;
    if (!b && Array.isArray(c.center)) { const d = 0.0045; b = [c.center[1] - d, c.center[0] - d, c.center[1] + d, c.center[0] + d]; }
    if (!b || !b.every(isNum)) throw new Error('TGReport.open needs ctx.bbox [w, s, e, n] or ctx.center [lat, lon]');
    b = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
    const center = Array.isArray(c.center) && c.center.every(isNum) ? c.center.map(Number) : [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2];
    const host = container && container !== doc.body ? container : doc.body;
    const mode = c.mode || (host === doc.body ? 'sheet' : 'inline');
    const el = doc.createElement('div');
    el.className = 'tgr';
    el.dataset.mode = mode;
    if (mode === 'sheet') { el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'false'); }
    el.setAttribute('aria-labelledby', 'tgr-title');
    if (mode === 'inline') host.innerHTML = '';
    host.appendChild(el);
    S = { el, host, mode, ctx: c, box: b, center, lang: c.lang === 'id' ? 'id' : (c.lang === 'en' ? 'en' : (doc.documentElement.lang === 'id' ? 'id' : 'en')),
      D: {}, P: {}, status: '', back: doc.activeElement };
    el.addEventListener('click', onClick);
    doc.addEventListener('keydown', onKey);
    /* follow the page's language switch */
    if ('MutationObserver' in root) {
      S.mo = new MutationObserver(() => { const l = doc.documentElement.lang; if (S && (l === 'en' || l === 'id') && l !== S.lang) setLang(l); });
      S.mo.observe(doc.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
    shell();
    if (mode === 'sheet') { const tt = el.querySelector('.tgr-title'); if (tt) tt.focus({ preventScroll: true }); }
    /* cells first: the summary is drawn from them before any outside call */
    run('cells');
    run('dist');
    run('admin');
    run('desa');
    run('hist');
    run('series');
    run('pilot');
    run('oni');
    run('ctx');
    run('prices');
    run('bmkg');
    if (root.TGCache) {
      run('fc'); run('arch'); run('ytd'); run('flood'); run('elev'); run('osm'); run('soil'); run('air'); run('quake');
    } else ['fc', 'arch', 'ytd', 'flood', 'elev', 'osm', 'soil', 'air', 'quake'].forEach((n) => { S.D[n] = { st: 'fail', err: { kind: 'file' } }; });
    return api;
  }

  function close() {
    if (!S) return;
    const me = S; S = null;
    if ('speechSynthesis' in root) { try { speechSynthesis.cancel(); } catch (e) { /* */ } }
    if (me.unscroll) me.unscroll();
    if (me.mo) me.mo.disconnect();
    doc.removeEventListener('keydown', onKey);
    me.el.remove();
    if (me.mode === 'sheet' && me.back && me.back.focus && doc.contains(me.back)) { try { me.back.focus({ preventScroll: true }); } catch (e) { /* */ } }
  }

  function setLang(l) {
    if (!S || (l !== 'en' && l !== 'id')) return;
    S.lang = l;
    const y = S.mode === 'sheet' ? S.el.querySelector('.tgr-scroll').scrollTop : null;
    shell();
    if (y != null) S.el.querySelector('.tgr-scroll').scrollTop = y;
  }

  function state() {
    if (!S) return { open: false };
    const out = {};
    SECTIONS.forEach((s) => { const el = S.el.querySelector('#tgr-sec-' + s); out[s] = el ? el.dataset.state : null; });
    const src = {}; Object.keys(S.D).forEach((k) => { src[k] = S.D[k].st; });
    return { open: true, kind: S.ctx.kind, lang: S.lang, mode: S.mode, sections: out, sources: src, box: S.box.slice(), center: S.center.slice() };
  }

  const api = { open, close, setLang, state, SECTIONS };
  root.TGReport = api;
})(typeof window !== 'undefined' ? window : globalThis);
