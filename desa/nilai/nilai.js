/* TailGuard Desa - Nilai Chip (Plan B, blinded 3-rater check).
 *
 * Loads chips/index.json (chip ids + panel dates only) and never loads
 * chips/key.json: the page cannot know which field a chip shows or what our
 * label says. Answers are kept per rater in localStorage and exported as the
 * DATA-CONTRACTS rater CSV:  rater,chip_id,point_id,label,seconds,waktu_iso
 * point_id is left empty on purpose; analysis/validate.py fills it from key.json.
 * In demo mode (no index.json yet) the 60 old labelcheck chips are used, whose
 * file names already show the point id, so point_id is filled there.
 */
'use strict';
(function () {
  var LABELS = ['gagal', 'bera', 'sehat', 'tidak_bisa'];
  var CSV_HEADER = 'rater,chip_id,point_id,label,seconds,waktu_iso';
  var STORE = 'tg-nilai-v1';
  var DEMO_SEED = 'tailguard-demo-60';

  var T = {
    id: {
      title: 'Nilai Chip', demo_badge: 'MODE DEMO', loading: 'Memuat…',
      start_h: 'Penilaian buta chip satelit',
      missing_h: 'Chip belum dibuat — jalankan tools/mac/make_rater_chips.py di Mac',
      missing_p: 'File chips/index.json tidak ditemukan. Untuk mencoba alat ini sekarang, pakai mode demo dengan 60 chip lama dari Label Check (2 panel: 2022 dan 2023). Hasil demo tidak dipakai untuk analisis.',
      demo_btn: 'Pakai mode demo',
      start_p: 'Anda akan melihat potongan citra Sentinel-2 warna asli dari satu sawah pada beberapa tanggal. Untuk tiap chip, pilih apa yang terjadi pada sawah di tengah tanda silang pada <b>musim gadu 2023</b>. Anda tidak diberi tahu label komputer — itulah tujuannya.',
      rule1: 'Kerjakan sendiri. Jangan berdiskusi dengan penilai lain sampai semua selesai.',
      rule2: 'Jangan buka file lain di folder chips/ (terutama key.json) dan jangan cari lokasinya di peta.',
      rule3: 'Nilai hanya sawah di tengah tanda silang, bukan sawah tetangga.',
      rule4: 'Kalau ragu karena awan, bayangan, atau gambar hitam, pilih "tidak bisa dinilai". Jangan menebak.',
      name_label: 'Nama atau inisial Anda',
      train_btn: 'Latihan dulu (wajib pertama kali)', start_btn: 'Mulai menilai',
      resume_btn: 'Lanjutkan ({n} / {N})',
      resume_info: 'Sesi tersimpan ditemukan untuk nama ini: {n} dari {N} chip sudah dinilai.',
      new_info: 'Urutan chip Anda diacak dari nama ini. Pakai nama yang sama untuk melanjutkan.',
      train_h: 'Latihan: cara membaca chip', back_start: 'Kembali',
      train_done: 'Saya paham, mulai menilai',
      chip: 'Chip', question: 'Sawah di tengah, gadu 2023:',
      l_gagal: 'Gagal', l_gagal_s: 'ditanam, lalu puso',
      l_bera: 'Bera', l_bera_s: 'tidak ditanam',
      l_sehat: 'Sehat', l_sehat_s: 'tumbuh normal',
      l_tb: 'Tidak bisa dinilai', l_tb_s: 'awan / gelap / ragu',
      prev: '← Sebelumnya', next: 'Berikutnya →', undo: 'Batalkan jawaban terakhir',
      help: 'Lihat latihan', finish: 'Ekspor / selesai',
      keys: 'Tombol: 1 gagal · 2 bera · 3 sehat · 4 tidak bisa dinilai · ← / Backspace sebelumnya · → berikutnya · Z batalkan. Tersimpan otomatis di perangkat ini.',
      done_h: 'Ekspor hasil', download: 'Unduh CSV', copy: 'Salin ke clipboard',
      back_rate: 'Kembali menilai', switch: 'Ganti penilai',
      csv_label: 'Isi CSV (bisa disalin manual bila unduhan tidak jalan)',
      send: 'Kirim file CSV ini ke Akmal/Muba. Jangan buka key.json.',
      footer: 'Berisi data Copernicus Sentinel-2 (ESA) yang diolah. Jawaban disimpan hanya di peramban ini sampai diekspor. Halaman ini tidak pernah memuat label komputer atau key.json.',
      done_all: 'Selesai! {n} dari {N} chip sudah dinilai oleh {r}. Unduh CSV dan kirimkan.',
      done_part: 'Baru {n} dari {N} chip dinilai oleh {r}. Anda bisa mengekspor sekarang dan melanjutkan nanti.',
      copied: 'Tersalin. Tempel ke WhatsApp/email dan simpan sebagai .csv.',
      copy_fail: 'Tidak bisa menyalin otomatis. Pilih semua teks di kotak di bawah lalu salin.',
      img_err: 'Gambar tidak bisa dimuat. Pilih "tidak bisa dinilai" (4).',
      alt: 'Citra Sentinel-2 warna asli, {k} panel dari kiri ke kanan: {d}. Tanda silang kuning di tengah tiap panel.',
      no_date: 'tanpa data', demo_rater: ' (demo)',
      panels_demo: ['Gadu 2022', 'Gadu 2023'],
      panels_note_demo: 'Mode demo: chip lama hanya punya 2 panel (2022 kiri, 2023 kanan) dan kotak kuning, bukan 3 panel.',
      load_ok: '{N} chip siap.', load_demo: 'Mode demo: {N} chip Label Check.',
      load_fail: 'Chip demo juga tidak bisa dimuat. Jalankan dari server lokal: python3 -m http.server di folder repo, lalu buka /desa/nilai/.',
      confirm_switch: 'Ganti penilai? Jawaban yang sudah ada tetap tersimpan di perangkat ini.',
      training: [
        '<p>Tiap chip menunjukkan <b>sawah yang sama, 400 m × 400 m</b>, warna asli seperti foto dari atas, pada tiga waktu dari kiri ke kanan:</p>' +
        '<ol><li><b>Gadu 2022 (puncak)</b> — musim normal, sebagai pembanding: seperti apa sawah ini kalau ditanam.</li>' +
        '<li><b>Juli 2023</b> — masa olah tanah dan tanam: sawah yang akan ditanam biasanya tergenang (gelap kebiruan/hitam) atau cokelat basah karena baru dibajak.</li>' +
        '<li><b>Sep–Okt 2023</b> — saat padi gadu 2023 seharusnya paling hijau.</li></ol>' +
        '<p>Tanda silang kuning menunjuk satu sawah di tengah. Lihat <b>kotak kecil di antara ujung-ujung tanda silang</b>. Tanggal tiap panel tertulis di atas gambar.</p>',
        '<div class="card"><h3>Contoh 1 — Gagal (ditanam, lalu puso)</h3>' +
        '<p>Panel 1: hijau rata (2022 ditanam normal). Panel 2: gelap tergenang atau cokelat basah — ada tanda <b>sawah disiapkan atau ditanam</b>. Panel 3: <b>cokelat, kuning pucat, atau hijau tipis berbintik</b>, jauh lebih pucat daripada panel 1 dan daripada sawah tetangga yang sehat. Padi ditanam tetapi tidak tumbuh atau mengering.</p></div>',
        '<div class="card"><h3>Contoh 2 — Bera (tidak ditanam)</h3>' +
        '<p>Panel 1 boleh hijau. Panel 2: <b>cokelat muda kering atau kekuningan, tanpa genangan</b> — tidak ada tanda pengolahan tanah atau air. Panel 3: tetap cokelat kering, atau rumput/semak tipis yang tidak rapi (bukan petak padi yang rata). Petani memang tidak menanam musim itu.</p>' +
        '<p class="small muted">Gagal vs bera adalah bagian tersulit. Petunjuk utama: apakah ada air atau tanah basah pada panel Juli? Kalau tidak ada petunjuk sama sekali, pilih "tidak bisa dinilai".</p></div>',
        '<div class="card"><h3>Contoh 3 — Sehat</h3>' +
        '<p>Panel 3 <b>hijau rata, kira-kira sehijau panel 1</b> (atau lebih). Panel 2 boleh cokelat atau tergenang — itu normal karena baru tanam. Sawah yang ditanam terlambat bisa masih hijau muda di panel 3; kalau jelas ada tanaman yang tumbuh, itu tetap sehat.</p></div>',
        '<div class="card"><h3>Tidak bisa dinilai</h3><p>Awan putih, kabut, bayangan awan yang gelap, atau bagian hitam (tidak ada data) menutupi sawah di tengah pada panel yang menentukan (terutama panel 3). Lebih baik "tidak bisa dinilai" daripada menebak.</p></div>' +
        '<p class="small muted">Tidak ada contoh gambar di latihan ini supaya Anda tidak "belajar" dari chip yang nanti dinilai. Kerjakan dengan tempo wajar: biasanya 5–20 detik per chip.</p>'
      ]
    },
    en: {
      title: 'Chip Rating', demo_badge: 'DEMO MODE', loading: 'Loading…',
      start_h: 'Blinded rating of satellite chips',
      missing_h: 'Chips not made yet — run tools/mac/make_rater_chips.py on the Mac',
      missing_p: 'chips/index.json was not found. To try the tool today, use demo mode with the 60 old Label Check chips (2 panels: 2022 and 2023). Demo results are not used in the analysis.',
      demo_btn: 'Use demo mode',
      start_p: 'You will see true-colour Sentinel-2 cut-outs of one rice field on several dates. For each chip, choose what happened to the field at the centre of the crosshair in the <b>2023 dry season (gadu)</b>. You are not told the computer\'s label — that is the point.',
      rule1: 'Work alone. Do not discuss with the other raters until everyone has finished.',
      rule2: 'Do not open other files in chips/ (especially key.json) and do not look the location up on a map.',
      rule3: 'Rate only the field at the centre of the crosshair, not its neighbours.',
      rule4: 'If cloud, shadow or a black image makes you unsure, choose "can\'t tell". Do not guess.',
      name_label: 'Your name or initials',
      train_btn: 'Training first (required the first time)', start_btn: 'Start rating',
      resume_btn: 'Continue ({n} / {N})',
      resume_info: 'Saved session found for this name: {n} of {N} chips rated.',
      new_info: 'Your chip order is shuffled from this name. Use the same name to continue later.',
      train_h: 'Training: how to read a chip', back_start: 'Back',
      train_done: 'Got it, start rating',
      chip: 'Chip', question: 'Centre field, 2023 dry season:',
      l_gagal: 'Failed', l_gagal_s: 'planted, then lost',
      l_bera: 'Fallow', l_bera_s: 'not planted',
      l_sehat: 'Healthy', l_sehat_s: 'grew normally',
      l_tb: 'Can\'t tell', l_tb_s: 'cloud / dark / unsure',
      prev: '← Previous', next: 'Next →', undo: 'Undo last answer',
      help: 'Show training', finish: 'Export / finish',
      keys: 'Keys: 1 failed · 2 fallow · 3 healthy · 4 can\'t tell · ← / Backspace previous · → next · Z undo. Saved automatically on this device.',
      done_h: 'Export results', download: 'Download CSV', copy: 'Copy to clipboard',
      back_rate: 'Back to rating', switch: 'Switch rater',
      csv_label: 'CSV content (copy by hand if the download does not work)',
      send: 'Send this CSV file to Akmal/Muba. Do not open key.json.',
      footer: 'Contains modified Copernicus Sentinel-2 data (ESA). Answers stay in this browser until exported. This page never loads the computer\'s labels or key.json.',
      done_all: 'Done! {r} rated {n} of {N} chips. Download the CSV and send it.',
      done_part: '{r} has rated {n} of {N} chips so far. You can export now and continue later.',
      copied: 'Copied. Paste into WhatsApp/email and save as .csv.',
      copy_fail: 'Could not copy automatically. Select all the text in the box below and copy it.',
      img_err: 'The image could not be loaded. Choose "can\'t tell" (4).',
      alt: 'True-colour Sentinel-2 image, {k} panels left to right: {d}. Yellow crosshair at the centre of each panel.',
      no_date: 'no data', demo_rater: ' (demo)',
      panels_demo: ['Gadu 2022', 'Gadu 2023'],
      panels_note_demo: 'Demo mode: the old chips have only 2 panels (2022 left, 2023 right) and a yellow box, not 3 panels.',
      load_ok: '{N} chips ready.', load_demo: 'Demo mode: {N} Label Check chips.',
      load_fail: 'The demo chips could not be loaded either. Serve the repo locally: python3 -m http.server in the repo folder, then open /desa/nilai/.',
      confirm_switch: 'Switch rater? Existing answers stay saved on this device.',
      training: [
        '<p>Each chip shows <b>the same field, 400 m × 400 m</b>, in true colour like an aerial photo, at three times from left to right:</p>' +
        '<ol><li><b>Gadu 2022 (peak)</b> — a normal season, for comparison: what this field looks like when planted.</li>' +
        '<li><b>July 2023</b> — land preparation and transplanting: a field about to be planted is usually flooded (dark blue/black) or wet brown from ploughing.</li>' +
        '<li><b>Sep–Oct 2023</b> — when the 2023 dry-season rice should be greenest.</li></ol>' +
        '<p>The yellow crosshair points at one field in the centre. Look at <b>the small square between the crosshair arms</b>. Panel dates are written above the image.</p>',
        '<div class="card"><h3>Example 1 — Failed (planted, then lost)</h3>' +
        '<p>Panel 1: even green (normal crop in 2022). Panel 2: dark flooded or wet brown — signs the field was <b>prepared or planted</b>. Panel 3: <b>brown, pale yellow or thin speckled green</b>, much paler than panel 1 and than healthy neighbours. Rice was planted but did not grow or dried out.</p></div>',
        '<div class="card"><h3>Example 2 — Fallow (not planted)</h3>' +
        '<p>Panel 1 may be green. Panel 2: <b>dry light brown or yellowish, no standing water</b> — no sign of ploughing or water. Panel 3: still dry brown, or thin uneven grass/scrub (not an even rice plot). The farmer did not plant that season.</p>' +
        '<p class="small muted">Failed vs fallow is the hardest part. The main clue: is there water or wet soil in the July panel? If there is no clue at all, choose "can\'t tell".</p></div>',
        '<div class="card"><h3>Example 3 — Healthy</h3>' +
        '<p>Panel 3 is <b>evenly green, about as green as panel 1</b> (or greener). Panel 2 may be brown or flooded — that is normal just after planting. A late-planted field may still be light green in panel 3; if a crop is clearly growing, it is healthy.</p></div>',
        '<div class="card"><h3>Can\'t tell</h3><p>White cloud, haze, dark cloud shadow, or black (no data) covers the centre field in the panel that matters (mainly panel 3). "Can\'t tell" is better than a guess.</p></div>' +
        '<p class="small muted">There are no example images here, so you do not "learn" from chips you will rate. Work at a steady pace: usually 5–20 seconds per chip.</p>'
      ]
    }
  };

  var $ = function (id) { return document.getElementById(id); };
  var lang = 'id';
  try { lang = localStorage.getItem(STORE + ':lang') || 'id'; } catch (e) { /* private mode */ }
  if (!T[lang]) lang = 'id';

  var DATA = null;     // {mode: 'real'|'demo', chips: [{chip_id, src, dates[], point_id}], panels: [labels]}
  var S = null;        // current rater session
  var cur = -1;        // index into S.order currently shown
  var shownAt = 0;     // performance.now() when the current chip became visible
  var tick = null;

  function t(k, vars) {
    var s = T[lang][k];
    if (s === undefined) s = T.id[k];
    if (typeof s === 'string' && vars) {
      s = s.replace(/\{(\w+)\}/g, function (_, v) { return vars[v] !== undefined ? vars[v] : ''; });
    }
    return s;
  }

  function applyLang() {
    document.documentElement.lang = lang;
    $('langBtn').textContent = lang === 'id' ? 'EN' : 'ID';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      el.textContent = t(el.getAttribute('data-i18n'));
    });
    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      el.innerHTML = t(el.getAttribute('data-i18n-html'));
    });
    $('trainBody').innerHTML = t('training').join('') +
      (DATA && DATA.mode === 'demo' ? '<p class="notice small">' + t('panels_note_demo') + '</p>' : '');
    updateResume();
    if (!$('s-rate').hidden) renderChip();
    if (!$('s-done').hidden) renderDone();
    if (DATA) setLoadInfo();
  }

  /* ---------- seeded shuffle ---------- */
  function hash32(str) {                       // FNV-1a
    var h = 0x811c9dc5;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var x = Math.imul(a ^ (a >>> 15), 1 | a);
      x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, seedStr) {
    var a = arr.slice(), rnd = mulberry32(hash32(seedStr));
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function normName(n) { return n.trim().replace(/\s+/g, ' ').toLowerCase(); }

  /* ---------- storage ---------- */
  function skey(name) { return STORE + ':' + DATA.mode + ':' + normName(name); }
  function loadSession(name) {
    try { return JSON.parse(localStorage.getItem(skey(name)) || 'null'); } catch (e) { return null; }
  }
  function persist() {
    if (!S) return;
    try { localStorage.setItem(skey(S.rater), JSON.stringify(S)); } catch (e) { /* full or private */ }
  }
  function nDone() { return S ? Object.keys(S.answers).length : 0; }

  /* ---------- data loading ---------- */
  function getJSON(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }

  function loadReal() {
    return getJSON('chips/index.json').then(function (ix) {
      if (!ix || !Array.isArray(ix.chips) || !ix.chips.length) throw new Error('empty index');
      var panels = (ix.panels || []).map(function (p) { return typeof p === 'string' ? p : p.label; });
      return {
        mode: 'real', panels: panels,
        chips: ix.chips.map(function (c) {
          return { chip_id: c.chip_id, src: 'chips/' + (c.file || c.chip_id + '.png'),
                   dates: c.dates || [], point_id: '' };
        })
      };
    });
  }

  function loadDemo() {
    return getJSON('../../labelcheck/points.json').then(function (pj) {
      var pts = shuffled(pj.points, DEMO_SEED);
      return {
        mode: 'demo', panels: null,
        chips: pts.map(function (p, i) {
          return { chip_id: 'D' + String(i + 1).padStart(3, '0'),
                   src: '../../labelcheck/' + p.chip,
                   dates: [p.reference_date, p.outcome_date],
                   point_id: p.point_id };
        })
      };
    });
  }

  function setLoadInfo() {
    $('loadInfo').textContent = DATA.mode === 'demo'
      ? t('load_demo', { N: DATA.chips.length }) : t('load_ok', { N: DATA.chips.length });
  }

  function useData(d) {
    DATA = d;
    DATA.byId = {};
    DATA.chips.forEach(function (c) { DATA.byId[c.chip_id] = c; });
    $('demoBadge').hidden = d.mode !== 'demo';
    $('missing').hidden = true;
    setLoadInfo();
    applyLang();
    updateResume();
  }

  /* ---------- screens ---------- */
  function show(id) {
    ['s-start', 's-train', 's-rate', 's-done'].forEach(function (s) { $(s).hidden = s !== id; });
    if (id !== 's-rate') pauseTimer();
    window.scrollTo(0, 0);
    var h = $(id).querySelector('h2:not([hidden])');
    if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  }

  function updateResume() {
    var name = $('raterName').value;
    var ok = !!DATA && normName(name).length > 0;
    $('startBtn').disabled = !ok;
    $('trainDone').disabled = !ok;
    if (!ok) { $('resumeInfo').textContent = ''; $('startBtn').textContent = t('start_btn'); return; }
    var s = loadSession(name);
    var N = DATA.chips.length;
    if (s && Object.keys(s.answers).length) {
      var n = Object.keys(s.answers).length;
      $('resumeInfo').textContent = t('resume_info', { n: n, N: N });
      $('startBtn').textContent = t('resume_btn', { n: n, N: N });
    } else {
      $('resumeInfo').textContent = t('new_info');
      $('startBtn').textContent = t('start_btn');
    }
  }

  function startSession() {
    var name = $('raterName').value.trim().replace(/\s+/g, ' ');
    if (!DATA || !name) return;
    S = loadSession(name);
    var ids = DATA.chips.map(function (c) { return c.chip_id; }).sort();
    if (!S || !Array.isArray(S.order)) {
      S = { rater: name, mode: DATA.mode, order: shuffled(ids, 'nilai|' + DATA.mode + '|' + normName(name)),
            answers: {}, time: {}, history: [], started: new Date().toISOString() };
    } else {
      // Chips added or removed since the session began: keep the old order,
      // drop missing ids, append new ones in a seeded order.
      var have = {};
      S.order = S.order.filter(function (id) { return DATA.byId[id]; });
      S.order.forEach(function (id) { have[id] = 1; });
      var extra = ids.filter(function (id) { return !have[id]; });
      S.order = S.order.concat(shuffled(extra, 'nilai+|' + normName(name)));
    }
    persist();
    show('s-rate');
    goto(firstOpen(0));
  }

  function firstOpen(from) {
    for (var i = 0; i < S.order.length; i++) {
      var k = (from + i) % S.order.length;
      if (!S.answers[S.order[k]]) return k;
    }
    return -1;
  }

  /* ---------- timer ---------- */
  function pauseTimer() {
    if (S && cur >= 0 && shownAt) {
      var id = S.order[cur];
      S.time[id] = (S.time[id] || 0) + (performance.now() - shownAt) / 1000;
      shownAt = 0;
      persist();
    }
    if (tick) { clearInterval(tick); tick = null; }
  }
  function resumeTimer() {
    if (!S || cur < 0 || $('s-rate').hidden || document.hidden) return;
    shownAt = performance.now();
    if (!tick) tick = setInterval(drawTimer, 500);
    drawTimer();
  }
  function secondsOn(id) {
    var s = S.time[id] || 0;
    if (shownAt && S.order[cur] === id) s += (performance.now() - shownAt) / 1000;
    return s;
  }
  function drawTimer() {
    if (cur < 0) return;
    var s = Math.floor(secondsOn(S.order[cur]));
    $('timer').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) pauseTimer(); else resumeTimer();
  });

  /* ---------- rating ---------- */
  function goto(i) {
    pauseTimer();
    if (i < 0) { show('s-done'); renderDone(); return; }
    cur = Math.max(0, Math.min(S.order.length - 1, i));
    renderChip();
    resumeTimer();
    // Preload the next image so the rater is not slowed by the network.
    var nx = S.order[cur + 1];
    if (nx) { var im = new Image(); im.src = DATA.byId[nx].src; }
  }

  function move(delta) {
    if (!S || cur < 0) return;
    var k = cur + delta;
    if (k < 0 || k >= S.order.length) return;
    goto(k);
  }

  function renderChip() {
    if (!S || cur < 0) return;
    var id = S.order[cur], c = DATA.byId[id];
    var N = S.order.length, n = nDone();
    $('chipId').textContent = id;
    $('progText').textContent = n + ' / ' + N;
    var pct = N ? Math.round(100 * n / N) : 0;
    $('barFill').style.width = pct + '%';
    $('bar').setAttribute('aria-valuenow', String(pct));
    var labels = DATA.panels && DATA.panels.length ? DATA.panels : t('panels_demo');
    var caps = c.dates.map(function (d, k) {
      return (labels[k] ? labels[k] + ': ' : '') + (d || t('no_date'));
    });
    $('captions').innerHTML = '';
    caps.forEach(function (txt) {
      var s = document.createElement('span'); s.textContent = txt; $('captions').appendChild(s);
    });
    var wrap = $('chipWrap');
    var old = wrap.querySelector('.imgerr'); if (old) old.remove();
    var img = $('chipImg');
    img.hidden = false;
    img.onerror = function () {
      img.hidden = true;
      var p = document.createElement('p'); p.className = 'imgerr'; p.textContent = t('img_err');
      wrap.appendChild(p);
    };
    img.alt = t('alt', { k: caps.length, d: caps.join('; ') });
    if (img.getAttribute('src') !== c.src) img.src = c.src;
    var a = S.answers[id];
    document.querySelectorAll('.choice').forEach(function (b) {
      b.setAttribute('aria-pressed', a && a.label === b.getAttribute('data-label') ? 'true' : 'false');
    });
    $('prevBtn').disabled = cur === 0;
    $('nextBtn').disabled = cur >= N - 1;
    $('undoBtn').disabled = !S.history.length;
  }

  function answer(label) {
    if (!S || cur < 0 || LABELS.indexOf(label) < 0) return;
    pauseTimer();
    var id = S.order[cur];
    var prev = S.answers[id] || null;
    S.answers[id] = { label: label, seconds: Math.round((S.time[id] || 0) * 10) / 10,
                      waktu_iso: new Date().toISOString() };
    S.history.push({ id: id, prev: prev });
    if (S.history.length > 500) S.history.shift();
    persist();
    var nxt = firstOpen(cur + 1);
    if (nxt < 0) { show('s-done'); renderDone(); return; }
    goto(nxt);
  }

  function undo() {
    if (!S || !S.history.length) return;
    pauseTimer();
    var h = S.history.pop();
    if (h.prev) S.answers[h.id] = h.prev; else delete S.answers[h.id];
    persist();
    show('s-rate');
    goto(S.order.indexOf(h.id));
  }

  /* ---------- export ---------- */
  function csvCell(v) {
    var s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV() {
    var lines = [CSV_HEADER];
    var rows = S.order.filter(function (id) { return S.answers[id]; }).map(function (id) {
      return { id: id, a: S.answers[id] };
    }).sort(function (x, y) { return x.a.waktu_iso < y.a.waktu_iso ? -1 : x.a.waktu_iso > y.a.waktu_iso ? 1 : 0; });
    var rater = S.rater + (DATA.mode === 'demo' ? t('demo_rater') : '');
    rows.forEach(function (r) {
      lines.push([rater, r.id, DATA.byId[r.id] ? DATA.byId[r.id].point_id : '', r.a.label,
                  r.a.seconds.toFixed(1), r.a.waktu_iso].map(csvCell).join(','));
    });
    return lines.join('\n') + '\n';
  }
  function fileName() {
    var safe = normName(S.rater).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'penilai';
    var d = new Date().toISOString().slice(0, 10);
    return (DATA.mode === 'demo' ? 'DEMO_' : '') + 'nilai_' + safe + '_' + d + '.csv';
  }
  function renderDone() {
    if (!S) return;
    var N = S.order.length, n = nDone();
    $('doneInfo').textContent = t(n >= N ? 'done_all' : 'done_part', { n: n, N: N, r: S.rater });
    var cnt = { gagal: 0, bera: 0, sehat: 0, tidak_bisa: 0 };
    Object.keys(S.answers).forEach(function (k) { cnt[S.answers[k].label]++; });
    var names = { gagal: 'l_gagal', bera: 'l_bera', sehat: 'l_sehat', tidak_bisa: 'l_tb' };
    $('counts').innerHTML = '';
    LABELS.forEach(function (l) {
      var tr = document.createElement('tr');
      var a = document.createElement('td'); a.textContent = t(names[l]);
      var b = document.createElement('td'); b.textContent = String(cnt[l]);
      tr.appendChild(a); tr.appendChild(b); $('counts').appendChild(tr);
    });
    $('csvOut').value = toCSV();
    $('copyMsg').textContent = '';
  }
  function download() {
    var blob = new Blob([toCSV()], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName();
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function copy() {
    var text = toCSV();
    var ta = $('csvOut');
    ta.value = text;
    function fallback() {
      ta.focus(); ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      $('copyMsg').textContent = ok ? t('copied') : t('copy_fail');
    }
    if (navigator.clipboard && window.isSecureContext) {
      var settled = false;
      // Some browsers leave the promise pending without permission.
      var timer = setTimeout(function () { if (!settled) { settled = true; fallback(); } }, 1500);
      navigator.clipboard.writeText(text).then(function () {
        if (settled) return; settled = true; clearTimeout(timer);
        $('copyMsg').textContent = t('copied');
      }, function () { if (!settled) { settled = true; clearTimeout(timer); fallback(); } });
    } else {
      fallback();
    }
  }

  /* ---------- events ---------- */
  $('langBtn').addEventListener('click', function () {
    lang = lang === 'id' ? 'en' : 'id';
    try { localStorage.setItem(STORE + ':lang', lang); } catch (e) { /* ignore */ }
    applyLang();
  });
  $('raterName').addEventListener('input', updateResume);
  $('raterName').addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !$('startBtn').disabled) startSession();
  });
  $('demoBtn').addEventListener('click', function () {
    loadDemo().then(useData, function () { $('loadInfo').textContent = t('load_fail'); });
  });
  $('trainBtn').addEventListener('click', function () { show('s-train'); });
  $('trainBack').addEventListener('click', function () { show(S ? 's-rate' : 's-start'); if (S) goto(cur); });
  $('trainDone').addEventListener('click', function () {
    if (S) { show('s-rate'); goto(cur); } else startSession();
  });
  $('startBtn').addEventListener('click', startSession);
  document.querySelectorAll('.choice').forEach(function (b) {
    b.addEventListener('click', function () { answer(b.getAttribute('data-label')); });
  });
  $('prevBtn').addEventListener('click', function () { move(-1); });
  $('nextBtn').addEventListener('click', function () { move(1); });
  $('undoBtn').addEventListener('click', undo);
  $('helpBtn').addEventListener('click', function () { show('s-train'); });
  $('finishBtn').addEventListener('click', function () { show('s-done'); renderDone(); });
  $('backRate').addEventListener('click', function () {
    show('s-rate'); var k = firstOpen(Math.max(cur, 0)); goto(k < 0 ? cur : k);
  });
  $('switchBtn').addEventListener('click', function () {
    if (!window.confirm(t('confirm_switch'))) return;
    pauseTimer(); S = null; cur = -1; $('raterName').value = ''; updateResume(); show('s-start');
    $('raterName').focus();
  });
  $('dlBtn').addEventListener('click', download);
  $('copyBtn').addEventListener('click', copy);

  document.addEventListener('keydown', function (e) {
    if ($('s-rate').hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    var k = e.key;
    if (k >= '1' && k <= '4') { e.preventDefault(); answer(LABELS[+k - 1]); }
    else if (k === 'ArrowLeft' || k === 'Backspace') { e.preventDefault(); move(-1); }
    else if (k === 'ArrowRight') { e.preventDefault(); move(1); }
    else if (k === 'z' || k === 'Z' || k === 'u' || k === 'U') { e.preventDefault(); undo(); }
  });
  window.addEventListener('pagehide', pauseTimer);

  /* ---------- boot ---------- */
  applyLang();
  loadReal().then(useData, function () {
    $('loadInfo').textContent = '';
    $('missing').hidden = false;
    $('startBtn').disabled = true;
  });
})();
