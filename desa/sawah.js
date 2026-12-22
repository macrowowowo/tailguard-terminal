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
 * My fields (Lahan saya): many fields kept in localStorage 'tg-fields' as
 * [{id, name, lat, lon, created, notes}] (COMMON2 contract E), each listed
 * with a mini status (level word, chance, data cutoff), and moved in and out
 * as GeoJSON points.
 *
 * Data cutoff: the one the main map shows (window.JavaMap.state.cutoff, or the
 * last window 'tg-cutoff' event), else 30 June. The 1 June files are
 * cells/<TILE>_<YEAR>_0601.bin and .why with index.json chance_0601
 * (COMMON2 contract A). A tile without them falls back to 30 June, and the
 * card says which date it used.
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
  const FKEY = 'tg-fields';     // saved fields, contract E
  const MAX_FIELDS = 200;       // a phone list, not a database
  const SAME_M = 10;            // two points closer than this are the same field
  const IMPORT_MAX = 2 * 1024 * 1024;
  const CUT_NAME = { '0601': { en: '1 June', id: '1 Juni' }, '0630': { en: '30 June', id: '30 Juni' } };

  const STR = {
    id: {
      h: 'Sawah saya', weak: 'Di wilayah ini model tidak lebih baik dari menebak (nilai uji di bawah 0,6). Jangan pakai angka ini sendirian.',
      intro: 'Tandai satu sawah. Aplikasi mencari petak satelit terdekat dan menunjukkan perkiraan model untuk kemarau 2026.',
      gps: 'Pakai lokasi saya', map: 'Pilih di peta', mapHint: 'Ketuk sawah Anda di peta.',
      tilefail: 'Citra satelit tidak termuat, jadi peta polos ditampilkan. Sawah dan batas wilayah tetap tampil.',
      mapKey: 'Titik menunjukkan peluang kurang tanam, hijau rendah sampai merah tinggi.',
      placeNone: 'Tidak ada sawah yang dinilai dalam {m} m dari {name}. Ketuk sawah Anda di peta.',
      placeArea: 'Menampilkan {name}. Ketuk sawah Anda di peta.', openDesa: 'Buka halaman desa {name}',
      cellAt: 'Sel (80 m)',
      gpsWait: 'Mencari lokasi…', gpsFail: 'Lokasi tidak didapat. Coba pilih di peta.',
      loading: 'Membaca data satelit…', none: 'Tidak ada sawah yang dinilai dalam {m} m dari titik ini. Coba ketuk tepat di sawah.',
      outside: 'Titik ini di luar wilayah yang dinilai model (sebagian besar Jawa bagian barat dan tengah).',
      noLevel: 'Tingkat dan alasan ada di Sawah saya pada situs utama.',
      of100: 'Dari 100 sawah dengan skor seperti ini, sekitar {x} kurang tanam pada kemarau.',
      lt1: 'Dari 100 sawah dengan skor seperti ini, kurang dari 1 yang kurang tanam pada kemarau.',
      when: 'Tayangan ulang kemarau 2026, data satelit sampai {d} 2026. Prakiraan berikutnya pada Juni 2027.',
      whenFb: 'Perkiraan 1 Juni belum ada untuk wilayah ini, jadi yang tampil memakai data sampai 30 Juni.',
      report: 'Laporan lengkap',
      fH: 'Lahan saya', fP: 'Tersimpan di HP ini saja. Tidak perlu nama atau NIK.',
      fName: 'Nama sawah ini', fSave: 'Simpan sawah ini', fIsSaved: 'Sawah di atas tersimpan sebagai {name}.', fDef: 'Sawah {n}', fNeed: 'Tandai sawah di atas, lalu simpan di sini.',
      fDup: 'Sawah ini sudah tersimpan sebagai {name}.', fFull: 'Paling banyak {n} sawah bisa disimpan di HP ini.',
      fFail: 'HP tidak mengizinkan penyimpanan. Periksa pengaturan penyimpanan peramban.',
      fNone: 'Belum ada sawah tersimpan.', fCount: '{n} sawah tersimpan', fCount1: '1 sawah tersimpan',
      fOpen: 'Buka', fRename: 'Ganti nama', fDel: 'Hapus', fDelQ: 'Ketuk lagi untuk menghapus', fDeleted: '{name} dihapus.',
      fOk: 'Simpan', fCancel: 'Batal', fShown: 'Ditampilkan di atas', fNewName: 'Nama baru',
      fOut: 'Di luar wilayah yang dinilai model.', fNo: 'Tidak ada sawah dinilai dalam {m} m.', fErr: 'Data satelit tidak termuat.',
      fCut: 'Data sampai {d} 2026', fCutFb: 'Data sampai 30 Juni 2026, perkiraan 1 Juni belum ada di sini',
      fExp: 'Ekspor semua (GeoJSON)', fImp: 'Impor GeoJSON', fExpNone: 'Belum ada sawah untuk diekspor.', fExpOk: '{n} sawah diekspor.', fExpOk1: '1 sawah diekspor.',
      fImpOk: '{n} sawah ditambahkan.', fImpOk1: '1 sawah ditambahkan.', fImpDup: '{n} sudah tersimpan.', fImpBad: '{n} dilewati karena tidak ada titik atau area.',
      fImpFull: '{n} dilewati karena daftar penuh.', fImpNo: 'Tidak ada sawah di berkas ini.', fImpErr: 'Berkas ini bukan GeoJSON.',
      fImpBig: 'Berkas ini lebih dari 2 MB.',
      whyNone: 'Alasan per petak belum tersedia untuk wilayah ini.',
      act: 'Langkah yang disarankan saat itu',
      actHi: 'Tanyakan PPL Anda soal giliran air dan jadwal tanam kemarau. Cek sawah langsung.',
      actWatch: 'Pantau air dan kapan sawah di sekitarnya mulai tanam. Tanyakan PPL bila ragu.',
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
      aUp: 'Yang paling menaikkan skor adalah {g}. {hint}', aDn: 'Yang paling menurunkan skor adalah {g}. {hint}',
      aGreen: 'Kehijauan di citra jernih terakhir adalah {v} (umumnya di wilayah ini {t}).', aWet: 'Kebasahan adalah {v} (umumnya {t}).',
      aSure1: '{x100}', aSure2: 'Di wilayah {r}, pada kemarau 2026 model mengurutkan sawah lebih baik daripada aturan sederhana terbaik (nilai {m} lawan {rr}, dengan 1 berarti sempurna dan 0,5 berarti sama dengan menebak).',
      aSure2lo: 'Di wilayah {r}, pada kemarau 2026 model tidak mengurutkan sawah lebih baik daripada aturan sederhana terbaik (nilai {m} lawan {rr}, dengan 1 berarti sempurna dan 0,5 berarti sama dengan menebak).',
      aSure2no: 'Wilayah {r} belum punya cukup sawah gagal di 2026 untuk diuji sendiri.',
      aSure1m: 'Di wilayah {r}, dengan data sampai 1 Juni, model mengurutkan sawah lebih baik daripada aturan sederhana terbaik (nilai {m} lawan {rr}, rata-rata musim yang diuji, dengan 1 berarti sempurna dan 0,5 berarti sama dengan menebak).',
      aSure1mlo: 'Di wilayah {r}, dengan data sampai 1 Juni, model tidak mengurutkan sawah lebih baik daripada aturan sederhana terbaik (nilai {m} lawan {rr}, rata-rata musim yang diuji, dengan 1 berarti sempurna dan 0,5 berarti sama dengan menebak).',
      aSure1mno: 'Wilayah {r} belum punya cukup sawah gagal untuk diuji sendiri.',
      aSure3: 'Di {t} wilayah uji, dengan data sampai {d}, model menang dari aturan terbaik di {w} dari {t} wilayah.', aSure4: 'Belum ada cek lapangan langsung.',
      aDo: '{act} Bila air kurang, atur giliran air dengan P3A, pertimbangkan varietas tahan kering yang dianjurkan PPL, dan ikuti kalender tanam KATAM. Ini saran umum, bukan hasil model.',
      aOni: 'Indeks El Niño (ONI) terbaru adalah {a} ({s} {y}). {txt} Diambil {d}.', oniEl: 'Di atas +0,5 berarti El Niño. Kemarau biasanya lebih kering.', oniLa: 'Di bawah −0,5 berarti La Niña.', oniNeu: 'Antara −0,5 dan +0,5 berarti netral.',
      aCant: 'Curah hujan bukan masukan model. Angka ini untuk petak satelit 80 m, bukan satu petak sawah. Model memperkirakan kurang tanam musim kemarau, bukan musim hujan, hama atau harga. Di Jember model gagal (nilai 0,51). Belum ada cek lapangan.'
    },
    en: {
      h: 'My field', weak: 'In this region the model did no better than guessing (test score under 0.6). Do not rely on this number alone.',
      intro: 'Mark one field. The app finds the nearest satellite cell and shows the model\'s estimate for the 2026 dry season.',
      gps: 'Use my location', map: 'Pick on the map', mapHint: 'Tap your field on the map.',
      tilefail: 'Satellite images did not load, so a plain map is shown. Fields and borders still show.',
      mapKey: 'Dots show the chance of a planting shortfall, green low to red high.',
      placeNone: 'No scored rice land within {m} m of {name}. Tap your field on the map.',
      placeArea: 'Showing {name}. Tap your field on the map.', openDesa: 'Open the Desa page for {name}',
      cellAt: 'Cell (80 m)',
      gpsWait: 'Finding your location…', gpsFail: 'No location. Try picking on the map.',
      loading: 'Reading satellite data…', none: 'No scored rice land within {m} m of this point. Tap right on the field.',
      outside: 'This point is outside the area the model scores (mostly western and central Java).',
      noLevel: 'The level and reasons are in My field on the main site.',
      of100: 'Of 100 fields with a score like this, about {x} had a dry-season planting shortfall.',
      lt1: 'Of 100 fields with a score like this, fewer than 1 had a dry-season planting shortfall.',
      when: 'Replay of the 2026 dry season, satellite data to {d} 2026. Next forecast in June 2027.',
      whenFb: 'The 1 June estimate is not available for this region yet, so this uses data to 30 June.',
      report: 'Full report',
      fH: 'My fields', fP: 'Saved on this phone only. No name or ID number needed.',
      fName: 'Name for this field', fSave: 'Save this field', fIsSaved: 'The field above is saved as {name}.', fDef: 'Field {n}', fNeed: 'Mark a field above, then save it here.',
      fDup: 'This field is already saved as {name}.', fFull: 'At most {n} fields can be saved on this phone.',
      fFail: 'The phone did not allow saving. Check the browser storage settings.',
      fNone: 'No saved fields yet.', fCount: '{n} saved fields', fCount1: '1 saved field',
      fOpen: 'Open', fRename: 'Rename', fDel: 'Delete', fDelQ: 'Tap again to delete', fDeleted: '{name} deleted.',
      fOk: 'Save', fCancel: 'Cancel', fShown: 'Shown above', fNewName: 'New name',
      fOut: 'Outside the area the model scores.', fNo: 'No scored rice land within {m} m.', fErr: 'Satellite data did not load.',
      fCut: 'Data to {d} 2026', fCutFb: 'Data to 30 June 2026, the 1 June estimate is not available here',
      fExp: 'Export all as GeoJSON', fImp: 'Import GeoJSON', fExpNone: 'No saved fields to export.', fExpOk: '{n} fields exported.', fExpOk1: '1 field exported.',
      fImpOk: '{n} fields added.', fImpOk1: '1 field added.', fImpDup: '{n} already saved.', fImpBad: '{n} skipped, no point or area location.',
      fImpFull: '{n} skipped, the list is full.', fImpNo: 'No fields found in this file.', fImpErr: 'This file is not GeoJSON.',
      fImpBig: 'This file is over 2 MB.',
      whyNone: 'Per-cell reasons are not available for this region yet.',
      act: 'Suggested step at the time',
      actHi: 'Ask your PPL about water turns and the dry-season planting date. Check the field yourself.',
      actWatch: 'Keep an eye on water and on when the fields around you plant. Ask your PPL if unsure.',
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
      aUp: 'What raised the score most is {g}. {hint}', aDn: 'What lowered it most is {g}. {hint}',
      aGreen: 'Greenness in the last clear image was {v} (typical for this region {t}).', aWet: 'Wetness was {v} (typical {t}).',
      aSure1: '{x100}', aSure2: 'In the {r} region in the 2026 dry season, the model ranked fields better than the best simple rule (AUC {m} vs {rr}, where 1 is perfect and 0.5 is guessing).',
      aSure2lo: 'In the {r} region in the 2026 dry season, the model did not rank fields better than the best simple rule (AUC {m} vs {rr}, where 1 is perfect and 0.5 is guessing).',
      aSure2no: 'The {r} region did not have enough shortfall fields in 2026 to be tested on its own.',
      aSure1m: 'In the {r} region, with data to 1 June, the model ranked fields better than the best simple rule (AUC {m} vs {rr}, average of the seasons tested, where 1 is perfect and 0.5 is guessing).',
      aSure1mlo: 'In the {r} region, with data to 1 June, the model did not rank fields better than the best simple rule (AUC {m} vs {rr}, average of the seasons tested, where 1 is perfect and 0.5 is guessing).',
      aSure1mno: 'The {r} region did not have enough shortfall fields to be tested on its own.',
      aSure3: 'Across the {t} test regions, with data to {d}, the model beat the best rule in {w} of {t}.', aSure4: 'There is no ground-level field check yet.',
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

  const D = { index: null, java: undefined, why: null, files: {}, map: null, cell: null, steps: {}, cut: null, fstat: {} };

  async function json(p) { const r = await fetch(BASE + p); if (!r.ok) throw new Error(p); return r.json(); }
  async function bin(p) { const r = await fetch(BASE + p); if (!r.ok) throw new Error(p); return r.arrayBuffer(); }

  /* Metres between two points, flat-earth approximation (fine under 1 km). */
  function metres(lat1, lon1, lat2, lon2) {
    const k = 111320, dx = (lon2 - lon1) * k * Math.cos(lat1 * Math.PI / 180), dy = (lat2 - lat1) * k;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /* ------------------------------------------------------ data cutoff
     The cutoff the main map shows, so the map and My field always describe
     the same version of a cell. */
  function wantCut() {
    const s = window.JavaMap && window.JavaMap.state;
    const m = s && s.cutoff;
    const c = (m === '0601' || m === '0630') ? m : D.cut;
    return c === '0601' ? '0601' : '0630';
  }
  const cutName = (cut) => CUT_NAME[cut === '0601' ? '0601' : '0630'][L()];
  /* The cell file of a tile for a cutoff: <TILE>_<YEAR>_0601 for 1 June when
     the data has it (file and chance block), else the 30 June file. */
  function fileKey(tile, cut) {
    const k30 = tile + '_' + YEAR, k1 = k30 + '_0601';
    if (cut === '0601' && D.index.files[k1] && D.index.chance_0601) return { key: k1, cut: '0601' };
    return { key: k30, cut: '0630' };
  }
  function chanceMean(cut) {
    const c = D.index && (cut === '0601' ? D.index.chance_0601 : D.index.chance);
    return (c && c.mean) || [];
  }
  function ensureIndex() {
    if (D.index && D.java !== undefined) return Promise.resolve();
    if (!D.ready) {
      D.ready = Promise.all([json('cells/index.json'), json('java.json').catch(() => null)])
        .then(([ix, jv]) => { D.index = ix; D.java = jv; })
        .catch((e) => { D.ready = null; throw e; });
    }
    return D.ready;
  }
  /* Regions (30 June files of YEAR) whose box holds the point. */
  function tilesAt(lat, lon, pad) {
    const p = pad || 0;
    return Object.keys(D.index.files).filter((k) => {
      const b = D.index.files[k].bbox;
      return k.endsWith('_' + YEAR) && lon >= b[0] - p && lon <= b[2] + p && lat >= b[1] - p && lat <= b[3] + p;
    }).map((k) => k.split('_')[0]);
  }

  /* The scored cell nearest to (lat, lon), without its reasons. */
  async function lookup(lat, lon, want) {
    await ensureIndex();
    const tiles = tilesAt(lat, lon);
    if (!tiles.length) return { outside: true };
    let best = null;
    for (const tile of tiles) {
      const fk = fileKey(tile, want), m = D.index.files[fk.key], n = m.n, step = D.index.step;
      const f = await cellFile(fk.key);
      for (let i = 0; i < n; i++) {
        const cl = m.lat0 + f.la[i] * step, cn = m.lon0 + f.lo[i] * step;
        if (Math.abs(cl - lat) > 0.002 || Math.abs(cn - lon) > 0.002) continue;   // about 220 m
        const d = metres(lat, lon, cl, cn);
        if (!best || d < best.d) best = { key: fk.key, cut: fk.cut, i, d, lat: cl, lon: cn, code: f.co[i] };
      }
    }
    if (!best || best.d > MAX_M) return { none: true };
    const c = best.code;
    best.band = (c >> 4) & 7;          // 0..4 chance band, 7 = no chance
    best.q = c & 7;                    // rank fifth in its region, 0..4
    best.seen = (c >> 3) & 1;          // 1 = shortfall seen July-November
    best.tile = best.key.split('_')[0];
    best.want = want;
    return best;
  }

  /* Find the scored cell nearest to (lat, lon) in the 2026 files of the
     cutoff the map shows, with the model's reasons. */
  async function nearestCell(lat, lon, want) {
    const c = await lookup(lat, lon, want || wantCut());
    if (!c.outside && !c.none) c.why = await cellReason(c);
    return c;
  }

  /* The model's main reason for this cell (tools/build_why.py), if present. */
  async function cellReason(c) {
    try {
      if (!D.why) D.why = await json('cells/why.json');
      /* The 1 June reasons are listed in their own file. */
      if (c.cut === '0601' && !D.why.files[c.key]) Object.assign(D.why.files, (await json('cells/why_0601.json')).files);
      if (!D.why.files[c.key]) return null;
      const n = D.index.files[c.key].n;
      if (!D.files[c.key].why) D.files[c.key].why = new Uint8Array(await bin('cells/' + c.key + '.why'), 0, 3 * n);
      const W = D.files[c.key].why, g = W[c.i];
      /* bytes 2 and 3: greenness (NDVI x 250) and wetness ((LSWI + 0.5) x 250)
         of the last clear image, 255 = no clear image. Decoded by the same
         function the Java map uses when js/level.js is loaded. */
      const nd = W[n + c.i], lw = W[2 * n + c.i];
      if (window.TGLevel) { const w = TGLevel.decodeWhy(g, nd, lw, D.why.files[c.key]); return w === 'none' ? null : w; }
      if (g === 63) return null;
      const up = g & 7, dn = (g >> 3) & 7;
      return { up: up < 6 ? up : null, dn: dn < 6 ? dn : null,
        ndvi: nd === 255 ? null : nd / 250, lswi: lw === 255 ? null : lw / 250 - 0.5,
        typ: D.why.files[c.key] };
    } catch (e) { return null; }
  }

  /* Regions where the model did no better than chance at the cutoff used
     (Jember 0.51 at 30 June, 0.46 at 1 June). */
  function weak(tile, cut) {
    const r = D.java && (D.java.regions || []).find((x) => x.tile === tile);
    const k = cut === '0601' ? '0601' : '0630';
    const m = r && r.cut && r.cut[k] && r.cut[k].m;
    return typeof m === 'number' && m < 0.6;
  }

  function chanceText(band, cut) {
    const mean = chanceMean(cut);
    if (window.TGLevel) return TGLevel.chanceIn100(band, L(), mean, cut === '0601' ? '0601' : '0630');
    const v = mean[band];
    if (typeof v !== 'number') return '';
    return v * 100 < 1 ? T('lt1') : T('of100', { x: String(Math.round(v * 100)) });
  }

  /* Level, chance, rank and reasons of a cell from TGLevel (js/level.js), the
     same function the Java map card uses. Without it (the Desa app offline)
     only the chance is shown, with no level word, so the two views can never
     disagree. */
  function describe(c) {
    const mean = chanceMean(c.cut);
    if (window.TGLevel) return TGLevel.describe({ band: c.band, q: c.q, why: c.why }, L(), { mean, cutoff: c.cut });
    return { key: c.band >= 3 && c.band <= 4 ? 'high' : 'plain', level: '', chance: '', rank: '', chanceIn100: chanceText(c.band, c.cut),
      reasons: { has: false }, summary: chanceText(c.band, c.cut), fallback: true };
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
    /* A new render replaces the map's element, so the old map goes. */
    if (D.map) { try { D.map.remove(); } catch (e) { /* already gone */ } D.map = null; D.marker = null; D.mapState = null; }
    if (D.report && window.TGReport && TGReport.close) { try { TGReport.close(); } catch (e) { /* already closed */ } }
    D.report = null;
    D.fstat = {};
    const p = saved();
    box.innerHTML = `<h1>${esc(T('h'))}</h1>
      <p class="sw-intro">${esc(T('intro'))}</p>
      <div class="row sw-pick">
        <button class="btn sw-big" id="sw-gps" type="button">${esc(T('gps'))}</button>
        <button class="btn ghost sw-big" id="sw-mapbtn" type="button">${esc(T('map'))}</button>
      </div>
      <p id="sw-status" class="muted" role="status"></p>
      <p id="sw-place" class="small" hidden></p>
      <div id="sw-map" class="map sw-map" hidden></div>
      <p id="sw-mapnote" class="small muted" role="status" hidden></p>
      <p id="sw-mapkey" class="small muted" hidden>${esc(T('mapKey'))}</p>
      <div id="sw-card"></div>
      <div id="sw-report" class="sw-report" hidden></div>
      ${fieldsHtml()}
      ${ujiHtml()}`;
    $('sw-gps').onclick = useGps;
    $('sw-mapbtn').onclick = () => openMap();
    wireUji();
    wireFields();
    watchPanel(box);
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

  /* ------------------------------------------------------------- map
     Satellite picture, with the scored rice land and district borders drawn
     on top. When the satellite tiles fail (blocked network, ad blocker) the
     picture is switched off and a plain map with the dots and borders stays,
     like the main Java map, so a field can always be found. */
  const SAT = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const RISK = ['#1f6f54', '#35997a', '#ffb000', '#f0701e', '#ff5a5f'];
  const CELL_ZOOM = 12;        // full 80 m cells from this zoom, about 2 km squares below it
  const EMPTY = { type: 'FeatureCollection', features: [] };

  function openMap(center, zoom) {
    const el = $('sw-map');
    if (!el) return;
    el.hidden = false;
    const key = $('sw-mapkey'); if (key) key.hidden = false;
    if (!center) status(T('mapHint'));
    if (D.map) {
      D.map.resize();
      if (center) D.map.jumpTo({ center, zoom: zoom || Math.max(D.map.getZoom(), 15) });
      return;
    }
    if (!window.maplibregl) return;
    const p = saved();
    const dotColor = ['match', ['get', 'p'], 0, RISK[0], 1, RISK[1], 2, RISK[2], 3, RISK[3], 4, RISK[4], '#7a828c'];
    D.mapState = { plain: false, fails: 0, ok: 0 };
    D.map = new maplibregl.Map({
      container: el,
      style: { version: 8,
        sources: {
          sat: { type: 'raster', tileSize: 256, maxzoom: 18, tiles: [SAT], attribution: 'Esri, Maxar, Earthstar Geographics' },
          squares: { type: 'geojson', data: EMPTY }, cells: { type: 'geojson', data: EMPTY },
          kab: { type: 'geojson', data: EMPTY }, kec: { type: 'geojson', data: EMPTY } },
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#dfe5e1' } }, { id: 'sat', type: 'raster', source: 'sat' },
          { id: 'kec-line', type: 'line', source: 'kec', minzoom: 10, paint: { 'line-color': 'rgba(255,255,255,0.5)', 'line-width': 0.7 } },
          { id: 'kab-line', type: 'line', source: 'kab', paint: { 'line-color': 'rgba(255,255,255,0.8)', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 1.6] } },
          { id: 'squares', type: 'circle', source: 'squares', maxzoom: CELL_ZOOM,
            paint: { 'circle-color': dotColor, 'circle-opacity': 0.9, 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 5, 1.1, 8, 3, 11, 12] } },
          { id: 'cells', type: 'circle', source: 'cells', minzoom: CELL_ZOOM,
            paint: { 'circle-color': dotColor, 'circle-opacity': 0.85, 'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 1.6, 15, 9, 17, 30],
              'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 12, 0, 14, 0.6], 'circle-stroke-color': '#0b0d10' } }] },
      center: center || (p ? [p.lon, p.lat] : [108.2, -7.0]), zoom: zoom || (p ? 15 : 7),
      attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false
    });
    D.map.touchZoomRotate.disableRotation();
    D.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    D.map.on('click', (e) => pick(e.lngLat.lat, e.lngLat.lng));
    /* A small map asks for few tiles, so three failures with none loaded
       is enough to call the satellite unreachable. */
    D.map.on('sourcedata', (ev) => { if (ev && ev.sourceId === 'sat' && ev.tile) D.mapState.ok += 1; });
    D.map.on('error', (ev) => {
      if (!ev || ev.sourceId !== 'sat' || D.mapState.plain) return;
      D.mapState.fails += 1;
      if ((D.mapState.fails >= 3 && !D.mapState.ok) || D.mapState.fails >= 12) plainMap();
    });
    D.map.on('moveend', mapCells);
    mapLayers();
  }

  /* Switch the satellite picture off once, keep everything else. */
  function plainMap() {
    const m = D.map; if (!m || D.mapState.plain) return;
    D.mapState.plain = true;
    m.setLayoutProperty('sat', 'visibility', 'none');
    m.setPaintProperty('kab-line', 'line-color', '#55606b');
    m.setPaintProperty('kec-line', 'line-color', 'rgba(85,96,107,0.6)');
    const n = $('sw-mapnote'); if (n) { n.hidden = false; n.textContent = T('tilefail'); }
  }

  /* Borders and the about 2 km squares of all of Java (java/data/overview.json,
     tools/build_overview.py), then the full cells around the view. */
  /* The style itself, not its tiles: isStyleLoaded() also waits for the
     satellite tiles, which may never come. */
  const styleReady = (m) => (m.style && m.style._loaded ? Promise.resolve() : new Promise((r) => m.once('style.load', r)));
  async function mapLayers() {
    const m = D.map;
    const ready = () => styleReady(m);
    try {
      const kab = await json('admin/kab.geojson');
      await ready(); if (D.map !== m) return;
      m.getSource('kab').setData(kab);
    } catch (e) { /* borders are a help, not a must */ }
    await mapSquares(m);
    mapCells();
  }

  /* The about 2 km squares for the cutoff shown (overview.json years
     '<YEAR>_0601' when the 1 June overview exists, else '<YEAR>'). */
  async function mapSquares(m) {
    try {
      if (!D.overview) D.overview = await json('overview.json');
      const meta = D.overview, cut = wantCut();
      const y = (cut === '0601' && meta.years[YEAR + '_0601']) || meta.years[String(YEAR)];
      if (D.mapState.squares === y.file) return;
      const buf = await bin(y.file), n = y.n, half = meta.step / 2;
      const la = new Uint16Array(buf, 0, n), lo = new Uint16Array(buf, 2 * n, n), co = new Uint8Array(buf, 4 * n, n);
      const fs = new Array(n);
      for (let i = 0; i < n; i++) {
        fs[i] = { type: 'Feature', properties: { p: (co[i] >> 4) & 7 },
          geometry: { type: 'Point', coordinates: [meta.lon0 + lo[i] * meta.step + half, meta.lat0 + la[i] * meta.step + half] } };
      }
      await styleReady(m); if (D.map !== m) return;
      m.getSource('squares').setData({ type: 'FeatureCollection', features: fs });
      D.mapState.squares = y.file;
    } catch (e) { /* the full cells still load on zoom */ }
  }

  /* Full cells of the region files under the view, from zoom 12. At most two
     files are kept on the map; the cell files are the ones My field reads. */
  async function mapCells() {
    const m = D.map; if (!m || m.getZoom() < CELL_ZOOM - 0.5) return;
    if (!D.mapState.kec) {
      D.mapState.kec = true;
      json('admin/kec.geojson').then((k) => { if (D.map === m) m.getSource('kec').setData(k); }).catch(() => {});
    }
    try {
      await ensureIndex();
      const c = m.getCenter(), cut = wantCut();
      const keys = tilesAt(c.lat, c.lng, 0.02).slice(0, 2).map((tile) => fileKey(tile, cut).key);
      /* Only cells within about 11 km of the view centre, kept until the
         view moves to another 5 km step, so a phone never holds a whole region. */
      const cy = Math.round(c.lat * 20) / 20, cx = Math.round(c.lng * 20) / 20, R = 0.1;
      const want = keys.join(',') + '@' + cy + ',' + cx;
      if (!keys.length || D.mapState.shown === want) return;
      if (D.mapState.busy === want) return;
      D.mapState.busy = want;
      for (const key of keys) await cellFile(key);
      await styleReady(m);
      if (D.map !== m) return;
      D.mapState.busy = null;
      const fs = [];
      keys.forEach((key) => {
        const f = D.files[key], meta = D.index.files[key], step = D.index.step;
        for (let i = 0; i < meta.n; i++) {
          const la = meta.lat0 + f.la[i] * step, lo = meta.lon0 + f.lo[i] * step;
          if (Math.abs(la - cy) > R || Math.abs(lo - cx) > R) continue;
          fs.push({ type: 'Feature', properties: { p: (f.co[i] >> 4) & 7 }, geometry: { type: 'Point', coordinates: [lo, la] } });
        }
      });
      m.getSource('cells').setData({ type: 'FeatureCollection', features: fs });
      D.mapState.shown = want;
    } catch (e) { if (D.mapState) D.mapState.busy = null; /* the squares stay */ }
  }

  /* One fetch per file, also when the card, the saved fields and the map
     ask for it at the same time. */
  function cellFile(key) {
    if (D.files[key]) return Promise.resolve(D.files[key]);
    D.loading = D.loading || {};
    if (!D.loading[key]) {
      const n = D.index.files[key].n;
      D.loading[key] = bin('cells/' + key + '.bin').then((buf) => {
        D.files[key] = { la: new Uint16Array(buf, 0, n), lo: new Uint16Array(buf, 2 * n, n), co: new Uint8Array(buf, 4 * n, n) };
        return D.files[key];
      }).finally(() => { delete D.loading[key]; });
    }
    return D.loading[key];
  }

  function pick(lat, lon) {
    step('located');
    save({ lat, lon, saved: new Date().toISOString() });
    const pl = $('sw-place'); if (pl) pl.hidden = true;
    show(lat, lon);
  }

  /* Called by the header search (java/java.js) while My field is open: put
     the field at a searched place, or show a searched district to tap in.
     opts { name, area: 'kab' | 'kec' for a district, link: { href, village } for a pilot village } */
  async function placeAt(lat, lon, opts) {
    const o = opts || {};
    if (!$('sw-body')) return;
    if (!$('sw-card')) render();
    step('searched');
    const pl = $('sw-place');
    if (pl) {
      pl.hidden = !o.link;
      pl.innerHTML = o.link ? `<a href="${esc(o.link.href)}">${esc(T('openDesa', { name: o.link.village }))}</a>` : '';
    }
    if (o.area) { openMap([lon, lat], o.area === 'kab' ? 10 : 12); status(T('placeArea', { name: o.name || '' })); return; }
    openMap([lon, lat], 15);
    let c;
    try { c = await nearestCell(lat, lon); } catch (e) { c = { none: true }; }
    if (c.outside) { status(T('outside')); return; }
    if (c.none) { status(T('placeNone', { m: MAX_M, name: o.name || '' })); return; }
    status('');
    step('located');
    save({ lat, lon, saved: new Date().toISOString() });
    show(lat, lon);
  }

  async function show(lat, lon) {
    const card = $('sw-card');
    if (!card) return;
    const seq = (D.showSeq = (D.showSeq || 0) + 1), want = wantCut();
    D.shownWant = want;
    card.innerHTML = `<p class="loading">${esc(T('loading'))}</p>`;
    closeReport();
    let c;
    try { c = await nearestCell(lat, lon, want); } catch (e) { c = { error: e }; }
    /* A newer call (another field, or the cutoff changed) owns the card. */
    if (seq !== D.showSeq || !$('sw-card')) return;
    D.cell = null;
    refreshSaveForm();
    if (c.error) { card.innerHTML = `<p class="card warn">${esc(String(c.error.message || c.error))}</p>`; return; }
    if (c.outside) { card.innerHTML = `<p class="card warn">${esc(T('outside'))}</p>`; return; }
    if (c.none) { card.innerHTML = `<p class="card warn">${esc(T('none', { m: MAX_M }))}</p>`; return; }
    D.cell = c;
    step('card');
    if (D.map) {
      D.map.jumpTo({ center: [c.lon, c.lat], zoom: Math.max(D.map.getZoom(), 15) });
      if (D.marker) D.marker.remove();
      D.marker = new maplibregl.Marker({ color: '#c2272d' }).setLngLat([c.lon, c.lat]).addTo(D.map);
    }
    const d = describe(c);
    const lv = window.TGLevel ? (k) => TGLevel.t(k, L()) : null;
    const cls = { high: 'hi', watch: 'watch', low: 'lo' }[d.key] || 'lo';
    const act = d.key === 'high' ? T('actHi') : (d.key === 'watch' || d.fallback) ? T('actWatch') : T('actLo');
    const R = d.reasons || {};
    const one = (r) => (r ? `${esc(r.label)}<br><span class="small muted">${esc(r.hint)}</span>` : esc(lv('nothing')));
    const why = !lv ? `<p class="small muted">${esc(T('noLevel'))}</p>`
      : !R.has ? `<p><span class="small muted">${esc(lv('whyHead'))}</span><br>${esc(T('whyNone'))}</p>`
      : `<p class="sw-whyh small muted">${esc(lv('whyHead'))}</p><dl class="sw-kv">
          <dt>${esc(lv('raised'))}</dt><dd>${one(R.up)}</dd>
          <dt>${esc(lv('lowered'))}</dt><dd>${one(R.dn)}</dd></dl>`;
    card.innerHTML = `<div class="card sw-card ${cls}">
        ${d.level ? `<p class="sw-lvl">${esc(d.level)}</p>` : ''}
        <p class="sw-x">${esc(d.chanceIn100)}</p>
        ${lv ? `<dl class="sw-kv">
          <dt>${esc(lv('chanceHead'))} ${YEAR}</dt><dd>${esc(d.chance)}</dd>
          <dt>${esc(lv('rankHead'))}</dt><dd>${esc(d.rank)}</dd></dl>` : ''}
        ${why}
        <p><span class="small muted">${esc(T('act'))}</span><br>${esc(act)} <span class="small muted">(${esc(T('actSrc'))})</span></p>
        ${weak(c.tile, c.cut) ? `<p class="card warn">${esc(T('weak'))}</p>` : ''}
        <p class="sw-honest">${esc(T('honest'))}</p>
        <p class="small muted sw-when">${esc(T('when', { d: cutName(c.cut) }))}${c.want === '0601' && c.cut !== '0601' ? `<br>${esc(T('whenFb'))}` : ''}<br>${esc(T('region'))} ${esc(regionText(c.tile))} · ${esc(T('cellAt'))} ${c.lat.toFixed(4)}, ${c.lon.toFixed(4)} · ${esc(T('dist', { m: Math.round(c.d) }))}</p>
        <div class="row">
          <button class="btn" id="sw-say" type="button">${esc(T('say'))}</button>
          <button class="btn" id="sw-share" type="button">${esc(T('share'))}</button>
        </div>
        <div class="row">
          <button class="btn ghost" id="sw-reveal" type="button">${esc(T('reveal'))}</button>
          <button class="btn ghost" id="sw-check" type="button">${esc(T('check'))}</button>
          ${hasReport() ? `<button class="btn ghost" id="sw-report-btn" type="button">${esc(T('report'))}</button>` : ''}
        </div>
        <p id="sw-seen" hidden></p>
      </div>
      ${askHtml()}`;
    const lvl = d.level || '';
    const text = () => [lvl ? lvl + '.' : '', d.chanceIn100, d.fallback ? '' : d.summary, T('honest')].filter(Boolean).join(' ');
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
      const msg = T('msg', { ll: c.lat.toFixed(5) + ', ' + c.lon.toFixed(5), lvl: lvl || d.chance, x100: d.chanceIn100 + (d.fallback ? '' : ' ' + d.summary), when: T('when', { d: cutName(c.cut) }), url });
      window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
    };
    $('sw-reveal').onclick = () => {
      step('revealed');
      const el = $('sw-seen'); el.hidden = false;
      el.className = 'card ' + (c.seen ? 'warn' : '');
      el.textContent = c.seen ? T('seenS') : T('seenN');
    };
    wireAsk(c, d, act);
    const rb = $('sw-report-btn');
    if (rb) rb.onclick = () => { step('report'); openReport(lat, lon, currentName(lat, lon)); };
    $('sw-check').onclick = () => {
      step('field_check');
      try { sessionStorage.setItem('tgd-check-at', JSON.stringify({ lat: c.lat, lon: c.lon })); } catch (e) { /* */ }
      if (CFG.cekUrl) location.href = CFG.cekUrl; else location.hash = '#cek';
    };
  }

  /* ------------------------------------------------------- My fields
     Lahan saya. Many fields on this phone, each with a mini status from the
     same cell files and the same TGLevel words as the card above. Stored in
     localStorage 'tg-fields' as [{id, name, lat, lon, created, notes}]
     (COMMON2 contract E). Moved in and out as GeoJSON points. */
  const nT = (k, n, v) => T(n === 1 && STR[L()][k + '1'] ? k + '1' : k, Object.assign({ n }, v || {}));
  const clean = (s, max) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  const round6 = (v) => Math.round(v * 1e6) / 1e6;
  const okLat = (v) => typeof v === 'number' && isFinite(v) && v >= -90 && v <= 90;
  const okLon = (v) => typeof v === 'number' && isFinite(v) && v >= -180 && v <= 180;
  const newId = () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

  function fieldsAll() {
    let a;
    try { a = JSON.parse(localStorage.getItem(FKEY) || '[]'); } catch (e) { a = []; }
    if (!Array.isArray(a)) return [];
    return a.filter((f) => f && typeof f.id === 'string' && okLat(f.lat) && okLon(f.lon))
      .map((f) => ({ id: f.id, name: clean(f.name, 60) || f.id, lat: f.lat, lon: f.lon, created: String(f.created || ''), notes: clean(f.notes, 500) }));
  }
  function fieldsPut(list) {
    try { localStorage.setItem(FKEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  const nearField = (list, lat, lon) => list.find((f) => metres(lat, lon, f.lat, f.lon) < SAME_M) || null;
  function defaultName(list) {
    let n = list.length + 1;
    const names = new Set(list.map((f) => f.name));
    while (names.has(T('fDef', { n }))) n += 1;
    return T('fDef', { n });
  }
  /* The saved name of the field shown in the card, for the report title. */
  function currentName(lat, lon) { const f = nearField(fieldsAll(), lat, lon); return f ? f.name : T('h'); }

  function fieldsHtml() {
    return `<section class="sw-fields" id="sw-fields" aria-labelledby="sw-fields-h">
      <h2 id="sw-fields-h">${esc(T('fH'))}</h2>
      <p class="small muted">${esc(T('fP'))}</p>
      <form id="sw-fsave" class="sw-fsave" autocomplete="off" novalidate>
        <label for="sw-fname" class="small">${esc(T('fName'))}</label>
        <div class="sw-frow">
          <input id="sw-fname" name="name" type="text" maxlength="60" spellcheck="false">
          <button class="btn ghost" id="sw-fsave-btn" type="submit">${esc(T('fSave'))}</button>
        </div>
      </form>
      <p id="sw-fneed" class="small muted" aria-live="polite" hidden>${esc(T('fNeed'))}</p>
      <p id="sw-fmsg" class="small" role="status" aria-live="polite"></p>
      <p id="sw-fcount" class="small muted"></p>
      <ul id="sw-flist" class="sw-flist"></ul>
      <div class="row sw-fio">
        <button class="btn ghost" id="sw-fexport" type="button">${esc(T('fExp'))}</button>
        <label class="btn ghost sw-fimp" for="sw-fimport">${esc(T('fImp'))}</label>
        <input id="sw-fimport" type="file" accept=".geojson,.json,application/geo+json,application/json" class="sw-vh">
      </div>
    </section>`;
  }

  function fmsg(s) { const el = $('sw-fmsg'); if (el) el.textContent = s || ''; }

  /* The save form is usable when a field is marked above. */
  function refreshSaveForm() {
    const form = $('sw-fsave'); if (!form) return;
    const p = saved(), has = !!(p && okLat(p.lat) && okLon(p.lon));
    const list = fieldsAll(), same = has ? nearField(list, p.lat, p.lon) : null;
    form.hidden = !has || !!same;
    const need = $('sw-fneed');
    if (need) {
      need.hidden = has && !same;
      need.textContent = same ? T('fIsSaved', { name: same.name }) : T('fNeed');
    }
    const input = $('sw-fname');
    if (has && input) input.placeholder = defaultName(list);
    markShown();
  }

  function wireFields() {
    injectStyle();
    const form = $('sw-fsave');
    form.onsubmit = (e) => { e.preventDefault(); saveCurrent(); };
    $('sw-fexport').onclick = exportFields;
    const imp = $('sw-fimport');
    imp.onchange = () => { const f = imp.files && imp.files[0]; imp.value = ''; if (f) importFile(f); };
    $('sw-flist').onclick = onListClick;
    $('sw-flist').onkeydown = (e) => {
      const ed = e.target.closest && e.target.closest('.sw-fedit');
      if (!ed) return;
      if (e.key === 'Escape') { e.preventDefault(); renderFieldList(); }
    };
    refreshSaveForm();
    renderFieldList();
  }

  function saveCurrent() {
    const p = saved();
    if (!p || !okLat(p.lat) || !okLon(p.lon)) { fmsg(T('fNeed')); return; }
    const list = fieldsAll();
    const same = nearField(list, p.lat, p.lon);
    if (same) { fmsg(T('fDup', { name: same.name })); return; }
    if (list.length >= MAX_FIELDS) { fmsg(T('fFull', { n: MAX_FIELDS })); return; }
    const input = $('sw-fname');
    const name = clean(input && input.value, 60) || defaultName(list);
    const f = { id: newId(), name, lat: round6(p.lat), lon: round6(p.lon), created: new Date().toISOString(), notes: '' };
    list.push(f);
    if (!fieldsPut(list)) { fmsg(T('fFail')); return; }
    step('field_saved');
    if (input) input.value = '';
    fmsg('');
    renderFieldList();
    refreshSaveForm();
  }

  function renderFieldList() {
    const ul = $('sw-flist'); if (!ul) return;
    const list = fieldsAll(), rep = hasReport();
    const cnt = $('sw-fcount');
    if (cnt) cnt.textContent = list.length ? nT('fCount', list.length) : T('fNone');
    ul.innerHTML = list.map((f) => `<li class="sw-fitem" data-id="${esc(f.id)}">
        <p class="sw-fhead"><span class="sw-fname">${esc(f.name)}</span>
          <span class="sw-ftag small" hidden>${esc(T('fShown'))}</span></p>
        ${f.notes ? `<p class="small muted sw-fnotes">${esc(f.notes)}</p>` : ''}
        <p class="sw-fst small" data-key="">${esc(T('loading'))}</p>
        <p class="small muted sw-fmeta"><span class="sw-fcut"></span><span class="sw-fll">${f.lat.toFixed(5)}, ${f.lon.toFixed(5)}</span></p>
        <div class="sw-facts">
          <button class="btn ghost" type="button" data-act="open">${esc(T('fOpen'))}</button>
          ${rep ? `<button class="btn ghost" type="button" data-act="report">${esc(T('report'))}</button>` : ''}
          <button class="btn ghost" type="button" data-act="rename">${esc(T('fRename'))}</button>
          <button class="btn ghost" type="button" data-act="delete">${esc(T('fDel'))}</button>
        </div>
      </li>`).join('');
    markShown();
    fillStatuses(list);
  }

  /* Mark the saved field that the card above shows. */
  function markShown() {
    const p = saved();
    document.querySelectorAll('#sw-flist .sw-fitem').forEach((li) => {
      const f = fieldsAll().find((x) => x.id === li.dataset.id);
      const on = !!(f && p && metres(p.lat, p.lon, f.lat, f.lon) < SAME_M);
      const tag = li.querySelector('.sw-ftag'); if (tag) tag.hidden = !on;
      if (on) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current');
    });
  }

  /* Level word, chance and cutoff of each saved field, one region file at a time. */
  async function fieldStatus(f, want) {
    const k = f.lat.toFixed(6) + ',' + f.lon.toFixed(6) + '@' + want;
    if (!D.fstat[k]) {
      D.fstat[k] = lookup(f.lat, f.lon, want).catch(() => ({ error: true }));
    }
    return D.fstat[k];
  }
  async function fillStatuses(list) {
    const want = wantCut(), gen = (D.fgen = (D.fgen || 0) + 1);
    for (const f of list) {
      const c = await fieldStatus(f, want);
      if (gen !== D.fgen) return;   // the list or the cutoff changed meanwhile
      const li = document.querySelector('#sw-flist .sw-fitem[data-id="' + cssId(f.id) + '"]');
      const el = li && li.querySelector('.sw-fst');
      if (!el) continue;
      el.innerHTML = statusHtml(c);
      el.dataset.key = c.band != null && !c.outside && !c.none && !c.error ? describe(c).key : 'none';
      const cut = li.querySelector('.sw-fcut');
      if (cut) cut.textContent = c.band != null && !c.outside && !c.none && !c.error ? cutText(c) : '';
    }
  }
  const cutText = (c) => (c.want === '0601' && c.cut !== '0601' ? T('fCutFb') : T('fCut', { d: cutName(c.cut) }));
  const cssId = (s) => String(s).replace(/["\\]/g, '\\$&');
  function statusHtml(c) {
    if (c.error) return esc(T('fErr'));
    if (c.outside) return esc(T('fOut'));
    if (c.none) return esc(T('fNo', { m: MAX_M }));
    const d = describe(c), sep = '<span class="sw-fsep" aria-hidden="true">·</span>';
    const parts = [];
    if (d.level) parts.push(`<span class="sw-flvl">${esc(d.level)}</span>`);
    parts.push(`<span class="sw-fch">${esc(d.chance || d.chanceIn100)}</span>`);
    return parts.join(sep);
  }

  function onListClick(e) {
    const b = e.target.closest && e.target.closest('button[data-act]');
    if (!b) return;
    const li = b.closest('.sw-fitem'), id = li && li.dataset.id;
    const list = fieldsAll(), f = list.find((x) => x.id === id);
    if (!f) { renderFieldList(); return; }
    const act = b.dataset.act;
    if (act === 'open') {
      step('field_opened');
      pick(f.lat, f.lon);
      if (D.map) D.map.jumpTo({ center: [f.lon, f.lat], zoom: Math.max(D.map.getZoom(), 15) });
      const card = $('sw-card'); if (card && card.scrollIntoView) card.scrollIntoView({ block: 'start' });
      markShown();
    } else if (act === 'report') {
      step('report');
      openReport(f.lat, f.lon, f.name);
    } else if (act === 'rename') {
      startRename(li, f);
    } else if (act === 'delete') {
      if (b.dataset.confirm !== '1') {
        b.dataset.confirm = '1'; b.textContent = T('fDelQ');
        clearTimeout(b._t);
        b._t = setTimeout(() => { if (b.isConnected) { b.dataset.confirm = ''; b.textContent = T('fDel'); } }, 4000);
        return;
      }
      if (!fieldsPut(list.filter((x) => x.id !== id))) { fmsg(T('fFail')); return; }
      fmsg(T('fDeleted', { name: f.name }));
      renderFieldList();
      refreshSaveForm();
    } else if (act === 'rename-ok') {
      const input = li.querySelector('input[name="rename"]');
      const name = clean(input && input.value, 60);
      if (name && name !== f.name) {
        f.name = name;
        if (!fieldsPut(list)) { fmsg(T('fFail')); return; }
      }
      renderFieldList();
    } else if (act === 'rename-cancel') {
      renderFieldList();
    }
  }

  function startRename(li, f) {
    const head = li.querySelector('.sw-fhead');
    const uid = 'sw-rn-' + f.id;
    head.innerHTML = `<span class="sw-fedit">
        <label class="small muted" for="${esc(uid)}">${esc(T('fNewName'))}</label>
        <span class="sw-frow"><input id="${esc(uid)}" name="rename" type="text" maxlength="60" spellcheck="false" value="${esc(f.name)}">
        <button class="btn ghost" type="button" data-act="rename-ok">${esc(T('fOk'))}</button>
        <button class="btn ghost" type="button" data-act="rename-cancel">${esc(T('fCancel'))}</button></span></span>`;
    const input = head.querySelector('input');
    input.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); head.querySelector('[data-act="rename-ok"]').click(); } };
    input.focus(); input.select();
  }

  /* GeoJSON out: one Point per field, the contract E fields as properties. */
  function toGeoJSON(list) {
    return {
      type: 'FeatureCollection', name: 'tailguard_lahan_saya',
      features: list.map((f) => ({
        type: 'Feature', id: f.id,
        geometry: { type: 'Point', coordinates: [f.lon, f.lat] },
        properties: { id: f.id, name: f.name, created: f.created, notes: f.notes || '' },
      })),
    };
  }
  function exportFields() {
    const list = fieldsAll();
    if (!list.length) { fmsg(T('fExpNone')); return; }
    const blob = new Blob([JSON.stringify(toGeoJSON(list), null, 1)], { type: 'application/geo+json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'tailguard_lahan_saya.geojson';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    step('fields_exported');
    fmsg(nT('fExpOk', list.length));
  }

  /* GeoJSON in. Points are taken as they are, a polygon by the mean of its
     outer ring. Everything else, bad coordinates and fields already saved
     (same id, or within 10 m) are skipped and counted. */
  function pointOf(g) {
    if (!g || typeof g !== 'object') return null;
    const num = (v) => (typeof v === 'number' ? v : NaN);
    if (g.type === 'Point' && Array.isArray(g.coordinates)) return [num(g.coordinates[0]), num(g.coordinates[1])];
    let ring = null;
    if (g.type === 'Polygon' && Array.isArray(g.coordinates)) ring = g.coordinates[0];
    if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates) && Array.isArray(g.coordinates[0])) ring = g.coordinates[0][0];
    if (!Array.isArray(ring) || ring.length < 3) return null;
    const pts = ring.filter((p) => Array.isArray(p)).map((p) => [num(p[0]), num(p[1])]);
    const first = pts[0], last = pts[pts.length - 1];
    if (first && last && first[0] === last[0] && first[1] === last[1]) pts.pop();
    if (!pts.length) return null;
    return [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];
  }
  function parseImport(text, existing) {
    let data;
    try { data = JSON.parse(text); } catch (e) { return { error: 'fImpErr' }; }
    let items;
    if (data && data.type === 'FeatureCollection' && Array.isArray(data.features)) items = data.features;
    else if (data && data.type === 'Feature') items = [data];
    else if (Array.isArray(data)) items = data;     // a copy of tg-fields itself
    else return { error: 'fImpErr' };
    const list = existing.slice(), out = { add: [], dup: 0, bad: 0, full: 0 };
    const ids = new Set(list.map((f) => f.id));
    for (const it of items) {
      if (!it || typeof it !== 'object') { out.bad += 1; continue; }
      const pr = (it.type === 'Feature' ? it.properties : it) || {};
      const pt = it.type === 'Feature' ? pointOf(it.geometry) : [it.lon, it.lat];
      if (!pt || !okLon(pt[0]) || !okLat(pt[1])) { out.bad += 1; continue; }
      const lat = round6(pt[1]), lon = round6(pt[0]);
      const rawId = pr.id != null ? String(pr.id) : (it.id != null ? String(it.id) : '');
      if ((rawId && ids.has(rawId)) || nearField(list, lat, lon)) { out.dup += 1; continue; }
      if (list.length >= MAX_FIELDS) { out.full += 1; continue; }
      const id = ID_RE.test(rawId) ? rawId : newId();
      const created = pr.created && !isNaN(Date.parse(pr.created)) ? new Date(Date.parse(pr.created)).toISOString() : new Date().toISOString();
      const f = { id, name: clean(pr.name || pr.nama || pr.title, 60) || defaultName(list), lat, lon, created, notes: clean(pr.notes || pr.catatan, 500) };
      list.push(f); ids.add(id); out.add.push(f);
    }
    if (!out.add.length && !out.dup && !out.full) return { error: 'fImpNo', bad: out.bad };
    out.list = list;
    return out;
  }
  function importFile(file) {
    if (file.size > IMPORT_MAX) { fmsg(T('fImpBig')); return; }
    const r = new FileReader();
    r.onerror = () => fmsg(T('fImpErr'));
    r.onload = () => importText(String(r.result || ''));
    r.readAsText(file);
  }
  function importText(text) {
    const res = parseImport(text, fieldsAll());
    if (res.error) { fmsg(T(res.error)); return res; }
    if (res.add.length && !fieldsPut(res.list)) { fmsg(T('fFail')); return res; }
    const msg = [nT('fImpOk', res.add.length)];
    if (res.dup) msg.push(T('fImpDup', { n: res.dup }));
    if (res.bad) msg.push(T('fImpBad', { n: res.bad }));
    if (res.full) msg.push(T('fImpFull', { n: res.full }));
    fmsg(msg.join(' '));
    step('fields_imported');
    renderFieldList();
    refreshSaveForm();
    return res;
  }

  /* ------------------------------------------------------ full report
     window.TGReport (js/report.js, COMMON2 contract C), when the page has it.
     A field is one point, so the report covers its cell and the cells
     around it, about 440 m across. */
  const hasReport = () => !!(window.TGReport && typeof window.TGReport.open === 'function');
  function closeReport() {
    const box = $('sw-report');
    if (D.report && hasReport() && TGReport.close) { try { TGReport.close(); } catch (e) { /* already closed */ } }
    D.report = null;
    if (box) { box.hidden = true; box.innerHTML = ''; }
  }
  function openReport(lat, lon, name) {
    const box = $('sw-report');
    if (!box || !hasReport()) return;
    closeReport();
    const h = 0.002;
    const ctx = { kind: 'field', bbox: [lon - h, lat - h, lon + h, lat + h], center: [lat, lon], name: name || T('h'),
      lang: L(), cutoff: wantCut(), year: YEAR };
    box.hidden = false;
    D.report = ctx;
    try { TGReport.open(box, ctx); } catch (e) { box.hidden = true; D.report = null; return; }
    if (box.scrollIntoView) box.scrollIntoView({ block: 'start' });
  }

  /* ------------------------------------------------- cutoff changes
     The map announces a new cutoff with a window 'tg-cutoff' event. The
     panel is also checked each time it is shown, in case the event was missed. */
  function refreshCutoff() {
    if (!$('sw-card')) return;          // not drawn yet, render() reads the cutoff
    const p = saved();
    if (p && okLat(p.lat) && okLon(p.lon)) show(p.lat, p.lon);
    renderFieldList();
    if (D.map && D.mapState) { D.mapState.shown = null; mapSquares(D.map); mapCells(); }
  }
  window.addEventListener('tg-cutoff', (e) => {
    const d = e && e.detail, c = d && typeof d === 'object' ? d.cutoff : d;
    if (c !== '0601' && c !== '0630') return;
    const before = D.shownWant;
    D.cut = c;
    if (wantCut() !== before) refreshCutoff();
  });
  function watchPanel(box) {
    if (D.watched || !window.MutationObserver) return;
    const host = box.closest('.panel, .view');
    if (!host) return;
    D.watched = true;
    new MutationObserver(() => {
      const shown = host.getAttribute('data-active') === 'true' || (!host.classList.contains('panel') && !host.hidden);
      if (shown && D.shownWant && D.shownWant !== wantCut()) refreshCutoff();
    }).observe(host, { attributes: true, attributeFilter: ['data-active', 'hidden'] });
  }

  /* A few rules of its own, written against the tokens of both the main
     site (ui.css) and the Desa app (desa/style.css). */
  function injectStyle() {
    if (document.getElementById('sw-fields-css')) return;
    const st = document.createElement('style');
    st.id = 'sw-fields-css';
    st.textContent = `
#sw-fields { margin: 28px 0 0; padding-top: 16px; border-top: 1px solid var(--line, var(--rule)); }
#sw-fields h2 { font-family: var(--display); font-size: 17px; line-height: 1.3; font-weight: 500; color: var(--text-hi, var(--ink-hi)); margin: 0 0 4px; }
#sw-fields .sw-fsave { margin: 12px 0 4px; }
#sw-fields .sw-fsave[hidden] { display: none; }
#sw-fields .sw-frow { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 4px; }
#sw-fields input[type=text] { flex: 1 1 12rem; min-width: 0; min-height: 44px; padding: 8px 10px; font: inherit; font-size: 16px;
  color: var(--text-hi, var(--ink-hi)); background: var(--panel); border: 1px solid var(--line-ctl, var(--ctl)); border-radius: var(--radius, 4px); }
#sw-fields input[type=text]:focus { border-color: var(--amber, var(--acc)); }
#sw-fields .sw-flist { list-style: none; margin: 8px 0 0; padding: 0; border-top: 1px solid var(--line, var(--rule)); }
#sw-fields .sw-fitem { padding: 12px 0 8px; border-bottom: 1px solid var(--line, var(--rule)); }
#sw-fields .sw-fitem p { margin: 2px 0; }
#sw-fields .sw-fhead { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
#sw-fields .sw-fname { font-weight: 600; color: var(--text-hi, var(--ink-hi)); overflow-wrap: anywhere; }
#sw-fields .sw-ftag { color: var(--dim, var(--muted)); }
#sw-fields .sw-fedit { display: block; width: 100%; }
#sw-fields .sw-fst { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; color: var(--text, var(--ink)); }
#sw-fields .sw-fsep { color: var(--faint); }
#sw-fields .sw-fmeta { display: flex; flex-wrap: wrap; gap: 0 12px; }
#sw-fields .sw-flvl { display: inline-flex; align-items: center; gap: 8px; color: var(--text-hi, var(--ink-hi)); font-weight: 500; }
#sw-fields .sw-flvl::before { content: ""; flex: none; width: 14px; height: 12px;
  background:
    linear-gradient(var(--lvl1), var(--lvl1)) 0 100% / 3px 5px no-repeat,
    linear-gradient(var(--lvl2), var(--lvl2)) 5px 100% / 3px 8px no-repeat,
    linear-gradient(var(--lvl3), var(--lvl3)) 10px 100% / 3px 12px no-repeat; }
#sw-fields .sw-fst { --lvl1: var(--empty-bar, var(--line-strong)); --lvl2: var(--empty-bar, var(--line-strong)); --lvl3: var(--empty-bar, var(--line-strong)); }
#sw-fields .sw-fst[data-key="low"] { --lvl1: #35997a; }
#sw-fields .sw-fst[data-key="watch"] { --lvl1: #ffb000; --lvl2: #ffb000; }
#sw-fields .sw-fst[data-key="high"] { --lvl1: #f0701e; --lvl2: #f0701e; --lvl3: #f0701e; }
#sw-fields .sw-facts { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0 4px; }
#sw-fields .sw-facts .btn, #sw-fields .sw-fio .btn, #sw-fields .sw-frow .btn { min-height: 44px; }
#sw-fields .sw-fimp { cursor: pointer; display: inline-flex; align-items: center; }
#sw-fields .sw-fimp:focus-within { outline: 2px solid var(--amber, var(--acc)); outline-offset: 2px; }
#sw-fields .sw-vh { position: absolute; width: 1px; height: 1px; margin: -1px; padding: 0; overflow: hidden; clip: rect(0 0 0 0); border: 0; }
#sw-report:not([hidden]) { margin: 16px 0 0; }
`;
    document.head.appendChild(st);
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

  async function answer(q, c, d, act) {
    const w = c.why || {}, n2 = (v) => (v == null ? '\u2013' : v.toFixed(2).replace('.', L() === 'id' ? ',' : '.'));
    if (q === 0) {
      /* The same reasons as the card and the Java map card, from TGLevel. */
      const R = d.reasons || {};
      if (!c.why || !R.has) return { a: d.fallback ? T('noLevel') : T('whyNone'), src: 'java/data/cells/why.json' };
      const low = (x) => x.charAt(0).toLowerCase() + x.slice(1);
      const parts = [];
      if (R.up) parts.push(T('aUp', { g: low(R.up.label), hint: R.up.hint }));
      if (R.dn) parts.push(T('aDn', { g: low(R.dn.label), hint: R.dn.hint }));
      if (!parts.length) return { a: T('whyNone'), src: 'java/data/cells/why.json' };
      let a = parts.join(' ');
      if (w.typ) {
        a += ' ' + T('aGreen', { v: n2(w.ndvi), t: n2(w.typ.ndvi) }) + ' ' + T('aWet', { v: n2(w.lswi), t: n2(w.typ.lswi) });
      }
      return { a, src: 'java/data/cells/' + c.key + (c.cut === '0601' ? '.why, why_0601.json' : '.why, why.json') + ' (LightGBM, ' + cutName(c.cut) + ')' };
    }
    if (q === 1) {
      const r = D.java && (D.java.regions || []).find((x) => x.tile === c.tile);
      const f = r && (r.folds || []).find((x) => x.year === YEAR);
      const name = r ? (r.short || r.name) : c.tile;
      /* The score of the version shown. The files hold a score per season only
         for 30 June, so 1 June gives the average over the seasons tested. */
      const j1 = c.cut === '0601', v = j1 ? r && r.cut && r.cut['0601'] : f && f.ok ? f : null, k = j1 ? 'aSure1m' : 'aSure2';
      const part2 = v && v.m != null
        ? T(v.m > v.r ? k : k + 'lo', { r: name, m: n2(v.m), rr: n2(v.r) }) : T(k + 'no', { r: name });
      const all = D.java && (D.java.lead || []).find((x) => x.cut === (j1 ? '0601' : '0630'));
      return { a: [d.chanceIn100, part2, all ? T('aSure3', { t: all.T, w: all.won, d: cutName(c.cut) }) : '', T('aSure4')].filter(Boolean).join(' '),
        src: 'java/data/cells/index.json (chance), java/data/java.json (regions, lead)' };
    }
    if (q === 2) {
      return { a: T('aDo', { act }), src: 'KATAM Terpadu (katam.litbang.pertanian.go.id), IRRI alternate wetting and drying' };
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

  function wireAsk(c, d, act) {
    document.querySelectorAll('.sw-qs [data-q]').forEach((b) => {
      b.onclick = async () => {
        step('asked_' + b.dataset.q);
        document.querySelectorAll('.sw-qs [data-q]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        const r = await answer(+b.dataset.q, c, d, act);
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

  window.Sawah = { render, nearestCell, placeAt, state: D,
    fields: { list: fieldsAll, toGeoJSON: () => toGeoJSON(fieldsAll()), importText, parseImport, cutoff: wantCut, refresh: refreshCutoff } };
})();
