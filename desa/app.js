/* TailGuard Desa: the app.
 *
 * Screens (chosen by the #hash): beranda (find any village in Java, ranking,
 * pilot list), desa/<kode> (any Java village: latest estimate, its rice cells
 * and places to check; the 32 pilot villages also keep the 2023 replay map,
 * visit list, planting progress, BMKG and the message for the PPL), lahan
 * (one pilot field: facts, reasons, satellite replay), cek (field-check
 * records), rencana (visit plan, plan.js), laporan (weekly report, plan.js),
 * tentang.
 *
 * Every number shown comes from a file in data/. A file that has not been
 * made yet (BMKG, ONI, current-season radar) is reported as missing, never
 * filled in.
 */
(function () {
  'use strict';
  const { t, reason, setLang } = window.I18N;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s === null || s === undefined ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const num = (v, d) => (v === null || v === undefined || !isFinite(v)) ? '–'
    : Number(v).toLocaleString(I18N.lang === 'en' ? 'en-GB' : 'id-ID', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });

  const S = {
    wil: [], byKode: {}, fields: [], byId: {}, meta: null, polys: null,
    desa: null, field: null, sub: 'visit', series: {}, oni: null, rendeng: undefined,
    bmkg: {}, checks: [], map: null, mapReady: false, showAll: false, sort: 'n', vc: null, vcAll: false,
    vrec: null, cut: null, cmap: null, cmapKode: null, cpins: [], cfc: null, rankKab: null, rankKec: '', rankAll: false
  };

  async function getJSON(path, optional) {
    try {
      const r = await fetch(path, { cache: 'no-cache' });
      if (!r.ok) { if (optional) return null; throw new Error(path + ' ' + r.status); }
      return await r.json();
    } catch (e) {
      if (optional) return null;
      throw e;
    }
  }

  /* ---------- dates ---------- */
  function doyToDate(year, d) {
    if (d === null || d === undefined) return null;
    return new Date(Date.UTC(year, 0, 1) + (d - 1) * 86400000);
  }
  function fmtDate(dt) {
    if (!dt) return '–';
    const mo = t('f.mo');
    return dt.getUTCDate() + ' ' + mo[dt.getUTCMonth()] + ' ' + dt.getUTCFullYear();
  }
  function fmtIso(iso) { return iso ? fmtDate(new Date(iso.slice(0, 10) + 'T00:00:00Z')) : '–'; }

  /* ---------- risk colours ---------- */
  /* Same five risk colours as the main site's map (DESIGN.md). */
  const RC = ['#1f6f54', '#35997a', '#ffb000', '#f0701e', '#ff5a5f'];
  function riskClass(f) {
    if (f.risk === null || f.risk === undefined) return -1;
    // quintiles of the modelled fields, computed once at load
    let i = 0; while (i < 4 && f.risk > S.q[i]) i++;
    return i;
  }

  /* ================================================================ LOAD */
  async function load() {
    const [wil, fields, meta] = await Promise.all([
      getJSON('data/wilayah.json'), getJSON('data/fields.json'), getJSON('data/meta.json')]);
    S.wil = wil; S.fields = fields; S.meta = meta;
    wil.forEach((w) => { S.byKode[w.kode] = w; });
    fields.forEach((f) => { S.byId[f.id] = f; });
    const rs = fields.map((f) => f.risk).filter((v) => v !== null).sort((a, b) => a - b);
    S.q = [0.2, 0.4, 0.6, 0.8].map((p) => rs[Math.floor(p * (rs.length - 1))]);
    /* status.json lists what the scheduled live-data job has fetched, so the app
       asks only for files that exist (no 404s before the first run). */
    const st = await getJSON('data/live/status.json', true) || {};
    const last = st.last_success_utc || {};
    S.bmkgHave = new Set(st.bmkg ? (st.bmkg.ok || []).concat(st.bmkg.skipped_fresh || []) : []);
    S.oni = last.oni ? await getJSON('data/live/oni.json', true) : null;
    S.rendeng = last.rendeng ? await getJSON('data/rendeng_2026.json', true) : null;
    S.polysP = getJSON('data/desa_polys.geojson', true).then((p) => {
      S.polys = p;
      if (S.mapReady && p) S.map.getSource('desa').setData(p);
      return p;
    });
    S.checks = await Checks.all();
    /* Every village of Java (data/villages/index.json). Without it the app
       still works for the pilot kabupaten. */
    await Villages.index().catch(() => null);
    try { S.desa = localStorage.getItem('tgd-desa'); S.field = localStorage.getItem('tgd-field'); } catch (e) { /* */ }
    if (S.desa && !knownKode(S.desa)) S.desa = null;
    if (S.field && !S.byId[S.field]) S.field = null;
  }

  /* ================================================================ ROUTER */
  const VIEWS = ['beranda', 'sawah', 'desa', 'lahan', 'cek', 'rencana', 'laporan', 'tentang', 'jawa'];
  function route() {
    // A shared link can carry the place: #desa/32.12.06.2008 or #lahan/P1484.
    const parts = (location.hash || '#beranda').slice(1).split('/');
    let v = parts[0];
    if (VIEWS.indexOf(v) < 0) v = 'beranda';
    /* My field lives on the main site (#field). Offline, the main site is not
       cached, so the local Sawah saya here still works. */
    if (v === 'sawah' && navigator.onLine !== false) { location.replace('../#field'); return; }
    if (v === 'desa' && parts[1] && knownKode(parts[1])) S.desa = parts[1];
    if (v === 'lahan' && parts[1] && S.byId[parts[1].toUpperCase()]) S.field = parts[1].toUpperCase();
    if (v === 'desa' && !S.desa) v = 'beranda';
    VIEWS.forEach((x) => { $('v-' + x).hidden = x !== v; });
    const cur = v === 'lahan' ? 'desa' : (v === 'jawa' || v === 'sawah' ? 'beranda' : v);
    document.querySelectorAll('.dnav a').forEach((a) => { if (a.dataset.tab === cur) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    navDesa();
    if (v === 'beranda') renderHome();
    if (v === 'sawah' && window.Sawah) Sawah.render();
    if (v === 'desa') renderDesa();
    if (v === 'lahan') renderField();
    if (v === 'cek') {
      renderChecks();
      let fromSawah = false;
      try { fromSawah = !!sessionStorage.getItem('tgd-check-at'); } catch (e) { /* */ }
      if (fromSawah) openForm(null);
    }
    if (v === 'rencana' && window.DesaPlan) { DesaPlan.renderPlan($('p-body')); waPlan(); }
    if (v === 'laporan' && window.DesaPlan) DesaPlan.renderReport($('r-body'), S.checks);
    if (v === 'tentang') renderAbout();
    if (v === 'jawa') renderJawa();
    window.scrollTo(0, 0);
  }

  /* ================================================================ HOME */
  function renderOni() {
    const box = $('oni');
    const o = S.oni;
    if (!o || !o.latest) { box.hidden = true; return; }
    box.hidden = false;
    const a = Number(o.latest.anom);
    const phase = a >= 0.5 ? 'el' : (a <= -0.5 ? 'la' : 'neu');
    const bars = (o.series || []).slice(-24).map((s) => {
      const v = Number(s.anom), h = Math.min(100, Math.abs(v) / 2.5 * 100);
      return `<i class="${v >= 0 ? 'p' : 'n'}" style="height:${h.toFixed(0)}%" title="${esc(s.season + ' ' + s.year + ' ' + v)}"></i>`;
    }).join('');
    box.innerHTML = `<b>${esc(t('oni.h'))}</b>
      <div class="oni-row"><span class="oni-v ${phase}">${esc(t('oni.' + phase))} ${a > 0 ? '+' : ''}${esc(num(a, 1))}</span>
      <span class="muted">${esc(o.latest.season)} ${esc(o.latest.year)}</span></div>
      <div class="oni-bars" aria-hidden="true">${bars}</div>
      <p>${esc(t('oni.' + phase + 'x'))}</p>
      <p class="small muted">${esc(t('w.fetched', { d: fmtIso(o.fetched_utc) }))}</p>`;
  }

  // Same-budget comparison from the 2023 drought: visit 20% of the 925 modelled
  // fields and count how many of the 33 failed fields are found. Computed live
  // from fields.json so the numbers can never drift from the data.
  function sameBudget() {
    const m = S.fields.filter((f) => f.risk !== null && f.out23);
    const k = Math.round(0.2 * m.length);
    const fails = m.filter((f) => f.out23 === 'failed').length;
    // Fields tied at the cut-off share the remaining visits equally, so the
    // count does not depend on the order of the file.
    const take = (key, desc) => {
      const s = m.slice().sort((a, b) => desc ? key(b) - key(a) : key(a) - key(b));
      const cut = key(s[k - 1]);
      const sure = s.filter((f) => desc ? key(f) > cut : key(f) < cut);
      const tied = s.filter((f) => key(f) === cut);
      const isF = (f) => f.out23 === 'failed';
      const v = sure.filter(isF).length + tied.filter(isF).length * (k - sure.length) / tied.length;
      return Math.round(v * 10) / 10;
    };
    return {
      k, n: m.length, fails,
      rows: [
        ['res.tail', take((f) => f.pos, true), '#a9b3ae'],
        ['res.rand', Math.round(k * fails / m.length * 10) / 10, '#a9b3ae'],
        ['res.elev', take((f) => f.elev, true), '#a9b3ae'],
        ['res.head', take((f) => f.pos, false), '#7d9a8c'],
        ['res.tg', take((f) => f.risk, true), '#17553f']
      ]
    };
  }

  function renderResult() {
    const r = sameBudget();
    $('res').innerHTML = `<h2>${esc(t('res.h'))}</h2><p class="muted">${esc(t('res.p'))}</p>
      <div class="bars">${r.rows.map((x) => `<div class="brow${x[0] === 'res.tg' ? ' me' : ''}"><span class="bl">${esc(t(x[0]))}</span>
        <span class="bt"><i style="width:${(x[1] / r.fails * 100).toFixed(1)}%;background:${x[2]}"></i></span>
        <span class="bv">${esc(num(x[1], x[1] % 1 ? 1 : 0))}/${r.fails}</span></div>`).join('')}</div>
      <p class="note">${esc(t('res.note'))}</p>`;
  }

  // Java-wide test (pre-registered, one run, 16 Dec 2026). Numbers from the
  // project's REPORT.md; wording fixed by the review (no "early warning",
  // no "drought damage", label is satellite-only).
  const JAVA = [
    ['Rentang (luar area kajian)', 0.907, 0.885], ['Tasikmalaya', 0.892, 0.798], ['Banten pantura', 0.891, 0.840],
    ['Cirebon-Brebes-Tegal', 0.879, 0.851], ['Kebumen-Cilacap', 0.873, 0.795], ['Sragen-Ngawi-Madiun', 0.868, 0.846],
    ['Bojonegoro-Lamongan', 0.841, 0.836], ['Karawang-Subang', 0.800, 0.739], ['Demak-Kudus-Pati', 0.795, 0.754],
    ['Jember-Lumajang (2023 saja)', 0.507, 0.575]];
  function renderJava() {
    const en = I18N.lang === 'en';
    const nm = (x) => en ? x.replace('(luar area kajian)', '(outside the study area)').replace('Banten pantura', 'Banten north coast').replace('(2023 saja)', '(2023 only)') : x;
    $('java').innerHTML = `<h2>${esc(t('j.h'))}</h2>
      <p>${esc(t('j.claim'))}</p>
      <div class="jt" role="table">
        <div class="colh" role="row"><span>${esc(t('j.site'))}</span><span>${esc(t('j.model'))}</span><span>${esc(t('j.rule'))}</span></div>
        ${JAVA.map((r) => `<div class="jr${r[1] < r[2] ? ' lose' : ''}" role="row"><span>${esc(nm(r[0]))}</span><span>${esc(num(r[1], 2))}</span><span>${esc(num(r[2], 2))}</span></div>`).join('')}
        <div class="jr tot" role="row"><span>${esc(t('j.mean'))}</span><span>${esc(num(0.825, 2))}</span><span>${esc(num(0.792, 2))}</span></div>
      </div>
      <p class="small muted">${esc(t('j.axis'))}</p>
      <ul class="why">${['j.c1', 'j.c3', 'j.c4'].map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul>
      <p><a href="#jawa" class="more-link">${esc(t('j.open'))} →</a></p>`;
  }

  async function renderJawa() {
    const box = $('j-body');
    box.innerHTML = `<a href="#beranda" class="back">${esc(t('back'))}</a>
      <h1>${esc(t('k.h'))}</h1>
      <p class="muted">${esc(t('k.sub'))}</p>
      <dl class="strip">
        <div><dt>${esc(t('k.s1'))}</dt><dd>${esc(num(0.925, 2))} <small>/ ${esc(num(0.886, 2))}</small></dd></div>
        <div><dt>${esc(t('k.s2'))}</dt><dd>${esc(num(0.954, 2))} <small>/ ${esc(num(0.836, 2))}</small></dd></div>
        <div><dt>${esc(t('k.s3'))}</dt><dd>${esc(num(0.83, 2))} <small>/ ${esc(num(0.79, 2))}</small></dd></div>
      </dl>
      <p class="small muted">${esc(t('k.strip'))}</p>
      <div id="jmap" class="map" role="region" aria-label="${esc(t('k.h'))}"></div>
      <div class="legend"><span class="lg"><span><i style="background:#7a3e06"></i> ${esc(t('k.l5'))}</span>
        <span><i style="background:#e0a73c"></i> ${esc(t('k.l20'))}</span>
        <span><i style="background:#b9c1bd"></i> ${esc(t('k.lr'))}</span></span></div>
      <div class="grid2">
        <div class="card"><b>${esc(t('k.is'))}</b><ul class="why">${['k.i1', 'k.i2', 'k.i3'].map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul></div>
        <div class="card"><b>${esc(t('k.not'))}</b><ul class="why">${['k.n1', 'k.n2', 'k.n3'].map((k) => `<li>${esc(t(k))}</li>`).join('')}</ul></div>
      </div>
      <p class="src">${esc(t('k.src'))}</p>`;
    if (!window.maplibregl) { $('jmap').innerHTML = `<p class="muted pad">${esc(t('net.off'))}</p>`; return; }
    if (!S.tasik) {
      try { S.tasik = await (await fetch('data/tasik2026.json')).json(); } catch (e) { $('jmap').innerHTML = `<p class="muted pad">${esc(t('net.off'))}</p>`; return; }
    }
    const cells = S.tasik.cells.slice().sort((a, b) => a[2] - b[2]);
    const geo = { type: 'FeatureCollection', features: cells.map((c) => ({ type: 'Feature', properties: { t: c[2] }, geometry: { type: 'Point', coordinates: [c[0], c[1]] } })) };
    const lons = cells.map((c) => c[0]), lats = cells.map((c) => c[1]);
    const bounds = [[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]];
    if (S.jmap) { S.jmap.remove(); S.jmap = null; }
    S.jmap = new maplibregl.Map({
      container: 'jmap', bounds, fitBoundsOptions: { padding: 16 }, attributionControl: false,
      style: { version: 8,
        sources: { sat: { type: 'raster', tileSize: 256, maxzoom: 18,
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] } },
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e4e7eb' } }, { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-opacity': 0.75 } }] }
    });
    S.jmap.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    const jm = S.jmap;
    watchBasemap(jm, () => { const go = () => { if (jm.getLayer('sat')) jm.setLayoutProperty('sat', 'visibility', 'none'); }; if (jm.loaded()) go(); else jm.once('load', go); });
    /* A hidden or zero-size map cannot fit bounds (maplibre throws Invalid LngLat NaN). */
    const sized = () => { const el = $('jmap'); return !!(el && el.clientWidth && el.clientHeight); };
    if (window.ResizeObserver) new ResizeObserver(() => { if (S.jmap && sized()) { S.jmap.resize(); S.jmap.fitBounds(bounds, { padding: 16, duration: 0 }); } }).observe($('jmap'));
    S.jmap.on('load', () => {
      S.jmap.resize(); if (sized()) S.jmap.fitBounds(bounds, { padding: 16, duration: 0 });
      S.jmap.addSource('c', { type: 'geojson', data: geo });
      S.jmap.addLayer({ id: 'c', type: 'circle', source: 'c', paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 9, ['match', ['get', 't'], 2, 2.2, 1, 1.6, 0.9], 13, ['match', ['get', 't'], 2, 6, 1, 5, 3]],
        'circle-color': ['match', ['get', 't'], 2, '#7a3e06', 1, '#e0a73c', '#b9c1bd'],
        'circle-opacity': ['match', ['get', 't'], 0, 0.55, 0.95] } });
    });
  }

  function renderHome() {
    renderSeason($('season'), null);
    renderJava();
    renderResult();
    renderOni();
    const withData = S.wil.filter((w) => w.n > 0).length;
    $('home-note').textContent = t('home.note', { n: withData });
    $('q-note').textContent = Villages.ready() ? t('home.qnote', { n: num(Villages.rows.length) }) : '';
    renderSort();
    search($('q').value);
    renderRank();
    /* The 2026 column of the pilot list comes from the precomputed village
       files (data/villages), not from the cell files, so the home page no
       longer downloads cells. */
    if (!S.vcAll) {
      pilotChances().then(() => { if (!$('v-beranda').hidden) { renderSort(); search($('q').value); } }).catch(() => { /* column stays empty */ });
    }
  }

  function renderSort() {
    const box = $('sortby');
    const opts = [['n', 'sort.n'], ['g', 'sort.g']].concat(S.vcAll ? [['c', 'sort.c']] : []);
    box.setAttribute('aria-label', t('sort.h'));
    box.innerHTML = `<span class="seg-l">${esc(t('sort.h'))}</span>` + opts.map((o) =>
      `<button type="button" data-sort="${o[0]}" aria-pressed="${S.sort === o[0]}">${esc(t(o[1]))}</button>`).join('');
  }

  /* ================================================================ THIS SEASON
     The pilot visit lists are a replay of the 2023 dry season from the 2023
     pilot model. The current season comes from the Java-wide model. Each
     village's numbers come from data/villages (tools/build_villages.py: the
     same cell files and the same formula as the main map, mean over cells of
     index.json chance.mean[band]). The village map reads the cells of its
     tiles from the main site's cell files (../java/data/cells).
     Cell file layout (tools/build_java_map.py): for n cells, n Uint16 lat
     steps, n Uint16 lon steps, n Uint8 codes. Code bits 0-2 rank fifth, bit 3
     shortfall seen July-November, bits 4-6 chance band (0..4, 7 = none). The
     1 June version of a tile, when it exists, is TILE_YEAR_0601 (contract A). */
  const JD = '../java/data/';
  const JYEAR = 2026;
  const J = { idx: null, files: {} };

  function seasonNow() {
    const d = new Date(), y = d.getFullYear(), m = d.getMonth();
    if (m >= 10) return t('se.wet', { y: y + '/' + String(y + 1).slice(2) });
    if (m <= 2) return t('se.wet', { y: (y - 1) + '/' + String(y).slice(2) });
    return t('se.dry', { y });
  }

  async function javaIndex() {
    if (!J.idx) {
      const r = await fetch(JD + 'cells/index.json');
      if (!r.ok) throw new Error('index');
      J.idx = await r.json();
    }
    return J.idx;
  }
  async function javaTile(key) {
    if (!J.files[key]) {
      J.files[key] = (async () => {
        const n = J.idx.files[key].n;
        const r = await fetch(JD + 'cells/' + key + '.bin');
        if (!r.ok) throw new Error(key);
        const buf = await r.arrayBuffer();
        return { la: new Uint16Array(buf, 0, n), lo: new Uint16Array(buf, 2 * n, n), co: new Uint8Array(buf, 4 * n, n) };
      })();
      J.files[key].catch(() => { delete J.files[key]; });
    }
    return J.files[key];
  }
  /* "48MYU_2026" is the 30 June file, "48MYU_2026_0601" the 1 June one. */
  function keyInfo(key) {
    const p = key.split('_');
    return { tile: p[0], year: Number(p[1]), cut: p[2] || '0630' };
  }

  /* The cells of one village for one cutoff, as GeoJSON points. */
  async function villageCells(v, cut) {
    const idx = await javaIndex();
    const R = Villages.rings(v), b = v.bbox, step = idx.step, feats = [];
    const keys = Object.keys(idx.files).filter((k) => {
      const ki = keyInfo(k), fb = idx.files[k].bbox;
      return ki.year === JYEAR && ki.cut === cut && fb[0] <= b[2] && fb[2] >= b[0] && fb[1] <= b[3] && fb[3] >= b[1];
    });
    for (const key of keys) {
      const m = idx.files[key], f = await javaTile(key);
      for (let i = 0; i < m.n; i++) {
        const lat = m.lat0 + f.la[i] * step, lon = m.lon0 + f.lo[i] * step;
        if (lon < b[0] || lon > b[2] || lat < b[1] || lat > b[3] || !Villages.inRings(R, lon, lat)) continue;
        const c = f.co[i];
        feats.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { p: (c >> 4) & 7, q: c & 7 } });
      }
    }
    return { type: 'FeatureCollection', features: feats };
  }

  /* Cutoff shown: the user's last choice, else 1 June (the main map's
     default) when the village has it, else 30 June. */
  function wantCut() {
    if (S.cut) return S.cut;
    try { return localStorage.getItem('tgd-cut') || null; } catch (e) { return null; }
  }
  const curCut = (v) => Villages.pickCut(v, wantCut());
  function fileCut(f) { const w = wantCut(); return f.cutoffs.indexOf(w) >= 0 ? w : f.cutoffs[0]; }
  function setCut(c) { S.cut = c; try { localStorage.setItem('tgd-cut', c); } catch (e) { /* private window */ } }
  /* Long labels name the version only when there is more than one. */
  const cutLabel = (c, long) => t((long ? (Villages.cutoffs.length > 1 ? 'cut.long.' : 'cut.only.') : 'cut.') + c);
  function cutSeg(cuts, cur) {
    if (!cuts || cuts.length < 2) return '';
    return `<div class="seg" role="group" aria-label="${esc(t('cut.h'))}"><span class="seg-l">${esc(t('cut.h'))}</span>`
      + cuts.map((c) => `<button type="button" data-cut="${c}" aria-pressed="${c === cur}">${esc(cutLabel(c))}</button>`).join('') + '</div>';
  }

  /* The 2026 column of the pilot list. */
  async function pilotChances() {
    if (S.vcAll) return;
    const pil = S.wil.filter((w) => w.n > 0);
    const kabs = [...new Set(pil.map((w) => w.kode.slice(0, 5)))];
    const files = await Promise.all(kabs.map((k) => Villages.kab(k)));
    S.vc = S.vc || {};
    pil.forEach((w) => { files.forEach((f) => { if (f.by[w.kode]) S.vc[w.kode] = f.by[w.kode]; }); });
    S.vcAll = true;
  }
  /* Mean chance of a village for the cutoff shown, or -1. */
  function vcMean(kode) {
    const v = S.vc && S.vc[kode]; const c = v && curCut(v);
    return c ? v.chance[c] : -1;
  }

  function x100(mean) {
    if (mean === null || mean === undefined) return '';
    /* Same rounding as the main map (java/java.js in100): one decimal below 9.5 in 100, whole numbers above. */
    if (mean < 0.005) return t('se.lt1');
    const v = mean < 0.095 ? Math.round(mean * 1000) / 10 : Math.round(mean * 100);
    return t('se.x100', { x: num(v, mean < 0.095 ? 1 : 0) });
  }
  /* The same number for a table column, "in 100" in its header. */
  function n100(mean) {
    if (typeof mean !== 'number' || mean < 0) return '';
    if (mean < 0.005) return '&lt;1';
    return esc(num(mean < 0.095 ? Math.round(mean * 1000) / 10 : Math.round(mean * 100), mean < 0.095 ? 1 : 0));
  }
  const pct = (x) => (typeof x === 'number' ? num(Math.round(x * 100)) + '%' : '–');

  /* Level word for a village (js/level.js): the village mean put in the
     same chance steps as one cell on the map. */
  function levelOf(v, cut) {
    if (!window.TGLevel || !v || !v.chance || typeof v.chance[cut] !== 'number') return null;
    const f = v.kabFile || {}, edges = f.chance_edges && f.chance_edges[cut];
    if (!edges) return null;
    return TGLevel.describe({ band: Villages.bandOf(v.chance[cut], edges), q: null, why: null }, I18N.lang === 'en' ? 'en' : 'id');
  }

  /* The block that leads the home and every village page. w is the index
     row of the village (null on home), v its record from data/villages (null
     while it loads), err an i18n key when it could not load. */
  function renderSeason(box, w, v, err) {
    const id = 'se-h-' + (w ? 'd' : 'h');
    const twoCuts = Villages.cutoffs.length > 1;
    const rep = w && v && v.bbox && window.TGReport ? `<button class="btn ghost" type="button" id="d-full">${esc(t('rep.open'))}</button>` : '';
    const links = `<p class="row"><a class="btn ghost" href="../#field" data-off="#sawah">${esc(t('m.field'))}</a>
      <a class="btn ghost" href="../#map">${esc(t('m.map'))}</a>${rep}</p>`;
    box.innerHTML = `<section class="card seas" aria-labelledby="${id}"><b id="${id}">${esc(t('se.h'))}</b>
      <p>${esc(seasonNow())} ${esc(t(twoCuts ? 'se.est2' : 'se.est'))}</p>
      ${w ? `<div class="chance">${chanceHtml(v, err)}</div>` : `<p class="muted">${esc(t('se.pick'))}</p>`}
      ${links}
      ${w && w.pilot ? `<p class="note">${esc(t('se.diff'))}</p>` : ''}</section>`;
    const fb = $('d-full');
    if (fb) fb.onclick = () => openReport(v);
  }

  function chanceHtml(v, err) {
    const head = `<span class="k">${esc(t('se.chance'))}</span>`;
    if (err) return head + `<p class="small">${esc(t(err))}</p>`;
    if (!v) return head + `<span class="v load">${esc(t('se.load'))}</span>`;
    if (v.nobnd) return head + `<p class="small">${esc(t('se.nobnd'))}</p>`;
    const cs = Villages.cutsOf(v);
    if (!cs.length) return head + `<p class="small">${esc(t('se.none'))}</p>`;
    const cur = curCut(v), f = v.kabFile || {}, lv = levelOf(v, cur);
    const jm = f.java_mean && f.java_mean[cur];
    const rows = cs.map((c) => `<div class="cv"><span class="v">${esc(x100(v.chance[c]))}</span>`
      + `<span class="cl">${esc(cs.length > 1 ? cutLabel(c, true) : t('cut.only.' + c))}</span></div>`).join('');
    return head + rows
      + (lv ? `<p class="lvl"><span class="k">${esc(TGLevel.t('levelHead', I18N.lang === 'en' ? 'en' : 'id'))}</span> <b>${esc(lv.level)}</b>${cs.length > 1 ? ` <span class="small muted">${esc(cutLabel(cur))}</span>` : ''}</p>` : '')
      + `<p class="small muted">${esc(t('se.basis2', { n: num(v.n[cur]) }))}${jm ? ' ' + esc(t('se.java', { x: x100(jm) })) : ''} ${esc(t('se.lvl'))}</p>`
      + `<details><summary>${esc(t('se.seenH'))}</summary><p class="small">${esc(t('se.seen', { a: num(v.seen['2026']), b: num(v.rice) }))}</p></details>`;
  }

  /* Full report (js/report.js, contract C), when the page has it. */
  function openReport(v) {
    if (!window.TGReport || !v || !v.bbox) return;
    const box = $('d-report');
    box.hidden = false;
    window.TGReport.open(box, { kind: 'village', bbox: v.bbox.slice(), center: [v.lat, v.lon], name: v.nama, kode: v.kode,
      lang: I18N.lang === 'en' ? 'en' : 'id', cutoff: curCut(v) || '0630', year: JYEAR });
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /* ---------- home: search every village of Java ---------- */
  function norm(s) { return Villages.norm(s); }
  function search(q) {
    const ul = $('results');
    const qq = q.trim();
    $('v-beranda').classList.toggle('searching', !!qq);
    if (!qq) { pilotList(); return; }
    let hits;
    if (Villages.ready()) hits = Villages.search(qq, 60);
    else {
      /* Without the Java index (offline before its first load), the
         kabupaten of the pilot are still searchable. */
      const words = norm(qq).split(/\s+/);
      hits = S.wil.filter((w) => { const hay = norm(w.nama + ' ' + w.kec + ' ' + w.kab + ' ' + w.kode); return words.every((x) => hay.indexOf(x) >= 0); })
        .slice(0, 60).map((w) => ({ kode: w.kode, nama: w.nama, kec: w.kec, kab: w.kab, pilot: w.n > 0, scored: true }));
    }
    ul.classList.remove('has-c');
    if (!hits.length) { ul.innerHTML = `<li class="lh">${esc(t('home.nores'))}</li>`; return; }
    ul.innerHTML = `<li class="lh">${esc(hits.length >= 60 ? t('home.hits60') : t('home.hits', { n: num(hits.length) }))}</li>`
      + hits.map((w) => `<li><button type="button" class="hit${w.scored ? '' : ' nd'}" data-kode="${esc(w.kode)}">
        <span class="nm"><b>${esc(w.nama)}</b><span>${esc(w.kec)}, ${esc(Villages.shortKab(w.kab))}</span></span>
        <span class="c">${w.pilot ? `<span class="tag">${esc(t('tag.pilot'))}</span>` : (w.scored ? '' : esc(t('home.norice')))}</span></button></li>`).join('');
  }

  /* The 32 pilot villages, the default list (2023 replay columns). */
  function pilotList() {
    const ul = $('results');
    let list = S.wil.filter((w) => w.n > 0);
    const total = list.length;
    const cv = (w) => vcMean(w.kode);
    const by = { n: (a, b) => b.n - a.n, g: (a, b) => (b.gagal23 || 0) - (a.gagal23 || 0) || b.n - a.n, c: (a, b) => cv(b) - cv(a) };
    list = list.slice().sort(by[S.sort] || by.n);
    if (!S.allV) list = list.slice(0, 8);
    const hasC = !!S.vcAll;
    ul.classList.toggle('has-c', hasC);
    ul.innerHTML = `<li class="lh">${esc(t('home.withdata'))}</li>`
      + `<li class="colh" aria-hidden="true"><span></span><span>${esc(t('home.colf'))}</span><span>${esc(t('home.colg'))}</span>${hasC ? `<span>${esc(t('home.colc'))}</span>` : ''}</li>`
      + list.map((w) => `
      <li><button type="button" data-kode="${esc(w.kode)}" ${w.n ? '' : 'class="nd"'}>
        <span class="nm"><b>${esc(w.nama)}</b><span>${esc(w.kec)}, ${esc(w.kab.replace(/^Kabupaten /, ''))}</span></span>
        <span class="c">${w.n ? `<b>${num(w.n)}</b>` : esc(t('home.nodata'))}</span>
        <span class="c f">${w.n ? `${w.gagal23 ? `<b>${num(w.gagal23)}</b>` : '<span class="zero">0</span>'}` : ''}</span>
        ${hasC ? `<span class="c k">${cv(w) >= 0 ? `<b>${n100(cv(w))}</b>` : ''}</span>` : ''}
      </button></li>`).join('')
      + (!S.allV && total > list.length ? `<li class="more"><button type="button" class="btn ghost" id="all-v">${esc(t('home.all', { n: total }))}</button></li>` : '');
    const av = $('all-v');
    if (av) av.onclick = () => { S.allV = true; search(''); };
  }

  /* ---------- home: village ranking inside one kabupaten or kecamatan ---------- */
  function rankKab() {
    if (S.rankKab) return S.rankKab;
    let k = null;
    try { k = localStorage.getItem('tgd-rank-kab'); } catch (e) { /* */ }
    if (!k && S.desa) k = S.desa.slice(0, 5);
    if (!k || !Villages.kabs[k]) k = '32.12';
    return k;
  }
  function kabOptions(sel) {
    const P = Villages.provs, K = Villages.kabs;
    return Object.keys(P).map((p) => `<optgroup label="${esc(P[p])}">` + Object.keys(K).filter((k) => k.slice(0, 2) === p)
      .sort((a, b) => Villages.shortKab(K[a]).localeCompare(Villages.shortKab(K[b])))
      .map((k) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(Villages.shortKab(K[k]))}</option>`).join('') + '</optgroup>').join('');
  }
  function kecOptions(kab, sel) {
    const K = Villages.kecs;
    return Object.keys(K).filter((k) => k.slice(0, 5) === kab).sort((a, b) => K[a].localeCompare(K[b]))
      .map((k) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(K[k])}</option>`).join('');
  }
  function renderRank() {
    const box = $('rank');
    if (!box) return;
    if (!Villages.ready()) {
      box.innerHTML = `<h2 id="rk-h">${esc(t('rk.h'))}</h2><p class="muted">${esc(t(navigator.onLine === false ? 'rk.off' : 'rk.fail'))}</p>`;
      return;
    }
    const kab = rankKab(), kec = S.rankKec && S.rankKec.slice(0, 5) === kab ? S.rankKec : '';
    box.innerHTML = `<h2 id="rk-h">${esc(t('rk.h'))}</h2><p class="small muted">${esc(t('rk.p'))}</p>
      <div class="pick"><label><span>${esc(t('rk.kab'))}</span><select id="rk-kab">${kabOptions(kab)}</select></label>
      <label><span>${esc(t('rk.kec'))}</span><select id="rk-kec"><option value="">${esc(t('rk.allkec'))}</option>${kecOptions(kab, kec)}</select></label></div>
      <div id="rk-cut"></div><div id="rk-body"><p class="muted">${esc(t('se.load'))}</p></div>`;
    $('rk-kab').onchange = (e) => {
      S.rankKab = e.target.value; S.rankKec = ''; S.rankAll = false;
      try { localStorage.setItem('tgd-rank-kab', S.rankKab); } catch (err) { /* */ }
      renderRank();
    };
    $('rk-kec').onchange = (e) => { S.rankKec = e.target.value; S.rankAll = false; renderRankBody(); };
    renderRankBody();
  }
  function renderRankBody() {
    const kab = rankKab(), kec = S.rankKec && S.rankKec.slice(0, 5) === kab ? S.rankKec : '';
    Villages.kab(kab).then((f) => {
      if (rankKab() !== kab || !$('rk-body')) return;
      const cut = fileCut(f);
      let list = f.d.filter((v) => !kec || v.kode.slice(0, 8) === kec);
      const scored = list.filter((v) => v.n && v.n[cut] && v.chance && typeof v.chance[cut] === 'number');
      const none = list.length - scored.length;
      list = scored.sort(Villages.rankCmp(cut));
      const show = S.rankAll ? list : list.slice(0, 15);
      const ha = f.cell_ha || 0.64;
      $('rk-cut').innerHTML = cutSeg(f.cutoffs, cut);
      $('rk-body').innerHTML = (list.length ? `<ol class="results rlist">
        <li class="colh" aria-hidden="true"><span>#</span><span></span><span>${esc(t('rk.c'))}</span><span>${esc(t('rk.top'))}</span><span>${esc(t('rk.ha'))}</span></li>
        ${show.map((v, i) => `<li><button type="button" data-kode="${esc(v.kode)}">
          <span class="no">${i + 1}</span>
          <span class="nm"><b>${esc(v.nama)}</b>${v.pilot ? ` <span class="tag">${esc(t('tag.pilot'))}</span>` : ''}<span>${esc(v.kec)}</span></span>
          <span class="c"><b>${n100(v.chance[cut])}</b></span><span class="c">${esc(pct(v.top[cut]))}</span><span class="c">${esc(num(v.rice * ha))}</span></button></li>`).join('')}
        </ol>` : `<p class="muted">${esc(t('rk.empty'))}</p>`)
        + (!S.rankAll && list.length > show.length ? `<p class="more"><button type="button" class="btn ghost" id="rk-all">${esc(t('rk.more', { n: num(list.length) }))}</button></p>` : '')
        + (none && list.length ? `<p class="small muted">${esc(t('rk.none', { n: num(none) }))}</p>` : '')
        + `<p class="src">${esc(t('rk.src', { c: f.cutoffs.length > 1 ? cutLabel(cut, true) : t('cut.only.' + cut) }))}</p>`;
      const ra = $('rk-all');
      if (ra) ra.onclick = () => { S.rankAll = true; renderRankBody(); };
    }).catch(() => {
      if (!$('rk-body')) return;
      $('rk-body').innerHTML = `<p class="muted">${esc(t(navigator.onLine === false ? 'rk.off' : 'rk.fail'))}</p>`;
    });
  }

  /* ================================================================ DESA */
  function desaFields() { return S.fields.filter((f) => f.desa === S.desa); }

  /* Index row of any Java village, or of a pilot-kabupaten village from
     wilayah.json when the Java index is not there (offline first visit). */
  function villageRow(kode) {
    const r = Villages.row(kode);
    if (r) return r;
    const w = S.byKode[kode];
    return w ? { kode: w.kode, nama: w.nama, kec: w.kec, kab: w.kab, pilot: w.n > 0, scored: true } : null;
  }
  const knownKode = (kode) => !!(kode && (Villages.row(kode) || S.byKode[kode]));

  function openDesa(kode) {
    S.desa = kode; S.showAll = false;
    try { localStorage.setItem('tgd-desa', kode); } catch (e) { /* */ }
    if (location.hash === '#desa/' + kode) renderDesa(); else location.hash = '#desa/' + kode;
  }

  function navDesa() {
    const a = $('nav-desa');
    const w = S.desa && villageRow(S.desa);
    a.hidden = !w;
    if (w) { a.href = '#desa/' + w.kode; a.textContent = w.nama; }
  }

  function renderDesa() {
    const kode = S.desa;
    const w = villageRow(kode);
    const fl = desaFields();
    const pilot = fl.length > 0;
    $('d-name').textContent = w.nama;
    $('d-sub').textContent = `Kec. ${w.kec}, ${w.kab}`;
    $('d-model').innerHTML = `<span class="tag">${esc(t(pilot ? 'tag.pilot' : 'tag.java'))}</span> ${esc(t(pilot ? 'd.model.pilot' : 'd.model.java'))}`;
    $('d-report').hidden = true; $('d-report').innerHTML = '';
    if (window.TGReport && typeof window.TGReport.close === 'function') { try { window.TGReport.close(); } catch (e) { /* */ } }
    renderVillage(w, null);
    Villages.get(kode).then((v) => {
      if (S.desa !== kode || $('v-desa').hidden) return;
      S.vrec = v;
      renderVillage(w, v, v ? null : 'se.fail');
    }).catch(() => {
      if (S.desa !== kode) return;
      renderVillage(w, null, navigator.onLine === false ? 'se.off' : 'se.fail');
    });
    $('v-desa').classList.toggle('nodata', !pilot);
    $('d-empty').hidden = pilot;
    $('d-grid').hidden = !pilot;
    $('d-replay').hidden = $('d-replaynote').hidden = !pilot;
    if (!pilot) {
      // Outside the 32 pilot villages there is no field data, no BMKG file and no radar planting dates.
      $('d-empty').innerHTML = `<p>${esc(t('d.nopilot2'))}</p>`;
      $('d-stats').innerHTML = '';
      return;
    }
    renderPilot(fl);
  }

  /* ---------- every village: latest estimate, its rice cells, places to check ---------- */
  function renderVillage(w, v, err) {
    renderSeason($('d-season'), w, v, err);
    waVillage(v);
    const box = $('d-cells');
    const has = v && !v.nobnd && v.rice > 0 && Villages.cutsOf(v).length;
    $('c-grid').hidden = !has;
    if (!has) {
      if (S.cmap) { S.cmap.remove(); S.cmap = null; S.cmapKode = null; }
      $('c-head').innerHTML = v || err ? `<h2 id="c-h" class="sec">${esc(t('c.h'))}</h2><p class="muted">${esc(t(err ? 'c.fail0' : (v.nobnd ? 'se.nobnd' : 'c.norice')))}</p>` : '';
      $('c-src').textContent = '';
      box.hidden = !(v || err);
      return;
    }
    box.hidden = false;
    renderCellsHead(v);
    renderPlaces(v);
    $('c-src').textContent = t('c.src', { d: fmtIso(v.kabFile.built_utc) });
    if (S.cmapKode !== v.kode || !S.cmap) drawCellMap(v);
    else updateCellMap(v);
  }

  function renderCellsHead(v) {
    const cur = curCut(v), ha = v.rice * (v.kabFile.cell_ha || 0.64);
    $('c-head').innerHTML = `<h2 id="c-h" class="sec">${esc(t('c.h'))}</h2>
      <dl class="strip s4">
        <div><dt>${esc(t('c.rice'))}</dt><dd>${esc(num(v.rice))} <small>${esc(t('c.ha', { x: num(ha) }))}</small></dd></div>
        <div><dt>${esc(t('c.top'))}</dt><dd>${esc(pct(v.top[cur]))}</dd></div>
        <div><dt>${esc(t('c.seen23'))}</dt><dd>${esc(num(v.seen['2023']))} <small>${esc(t('c.of', { n: num(v.rice23) }))}</small></dd></div>
        <div><dt>${esc(t('c.seen26'))}</dt><dd>${esc(num(v.seen['2026']))} <small>${esc(t('c.of', { n: num(v.rice) }))}</small></dd></div>
      </dl>${cutSeg(Villages.cutsOf(v), cur)}`;
  }

  /* Places to check first, from the build (the main map's Select area rule). */
  const placesOf = (v, cut) => (v && v.pts && v.pts[cut]) || [];
  function placeDir(v, p) {
    const dx = (p[1] - v.lon) * 111.32 * Math.cos(v.lat * Math.PI / 180), dy = (p[0] - v.lat) * 110.57;
    const k = Math.hypot(dx, dy);
    if (k < 0.25) return t('v.centre');
    const dirs = t('v.dirs'), i = Math.round(((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360 / 45) % 8;
    return t('v.from', { k: num(k, 1), d: dirs[i] });
  }
  const ll = (p) => p[0].toFixed(5) + ', ' + p[1].toFixed(5);
  const gmaps = (p) => 'https://maps.google.com/?q=' + p[0].toFixed(5) + ',' + p[1].toFixed(5);
  const lvlLang = () => (I18N.lang === 'en' ? 'en' : 'id');
  function inPlan(kode) { return window.DesaPlan ? DesaPlan.has(kode) : false; }

  function renderPlaces(v) {
    const cut = curCut(v), P = placesOf(v, cut);
    $('d-places').innerHTML = `<h3 class="ph">${esc(t('scout.h'))}</h3>`
      + (P.length ? `<ol class="places">${P.map((p, i) => {
        const d = TGLevel.describe({ band: p[2], q: p[3] }, lvlLang());
        return `<li><div class="pl"><span class="rk light" style="background:${RC[p[2]]}">${i + 1}</span>
          <span class="vb"><b>${esc(d.chance)}</b><span class="meta">${esc(d.rankLong)} · ${esc(placeDir(v, p))}</span>
          <a href="${gmaps(p)}" target="_blank" rel="noopener">${esc(ll(p))}</a></span>
          <button class="btn ghost sm" type="button" data-chk="${i}">${esc(t('c.check'))}</button></div></li>`;
      }).join('')}</ol>` : `<p class="muted">${esc(t('scout.none'))}</p>`)
      + `<p class="note">${esc(t('scout.note'))}</p>`
      + `<ul class="links">
        <li><a id="c-wa" href="https://wa.me/?text=${encodeURIComponent(villageMessage(v))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('c.wa'))}</a></li>
        <li><button id="c-print" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('c.print'))}</button></li>
        <li>${inPlan(v.kode) ? `<a href="#rencana">${esc(t('c.inplan'))}</a>` : `<button id="c-plan" type="button">${esc(t('c.plan'))}</button>`}</li></ul>`;
    $('c-print').onclick = () => printVillage(v);
    const pb = $('c-plan');
    if (pb) pb.onclick = () => { if (window.DesaPlan) { DesaPlan.add(v.kode); renderPlaces(v); } };
  }

  /* Field check at a place: the check form opens there with the village set. */
  function checkAt(v, i) {
    const p = placesOf(v, curCut(v))[i];
    if (!p) return;
    try { sessionStorage.setItem('tgd-check-at', JSON.stringify({ lat: p[0], lon: p[1], desa: v.kode, point: 'SEL-' + (i + 1) })); } catch (e) { /* */ }
    location.hash = '#cek';
  }

  function villageMessage(v) {
    const cut = curCut(v), lv = levelOf(v, cut), f = v.kabFile || {};
    const jm = f.java_mean && f.java_mean[cut];
    const L = [t('c.msg.h', { desa: v.nama, kec: v.kec, kab: Villages.shortKab(v.kab) }), ''];
    L.push(t('c.msg.c', { cut: cutLabel(cut, true), x: x100(v.chance[cut]) }) + (jm ? ' ' + t('se.java', { x: x100(jm) }) : '') + (lv ? ' ' + t('c.msg.lvl', { l: lv.level }) : ''));
    L.push(t('wa.a.over', { y: f.year || 2026 }));
    const P = placesOf(v, cut);
    if (P.length) {
      L.push('', t('scout.h'));
      P.forEach((p, i) => { const d = TGLevel.describe({ band: p[2], q: p[3] }, lvlLang()); L.push(`${i + 1}. ${d.chance}, ${d.rankLong.toLowerCase()} ${gmaps(p)}`); });
    }
    L.push('', t('scout.honest'), location.origin + location.pathname + '#desa/' + v.kode);
    return L.join('\n');
  }

  /* ---------- the village map of its rice cells ---------- */
  function cellLegend() {
    const L = lvlLang();
    return `<span class="lg">${esc(t('c.leg'))} ${RC.map((c, i) => `<span><i style="background:${c}"></i> ${esc(TGLevel.describe({ band: i, q: null }, L).chance)}</span>`).join('')}</span>
      <span class="lg"><span><i class="pinlg"></i> ${esc(t('c.legpts'))}</span></span>`;
  }
  function mapBg() {
    const v = getComputedStyle(document.documentElement).getPropertyValue('--map-bg').trim();
    return v || '#e4e7eb';
  }

  function drawCellMap(v) {
    const el = $('cmap');
    el.setAttribute('aria-label', t('c.map'));
    $('clegend').innerHTML = cellLegend();
    $('cmap-note').hidden = true; $('cmap-info').hidden = true;
    if (S.cmap) { S.cmap.remove(); S.cmap = null; }
    (S.cpins || []).forEach((m) => m.remove()); S.cpins = [];
    S.cmapKode = v.kode;
    if (!window.maplibregl) { el.innerHTML = `<p class="muted pad">${esc(t('net.off'))}</p>`; return; }
    const b = v.bbox, bounds = [[b[0], b[1]], [b[2], b[3]]];
    const map = new maplibregl.Map({
      container: 'cmap', bounds, fitBoundsOptions: { padding: 20 }, attributionControl: false,
      style: { version: 8,
        sources: { sat: { type: 'raster', tileSize: 256, maxzoom: 18, attribution: 'Esri, Maxar, Earthstar Geographics',
          tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] } },
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': mapBg() } }, { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-opacity': 0.85 } }] }
    });
    S.cmap = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    let plain = false;
    watchBasemap(map, () => {
      plain = true;
      $('cmap-note').hidden = false; $('cmap-note').textContent = t('c.nosat');
      const go = () => {
        if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', 'none');
        if (map.getLayer('vb-line')) map.setPaintProperty('vb-line', 'line-color', '#4a525c');
      };
      if (map.loaded()) go(); else map.once('load', go);
    });
    const sized = () => !!(el.clientWidth && el.clientHeight);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => { if (S.cmap === map && sized()) { map.resize(); map.fitBounds(bounds, { padding: 20, duration: 0 }); } });
      ro.observe(el);
      map.once('remove', () => ro.disconnect());
    }
    const cut = curCut(v);
    const cellsP = villageCells(v, cut);
    map.on('load', () => {
      if (sized()) { map.resize(); map.fitBounds(bounds, { padding: 20, duration: 0 }); }
      const geom = Villages.geometry(v);
      map.addSource('vb', { type: 'geojson', data: { type: 'FeatureCollection', features: geom ? [{ type: 'Feature', properties: {}, geometry: geom }] : [] } });
      map.addSource('cells', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({ id: 'cells', type: 'circle', source: 'cells', paint: {
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 10, 1, 16, 17, 18, 68],
        'circle-color': ['match', ['get', 'p'], 0, RC[0], 1, RC[1], 2, RC[2], 3, RC[3], 4, RC[4], '#9aa3ad'],
        'circle-opacity': 0.9 } });
      map.addLayer({ id: 'vb-line', type: 'line', source: 'vb', paint: { 'line-color': plain ? '#4a525c' : '#ffffff', 'line-width': 2.5 } });
      map.on('click', 'cells', (e) => showCell(e.features[0]));
      map.on('mouseenter', 'cells', () => { map.getCanvas().style.cursor = 'pointer'; });
      map.on('mouseleave', 'cells', () => { map.getCanvas().style.cursor = ''; });
      setCells(map, v, cut, cellsP);
      drawPins(v);
    });
  }

  function setCells(map, v, cut, cellsP) {
    $('cmap-info').hidden = true;
    (cellsP || villageCells(v, cut)).then((fc) => {
      if (S.cmap !== map || S.cmapKode !== v.kode || curCut(v) !== cut || !map.getSource('cells')) return;
      map.getSource('cells').setData(fc);
      S.cfc = fc;
    }).catch(() => {
      if (S.cmap !== map) return;
      $('cmap-note').hidden = false; $('cmap-note').textContent = t(navigator.onLine === false ? 'c.off' : 'c.fail');
    });
  }

  function drawPins(v) {
    (S.cpins || []).forEach((m) => m.remove()); S.cpins = [];
    if (!S.cmap) return;
    placesOf(v, curCut(v)).forEach((p, i) => {
      const el = document.createElement('span');
      el.className = 'pin'; el.textContent = String(i + 1); el.style.background = RC[p[2]];
      el.setAttribute('aria-hidden', 'true');
      S.cpins.push(new maplibregl.Marker({ element: el }).setLngLat([p[1], p[0]]).addTo(S.cmap));
    });
  }

  function updateCellMap(v) {
    const map = S.cmap;
    if (!map) { drawCellMap(v); return; }
    $('clegend').innerHTML = cellLegend();
    if (!map.loaded() || !map.getSource('cells')) return;
    setCells(map, v, curCut(v));
    drawPins(v);
  }

  function showCell(f) {
    const p = f.properties, c = f.geometry.coordinates;
    const d = TGLevel.describe({ band: p.p, q: p.q }, lvlLang());
    const pt = [c[1], c[0]];
    const box = $('cmap-info');
    box.hidden = false;
    box.innerHTML = `${esc(t('c.cell'))} <a href="${gmaps(pt)}" target="_blank" rel="noopener">${esc(ll(pt))}</a>. <b>${esc(d.level)}</b>. ${esc(d.chance)}, ${esc(d.rankLong.toLowerCase())}.`;
  }

  /* ---------- printable village sheet (no basemap needed) ---------- */
  function printVillage(v) {
    const cut = curCut(v), P = placesOf(v, cut), lv = levelOf(v, cut), L = lvlLang();
    const R = Villages.rings(v);
    const xs = [], ys = [];
    R.forEach((r) => r.forEach((p) => { xs.push(p[0]); ys.push(p[1]); }));
    let svg = '';
    if (xs.length) {
      const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      const kx = Math.cos((y0 + y1) / 2 * Math.PI / 180), Wd = 700;
      const sc = (Wd - 20) / Math.max((x1 - x0) * kx, (y1 - y0), 1e-6), Hd = Math.min(900, (y1 - y0) * sc + 20);
      const X = (x) => (10 + (x - x0) * kx * sc).toFixed(1), Y = (y) => (10 + (y1 - y) * sc).toFixed(1);
      const path = R.map((r) => 'M' + r.map((p) => X(p[0]) + ',' + Y(p[1])).join('L') + 'Z').join('');
      const cells = S.cfc && S.cmapKode === v.kode ? S.cfc.features.map((f) => `<rect x="${(X(f.geometry.coordinates[0]) - 1.5).toFixed(1)}" y="${(Y(f.geometry.coordinates[1]) - 1.5).toFixed(1)}" width="3" height="3" fill="${RC[f.properties.p] || '#999'}"/>`).join('') : '';
      const pins = P.map((p, i) => `<g><circle cx="${X(p[1])}" cy="${Y(p[0])}" r="9" fill="#fff" stroke="#000" stroke-width="1.5"/><text x="${X(p[1])}" y="${(Number(Y(p[0])) + 4).toFixed(1)}" font-size="11" text-anchor="middle">${i + 1}</text></g>`).join('');
      svg = `<svg viewBox="0 0 ${Wd} ${Hd.toFixed(0)}" width="100%"><path d="${path}" fill="none" stroke="#000" stroke-width="1.5" fill-rule="evenodd"/>${cells}${pins}</svg>`;
    }
    const jm = v.kabFile.java_mean && v.kabFile.java_mean[cut];
    $('print').innerHTML = `<h1>${esc(v.nama)}, Kec. ${esc(v.kec)}, ${esc(v.kab)}</h1>
      <p>TailGuard Desa · ${esc(fmtDate(new Date()))} · ${esc(t('d.model.java').replace(/\.$/, ''))} · ${esc(cutLabel(cut, true))}</p>
      <table><tbody>
        <tr><th>${esc(t('se.chance'))}</th><td>${esc(x100(v.chance[cut]))}${jm ? ' (' + esc(t('se.java', { x: x100(jm) })).replace(/\.$/, '') + ')' : ''}</td></tr>
        ${lv ? `<tr><th>${esc(TGLevel.t('levelHead', L))}</th><td>${esc(lv.level)}</td></tr>` : ''}
        <tr><th>${esc(t('c.rice'))}</th><td>${esc(num(v.rice))} (${esc(t('c.ha', { x: num(v.rice * (v.kabFile.cell_ha || 0.64)) }))})</td></tr>
        <tr><th>${esc(t('c.top'))}</th><td>${esc(pct(v.top[cut]))}</td></tr>
        <tr><th>${esc(t('c.seen23'))}</th><td>${esc(num(v.seen['2023']))} ${esc(t('c.of', { n: num(v.rice23) }))}</td></tr>
        <tr><th>${esc(t('c.seen26'))}</th><td>${esc(num(v.seen['2026']))} ${esc(t('c.of', { n: num(v.rice) }))}</td></tr>
      </tbody></table>
      ${svg}
      <h2>${esc(t('scout.h'))}</h2>
      ${P.length ? `<table><thead><tr><th>#</th><th>${esc(TGLevel.t('chanceHead', L))}</th><th>${esc(TGLevel.t('rankHead', L))}</th><th>Lat, Lon</th><th>${esc(t('pr.c3'))}</th><th>${esc(t('pr.c4'))}</th><th>${esc(t('pr.c5'))}</th></tr></thead>
      <tbody>${P.map((p, i) => { const d = TGLevel.describe({ band: p[2], q: p[3] }, L); return `<tr><td>${i + 1}</td><td>${esc(d.chance)}</td><td>${esc(d.rank)}</td><td>${esc(ll(p))}</td><td></td><td></td><td></td></tr>`; }).join('')}</tbody></table>` : `<p>${esc(t('scout.none'))}</p>`}
      <p>${esc(t('scout.note'))} ${esc(t('scout.honest'))}</p>
      <p>${esc(t('c.src', { d: fmtIso(v.kabFile.built_utc) }))}</p>`;
    window.print();
  }

  /* ---------- pilot villages: 2023 replay, radar planting, BMKG ---------- */
  function renderPilot(fl) {
    const mod = fl.filter((f) => f.risk !== null).length;
    const bad = fl.filter((f) => f.out23 === 'failed' || f.out23 === 'never_planted').length;
    const dd = S.meta && S.meta.data_dates && S.meta.data_dates.sentinel1_last_2026;
    $('d-stats').innerHTML = `<b>${num(fl.length)}</b> ${esc(t('d.fields'))} · <b>${num(mod)}</b> ${esc(t('d.modelled'))} · <b class="${bad ? 'bad' : ''}">${num(bad)}</b> ${esc(t('d.failed'))}`
      + (dd ? `<span class="asof">${esc(t('d.asof', { d: fmtIso(dd) }))}</span>` : '');
    $('legend').innerHTML = `<span class="lg">${esc(t('leg.risk'))} · ${esc(t('leg.lo'))} <span class="ramp">` +
      RC.map((c) => `<i style="background:${c}"></i>`).join('') +
      `</span> ${esc(t('leg.hi'))}</span>
       <span class="lg"><span><i style="background:#9aa3ad"></i> ${esc(t('leg.na'))}</span>
       <span><i class="ring"></i> ${esc(t('leg.fail'))}</span>
       <span><i class="chk"></i> ${esc(t('leg.check'))}</span></span>`;
    renderActs();
    setSub(S.sub);
    drawMap();
    // The weather tab is always there. Without a BMKG file it says so in one line.
    const kode = S.desa;
    loadBmkg(kode).then(() => {
      if (S.desa !== kode) return;
      if (S.sub === 'wx' || S.sub === 'share') setSub(S.sub);
      renderActs();
      setCredits();
    });
  }

  // Share and print, under the map, so they are one tap away.
  function renderActs() {
    const n = Math.min(5, ranked().length);
    $('d-acts').innerHTML = (n ? `<li><a id="d-wa" href="https://wa.me/?text=${encodeURIComponent(message(n))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('s.wa'))}</a></li>` : '')
      + `<li><button id="d-print" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('s.print'))}</button></li>`;
    $('d-print').onclick = printMap;
  }

  function setSub(name) {
    S.sub = name;
    document.querySelectorAll('.subtabs button').forEach((b) => b.setAttribute('aria-selected', b.dataset.sub === name ? 'true' : 'false'));
    ['visit', 'plant', 'wx', 'share'].forEach((n) => { $('sub-' + n).hidden = n !== name; });
    if (name === 'visit') renderVisit();
    if (name === 'plant') renderPlant();
    if (name === 'wx') renderWx();
    if (name === 'share') renderShare();
  }

  function ranked() {
    return desaFields().filter((f) => f.risk !== null).sort((a, b) => a.rank - b.rank);
  }

  const N_MOD = () => S.nMod || (S.nMod = S.fields.filter((f) => f.risk !== null).length);
  function tier(f) {
    if (f.rank === null || f.rank === undefined) return null;
    const q = f.rank / N_MOD();
    return q <= 0.2 ? 1 : (q <= 0.5 ? 2 : 3);
  }
  function prioText(f) {
    const tr = tier(f);
    return tr ? `${t('v.prio')} ${t('v.tier' + tr)} · ${t('v.of', { r: num(f.rank), n: num(N_MOD()) })}` : '–';
  }

  function fromCentre(f) {
    const w = S.byKode[f.desa]; if (!w) return '';
    const dx = (f.lon - w.lng) * 111.32 * Math.cos(w.lat * Math.PI / 180), dy = (f.lat - w.lat) * 110.57;
    const km = Math.hypot(dx, dy);
    if (km < 0.25) return t('v.centre');
    const dirs = t('v.dirs'); const i = Math.round(((Math.atan2(dx, dy) * 180 / Math.PI) + 360) % 360 / 45) % 8;
    return t('v.from', { k: num(km, 1), d: dirs[i] });
  }

  function locator(f) {
    const feat = S.polys && S.polys.features.find((x) => x.properties.kode === f.desa);
    const rings = feat ? (feat.geometry.type === 'Polygon' ? [feat.geometry.coordinates[0]] : feat.geometry.coordinates.map((p) => p[0])) : [];
    const others = S.fields.filter((x) => x.desa === f.desa);
    const pts = rings.flat().concat(others.map((x) => [x.lon, x.lat]));
    if (!pts.length) return '';
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const k = Math.cos(f.lat * Math.PI / 180), W = 240, pad = 8;
    const sc = Math.min((W - 2 * pad) / ((x1 - x0) * k || 1e-6), (W - 2 * pad) / ((y1 - y0) || 1e-6));
    const H = Math.round((y1 - y0) * sc + 2 * pad);
    const P = (lon, lat) => `${(pad + (lon - x0) * k * sc).toFixed(1)},${(pad + (y1 - lat) * sc).toFixed(1)}`;
    const poly = rings.map((r) => `<polygon points="${r.map((c) => P(c[0], c[1])).join(' ')}" fill="#f1f4f2" stroke="#9aa3a0" stroke-width="1"/>`).join('');
    const dots = others.filter((x) => x.id !== f.id).map((x) => { const [a, b] = P(x.lon, x.lat).split(','); return `<circle cx="${a}" cy="${b}" r="1.6" fill="#b8c0bc"/>`; }).join('');
    const [cx, cy] = P(f.lon, f.lat).split(',');
    return `<figure class="locator"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(t('f.loc'))}">${poly}${dots}
      <circle cx="${cx}" cy="${cy}" r="9" fill="none" stroke="#b3261e" stroke-width="2"/><circle cx="${cx}" cy="${cy}" r="3.5" fill="#b3261e"/></svg>
      <figcaption>${esc(t('f.loc'))} · ${esc(fromCentre(f))}</figcaption></figure>`;
  }

  function coord(f) {
    const c = (v) => (I18N.lang === 'en' ? v.toFixed(5) : v.toFixed(5).replace('.', ','));
    return `${c(f.lat)} · ${c(f.lon)}`;
  }

  function reasonsHtml(f, n) {
    const rs = (f.why || []).map(reason).filter((r) => r.up).slice(0, n || 3);
    if (!rs.length) return '';
    return '<ul class="why">' + rs.map((r) => `<li>${esc(r.text)}</li>`).join('') + '</ul>';
  }

  function checkedCount(id) { return S.checks.filter((c) => c.point_id === id).length; }

  function renderVisit() {
    const box = $('sub-visit');
    const list = ranked();
    const rest = desaFields().length - list.length;
    if (!list.length) { box.innerHTML = `<p>${esc(t('v.none'))}</p>`; return; }
    const show = S.showAll ? list : list.slice(0, 10);
    box.innerHTML = `<p class="muted">${esc(t('v.intro'))}</p>
      <p class="small"><b>${esc(t('v.hit', { a: list.slice(0, 10).filter((f) => f.out23 && f.out23 !== 'healthy').length, b: Math.min(10, list.length), x: num(Math.min(10, list.length) * list.filter((f) => f.out23 && f.out23 !== 'healthy').length / list.length, 1) }))}</b></p>
      <div class="colh vh" aria-hidden="true"><span>${esc(t('v.rank'))}</span><span>${esc(t('v.out'))}</span></div>
      <ol class="visit">${show.map((f, i) => {
        const rc = riskClass(f);
        const out = f.out23 || 'null';
        const tr = tier(f) || 3;
        const chips = [];
        if (f.hac !== null && f.hac !== undefined) chips.push(t('v.chac', { m: `${f.hac > 0 ? '+' : ''}${num(f.hac, 1)}` }));
        const loc = fromCentre(f); if (loc) chips.unshift(loc);
        return `<li><button type="button" data-field="${esc(f.id)}">
          <span class="rk${riskClass(f) >= 1 && riskClass(f) <= 3 ? ' light' : ''}" style="background:${RC[riskClass(f)]}">${i + 1}</span>
          <span class="vb"><b>${esc(f.id)}</b>${checkedCount(f.id) ? ' <span class="ck">✓ ' + esc(t('v.checked')) + '</span>' : ''}
            <span class="meta">${chips.map(esc).join(' · ')}</span></span>
          <span class="tag ${out === 'healthy' ? '' : 'bad'}">${esc(t('out.' + out))}</span></button></li>`;
      }).join('')}</ol>
      ${!S.showAll && list.length > 10 ? `<button class="btn ghost" id="v-more" type="button">${esc(t('v.more', { n: list.length }))}</button>` : ''}
      ${rest ? `<p class="small muted">${esc(t('v.unmod', { n: rest }))}</p>` : ''}
      <p class="note">${esc(t('v.caveat'))}</p>`;
    const more = $('v-more');
    if (more) more.onclick = () => { S.showAll = true; renderVisit(); };
  }

  function progressBlock(title, a, b, dates, srcLine) {
    const pct = b ? Math.round(a / b * 100) : 0;
    const med = dates.length ? dates.slice().sort((x, y) => x - y)[Math.floor(dates.length / 2)] : null;
    return `<div class="card"><b>${esc(title)}</b>
      <div class="bar" role="img" aria-label="${pct}%"><i style="width:${pct}%"></i></div>
      <p>${esc(t('p.share', { a: num(a), b: num(b) }))} (${pct}%)</p>
      ${med ? `<p class="small">${esc(t('p.median', { d: fmtDate(med) }))}</p>` : ''}
      <p class="small muted">${esc(srcLine)}</p></div>`;
  }

  function renderPlant() {
    const fl = desaFields();
    const box = $('sub-plant');
    let html = '';
    const r = S.rendeng && S.rendeng.fields ? S.rendeng : null;
    if (r) {
      const rs = fl.map((f) => r.fields[f.id]).filter(Boolean);
      const tan = rs.filter((x) => x.status === 'tanam');
      const dates = tan.map((x) => x.plant_date && new Date(x.plant_date + 'T00:00:00Z')).filter(Boolean);
      html += progressBlock(t('p.rendeng'), tan.length, rs.length, dates, t('p.src', { d: fmtIso(r.last_s1) }));
      const belum = fl.filter((f) => r.fields[f.id] && r.fields[f.id].status === 'belum');
      if (belum.length) {
        html += `<div class="card"><b>${esc(t('p.belum'))}</b><p class="chips">${belum.slice(0, 60).map((f) =>
          `<button type="button" class="chip" data-field="${esc(f.id)}">${esc(f.id)}</button>`).join('')}</p></div>`;
      }
    }
    // 2023: when the radar saw each field planted, against the official golongan schedule.
    const p23 = fl.filter((f) => f.plant23 !== null && f.plant23 !== undefined).map((f) => f.plant23).sort((a, b) => a - b);
    if (p23.length) {
      const early = p23.filter((d) => d < 182).length;
      const med = p23[Math.floor(p23.length / 2)];
      const pct = Math.round(early / p23.length * 100);
      html += `<div class="card"><b>${esc(t('p.g23'))}</b>
        <div class="bar" role="img" aria-label="${pct}%"><i style="width:${pct}%"></i></div>
        <p>${esc(t('p.g23ontime', { a: num(early), b: num(p23.length) }))} (${pct}%)</p>
        <p class="small">${esc(t('p.g23med', { d: fmtDate(doyToDate(2023, med)), n: num(med - GOL23[1]) }))}</p>
        <p class="small">${esc(t('p.g23why'))}</p>
        <p class="small muted">${esc(t('p.g23src'))}</p></div>`;
    }
    const g = fl.filter((f) => f.plant26 !== null);
    const gd = g.map((f) => doyToDate(2026, f.plant26));
    const last = S.meta.data_dates && S.meta.data_dates.sentinel1_last_2026;
    html += progressBlock(t('p.gadu'), g.length, fl.length, gd, t('p.src', { d: fmtIso(last) }));
    if (!r) html += `<p class="small muted">${esc(t('p.norend'))}</p>`;
    html += `<p class="small muted">${esc(t('p.how'))}</p>`;
    box.innerHTML = html;
  }

  /* ---------- WhatsApp message drafts (wa.js) ---------- */
  /* wa.js builds the drafts. It is loaded here when the page did not load
     it, so the village page and the visit plan work with either. */
  let waLoad = null;
  function loadWA() {
    if (window.DesaWA) return Promise.resolve();
    if (!waLoad) {
      waLoad = new Promise((res, rej) => {
        const sc = document.createElement('script');
        sc.src = 'wa.js?v=1218l1';
        sc.onload = () => (window.DesaWA ? res() : rej(new Error('wa.js')));
        sc.onerror = () => { waLoad = null; rej(new Error('wa.js')); };
        document.head.appendChild(sc);
      });
    }
    return waLoad;
  }
  /* The block's container, made once after the given element. */
  function waBox(id, after) {
    let box = $(id);
    if (!box && after) {
      box = document.createElement('section');
      box.id = id; box.hidden = true;
      box.setAttribute('aria-labelledby', id + '-h');
      after.insertAdjacentElement('afterend', box);
    }
    return box;
  }
  /* Village page, after the places to check (#d-cells). Hidden while the
     village record loads or when it could not load. */
  function waVillage(v) {
    const box = waBox('d-wa', $('d-cells'));
    if (!box) return;
    if (!v) { box.hidden = true; box.innerHTML = ''; return; }
    loadWA().then(() => {
      if (S.vrec !== v || S.desa !== v.kode || $('v-desa').hidden) return;
      DesaWA.renderVillage(box, v);
    }).catch(() => { box.hidden = true; });
  }
  /* Visit plan, one message for all its villages, after the plan (#p-body). */
  function waPlan() {
    const box = waBox('p-wamsg', $('p-body'));
    if (!box) return;
    loadWA().then(() => { if (!$('v-rencana').hidden) DesaWA.renderPlan(box); }).catch(() => { box.hidden = true; });
  }

  /* ---------- BMKG ---------- */
  async function loadBmkg(kode) {
    if (S.bmkg[kode] !== undefined) return;
    S.bmkg[kode] = S.bmkgHave && S.bmkgHave.has(kode) ? await getJSON('data/live/bmkg/' + kode + '.json', true) : null;
  }

  // Flatten the BMKG response into [{time, t, hu, rain, desc, ws}] whatever its nesting.
  function bmkgSteps(doc) {
    const out = [];
    const walk = (x) => {
      if (Array.isArray(x)) { x.forEach(walk); return; }
      if (x && typeof x === 'object') {
        if (x.local_datetime && (x.t !== undefined || x.weather_desc !== undefined)) {
          out.push({ time: x.local_datetime, t: x.t, hu: x.hu, rain: x.tp, desc: x.weather_desc, descEn: x.weather_desc_en, ws: x.ws });
          return;
        }
        Object.values(x).forEach(walk);
      }
    };
    walk(doc);
    return out.sort((a, b) => (a.time < b.time ? -1 : 1));
  }

  function wxSummary(steps) {
    const days = {};
    steps.forEach((s) => {
      const d = s.time.slice(0, 10);
      const x = days[d] || (days[d] = { rain: 0, nr: 0, tmax: -99, tmin: 99, desc: {} });
      // Newer BMKG files can leave out rain (tp). Then rain is unknown, not zero.
      if (s.rain !== null && s.rain !== undefined && isFinite(s.rain)) { x.rain += Number(s.rain); x.nr++; }
      if (isFinite(s.t)) { x.tmax = Math.max(x.tmax, s.t); x.tmin = Math.min(x.tmin, s.t); }
      const desc = I18N.lang === 'en' ? (s.descEn || s.desc) : s.desc;
      if (desc) x.desc[desc] = (x.desc[desc] || 0) + 1;
    });
    return Object.keys(days).sort().slice(0, 3).map((d) => {
      const x = days[d];
      const desc = Object.keys(x.desc).sort((a, b) => x.desc[b] - x.desc[a])[0] || '';
      return { d, rain: x.nr ? x.rain : null, tmax: x.tmax, tmin: x.tmin, desc };
    });
  }

  function renderWx() {
    const box = $('sub-wx');
    const b = S.bmkg[S.desa];
    const w = S.byKode[S.desa];
    const days = b && b.response ? wxSummary(bmkgSteps(b.response)) : [];
    if (!days.length) {
      const pilot = w && w.n > 0 && S.bmkgHave && S.bmkgHave.size;
      box.innerHTML = `<p class="card warn">${esc(t(pilot ? 'w.none' : 'w.nopilot'))}</p><p class="src">${esc(t('w.src'))}</p>`;
      return;
    }
    const known = days.every((d) => d.rain !== null);
    const total = days.reduce((a, d) => a + (d.rain || 0), 0);
    const old = (Date.now() - new Date(b.fetched_utc)) / 3.6e6 > 24;
    box.innerHTML = `<div class="wx">${days.map((d) => `<div class="card">
        <b>${esc(fmtIso(d.d))}</b>${d.desc ? `<p>${esc(d.desc)}</p>` : ''}
        ${d.tmax > -99 ? `<p class="big">${esc(num(d.tmin))}–${esc(num(d.tmax))}°C</p>` : ''}
        ${d.rain !== null ? `<p>${esc(t('w.rain'))} <b>${esc(num(d.rain, 1))} mm</b></p>` : ''}</div>`).join('')}</div>
      ${known ? `<p class="card ${total < 5 ? 'warn' : ''}">${esc(total < 5 ? t('w.dry3') : t('w.wet'))}</p>` : `<p class="small muted">${esc(t('w.norain'))}</p>`}
      ${old ? `<p class="bad small">${esc(t('w.stale'))}</p>` : ''}
      <p class="src">${esc(t('w.src'))} · ${esc(t('w.fetched', { d: fmtIso(b.fetched_utc) }))}</p>`;
  }

  /* ---------- message for the PPL ---------- */
  function message(n) {
    const w = S.byKode[S.desa];
    const list = ranked().slice(0, n);
    const lines = [t('s.msg.h', { desa: w.nama, kec: w.kec }), '', t('s.msg.p')];
    list.forEach((f, i) => {
      const r = (f.why || []).map(reason).filter((x) => x.up)[0];
      lines.push(`${i + 1}. ${f.id} https://maps.google.com/?q=${f.lat},${f.lon}${r ? ' (' + r.text + ')' : ''}`);
    });
    const b = S.bmkg[S.desa];
    if (b && b.response) {
      const days = wxSummary(bmkgSteps(b.response));
      const wd = days.filter((d) => d.rain !== null);
      if (wd.length) lines.push('', t('s.msg.wx', { w: wd.map((d) => `${fmtIso(d.d)} ${num(d.rain, 1)} mm`).join(', ') }) + ' (' + t('w.src2') + ')');
    }
    lines.push('', t('s.msg.f'));
    return lines.join('\n');
  }

  function renderShare() {
    const box = $('sub-share');
    const max = ranked().length;
    if (!max) { box.innerHTML = `<p>${esc(t('v.none'))}</p>`; return; }
    const n = Math.min(Number(box.dataset.n || 5), max);
    const msg = message(n);
    box.innerHTML = `<p class="muted">${esc(t('s.intro'))}</p>
      <label class="inl">${esc(t('s.n'))} <input id="s-n" type="number" min="1" max="${max}" value="${n}"></label>
      <textarea id="s-msg" class="out" readonly rows="10">${esc(msg)}</textarea>
      <div class="row">
        <a class="btn" id="s-wa" href="https://wa.me/?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">${esc(t('s.wa'))}</a>
        <button class="btn ghost" id="s-copy" type="button">${esc(t('s.copy'))}</button>
        <button class="btn ghost" id="s-print" type="button">${esc(t('s.print'))}</button>
      </div>`;
    $('s-n').onchange = (e) => { box.dataset.n = Math.max(1, Math.min(max, Number(e.target.value) || 5)); renderShare(); };
    $('s-copy').onclick = async () => {
      try { await navigator.clipboard.writeText(msg); } catch (e) { $('s-msg').select(); document.execCommand('copy'); }
      $('s-copy').textContent = t('s.copied');
    };
    $('s-print').onclick = printMap;
  }

  /* ---------- printable field map (no basemap needed) ---------- */
  function printMap() {
    const w = S.byKode[S.desa];
    const fl = desaFields();
    const order = {}; ranked().forEach((f, i) => { order[f.id] = i + 1; });
    const feat = S.polys && S.polys.features.find((x) => x.properties.kode === S.desa);
    const pts = fl.map((f) => [f.lon, f.lat]);
    const ring = feat ? feat.geometry.coordinates.flat(2) : [];
    const xs = pts.map((p) => p[0]).concat(ring.map((p) => p[0]));
    const ys = pts.map((p) => p[1]).concat(ring.map((p) => p[1]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const kx = Math.cos((y0 + y1) / 2 * Math.PI / 180);
    const Wd = 700, sc = Wd / ((x1 - x0) * kx || 1e-6), Hd = Math.min(900, (y1 - y0) * sc + 20);
    const X = (x) => 10 + (x - x0) * kx * sc * (Wd - 20) / Wd, Y = (y) => 10 + (y1 - y) * sc * (Wd - 20) / Wd;
    const path = feat ? feat.geometry.coordinates.map((poly) => poly.map((r) =>
      'M' + r.map((p) => X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1)).join('L') + 'Z').join('')).join('') : '';
    const sorted = fl.slice().sort((a, b) => (order[a.id] || 9999) - (order[b.id] || 9999));
    $('print').innerHTML = `<h1>${esc(w.nama)}, Kec. ${esc(w.kec)}</h1>
      <p>TailGuard Desa · ${esc(fmtDate(new Date()))} · ${esc(t('s.printh'))} · ${esc(t('d.replay'))}</p>
      <svg viewBox="0 0 ${Wd} ${Hd.toFixed(0)}" width="100%"><path d="${path}" fill="none" stroke="#000" stroke-width="1.5"/>
      ${sorted.map((f) => `<g><circle cx="${X(f.lon).toFixed(1)}" cy="${Y(f.lat).toFixed(1)}" r="${order[f.id] ? 6 : 3}" fill="${order[f.id] && order[f.id] <= 10 ? '#000' : '#fff'}" stroke="#000"/>
        ${order[f.id] && order[f.id] <= 30 ? `<text x="${(X(f.lon) + 7).toFixed(1)}" y="${(Y(f.lat) + 4).toFixed(1)}" font-size="11">${order[f.id]}</text>` : ''}</g>`).join('')}
      </svg>
      <table><thead><tr><th>#</th><th>ID</th><th>Lat, Lon</th><th>${esc(t('pr.c3'))}</th><th>${esc(t('pr.c4'))}</th><th>${esc(t('pr.c5'))}</th></tr></thead>
      <tbody>${sorted.slice(0, 40).map((f) => `<tr><td>${order[f.id] || ''}</td><td>${esc(f.id)}</td><td>${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}</td><td></td><td></td><td></td></tr>`).join('')}</tbody></table>`;
    window.print();
  }

  /* ---------- map ---------- */
  /* The satellite basemap is a third-party tile server. If its tiles fail
     (blocked, offline, down) the map falls back to a plain background, as on
     the main site, so the fields can always be found. */
  function watchBasemap(map, onFail) {
    let ok = 0, bad = 0, done = false;
    const fail = () => { if (!done) { done = true; onFail(); } };
    map.on('error', (e) => {
      const u = (e && e.error && (e.error.url || e.error.message)) || '';
      if ((e && e.sourceId === 'sat') || /arcgisonline/.test(u)) { bad++; if (!ok || bad > 3) fail(); }
    });
    map.on('sourcedata', (e) => { if (e.sourceId === 'sat' && e.tile) ok++; });
    setTimeout(() => { if (!ok) fail(); }, 9000);
  }

  function fieldGeo() {
    const checked = new Set(S.checks.map((c) => c.point_id));
    return {
      type: 'FeatureCollection',
      features: desaFields().map((f) => ({
        type: 'Feature', geometry: { type: 'Point', coordinates: [f.lon, f.lat] },
        properties: {
          id: f.id, c: riskClass(f),
          bad: (f.out23 === 'failed' || f.out23 === 'never_planted') ? 1 : 0,
          chk: checked.has(f.id) ? 1 : 0
        }
      }))
    };
  }

  function drawMap() {
    const w = S.byKode[S.desa];
    if (!window.maplibregl) { $('map').innerHTML = `<p class="muted pad">${esc(t('net.off'))}</p>`; return; }
    // Frame the fields (plus a margin), not the whole village polygon.
    const fl = desaFields();
    const lons = fl.map((f) => f.lon), lats = fl.map((f) => f.lat);
    const bounds = fl.length > 1
      ? [[Math.min(...lons) - 0.003, Math.min(...lats) - 0.003], [Math.max(...lons) + 0.003, Math.max(...lats) + 0.003]]
      : [[w.bbox[0], w.bbox[1]], [w.bbox[2], w.bbox[3]]];
    S.mapBounds = bounds;
    if (!S.map) {
      S.map = new maplibregl.Map({
        container: 'map', bounds, fitBoundsOptions: { padding: 24 }, attributionControl: false,
        style: {
          version: 8,
          sources: {
            sat: { type: 'raster', tileSize: 256, maxzoom: 18, attribution: 'Esri, Maxar, Earthstar Geographics',
              tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'] }
          },
          layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e4e7eb' } },
            { id: 'sat', type: 'raster', source: 'sat' }]
        }
      });
      S.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      watchBasemap(S.map, () => {
        // Plain map: grey ground, dark village lines, the fields stay as they are.
        S.satFailed = true;
        $('map-note').hidden = false; $('map-note').textContent = t('map.nosat');
        const go = () => {
          if (S.map.getLayer('sat')) S.map.setLayoutProperty('sat', 'visibility', 'none');
          if (S.map.getLayer('desa-line')) S.map.setPaintProperty('desa-line', 'line-color', '#4a525c');
          if (S.map.getLayer('f-ring')) S.map.setPaintProperty('f-ring', 'circle-stroke-color', '#22262b');
        };
        if (S.mapReady) go(); else S.map.once('load', go);
      });
      const refit = () => { S.map.resize(); S.map.fitBounds(S.mapBounds, { padding: 24, duration: 0 }); };
      requestAnimationFrame(refit); S.map.once('load', () => { refit(); const at = $('map').querySelector('.maplibregl-ctrl-attrib'); if (at) at.classList.remove('maplibregl-compact-show'); });
      S.map.on('load', () => {
        S.mapReady = true;
        S.map.addSource('desa', { type: 'geojson', data: S.polys || { type: 'FeatureCollection', features: [] } });
        S.map.addLayer({ id: 'desa-line', type: 'line', source: 'desa',
          paint: { 'line-color': S.satFailed ? '#4a525c' : '#ffffff', 'line-width': ['case', ['==', ['get', 'kode'], S.desa], 3, 1], 'line-opacity': 0.9 } });
        S.map.addSource('f', { type: 'geojson', data: fieldGeo() });
        S.map.addLayer({ id: 'f-ring', type: 'circle', source: 'f', filter: ['==', ['get', 'bad'], 1],
          paint: { 'circle-radius': 9, 'circle-color': 'rgba(0,0,0,0)', 'circle-stroke-color': S.satFailed ? '#22262b' : '#ffffff', 'circle-stroke-width': 2 } });
        if (S.satFailed) S.map.setLayoutProperty('sat', 'visibility', 'none');
        S.map.addLayer({ id: 'f-dot', type: 'circle', source: 'f',
          paint: {
            'circle-radius': ['interpolate', ['linear'], ['zoom'], 12, ['match', ['get', 'c'], [0, 1, 2, 3, 4], 4.5, 2.5], 16, ['match', ['get', 'c'], [0, 1, 2, 3, 4], 8, 5]],
            'circle-opacity': ['match', ['get', 'c'], [0, 1, 2, 3, 4], 1, 0.7],
            'circle-color': ['match', ['get', 'c'], 0, RC[0], 1, RC[1], 2, RC[2], 3, RC[3], 4, RC[4], '#9aa3ad'],
            'circle-stroke-color': ['case', ['==', ['get', 'chk'], 1], '#2b6cff', '#111'],
            'circle-stroke-width': ['case', ['==', ['get', 'chk'], 1], 3, ['match', ['get', 'c'], [0, 1, 2, 3, 4], 0.8, 0]]
          } });
        S.map.on('click', 'f-dot', (e) => openField(e.features[0].properties.id));
        S.map.on('mouseenter', 'f-dot', () => { S.map.getCanvas().style.cursor = 'pointer'; });
        S.map.on('mouseleave', 'f-dot', () => { S.map.getCanvas().style.cursor = ''; });
      });
    } else {
      S.map.resize();
      S.map.fitBounds(bounds, { padding: 24, duration: 0 });
      if (S.mapReady) {
        S.map.getSource('f').setData(fieldGeo());
        S.map.setPaintProperty('desa-line', 'line-width', ['case', ['==', ['get', 'kode'], S.desa], 3, 1]);
      }
    }
  }

  /* ================================================================ FIELD */
  function openField(id) {
    S.field = id;
    try { localStorage.setItem('tgd-field', id); } catch (e) { /* */ }
    if (location.hash === '#lahan/' + id) renderField(); else location.hash = '#lahan/' + id;
  }

  async function seriesFor(f) {
    const k = f.desa;
    if (S.series[k] === undefined) {
      // data/series26 is only asked for when the build says it exists (no 404s).
      const has26 = !!(S.meta && S.meta.series26);
      const [a, b] = await Promise.all([getJSON('data/series/' + k + '.json', true), has26 ? getJSON('data/series26/' + k + '.json', true) : null]);
      S.series[k] = { old: a || {}, now: b || {} };
    }
    return { old: S.series[k].old[f.id] || {}, now: S.series[k].now[f.id] || {} };
  }

  function byYear(points, y) { return (points || []).filter((p) => p[0].slice(0, 4) === String(y)); }

  /* ---------- one field: share, QR, insurance evidence, printable report ---------- */
  // Official 2023 gadu schedule in this scheme: golongan I from 1 June (day 152),
  // golongan II from 16 June (day 167). Pemkab Indramayu, 7 June 2023.
  const GOL23 = [152, 167];

  function fieldUrl(f) { return location.origin + location.pathname + '#lahan/' + f.id; }

  function fieldMessage(f) {
    const w = S.byKode[f.desa] || { nama: '' };
    return [t('f.msg', { id: f.id, d: w.nama }),
      t('f.o23') + ' ' + t('out.' + (f.out23 || 'null')),
      t('f.risk') + ' ' + prioText(f),
      'https://maps.google.com/?q=' + f.lat + ',' + f.lon,
      fieldUrl(f)].join('\n');
  }

  function qrSvg(text) {
    if (!window.qrcode) return `<p class="muted">${esc(t('f.qrna'))}</p>`;
    const q = window.qrcode(0, 'M');
    q.addData(text); q.make();
    const n = q.getModuleCount(), c = 6, pad = 4;
    let d = '';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) d += `M${(k + pad) * c},${(r + pad) * c}h${c}v${c}h-${c}z`;
    const sz = (n + 2 * pad) * c;
    return `<svg class="qr" viewBox="0 0 ${sz} ${sz}" width="200" height="200" role="img" aria-label="QR"><rect width="${sz}" height="${sz}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }

  // Satellite evidence a farmer group can attach to an AUTP claim. It shows
  // what the satellite measured and the claim rules beside it, and says
  // plainly that a greenness drop is not the same as the damage intensity an
  // officer assesses.
  function evidenceRows(peakRef, peakNow, ratio, yRef, yNow) {
    const drop = ratio === null ? null : Math.max(0, 1 - ratio);
    const rules = [];
    if (ratio !== null && ratio < 0.6) rules.push(t('e.rule.ratio', { y: yRef }));
    if (peakNow !== null && peakNow < 0.4) rules.push(t('e.rule.abs'));
    return `<table class="kv">
      <tr><th>${esc(t('e.peak', { y: yRef }))}</th><td>${esc(num(peakRef, 2))}</td></tr>
      <tr><th>${esc(t('e.peak', { y: yNow }))}</th><td><b class="bad">${esc(num(peakNow, 2))}</b></td></tr>
      <tr><th>${esc(t('e.drop'))}</th><td><b>${drop === null ? '–' : esc(num(drop * 100)) + '%'}</b></td></tr>
</table>
      <p class="rl">${esc(t('e.rules'))}</p>${rules.length ? '<ul class="ticks">' + rules.map((r) => `<li>${esc(r)}</li>`).join('') + '</ul>' : '<p>–</p>'}`;
  }

  function evidenceCard(f) {
    const blocks = [];
    if (f.out23 === 'failed') {
      blocks.push(`<p><b>${esc(t('e.season', { y: 2023 }))}</b> · ${esc(t('f.p23'))} ${esc(fmtDate(doyToDate(2023, f.plant23)))}</p>`
        + evidenceRows(f.pk22, f.pk23, f.ratio, 2022, 2023));
    } else if (f.out23 === 'never_planted') {
      blocks.push(`<p><b>${esc(t('e.season', { y: 2023 }))}</b> · ${esc(t('e.never'))}</p>`);
    }
    if (f.fail26 === 1) {
      blocks.push(`<p><b>${esc(t('e.season', { y: 2026 }))}</b> · ${esc(t('f.p26'))} ${esc(fmtDate(doyToDate(2026, f.plant26)))}</p>`
        + evidenceRows(f.pk25, f.pk26, f.ratio26, 2025, 2026));
    }
    if (!blocks.length) return '';
    return `<div class="card evid"><b>${esc(t('e.h'))}</b>${blocks.join('')}
      <p class="small">${esc(t('e.autp'))}</p>
      <p class="note">${esc(t('e.caveat'))}</p>
      <p class="small muted">${esc(t('e.src'))} <a href="https://investortrust.id/financial/12493/gagal-panen-tak-perlu-risau-begini-cara-klaim-asuransi-untuk-pak-tani" target="_blank" rel="noopener">Investortrust, 2023</a></p></div>`;
  }

  function printField(f, rows) {
    const w = S.byKode[f.desa] || { nama: '–', kec: '' };
    const svgOf = (id) => { const e = $(id); const g = e && e.querySelector('svg'); return g ? g.outerHTML : ''; };
    const reasons = (f.why || []).map(reason);
    $('print').innerHTML = `<div class="pfield">
      <div class="phead"><div><h1>${esc(t('f.h', { id: f.id }))}</h1>
      <p>${esc(t('f.desa', { d: w.nama }))}${w.kec ? ', Kec. ' + esc(w.kec) : ''} · ${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}</p>
      <p>TailGuard Desa · ${esc(t('f.printed'))} ${esc(fmtDate(new Date()))}</p></div>${qrSvg(fieldUrl(f))}</div>
      <h2>${esc(t('f.facts'))}</h2>
      <table>${rows.map((r) => `<tr><th>${esc(r[0])}</th><td>${r[1]}</td></tr>`).join('')}</table>
      ${reasons.length ? `<h2>${esc(t('f.why'))}</h2><ul>${reasons.map((r) => `<li>${r.up ? '▲' : '▼'} ${esc(r.text)}</li>`).join('')}</ul>` : ''}
      ${evidenceCard(f)}
      <h2>${esc(t('f.chart1'))}</h2>${svgOf('c-vh')}
      <h2>${esc(t('f.chart2'))}</h2>${svgOf('c-nd')}
      <p class="small">${esc(t('f.printnote'))}</p></div>`;
    window.print();
  }

  function adviceHtml(f) {
    const tr = tier(f);
    if (!tr) return '';
    const items = (t('adv.' + tr) || []).slice();
    if (tr < 3 && f.hac !== null && f.hac > 0.5) items.push(t('adv.hac', { m: num(f.hac, 1) }));
    return `<div class="card advice"><b>${esc(t('adv.h'))}</b><ul class="why">${items.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="small muted">${esc(t('adv.src'))}</p></div>`;
  }

  async function renderField() {
    const box = $('f-body');
    const f = S.byId[S.field];
    if (!f) { box.innerHTML = `<p>${esc(t('f.none'))}</p>`; return; }
    const w = S.byKode[f.desa] || { nama: '–' };
    const out = f.out23 || 'null';
    const nck = checkedCount(f.id);
    const posTxt = f.pos === null ? '–' : `${num(f.pos * 100)}% (${esc(t('f.head'))} 0 → ${esc(t('f.tail'))} 100)`;
    const rows = [
      [t('f.o23'), `<b class="${out === 'healthy' ? '' : 'bad'}">${esc(t('out.' + out))}</b>`],
      [t('f.risk'), esc(prioText(f))],
      [t('f.p23'), esc(fmtDate(doyToDate(2023, f.plant23)))],
      [t('f.p22'), esc(fmtDate(doyToDate(2022, f.plant22)))],
      [t('f.p26'), esc(fmtDate(doyToDate(2026, f.plant26)))],
      [t('f.ratio'), f.ratio === null ? '–' : `${num(f.ratio * 100)}%`],
      [t('f.pos'), posTxt],
      [t('f.hac'), f.hac === null ? '–' : `${f.hac > 0 ? '+' : ''}${num(f.hac, 1)} m`],
      [t('f.dcan'), `${num(f.dcan)} m`],
      [t('f.elev'), `${num(f.elev, 1)} m`]
    ];
    const failedNow = out === 'failed' || out === 'never_planted';
    box.innerHTML = `<a href="#desa/${esc(f.desa)}" class="back">${esc(t('back'))}</a>
      <div class="fhead">
        <div><h1>${esc(t('f.h', { id: f.id }))}</h1>
          <p class="muted">${esc(t('f.desa', { d: w.nama }))}<span class="coord">${esc(coord(f))}</span></p></div>
      </div>
      <div class="ftop"><div>
      <dl class="strip">
        <div><dt>${esc(t('f.prio'))}</dt><dd>${esc(tier(f) ? t('v.tier' + tier(f)) : '–')}</dd></div>
        <div><dt>${esc(t('f.rankl'))}</dt><dd>${f.rank ? esc(num(f.rank)) + ' <small>/ ' + esc(num(N_MOD())) + '</small>' : '–'}</dd></div>
        <div><dt>${esc(t('f.o23'))}</dt><dd class="${failedNow ? 'bad' : ''}">${esc(t('out.' + out))}</dd></div>
      </dl>
      <div class="row"><button class="btn" id="f-chk" type="button">${esc(t('f.check'))}</button></div>
      <ul class="links">
        <li><a href="https://www.google.com/maps/dir/?api=1&destination=${f.lat},${f.lon}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6a2.5 2.5 0 0 1 0 5.5z" fill="currentColor"/></svg>${esc(t('f.l.nav'))}</a></li>
        <li><a id="f-wa" href="https://wa.me/?text=${encodeURIComponent(fieldMessage(f))}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('f.l.wa'))}</a></li>
        <li><button id="f-qr" type="button" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM18 18h3v3h-3z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>${esc(t('f.l.qr'))}</button></li>
        <li><button id="f-print" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 8V3h10v5M7 17H4v-7h16v7h-3M7 14h10v7H7z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>${esc(t('f.l.print'))}</button></li>
      </ul></div>${locator(f)}</div>
      <div id="f-qrbox" class="card qrbox" hidden></div>
      ${nck ? `<div class="card match"><b>${esc(t('m.h'))}</b>${S.checks.filter((c) => c.point_id === f.id).map((c) =>
        `<p>${esc(t('opt.m' + musimOf(c)))} · ${esc(t('m.farmer'))} <b>${esc(gaduOf(c) ? t('opt.' + gaduOf(c)) : t('na'))}</b> · ${esc(t('m.sat'))} <b>${esc(satLabel(f, c))}</b> ${matchBadge(c)}</p>`).join('')}</div>` : ''}
      <div class="grid2">
        <div class="card"><b>${esc(t('f.facts'))}</b><dl class="kv">${rows.slice(2).filter((r) => !/^(—|–|NaN.*| m)$/.test(String(r[1]).trim())).map((r) => `<dt>${esc(r[0])}</dt><dd>${r[1]}</dd>`).join('')}</dl>
          <div class="card"><b>${esc(t('f.why'))}</b>${(f.why || []).length ? '<ul class="why">' + f.why.map(reason).map((r) =>
          `<li class="${r.up ? 'up' : 'dn'}">${esc(r.text)}</li>`).join('') + '</ul>' : `<p class="muted">–</p>`}</div></div>
        <div>${evidenceCard(f)}</div>
      </div>
      ${adviceHtml(f)}
      <div class="card"><b>${esc(t('f.chart1'))}</b><p class="small muted">${esc(t('f.c1n'))}</p><div id="c-vh" class="chart"></div></div>
      <div class="card"><b>${esc(t('f.chart2'))}</b><p class="small muted">${esc(t('f.c2n'))}</p><div id="c-nd" class="chart"></div></div>
      <p class="src">Sentinel-1 RTC, Sentinel-2 L2A (ESA Copernicus)</p>`;
    $('f-chk').onclick = () => { location.hash = '#cek'; setTimeout(() => openForm(f.id), 0); };
    $('f-qr').onclick = () => {
      const qb = $('f-qrbox'); const open = qb.hidden;
      qb.hidden = !open; $('f-qr').setAttribute('aria-expanded', String(open));
      if (open) qb.innerHTML = `${qrSvg(fieldUrl(f))}<p class="small">${esc(t('f.qrnote'))}</p><p class="small muted">${esc(fieldUrl(f))}</p>`;
    };
    $('f-print').onclick = () => printField(f, rows);
    const s = await seriesFor(f);
    const months = t('f.mo');
    const vhS = [
      { label: t('f.y22'), color: '#6b7a8f', points: byYear(s.old.vh, 2022) },
      { label: t('f.y23'), color: '#b3261e', points: byYear(s.old.vh, 2023) },
      { label: t('f.y26'), color: '#2b6cff', dash: '5 3', points: byYear(s.now.vh, 2026) }];
    const ndS = [
      { label: t('f.y22'), color: '#6b7a8f', points: byYear(s.old.ndvi, 2022) },
      { label: t('f.y23'), color: '#b3261e', points: byYear(s.old.ndvi, 2023) },
      { label: t('f.y26'), color: '#2b6cff', dash: '5 3', points: byYear(s.now.ndvi, 2026) }];
    // The official 2023 gadu schedule (golongan I from 1 June, II from 16 June)
    // next to the planting the radar actually saw.
    const plantMarks = [{ x: f.plant22, color: '#6b7a8f', label: t('f.p22') }, { x: f.plant23, color: '#b3261e', label: t('f.p23') }];
    const marks = [{ x: GOL23[0], color: '#a08020', label: t('f.gol1'), group: t('f.golg') }, { x: GOL23[1], color: '#a08020', label: t('f.gol2'), group: t('f.golg') },
      { x: f.plant22, color: '#6b7a8f', label: t('f.p22') }, { x: f.plant23, color: '#b3261e', label: t('f.p23') }];
    const band = [182, 334, ''];
    if (!MiniChart.draw($('c-vh'), { series: vhS, marks: plantMarks, months, yLabel: 'VH dB' })) $('c-vh').textContent = t('f.noseries');
    if (!MiniChart.draw($('c-nd'), { series: ndS, marks, months, yLabel: 'NDVI', yMin: 0, yMax: 0.9, band })) $('c-nd').textContent = t('f.noseries');
  }

  /* ================================================================ CHECKS */
  const OPTS = {
    kondisi_sekarang: ['tanam', 'belum_tanam', 'bera', 'palawija', 'lainnya'],
    gadu_2023: ['panen_normal', 'puso', 'tidak_tanam', 'palawija', 'tidak_tahu'],
    musim: ['2026', '2023'],
    sumber_air: ['irigasi', 'pompa', 'sumur', 'tadah_hujan', 'campuran', 'tidak_tahu'],
    keyakinan: ['tinggi', 'sedang', 'rendah'],
    cara: ['dikunjungi', 'peta_kelompok', 'telepon']
  };
  /* Stored record. The farmer's answer about a dry season goes in gadu_2023
     or gadu_2026, and musim says which season was asked about. Records made
     before musim existed asked about 2023 only, so a record without musim is
     read as 2023. New columns are added at the end so old CSV readers still
     work. */
  const COLS = ['record_id', 'point_id', 'desa', 'lat', 'lon', 'gps_lat', 'gps_lon', 'gps_acc_m', 'kondisi_sekarang',
    'gadu_2023', 'sumber_air', 'golongan', 'keyakinan', 'cara', 'catatan', 'ada_foto', 'waktu_iso', 'pengamat', 'musim', 'gadu_2026', 'tindakan',
    'setuju_publik'];
  const SAFE_PHOTO = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/;
  const CUR_MUSIM = '2026';   // the latest dry season, the default for a new record
  const musimOf = (c) => (c.musim === '2026' || c.musim === '2023') ? c.musim : '2023';
  const gaduOf = (c) => (musimOf(c) === '2026' ? c.gadu_2026 : c.gadu_2023) || '';

  // Compare what the farmer/P3A said about gadu 2023 with the satellite label.
  // Two classes, as in the pre-registration: problem (failed or not planted) vs harvested.
  const PROB_OF = { panen_normal: false, puso: true, tidak_tanam: true };
  function matchOf(c) {
    const f = S.byId[c.point_id];
    const want = PROB_OF[gaduOf(c)];
    if (!f || want === undefined) return null;
    if (musimOf(c) === '2026') {
      // 2026 satellite label, failed (1) or not (0), only where it exists.
      if (f.fail26 !== 0 && f.fail26 !== 1) return null;
      return want === (f.fail26 === 1);
    }
    if (!f.out23) return null;
    return want === (f.out23 !== 'healthy');
  }
  function satLabel(f, c) {
    if (musimOf(c) === '2026') return f.fail26 === 1 ? t('out.failed') : (f.fail26 === 0 ? t('out.healthy') : t('out.null'));
    return t('out.' + (f.out23 || 'null'));
  }
  function matchBadge(c) {
    const m = matchOf(c);
    return m === null ? `<span class="mb na">${esc(t('m.na'))}</span>`
      : `<span class="mb ${m ? 'y' : 'n'}">${esc(t(m ? 'm.yes' : 'm.no'))}</span>`;
  }

  function radios(name, label, val, field) {
    return `<fieldset><legend>${esc(label)}</legend>${OPTS[name].map((o) =>
      `<label class="opt"><input type="radio" name="${field || name}" value="${o}" ${val === o ? 'checked' : ''}> ${esc(t('opt.' + (name === 'musim' ? 'm' : '') + o))}</label>`).join('')}</fieldset>`;
  }

  function nearestField(lat, lon) {
    let best = null, bd = 1e9;
    S.fields.forEach((f) => {
      const d = Math.hypot((f.lat - lat) * 111000, (f.lon - lon) * 111000 * Math.cos(lat * Math.PI / 180));
      if (d < bd) { bd = d; best = f; }
    });
    return bd < 60 ? best : null;
  }

  function openForm(pointId, existing) {
    const form = $('c-form');
    const f = pointId ? S.byId[pointId] : null;
    /* Opened from "Sawah saya": start at that field's satellite cell. */
    let at = null;
    try { at = JSON.parse(sessionStorage.getItem('tgd-check-at') || 'null'); sessionStorage.removeItem('tgd-check-at'); } catch (e) { at = null; }
    const r = existing || {
      record_id: 'R' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      point_id: f ? f.id : (at ? (at.point || 'SAWAH-SAYA') : ''), desa: f ? f.desa : ((at && at.desa) || S.desa || ''),
      lat: f ? f.lat : (at ? at.lat : ''), lon: f ? f.lon : (at ? at.lon : ''),
      gps_lat: '', gps_lon: '', gps_acc_m: '', cara: 'dikunjungi', keyakinan: 'sedang', musim: CUR_MUSIM,
      pengamat: (localStorage.getItem('tgd-who') || '')
    };
    form.hidden = false;
    form.innerHTML = `<h2>${esc(t('chk.for'))} <input name="point_id" value="${esc(r.point_id)}" placeholder="P0001 / BARU-1" size="10" aria-label="${esc(t('chk.for'))}"></h2>
      <p class="row"><button class="btn ghost" type="button" id="c-gps">${esc(t('chk.gps'))}</button> <span id="c-gpsv" class="small">${r.gps_acc_m ? esc(t('chk.gpsok', { m: r.gps_acc_m })) : ''}</span></p>
      ${radios('musim', t('chk.musim'), musimOf(r))}
      ${radios('gadu_2023', t('chk.hasil'), gaduOf(r), 'hasil')}
      ${radios('sumber_air', t('chk.water'), r.sumber_air)}
      ${radios('kondisi_sekarang', t('chk.now'), r.kondisi_sekarang)}
      ${radios('keyakinan', t('chk.conf'), r.keyakinan)}
      ${radios('cara', t('chk.how'), r.cara)}
      <label>${esc(t('chk.gol'))}<input name="golongan" value="${esc(r.golongan || '')}"></label>
      <label>${esc(t('chk.note'))}<textarea name="catatan" rows="2">${esc(r.catatan || '')}</textarea></label>
      <label>${esc(t('chk.act'))}<textarea name="tindakan" rows="2">${esc(r.tindakan || '')}</textarea></label>
      <label>${esc(t('chk.photo'))}<input name="photo" type="file" accept="image/*" capture="environment"></label>
      ${r.photo && SAFE_PHOTO.test(r.photo) ? `<img class="thumb" src="${esc(r.photo)}" alt="">` : ''}
      <label>${esc(t('chk.who'))}<input name="pengamat" value="${esc(r.pengamat || '')}" maxlength="6"></label>
      <fieldset class="consent"><legend>${esc(t('chk.pubH'))}</legend>
        <label class="opt"><input type="checkbox" name="setuju_publik" value="ya"${r.setuju_publik === 'ya' ? ' checked' : ''}> ${esc(t('chk.pub'))}</label>
        <p class="small muted">${esc(t('chk.pubHint'))}</p></fieldset>
      <p class="row"><button class="btn" type="submit">${esc(t('chk.save'))}</button>
      <button class="btn ghost" type="button" id="c-cancel">${esc(t('chk.cancel'))}</button></p>`;
    let photo = r.photo || null;
    form.photo.onchange = () => {
      const file = form.photo.files[0]; if (!file) return;
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 900 / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        photo = c.toDataURL('image/jpeg', 0.7);
        URL.revokeObjectURL(img.src);
      };
      img.src = URL.createObjectURL(file);
    };
    $('c-gps').onclick = () => {
      if (!navigator.geolocation) { $('c-gpsv').textContent = t('chk.gpsno'); return; }
      navigator.geolocation.getCurrentPosition((p) => {
        r.gps_lat = p.coords.latitude.toFixed(6); r.gps_lon = p.coords.longitude.toFixed(6);
        r.gps_acc_m = Math.round(p.coords.accuracy);
        $('c-gpsv').textContent = t('chk.gpsok', { m: r.gps_acc_m });
        if (!form.point_id.value) {
          const nf = nearestField(p.coords.latitude, p.coords.longitude);
          if (nf) form.point_id.value = nf.id;
        }
      }, () => { $('c-gpsv').textContent = t('chk.gpsno'); }, { enableHighAccuracy: true, timeout: 20000 });
    };
    $('c-cancel').onclick = () => { form.hidden = true; };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(form);
      const pid = String(fd.get('point_id') || '').trim();
      const pf = S.byId[pid];
      const rec = Object.assign({}, r, {
        point_id: pid, desa: pf ? pf.desa : r.desa, lat: pf ? pf.lat : (r.lat || r.gps_lat), lon: pf ? pf.lon : (r.lon || r.gps_lon),
        kondisi_sekarang: fd.get('kondisi_sekarang') || '',
        sumber_air: fd.get('sumber_air') || '', golongan: fd.get('golongan') || '', keyakinan: fd.get('keyakinan') || '',
        cara: fd.get('cara') || '', catatan: String(fd.get('catatan') || '').replace(/[\r\n]+/g, ' '),
        tindakan: String(fd.get('tindakan') || '').replace(/[\r\n]+/g, ' '),
        pengamat: fd.get('pengamat') || '', photo, ada_foto: photo ? 'ya' : 'tidak',
        setuju_publik: fd.get('setuju_publik') === 'ya' ? 'ya' : 'tidak',
        waktu_iso: r.waktu_iso || new Date().toISOString()
      });
      // The answer goes to the column of the season asked about. The other
      // season's answer, if an older record had one, is kept as it was.
      rec.musim = fd.get('musim') === '2023' ? '2023' : '2026';
      if (rec.musim === '2023') rec.gadu_2023 = fd.get('hasil') || ''; else rec.gadu_2026 = fd.get('hasil') || '';
      try { localStorage.setItem('tgd-who', rec.pengamat); } catch (err) { /* */ }
      await Checks.put(rec);
      S.checks = await Checks.all();
      form.hidden = true;
      renderChecks();
    };
    form.scrollIntoView({ behavior: 'smooth' });
  }

  function renderChecks() {
    const list = $('c-list');
    if (!S.checks.length) { list.innerHTML = `<div class="empty"><p>${esc(t("chk.empty"))}</p><ol class="steps"><li>${esc(t('chk.s1'))}</li><li>${esc(t('chk.s2'))}</li><li>${esc(t('chk.s3'))}</li></ol></div>`; return; }
    const comp = S.checks.map(matchOf).filter((m) => m !== null);
    list.innerHTML = `<p class="small">${esc(t('chk.count', { n: S.checks.length }))}</p>
      ${comp.length ? `<p class="card note">${esc(t('m.tally', { a: comp.filter(Boolean).length, b: comp.length }))}</p>` : ''}` + S.checks.map((c) => `
      <div class="rec">
        ${c.photo && SAFE_PHOTO.test(c.photo) ? `<img class="thumb" src="${esc(c.photo)}" alt="">` : ''}
        <div class="ri"><b>${esc(c.point_id || t('na'))}</b> ${matchBadge(c)} <span class="muted small">${esc(fmtIso(c.waktu_iso))}${c.pengamat ? ' · ' + esc(c.pengamat) : ''}</span>${c.setuju_publik === 'ya' ? ` <span class="tag">${esc(t('chk.pubTag'))}</span>` : ''}<br>
        ${esc(t('opt.m' + musimOf(c)))} <b>${esc(gaduOf(c) ? t('opt.' + gaduOf(c)) : t('na'))}</b>${c.sumber_air ? ' · ' + esc(t('opt.' + c.sumber_air)) : ''}${c.keyakinan ? ' · ' + esc(t('opt.' + c.keyakinan)) : ''}
        ${c.catatan ? `<br><span class="small">${esc(c.catatan)}</span>` : ''}
        ${c.tindakan ? `<br><span class="small">${esc(t('chk.act'))} · ${esc(c.tindakan)}</span>` : ''}</div>
        <div class="col"><button class="btn ghost sm" data-edit="${esc(c.record_id)}" type="button">✎</button>
        <button class="btn ghost sm" data-del="${esc(c.record_id)}" type="button" aria-label="${esc(t('chk.del'))}">✕</button></div>
      </div>`).join('');
  }

  function csvCell(v) {
    const s = String(v === null || v === undefined ? '' : v);
    return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function download(name, text, type) {
    const out = $('c-out');
    out.hidden = false; out.value = text;
    try {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type }));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
    } catch (e) { /* the textarea above still holds the text */ }
  }

  /* A check made before the consent tick existed was not agreed to, so it is
     exported as tidak. Only ya may go into the open ground-truth data. */
  const colVal = (c, k) => (k === 'setuju_publik' ? (c[k] === 'ya' ? 'ya' : 'tidak') : c[k]);
  function exportCsv() {
    const text = [COLS.join(',')].concat(S.checks.map((c) => COLS.map((k) => csvCell(colVal(c, k))).join(','))).join('\n') + '\n';
    download('cek_lapangan_' + new Date().toISOString().slice(0, 10) + '.csv', text, 'text/csv');
  }
  function exportGeo() {
    /* A record without a position has no geometry, never the point 0, 0. */
    const at = (c) => [c.gps_lon || c.lon, c.gps_lat || c.lat].map((x) => (x === '' || x == null ? NaN : Number(x)));
    const fc = { type: 'FeatureCollection', features: S.checks.map((c) => ({
      type: 'Feature',
      geometry: at(c).every(isFinite) ? { type: 'Point', coordinates: at(c) } : null,
      properties: Object.fromEntries(COLS.map((k) => [k, colVal(c, k)]))
    })) };
    download('cek_lapangan_' + new Date().toISOString().slice(0, 10) + '.geojson', JSON.stringify(fc, null, 1), 'application/geo+json');
  }

  /* Excel on an Indonesian computer saves a CSV with semicolons. */
  function parseCsv(text) {
    const sep = text.split(/[\r\n]/, 1)[0].indexOf(',') >= 0 ? ',' : ';', rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c !== ''));
  }
  async function importCsv(file) {
    const rows = parseCsv((await file.text()).replace(/^\uFEFF/, ''));
    const head = (rows.shift() || []).map((h) => String(h).trim()), has = (k) => head.indexOf(k) >= 0;
    const say = (s) => { const m = $('c-msg'); m.hidden = false; m.textContent = s; };
    if (!has('record_id') || !has('waktu_iso') || !(has('gadu_2023') || has('gadu_2026'))) { say(t('chk.impbad')); return; }
    const known = new Set(S.checks.map((c) => c.record_id));
    let n = 0, m = 0, k = 0;
    for (const r of rows) {
      /* Only the known columns are kept, as text. A photo is kept only as an
         inline JPEG or PNG picture, so an imported file cannot carry a link
         or script into the page. */
      const rec = {}; head.forEach((h, i) => { if (COLS.indexOf(h) >= 0 && r[i] != null) rec[h] = /^(gps_)?(lat|lon)$/.test(h) ? String(r[i]).replace(',', '.') : String(r[i]); });
      /* A cut or joined row does not fit the header. It is skipped, not guessed. */
      if (r.length !== head.length || !rec.record_id || !/^\d{4}-\d\d-\d\dT/.test(rec.waktu_iso) || isNaN(new Date(rec.waktu_iso))) { k++; continue; }
      const ph = head.indexOf('photo');
      if (ph >= 0 && SAFE_PHOTO.test(String(r[ph] || ''))) rec.photo = String(r[ph]);
      if (known.has(rec.record_id)) m++; else { n++; known.add(rec.record_id); }
      await Checks.put(rec);
    }
    S.checks = await Checks.all();
    renderChecks();
    say(t('chk.impok', { n, m, k }));
  }

  /* ================================================================ ABOUT */
  function renderAbout() {
    const m = S.meta;
    const id = I18N.lang !== 'en';
    $('about').innerHTML = `<h1>${esc(t('a.h'))}</h1>
      <p class="row"><a class="btn ghost" href="../#evidence">${esc(t('a.evid'))}</a> <a class="btn ghost" href="#beranda">${esc(t('a.back'))}</a></p>
      <div class="card"><b>${esc(t('a.sawahH'))}</b><p>${esc(t('a.sawahP'))}</p></div>
      ${id ? `
      <h2>Apa yang dihitung</h2>
      <ol>
        <li>Tanggal tanam dihitung dari radar Sentinel-1 (VH). Sawah yang digenangi untuk tanam pindah membuat sinyal turun tajam. Radar menembus awan, jadi bekerja di musim hujan.</li>
        <li>Gagal atau tidak dilihat dari Sentinel-2 (NDVI), yaitu puncak kehijauan musim kemarau 2023 dibandingkan 2022 di petak yang sama.</li>
        <li>Risiko dihitung dengan regresi logistik dengan 6 masukan (tanggal tanam, posisi di saluran, jarak ke saluran, ketinggian, tinggi dari saluran, bagian hulu yang tanam lebih dulu), semua diukur sampai 31 Agustus 2023, sebelum panen gadu. Tanggal tanam juga butuh tanaman tumbuh lagi setelah genangan, yang untuk sawah tanam akhir baru terlihat di bulan September. Tetapi 74% sawah yang gagal sudah mencapai puncak hijaunya pada tanggal itu, jadi untuk banyak petak ini lebih mirip konfirmasi daripada peringatan dini.</li>
      </ol>
      <h2>Akurasi dan keterbatasan</h2>
      <ul>
        <li>Diuji dengan validasi silang spasial (blok 2 km, 5 lipatan) menghasilkan AUC 0,915 pada 925 petak, 33 gagal.</li>
        <li>Model yang hanya diberi koordinat mencapai 0,931. Mengurutkan sawah menurut ketinggian tanah tanpa model mencapai 0,925. Jadi model tidak lebih akurat dari lokasi di kotak ini. Nilainya hanya alasannya yang bisa dijelaskan ke PPL.</li>
        <li>Temuan utamanya, kegagalan 2023 terjadi di tanah tinggi dekat hulu saluran, bukan di hilir seperti yang biasanya diyakini.</li>
        <li>Pola ini tidak berlaku di 40 wilayah sekitar yang kami uji (AUC 0,55 sampai 0,58, hampir acak). Pola ini lokal untuk kotak dan musim ini. Uji di 10 wilayah Jawa memakai model lain yang dilatih dari citra satelit (lihat Beranda). Cek mata pada 55 potongan citra cocok dengan label satelit 67% kali (kappa 0,34), jadi labelnya masih berisik. Belum ada cek lapangan. Langkah berikutnya, bila memungkinkan, adalah cek lapangan di Tasikmalaya dan pemeriksaan mutu label oleh 3 penilai buta (alat <a href="nilai/">Nilai</a>).</li>
      </ul>
      <h2>Data</h2>` : `
      <h2>What is computed</h2>
      <ol>
        <li>Planting date comes from Sentinel-1 radar (VH). A paddy flooded for transplanting makes the signal drop sharply. Radar sees through cloud, so it works in the wet season.</li>
        <li>Failed or not comes from Sentinel-2 (NDVI), comparing the 2023 dry-season greenness peak with 2022 on the same field.</li>
        <li>Risk comes from logistic regression on 6 inputs (planting date, canal position, distance to canal, elevation, height above canal, share of upstream fields planted earlier), all measured by 31 August 2023, before the gadu harvest. The planting date also needs the crop to regrow after the flooding dip, which for late-planted fields is only visible in September. But 74% of failed fields had already reached their greenness peak by that date, so for many fields this is closer to a confirmation than an early warning.</li>
      </ol>
      <h2>Accuracy and limitations</h2>
      <ul>
        <li>Spatial cross-validation (2 km blocks, 5 folds) gives AUC 0.915 on 925 fields, 33 failed.</li>
        <li>A model given only map coordinates scores 0.931. Sorting fields by ground height, with no model, scores 0.925. So the model is not more accurate than location in this box. Its only added value is reasons a PPL can understand.</li>
        <li>The main finding is that 2023 failures were on high ground near the canal head, not at the tail as commonly believed.</li>
        <li>This pattern did not hold in 40 nearby areas we tested (AUC 0.55 to 0.58, close to random). It is local to this box and this season. The test in 10 Java regions uses a different model trained on satellite imagery (see Home). An eye-check of 55 image chips agreed with the satellite labels 67% of the time (kappa 0.34), so the labels are noisy. No field checks have been done yet. The next steps, if possible, are field checks in Tasikmalaya and a label-quality check by 3 blinded raters (<a href="nilai/">Nilai</a> tool).</li>
      </ul>
      <h2>Data</h2>`}
      <ul>${(id ? m.sources : ['Sentinel-1 RTC and Sentinel-2 L2A (ESA Copernicus, via Microsoft Planetary Computer)', 'Copernicus DEM GLO-30 (ESA)', 'Canals from OpenStreetMap contributors (ODbL)', 'Village boundaries and codes from cahyadsn/wilayah_boundaries (MIT), Kepmendagri 300.2.2-2430/2025']).map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      <h2>${esc(t('d.h'))}</h2>
      <p>${esc(t('d.p'))}</p>
      <p class="row"><button class="btn ghost" id="a-csv" type="button">${esc(t('d.csv'))}</button>
        <button class="btn ghost" id="a-geo" type="button">${esc(t('d.geo'))}</button></p>
      <details><summary>${esc(t('d.dict'))}</summary><table class="kv">${DICT.map((r) =>
        `<tr><th>${esc(r[0])}</th><td>${esc(id ? r[1] : r[2])}</td></tr>`).join('')}</table></details>
      <h2>${esc(t('r.h'))}</h2>
      <p>${esc(t('r.p'))}</p>
      <ul>${(id ? ROADMAP_ID : ROADMAP_EN).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="small muted">Sentinel-1 ${esc(fmtIso(m.data_dates.sentinel1_last_2026))} · Sentinel-2 ${esc(fmtIso(m.data_dates.sentinel2_last_2026))} · build ${esc(fmtIso(m.built_utc))}</p>
      <p><a href="../">${esc(id ? 'Situs TailGuard (peta Jawa dan kajian Indramayu)' : 'TailGuard site (Java map and Indramayu study)')}</a> · <a href="../#evidence">${esc(t('a.evid'))}</a> · <a href="nilai/">${esc(id ? 'Alat penilaian buta (demo)' : 'Blinded rating tool (demo)')}</a></p>`;
    $('a-csv').onclick = () => {
      const cols = DICT.map((r) => r[0]);
      const text = [cols.join(',')].concat(S.fields.map((f) => cols.map((k) => csvCell(f[k])).join(','))).join('\n') + '\n';
      saveFile('tailguard_fields.csv', text, 'text/csv');
    };
    $('a-geo').onclick = () => {
      const fc = { type: 'FeatureCollection', features: S.fields.map((f) => ({ type: 'Feature',
        geometry: { type: 'Point', coordinates: [f.lon, f.lat] },
        properties: Object.fromEntries(DICT.map((r) => [r[0], f[r[0]]]).filter((kv) => kv[0] !== 'lon' && kv[0] !== 'lat')) })) };
      saveFile('tailguard_fields.geojson', JSON.stringify(fc), 'application/geo+json');
    };
  }

  function saveFile(name, text, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
  }

  // Column dictionary for the open data download: [key, Bahasa, English].
  const DICT = [
    ['id', 'Kode petak contoh', 'Sampled field ID'],
    ['lon', 'Bujur (WGS84)', 'Longitude (WGS84)'], ['lat', 'Lintang (WGS84)', 'Latitude (WGS84)'],
    ['desa', 'Kode desa Kemendagri', 'Kemendagri village code'],
    ['risk', 'Peluang gagal dari model 2023 (0–1), hanya 925 petak yang dinilai', 'Failure probability from the 2023 model (0–1), only the 925 modelled fields'],
    ['rank', 'Peringkat risiko dari 925 (1 = paling berisiko)', 'Risk rank out of 925 (1 = highest)'],
    ['risk26', 'Skor model 2023 untuk musim 2026', '2023 model score for the 2026 season'],
    ['pos', 'Posisi di saluran: 0 hulu, 1 hilir', 'Canal position: 0 head, 1 tail'],
    ['hac', 'Tinggi tanah dari saluran terdekat (m), dari DEM 30 m', 'Height above nearest supply canal (m), from 30 m DEM'],
    ['dcan', 'Jarak ke saluran terdekat (m)', 'Distance to nearest canal (m)'],
    ['elev', 'Ketinggian tanah (m)', 'Ground elevation (m)'],
    ['main', '1 bila dalam 5 km dari jaringan saluran utama', '1 if within 5 km of the main supply network'],
    ['plant22', 'Hari tanam 2022 dari radar (hari ke-n dalam tahun)', '2022 transplanting day of year, from radar'],
    ['plant23', 'Hari tanam 2023 dari radar', '2023 transplanting day of year, from radar'],
    ['plant26', 'Hari tanam 2026 dari radar', '2026 transplanting day of year, from radar'],
    ['out23', 'Hasil gadu 2023: healthy, failed, never_planted', '2023 gadu outcome: healthy, failed, never_planted'],
    ['fail26', 'Gagal 2026 (1) atau tidak (0)', 'Failed in 2026 (1) or not (0)'],
    ['pk22', 'Puncak NDVI Jul–Nov 2022', 'Peak NDVI Jul–Nov 2022'], ['pk23', 'Puncak NDVI Jul–Nov 2023', 'Peak NDVI Jul–Nov 2023'],
    ['pk25', 'Puncak NDVI Jul–Nov 2025', 'Peak NDVI Jul–Nov 2025'], ['pk26', 'Puncak NDVI Jul–Nov 2026', 'Peak NDVI Jul–Nov 2026'],
    ['ratio', 'Puncak 2023 dibagi puncak 2022', '2023 peak divided by 2022 peak'],
    ['ratio26', 'Puncak 2026 dibagi puncak 2025', '2026 peak divided by 2025 peak'],
    ['up', 'Bagian petak hulu yang tanam minimal 7 hari lebih dulu', 'Share of upstream fields planted at least 7 days earlier']
  ];

  // Muba's full platform plan, kept as a roadmap rather than built, because
  // none of it can be tested against field data before the competition.
  const ROADMAP_ID = [
    'Memperluas ke skema irigasi lain dan menguji ulang aturan "tanah di atas saluran" di sana.',
    'Peringatan dini lewat bot WhatsApp untuk P3A sebelum musim gadu.',
    'Deteksi jenis tanaman dan tahap tumbuh untuk semua petak, bukan hanya padi sawah.',
    'Perkiraan hasil panen per petak, setelah ada data ubinan untuk mengujinya.',
    'Paket bukti asuransi yang dikirim langsung ke Jasindo, setelah diuji bersama petugas.'
  ];
  const ROADMAP_EN = [
    'Extend to other irrigation schemes and retest the "land above the canal" rule there.',
    'Early warnings to P3A leaders over a WhatsApp bot before the gadu season.',
    'Crop type and growth stage for every field, not only paddy rice.',
    'Per-field yield estimates, once crop-cut (ubinan) data exists to test them.',
    'An insurance evidence pack sent straight to Jasindo, after testing with officers.'
  ];

  /* ================================================================ WIRE */
  function wire() {
    const pick = (l) => { if (I18N.lang === l) return; setLang(l); langButtons(); setCredits(); route(); };
    $('lang-en').onclick = () => pick('en');
    $('lang-id').onclick = () => pick('id');
    $('q').oninput = (e) => search(e.target.value);
    document.addEventListener('click', (e) => {
      // Offline the main site is not cached. My field then opens the local copy here.
      const off = e.target.closest('a[data-off]');
      if (off && navigator.onLine === false) { e.preventDefault(); location.hash = off.dataset.off; return; }
      const so = e.target.closest('[data-sort]'); if (so) { S.sort = so.dataset.sort; renderSort(); search($('q').value); return; }
      const cu = e.target.closest('[data-cut]');
      if (cu) {
        setCut(cu.dataset.cut);
        if (!$('v-desa').hidden && S.vrec && S.vrec.kode === S.desa) renderVillage(villageRow(S.desa), S.vrec);
        if (!$('v-beranda').hidden) { renderRankBody(); search($('q').value); }
        return;
      }
      const ck = e.target.closest('[data-chk]'); if (ck && S.vrec) { checkAt(S.vrec, Number(ck.dataset.chk)); return; }
      const k = e.target.closest('[data-kode]'); if (k) { openDesa(k.dataset.kode); return; }
      const f = e.target.closest('[data-field]'); if (f) { openField(f.dataset.field); return; }
      const sb = e.target.closest('[data-sub]'); if (sb) { setSub(sb.dataset.sub); return; }
      const ed = e.target.closest('[data-edit]');
      if (ed) { const r = S.checks.find((c) => c.record_id === ed.dataset.edit); if (r) openForm(r.point_id, r); return; }
      const dl = e.target.closest('[data-del]');
      if (dl) {
        if (dl.dataset.armed) { Checks.del(dl.dataset.del).then(async () => { S.checks = await Checks.all(); renderChecks(); }); }
        else { dl.dataset.armed = '1'; dl.textContent = t('chk.delq'); setTimeout(() => { if (dl.isConnected) { delete dl.dataset.armed; dl.textContent = '✕'; } }, 3000); }
      }
    });
    $('c-new').onclick = () => { openForm(null); setTimeout(() => $('c-gps') && $('c-gps').click(), 50); };
    $('c-csv').onclick = exportCsv;
    $('c-geo').onclick = exportGeo;
    $('c-imp').onchange = (e) => { if (e.target.files[0]) importCsv(e.target.files[0]); e.target.value = ''; };
    window.addEventListener('hashchange', route);
    const net = () => { $('net').hidden = navigator.onLine; $('net').textContent = t('net.off'); };
    window.addEventListener('online', net); window.addEventListener('offline', net); net();
  }

  function setCredits() {
    const live = (S.oni && S.oni.latest) || Object.values(S.bmkg).some((b) => b && b.response);
    $('credits').textContent = t('cred') + (live ? t('cred.live') : '');
  }

  function langButtons() {
    $('lang-en').setAttribute('aria-pressed', String(I18N.lang === 'en'));
    $('lang-id').setAttribute('aria-pressed', String(I18N.lang !== 'en'));
    $('lang-en').closest('.langs').setAttribute('aria-label', t('lang.label'));
  }

  /* Shared with plan.js (visit plan and weekly report), so the numbers and
     words are formatted the same way on every view. */
  window.DesaApp = {
    esc, num, x100, n100, pct, fmtIso, fmtDate, cutLabel, wantCut, setCut, cutSeg, curCut, fileCut, levelOf,
    villageRow, placeDir, gmaps, ll, csvCell, saveFile, RC, lvlLang, musimOf, gaduOf,
    openDesa: (k) => openDesa(k),
    pilotName: (kode) => (S.byKode[kode] ? S.byKode[kode].nama : ''),
    fieldOf: (id) => S.byId[id] || null,
    /* For wa.js: the BMKG file of a pilot village (null when there is none),
       its days as the Cuaca BMKG tab shows them, and the El Nino file. */
    bmkg: (kode) => loadBmkg(kode).then(() => S.bmkg[kode] || null),
    wxDays: (doc) => wxSummary(bmkgSteps(doc.response)),
    oni: () => S.oni,
  };

  async function start() {
    setLang(I18N.lang);
    langButtons();
    setCredits();
    try {
      await load();
    } catch (e) {
      $('boot').textContent = (I18N.lang === 'en' ? 'The data could not load. ' : 'Data tidak dapat dimuat. ') + e.message;
      return;
    }
    $('boot').hidden = true;
    wire();
    route();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(() => { /* offline cache is optional */ });
    }
  }

  start();
})();
