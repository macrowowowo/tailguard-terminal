/* TailGuard Desa: "Sawah saya" (my field), for one farmer and one field,
 * anywhere in the Java area the main map covers.
 *
 * What it shows is the SAME Java-wide model and the same files as the main
 * site's Java map (../java/data/cells), so the two can never disagree:
 *   - the 80 m rice cell nearest to the point the farmer marks,
 *   - its chance band for the 2026 dry season (data to 30 June 2026), as
 *     "about X out of 100 fields like this",
 *   - the reason the model gave most weight to, where the reasons file exists,
 *   - on request, what the satellites saw from July to November 2026.
 *
 * It is a replay of 2026: the next real forecast is June 2027. It is a
 * satellite estimate, not a certainty, and the card says so every time.
 *
 * Saved on this phone only: the point (lat, lon) in localStorage. No name,
 * no NIK, no account. Nothing is sent anywhere unless the user presses Share.
 *
 * Cell file layout (tools/build_java_map.py): for n cells, n Uint16 lat steps,
 * n Uint16 lon steps, n Uint8 codes. code bits: 0-2 rank fifth, 3 shortfall
 * seen, 4-6 chance band (0..4, 7 = none).
 */
(function () {
  'use strict';
  /* The main site sets window.SAWAH_CFG (data path, language, field-check
     link). The phone tool in desa/ uses the defaults. */
  const CFG = window.SAWAH_CFG || {};
  const BASE = CFG.base || '../java/data/';
  const YEAR = 2026;
  const MAX_M = 120;            // nearest cell must be this close, in metres
  const KEY = 'tgd-sawah';      // saved point
  const UJI = 'tgd-uji';        // user-test records

  const STR = {
    id: {
      h: 'Sawah saya', weak: 'Di wilayah ini model tidak lebih baik dari menebak (nilai uji di bawah 0,6). Jangan pakai angka ini sendirian.',
      intro: 'Tandai satu sawah. Aplikasi mencari petak satelit terdekat dan menunjukkan perkiraan model untuk kemarau 2026.',
      gps: 'Pakai lokasi saya', map: 'Pilih di peta', mapHint: 'Ketuk sawah Anda di peta.',
      gpsWait: 'Mencari lokasi…', gpsFail: 'Lokasi tidak didapat. Coba pilih di peta.',
      loading: 'Membaca data satelit…', none: 'Tidak ada sawah yang dinilai dalam {m} m dari titik ini. Coba ketuk tepat di sawah.',
      outside: 'Titik ini di luar wilayah yang dinilai model (sebagian besar Jawa bagian barat dan tengah).',
      lvlHi: 'Perlu dicek bersama PPL', lvlLo: 'Rendah',
      of100: 'Dari 100 sawah dengan skor seperti ini, sekitar {x} kurang tanam pada kemarau.',
      lt1: 'Dari 100 sawah dengan skor seperti ini, kurang dari 1 yang kurang tanam pada kemarau.',
      whyLo: 'Alasan utama skornya rendah', gN: ['Kehijauan menjelang akhir Juni', 'Tanaman sepanjang musim', 'Kebasahan dan genangan', 'Sawah di sekitarnya', 'Ketinggian dan tutupan lahan', 'Jumlah citra jernih'], normal: 'terlihat normal',
      when: 'Tayangan ulang kemarau 2026, data satelit sampai 30 Juni 2026. Prakiraan berikutnya pada Juni 2027.',
      why: 'Alasan utama dari model', whyNone: 'Alasan per petak belum tersedia untuk wilayah ini.',
      g: ['Kurang hijau menjelang akhir Juni', 'Tanaman musim ini lemah atau terlambat', 'Tanah kering atau belum ada genangan', 'Sawah di sekitarnya terlihat sama', 'Tanah lebih tinggi atau miring', 'Sedikit citra jernih karena awan'],
      act: 'Langkah yang disarankan',
      actHi: 'Tanyakan PPL Anda soal giliran air dan jadwal tanam kemarau. Cek sawah langsung.',
      actLo: 'Tidak ada tanda khusus. Tetap ikuti jadwal tanam dari PPL atau P3A.',
      actSrc: 'Saran umum, bukan hasil model.',
      honest: 'Ini perkiraan dari satelit, bukan kepastian. Cek langsung di sawah dan tanyakan PPL.',
      region: 'Wilayah', tested: 'diuji dalam uji terkunci', later: 'diperiksa kemudian dengan aturan yang sama', other: 'dinilai, belum diuji',
      reveal: 'Lihat yang terjadi (Juli–November 2026)', seenS: 'Satelit melihat kurang tanam pada kemarau 2026.', seenN: 'Satelit melihat ada tanaman kemarau 2026 seperti biasa.',
      say: 'Bacakan', share: 'Kirim ke WhatsApp', check: 'Catat cek lapangan di sini', change: 'Ganti sawah', dist: '{m} m dari titik Anda',
      msg: 'TailGuard, sawah saya ({ll}). {lvl}. {x100} {when} Peta {url}',
      uji: 'Uji pengguna (untuk tim)', ujiP: 'Isi bersama petani atau PPL setelah mereka mencoba aplikasi. Tanpa NIK. Nama hanya jika mereka setuju dikutip. Tersimpan di HP ini.',
      consent: 'Orang ini setuju jawabannya dicatat.', role: 'Peran', roles: ['petani', 'PPL', 'P3A / kelompok tani', 'lainnya'],
      q1: 'Apakah Anda akan memakai ini sebelum musim kemarau?', quote: 'Boleh dikutip dengan nama dan kantor', who: 'Nama dan kantor (hanya jika boleh dikutip)', q1o: ['ya', 'mungkin', 'tidak'],
      q2: 'Apa yang kurang?', q3: 'Siapa yang sebaiknya menerima ini?', steps: 'Langkah yang sudah dilakukan',
      saveU: 'Simpan', csvU: 'Ekspor CSV', nU: '{n} catatan uji tersimpan', needConsent: 'Centang persetujuan dulu.',
      ask: 'Tanya TailGuard', askP: 'Jawaban dari file data aplikasi ini, dengan sumbernya.',
      qs: ['Kenapa sawah saya begini?', 'Seberapa yakin perkiraan ini?', 'Apa yang harus saya lakukan?', 'Bagaimana El Niño sekarang?', 'Apa yang tidak bisa dilakukan TailGuard?'],
      src: 'Sumber', noData: 'Data ini tidak ada di aplikasi, jadi tidak dijawab.',
      aWhyHi: '{head} adalah {g}. {hint}', aWhyLo: 'Skornya rendah terutama karena {g}.',
      aGreen: 'Kehijauan di citra jernih terakhir adalah {v} (umumnya di wilayah ini {t}).', aWet: 'Kebasahan adalah {v} (umumnya {t}).',
      hint: ['Biasanya berarti lahan kurang hijau dibanding sekitarnya pada bulan Juni, jadi tanda tanaman baru sedikit.', 'Biasanya berarti tanaman utama musim ini puncaknya terlambat atau lemah.', 'Biasanya berarti tanah lebih kering atau belum digenangi untuk tanam.', 'Biasanya berarti sawah di sekitarnya juga terlihat begitu.', 'Biasanya berarti lahan lebih tinggi atau miring, atau sawah di sekitarnya sedikit.', 'Biasanya berarti awan membuat citra jernih sedikit, jadi model kurang yakin.'],
      aSure1: '{x100}', aSure2: 'Di wilayah {r}, pada kemarau 2026 model mengurutkan sawah lebih baik daripada aturan sederhana terbaik (nilai {m} lawan {rr}, dengan 1 berarti sempurna dan 0,5 berarti sama dengan menebak).',
      aSure2lo: 'Di wilayah {r}, pada kemarau 2026 model tidak mengurutkan sawah lebih baik daripada aturan sederhana terbaik (nilai {m} lawan {rr}, dengan 1 berarti sempurna dan 0,5 berarti sama dengan menebak).',
      aSure2no: 'Wilayah {r} belum punya cukup sawah gagal di 2026 untuk diuji sendiri.',
      aSure3: 'Di 10 wilayah uji, dengan data sampai 1 Juni, model menang dari aturan terbaik di 10 dari 10 wilayah. Belum ada cek lapangan langsung.',
      aDo: '{act} Bila air kurang, atur giliran air dengan P3A, pertimbangkan varietas tahan kering yang dianjurkan PPL, dan ikuti kalender tanam KATAM. Ini saran umum, bukan hasil model.',
      aOni: 'Indeks El Niño (ONI) terbaru adalah {a} ({s} {y}). {txt} Diambil {d}.', oniEl: 'Di atas +0,5 berarti El Niño. Kemarau biasanya lebih kering.', oniLa: 'Di bawah −0,5 berarti La Niña.', oniNeu: 'Antara −0,5 dan +0,5 berarti netral.',
      aCant: 'Curah hujan bukan masukan model. Angka ini untuk petak satelit 80 m, bukan satu petak sawah. Model memperkirakan kurang tanam musim kemarau, bukan musim hujan, hama atau harga. Di Jember model gagal (nilai 0,51). Belum ada cek lapangan.'
    },
    en: {
      h: 'My field', weak: 'In this region the model did no better than guessing (test score under 0.6). Do not rely on this number alone.',
      intro: 'Mark one field. The app finds the nearest satellite cell and shows the model\'s estimate for the 2026 dry season.',
      gps: 'Use my location', map: 'Pick on the map', mapHint: 'Tap your field on the map.',
      gpsWait: 'Finding your location…', gpsFail: 'No location. Try picking on the map.',
      loading: 'Reading satellite data…', none: 'No scored rice land within {m} m of this point. Tap right on the field.',
      outside: 'This point is outside the area the model scores (mostly western and central Java).',
      lvlHi: 'Worth checking with your PPL', lvlLo: 'Low',
      of100: 'Of 100 fields with a score like this, about {x} had a dry-season planting shortfall.',
      lt1: 'Of 100 fields with a score like this, fewer than 1 had a dry-season planting shortfall.',
      whyLo: 'Main reason the score is low', gN: ['Greenness near the end of June', 'The crop over the season', 'Wetness and flooding', 'Fields around it', 'Height and land cover', 'Number of clear images'], normal: 'looks normal',
      when: 'Replay of the 2026 dry season, satellite data to 30 June 2026. Next forecast in June 2027.',
      why: 'Main reason from the model', whyNone: 'Per-cell reasons are not available for this region yet.',
      g: ['Less green near the end of June', 'This season\'s crop weak or late', 'Dry soil or no recent flooding', 'Fields around it look the same', 'Higher or sloping ground', 'Few clear images because of cloud'],
      act: 'Suggested next step',
      actHi: 'Ask your PPL about water turns and the dry-season planting date. Check the field yourself.',
      actLo: 'No special sign. Keep to the planting schedule from your PPL or P3A.',
      actSrc: 'General guidance, not a model output.',
      honest: 'This is a satellite estimate, not a certainty. Check the field yourself and ask your PPL.',
      region: 'Region', tested: 'tested in the locked test', later: 'checked later with the same rules', other: 'scored, not tested',
      reveal: 'See what happened (July–November 2026)', seenS: 'Satellites saw a planting shortfall in the 2026 dry season.', seenN: 'Satellites saw a dry-season crop in 2026 as usual.',
      say: 'Read aloud', share: 'Send to WhatsApp', check: 'Record a field check here', change: 'Change field', dist: '{m} m from your point',
      msg: 'TailGuard, my field ({ll}). {lvl}. {x100} {when} Map {url}',
      uji: 'User test (for the team)', ujiP: 'Fill in with the farmer or PPL after they try the app. No NIK. A name only if they agree to be quoted. Saved on this phone.',
      consent: 'This person agrees to their answers being recorded.', role: 'Role', roles: ['farmer', 'PPL', 'P3A / farmer group', 'other'],
      q1: 'Would you use this before the dry season?', quote: 'Agrees to be quoted by name and office', who: 'Name and office (only if they agree to be quoted)', q1o: ['yes', 'maybe', 'no'],
      q2: 'What is missing?', q3: 'Who should receive this?', steps: 'Steps done',
      saveU: 'Save', csvU: 'Export CSV', nU: '{n} test records saved', needConsent: 'Tick the consent box first.',
      ask: 'Ask TailGuard', askP: 'Answers from this app\'s data files, with the source.',
      qs: ['Why does my field show this?', 'How sure is this?', 'What should I do?', 'What is El Niño doing now?', 'What can TailGuard not do?'],
      src: 'Source', noData: 'This data is not in the app, so there is no answer.',
      aWhyHi: '{head} is {g}. {hint}', aWhyLo: 'The score is low mainly because {g}.',
      aGreen: 'Greenness in the last clear image was {v} (typical for this region {t}).', aWet: 'Wetness was {v} (typical {t}).',
      hint: ['This usually means less green than the land around it in June, so little sign of a new crop.', 'This usually means this season\'s main crop peaked late or weakly.', 'This usually means drier soil or no flooding for planting yet.', 'This usually means the fields around it look the same way.', 'This usually means higher or sloping ground, or little rice land around it.', 'This usually means clouds left few clear images, so the model is less sure.'],
      aSure1: '{x100}', aSure2: 'In the {r} region in the 2026 dry season, the model ranked fields better than the best simple rule (AUC {m} vs {rr}, where 1 is perfect and 0.5 is guessing).',
      aSure2lo: 'In the {r} region in the 2026 dry season, the model did not rank fields better than the best simple rule (AUC {m} vs {rr}, where 1 is perfect and 0.5 is guessing).',
      aSure2no: 'The {r} region did not have enough shortfall fields in 2026 to be tested on its own.',
      aSure3: 'Across the 10 test regions, with data to 1 June, the model beat the best rule in 10 of 10. There is no ground-level field check yet.',
      aDo: '{act} If water is short, agree water turns with the P3A, consider a drought-tolerant variety your PPL recommends, and follow the KATAM planting calendar. This is general guidance, not a model output.',
      aOni: 'The latest El Niño index (ONI) is {a} ({s} {y}). {txt} Fetched {d}.', oniEl: 'Above +0.5 means El Niño. The dry season is usually drier.', oniLa: 'Below −0.5 means La Niña.', oniNeu: 'Between −0.5 and +0.5 means neutral.',
      aCant: 'Rainfall is not a model input. The number is for an 80 m satellite cell, not one paddy plot. The model estimates dry-season planting shortfall, not the wet season, pests or prices. It failed in Jember (AUC 0.51). There is no field check yet.'
    }
  };
  const L = () => (CFG.lang ? (CFG.lang() === 'en' ? 'en' : 'id') : (window.I18N && I18N.lang === 'en' ? 'en' : 'id'));
  const T = (k, v) => {
    let s = STR[L()][k];
    if (typeof s === 'string' && v) s = s.replace(/\{(\w+)\}/g, (m, x) => (v[x] !== undefined ? v[x] : m));
    return s;
  };
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  const D = { index: null, java: null, why: null, files: {}, map: null, cell: null, steps: {} };

  async function json(p) { const r = await fetch(BASE + p); if (!r.ok) throw new Error(p); return r.json(); }
  async function bin(p) { const r = await fetch(BASE + p); if (!r.ok) throw new Error(p); return r.arrayBuffer(); }

  /* Metres between two points, flat-earth approximation (fine under 1 km). */
  function metres(lat1, lon1, lat2, lon2) {
    const k = 111320, dx = (lon2 - lon1) * k * Math.cos(lat1 * Math.PI / 180), dy = (lat2 - lat1) * k;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* Find the scored cell nearest to (lat, lon) in the 2026 files. */
  async function nearestCell(lat, lon) {
    if (!D.index) D.index = await json('cells/index.json');
    if (!D.java) D.java = await json('java.json').catch(() => null);
    const keys = Object.keys(D.index.files).filter((k) => {
      const b = D.index.files[k].bbox;
      return k.endsWith('_' + YEAR) && lon >= b[0] && lon <= b[2] && lat >= b[1] && lat <= b[3];
    });
    if (!keys.length) return { outside: true };
    let best = null;
    for (const key of keys) {
      const m = D.index.files[key], n = m.n, step = D.index.step;
      if (!D.files[key]) {
        const buf = await bin('cells/' + key + '.bin');
        D.files[key] = { la: new Uint16Array(buf, 0, n), lo: new Uint16Array(buf, 2 * n, n), co: new Uint8Array(buf, 4 * n, n) };
      }
      const f = D.files[key];
      for (let i = 0; i < n; i++) {
        const cl = m.lat0 + f.la[i] * step, cn = m.lon0 + f.lo[i] * step;
        if (Math.abs(cl - lat) > 0.002 || Math.abs(cn - lon) > 0.002) continue;   // about 220 m
        const d = metres(lat, lon, cl, cn);
        if (!best || d < best.d) best = { key, i, d, lat: cl, lon: cn, code: f.co[i] };
      }
    }
    if (!best || best.d > MAX_M) return { none: true };
    const c = best.code;
    best.band = (c >> 4) & 7;          // 0..4 chance band, 7 = no chance
    best.seen = (c >> 3) & 1;          // 1 = shortfall seen July-November
    best.tile = best.key.split('_')[0];
    best.why = await cellReason(best);
    return best;
  }

  /* The model's main reason for this cell (tools/build_why.py), if present. */
  async function cellReason(c) {
    try {
      if (!D.why) D.why = await json('cells/why.json');
      if (!D.why.files[c.key]) return null;
      const n = D.index.files[c.key].n;
      if (!D.files[c.key].why) D.files[c.key].why = new Uint8Array(await bin('cells/' + c.key + '.why'), 0, 3 * n);
      const W = D.files[c.key].why, g = W[c.i];
      if (g === 63) return null;
      const up = g & 7, dn = (g >> 3) & 7;
      /* bytes 2 and 3: greenness (NDVI x 250) and wetness ((LSWI + 0.5) x 250)
         of the last clear image, 255 = no clear image */
      const nd = W[n + c.i], lw = W[2 * n + c.i];
      return { up: up < 6 ? up : null, dn: dn < 6 ? dn : null,
        ndvi: nd === 255 ? null : nd / 250, lswi: lw === 255 ? null : lw / 250 - 0.5,
        typ: D.why.files[c.key] };
    } catch (e) { return null; }
  }

  /* Regions where the model did no better than chance at 30 June (Jember 0.51). */
  function weak(tile) {
    const r = D.java && (D.java.regions || []).find((x) => x.tile === tile);
    const m = r && r.cut && r.cut['0630'] && r.cut['0630'].m;
    return typeof m === 'number' && m < 0.6;
  }

  function chanceText(band) {
    const mean = (D.index.chance && D.index.chance.mean) || [];
    const v = mean[band];
    if (typeof v !== 'number') return '';
    return v * 100 < 1 ? T('lt1') : T('of100', { x: String(Math.round(v * 100)) });
  }

  /* The 10 regions of the locked test, or the 18 checked later with the
     same frozen rules (java.json, regions[].tested). */
  function regionText(tile) {
    const r = D.java && (D.java.regions || []).find((x) => x.tile === tile);
    if (!r) return tile + ', ' + T('other');
    return (r.short || r.name || tile) + ', ' + (r.tested ? T('tested') : T('later'));
  }

  /* ------------------------------------------------------------ view */
  function saved() { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } }
  function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) { /* storage blocked */ } }
  function step(name) { if (!D.steps[name]) D.steps[name] = new Date().toISOString(); }

  function render() {
    const box = $('sw-body');
    if (!box) return;
    step('opened');
    const p = saved();
    box.innerHTML = `<h1>${esc(T('h'))}</h1>
      <p class="sw-intro">${esc(T('intro'))}</p>
      <div class="row sw-pick">
        <button class="btn sw-big" id="sw-gps" type="button">${esc(T('gps'))}</button>
        <button class="btn ghost sw-big" id="sw-mapbtn" type="button">${esc(T('map'))}</button>
      </div>
      <p id="sw-status" class="muted" role="status"></p>
      <div id="sw-map" class="map sw-map" hidden></div>
      <div id="sw-card"></div>
      ${ujiHtml()}`;
    $('sw-gps').onclick = useGps;
    $('sw-mapbtn').onclick = openMap;
    wireUji();
    if (p) show(p.lat, p.lon);
  }

  function status(s) { const el = $('sw-status'); if (el) el.textContent = s || ''; }

  function useGps() {
    if (!navigator.geolocation) { status(T('gpsFail')); return; }
    status(T('gpsWait'));
    navigator.geolocation.getCurrentPosition(
      (pos) => { status(''); pick(pos.coords.latitude, pos.coords.longitude); },
      () => { status(T('gpsFail')); openMap(); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  function openMap() {
    const el = $('sw-map');
    el.hidden = false;
    status(T('mapHint'));
    if (D.map) { D.map.resize(); return; }
    if (!window.maplibregl) return;
    const p = saved();
    D.map = new maplibregl.Map({
      container: el,
      style: { version: 8, sources: { sat: { type: 'raster', tileSize: 256, maxzoom: 18,
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        attribution: 'Esri, Maxar, Earthstar Geographics' } },
      layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe5e1' } }, { id: 'sat', type: 'raster', source: 'sat' }] },
      center: p ? [p.lon, p.lat] : [108.2, -7.0], zoom: p ? 15 : 7
    });
    D.map.on('click', (e) => pick(e.lngLat.lat, e.lngLat.lng));
  }

  function pick(lat, lon) {
    step('located');
    save({ lat, lon, saved: new Date().toISOString() });
    show(lat, lon);
  }

  async function show(lat, lon) {
    const card = $('sw-card');
    card.innerHTML = `<p class="loading">${esc(T('loading'))}</p>`;
    let c;
    try { c = await nearestCell(lat, lon); } catch (e) { card.innerHTML = `<p class="card warn">${esc(String(e.message || e))}</p>`; return; }
    if (c.outside) { card.innerHTML = `<p class="card warn">${esc(T('outside'))}</p>`; return; }
    if (c.none) { card.innerHTML = `<p class="card warn">${esc(T('none', { m: MAX_M }))}</p>`; return; }
    D.cell = c;
    step('card');
    if (D.map) {
      D.map.jumpTo({ center: [c.lon, c.lat], zoom: Math.max(D.map.getZoom(), 15) });
      if (D.marker) D.marker.remove();
      D.marker = new maplibregl.Marker({ color: '#c2272d' }).setLngLat([c.lon, c.lat]).addTo(D.map);
    }
    const hi = c.band >= 3 && c.band <= 4;     // stated chance 10 in 100 or more
    const lvl = c.band === 7 ? '—' : (hi ? T('lvlHi') : T('lvlLo'));
    /* A high cell shows what raised its score most; a low cell shows what
       lowered it most. Both come from the model's own contributions. */
    const w = c.why || {};
    const reasonHead = hi ? T('why') : T('whyLo');
    const reason = hi
      ? (w.up != null ? T('g')[w.up] : T('whyNone'))
      : (w.dn != null ? T('gN')[w.dn] + ' ' + T('normal') : T('whyNone'));
    card.innerHTML = `<div class="card sw-card ${hi ? 'hi' : 'lo'}">
        <p class="sw-lvl">${esc(lvl)}</p>
        <p class="sw-x">${esc(chanceText(c.band))}</p>
        <p><span class="small muted">${esc(reasonHead)}</span><br>${esc(reason)}</p>
        <p><span class="small muted">${esc(T('act'))}</span><br>${esc(hi ? T('actHi') : T('actLo'))} <span class="small muted">(${esc(T('actSrc'))})</span></p>
        ${weak(c.tile) ? `<p class="card warn">${esc(T('weak'))}</p>` : ''}
        <p class="sw-honest">${esc(T('honest'))}</p>
        <p class="small muted">${esc(T('when'))}<br>${esc(T('region'))} ${esc(regionText(c.tile))} · ${esc(T('dist', { m: Math.round(c.d) }))}</p>
        <div class="row">
          <button class="btn" id="sw-say" type="button">${esc(T('say'))}</button>
          <button class="btn" id="sw-share" type="button">${esc(T('share'))}</button>
        </div>
        <div class="row">
          <button class="btn ghost" id="sw-reveal" type="button">${esc(T('reveal'))}</button>
          <button class="btn ghost" id="sw-check" type="button">${esc(T('check'))}</button>
        </div>
        <p id="sw-seen" hidden></p>
      </div>
      ${askHtml()}`;
    const text = () => [lvl + '.', chanceText(c.band), reasonHead + '. ' + reason + '.', T('honest')].join(' ');
    $('sw-say').onclick = () => {
      step('read_aloud');
      if (!('speechSynthesis' in window)) return;
      const u = new SpeechSynthesisUtterance(text());
      u.lang = L() === 'en' ? 'en-GB' : 'id-ID';
      speechSynthesis.cancel(); speechSynthesis.speak(u);
    };
    $('sw-share').onclick = () => {
      step('shared');
      const url = 'https://maps.google.com/?q=' + c.lat.toFixed(5) + ',' + c.lon.toFixed(5);
      const msg = T('msg', { ll: c.lat.toFixed(5) + ', ' + c.lon.toFixed(5), lvl, x100: chanceText(c.band), when: T('when'), url });
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    };
    $('sw-reveal').onclick = () => {
      step('revealed');
      const el = $('sw-seen'); el.hidden = false;
      el.className = 'card ' + (c.seen ? 'warn' : '');
      el.textContent = c.seen ? T('seenS') : T('seenN');
    };
    wireAsk(c, hi);
    $('sw-check').onclick = () => {
      step('field_check');
      try { sessionStorage.setItem('tgd-check-at', JSON.stringify({ lat: c.lat, lon: c.lon })); } catch (e) { /* */ }
      if (CFG.cekUrl) location.href = CFG.cekUrl; else location.hash = '#cek';
    };
  }

  /* -------------------------------------------------- Tanya TailGuard
     Fixed questions, answered from this app's own files. No language model:
     every number shown is read from a file named under the answer, and a
     missing file gives "no data" instead of a guess. */
  function askHtml() {
    return `<details class="card sw-ask"><summary>${esc(T('ask'))}</summary>
      <p class="small muted">${esc(T('askP'))}</p>
      <div class="sw-qs">${T('qs').map((q, i) => `<button class="btn ghost" type="button" data-q="${i}">${esc(q)}</button>`).join('')}</div>
      <div id="sw-ans" aria-live="polite"></div></details>`;
  }

  async function answer(q, c, hi) {
    const w = c.why || {}, n2 = (v) => (v == null ? '—' : v.toFixed(2).replace('.', L() === 'id' ? ',' : '.'));
    if (q === 0) {
      if (!c.why) return { a: T('whyNone'), src: 'java/data/cells/why.json' };
      const g = hi ? (w.up != null ? T('g')[w.up] : null) : (w.dn != null ? T('gN')[w.dn] + ' ' + T('normal') : null);
      if (!g) return { a: T('whyNone'), src: 'java/data/cells/why.json' };
      const gl = g.charAt(0).toLowerCase() + g.slice(1);
      let a = hi ? T('aWhyHi', { head: T('why'), g: gl, hint: T('hint')[w.up] }) : T('aWhyLo', { head: T('whyLo'), g: gl });
      if (w.typ) {
        a += ' ' + T('aGreen', { v: n2(w.ndvi), t: n2(w.typ.ndvi) }) + ' ' + T('aWet', { v: n2(w.lswi), t: n2(w.typ.lswi) });
      }
      return { a, src: 'java/data/cells/' + c.key + '.why, why.json (LightGBM, 30 Juni / 30 June)' };
    }
    if (q === 1) {
      const r = D.java && (D.java.regions || []).find((x) => x.tile === c.tile);
      const f = r && (r.folds || []).find((x) => x.year === YEAR);
      const name = r ? (r.short || r.name) : c.tile;
      const part2 = f && f.ok && f.m != null
        ? T(f.m > f.r ? 'aSure2' : 'aSure2lo', { r: name, m: n2(f.m), rr: n2(f.r) }) : T('aSure2no', { r: name });
      return { a: [chanceText(c.band), part2, T('aSure3')].join(' '),
        src: 'java/data/cells/index.json (chance), java/data/java.json (regions, lead)' };
    }
    if (q === 2) {
      return { a: T('aDo', { act: hi ? T('actHi') : T('actLo') }), src: 'KATAM Terpadu (katam.litbang.pertanian.go.id), IRRI alternate wetting and drying' };
    }
    if (q === 3) {
      let o = null;
      try { const r = await fetch((CFG.oni || 'data/live/oni.json')); if (r.ok) o = await r.json(); } catch (e) { o = null; }
      if (!o || !o.latest) return { a: T('noData'), src: 'data/live/oni.json' };
      const a = Number(o.latest.anom);
      const txt = a >= 0.5 ? T('oniEl') : (a <= -0.5 ? T('oniLa') : T('oniNeu'));
      return { a: T('aOni', { a: (a > 0 ? '+' : '') + n2(a), s: o.latest.season, y: o.latest.year, txt, d: String(o.fetched_utc || '').slice(0, 10) }),
        src: 'NOAA CPC ONI, data/live/oni.json' };
    }
    return { a: T('aCant'), src: 'java/data/java.json, Metode' };
  }

  function wireAsk(c, hi) {
    document.querySelectorAll('.sw-qs [data-q]').forEach((b) => {
      b.onclick = async () => {
        step('asked_' + b.dataset.q);
        document.querySelectorAll('.sw-qs [data-q]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        const r = await answer(+b.dataset.q, c, hi);
        $('sw-ans').innerHTML = `<p class="sw-a"><b>${esc(T('qs')[+b.dataset.q])}</b><br>${esc(r.a)}</p>
          <p class="small muted">${esc(T('src'))} ${esc(r.src)}</p>
          <button class="btn ghost" type="button" id="sw-asay">${esc(T('say'))}</button>`;
        $('sw-asay').onclick = () => {
          if (!('speechSynthesis' in window)) return;
          const u = new SpeechSynthesisUtterance(r.a);
          u.lang = L() === 'en' ? 'en-GB' : 'id-ID';
          speechSynthesis.cancel(); speechSynthesis.speak(u);
        };
      };
    });
  }

  /* ------------------------------------------------------ user test */
  function ujiAll() { try { return JSON.parse(localStorage.getItem(UJI) || '[]'); } catch (e) { return []; } }
  function ujiHtml() {
    const radios = (name, opts) => opts.map((o, i) => `<label class="opt"><input type="radio" name="${name}" value="${i}"> ${esc(o)}</label>`).join('');
    return `<details class="card sw-uji"><summary><b>${esc(T('uji'))}</b></summary>
      <p class="small muted">${esc(T('ujiP'))}</p>
      <form id="sw-uji" class="form">
        <label class="opt"><input type="checkbox" name="consent"> ${esc(T('consent'))}</label>
        <p><b>${esc(T('role'))}</b><br>${radios('role', T('roles'))}</p>
        <p><b>${esc(T('q1'))}</b><br>${radios('q1', T('q1o'))}</p>
        <label>${esc(T('q2'))}<textarea name="q2" rows="2"></textarea></label>
        <label>${esc(T('q3'))}<textarea name="q3" rows="2"></textarea></label>
        <label class="opt"><input type="checkbox" name="quote"> ${esc(T('quote'))}</label>
        <label>${esc(T('who'))}<input name="who" type="text" autocomplete="off"></label>
        <p class="row"><button class="btn" type="submit">${esc(T('saveU'))}</button>
        <button class="btn ghost" type="button" id="sw-ujicsv">${esc(T('csvU'))}</button></p>
        <p class="small" id="sw-ujin"></p>
      </form></details>`;
  }
  function wireUji() {
    const f = $('sw-uji');
    const count = () => { $('sw-ujin').textContent = T('nU', { n: ujiAll().length }); };
    count();
    f.onsubmit = (e) => {
      e.preventDefault();
      if (!f.consent.checked) { $('sw-ujin').textContent = T('needConsent'); return; }
      const val = (n) => { const x = f.querySelector('input[name="' + n + '"]:checked'); return x ? STR.en[n === 'role' ? 'roles' : 'q1o'][+x.value] : ''; };
      const rec = {
        time_utc: new Date().toISOString(), role: val('role'), use_in_june: val('q1'),
        missing: f.q2.value.trim(), who_should_get_it: f.q3.value.trim(),
        may_quote: f.quote.checked ? 'yes' : 'no', name_office: f.quote.checked ? f.who.value.trim() : '',
        steps: Object.keys(D.steps).map((k) => k + '@' + D.steps[k]).join(' '),
        cell_lat: D.cell ? D.cell.lat.toFixed(5) : '', cell_lon: D.cell ? D.cell.lon.toFixed(5) : '',
        band: D.cell ? D.cell.band : '', lang: L()
      };
      const all = ujiAll(); all.push(rec);
      try { localStorage.setItem(UJI, JSON.stringify(all)); } catch (er) { /* full */ }
      f.reset(); count();
    };
    $('sw-ujicsv').onclick = () => {
      const all = ujiAll(); if (!all.length) return;
      const cols = all.reduce((c, r) => c.concat(Object.keys(r).filter((k) => c.indexOf(k) < 0)), []);
      const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
      const csv = [cols.join(',')].concat(all.map((r) => cols.map((c) => q(r[c])).join(','))).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = 'tailguard_uji_pengguna.csv'; a.click();
    };
  }

  window.Sawah = { render, nearestCell };
})();
