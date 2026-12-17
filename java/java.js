/* Java-wide test page. Plain JS, no build step.
 * Data: data/java.json (per-region and per-date scores, exported from the
 * frozen run's results.json) and data/tasik_2026.json (one region's cells).
 * Nothing here is computed in the browser except drawing. */
'use strict';

const T = {
  en: {
    'sb.title': 'Java-wide test', 'sb.regions': 'regions', 'sb.seasons': 'dry seasons',
    'sb.cells': 'cells scored', 'sb.frozen': 'rules frozen', 'sb.back': '\u2190 Scheme terminal',
    'h.title': 'Result', 'h.src': 'sentinel-2 l2a / copernicus dem / esa worldcover',
    'h.lede': 'On 1 June, a month before the July to November window, satellite images ranked which rice land would miss its usual dry-season crop, in 10 Java regions and 3 seasons the model never saw.',
    'h.t1a': '1 June', 'h.t1b': 'model vs best single rule. Model ahead in 10 of 10 regions.',
    'h.t2a': '30 June', 'h.t2b': 'the main date in the plan. Ahead in 9 of 10, by a borderline margin (+0.033).',
    'h.auc': 'Score = AUC. Pick one shortfall cell and one normal cell: how often does the method rank the shortfall cell higher? 0.5 is guessing, 1.0 is perfect.',
    'map.title': 'Ten regions, each hidden from the model', 'map.c1': 'Data to 1 Jun', 'map.c2': 'Data to 30 Jun',
    'map.home': 'Home area: never scored', 'map.rule': 'rule',
    'lead.title': 'How early does it work?', 'lead.src': 'mean of 10 regions',
    'lead.note': 'Shaded band: 95% range over regions. Dates after 30 June sit inside the season being scored, so they are monitoring, not forecasting.',
    'lead.model': 'Model', 'lead.rule': 'Best single rule', 'lead.fc': 'Forecast', 'lead.nc': 'Season under way: not a forecast',
    'tab.title': 'Score per region', 'tab.src': 'model / best single rule', 'tab.region': 'Region',
    'tab.c1': '1 Jun', 'tab.c2': '30 Jun', 'tab.mean': 'Mean of 10 regions',
    'tab.note': 'Year columns show the model at 30 June. A dash means too few shortfall cells that year to score (Jember 2019 and 2026).',
    'lim.title': 'Limits we found',
    'lim.1': '<b>Mostly unplanted land, not crops that died.</b> 84% of flagged cells had no July to November crop seen. 16% were planted, then lost.',
    'lim.2': '<b>Not drought damage specifically.</b> In a normal year the model scores the same (0.83). It finds land that skips its dry-season crop.',
    'lim.3': '<b>Satellite labels only.</b> Nobody has checked on the ground yet. A blind check of 60 spots near Tasikmalaya is planned.',
    'lim.4': '<b>Borderline at 30 June.</b> +0.033 (range +0.001 to +0.066). One number, surface wetness, already reaches 0.79.',
    'lim.5': '<b>Continuity.</b> The season window opens the day after 30 June, so part of that score is "dry today, dry tomorrow". The 1 June result has a full month of gap.',
    'lim.6': '<b>It did not work in Jember</b> (0.51 at 30 June, one season, 109 shortfall cells).',
    'how.title': 'How it was tested',
    'how.1': 'The rules were written down and frozen in a time-stamped file before any result existed.',
    'how.2': 'To score one region in one season, the model trains only on other regions in other seasons.',
    'how.3': 'Training cells within 20 km of the test region are removed.',
    'how.4': 'The opponent is the best single-number rule, picked on the training regions only.',
    'how.5': 'One real run. A second reviewer rebuilt all 28 scores from the raw files and got the same numbers.',
    'tk.title': 'Tasikmalaya tile, 2026: what the model outputs',
    'tk.src': '17,771 cells of 80 m, data to 30 June, region and season hidden from training',
    'tk.k1': 'model, 30 Jun', 'tk.k2': 'best rule, 30 Jun', 'tk.k3': 'model, 1 Jun', 'tk.k4': 'best rule, 1 Jun',
    'tk.l2': 'Top 5%: check first', 'tk.l1': 'Next 15%', 'tk.l0': 'Other rice cells',
    'tk.p1': 'Visiting the top 20% of cells would have covered 95% of the land that went on to miss its dry-season crop in 2026. The best single rule covers 71%.',
    'tk.p2': 'This is one of the strongest regions; the Java-wide mean is 0.83 against 0.79. Most flagged land is around Lakbok, Padaherang and Banjar. Satellite only: it shows land likely to skip its usual July to November crop, not proven crop loss.',
    'ft.1': 'Data: ESA Copernicus Sentinel-2 L2A (AWS open data), Copernicus DEM GLO-30, ESA WorldCover 2021. Basemap: Esri.',
    'ft.2': 'TailGuard, GENIUS Olympiad Indonesia 2027. An AI coding assistant wrote most of the code and ran this test; the rules, results and limits are shown as they came out.',
    'theme.light': 'Light', 'theme.dark': 'Dark',
  },
  id: {
    'sb.title': 'Uji se-Jawa', 'sb.regions': 'wilayah', 'sb.seasons': 'musim kemarau',
    'sb.cells': 'petak dinilai', 'sb.frozen': 'aturan dikunci', 'sb.back': '\u2190 Terminal skema',
    'h.title': 'Hasil', 'h.src': 'sentinel-2 l2a / copernicus dem / esa worldcover',
    'h.lede': 'Pada 1 Juni, sebulan sebelum masa Juli sampai November, citra satelit mengurutkan sawah mana yang akan kehilangan tanaman musim kemaraunya, di 10 wilayah Jawa dan 3 musim yang belum pernah dilihat model.',
    'h.t1a': '1 Juni', 'h.t1b': 'model lawan aturan tunggal terbaik. Model unggul di 10 dari 10 wilayah.',
    'h.t2a': '30 Juni', 'h.t2b': 'tanggal utama dalam rencana. Unggul di 9 dari 10, dengan selisih tipis (+0,033).',
    'h.auc': 'Skor = AUC. Ambil satu petak yang kurang tanam dan satu petak normal: seberapa sering metode menaruh petak kurang tanam lebih atas? 0,5 berarti menebak, 1,0 sempurna.',
    'map.title': 'Sepuluh wilayah, masing-masing disembunyikan dari model', 'map.c1': 'Data s.d. 1 Jun', 'map.c2': 'Data s.d. 30 Jun',
    'map.home': 'Wilayah asal: tidak pernah dinilai', 'map.rule': 'aturan',
    'lead.title': 'Seberapa dini bisa dipakai?', 'lead.src': 'rata-rata 10 wilayah',
    'lead.note': 'Pita berwarna: rentang 95% antarwilayah. Tanggal setelah 30 Juni sudah berada di dalam musim yang dinilai, jadi itu pemantauan, bukan prakiraan.',
    'lead.model': 'Model', 'lead.rule': 'Aturan tunggal terbaik', 'lead.fc': 'Prakiraan', 'lead.nc': 'Musim sudah berjalan: bukan prakiraan',
    'tab.title': 'Skor per wilayah', 'tab.src': 'model / aturan tunggal terbaik', 'tab.region': 'Wilayah',
    'tab.c1': '1 Jun', 'tab.c2': '30 Jun', 'tab.mean': 'Rata-rata 10 wilayah',
    'tab.note': 'Kolom tahun menunjukkan model pada 30 Juni. Tanda strip berarti petak kurang tanam terlalu sedikit untuk dinilai pada tahun itu (Jember 2019 dan 2026).',
    'lim.title': 'Keterbatasan yang kami temukan',
    'lim.1': '<b>Sebagian besar lahan tidak ditanami, bukan tanaman yang mati.</b> 84% petak yang ditandai tidak terlihat bertanam pada Juli sampai November. 16% ditanami lalu tidak sampai panen.',
    'lim.2': '<b>Bukan khusus kerusakan akibat kekeringan.</b> Pada tahun normal skor model sama (0,83). Model menemukan lahan yang melewatkan tanam musim kemarau.',
    'lim.3': '<b>Label hanya dari satelit.</b> Belum ada pengecekan di lapangan. Pengecekan buta di 60 titik dekat Tasikmalaya sedang direncanakan.',
    'lim.4': '<b>Selisih tipis pada 30 Juni.</b> +0,033 (rentang +0,001 sampai +0,066). Satu angka saja, kebasahan permukaan, sudah mencapai 0,79.',
    'lim.5': '<b>Kesinambungan.</b> Masa penilaian dimulai sehari setelah 30 Juni, jadi sebagian skor itu adalah "kering hari ini, kering besok". Hasil 1 Juni punya jarak sebulan penuh.',
    'lim.6': '<b>Tidak berhasil di Jember</b> (0,51 pada 30 Juni, satu musim, 109 petak kurang tanam).',
    'how.title': 'Cara pengujian',
    'how.1': 'Aturan uji ditulis dan dikunci dalam berkas bercap waktu sebelum ada hasil apa pun.',
    'how.2': 'Untuk menilai satu wilayah pada satu musim, model hanya dilatih dengan wilayah lain pada musim lain.',
    'how.3': 'Petak latih yang berjarak kurang dari 20 km dari wilayah uji dibuang.',
    'how.4': 'Lawannya adalah aturan satu-angka terbaik, yang dipilih hanya dari wilayah latih.',
    'how.5': 'Satu kali uji sungguhan. Peninjau kedua menghitung ulang 28 skor dari berkas mentah dan mendapat angka yang sama.',
    'tk.title': 'Petak citra Tasikmalaya, 2026: keluaran model',
    'tk.src': '17.771 petak 80 m, data s.d. 30 Juni, wilayah dan musim disembunyikan saat latih',
    'tk.k1': 'model, 30 Jun', 'tk.k2': 'aturan terbaik, 30 Jun', 'tk.k3': 'model, 1 Jun', 'tk.k4': 'aturan terbaik, 1 Jun',
    'tk.l2': '5% teratas: cek dulu', 'tk.l1': '15% berikutnya', 'tk.l0': 'Petak sawah lain',
    'tk.p1': 'Mengunjungi 20% petak teratas sudah mencakup 95% lahan yang kemudian kehilangan tanaman musim kemaraunya pada 2026. Aturan tunggal terbaik mencakup 71%.',
    'tk.p2': 'Ini salah satu wilayah terkuat; rata-rata se-Jawa 0,83 lawan 0,79. Lahan yang ditandai kebanyakan di sekitar Lakbok, Padaherang, dan Banjar. Hanya dari satelit: ini menunjukkan lahan yang kemungkinan melewatkan tanam Juli sampai November, bukan bukti gagal panen.',
    'ft.1': 'Data: ESA Copernicus Sentinel-2 L2A (data terbuka AWS), Copernicus DEM GLO-30, ESA WorldCover 2021. Peta dasar: Esri.',
    'ft.2': 'TailGuard, GENIUS Olympiad Indonesia 2027. Asisten AI menulis sebagian besar kode dan menjalankan uji ini; aturan, hasil, dan keterbatasan ditampilkan apa adanya.',
    'theme.light': 'Terang', 'theme.dark': 'Gelap',
  },
};

const S = { lang: 'en', cut: '0601', data: null, tasik: null, maps: [] };
const $ = (s) => document.querySelector(s);
const t = (k) => (T[S.lang][k] != null ? T[S.lang][k] : T.en[k] || k);
const num = (v, d = 2) => {
  if (v == null) return '\u2013';
  const k = 10 ** d, s = (Math.round((v + 1e-9) * k) / k).toFixed(d);   // 0.825 shows as 0.83, as in the paper
  return S.lang === 'id' ? s.replace('.', ',') : s;
};
const CUTS = { '0601': '1 Jun', '0615': '15 Jun', '0630': '30 Jun', '0715': '15 Jul', '0731': '31 Jul', '0815': '15 Aug', '0831': '31 Aug' };
const CUTS_ID = { ...CUTS, '0815': '15 Agu', '0831': '31 Agu' };

/* ------------------------------------------------------------ language */
function applyLang() {
  document.documentElement.lang = S.lang;
  document.querySelectorAll('[data-t]').forEach((el) => { el.innerHTML = t(el.dataset.t); });
  $('#lang-en').setAttribute('aria-pressed', String(S.lang === 'en'));
  $('#lang-id').setAttribute('aria-pressed', String(S.lang === 'id'));
  document.title = 'TailGuard: ' + t('sb.title');
  setThemeLabel();
  if (S.data) { drawTable(); drawLead(); drawMarkers(); $('#sb-cells').textContent = S.data.n_eval.toLocaleString(S.lang === 'id' ? 'id-ID' : 'en-US'); }
}
function setLang(l) {
  S.lang = l;
  try { localStorage.setItem('tailguard-lang', l); } catch (e) { /* private window */ }
  applyLang();
}

/* --------------------------------------------------------------- theme */
function isLight() {
  const a = document.documentElement.getAttribute('data-theme');
  if (a) return a === 'light';
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
}
function setThemeLabel() {
  const b = $('#theme-toggle');
  b.textContent = isLight() ? t('theme.dark') : t('theme.light');
  b.setAttribute('aria-pressed', String(isLight()));
}
function toggleTheme() {
  const next = isLight() ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('tg-theme', next); } catch (e) { /* private window */ }
  setThemeLabel();
  buildMaps();
}

/* --------------------------------------------------------------- table */
function pair(m, r) {
  if (m == null) return '<td class="num pair">\u2013</td>';
  return `<td class="num pair"><span class="m">${num(m)}</span><span class="sl">/</span><span class="r">${num(r)}</span></td>`;
}
function drawTable() {
  const tb = $('#region-table tbody');
  const rows = S.data.regions.map((g) => {
    const y = {}; g.folds.forEach((f) => { y[f.year] = f; });
    const yr = (k) => `<td class="num pair">${y[k] && y[k].ok ? `<span class="m">${num(y[k].m)}</span>` : '\u2013'}</td>`;
    return `<tr><td>${g.name}</td>${pair(g.cut['0601'] && g.cut['0601'].m, g.cut['0601'] && g.cut['0601'].r)}`
      + `${pair(g.cut['0630'] && g.cut['0630'].m, g.cut['0630'] && g.cut['0630'].r)}${yr(2019)}${yr(2023)}${yr(2026)}</tr>`;
  });
  const L = {}; S.data.lead.forEach((l) => { L[l.cut] = l; });
  rows.push(`<tr class="sel"><td><b>${t('tab.mean')}</b></td>${pair(L['0601'].m, L['0601'].r)}${pair(L['0630'].m, L['0630'].r)}<td></td><td></td><td></td></tr>`);
  tb.innerHTML = rows.join('');
}

/* ---------------------------------------------------- lead-time chart */
function drawLead() {
  const d = S.data.lead, W = 560, H = 300, m = { l: 40, r: 30, t: 26, b: 34 };
  const x = (i) => m.l + (i * (W - m.l - m.r)) / (d.length - 1);
  const y = (v) => m.t + ((1.0 - v) * (H - m.t - m.b)) / 0.5;
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const cm = css('--model'), cr = css('--rule'), line = css('--line-bright');
  const lab = S.lang === 'id' ? CUTS_ID : CUTS;
  const firstNow = d.findIndex((p) => p.nowcast);
  const xs = (x(firstNow - 1) + x(firstNow)) / 2;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${t('lead.title')}">`;
  s += `<rect x="${xs}" y="${m.t}" width="${W - m.r - xs}" height="${H - m.t - m.b}" fill="var(--shade)"/>`;
  [0.5, 0.6, 0.7, 0.8, 0.9, 1.0].forEach((v) => {
    s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}" stroke="${line}" stroke-width="1"/>`;
    s += `<text x="${m.l - 6}" y="${y(v) + 4}" text-anchor="end">${num(v, 1)}</text>`;
  });
  d.forEach((p, i) => { s += `<text x="${x(i)}" y="${H - m.b + 16}" text-anchor="middle">${lab[p.cut]}</text>`; });
  const band = d.map((p, i) => `${x(i)},${y(p.ub)}`).concat(d.map((p, i) => `${x(i)},${y(p.lb)}`).reverse()).join(' ');
  s += `<polygon points="${band}" fill="var(--band)"/>`;
  s += `<polyline points="${d.map((p, i) => `${x(i)},${y(p.r)}`).join(' ')}" fill="none" stroke="${cr}" stroke-width="2" stroke-dasharray="6 4"/>`;
  s += `<polyline points="${d.map((p, i) => `${x(i)},${y(p.m)}`).join(' ')}" fill="none" stroke="${cm}" stroke-width="2.5"/>`;
  d.forEach((p, i) => {
    s += `<rect x="${x(i) - 4}" y="${y(p.r) - 4}" width="8" height="8" fill="var(--panel)" stroke="${cr}" stroke-width="2"/>`;
    s += `<circle cx="${x(i)}" cy="${y(p.m)}" r="4.5" fill="${cm}"/>`;
  });
  [0, 2].forEach((i) => {
    const p = d[i];
    s += `<text class="val" x="${x(i) + (i === 0 ? 8 : 0)}" y="${y(p.m) - 10}" text-anchor="${i === 0 ? 'start' : 'middle'}" style="fill:${cm}">${num(p.m)}</text>`;
    s += `<text class="val" x="${x(i) + (i === 0 ? 8 : 0)}" y="${y(p.r) + 19}" text-anchor="${i === 0 ? 'start' : 'middle'}" style="fill:${cr}">${num(p.r)}</text>`;
  });
  s += `<text x="${(m.l + xs) / 2}" y="${H - m.b - 8}" text-anchor="middle">${t('lead.fc')}</text>`;
  s += `<text x="${(xs + W - m.r) / 2}" y="${H - m.b - 8}" text-anchor="middle">${t('lead.nc')}</text>`;
  s += `<circle cx="${m.l + 6}" cy="12" r="4.5" fill="${cm}"/><text x="${m.l + 16}" y="16">${t('lead.model')}</text>`;
  s += `<rect x="${m.l + 82}" y="8" width="8" height="8" fill="var(--panel)" stroke="${cr}" stroke-width="2"/><text x="${m.l + 96}" y="16">${t('lead.rule')}</text>`;
  s += '</svg>';
  $('#lead-chart').innerHTML = s;
}

/* ---------------------------------------------------------------- maps */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
function baseStyle(extraSources, extraLayers) {
  /* Data layers go into the style itself, so they never wait on a map event
     (a slow or blocked basemap cannot hide them). */
  const svc = isLight() ? 'World_Light_Gray_Base' : 'World_Dark_Gray_Base';
  return {
    version: 8,
    sources: Object.assign({ base: { type: 'raster', tileSize: 256, maxzoom: 16, tiles: [ESRI + svc + '/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors' } }, extraSources || {}),
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': isLight() ? '#e9ecef' : '#0e1115' } }, { id: 'base', type: 'raster', source: 'base' }].concat(extraLayers || []),
  };
}
const rect = (b) => ({ type: 'Polygon', coordinates: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] });
let markers = [];
const ANCHOR = { '48MZT': 'top-right', '49MBN': 'bottom-left', '48MZS': 'top', '49MEM': 'top-left', '49MFN': 'bottom-left', '49MDN': 'bottom-left', '49MCM': 'top-left', '48MXU': 'bottom-right', '48MYU': 'bottom', '49LGL': 'top' };
const JAVA_BOUNDS = [[104.8, -9.1], [114.6, -5.3]];
function drawMarkers() {
  const map = S.maps[0];
  if (!map || !S.data) return;
  markers.forEach((mk) => mk.remove()); markers = [];
  S.data.regions.forEach((g) => {
    const c = g.cut[S.cut]; if (!c) return;
    const el = document.createElement('div');
    el.className = 'rm' + (c.m < 0.6 ? ' low' : '');
    el.innerHTML = `<span class="nm">${g.short}</span> <b>${num(c.m)}</b><span class="rr">${t('map.rule')} ${num(c.r)}</span>`;
    markers.push(new maplibregl.Marker({ element: el, anchor: ANCHOR[g.tile] || 'center', offset: [0, 0] }).setLngLat([g.lon, g.lat]).addTo(map));
  });
  $('#cut-0601').setAttribute('aria-pressed', String(S.cut === '0601'));
  $('#cut-0630').setAttribute('aria-pressed', String(S.cut === '0630'));
}
function buildMaps() {
  if (typeof maplibregl === 'undefined' || !S.data) return;
  S.maps.forEach((mp) => mp.remove()); S.maps = []; markers = [];
  const amber = getComputedStyle(document.documentElement).getPropertyValue('--rule').trim();

  const java = new maplibregl.Map({
    container: 'map-java', bounds: JAVA_BOUNDS, fitBoundsOptions: { padding: 10 }, attributionControl: { compact: true }, dragRotate: false,
    style: baseStyle(
      { home: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: rect(S.data.home_box) } } },
      [{ id: 'home', type: 'line', source: 'home', paint: { 'line-color': amber, 'line-width': 1.5, 'line-dasharray': [3, 2] } }]),
  });
  java.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
  S.maps.push(java);
  drawMarkers();

  if (!S.tasik) return;
  let lo = [180, 90], hi = [-180, -90];
  S.tasik.cells.forEach((c) => { lo = [Math.min(lo[0], c[1]), Math.min(lo[1], c[0])]; hi = [Math.max(hi[0], c[1]), Math.max(hi[1], c[0])]; });
  const TK_BOUNDS = [lo, hi];
  const feats = S.tasik.cells.map((c) => ({ type: 'Feature', properties: { k: c[2] }, geometry: { type: 'Point', coordinates: [c[1], c[0]] } }));
  const rad = (base) => ['interpolate', ['exponential', 2], ['zoom'], 9, base, 13, base * 5, 15, base * 16];
  const tier = (id, k, color, op, base) => ({ id, type: 'circle', source: 'cells', filter: ['==', ['get', 'k'], k], paint: { 'circle-color': color, 'circle-opacity': op, 'circle-radius': rad(base) } });
  const tk = new maplibregl.Map({
    container: 'map-tasik', bounds: TK_BOUNDS, fitBoundsOptions: { padding: 14 }, attributionControl: { compact: true }, dragRotate: false,
    style: baseStyle(
      { cells: { type: 'geojson', data: { type: 'FeatureCollection', features: feats } } },
      [tier('c0', 0, '#6c7580', 0.45, 0.9), tier('c1', 1, '#ffb000', 0.9, 1.3), tier('c2', 2, '#ff5a5f', 0.95, 1.6)]),
  });
  tk.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
  S.maps.push(tk);
}

/* ---------------------------------------------------------------- boot */
(function boot() {
  let saved = null;
  try { saved = localStorage.getItem('tg-theme'); } catch (e) { /* private window */ }
  if (saved === 'light' || saved === 'dark') document.documentElement.setAttribute('data-theme', saved);
  try { const l = localStorage.getItem('tailguard-lang'); if (l === 'id' || l === 'en') S.lang = l; } catch (e) { /* private window */ }
  $('#lang-en').addEventListener('click', () => setLang('en'));
  $('#lang-id').addEventListener('click', () => setLang('id'));
  $('#theme-toggle').addEventListener('click', () => { toggleTheme(); drawLead(); });
  $('#cut-0601').addEventListener('click', () => { S.cut = '0601'; drawMarkers(); });
  $('#cut-0630').addEventListener('click', () => { S.cut = '0630'; drawMarkers(); });
  applyLang();
  Promise.all([
    fetch('data/java.json').then((r) => r.json()),
    fetch('data/tasik_2026.json').then((r) => r.json()).catch(() => null),
  ]).then(([d, tk]) => {
    S.data = d; S.tasik = tk;
    applyLang();
    buildMaps();
  }).catch((e) => { console.error('java page: data failed to load', e); });
})();
