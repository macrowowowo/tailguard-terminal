/* TailGuard Scheme Terminal
 *
 * Reads only the files written by src/export_web.py. Any value the pipeline has
 * not produced is rendered as a dash with a tooltip explaining why, never as a
 * placeholder number.
 */
'use strict';

const S = {            // application state
  manifest: null, fields: null, canals: null, head: null, aoi: null,
  series: {}, model: null, evidence: null, network: null,
  mode: 'position', selected: null, filter: null, map: null, charts: {}, props: [],
  context: null, area: null, selecting: false, showFires: false, season: '2023',
};

const $ = (id) => document.getElementById(id);
const RISK_COLORS = ['#1f6f54', '#35997a', '#ffb000', '#f0701e', '#ff5a5f'];
// Risk is encoded twice, in hue and in marker size, so the scale survives any
// colour vision. Amber is intrinsically lighter than red, so lightness alone
// could never carry an ordered scale through this hue range.
const RISK_SIZES = [0.72, 0.86, 1.0, 1.22, 1.5];
const REDUCED_MOTION = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;
const MOTION_MS = REDUCED_MOTION ? 0 : 800;
// Was #434a54, which measured 2.06 to 1 against the panel. It names a
// category in the legend and on the map, so it has to clear 3 to 1.
const GREY = '#6b7482';
// Keyboard characters only. A confidence interval is written the standard
// way, low value then comma then high value, and a range reads as "a to b".
// The long dash is kept for one job only, marking a value that does not exist.
const DASH = '&ndash;';   // missing value. The text rule allows no em dash
const CI_SEP = ', ';
const RANGE_SEP = ' to ';

/* ------------------------------------------------------------- utilities */
const isNum = (v) => typeof v === 'number' && isFinite(v);
const fmt = (v, d = 2) => (isNum(v) ? v.toFixed(d) : null);

/* Readable names for the Indramayu model's inputs (EN and ID). */
const FEAT_LABEL = {
  en: { planting_doy_2023: 'Planting date 2023 (radar)', head_tail_position: 'Position along canal, head to tail', distance_to_canal_m: 'Distance to canal (m)',
    elevation_m: 'Ground height (m)', height_above_canal_m: 'Height above canal (m)', upstream_early_share: 'Share of upstream fields planted earlier' },
  id: { planting_doy_2023: 'Tanggal tanam 2023 (radar)', head_tail_position: 'Posisi di saluran, hulu ke hilir', distance_to_canal_m: 'Jarak ke saluran (m)',
    elevation_m: 'Ketinggian tanah (m)', height_above_canal_m: 'Tinggi di atas saluran (m)', upstream_early_share: 'Bagian petak hulu yang tanam lebih dulu' },
};
/* A model name such as 'elevation_m only' with its feature names made readable. */
function modelLabel(m) {
  return String(m).replace(/[a-z0-9]+(_[a-z0-9]+)+/g, (k) => featLabel(k));
}
function featLabel(k) {
  const L = (typeof LANG !== 'undefined' && FEAT_LABEL[LANG]) ? FEAT_LABEL[LANG] : FEAT_LABEL.en;
  return L[k] || FEAT_LABEL.en[k] || k;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/** Render a value, or a dash carrying the reason it is absent. */
function cell(value, reason) {
  if (value === null || value === undefined || value === '') {
    return '<span class="missing" title="' + esc(reason || 'not computed yet') + '">' + DASH + '</span>';
  }
  return esc(String(value));
}

/** Availability reason recorded by the exporter. */
function why(key) {
  const a = S.manifest && S.manifest.available ? S.manifest.available[key] : null;
  return typeof a === 'string' ? a : 'not computed yet';
}

function emptyState(tag, text) {
  return '<div class="empty"><span class="tag">' + esc(tag) + '</span><p>' + esc(text) + '</p></div>';
}

async function getJSON(path) {
  try {
    const r = await fetch(path, { cache: 'no-store' });
    if (!r.ok) return null;
    return await r.json();
  } catch (e) {
    return null;
  }
}

/* ------------------------------------------------------------------ load */
async function load() {
  const [manifest, fields, canals, head, aoi, series, model, evidence, network, context] =
    await Promise.all([
      getJSON('data/manifest.json'), getJSON('data/fields.geojson'),
      getJSON('data/canals.geojson'), getJSON('data/canal_head.geojson'),
      getJSON('data/aoi.geojson'), getJSON('data/series.json'),
      getJSON('data/model.json'), getJSON('data/evidence.json'),
      getJSON('data/canal_network.json'), getJSON('data/context.json'),
    ]);
  Object.assign(S, { manifest, fields, canals, head, aoi, model, evidence, network, context });
  S.series = series || {};
  if (!manifest || !fields) {
    /* Only the pilot panels say so. The Java-wide tabs keep working, and the
       next open of the pilot tries again (ensurePilot). */
    S.manifest = null;
    pilotFail(true);
    return;
  }
  pilotFail(false);
  loadArea();
  S.props = fields.features.map((f) => Object.assign({}, f.properties, {
    lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1],
  }));
  applyStaticText();
  renderStatus();
  /* The tables and charts must still render where WebGL is unavailable. */
  try {
    initMap();
  } catch (err) {
    S.map = null;
    $('map').innerHTML = emptyState('Map unavailable',
      'This browser has WebGL turned off, so the map cannot be drawn. The other tabs work.');
  }
  renderBook();
  renderField();
  renderArea();
  renderContext();
  renderModel();
  renderEvidence();
  // Default to the most informative colour mode the data supports.
  try {
    setMode(manifest.available.predictions === true ? 'risk'
      : (manifest.available.labels === true ? 'outcome' : 'position'));
  } catch (err) { /* no map to colour */ }
}

/* A line at the top of each pilot panel when the pilot files could not load. */
function pilotFail(on) {
  document.querySelectorAll('main > .panel').forEach((p) => {
    if (JAVA_PANELS.includes(p.id)) return;
    let el = p.querySelector(':scope > .pilot-fail');
    if (!on) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.className = 'pilot-fail empty';
      el.setAttribute('role', 'status');
      p.prepend(el);
    }
    el.innerHTML = '<p>' + esc(t('pl.loadfail')) + '</p><button type="button" class="btn">' + esc(t('pl.retry')) + '</button>';
    el.querySelector('button').addEventListener('click', () => ensurePilot());
  });
}

/* ------------------------------------------------------------ status bar */
function rerenderAll() {
  const tb = $('theme-toggle');
  if (tb) tb.textContent = t(tb.dataset.dark === 'true' ? 'ui.toLight' : 'ui.toDark');
  if (window.Sawah && S.sawahShown) Sawah.render();
  if (window.JavaMap) JavaMap.refresh();
  if (!S.pilotReady) return;
  renderStatus();
  renderSide();
  renderBook();
  renderField();
  renderArea();
  renderContext();
  renderModel();
  renderEvidence();
}

function renderStatus() {
  const m = S.manifest;
  /* The pilot data loads only when the pilot is first opened. */
  if (!m) return;
  $('sb-area').textContent = t('sb.studyarea').replace('{y}', S.season);
  $('sb-area').title = t(S.season === '2026' ? 'season.note2026' : 'season.note2023');
  $('sb-n').textContent = m.n_points;
  const x26 = S.season === '2026' ? S.transfer || {} : null;
  $('sb-cutoff').textContent = (x26 ? '2026-08-31' : m.feature_cutoff) + ', ' + t('sb.cutoffnote');
  const mv = $('sb-modelv');
  mv.dataset.i18n = x26 ? 'sb.modelv2026' : 'sb.modelv';
  mv.textContent = t(mv.dataset.i18n);

  const inModel = x26 ? [x26.n_test, x26.n_test_failed] : S.model ? [S.model.n_modelling_set, S.model.n_failed_in_modelling_set] : [];
  $('sb-mod').textContent = isNum(inModel[0]) ? inModel[0] + ' (' + inModel[1] + ' ' + t('sb.failed').toLowerCase() + ')' : '\u2013';
  const best = x26 ? (x26.scores || []).find((r) => r.model === 'lightgbm') : S.model && S.model.best ? S.model.best : null;
  const el = $('sb-auc');
  if (best && isNum(best.auc)) {
    el.classList.remove('missing');
    /* The paper's range resamples whole 2 km blocks (robustness.py); model.json holds the narrower field bootstrap. */
    const ci = best.ci95_block ? ' (' + fmt(best.ci95_block[0], 3) + CI_SEP + fmt(best.ci95_block[1], 3) + ', 2 km blocks)' : best.ci95 ? ' (' + fmt(best.ci95[0], 3) + CI_SEP + fmt(best.ci95[1], 3) + ', field bootstrap)' : '';
    el.textContent = fmt(best.auc, 3) + ci;
    el.title = best.model;
  } else {
    el.innerHTML = cell(null, why('model.json'));
  }

  const setv = (id, v, key) => {
    const e = $(id);
    if (isNum(v)) { e.classList.remove('missing'); e.textContent = v; }
    else { e.innerHTML = cell(null, why(key)); }
  };
  setv('sb-lab', x26 ? x26.n_labelled_2026 : m.n_labelled, 'labels');
  setv('sb-fail', x26 ? x26.n_failed_2026 : m.n_failed, 'labels');

  // Report how stale the imagery is, not just its date. Free Sentinel data
  // arrives with a lag, and an operator needs to see that plainly.
  const dd = m.data_dates || {};
  const latest = [dd.sentinel1_last, dd.sentinel2_last].filter(Boolean).sort().pop();
  if (latest) {
    $('sb-datadate').textContent = latest;
    $('sb-datadate').title = 'Latest usable scene over this area. Sentinel-1 '
      + (dd.sentinel1_last || 'none') + ', Sentinel-2 ' + (dd.sentinel2_last || 'none')
      + '. Free Sentinel data is published with a lag of a few days.';
  } else {
    $('sb-datadate').textContent = '-';
  }
  const built = $('sb-built');
  if (built) built.textContent = m.generated_utc.replace('T', ' ').replace('+00:00', 'Z');
  $('foot-build').textContent = 'build ' + m.generated_utc.slice(0, 16).replace('T', ' ') + 'Z';
}

/* -------------------------------------------------------------------- map */
let RISK_BREAKS = null;

function riskQuintile(v) {
  if (!RISK_BREAKS) {
    const vals = S.props.map((p) => riskOf(p)).filter(isNum).sort((a, b) => a - b);
    RISK_BREAKS = vals.length
      ? [0.2, 0.4, 0.6, 0.8].map((q) => vals[Math.floor(q * (vals.length - 1))])
      : [];
  }
  let i = 0;
  while (i < RISK_BREAKS.length && v > RISK_BREAKS[i]) i++;
  return Math.min(4, i);
}

/* Risk and outcome depend on which season the operator is looking at. */
/* Rank of a field among all scored fields for the season shown (1 = highest). */
function rankOf(p) {
  const key = S.season === '2026' ? 'risk_2026' : 'risk';
  if (!S.rankCache || S.rankCache.key !== key) {
    const v = (S.props || []).map((q) => q[key]).filter(isNum).sort((a, b) => b - a);
    S.rankCache = { key, v };
  }
  const x = p[key];
  if (!isNum(x)) return null;
  const v = S.rankCache.v;
  return { r: v.indexOf(x) + 1, n: v.length };
}

/* A field without a 2026 score has none in the 2026 view, never the 2023 one. */
function riskOf(p) {
  return S.season === '2026' ? p.risk_2026 : p.risk;
}

function outcomeOf(p) {
  if (S.season === '2026') {
    if (!isNum(p.failed_2026)) return null;
    return p.failed_2026 === 1 ? 'failed' : 'healthy';
  }
  return p.outcome_2023 || null;
}

function colorFor(p) {
  if (S.mode === 'risk') {
    const r = riskOf(p);
    return isNum(r) ? RISK_COLORS[riskQuintile(r)] : GREY;
  }
  if (S.mode === 'outcome') {
    const o = outcomeOf(p);
    if (o === 'failed') return '#ff5a5f';
    if (o === 'never_planted') return '#ffb000';
    if (o === 'healthy') return '#1f7a5c';
    return GREY;
  }
  if (S.mode === 'height') {
    const h = p.height_above_canal_m;
    if (!isNum(h)) return GREY;
    // Below the canal is reachable by gravity, above it is not.
    if (h <= -2) return RISK_COLORS[0];
    if (h <= -0.5) return RISK_COLORS[1];
    if (h <= 0.5) return RISK_COLORS[2];
    if (h <= 2) return RISK_COLORS[3];
    return RISK_COLORS[4];
  }
  return isNum(p.head_tail_position)
    ? RISK_COLORS[Math.min(4, Math.floor(p.head_tail_position * 5))] : GREY;
}

function visible(p) {
  const f = S.filter;
  if (!f) return true;
  if (f.kind === 'position') {
    if (!isNum(p.head_tail_position)) return false;
    const t = p.head_tail_position;
    if (f.value === 'head') return t < 1 / 3;
    if (f.value === 'middle') return t >= 1 / 3 && t < 2 / 3;
    return t >= 2 / 3;
  }
  if (f.kind === 'outcome') {
    const o = outcomeOf(p);
    return f.value === 'failed' ? o === 'failed' : o === 'healthy';
  }
  if (f.kind === 'none') return false;
  return true;
}

/** Marker size factor, so an ordered scale is legible without colour. */
function sizeFor(p) {
  if (S.mode === 'risk') {
    const r = riskOf(p);
    return isNum(r) ? RISK_SIZES[riskQuintile(r)] : 0.8;
  }
  if (S.mode === 'height') {
    const h = p.height_above_canal_m;
    if (!isNum(h)) return 0.8;
    return h <= -2 ? 0.72 : h <= -0.5 ? 0.86 : h <= 0.5 ? 1.0 : h <= 2 ? 1.22 : 1.5;
  }
  if (S.mode === 'outcome') {
    const o = outcomeOf(p);
    return o === 'failed' ? 1.5 : o === 'never_planted' ? 1.22 : 0.9;
  }
  return isNum(p.head_tail_position)
    ? RISK_SIZES[Math.min(4, Math.floor(p.head_tail_position * 5))] : 0.8;
}

function fieldCollection() {
  return {
    type: 'FeatureCollection',
    features: S.props.filter(visible).map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      properties: Object.assign({}, p, {
        _color: colorFor(p), _sizef: sizeFor(p),
        _sel: p.point_id === S.selected ? 1 : 0,
      }),
    })),
  };
}

/* Basemaps that need no API key. Esri serves these open tile services
   directly; attribution is required and is shown in the footer. */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const BASEMAPS = {
  sat: {
    label: 'Satellite',
    tiles: [ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Esri, Maxar, Earthstar Geographics',
    maxzoom: 18, dim: 0.0,
  },
  street: {
    label: 'Street',
    tiles: [ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors',
    maxzoom: 18, dim: 0.0,
  },
  topo: {
    label: 'Terrain',
    tiles: [ESRI + 'World_Topo_Map/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Esri, HERE, Garmin, USGS, OpenStreetMap contributors',
    maxzoom: 18, dim: 0.0,
  },
  dark: {
    label: 'Dark',
    tiles: [ESRI + 'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'],
    attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors',
    maxzoom: 16, dim: 0.0,
  },
  none: { label: 'Plain', tiles: null, attribution: '', maxzoom: 20, dim: 0.0 },
};
const BASEMAP_KEYS = ['sat', 'street', 'topo', 'dark', 'none'];

function baseStyle(key) {
  const b = BASEMAPS[key] || BASEMAPS.dark;
  if (!b.tiles) return { version: 8, sources: {}, layers: [] };
  return {
    version: 8,
    sources: {
      base: {
        type: 'raster', tileSize: 256, tiles: b.tiles,
        maxzoom: b.maxzoom, attribution: b.attribution,
      },
    },
    layers: [{ id: 'base', type: 'raster', source: 'base' }],
  };
}

function initMap() {
  const b = S.manifest.aoi_bbox_w_s_e_n;
  S.basemap = 'sat';
  S.map = new maplibregl.Map({
    container: 'map',
    style: baseStyle(S.basemap),
    bounds: [[b[0], b[1]], [b[2], b[3]]],
    fitBoundsOptions: { padding: 24 },
  });
  S.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  S.map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

  S.map.on('load', addDataLayers);
  S.map.on('style.load', () => { if (S.layersReady) addDataLayers(); });
  watchTileErrors(S.map, () => S.basemap, (k) => setBasemap(k), studyHintFlash);
}

/* If basemap tiles keep failing (blocked network, ad blocker, venue Wi-Fi),
   say so once and fall back to the plain basemap instead of logging an error
   for every tile. Data layers are local files and are not affected. */
function watchTileErrors(map, current, swap, tell) {
  const fails = {};
  map.on('error', (ev) => {
    const id = ev && ev.sourceId;
    const base = current();
    if (id !== 'base' || base === 'none') return;
    fails[base] = (fails[base] || 0) + 1;
    if (fails[base] === 1) console.warn('Basemap tiles failing (' + base + '); will fall back after a few more.');
    if (fails[base] === 12) { swap('none'); if (!S.selecting) tell(t('map.tilefail')); }
  });
}

function studyHintFlash(text) {
  studyHint(text, false);
  setTimeout(() => { if (!S.selecting) studyHint(null); }, 6000);
}

/* All TailGuard layers. Called on first load and again after a basemap swap,
   because changing the style clears everything drawn on top of it. */
function addDataLayers() {
  {
    if (S.aoi) {
      S.map.addSource('aoi', { type: 'geojson', data: S.aoi });
      S.map.addLayer({
        id: 'aoi-line', type: 'line', source: 'aoi',
        paint: { 'line-color': '#3a424d', 'line-width': 1, 'line-dasharray': [3, 3] },
      });
    }
    if (S.canals) {
      S.map.addSource('canals', { type: 'geojson', data: S.canals });
      // Drainage first, so the supply network that carries the flow path draws on top.
      S.map.addLayer({
        id: 'canals-drainage', type: 'line', source: 'canals',
        filter: ['!=', ['get', 'is_supply'], true],
        paint: { 'line-color': '#8fbdea', 'line-width': 1.1, 'line-opacity': 0.85,
                 'line-dasharray': [4, 2] },
      });
      S.map.addLayer({
        id: 'canals-supply', type: 'line', source: 'canals',
        filter: ['==', ['get', 'is_supply'], true],
        paint: { 'line-color': '#2e9bff', 'line-width': 2.4, 'line-opacity': 1.0 },
      });
    }
    if (S.head) {
      S.map.addSource('head', { type: 'geojson', data: S.head });
      S.map.addLayer({
        id: 'head-pt', type: 'circle', source: 'head',
        paint: {
          'circle-radius': 6, 'circle-color': 'rgba(0,0,0,0)',
          'circle-stroke-color': '#ffb000', 'circle-stroke-width': 1.5,
        },
      });
    }
    // Box the user drags to select an area.
    S.map.addSource('selbox', { type: 'geojson',
      data: S.area ? boxGeoJSON({ lng: S.area.bbox[0], lat: S.area.bbox[1] },
                                { lng: S.area.bbox[2], lat: S.area.bbox[3] })
                   : { type: 'FeatureCollection', features: [] } });
    S.map.addLayer({ id: 'selbox-fill', type: 'fill', source: 'selbox',
      paint: { 'fill-color': '#ffb000', 'fill-opacity': 0.10 } });
    S.map.addLayer({ id: 'selbox-line', type: 'line', source: 'selbox',
      paint: { 'line-color': '#ffb000', 'line-width': 1.2, 'line-dasharray': [3, 2] } });

    // Active fire detections, drawn only when the user asks for them.
    S.map.addSource('fires', { type: 'geojson', data: fireCollection() });
    S.map.addLayer({ id: 'fires-pt', type: 'circle', source: 'fires',
      layout: { visibility: S.showFires ? 'visible' : 'none' },
      paint: {
        'circle-radius': ['interpolate', ['linear'],
          ['coalesce', ['to-number', ['get', 'frp_mw']], 0], 0, 3, 100, 9],
        'circle-color': ['case', ['==', ['get', 'upwind'], true], '#ff5a5f', '#f0701e'],
        'circle-opacity': 0.85,
        'circle-stroke-width': 0.6, 'circle-stroke-color': '#2a0e06',
      } });

    S.map.addSource('fields', { type: 'geojson', data: fieldCollection() });
    S.map.addLayer({
      id: 'fields-pt', type: 'circle', source: 'fields',
      paint: {
        // MapLibre requires a zoom expression to be the outermost expression in
        // a paint property. Wrapping the zoom interpolate inside a multiply made
        // the layer invalid and MapLibre silently dropped it, which is why the
        // field markers disappeared. The size factor is applied per stop instead.
        'circle-radius': ['interpolate', ['linear'], ['zoom'],
          10, ['*', 2.8, ['coalesce', ['to-number', ['get', '_sizef']], 1]],
          13, ['*', 4.6, ['coalesce', ['to-number', ['get', '_sizef']], 1]],
          16, ['*', 7.4, ['coalesce', ['to-number', ['get', '_sizef']], 1]]],
        'circle-color': ['get', '_color'],
        'circle-stroke-width': ['case',
          ['==', ['coalesce', ['to-number', ['get', '_sel']], 0], 1], 2.5, 1.0],
        'circle-stroke-color': ['case',
          ['==', ['coalesce', ['to-number', ['get', '_sel']], 0], 1], '#ffb000', '#0b0d10'],
      },
    });

    if (S.layersReady) return;   // handlers below are registered once only
    const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
    S.map.on('mousemove', 'fields-pt', (e) => {
      S.map.getCanvas().style.cursor = 'pointer';
      const p = e.features[0].properties;
      const pos = isNum(+p.head_tail_position) ? (+p.head_tail_position).toFixed(2) : '-';
      const risk = isNum(+p.risk) ? (+p.risk).toFixed(3) : '-';
      pop.setLngLat(e.lngLat).setHTML(
        '<b>' + esc(p.point_id) + '</b><br>canal position ' + pos
        + '<br>risk ' + risk + '<br>2023 ' + esc(p.outcome_2023 || '-')).addTo(S.map);
    });
    S.map.on('mouseleave', 'fields-pt', () => {
      S.map.getCanvas().style.cursor = '';
      pop.remove();
    });
    S.map.on('click', 'fields-pt', (e) => {
      if (S.selecting) return;          // a drag in progress is not a click
      selectField(e.features[0].properties.point_id, true);
    });
    attachBoxDraw();
    S.layersReady = true;
    renderSide();
  }
}

function setSeason(y) {
  if (S.season === y) return;
  S.season = y;
  RISK_BREAKS = null;                 // the risk distribution differs per season
  ['2023', '2026'].forEach((k) => {
    const b = $('season-' + k);
    if (b) b.setAttribute('aria-pressed', String(k === y));
  });
  /* The 2026 scores come from another model with its own test. */
  if (y === '2026' && !S.transfer) getJSON('data/transfer_2026.json').then((d) => { S.transfer = d; renderStatus(); });
  refreshMap();
  renderSide();
  renderStatus();
}

function setBasemap(key) {
  if (!BASEMAPS[key] || S.basemap === key) return;
  S.basemap = key;
  BASEMAP_KEYS.forEach((k) => {
    const b = $('base-' + k);
    if (b) b.setAttribute('aria-pressed', String(k === key));
  });
  S.map.setStyle(baseStyle(key));
}

function fireCollection() {
  const fr = S.context && S.context.fires;
  const list = (fr && fr.nearest) || [];
  return {
    type: 'FeatureCollection',
    features: list.map((f) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [f.lon, f.lat] },
      properties: { frp_mw: f.frp_mw || 0, upwind: !!f.upwind,
                    distance_km: f.distance_km, bearing: f.bearing },
    })),
  };
}

function setFires(on) {
  S.showFires = on;
  const b = $('tool-fires');
  if (b) b.setAttribute('aria-pressed', String(on));
  if (S.map && S.map.getLayer && S.map.getLayer('fires-pt')) {
    S.map.setLayoutProperty('fires-pt', 'visibility', on ? 'visible' : 'none');
  }
  // Fires can be hundreds of kilometres away, so zoom out to show them.
  if (on && S.context && S.context.fires && S.context.fires.nearest.length) {
    const pts = S.context.fires.nearest.slice(0, 200);
    const lons = pts.map((f) => f.lon).concat([S.context.centre.lon]);
    const lats = pts.map((f) => f.lat).concat([S.context.centre.lat]);
    S.map.fitBounds([[Math.min(...lons), Math.min(...lats)],
                     [Math.max(...lons), Math.max(...lats)]],
                    { padding: 40, duration: MOTION_MS });
  }
}

function refreshMap() {
  const src = S.map && S.map.getSource ? S.map.getSource('fields') : null;
  if (src) src.setData(fieldCollection());
}

/* ----------------------------------------------------------- map sidebar */
function setMode(mode) {
  const ok = {
    risk: S.manifest.available.predictions === true,
    outcome: S.manifest.available.labels === true,
    position: true,
    height: S.props.some((p) => isNum(p.height_above_canal_m)),
  };
  ['risk', 'outcome', 'position', 'height'].forEach((m) => {
    const btn = $('mode-' + m);
    btn.disabled = !ok[m];
    if (btn) btn.title = ok[m] ? '' : why(m === 'risk' ? 'predictions' : 'labels');
    if (!btn) return;
    btn.setAttribute('aria-pressed', String(m === mode && ok[m]));
  });
  if (!ok[mode]) return;
  S.mode = mode;
  refreshMap();
  renderSide();
}

function renderSide() {
  const el = $('map-side');
  if (!el) return;
  const rows = [];
  // The swatch shows both channels: a block of colour with a dot sized the way
  // the map sizes its markers.
  const sw = (c, i) => '<span class="swwrap">'
    + '<span class="sw" style="background:' + c + '"></span>'
    + (i === undefined ? ''
      : '<span class="swdot" style="background:' + c + ';width:'
        + (4 + RISK_SIZES[i] * 5).toFixed(1) + 'px;height:'
        + (4 + RISK_SIZES[i] * 5).toFixed(1) + 'px"></span>')
    + '</span>';
  const head = (a, b) => rows.push(['<b style="color:var(--dim)">' + a + '</b>', b || '']);

  if (S.mode === 'position') {
    head(t('leg.position'), t('leg.posnote'));
    for (let i = 0; i < 5; i++) {
      rows.push([sw(RISK_COLORS[i], i),
        (i / 5).toFixed(1) + RANGE_SEP + ((i + 1) / 5).toFixed(1)]);
    }
    rows.push([sw(GREY), t('leg.nopos')]);
  } else if (S.mode === 'risk') {
    head(t('leg.risk'), t('leg.fifths'));
    for (let i = 0; i < 5; i++) {
      rows.push([sw(RISK_COLORS[i], i),
        (i + 1) + ' / 5' + (i === 0 ? ', ' + t('leg.lowest') : i === 4 ? ', ' + t('leg.highest') : '')]);
    }
    rows.push([sw(GREY), t('leg.norisk')]);
  } else if (S.mode === 'height') {
    head(t('leg.height'), 'm');
    rows.push([sw(RISK_COLORS[0], 0), '2.0 m+ ' + t('leg.below')]);
    rows.push([sw(RISK_COLORS[1], 1), '0.5' + RANGE_SEP + '2.0 m ' + t('leg.below')]);
    rows.push([sw(RISK_COLORS[2], 2), '-0.5' + RANGE_SEP + '0.5 m']);
    rows.push([sw(RISK_COLORS[3], 3), '0.5' + RANGE_SEP + '2.0 m ' + t('leg.above')]);
    rows.push([sw(RISK_COLORS[4], 4), '2.0 m+ ' + t('leg.above')]);
    rows.push([sw(GREY), t('leg.nopos')]);
  } else {
    head(t('leg.outcome'));
    rows.push([sw('#1f7a5c'), t('leg.healthy')]);
    rows.push([sw('#ff5a5f'), t('leg.failed')]);
    rows.push([sw('#ffb000'), t('leg.never')]);
    rows.push([sw(GREY), t('leg.nolabel')]);
  }
  rows.push([sw('#2e9bff'), t('leg.supply')]);
  rows.push([sw('#7fb2e5'), t('leg.drain')]);

  const n = S.props.filter(visible).length;
  const net = S.network || {};
  const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
  el.innerHTML =
    '<div class="legend">'
    + rows.map((r) => '<div class="row">' + r[0] + '<span>' + r[1] + '</span></div>').join('')
    + '</div>'
    + '<dl class="kv" style="margin-top:14px">'
    + kv(t('leg.shown'), n + ' / ' + S.props.length)
    + kv(t('leg.supplykm'), cell(net.supply_length_km, t('missing')))
    + kv(t('leg.drainkm'), cell(net.excluded_drainage_km, t('missing')))
    + kv(t('leg.onnet'), cell(net.points_on_main_network, t('missing')))
    + kv(t('leg.poselev'), cell(fmt(net.corr_position_elevation, 3), t('missing')))
    + '</dl>'
    + '<p class="note" style="color:var(--faint);font-size:11px;margin-top:14px;line-height:1.6">'
    + esc(t('leg.headnote')) + '</p>'
    + (S.selected
      ? '<div style="margin-top:12px"><button class="btn" id="side-open">'
        + esc(S.selected) + '</button></div>' : '');
  const open = $('side-open');
  if (open) open.addEventListener('click', () => showPanel('panel-field'));
}

/* ------------------------------------------------------------- charting */
/* Axis colours are read from the stylesheet each time a chart draws, so the
   charts follow the light and dark themes. */
const cssVar = (name, fallback) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
const AXIS = {
  stroke: () => cssVar('--faint', '#8a929d'),
  grid: { stroke: () => cssVar('--chart-grid', '#23262b'), width: 1 },
  ticks: { stroke: () => cssVar('--chart-tick', '#383d45'), width: 1 },
  font: '11px "Source Sans 3", sans-serif',
  labelFont: '11px "Source Sans 3", sans-serif',
  labelSize: 22,
};

function mkChart(elId, opts, data) {
  const el = $(elId);
  if (!el) return;
  el.innerHTML = '';
  const w = el.clientWidth || 600;
  /* A plain HTML legend above the plot: uPlot's own legend could run its labels together. */
  const named = (opts.series || []).slice(1).filter((x) => x && x.label);
  let lh = 0;
  if (named.length) {
    const lg = document.createElement('div');
    lg.className = 'chart-legend';
    lg.innerHTML = named.map((x) => '<span><i style="background:' + (typeof x.stroke === 'string' ? x.stroke : 'var(--dim)')
      + (x.dash ? ';height:0;border-top:2px dashed ' + x.stroke + ';background:none' : '') + '"></i>' + esc(x.label) + '</span>').join('');
    el.appendChild(lg);
    lh = 20;
  }
  const h = Math.max(80, (el.clientHeight || 220) - lh);
  S.charts[elId] = new uPlot(
    Object.assign({ width: w, height: h, padding: [12, 16, 4, 4] }, opts, { legend: { show: false } }),
    data, el);
  S.charts[elId].legendH = lh;
}

function resizeCharts() {
  Object.keys(S.charts).forEach((k) => {
    const el = $(k);
    if (el && el.clientWidth) S.charts[k].setSize({ width: el.clientWidth, height: Math.max(80, el.clientHeight - (S.charts[k].legendH || 0)) });
  });
}

/* ------------------------------------------- 2. planting order book panel */
function renderBook() {
  if (S.manifest.available.labels !== true) {
    $('book-chart').innerHTML = emptyState('awaiting labels', why('labels'));
    $('cum-chart').innerHTML = emptyState('awaiting labels', why('labels'));
    return;
  }
  const bins = {};
  const add = (year, doy) => {
    if (!isNum(doy)) return;
    const wk = Math.floor((doy - 1) / 7) * 7 + 1;
    bins[wk] = bins[wk] || { y22: 0, y23: 0 };
    bins[wk][year === 2022 ? 'y22' : 'y23'] += 1;
  };
  S.props.forEach((p) => { add(2023, p.planting_doy_2023); add(2022, p.planting_doy_2022); });
  const xs = Object.keys(bins).map(Number).sort((a, b) => a - b);
  if (!xs.length) {
    $('book-chart').innerHTML = emptyState('no planting dates',
      'The radar detector found no planting date inside the search window for any field.');
    $('cum-chart').innerHTML = '';
    return;
  }
  const y22 = xs.map((x) => bins[x].y22);
  const y23 = xs.map((x) => bins[x].y23);
  const bars = uPlot.paths.bars({ size: [0.46, 16] });
  mkChart('book-chart', {
    cursor: { y: false },
    scales: { x: { time: false } },
    axes: [Object.assign({}, AXIS, { label: t('pl.axDoyWeek') }),
      Object.assign({}, AXIS, { label: t('pl.axPlanted') })],
    series: [{},
      { label: '2022', stroke: '#808791', fill: 'rgba(128,135,145,0.40)', width: 1, paths: bars },
      { label: '2023', stroke: '#ffb000', fill: 'rgba(255,176,0,0.40)', width: 1, paths: bars }],
  }, [xs, y22, y23]);

  const cum = (ys) => { let s = 0; return ys.map((v) => (s += v)); };
  mkChart('cum-chart', {
    cursor: { y: false },
    scales: { x: { time: false } },
    axes: [Object.assign({}, AXIS, { label: t('pl.doy') }),
      Object.assign({}, AXIS, { label: t('pl.cumfields') })],
    series: [{}, { label: '2022', stroke: '#808791', width: 1.5 },
      { label: '2023', stroke: '#ffb000', width: 1.6 }],
  }, [xs, cum(y22), cum(y23)]);

  const n23 = y23.reduce((a, b) => a + b, 0);
  const n22 = y22.reduce((a, b) => a + b, 0);
  $('book-note').textContent = t('pl.dated').replace('{a}', n23).replace('{b}', n22);
}

/* -------------------------------------------------------- 3. field detail */
function selectField(pid, jump) {
  S.selected = pid;
  refreshMap();
  renderSide();
  renderField();
  if (jump) showPanel('panel-field');
}

function seriesByYear(rows, year) {
  const xs = [];
  const ys = [];
  (rows || []).forEach((r) => {
    const v = r[1];
    if (!isNum(v)) return;
    const d = new Date(r[0] + 'T00:00:00Z');
    if (d.getUTCFullYear() !== year) return;
    xs.push(Math.floor((d - Date.UTC(year, 0, 1)) / 86400000) + 1);
    ys.push(v);
  });
  return [xs, ys];
}

function alignSeries(a, b) {
  const xs = Array.from(new Set(a[0].concat(b[0]))).sort((x, y) => x - y);
  if (!xs.length) return null;
  const look = (s) => {
    const m = new Map();
    s[0].forEach((x, i) => m.set(x, s[1][i]));
    return xs.map((x) => (m.has(x) ? m.get(x) : null));
  };
  return [xs, look(a), look(b)];
}

function renderField() {
  const meta = $('field-meta');
  const p = S.props.find((x) => x.point_id === S.selected);
  if (!p) {
    meta.innerHTML = emptyState('no field selected',
      'Click a point on the tail-risk map, or press "/" and type a field ID such as P0001.');
    $('field-ndvi').innerHTML = '';
    $('field-vh').innerHTML = '';
    return;
  }
  const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
  const lab = why('labels');
  const pred = why('predictions');
  meta.innerHTML = '<dl class="kv">'
    + kv(esc(t('pl.fid')), esc(p.point_id))
    + kv(esc(t('pl.lon')), p.lon.toFixed(5))
    + kv(esc(t('pl.lat')), p.lat.toFixed(5))
    + kv(esc(t('pl.canalpos')), cell(fmt(p.head_tail_position, 3), 'this field is not within 2 km of the mapped main canal network'))
    + kv(esc(t('pl.dcanal')), cell(fmt(p.distance_to_canal_m, 0), 'canal features missing') + ' m')
    + kv(esc(t('pl.elev')), cell(fmt(p.elevation_m, 1), 'DEM missing') + ' m')
    + kv(esc(t('pl.pl23')), cell(isNum(p.planting_doy_2023) ? 'DOY ' + p.planting_doy_2023 : null, lab))
    + kv(esc(t('pl.pl22')), cell(isNum(p.planting_doy_2022) ? 'DOY ' + p.planting_doy_2022 : null, lab))
    + kv(esc(t('pl.pk22')), cell(fmt(p.peak_ndvi_2022, 3), lab))
    + kv(esc(t('pl.pk23')), cell(fmt(p.peak_ndvi_2023, 3), lab))
    + kv(esc(t('pl.ratio')), cell(fmt(p.ndvi_ratio, 3), lab))
    + kv(esc(t('pl.out23')), cell(p.outcome_2023, lab))
    + kv(esc(t('pl.rank')), (() => { const k = rankOf(p); return k ? t('pl.rankof').replace('{r}', k.r).replace('{n}', k.n).replace('{p}', Math.max(1, Math.round(100 * k.r / k.n))) : cell(null, pred); })())
    + kv(esc(t('pl.risk')), cell(fmt(riskOf(p), 3), pred) + (isNum(riskOf(p)) ? ' <span style="color:var(--faint)">(' + esc(t('pl.relscore')) + ')</span>' : ''))
    + kv(esc(t('pl.upstream')), cell(fmt(p.upstream_early_share, 3), pred))
    + '</dl><div id="field-reasons" style="margin-top:12px"></div>';

  const reasons = $('field-reasons');
  const ex = S.model && S.model.explanations ? S.model.explanations[p.point_id] : null;
  if (ex && ex.length) {
    reasons.innerHTML = '<div class="ph" style="padding:4px 0;background:none">'
      + '<h2>' + esc(t('pl.reasons')) + '</h2><span class="src">' + esc(t('pl.coefin')) + '</span></div>'
      + '<ol style="padding-left:18px;margin:8px 0;font-size:12px;line-height:1.6">'
      + ex.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ol>';
  } else {
    reasons.innerHTML = '<p class="missing" style="font-size:11px" title="' + esc(why('model.json'))
      + '">' + esc(t('pl.noreasons')) + '</p>';
  }

  const ser = S.series[p.point_id] || {};
  const ndviData = ser.ndvi
    ? alignSeries(seriesByYear(ser.ndvi, 2022), seriesByYear(ser.ndvi, 2023)) : null;
  const vhData = ser.vh
    ? alignSeries(seriesByYear(ser.vh, 2022), seriesByYear(ser.vh, 2023)) : null;
  if (ndviData) {
    mkChart('field-ndvi', {
      cursor: { y: false },
      scales: { x: { time: false } },
      axes: [Object.assign({}, AXIS, { label: t('pl.doy') }),
        Object.assign({}, AXIS, { label: 'NDVI' })],
      series: [{},
        { label: 'NDVI 2022', stroke: '#5b626c', width: 1.4, spanGaps: true },
        { label: 'NDVI 2023', stroke: '#ffb000', width: 1.6, spanGaps: true }],
    }, ndviData);
  } else {
    $('field-ndvi').innerHTML = emptyState('no NDVI',
      ser.ndvi ? 'No cloud-free NDVI observation survived masking for this field.'
        : why('ndvi_series'));
  }

  if (vhData) {
    const pd = p.planting_doy_2023;
    mkChart('field-vh', {
      cursor: { y: false },
      scales: { x: { time: false } },
      axes: [Object.assign({}, AXIS, { label: t('pl.doy') }),
        Object.assign({}, AXIS, { label: 'VH (dB)' })],
      series: [{},
        { label: 'VH 2022', stroke: '#808791', width: 1.4, spanGaps: true },
        { label: 'VH 2023', stroke: '#4a7fb5', width: 1.6, spanGaps: true }],
      hooks: {
        draw: [(u) => {
          if (!isNum(pd)) return;
          const x = u.valToPos(pd, 'x', true);
          const c = u.ctx;
          c.save();
          c.strokeStyle = '#ffb000';
          c.setLineDash([4, 3]);
          c.lineWidth = 1;
          c.beginPath();
          c.moveTo(x, u.bbox.top);
          c.lineTo(x, u.bbox.top + u.bbox.height);
          c.stroke();
          c.setLineDash([]);
          c.fillStyle = '#ffb000';
          c.font = '11px "Source Sans 3", sans-serif';
          c.fillText('planted DOY ' + pd, x + 4, u.bbox.top + 11);
          c.restore();
        }],
      },
    }, vhData);
  } else {
    $('field-vh').innerHTML = emptyState('no VH',
      ser.vh ? 'No valid VH observation for this field.' : why('vh_series'));
  }
}

/* -------------------------------------------------------------- 4. model */
function pval(v) {
  if (v === null || v === undefined || !isNum(v)) return null;
  return v < 0.001 ? '<0.001' : v.toFixed(4);
}

function renderModel() {
  const tbl = $('model-table');
  const f = $('model-feats');
  if (!S.model) {
    const r = why('model.json');
    tbl.innerHTML = emptyState('awaiting model', r);
    f.innerHTML = emptyState('awaiting model', r);
    $('roc-chart').innerHTML = emptyState('awaiting model', r);
    return;
  }
  const M = S.model;
  const rows = (M.scores || []).map((s) => '<tr>'
    + '<td>' + esc(modelLabel(s.model)) + '</td>'
    + '<td style="color:var(--faint)">' + esc(s.kind || '') + '</td>'
    + '<td class="num">' + cell(fmt(s.auc, 3)) + '</td>'
    + '<td class="num">' + (s.ci95 ? fmt(s.ci95[0], 3) + CI_SEP + fmt(s.ci95[1], 3) : cell(null)) + '</td>'
    + '<td class="num">' + cell(fmt(s.precision_top10, 3)) + '</td>'
    + '<td class="num">' + cell(fmt(s.recall_top10, 3)) + '</td>'
    + '<td class="num">' + cell(fmt(s.precision_top20, 3)) + '</td>'
    + '<td class="num">' + cell(fmt(s.recall_top20, 3)) + '</td>'
    + '<td class="num">' + cell(pval(s.p_permutation), 'permutation test run for the best model only') + '</td>'
    + '</tr>').join('');
  tbl.innerHTML = '<table class="t"><thead><tr>'
    + '<th>' + esc(t('pl.model')) + '</th><th>' + esc(t('pl.kind')) + '</th><th class="num">ROC-AUC</th><th class="num">95% CI</th>'
    + '<th class="num">prec@10%</th><th class="num">rec@10%</th>'
    + '<th class="num">prec@20%</th><th class="num">rec@20%</th><th class="num">perm p</th>'
    + '</tr></thead><tbody>' + rows + '</tbody></table>'
    + (M.best && M.best.p_permutation_refit !== undefined && M.best.p_permutation_refit !== null
      ? '<dl class="kv" style="margin-top:12px">'
        + '<dt>' + esc(t('pl.refitp')) + '</dt><dd>' + cell(pval(M.best.p_permutation_refit)) + '</dd>'
        + '<dt>' + esc(t('pl.shuffles')) + '</dt><dd>' + cell(M.best.permutation_refit_shuffles) + '</dd>'
        + '<dt>' + esc(t('pl.nullauc')) + '</dt><dd>' + cell(fmt(M.best.permutation_refit_null_auc_mean, 3)) + '</dd>'
        + '</dl>' : '')
    + '<p class="note" style="color:var(--faint);font-size:11px;margin:10px 0 0;line-height:1.6">'
    + esc(LANG === 'id' ? I18N.id['model.valnote'] : (M.validation_note || '')) + '</p>';

  if (M.roc && M.roc.length) {
    const data = [M.roc[0].fpr];
    const series = [{}];
    const palette = ['#ffb000', '#4a7fb5', '#5b626c', '#1f7a5c', '#f0701e', '#ff5a5f'];
    M.roc.forEach((r, i) => {
      series.push({ label: modelLabel(r.model), stroke: palette[i % palette.length], width: 1.6 });
      data.push(r.tpr);
    });
    mkChart('roc-chart', {
      cursor: { y: false },
      scales: { x: { time: false, range: [0, 1] }, y: { range: [0, 1] } },
      axes: [Object.assign({}, AXIS, { label: t('pl.fpr') }),
        Object.assign({}, AXIS, { label: t('pl.tpr') })],
      series: series,
    }, data);
  } else {
    $('roc-chart').innerHTML = emptyState('no ROC', 'ROC curves were not exported.');
  }

  const ab = M.ablation || [];
  let html = '';
  if (ab.length) {
    html += '<table class="t"><thead><tr><th>' + esc(t('pl.featrm')) + '</th><th class="num">AUC</th>'
      + '<th class="num">' + esc(t('pl.change')) + '</th></tr></thead><tbody>'
      + ab.map((a) => '<tr><td>' + esc(featLabel(a.feature)) + '</td>'
        + '<td class="num">' + cell(fmt(a.auc, 3)) + '</td>'
        + '<td class="num" style="color:' + (a.delta < 0 ? 'var(--bad)' : 'var(--ok)') + '">'
        + cell(fmt(a.delta, 3)) + '</td></tr>').join('')
      + '</tbody></table>';
  }
  if (M.shap && M.shap.length) {
    const mx = Math.max.apply(null, M.shap.map((s) => s.mean_abs));
    html += '<table class="t" style="margin-top:14px"><thead><tr><th>' + esc(t('pl.feat')) + '</th>'
      + '<th class="num">mean |coef × input|</th><th style="width:110px"></th></tr></thead><tbody>'
      + M.shap.map((s) => '<tr><td>' + esc(featLabel(s.feature)) + '</td>'
        + '<td class="num">' + cell(fmt(s.mean_abs, 4)) + '</td>'
        + '<td><span style="display:block;height:7px;background:var(--amber);width:'
        + (mx > 0 ? Math.round((s.mean_abs / mx) * 100) : 0) + '%"></span></td></tr>').join('')
      + '</tbody></table>';
  }
  f.innerHTML = html || emptyState('awaiting ablation', 'Ablation has not been computed.');
}

/* ----------------------------------------------------------- 5. evidence */
function rateTable(rows) {
  return '<table class="t"><thead><tr><th>' + esc(t('pl.group')) + '</th><th class="num">n</th>'
    + '<th class="num">' + esc(t('pl.failed')) + '</th><th class="num">' + esc(t('pl.rate')) + '</th><th class="num">95% CI</th>'
    + '</tr></thead><tbody>'
    + (rows || []).map((r) => '<tr><td>' + esc(r.band || r.group) + '</td>'
      + '<td class="num">' + r.n + '</td><td class="num">' + r.failed + '</td>'
      + '<td class="num">' + fmt(r.rate * 100, 1) + '%</td>'
      + '<td class="num">' + fmt(r.ci95[0] * 100, 1) + RANGE_SEP + fmt(r.ci95[1] * 100, 1) + '%</td>'
      + '</tr>').join('')
    + '</tbody></table>';
}

function renderEvidence() {
  const a = $('ev-headtail');
  const b = $('ev-robust');
  if (!S.evidence) {
    const r = why('evidence.json');
    a.innerHTML = emptyState('awaiting evidence', r);
    b.innerHTML = emptyState('awaiting evidence', r);
    return;
  }
  const E = S.evidence;
  const ht = E.head_tail || {};
  const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
  const ht2 = E.head_tail_transplanted_only || {};
  a.innerHTML = '<p style="font-size:11px;color:var(--faint);margin:0 0 6px">'
    + esc(t('pl.allfields')).replace('{n}', cell(E.n_never_transplanted)) + '</p>'
    + rateTable(ht.bands)
    + '<dl class="kv" style="margin-top:12px">'
    + kv(esc(t('pl.test')), cell(ht.test_name))
    + kv(esc(t('pl.stat')), cell(fmt(ht.statistic, 3)))
    + kv(esc(t('pl.pval')), cell(pval(ht.p_value)))
    + '</dl>'
    + (ht2.bands && ht2.bands.length
      ? '<div class="ph" style="padding:12px 0 4px;background:none">'
        + '<h2>' + esc(t('pl.transonly')) + '</h2>'
        + '<span class="src">' + esc(t('pl.transsrc')) + '</span></div>'
        + rateTable(ht2.bands)
        + '<dl class="kv" style="margin-top:8px">'
        + kv(esc(t('pl.pval')), cell(pval(ht2.p_value)))
        + '</dl>' : '')
    + (E.timing
      ? '<div class="ph" style="padding:12px 0 4px;background:none"><h2>' + esc(t('pl.timing')) + '</h2>'
        + '<span class="src">' + esc(t('pl.timingsrc')) + '</span></div>'
        + rateTable(E.timing.groups)
        + '<p class="note" style="color:var(--faint);font-size:11px;margin:8px 0 0;line-height:1.6">'
        + esc(E.timing.note || '') + '</p>'
      : '');

  const ls = E.label_sensitivity || [];
  const lv = E.label_validation;
  const lvWhy = 'the manual Sentinel-2 chip check has not been completed by the team yet';
  b.innerHTML =
    '<div class="ph" style="padding:0 0 4px;background:none"><h2>' + esc(t('pl.lsens')) + '</h2>'
    + '<span class="src">' + esc(t('pl.lsenssrc')) + '</span></div>'
    + '<table class="t"><thead><tr><th class="num">' + esc(t('pl.lratio')) + '</th><th class="num">' + esc(t('pl.nfailed')) + '</th>'
    + '<th class="num">AUC</th><th class="num">95% CI</th></tr></thead><tbody>'
    + ls.map((r) => '<tr><td class="num">' + fmt(r.ratio, 2) + '</td>'
      + '<td class="num">' + r.n_failed + '</td>'
      + '<td class="num">' + cell(fmt(r.auc, 3)) + '</td>'
      + '<td class="num">' + (r.ci95 ? fmt(r.ci95[0], 3) + CI_SEP + fmt(r.ci95[1], 3) : cell(null))
      + '</td></tr>').join('')
    + '</tbody></table>'
    + '<div class="ph" style="padding:12px 0 4px;background:none"><h2>' + esc(t('pl.lval')) + '</h2>'
    + '<span class="src">' + esc(t('pl.lvalsrc')) + '</span></div>'
    + '<dl class="kv">'
    + kv(esc(t('pl.npts')), cell(lv ? lv.n_checked : null, lvWhy))
    + kv(esc(t('pl.agree')), cell(lv && isNum(lv.accuracy) ? fmt(lv.accuracy * 100, 1) + '%' : null, lvWhy))
    + '</dl>'
    + '<div class="ph" style="padding:12px 0 4px;background:none"><h2>' + esc(t('ev.nolookahead')) + '</h2></div>'
    + '<p style="font-size:11.5px;line-height:1.7;color:var(--dim);margin:4px 0">'
    + esc((E.leakage_check || {}).statement || 'not recorded') + '</p>'
    + '<div class="ph" style="padding:12px 0 4px;background:none"><h2>' + esc(t('pl.limits')) + '</h2></div>'
    + '<ul style="font-size:12px;padding-left:18px;margin:4px 0;line-height:1.6;color:var(--dim)">'
    + (E.limitations || []).map((l) => '<li>' + esc(l) + '</li>').join('')
    + '</ul>';
}


/* =======================================================================
   AREA SELECTION
   Drag a box on the map, then report everything measured at the sampled
   fields inside it. Nothing is interpolated between sample points, and an
   empty box says so rather than inventing a value.
   ===================================================================== */
function setSelecting(on) {
  S.selecting = on;
  const b = $('tool-select');
  if (b) b.setAttribute('aria-pressed', String(on));
  if (S.map) {
    S.map.getCanvas().style.cursor = on ? 'crosshair' : '';
    S.map.getCanvas().style.touchAction = on ? 'none' : '';
    if (on) { S.map.dragPan.disable(); S.map.touchZoomRotate.disable(); }
    else { S.map.dragPan.enable(); S.map.touchZoomRotate.enable(); }
  }
  studyHint(on ? t('area.hint') : null, on);
}

/* A line over the map while select mode is on, with Cancel, so pressing
   "Select area" visibly does something. */
function studyHint(text, cancel) {
  const host = $('map');
  if (!host) return;
  let el = $('study-maphint');
  if (!el) {
    el = document.createElement('div');
    el.id = 'study-maphint'; el.className = 'maphint'; el.setAttribute('role', 'status');
    host.appendChild(el);
  }
  el.hidden = !text;
  if (!text) return;
  el.innerHTML = '<span></span>' + (cancel ? ' <button type="button" class="btn">' + esc(t('area.cancel')) + '</button>' : '');
  el.firstChild.textContent = text;
  if (cancel) el.querySelector('button').addEventListener('click', () => setSelecting(false));
}

function boxGeoJSON(a, b) {
  const w = Math.min(a.lng, b.lng), e = Math.max(a.lng, b.lng);
  const s = Math.min(a.lat, b.lat), n = Math.max(a.lat, b.lat);
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature', properties: {},
      geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
    }],
    bbox: [w, s, e, n],
  };
}

function attachBoxDraw() {
  let start = null, last = null;
  const src = () => S.map.getSource('selbox');
  /* Mouse and touch share the same three steps. */
  const down = (e) => {
    if (!S.selecting) return;
    start = e.lngLat; last = e.lngLat;
    e.preventDefault();
  };
  const move = (e) => {
    if (!S.selecting || !start) return;
    last = e.lngLat;
    const g = boxGeoJSON(start, e.lngLat);
    if (src()) src().setData(g);
  };
  S.map.on('mousedown', down);
  S.map.on('touchstart', down);
  S.map.on('mousemove', move);
  S.map.on('touchmove', move);
  S.map.on('touchend', () => { if (S.selecting && start) up({ lngLat: last }); });
  S.map.on('mouseup', (e) => up(e));
  function up(e) {
    if (!S.selecting || !start || !e.lngLat) return;
    const g = boxGeoJSON(start, e.lngLat);
    start = null;
    if (src()) src().setData(g);
    const [w, s, ee, n] = g.bbox;
    if (Math.abs(ee - w) < 1e-6 || Math.abs(n - s) < 1e-6) return;
    S.area = { bbox: g.bbox };
    saveArea();
    setSelecting(false);
    renderArea();
    /* Leave the drawn box on screen for a moment before the report opens. */
    setTimeout(() => showPanel('panel-area'), 450);
  }
}

/* The selected area is the user's work, so it outlives a reload. */
function saveArea() {
  try {
    if (S.area) localStorage.setItem('tailguard-area', JSON.stringify(S.area.bbox));
    else localStorage.removeItem('tailguard-area');
  } catch (e) { /* storage blocked, the selection simply will not persist */ }
}

function loadArea() {
  try {
    const raw = localStorage.getItem('tailguard-area');
    if (!raw) return;
    const bbox = JSON.parse(raw);
    if (Array.isArray(bbox) && bbox.length === 4 && bbox.every(isNum)) S.area = { bbox };
  } catch (e) { /* ignore a corrupt value */ }
}

function areaFields() {
  if (!S.area) return [];
  const [w, s, e, n] = S.area.bbox;
  return S.props.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n);
}

function stat(vals, d) {
  const v = vals.filter(isNum).sort((a, b) => a - b);
  if (!v.length) return null;
  const q = (f) => v[Math.min(v.length - 1, Math.floor(f * (v.length - 1)))];
  return { n: v.length, min: v[0], med: q(0.5), max: v[v.length - 1],
           mean: v.reduce((a, b) => a + b, 0) / v.length, d: d };
}

function statRow(label, st, unit) {
  if (!st) return '<dt>' + label + '</dt><dd>' + cell(null, t('missing')) + '</dd>';
  const d = st.d === undefined ? 1 : st.d;
  return '<dt>' + label + '</dt><dd>' + st.min.toFixed(d) + RANGE_SEP + st.max.toFixed(d)
    + ' ' + (unit || '') + '  (med ' + st.med.toFixed(d) + ')</dd>';
}

function renderArea() {
  const el = $('area-summary');
  // The dedicated module renders the full farm report. The block below is the
  // fallback for when that module has not loaded.
  if (window.AreaReport && S.area && el) {
    const [w, s, e, n] = S.area.bbox;
    const srcEl = $('area-src');
    if (srcEl) {
      srcEl.textContent = w.toFixed(4) + ', ' + s.toFixed(4) + '  to  '
        + e.toFixed(4) + ', ' + n.toFixed(4);
    }
    try {
      const second = document.querySelector('#panel-area .box:nth-child(2)');
      if (second) second.hidden = true;
      window.AreaReport.render(el, {
        bbox: S.area.bbox, fields: areaFields(),
        centre: { lat: (s + n) / 2, lon: (w + e) / 2 },
        hasModel: S.manifest.available.predictions === true,
        hasLabels: S.manifest.available.labels === true,
      });
      return;
    } catch (err) {
      el.innerHTML = emptyState('report error', String(err && err.message || err));
      return;
    }
  }
  const srcEl = $('area-src');
  if (!el) return;
  if (!S.area) {
    el.innerHTML = emptyState(t('area.none'), t('area.nonehelp'));
    if (srcEl) srcEl.textContent = '';
    $('area-ndvi').innerHTML = '';
    $('area-book').innerHTML = '';
    return;
  }
  const [w, s, e, n] = S.area.bbox;
  // Ground size of the box. One degree of latitude is about 111.32 km, and a
  // degree of longitude shrinks with the cosine of the latitude.
  const midLat = (s + n) / 2;
  const kmX = Math.abs(e - w) * 111.32 * Math.cos(midLat * Math.PI / 180);
  const kmY = Math.abs(n - s) * 111.32;
  const ha = kmX * kmY * 100;
  if (srcEl) {
    srcEl.textContent = w.toFixed(4) + ', ' + s.toFixed(4) + '  to  '
      + e.toFixed(4) + ', ' + n.toFixed(4);
  }

  const f = areaFields();
  const sizeLine = '<dl class="kv"><dt>' + t('area.size') + '</dt><dd>'
    + kmX.toFixed(2) + ' x ' + kmY.toFixed(2) + ' km, ' + ha.toFixed(0) + ' ha</dd>'
    + '<dt>' + t('area.fields') + '</dt><dd>' + f.length + '</dd></dl>';

  if (!f.length) {
    el.innerHTML = sizeLine + emptyState(t('area.none'), t('area.empty'));
    $('area-ndvi').innerHTML = '';
    $('area-book').innerHTML = '';
    return;
  }

  const lab = f.filter((p) => p.is_labelled === true || p.is_labelled === 1);
  const failed = lab.filter((p) => p.failed_2023 === 1);
  const never = f.filter((p) => p.outcome_2023 === 'never_planted');
  const risks = f.map((p) => p.risk).filter(isNum);
  const topRisk = f.filter((p) => isNum(p.risk)).sort((a, b) => b.risk - a.risk)[0];
  const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';

  el.innerHTML = sizeLine
    + '<dl class="kv" style="margin-top:10px">'
    + kv(t('area.labelled'), lab.length)
    + kv(t('area.failed'), lab.length ? failed.length : cell(null, why('labels')))
    + kv(t('area.rate'), lab.length
        ? (100 * failed.length / lab.length).toFixed(1) + '%' : cell(null, why('labels')))
    + kv(t('area.never'), never.length)
    + kv(t('area.meanrisk'), risks.length
        ? (risks.reduce((a, b) => a + b, 0) / risks.length).toFixed(3)
        : cell(null, why('predictions')))
    + kv(t('area.maxrisk'), topRisk
        ? esc(topRisk.point_id) + '  ' + fmt(topRisk.risk, 3) : cell(null, why('predictions')))
    + '</dl>'
    + '<dl class="kv" style="margin-top:10px">'
    + statRow(t('area.pos'), stat(f.map((p) => p.head_tail_position), 2), '')
    + statRow(t('area.hac'), stat(f.map((p) => p.height_above_canal_m), 1), 'm')
    + statRow(t('area.elev'), stat(f.map((p) => p.elevation_m), 1), 'm')
    + statRow(t('area.dist'), stat(f.map((p) => p.distance_to_canal_m), 0), 'm')
    + statRow(t('area.plant'), stat(f.map((p) => p.planting_doy_2023), 0), 'doy')
    + '</dl>'
    + '<p class="note" style="color:var(--faint);font-size:11px;margin-top:12px;line-height:1.6">'
    + esc(t('area.note')) + ' ' + esc(t('area.dens')) + ' '
    + (f.length ? (ha / f.length).toFixed(1) : '?') + ' ha.</p>'
    + '<table class="t" style="margin-top:10px"><thead><tr>'
    + '<th>' + t('fld.id') + '</th><th class="num">' + t('fld.risk') + '</th>'
    + '<th class="num">' + t('fld.hac') + '</th><th>' + t('fld.outcome') + '</th>'
    + '</tr></thead><tbody>'
    + f.slice(0, 40).map((p) => '<tr><td>' + esc(p.point_id) + '</td>'
      + '<td class="num">' + cell(fmt(p.risk, 3), why('predictions')) + '</td>'
      + '<td class="num">' + cell(fmt(p.height_above_canal_m, 1), t('missing')) + '</td>'
      + '<td>' + cell(p.outcome_2023, why('labels')) + '</td></tr>').join('')
    + '</tbody></table>';

  // Mean NDVI across the selected fields, both years.
  const curve = (year) => {
    const sum = new Map();
    f.forEach((p) => {
      const ser = (S.series[p.point_id] || {}).ndvi || [];
      ser.forEach((r) => {
        const v = r[1];
        if (!isNum(v)) return;
        const dt = new Date(r[0] + 'T00:00:00Z');
        if (dt.getUTCFullYear() !== year) return;
        const doy = Math.floor((dt - Date.UTC(year, 0, 1)) / 86400000) + 1;
        const cur = sum.get(doy) || [0, 0];
        sum.set(doy, [cur[0] + v, cur[1] + 1]);
      });
    });
    const xs = [...sum.keys()].sort((a, b) => a - b);
    return [xs, xs.map((x) => sum.get(x)[0] / sum.get(x)[1])];
  };
  const a22 = curve(2022), a23 = curve(2023);
  const data = alignSeries(a22, a23);
  if (data) {
    mkChart('area-ndvi', {
      cursor: { y: false }, scales: { x: { time: false } },
      axes: [Object.assign({}, AXIS, { label: t('pl.doy') }),
        Object.assign({}, AXIS, { label: t('pl.meanndvi') })],
      series: [{}, { label: '2022', stroke: '#808791', width: 1.4, spanGaps: true },
        { label: '2023', stroke: '#ffb000', width: 1.8, spanGaps: true }],
    }, data);
  } else {
    $('area-ndvi').innerHTML = emptyState(t('area.none'), why('ndvi_series'));
  }

  // Transplanting dates of the selected fields.
  const bins = {};
  f.forEach((p) => {
    if (!isNum(p.planting_doy_2023)) return;
    const wk = Math.floor((p.planting_doy_2023 - 1) / 7) * 7 + 1;
    bins[wk] = (bins[wk] || 0) + 1;
  });
  const xs = Object.keys(bins).map(Number).sort((a, b) => a - b);
  if (xs.length) {
    mkChart('area-book', {
      cursor: { y: false }, scales: { x: { time: false } },
      axes: [Object.assign({}, AXIS, { label: t('pl.doy') }),
        Object.assign({}, AXIS, { label: t('area.plant') })],
      series: [{}, { label: '2023', stroke: '#ffb000', fill: 'rgba(255,176,0,0.40)',
        width: 1, paths: uPlot.paths.bars({ size: [0.5, 18] }) }],
    }, [xs, xs.map((x) => bins[x])]);
  } else {
    $('area-book').innerHTML = emptyState(t('area.none'), why('labels'));
  }
}

/* =======================================================================
   CONDITIONS
   Live context around the prediction. Clearly separated from the model.
   ===================================================================== */
function renderContext() {
  const C = S.context;
  const W = $('ctx-weather'), A = $('ctx-air'), H = $('ctx-hazard');
  if (!W) return;
  if (!C) {
    const msg = 'context.json has not been built. Run python src/fetch_context.py';
    W.innerHTML = emptyState('no data', msg);
    A.innerHTML = emptyState('no data', msg);
    H.innerHTML = emptyState('no data', msg);
    return;
  }
  const kv = (k, v) => '<dt>' + k + '</dt><dd>' + v + '</dd>';
  const note = (s) => '<p class="note" style="color:var(--faint);font-size:11px;margin-top:10px;'
    + 'line-height:1.6">' + esc(s) + '</p>';

  // Readings carry a timestamp and are flagged when they go stale. Calling a
  // six-hour-old snapshot "live" would be a lie told by the interface.
  const ageH = C.generated_utc
    ? (Date.now() - Date.parse(C.generated_utc)) / 3600000 : null;
  const stale = ageH !== null && ageH > 6;
  const freshness = '<dl class="kv" style="margin-bottom:8px">'
    + kv(t('ctx.fetched'), C.generated_utc
        ? esc(C.generated_utc.replace('T', ' ').replace('+00:00', 'Z')) : cell(null))
    + kv(t('ctx.age'), ageH === null ? cell(null)
        : '<span style="color:' + (stale ? 'var(--warn)' : 'var(--ok)') + '">'
          + (ageH < 1 ? Math.round(ageH * 60) + ' min' : ageH.toFixed(1) + ' h') + '</span>')
    + '</dl>'
    + (stale ? note(t('ctx.stale')).replace('class="note"', 'class="warn-note"') : note(t('ctx.snapshot')));

  // ---- water balance and weather
  const w = C.weather;
  if (!w) {
    W.innerHTML = emptyState('unavailable', t('ctx.unavailable'));
  } else {
    const i = w.today_index;
    const bal = w.past14_balance_mm;
    const colour = bal < 0 ? 'var(--bad)' : 'var(--ok)';
    W.innerHTML = freshness + '<dl class="kv">'
      + kv(t('ctx.rain14'), w.past14_rain_mm + ' mm')
      + kv(t('ctx.et14'), w.past14_et0_mm + ' mm')
      + kv(t('ctx.bal'), '<span style="color:' + colour + '">'
          + (bal > 0 ? '+' : '') + bal + ' mm</span>')
      + kv(t('ctx.wind'), (w.wind_max_kmh[i] != null ? w.wind_max_kmh[i] + ' km/h ' : '')
          + (w.wind_dir_compass[i] || ''))
      + kv(t('ctx.tmax'), (w.temp_max_c[i] != null ? w.temp_max_c[i] + ' C' : '-'))
      + '</dl>' + note(t('ctx.balnote'));
    const xs = w.dates.map((d, k) => k);
    mkChartInto(W, 'ctx-chart-w', {
      cursor: { y: false }, scales: { x: { time: false } },
      axes: [Object.assign({}, AXIS, { label: 'day index, 14 past then 7 ahead' }),
        Object.assign({}, AXIS, { label: 'mm' })],
      series: [{},
        { label: 'rain', stroke: '#4a7fb5', fill: 'rgba(74,127,181,0.35)', width: 1,
          paths: uPlot.paths.bars({ size: [0.6, 14] }) },
        { label: 'ET0', stroke: '#ffb000', width: 1.6 }],
    }, [xs, w.precipitation_mm, w.et0_mm]);
  }

  // ---- air quality and fires
  const a = C.air_quality, fr = C.fires;
  if (!a && !fr) {
    A.innerHTML = emptyState('unavailable', t('ctx.unavailable'));
  } else {
    let html = freshness + '<dl class="kv">';
    if (a) {
      const ratio = a.pm2_5_vs_who;
      const col = ratio == null ? 'inherit' : (ratio > 3 ? 'var(--bad)'
        : ratio > 1 ? 'var(--warn)' : 'var(--ok)');
      html += kv(t('ctx.pm25'), '<span style="color:' + col + '">'
          + cell(a.pm2_5_now) + ' ug/m3</span>')
        + kv(t('ctx.whoratio'), cell(ratio ? ratio + 'x' : null))
        + kv(t('ctx.pm10'), cell(a.pm10_now) + ' ug/m3')
        + kv(t('ctx.dust'), cell(a.dust_now) + ' ug/m3')
        + kv(t('ctx.pmpeak'), cell(a.pm2_5_peak_forecast) + ' ug/m3');
    }
    if (fr) {
      html += kv(t('ctx.fires'), fr.detections_in_radius)
        + kv(t('ctx.upwind'), fr.upwind_detections)
        + kv(t('ctx.nearest'), cell(fr.nearest_km) + ' km')
        + kv(t('ctx.frp'), cell(fr.upwind_frp_mw) + ' MW');
    }
    html += '</dl>';
    if (fr && fr.by_bearing) {
      html += '<table class="t" style="margin-top:10px"><thead><tr><th>' + esc(t('pl.bearing')) + '</th>'
        + '<th class="num">' + esc(t('pl.fires')) + '</th></tr></thead><tbody>'
        + Object.entries(fr.by_bearing).slice(0, 8).map((kvp) =>
          '<tr><td>' + esc(kvp[0]) + '</td><td class="num">' + kvp[1] + '</td></tr>').join('')
        + '</tbody></table>';
    }
    A.innerHTML = html + note(a ? a.note : '') + note(t('ctx.firenote'));
    if (a && a.pm2_5) {
      mkChartInto(A, 'ctx-chart-a', {
        cursor: { y: false }, scales: { x: { time: false } },
        axes: [Object.assign({}, AXIS, { label: 'hour index, 7 days past then 3 ahead' }),
          Object.assign({}, AXIS, { label: 'ug/m3' })],
        series: [{}, { label: 'PM2.5', stroke: '#ff5a5f', width: 1.4 },
          { label: 'PM10', stroke: '#8a929d', width: 1.2 }],
      }, [a.pm2_5.map((v, k) => k), a.pm2_5, a.pm10]);
    }
  }

  // ---- earthquakes
  const q = C.earthquakes;
  if (!q) {
    H.innerHTML = emptyState('unavailable', t('ctx.unavailable'));
  } else {
    H.innerHTML = freshness + '<dl class="kv">'
      + kv(t('ctx.quakes'), q.count)
      + kv(t('ctx.largest'), 'M' + cell(q.largest_magnitude))
      + kv(t('ctx.qnearest'), cell(q.nearest_km) + ' km')
      + '</dl>'
      + '<table class="t" style="margin-top:10px"><thead><tr><th class="num">M</th>'
      + '<th class="num">km</th><th>' + esc(t('pl.dir')) + '</th><th>' + esc(t('pl.place')) + '</th><th class="num">MMI</th>'
      + '</tr></thead><tbody>'
      + (q.events || []).slice(0, 12).map((e) => '<tr>'
        + '<td class="num">' + cell(e.magnitude) + '</td>'
        + '<td class="num">' + cell(e.distance_km) + '</td>'
        + '<td>' + esc(e.bearing || '') + '</td>'
        + '<td style="white-space:normal">' + esc(e.place || '') + '</td>'
        + '<td class="num">' + cell(e.usgs_mmi, t('ctx.quakenote')) + '</td></tr>').join('')
      + '</tbody></table>' + note(t('ctx.quakenote')) + note(t('ctx.scope'));
  }
}

/** Append a chart container to a panel body and draw into it. */
function mkChartInto(parent, id, opts, data) {
  let host = $(id);
  if (!host) {
    host = document.createElement('div');
    host.id = id;
    host.style.height = '150px';
    host.style.marginTop = '12px';
    parent.appendChild(host);
  }
  mkChart(id, opts, data);
}

/* Shared helpers, exposed so the feature modules in web/js can render in the
   same visual language without duplicating any of it. */
window.TG = {
  get state() { return S; },
  t: (k) => t(k), esc, cell, fmt, isNum, emptyState, mkChart, AXIS,
  RISK_COLORS, RISK_SIZES, RANGE_SEP, DASH,
  get lang() { return typeof LANG === 'string' ? LANG : 'en'; },
};

/* ------------------------------------------------------- panels and keys */
/* Main menu, in this order (keys 1 to 8 follow it).
   1 Shortfall map #map, 2 Districts #districts, 3 Desa (page desa/),
   4 Indramayu pilot (2023) #pilot or #pilot/<sub>, 5 My field #field,
   6 Model #model, 7 Evidence #evidence, 8 Data (page data.html).
   The pilot has its own row of 7 sub-tabs. Old links still work.
   #1 map, #2 districts, #3 model, #4 evidence, #5 field, #sawah field. */
const JAVA_PANELS = ['panel-java', 'panel-jdist', 'panel-jmodel', 'panel-jevid', 'panel-jfield'];
const ROUTES = { map: 'panel-java', districts: 'panel-jdist', field: 'panel-jfield', model: 'panel-jmodel', evidence: 'panel-jevid' };
const LEGACY = { 1: 'map', 2: 'districts', 3: 'model', 4: 'evidence', 5: 'field', sawah: 'field' };
const PILOT_SUBS = ['map', 'book', 'field', 'area', 'context', 'model', 'evidence'];
const MENU_KEYS = ['map', 'districts', 'desa/', 'pilot', 'field', 'model', 'evidence', 'data.html'];
const openStudy = () => showPanel(S.studyPanel || 'panel-map');

/** The hash that opens a panel, for sharing. */
function routeOf(id) {
  const main = Object.keys(ROUTES).find((k) => ROUTES[k] === id);
  if (main) return main;
  const sub = id.replace(/^panel-/, '');
  return PILOT_SUBS.indexOf(sub) >= 0 ? (sub === 'map' ? 'pilot' : 'pilot/' + sub) : null;
}

/* Keep the address in step with what is open, without adding history entries,
   so a link copied from the address bar opens the same view. */
function syncHash(id) {
  const r = routeOf(id);
  if (!r || (window.location.hash || '').slice(1) === r) return;
  try { history.replaceState(history.state, '', '#' + r); } catch (e) { /* file:// or sandbox */ }
}

/** Open a route: a menu hash, a pilot sub-tab or a legacy hash. Returns false if unknown. */
function openRoute(raw) {
  const h = decodeURIComponent(String(raw || '')).replace(/^#/, '').replace(/\/+$/, '').toLowerCase();
  if (!h) return false;
  const r = LEGACY[h] || h;
  if (ROUTES[r]) { showPanel(ROUTES[r]); return true; }
  if (r === 'pilot') { openStudy(); return true; }
  const m = r.match(/^pilot\/([a-z]+)$/);
  if (m && PILOT_SUBS.indexOf(m[1]) >= 0) { showPanel('panel-' + m[1]); return true; }
  /* #desa or #desa/<kode> on the main site opens the Desa page. */
  if (r === 'desa' || r.indexOf('desa/') === 0) {
    window.location.assign('desa/' + (r.length > 5 ? '#' + String(raw).replace(/^#?desa\//i, 'desa/') : ''));
    return true;
  }
  return false;
}

/* Menu cue on narrow screens: fade the edge that has more items behind it. */
function updateMenuCue() {
  ['tabs', 'subtabs'].forEach((id) => {
    const nav = $(id);
    if (!nav) return;
    const more = nav.scrollWidth - nav.clientWidth > 2;
    nav.dataset.moreLeft = String(more && nav.scrollLeft > 2);
    nav.dataset.moreRight = String(more && nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 2);
  });
}

/** Bring the open item into view in a row that scrolls sideways. */
function revealInRow(b) {
  const row = b.parentElement;
  if (!row || row.scrollWidth <= row.clientWidth || !row.offsetParent) return;
  const l = b.offsetLeft - row.offsetLeft;
  if (l < row.scrollLeft || l + b.offsetWidth > row.scrollLeft + row.clientWidth) row.scrollLeft = Math.max(0, l - 24);
}

function showPanel(id) {
  document.querySelectorAll('.panel').forEach((p) =>
    p.setAttribute('data-active', String(p.id === id)));
  const study = !JAVA_PANELS.includes(id);
  if (study) { S.studyPanel = id; ensurePilot(); }
  /* The menu marks the open item. The Indramayu pilot item stays visible at all times. */
  document.querySelectorAll('#tabs a.tab').forEach((b) => {
    const on = b.dataset.group ? study : (!!b.dataset.panel && b.dataset.panel === id);
    if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.querySelectorAll('#subtabs button').forEach((b) =>
    b.setAttribute('aria-selected', String(b.dataset.panel === id)));
  // The status bar and the second row of tabs follow the part of the site that is open.
  document.body.dataset.scope = study ? 'indramayu' : 'java';
  document.querySelectorAll('#tabs a.tab[aria-current], #subtabs button[aria-selected="true"]').forEach(revealInRow);
  syncHash(id);
  updateMenuCue();
  resizeCharts();
  if (id === 'panel-java' && window.JavaMap) JavaMap.resize();
  if (id === 'panel-jfield' && window.Sawah && !S.sawahShown) { S.sawahShown = true; Sawah.render(); }
  if (id === 'panel-map' && S.map) {
    S.map.resize();
    // The field map is created while its tab is hidden, so it is fitted to
    // the study area the first time it is shown.
    if (!S.mapFitted && S.manifest) {
      S.mapFitted = true;
      const b = S.manifest.aoi_bbox_w_s_e_n;
      S.map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 24, duration: 0 });
    }
  }
}

function applyCommand(raw) {
  const q = raw.trim().toLowerCase();
  let note = null;
  if (!q || q === 'clear') {
    S.filter = null;
  } else if (['head', 'middle', 'tail'].indexOf(q) >= 0) {
    S.filter = { kind: 'position', value: q };
  } else if (['failed', 'healthy'].indexOf(q) >= 0) {
    if (S.manifest.available.labels !== true) {
      S.filter = null;
      note = 'NO LABELS YET';
    } else {
      S.filter = { kind: 'outcome', value: q };
    }
  } else {
    const hit = S.props.find((p) => p.point_id.toLowerCase() === q);
    if (hit) {
      S.filter = null;
      selectField(hit.point_id, true);
    } else {
      S.filter = { kind: 'none', value: q };
      note = 'No match for ' + raw.trim();
    }
  }
  const chip = $('filterchip');
  if (note) {
    chip.hidden = false;
    chip.textContent = note + '  (/clear)';
  } else if (S.filter) {
    chip.hidden = false;
    chip.textContent = 'Filter ' + S.filter.value + '   (/clear)';
  } else {
    chip.hidden = true;
  }
  refreshMap();
  renderSide();
}


/* ---------------------------------------------------------------------------
   THEME AND EXPORT

   Two things an operator expects and the terminal did not offer. A light
   palette, because this is read on a phone in daylight as often as on a desk,
   and a way to get the ranking out, because a risk map nobody can carry to a
   meeting is a demonstration rather than a tool.
--------------------------------------------------------------------------- */

/** Apply a palette and remember it. 'system' defers to the operating system. */
function setTheme(mode) {
  const root = document.documentElement;
  if (mode === 'system') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', mode);
  try { localStorage.setItem('tg-theme', mode); } catch (e) { /* private window */ }
  const btn = $('theme-toggle');
  if (btn) {
    const dark = mode === 'dark'
      || (mode === 'system' && !window.matchMedia('(prefers-color-scheme: light)').matches);
    /* The button names the palette it switches to, so it is an action, not an on/off switch. */
    btn.textContent = t(dark ? 'ui.toLight' : 'ui.toDark');
    btn.dataset.dark = String(dark);
    btn.removeAttribute('aria-pressed');
  }
  if (S.map && S.map.resize) setTimeout(() => S.map.resize(), 60);
  Object.values(S.charts || {}).forEach((c) => { if (c && c.redraw) c.redraw(false); });
  if (window.JavaMap) JavaMap.refresh();
}

/** Restore the saved palette.
 *
 * Order of authority: what this viewer last chose, then whatever the page was
 * served with, then the operating system. The middle case matters because a
 * deployment can ship data-theme on the root element to pick a default, and
 * an earlier version of this function silently erased it on load.
 */
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('tg-theme'); } catch (e) { /* private window */ }
  const served = document.documentElement.getAttribute('data-theme');
  setTheme(saved || served || 'system');
}

/** One CSV cell, quoted only when it has to be. */
function csvCell(v) {
  if (v === null || v === undefined || v === '') return '';
  const s = String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

/* The columns an irrigation officer would actually use, in the order they
   would read them. Risk first, because the point of the file is a visit list. */
const CSV_COLUMNS = [
  ['risk_rank', 'risk rank'],
  ['risk', 'predicted risk'],
  ['point_id', 'field id'],
  ['lat', 'latitude'],
  ['lon', 'longitude'],
  ['head_tail_position', 'canal position 0 head 1 tail'],
  ['height_above_canal_m', 'height above canal m'],
  ['distance_to_canal_m', 'distance to canal m'],
  ['elevation_m', 'elevation m'],
  ['planting_doy_2023', 'transplanted day of year 2023'],
  ['peak_ndvi_2023', 'peak NDVI 2023'],
  ['peak_ndvi_2022', 'peak NDVI 2022'],
  ['ndvi_ratio', 'NDVI ratio'],
  ['outcome_2023', 'outcome 2023'],
];
/* The same four measured columns for the 2026 view. */
const CSV_2026 = {
  planting_doy_2023: ['planting_doy_2026', 'transplanted day of year 2026'],
  peak_ndvi_2023: ['peak_ndvi_2026', 'peak NDVI 2026'],
  peak_ndvi_2022: ['peak_ndvi_2025', 'peak NDVI 2025'],
  ndvi_ratio: ['ndvi_ratio_2026', 'NDVI ratio 2026'],
  outcome_2023: ['outcome_2026', 'outcome 2026'],
};

/** Download the fields currently shown, highest risk first. */
function exportCsv() {
  const season = S.season || '2023', now = season === '2026';
  /* The fields the map shows. In 2026 only the fields scored for 2026. */
  const rows = (S.props || []).filter((p) => visible(p) && (!now || isNum(p.risk_2026)));
  if (!rows.length) { alert('No fields are currently shown.'); return; }
  const score = (p) => { const v = riskOf(p); return v === null || v === undefined ? -1 : v; };
  const ranked = rows.slice().sort((a, b) => score(b) - score(a));
  const cols = CSV_COLUMNS.map((c) => (c[0] === 'risk' ? ['risk', now ? 'predicted risk 2026 (LightGBM)' : 'predicted risk 2023 (logistic regression)'] : (now && CSV_2026[c[0]]) || c));
  const head = cols.map((c) => csvCell(c[1])).join(',');
  const body = ranked.map((p) =>
    cols.map((c) => csvCell(c[0] === 'risk' ? riskOf(p) : c[0] === 'risk_rank' ? (rankOf(p) || {}).r : c[0] === 'outcome_2026' ? outcomeOf(p) : p[c[0]])).join(',')).join('\n');
  // A short provenance header, so the file still explains itself once it has
  // been mailed on and separated from the interface that produced it.
  const note = [
    '# TailGuard risk ranking, ' + ranked.length + ' fields',
    '# Indramayu, West Java. Features dated up to 31 August ' + season + '; planting dates are confirmed with radar up to 60 days later. The outcome window opens 1 July ' + season + '.',
    now ? '# LightGBM model trained on the 2023 season. Only the fields scored for 2026 are listed, and only 7 of them failed, so this list is a demonstration.'
      : '# Logistic regression, the 2023 pilot model. Fields without a score have no rank.',
    '# Higher risk means more likely to fail. Generated ' + new Date().toISOString(),
  ].join('\n');
  const blob = new Blob([note + '\n' + head + '\n' + body + '\n'],
    { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'tailguard_risk_' + (S.season || '2023') + '.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function wire() {
  initTheme();
  const tt = $('theme-toggle');
  if (tt) {
    tt.addEventListener('click', () => {
      const dark = document.documentElement.getAttribute('data-theme') === 'dark'
        || (!document.documentElement.hasAttribute('data-theme')
            && !window.matchMedia('(prefers-color-scheme: light)').matches);
      setTheme(dark ? 'light' : 'dark');
    });
  }
  const ex = $('export-csv');
  if (ex) ex.addEventListener('click', exportCsv);
  /* Menu links. In-page items open without a reload; Desa and Data are pages.
     A click with a modifier key keeps the browser's own behaviour (new tab). */
  document.querySelectorAll('#tabs a.tab[data-route]').forEach((b) =>
    b.addEventListener('click', (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      if (b.dataset.group) openStudy(); else showPanel(b.dataset.panel);
    }));
  document.querySelectorAll('#subtabs button').forEach((b) =>
    b.addEventListener('click', () => showPanel(b.dataset.panel)));
  ['tabs', 'subtabs'].forEach((id) => {
    const nav = $(id);
    if (nav) nav.addEventListener('scroll', updateMenuCue, { passive: true });
  });
  ['risk', 'outcome', 'position'].forEach((m) =>
    $('mode-' + m).addEventListener('click', () => setMode(m)));
  BASEMAP_KEYS.forEach((k) => {
    const b = $('base-' + k);
    if (b) b.addEventListener('click', () => setBasemap(k));
  });
  ['2023', '2026'].forEach((y) => {
    const b = $('season-' + y);
    if (b) b.addEventListener('click', () => setSeason(y));
  });
  const mh = $('mode-height');
  if (mh) mh.addEventListener('click', () => setMode('height'));
  const sel = $('tool-select');
  if (sel) sel.addEventListener('click', () => setSelecting(!S.selecting));
  const fires = $('tool-fires');
  if (fires) fires.addEventListener('click', () => setFires(!S.showFires));
  const ac = $('area-clear');
  if (ac) {
    ac.addEventListener('click', () => {
      S.area = null;
      saveArea();
      const second = document.querySelector('#panel-area .box:nth-child(2)');
      if (second) second.hidden = false;
      const src = S.map && S.map.getSource ? S.map.getSource('selbox') : null;
      if (src) src.setData({ type: 'FeatureCollection', features: [] });
      renderArea();
    });
  }
  ['en', 'id'].forEach((l) => {
    const b = $('lang-' + l);
    if (b) b.addEventListener('click', () => setLang(l, rerenderAll));
  });

  const wrap = $('cmdwrap');
  const input = $('cmdinput');
  const open = () => { wrap.setAttribute('data-open', 'true'); input.value = ''; input.focus(); };
  const close = () => { wrap.setAttribute('data-open', 'false'); input.blur(); };

  /* Notes: the explanatory paragraphs under tables and charts. Off by default. */
  const notesBtn = $('notes-toggle');
  const setNotes = (on) => {
    document.body.dataset.notes = on ? 'on' : 'off';
    notesBtn.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem('tg-notes', on ? 'on' : 'off'); } catch (e) { /* private window */ }
  };
  let notesSaved = null;
  try { notesSaved = localStorage.getItem('tg-notes'); } catch (e) { /* private window */ }
  setNotes(notesSaved === 'on');
  notesBtn.addEventListener('click', () => setNotes(document.body.dataset.notes !== 'on'));

  const find = $('find-input');
  document.addEventListener('keydown', (e) => {
    if (e.target === input) {
      if (e.key === 'Enter') { applyCommand(input.value); close(); }
      if (e.key === 'Escape') close();
      return;
    }
    if (e.target === find || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === '/' && document.body.dataset.scope === 'java') { e.preventDefault(); find.focus(); return; }
    if (e.key === '/') { e.preventDefault(); open(); return; }
    if (e.key === 'Escape') { if (S.selecting) setSelecting(false); close(); return; }
    if (e.key >= '1' && e.key <= '8' && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const go = MENU_KEYS[Number(e.key) - 1];
      if (go.indexOf('.') > 0 || go.slice(-1) === '/') window.location.assign(go); else openRoute(go);
    }
  });
  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
  window.addEventListener('resize', () => { resizeCharts(); updateMenuCue(); });
}

wire();
/* Static labels in the saved language. load() used to do this at start. */
document.documentElement.lang = LANG;
applyStaticText();
/* The Indramayu pilot files (about 7 MB, most of it data/series.json) load only
   when the pilot is first opened, so phones that open on the Java map do not
   wait for them. */
var pilotLoad = null;
function ensurePilot() {
  if (!pilotLoad) {
    pilotLoad = load().catch(() => { S.manifest = null; pilotFail(true); }).then(() => {
      S.pilotReady = !!S.manifest;
      if (!S.pilotReady) pilotLoad = null;   // try again on the next open
      const cur = document.querySelector('.panel[data-active="true"]');
      if (S.pilotReady && cur && !JAVA_PANELS.includes(cur.id)) showPanel(cur.id);
    });
  }
  return pilotLoad;
}
if (window.JavaMap) {
  JavaMap.mount({
    panels: { map: $('panel-java'), districts: $('panel-jdist'), model: $('panel-jmodel'), evidence: $('panel-jevid') },
    base: 'java/', lang: () => LANG, openStudy,
    find: { input: $('find-input'), list: $('find-list') },
    showMap: () => showPanel('panel-java'), showDistricts: () => showPanel('panel-jdist'),
  });
}
/* A link such as index.html#model, #pilot/area or an old #3 opens that view. */
function openFromHash() {
  openRoute(window.location.hash);
}
openFromHash();
updateMenuCue();
/* Web fonts change the label widths, so the fade is checked again once they are in. */
if (document.fonts && document.fonts.ready) document.fonts.ready.then(updateMenuCue);
window.addEventListener('load', updateMenuCue);
if (window.ResizeObserver) ['tabs', 'subtabs'].forEach((id) => { if ($(id)) new ResizeObserver(updateMenuCue).observe($(id)); });
window.addEventListener('hashchange', openFromHash);

/* Offline app. The service worker at the site root keeps the app files and the
   data already seen, so the site opens without a signal after one visit. */
if ('serviceWorker' in navigator && /^https?:$/.test(window.location.protocol)) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { scope: './' }).then((reg) => {
      /* Files fetched before the worker took control (the first visit) are
         handed to it once, so they are kept too. Repeated after data loads late. */
      const send = () => {
        const sw = reg.active || navigator.serviceWorker.controller;
        if (!sw) return;
        const here = new URL('./', window.location.href).href;
        const urls = performance.getEntriesByType('resource').map((r) => r.name)
          .filter((u) => u.indexOf(here) === 0 || /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(u));
        urls.push(window.location.href.split('#')[0]);
        sw.postMessage({ type: 'keep', urls });
      };
      navigator.serviceWorker.ready.then(() => { send(); setTimeout(send, 15000); });
    }).catch(() => { /* offline app is optional */ });
  });
}
