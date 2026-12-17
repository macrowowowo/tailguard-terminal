/* Java risk map: every cell scored in the held-out test, with the regional
 * scores beside it. It is the first tab of the main page.
 *
 * Data files (see tools/build_java_map.py):
 *   data/java.json              scores per region, cutoff and season
 *   data/cells/index.json       origin and size of each cell file
 *   data/cells/overview_Y.bin   a sample of every region, for the wide view
 *   data/cells/TILE_Y.bin       every scored cell of one region and season
 *
 * Use: JavaMap.mount(panelElement, { base: 'java/', lang: () => 'en', openStudy: fn })
 *      JavaMap.refresh()  after a language or theme change
 *      JavaMap.resize()   after the panel becomes visible
 */
(function () {
'use strict';

let BASE = '';
let getLang = () => 'en';
let openStudy = null;
/* Centre of the 11 km Indramayu study area (data/manifest.json, aoi_bbox). */
const STUDY = [108.27, -6.55];


const $ = (id) => document.getElementById('jv-' + id);
const RISK = ['#1f6f54', '#35997a', '#ffb000', '#f0701e', '#ff5a5f'];
const SIZE = [0.7, 0.8, 1.0, 1.25, 1.5];
const DETAIL_ZOOM = 8.6;
const JAVA_BOUNDS = [[105.0, -8.9], [114.4, -5.6]];
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const BASEMAPS = {
  sat: { tiles: [ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, Maxar, Earthstar Geographics', maxzoom: 18 },
  street: { tiles: [ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors', maxzoom: 18 },
  dark: { tiles: [ESRI + 'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors', maxzoom: 16 },
  none: { tiles: null, attribution: '', maxzoom: 20 },
};

const T = {
  en: {
    'sb.where': 'Java, dry-season crop shortfall', 'sb.regions': 'Regions', 'sb.seasons': 'Seasons tested',
    'sb.cells': 'Cells scored', 'sb.frozen': 'Test rules fixed',
    'map.title': 'Risk map, 10 regions of Java', 'map.src': 'Sentinel-2, Copernicus DEM, ESA WorldCover. Ranking uses data to 30 June.',
    'mode.rank': 'Model ranking', 'mode.outcome': 'Observed outcome', 'map.all': 'All of Java',
    'base.sat': 'Satellite', 'base.street': 'Street', 'base.dark': 'Dark', 'base.none': 'Plain',
    'side.legend': 'Legend', 'side.regions': 'Regions', 'side.lead': 'Score by data cutoff', 'side.limits': 'Limits', 'side.method': 'Method',
    'leg.rank': 'Model rank within the region', 'leg.q': ['Lowest 20%', '20 to 40%', '40 to 60%', '60 to 80%', 'Highest 20%'],
    'leg.outcome': 'Dry-season crop, July to November', 'leg.short': 'Shortfall (peak greenness below 60% of usual)', 'leg.normal': 'Normal',
    'leg.home': 'Home study area, not scored', 'home.open': 'Indramayu field study',
    'leg.note.wide': 'Zoomed out, the map shows a sample of 3,500 cells per region. Zoom into a region to load every scored cell (80 m).',
    'leg.note.detail': 'Showing every scored cell in view. Each dot is one 80 m cell of rice land.',
    'tbl.region': 'Region', 'tbl.c1': '1 Jun', 'tbl.c2': '30 Jun', 'tbl.mean': 'Mean of 10',
    'tbl.note': 'AUC of the model, with the best single-feature rule in grey. The last column is the model at 30 June in the season shown. Click a region to zoom to it.',
    'lead.note': 'Mean of 10 regions; the band is the 95% range. From 15 July the season being scored has started, so those points are monitoring, not forecasts.',
    'lead.model': 'Model', 'lead.rule': 'Best single rule', 'lead.fc': 'Before the season', 'lead.nc': 'Season under way',
    'pop.rank': 'Model rank', 'pop.out': 'Outcome', 'note.loading': 'Loading cells', 'note.none': 'This region was not scored in',
    'foot.data': 'Contains modified Copernicus Sentinel data (ESA). Copernicus DEM. ESA WorldCover 2021. Basemap: Esri.',
    'foot.ai': 'Code written with an AI coding assistant. Results are shown as they came out of one run.',
    limits: [
      '84% of flagged cells had no July to November crop at all. 16% were planted and then lost.',
      'In a normal year the model scores about the same (0.83). It finds land that skips the dry-season crop, not drought damage in particular.',
      'Labels come from satellite only. A blind ground check of 60 spots near Tasikmalaya is planned.',
      'At 30 June the margin over the best single rule is small (+0.033, range +0.001 to +0.066), and the season window opens the next day. The 1 June result has a month of gap.',
      'Jember scored 0.51 at 30 June (one season, 109 shortfall cells).',
    ],
    method: [
      'The test rules were written to a dated file on 16 December 2026, before any result existed.',
      'Each region and season is scored by a model trained only on other regions and other seasons. Training cells within 20 km are removed.',
      'The comparison is the best single-feature rule, chosen on the training regions.',
      'The model sees greenness and wetness up to the cutoff, neighbourhood values and elevation. It gets no coordinates.',
    ],
  },
  id: {
    'sb.where': 'Jawa, kekurangan tanam musim kemarau', 'sb.regions': 'Wilayah', 'sb.seasons': 'Musim diuji',
    'sb.cells': 'Sel dinilai', 'sb.frozen': 'Aturan uji ditetapkan',
    'map.title': 'Peta risiko, 10 wilayah Jawa', 'map.src': 'Sentinel-2, Copernicus DEM, ESA WorldCover. Peringkat memakai data sampai 30 Juni.',
    'mode.rank': 'Peringkat model', 'mode.outcome': 'Hasil teramati', 'map.all': 'Seluruh Jawa',
    'base.sat': 'Satelit', 'base.street': 'Jalan', 'base.dark': 'Gelap', 'base.none': 'Polos',
    'side.legend': 'Legenda', 'side.regions': 'Wilayah', 'side.lead': 'Skor menurut batas data', 'side.limits': 'Keterbatasan', 'side.method': 'Metode',
    'leg.rank': 'Peringkat model di dalam wilayah', 'leg.q': ['20% terendah', '20 sampai 40%', '40 sampai 60%', '60 sampai 80%', '20% tertinggi'],
    'leg.outcome': 'Tanaman musim kemarau, Juli sampai November', 'leg.short': 'Kekurangan (puncak kehijauan di bawah 60% dari biasanya)', 'leg.normal': 'Normal',
    'leg.home': 'Wilayah studi awal, tidak dinilai', 'home.open': 'Studi petak Indramayu',
    'leg.note.wide': 'Pada tampilan jauh, peta menampilkan contoh 3.500 sel per wilayah. Perbesar satu wilayah untuk memuat semua sel yang dinilai (80 m).',
    'leg.note.detail': 'Menampilkan semua sel yang dinilai di layar. Satu titik adalah satu sel sawah 80 m.',
    'tbl.region': 'Wilayah', 'tbl.c1': '1 Jun', 'tbl.c2': '30 Jun', 'tbl.mean': 'Rata-rata 10',
    'tbl.note': 'AUC model, dengan aturan satu fitur terbaik berwarna abu-abu. Kolom terakhir adalah model pada 30 Juni untuk musim yang ditampilkan. Klik wilayah untuk memperbesar.',
    'lead.note': 'Rata-rata 10 wilayah; pita adalah rentang 95%. Mulai 15 Juli musim yang dinilai sudah berjalan, jadi titik itu pemantauan, bukan prakiraan.',
    'lead.model': 'Model', 'lead.rule': 'Aturan tunggal terbaik', 'lead.fc': 'Sebelum musim', 'lead.nc': 'Musim berjalan',
    'pop.rank': 'Peringkat model', 'pop.out': 'Hasil', 'note.loading': 'Memuat sel', 'note.none': 'Wilayah ini tidak dinilai pada',
    'foot.data': 'Memuat data Copernicus Sentinel yang diolah (ESA). Copernicus DEM. ESA WorldCover 2021. Peta dasar: Esri.',
    'foot.ai': 'Kode ditulis dengan bantuan asisten AI. Hasil ditampilkan apa adanya dari satu kali uji.',
    limits: [
      '84% sel yang ditandai tidak memiliki tanaman Juli sampai November sama sekali. 16% ditanami lalu tidak sampai panen.',
      'Pada tahun normal skor model hampir sama (0,83). Model menemukan lahan yang melewatkan tanam musim kemarau, bukan khusus kerusakan akibat kekeringan.',
      'Label hanya dari satelit. Pemeriksaan lapangan buta di 60 titik dekat Tasikmalaya sudah direncanakan.',
      'Pada 30 Juni selisih terhadap aturan tunggal terbaik kecil (+0,033, rentang +0,001 sampai +0,066), dan jendela musim dibuka keesokan harinya. Hasil 1 Juni berjarak satu bulan.',
      'Jember mendapat 0,51 pada 30 Juni (satu musim, 109 sel kekurangan).',
    ],
    method: [
      'Aturan uji ditulis ke berkas bertanggal pada 16 Desember 2026, sebelum ada hasil.',
      'Setiap wilayah dan musim dinilai oleh model yang hanya dilatih pada wilayah lain dan musim lain. Sel latih dalam jarak 20 km dibuang.',
      'Pembandingnya adalah aturan satu fitur terbaik, dipilih pada wilayah latih.',
      'Model melihat kehijauan dan kebasahan sampai batas data, nilai sekitar, dan elevasi. Model tidak diberi koordinat.',
    ],
  },
};
const CUT_LABEL = { '0601': '1 Jun', '0615': '15 Jun', '0630': '30 Jun', '0715': '15 Jul', '0731': '31 Jul', '0815': '15 Aug', '0831': '31 Aug' };
const CUT_LABEL_ID = Object.assign({}, CUT_LABEL, { '0815': '15 Agu', '0831': '31 Agu' });

const S = {
  year: 2026, mode: 'rank', base: 'sat', fitted: false,
  data: null, index: null, map: null,
  overview: {},        // year -> FeatureCollection
  detail: {},          // "TILE_YEAR" -> 'loading' | 'ready' | 'none'
  labels: [],
};
const lang = () => (T[getLang()] ? getLang() : 'en');
const t = (k) => (T[lang()][k] !== undefined ? T[lang()][k] : T.en[k]);
const num = (v, d) => {
  if (v === null || v === undefined || Number.isNaN(v)) return '\u2013';
  const s = (Math.round(v * 10 ** (d || 2) + 1e-9) / 10 ** (d || 2)).toFixed(d || 2);
  return lang() === 'id' ? s.replace('.', ',') : s;
};
const isLight = () => {
  const a = document.documentElement.getAttribute('data-theme');
  return a ? a === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
};
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ----------------------------------------------------------------- text */
function applyText() {
  if (!$('limits')) return;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = t(el.getAttribute('data-t')); });
  $('limits').innerHTML = t('limits').map((x) => '<li>' + x + '</li>').join('');
  $('method').innerHTML = t('method').map((x) => '<li>' + x + '</li>').join('');
  if (S.data) {
    const cells = $('cells');
    if (cells) cells.textContent = S.data.n_eval.toLocaleString(lang() === 'id' ? 'id-ID' : 'en-US');
    drawTable(); drawLead(); drawLegend();
    S.labels.forEach((l) => { if (l.key) l.el.textContent = t(l.key); });
  }
}

function drawLegend() {
  const rows = [];
  const dot = (c, f) => '<span class="slot"><span class="dot" style="background:' + c + ';width:' + Math.round(8 * f) + 'px;height:' + Math.round(8 * f) + 'px"></span></span>';
  if (S.mode === 'rank') {
    rows.push('<div class="row"><b>' + t('leg.rank') + '</b></div>');
    for (let q = 4; q >= 0; q--) rows.push('<div class="row">' + dot(RISK[q], SIZE[q]) + t('leg.q')[q] + '</div>');
  } else {
    rows.push('<div class="row"><b>' + t('leg.outcome') + ' ' + S.year + '</b></div>');
    rows.push('<div class="row">' + dot(RISK[4], 1.4) + t('leg.short') + '</div>');
    rows.push('<div class="row">' + dot(RISK[1], 0.8) + t('leg.normal') + '</div>');
  }
  rows.push('<div class="row"><span class="line"></span>' + t('leg.home') + '</div>');
  $('legend').innerHTML = rows.join('');
  const detail = S.map && S.map.getZoom() >= DETAIL_ZOOM;
  $('legend-note').textContent = t(detail ? 'leg.note.detail' : 'leg.note.wide');
}

function drawTable() {
  const pair = (c) => (c ? num(c.m) + ' <span class="rule">' + num(c.r) + '</span>' : '\u2013');
  const body = S.data.regions.map((r) => {
    const f = (r.folds || []).find((x) => x.year === S.year && x.ok);
    return '<tr data-tile="' + r.tile + '"><td>' + r.name + '</td><td class="num">' + pair(r.cut['0601'])
      + '</td><td class="num">' + pair(r.cut['0630']) + '</td><td class="num">' + (f ? num(f.m) : '\u2013') + '</td></tr>';
  });
  const m1 = S.data.lead.find((p) => p.cut === '0601');
  const m2 = S.data.lead.find((p) => p.cut === '0630');
  body.push('<tr class="mean"><td>' + t('tbl.mean') + '</td><td class="num">' + pair(m1) + '</td><td class="num">' + pair(m2) + '</td><td></td></tr>');
  $('region-table').querySelector('tbody').innerHTML = body.join('');
  $('th-year').textContent = S.year;
  $('region-table').querySelectorAll('tr[data-tile]').forEach((tr) => {
    tr.addEventListener('click', () => flyTo(tr.getAttribute('data-tile')));
  });
}

function drawLead() {
  const d = S.data.lead, W = 392, H = 210, m = { l: 30, r: 12, t: 22, b: 26 };
  const x = (i) => m.l + (i * (W - m.l - m.r)) / (d.length - 1);
  const y = (v) => m.t + ((1.0 - v) * (H - m.t - m.b)) / 0.5;
  const cm = isLight() ? '#257de0' : '#338ced';
  const cr = css('--faint'), grid = css('--line');
  const lab = lang() === 'id' ? CUT_LABEL_ID : CUT_LABEL;
  const first = d.findIndex((p) => p.nowcast);
  const xs = (x(first - 1) + x(first)) / 2;
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + t('side.lead') + '">';
  s += '<rect x="' + xs + '" y="' + m.t + '" width="' + (W - m.r - xs) + '" height="' + (H - m.t - m.b) + '" fill="' + css('--sunk') + '"/>';
  [0.5, 0.6, 0.7, 0.8, 0.9, 1.0].forEach((v) => {
    s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + grid + '"/>';
    s += '<text x="' + (m.l - 5) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v, 1) + '</text>';
  });
  d.forEach((p, i) => {
    if (i % 2 === 0) s += '<text x="' + x(i) + '" y="' + (H - m.b + 15) + '" text-anchor="middle">' + lab[p.cut] + '</text>';
  });
  const band = d.map((p, i) => x(i) + ',' + y(p.ub)).concat(d.map((p, i) => x(i) + ',' + y(p.lb)).reverse()).join(' ');
  s += '<polygon points="' + band + '" fill="' + cm + '" opacity="0.14"/>';
  s += '<polyline points="' + d.map((p, i) => x(i) + ',' + y(p.r)).join(' ') + '" fill="none" stroke="' + cr + '" stroke-width="1.5" stroke-dasharray="5 4"/>';
  s += '<polyline points="' + d.map((p, i) => x(i) + ',' + y(p.m)).join(' ') + '" fill="none" stroke="' + cm + '" stroke-width="2"/>';
  d.forEach((p, i) => {
    s += '<circle cx="' + x(i) + '" cy="' + y(p.r) + '" r="2.5" fill="' + css('--panel') + '" stroke="' + cr + '" stroke-width="1.5"/>';
    s += '<circle cx="' + x(i) + '" cy="' + y(p.m) + '" r="3.5" fill="' + cm + '"><title>' + lab[p.cut] + ': ' + num(p.m, 3) + ' / ' + num(p.r, 3) + '</title></circle>';
  });
  s += '<text class="val" x="' + (x(0) + 7) + '" y="' + (y(d[0].m) - 8) + '">' + num(d[0].m) + '</text>';
  s += '<text x="' + (x(0) + 7) + '" y="' + (y(d[0].r) + 16) + '">' + num(d[0].r) + '</text>';
  s += '<text x="' + (m.l + xs) / 2 + '" y="' + (H - m.b - 7) + '" text-anchor="middle">' + t('lead.fc') + '</text>';
  s += '<text x="' + (xs + W - m.r) / 2 + '" y="' + (H - m.b - 7) + '" text-anchor="middle">' + t('lead.nc') + '</text>';
  s += '<circle cx="' + (m.l + 5) + '" cy="9" r="3.5" fill="' + cm + '"/><text x="' + (m.l + 14) + '" y="13">' + t('lead.model') + '</text>';
  s += '<line x1="' + (m.l + 66) + '" x2="' + (m.l + 84) + '" y1="9" y2="9" stroke="' + cr + '" stroke-width="1.5" stroke-dasharray="5 4"/><text x="' + (m.l + 90) + '" y="13">' + t('lead.rule') + '</text>';
  s += '</svg>';
  $('lead-chart').innerHTML = s;
}

/* ------------------------------------------------------------------ map */
function baseSource(key) {
  const b = BASEMAPS[key];
  return b.tiles ? { type: 'raster', tileSize: 256, tiles: b.tiles, maxzoom: b.maxzoom, attribution: b.attribution } : null;
}

function dotPaint() {
  const f = S.mode === 'rank'
    ? ['match', ['get', 'q'], 0, SIZE[0], 1, SIZE[1], 2, SIZE[2], 3, SIZE[3], SIZE[4]]
    : ['case', ['==', ['get', 's'], 1], 1.4, 0.8];
  const color = S.mode === 'rank'
    ? ['match', ['get', 'q'], 0, RISK[0], 1, RISK[1], 2, RISK[2], 3, RISK[3], RISK[4]]
    : ['case', ['==', ['get', 's'], 1], RISK[4], RISK[1]];
  return {
    'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'],
      6, 1.1, 8.5, 1.5, 10.5, 2.0, 12, ['*', 3.4, f], 15, ['*', 9, f]],
    'circle-color': color,
    'circle-opacity': S.mode === 'rank' ? 0.92 : ['case', ['==', ['get', 's'], 1], 0.95, 0.6],
    'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0, 12, 0.6],
    'circle-stroke-color': '#0b0d10',
  };
}
/* Shortfall cells are rare, so in the outcome view they are drawn last to stay
   visible. The ranking view keeps file order so no class covers another. */
const sortKey = () => (S.mode === 'rank' ? 0 : ['get', 's']);

function addDotLayer(id, source) {
  S.map.addLayer({ id, type: 'circle', source, layout: { 'circle-sort-key': sortKey() }, paint: dotPaint() }, 'home-line');
}

function restyleDots() {
  const p = dotPaint();
  S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-')).forEach((l) => {
    Object.keys(p).forEach((k) => S.map.setPaintProperty(l.id, k, p[k]));
    if (l.id !== 'dots-overview') S.map.setLayoutProperty(l.id, 'circle-sort-key', sortKey());
  });
}

function featuresFrom(lat, lon, code, region) {
  const out = new Array(code.length);
  for (let i = 0; i < code.length; i++) {
    out[i] = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon[i], lat[i]] },
      properties: { q: code[i] & 7, s: (code[i] >> 3) & 1, r: region ? region[i] : 0 },
    };
  }
  return { type: 'FeatureCollection', features: out };
}

async function loadOverview(year) {
  if (S.overview[year]) return S.overview[year];
  const n = S.index.overview[String(year)];
  const buf = await (await fetch(BASE + 'data/cells/overview_' + year + '.bin')).arrayBuffer();
  const la = new Int32Array(buf, 0, n), lo = new Int32Array(buf, 4 * n, n);
  const co = new Uint8Array(buf, 8 * n, n), rg = new Uint8Array(buf, 9 * n, n);
  const lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0; i < n; i++) { lat[i] = la[i] / 1e5; lon[i] = lo[i] / 1e5; }
  S.overview[year] = featuresFrom(lat, lon, co, rg);
  return S.overview[year];
}

async function loadDetail(tile, year) {
  const key = tile + '_' + year;
  if (S.detail[key]) return;
  const meta = S.index.files[key];
  if (!meta) { S.detail[key] = 'none'; return; }
  S.detail[key] = 'loading';
  showNote(t('note.loading'));
  const buf = await (await fetch(BASE + 'data/cells/' + key + '.bin')).arrayBuffer();
  const n = meta.n, step = S.index.step;
  const la = new Uint16Array(buf, 0, n), lo = new Uint16Array(buf, 2 * n, n), co = new Uint8Array(buf, 4 * n, n);
  const lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0; i < n; i++) { lat[i] = meta.lat0 + la[i] * step; lon[i] = meta.lon0 + lo[i] * step; }
  if (year !== S.year) { delete S.detail[key]; return; }
  S.map.addSource('cells-' + key, { type: 'geojson', data: featuresFrom(lat, lon, co, null) });
  addDotLayer('dots-' + key, 'cells-' + key);
  /* Keep the sample on screen until the full set has been drawn. */
  const done = () => {
    if (S.detail[key] !== 'loading' || !S.map.getSource('cells-' + key) || !S.map.isSourceLoaded('cells-' + key)) return;
    S.map.off('sourcedata', done);
    S.detail[key] = 'ready';
    hideLoaded();
    if (!Object.values(S.detail).includes('loading')) showNote(null);
  };
  S.map.on('sourcedata', done);
}

/* The wide-view sample is hidden for regions whose full set is on the map. */
function hideLoaded() {
  const loaded = S.index.regions.map((tile, i) => (S.detail[tile + '_' + S.year] === 'ready' ? i : -1)).filter((i) => i >= 0);
  S.map.setFilter('dots-overview', loaded.length ? ['!', ['in', ['get', 'r'], ['literal', loaded]]] : null);
}

function showNote(text) {
  const el = $('map-note');
  el.hidden = !text;
  if (text) el.textContent = text;
}

function loadVisible() {
  drawLegend();
  if (S.map.getZoom() < DETAIL_ZOOM) return;
  const b = S.map.getBounds();
  S.data.regions.forEach((r) => {
    const [w, s, e, n] = r.bbox;
    const ox = Math.min(e, b.getEast()) - Math.max(w, b.getWest());
    const oy = Math.min(n, b.getNorth()) - Math.max(s, b.getSouth());
    if (ox <= 0 || oy <= 0) return;
    /* Skip a region that only clips the edge of the view. */
    const view = (b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth());
    if ((ox * oy) / view < 0.1) return;
    loadDetail(r.tile, S.year).catch(() => { delete S.detail[r.tile + '_' + S.year]; showNote(null); });
  });
}

function flyTo(tile) {
  const r = S.data.regions.find((x) => x.tile === tile);
  const meta = S.index.files[tile + '_' + S.year];
  const bb = meta ? meta.bbox : r.bbox;
  S.map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 40, duration: 900 });
  if (!meta) { showNote(t('note.none') + ' ' + S.year + '.'); setTimeout(() => showNote(null), 3500); }
}

async function setYear(year) {
  S.year = year;
  $('year-2023').setAttribute('aria-pressed', String(year === 2023));
  $('year-2026').setAttribute('aria-pressed', String(year === 2026));
  S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-') && l.id !== 'dots-overview').forEach((l) => {
    S.map.removeLayer(l.id); S.map.removeSource(l.source);
  });
  S.detail = {};
  S.map.getSource('overview').setData(await loadOverview(year));
  hideLoaded();
  drawTable(); drawLegend(); loadVisible();
}

function setMode(mode) {
  S.mode = mode;
  $('mode-rank').setAttribute('aria-pressed', String(mode === 'rank'));
  $('mode-outcome').setAttribute('aria-pressed', String(mode === 'outcome'));
  restyleDots(); drawLegend();
}

function setBase(key) {
  S.base = key;
  ['sat', 'street', 'dark', 'none'].forEach((k) => $('base-' + k).setAttribute('aria-pressed', String(k === key)));
  if (S.map.getLayer('base')) S.map.removeLayer('base');
  if (S.map.getSource('base')) S.map.removeSource('base');
  const src = baseSource(key);
  if (src) {
    S.map.addSource('base', src);
    S.map.addLayer({ id: 'base', type: 'raster', source: 'base' }, 'dots-overview');
  }
}

async function buildMap() {
  const home = S.data.home_box;   // [west, south, east, north]
  const ring = [[home[0], home[1]], [home[2], home[1]], [home[2], home[3]], [home[0], home[3]], [home[0], home[1]]];
  const src = baseSource(S.base);
  const style = {
    version: 8,
    sources: {
      overview: { type: 'geojson', data: await loadOverview(S.year) },
      home: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } } },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#0d0f12' } },
      { id: 'dots-overview', type: 'circle', source: 'overview', paint: dotPaint() },
      { id: 'home-line', type: 'line', source: 'home', paint: { 'line-color': '#e0a030', 'line-width': 1.5, 'line-dasharray': [3, 2] } },
    ],
  };
  if (src) {
    style.sources.base = src;
    style.layers.splice(1, 0, { id: 'base', type: 'raster', source: 'base' });
  }
  S.map = new maplibregl.Map({
    container: 'jv-map', style, bounds: JAVA_BOUNDS, fitBoundsOptions: { padding: 20 },
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, maxZoom: 16, minZoom: 5,
  });
  S.map.touchZoomRotate.disableRotation();
  S.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  S.map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');

  S.data.regions.forEach((r) => {
    const el = document.createElement('div');
    el.className = 'region-label'; el.textContent = r.short;
    el.addEventListener('click', () => flyTo(r.tile));
    new maplibregl.Marker({ element: el, anchor: 'bottom-left' }).setLngLat([r.bbox[0], r.bbox[3]]).addTo(S.map);
    S.labels.push({ el });
  });
  if (openStudy) {
    const el = document.createElement('button');
    el.className = 'region-label study'; el.textContent = t('home.open');
    el.addEventListener('click', openStudy);
    new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(STUDY).addTo(S.map);
    S.labels.push({ el, key: 'home.open' });
  }

  const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  S.map.on('mousemove', (e) => {
    const layers = S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-')).map((l) => l.id);
    const hit = S.map.getZoom() >= 10 ? S.map.queryRenderedFeatures(e.point, { layers })[0] : null;
    S.map.getCanvas().style.cursor = hit ? 'pointer' : '';
    if (!hit) { pop.remove(); return; }
    const p = hit.properties;
    pop.setLngLat(hit.geometry.coordinates).setHTML(
      t('pop.rank') + ': ' + t('leg.q')[p.q].toLowerCase() + '<br>' + t('pop.out') + ' ' + S.year + ': '
      + (p.s ? t('leg.short').split(' (')[0].toLowerCase() : t('leg.normal').toLowerCase())).addTo(S.map);
  });
  S.map.on('moveend', loadVisible);
  new ResizeObserver(() => resize()).observe($('map'));
}

/* ----------------------------------------------------------------- mount */
const PANEL_HTML = `
  <div class="box">
    <div class="ph">
      <h2 data-t="map.title"></h2>
      <span class="src" data-t="map.src"></span>
      <span class="right">
        <button class="btn" id="jv-mode-rank" aria-pressed="true" data-t="mode.rank"></button>
        <button class="btn" id="jv-mode-outcome" aria-pressed="false" data-t="mode.outcome"></button>
        <span class="gap"></span>
        <button class="btn" id="jv-year-2023" aria-pressed="false">2023</button>
        <button class="btn" id="jv-year-2026" aria-pressed="true">2026</button>
        <span class="gap"></span>
        <button class="btn" id="jv-base-sat" aria-pressed="true" data-t="base.sat"></button>
        <button class="btn" id="jv-base-street" aria-pressed="false" data-t="base.street"></button>
        <button class="btn" id="jv-base-dark" aria-pressed="false" data-t="base.dark"></button>
        <button class="btn" id="jv-base-none" aria-pressed="false" data-t="base.none"></button>
        <span class="gap"></span>
        <button class="btn" id="jv-zoom-all" data-t="map.all"></button>
      </span>
    </div>
    <div class="body nopad"><div id="jv-map"></div><div id="jv-map-note" hidden></div></div>
  </div>
  <div class="box" id="jv-side">
    <div class="ph"><h2 data-t="side.legend"></h2></div>
    <div class="body">
      <div class="legend" id="jv-legend"></div>
      <p class="note" id="jv-legend-note"></p>
      <h3 data-t="side.regions"></h3>
      <table class="t" id="jv-region-table">
        <thead><tr>
          <th data-t="tbl.region"></th><th class="num" data-t="tbl.c1"></th>
          <th class="num" data-t="tbl.c2"></th><th class="num" id="jv-th-year">2026</th>
        </tr></thead>
        <tbody></tbody>
      </table>
      <p class="note" data-t="tbl.note"></p>
      <h3 data-t="side.lead"></h3>
      <div id="jv-lead-chart"></div>
      <p class="note" data-t="lead.note"></p>
      <h3 data-t="side.limits"></h3>
      <ul class="plain" id="jv-limits"></ul>
      <h3 data-t="side.method"></h3>
      <ul class="plain" id="jv-method"></ul>
    </div>
  </div>`;

async function mount(panel, opts) {
  BASE = (opts && opts.base) || '';
  if (opts && opts.lang) getLang = opts.lang;
  if (opts && opts.openStudy) openStudy = opts.openStudy;
  panel.innerHTML = PANEL_HTML;
  applyText();
  const [data, index] = await Promise.all([
    fetch(BASE + 'data/java.json').then((r) => r.json()),
    fetch(BASE + 'data/cells/index.json').then((r) => r.json()),
  ]);
  S.data = data; S.index = index;
  applyText();
  try {
    await buildMap();
  } catch (err) {
    $('map').innerHTML = '<div class="empty"><span class="tag">Map unavailable</span>'
      + '<p>This browser has WebGL turned off, so the map cannot be drawn. The table and chart still work.</p></div>';
    return;
  }
  $('mode-rank').addEventListener('click', () => setMode('rank'));
  $('mode-outcome').addEventListener('click', () => setMode('outcome'));
  $('year-2023').addEventListener('click', () => setYear(2023));
  $('year-2026').addEventListener('click', () => setYear(2026));
  ['sat', 'street', 'dark', 'none'].forEach((k) => $('base-' + k).addEventListener('click', () => setBase(k)));
  $('zoom-all').addEventListener('click', () => S.map.fitBounds(JAVA_BOUNDS, { padding: 20, duration: 900 }));
  resize();
}

/* The map can be created while its tab is hidden. The first time it has a
   real size it is fitted to Java again. */
function resize() {
  if (!S.map) return;
  S.map.resize();
  const el = $('map');
  if (!S.fitted && el && el.clientWidth > 0) {
    S.fitted = true;
    S.map.fitBounds(JAVA_BOUNDS, { padding: 20, duration: 0 });
  }
}

window.JavaMap = { mount, refresh: applyText, resize };
})();
