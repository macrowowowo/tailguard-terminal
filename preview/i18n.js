/* Interface text in English and Indonesian.
 *
 * Kept in one file on purpose so the team can read every translated string in
 * one place and correct it. Irrigation vocabulary follows the words the
 * agencies themselves use, for example "saluran induk" for a main canal,
 * "golongan" for the staggered planting groups, "puso" for a failed crop and
 * "gagal tanam" for land that was never planted.
 *
 * Numbers, dates and field identifiers are never translated.
 */
'use strict';

const I18N = {
  en: {
    'ui.export': 'Export CSV',
    'ui.exportCsv': 'Download the fields now shown as a spreadsheet, highest risk first',
    'ui.themeToggle': 'Switch between the dark and light palette',
    'sb.auc': 'model auc', 'sb.fields': 'fields', 'sb.labelled': 'labelled',
    'sb.failed': 'failed', 'sb.cutoff': 'cutoff', 'sb.dataage': 'data age',
    'sb.built': 'built',

    'tab.map': 'Risk map', 'tab.book': 'Planting dates',
    'tab.field': 'One field', 'tab.area': 'My land',
    'tab.context': 'Conditions', 'tab.model': 'How it predicts', 'tab.evidence': 'Proof',

    'mode.risk': 'Predicted risk', 'mode.outcome': 'Actual outcome',
    'mode.position': 'Place on canal', 'mode.height': 'Height vs canal',
    'tool.select': 'Select area', 'tool.fires': 'Hazards',
    'season.2023': '2023 drought', 'season.2026': '2026 now',
    'season.label': 'season shown',
    'season.note2026': 'The season that has just finished. The model was trained on 2023 and '
      + 'scored on this one without ever seeing it.',
    'season.note2023': 'The El Nino drought season the model was trained and tested on.',
    'base.sat': 'Satellite', 'base.street': 'Street', 'base.topo': 'Terrain',
    'base.dark': 'Dark', 'base.none': 'Plain',

    'panel.legend': 'Key', 'panel.cumulative': 'Total planted so far',
    'panel.field': 'Field', 'panel.series': 'Time series',
    'panel.areasel': 'The land you picked', 'panel.areacurves': 'How this land changed',
    'panel.water': 'Water and weather', 'panel.air': 'Air quality and smoke',
    'panel.hazard': 'Dangers nearby', 'panel.disc': 'How well it works',
    'panel.feat': 'What matters most', 'panel.headtail': 'Top, middle and end of the canal',
    'panel.robust': 'Checks and sources',
    'btn.clear': 'Clear', 'cmd.title': 'Command',

    'leg.position': 'Place on the canal', 'leg.posnote': '0 is the top, 1 is the far end',
    'leg.risk': 'Chance of failing', 'leg.quintile': 'quintile',
    'leg.highest': 'highest 20%', 'leg.norisk': 'no prediction',
    'leg.outcome': 'Actual outcome', 'leg.healthy': 'healthy', 'leg.failed': 'failed',
    'leg.never': 'never planted', 'leg.nolabel': 'not labelled',
    'leg.height': 'Height above canal', 'leg.above': 'above the canal',
    'leg.below': 'below the canal', 'leg.nopos': 'no position',
    'leg.supply': 'canal that brings water',
    'leg.drain': 'drain that takes water away',
    'leg.shown': 'shown', 'leg.supplykm': 'supply km', 'leg.drainkm': 'drainage km',
    'leg.onnet': 'on network', 'leg.poselev': 'position vs elevation r',
    'leg.headnote': 'The amber ring marks the network head, the highest point of the mapped '
      + 'supply canal graph, where gravity-fed water enters. Ditches and drains are drawn '
      + 'dashed and excluded from the flow path, because drainage runs the opposite way. '
      + 'Every band is encoded twice, by colour and by marker size, so the order can be read '
      + 'without relying on colour vision. All five colours clear the 3 to 1 contrast '
      + 'threshold against the panel.',

    'fld.none': 'No field selected',
    'fld.nonehelp': 'Click a point on the map, or press the slash key and type a field '
      + 'identifier such as P0001.',
    'fld.id': 'field id', 'fld.lon': 'longitude', 'fld.lat': 'latitude',
    'fld.pos': 'place on the canal', 'fld.dist': 'distance to canal', 'fld.elev': 'elevation',
    'fld.hac': 'height above the canal', 'fld.plant23': 'planted in 2023',
    'fld.plant22': 'planted in 2022', 'fld.pk22': 'peak NDVI 2022',
    'fld.pk23': 'peak NDVI 2023', 'fld.ratio': 'NDVI ratio', 'fld.outcome': 'outcome',
    'fld.risk': 'chance of failing', 'fld.upstream': 'fields above that planted first',
    'fld.reasons': 'Top reasons', 'fld.noreasons': 'Top reasons are not available until the '
      + 'model has been trained.',

    'area.none': 'No area selected',
    'area.nonehelp': 'Press Select area, then drag a box on the map over the land you want. '
      + 'Everything known about the fields inside it is reported here.',
    'area.fields': 'checked spots inside', 'area.labelled': 'labelled',
    'area.failed': 'failed', 'area.rate': 'how many failed', 'area.never': 'never transplanted',
    'area.meanrisk': 'mean predicted risk', 'area.maxrisk': 'highest risk field',
    'area.pos': 'canal position', 'area.elev': 'elevation', 'area.hac': 'height above canal',
    'area.dist': 'distance to canal', 'area.plant': 'transplanting dates',
    'area.size': 'selection size', 'area.empty': 'No sampled field falls inside this box. '
      + 'The sample is spaced at least 100 m apart, so a box smaller than roughly one '
      + 'hectare may contain none. Drag a larger box.',
    'area.dens': 'Sampling density is one point per',
    'area.note': 'Every number here is measured at the sampled fields inside the box. '
      + 'Nothing is interpolated between them.',

    'ctx.scope': 'Operational context only. None of this feeds the failure model, which uses '
      + 'satellite and terrain features alone.',
    'ctx.rain14': 'rainfall, past 14 days', 'ctx.et14': 'water the crop needed, past 14 days',
    'ctx.bal': 'rain minus what the crop needed', 'ctx.balnote': 'Rainfall minus reference crop water demand. '
      + 'A negative balance is water the irrigation system has to supply.',
    'ctx.wind': 'wind today', 'ctx.tmax': 'maximum temperature',
    'ctx.pm25': 'PM2.5 now', 'ctx.pm10': 'PM10 now', 'ctx.dust': 'dust',
    'ctx.whoratio': 'against the WHO guideline', 'ctx.pmpeak': 'highest PM2.5 forecast',
    'ctx.fires': 'active fires within 1500 km', 'ctx.upwind': 'of those, upwind',
    'ctx.nearest': 'nearest fire', 'ctx.frp': 'upwind fire radiative power',
    'ctx.firenote': 'Upwind means the fire lies within 45 degrees of the direction the wind '
      + 'is coming from. That is a geometric fact about where the fire is, not an estimate '
      + 'of how much of its smoke arrives here. The particulate figures above come from the '
      + 'Copernicus atmospheric model, which already includes fire emissions and their '
      + 'transport.',
    'ctx.quakes': 'earthquakes, past 90 days',
    'ctx.largest': 'largest magnitude', 'ctx.qnearest': 'nearest epicentre',
    'ctx.quakenote': 'Shaking intensity is shown only where USGS publishes a value. We do '
      + 'not estimate intensity from magnitude and distance.',
    'ctx.unavailable': 'This feed could not be reached when the page data was built.',
    'ctx.fetched': 'readings taken', 'ctx.age': 'age',
    'ctx.stale': 'These readings are more than six hours old. Run make context to refresh '
      + 'them. They are a snapshot taken when the page data was built, not a live stream.',
    'ctx.snapshot': 'A snapshot taken when the page data was built, not a live stream.',

    'ev.alllabelled': 'All labelled fields. Fields never transplanted by the cut-off count '
      + 'as failures here.', 'ev.transonly': 'Transplanted fields only',
    'ev.transonlynote': 'the population the model is trained on',
    'ev.timing': 'Planting timing', 'ev.timingnote': 'observational, not causal',
    'ev.sens': 'Label sensitivity', 'ev.sensnote': 'failure threshold swept',
    'ev.val': 'Label validation', 'ev.valnote': 'manual check of Sentinel-2 chips',
    'ev.checked': 'points checked', 'ev.agree': 'agreement',
    'ev.nolookahead': 'We did not peek at the future', 'ev.limits': 'Limitations',
    'tbl.group': 'group', 'tbl.n': 'n', 'tbl.failed': 'failed', 'tbl.rate': 'rate',
    'tbl.ci': '95% CI', 'tbl.model': 'model', 'tbl.kind': 'kind',
    'tbl.feature': 'feature', 'tbl.removed': 'feature removed', 'tbl.change': 'change',
    'tbl.ratio': 'ratio', 'tbl.nfailed': 'n failed',
    'cmd.help': 'Type a field identifier to jump to it, or head, middle, tail, failed, '
      + 'healthy to filter, or clear to reset. Escape closes.',
    'cmd.ph': 'field id, or head / middle / tail / failed / healthy / clear',
    'foot.keys': 'Keys 1 to 7 switch panels, the slash key opens the command bar',
    'missing': 'not computed yet',
  },

  id: {
    'ui.export': 'Unduh CSV',
    'ui.exportCsv': 'Unduh petak yang sedang ditampilkan sebagai lembar sebar, risiko tertinggi dahulu',
    'ui.themeToggle': 'Ganti antara tampilan gelap dan terang',
    'sb.auc': 'auc model', 'sb.fields': 'petak', 'sb.labelled': 'berlabel',
    'sb.failed': 'puso', 'sb.cutoff': 'batas data', 'sb.dataage': 'umur data',
    'sb.built': 'dibuat',

    'tab.map': 'Peta risiko', 'tab.book': 'Tanggal tanam',
    'tab.field': 'Satu petak', 'tab.area': 'Lahan saya',
    'tab.context': 'Kondisi', 'tab.model': 'Cara memprediksi', 'tab.evidence': 'Bukti',

    'mode.risk': 'Prediksi risiko', 'mode.outcome': 'Hasil sebenarnya',
    'mode.position': 'Posisi saluran', 'mode.height': 'Beda tinggi saluran',
    'tool.select': 'Pilih wilayah', 'tool.fires': 'Bencana',
    'season.2023': '2023 kekeringan', 'season.2026': '2026 kini',
    'season.label': 'musim ditampilkan',
    'season.note2026': 'Musim yang baru saja selesai. Model dilatih pada 2023 lalu diuji pada '
      + 'musim ini tanpa pernah melihatnya.',
    'season.note2023': 'Musim kekeringan El Nino tempat model dilatih dan diuji.',
    'base.sat': 'Satelit', 'base.street': 'Jalan', 'base.topo': 'Topografi',
    'base.dark': 'Gelap', 'base.none': 'Polos',

    'panel.legend': 'Keterangan', 'panel.cumulative': 'Total yang sudah ditanam',
    'panel.field': 'Petak', 'panel.series': 'Deret waktu',
    'panel.areasel': 'Lahan yang Anda pilih', 'panel.areacurves': 'Perubahan lahan ini',
    'panel.water': 'Air dan cuaca', 'panel.air': 'Kualitas udara dan asap',
    'panel.hazard': 'Bahaya di sekitar', 'panel.disc': 'Seberapa tepat',
    'panel.feat': 'Yang paling berpengaruh', 'panel.headtail': 'Hulu, tengah dan ujung saluran',
    'panel.robust': 'Pemeriksaan dan sumber',
    'btn.clear': 'Hapus', 'cmd.title': 'Perintah',

    'leg.position': 'Posisi di saluran', 'leg.posnote': '0 paling hulu, 1 paling ujung',
    'leg.risk': 'Peluang gagal', 'leg.quintile': 'kuintil',
    'leg.highest': '20% tertinggi', 'leg.norisk': 'tanpa prediksi',
    'leg.outcome': 'Hasil sebenarnya', 'leg.healthy': 'sehat', 'leg.failed': 'puso',
    'leg.never': 'tidak pernah ditanam', 'leg.nolabel': 'tanpa label',
    'leg.height': 'Tinggi terhadap saluran', 'leg.above': 'di atas saluran',
    'leg.below': 'di bawah saluran', 'leg.nopos': 'tanpa posisi',
    'leg.supply': 'saluran pembawa air',
    'leg.drain': 'saluran pembuang air',
    'leg.shown': 'ditampilkan', 'leg.supplykm': 'km saluran irigasi',
    'leg.drainkm': 'km saluran pembuang', 'leg.onnet': 'di jaringan',
    'leg.poselev': 'r posisi dan elevasi',
    'leg.headnote': 'Lingkaran kuning menandai hulu jaringan, yaitu titik tertinggi pada '
      + 'saluran irigasi yang terpetakan, tempat air masuk secara gravitasi. Saluran '
      + 'pembuang digambar putus-putus dan tidak dipakai dalam jalur aliran, karena arah '
      + 'alirannya berlawanan. Setiap kelas ditandai dua kali, lewat warna dan lewat ukuran '
      + 'titik, sehingga urutannya tetap terbaca tanpa bergantung pada penglihatan warna. '
      + 'Kelima warna memenuhi ambang kontras 3 banding 1 terhadap panel.',

    'fld.none': 'Belum ada petak dipilih',
    'fld.nonehelp': 'Klik satu titik pada peta, atau tekan tombol garis miring lalu ketik '
      + 'nomor petak seperti P0001.',
    'fld.id': 'nomor petak', 'fld.lon': 'bujur', 'fld.lat': 'lintang',
    'fld.pos': 'posisi di saluran', 'fld.dist': 'jarak ke saluran', 'fld.elev': 'elevasi',
    'fld.hac': 'tinggi terhadap saluran', 'fld.plant23': 'tanam 2023',
    'fld.plant22': 'tanam 2022', 'fld.pk22': 'puncak NDVI 2022',
    'fld.pk23': 'puncak NDVI 2023', 'fld.ratio': 'rasio NDVI', 'fld.outcome': 'hasil',
    'fld.risk': 'peluang gagal', 'fld.upstream': 'petak di atas yang tanam dulu',
    'fld.reasons': 'Alasan utama', 'fld.noreasons': 'Alasan utama belum tersedia sebelum '
      + 'model dilatih.',

    'area.none': 'Belum ada wilayah dipilih',
    'area.nonehelp': 'Tekan Pilih wilayah, lalu seret kotak pada peta di atas lahan yang '
      + 'ingin dilihat. Semua yang diketahui tentang petak di dalamnya akan dilaporkan di sini.',
    'area.fields': 'titik yang diperiksa', 'area.labelled': 'berlabel',
    'area.failed': 'puso', 'area.rate': 'tingkat kegagalan',
    'area.never': 'tidak tertanam', 'area.meanrisk': 'rata-rata prediksi risiko',
    'area.maxrisk': 'petak paling berisiko', 'area.pos': 'posisi di saluran',
    'area.elev': 'elevasi', 'area.hac': 'tinggi terhadap saluran',
    'area.dist': 'jarak ke saluran', 'area.plant': 'tanggal tanam',
    'area.size': 'ukuran pilihan',
    'area.empty': 'Tidak ada petak contoh di dalam kotak ini. Jarak antar titik contoh '
      + 'minimal 100 m, jadi kotak yang lebih kecil dari sekitar satu hektar bisa saja '
      + 'kosong. Seret kotak yang lebih besar.',
    'area.dens': 'Kerapatan contoh adalah satu titik per',
    'area.note': 'Semua angka di sini diukur pada petak contoh di dalam kotak. Tidak ada '
      + 'nilai yang diinterpolasi di antaranya.',

    'ctx.scope': 'Hanya konteks lapangan. Tidak satu pun dari ini menjadi masukan model '
      + 'prediksi, yang hanya memakai fitur satelit dan rupa bumi.',
    'ctx.rain14': 'curah hujan, 14 hari terakhir',
    'ctx.et14': 'air yang dibutuhkan tanaman, 14 hari terakhir',
    'ctx.bal': 'hujan dikurangi kebutuhan tanaman', 'ctx.balnote': 'Curah hujan dikurangi kebutuhan air tanaman '
      + 'acuan. Neraca negatif adalah air yang harus dipasok jaringan irigasi.',
    'ctx.wind': 'angin hari ini', 'ctx.tmax': 'suhu maksimum',
    'ctx.pm25': 'PM2.5 sekarang', 'ctx.pm10': 'PM10 sekarang', 'ctx.dust': 'debu',
    'ctx.whoratio': 'terhadap pedoman WHO', 'ctx.pmpeak': 'perkiraan PM2.5 tertinggi',
    'ctx.fires': 'titik api dalam 1500 km', 'ctx.upwind': 'di antaranya, searah angin datang',
    'ctx.nearest': 'titik api terdekat', 'ctx.frp': 'daya radiasi api searah angin',
    'ctx.firenote': 'Searah angin datang berarti titik api berada dalam 45 derajat dari arah '
      + 'datangnya angin. Itu fakta geometris tentang letak api, bukan perkiraan berapa '
      + 'banyak asapnya sampai ke sini. Angka partikulat di atas berasal dari model '
      + 'atmosfer Copernicus, yang sudah memperhitungkan emisi kebakaran dan sebarannya.',
    'ctx.quakes': 'gempa, 90 hari terakhir',
    'ctx.largest': 'magnitudo terbesar', 'ctx.qnearest': 'pusat gempa terdekat',
    'ctx.quakenote': 'Intensitas guncangan hanya ditampilkan bila USGS menerbitkan nilainya. '
      + 'Kami tidak memperkirakan intensitas dari magnitudo dan jarak.',
    'ctx.unavailable': 'Sumber data ini tidak dapat dihubungi saat data halaman dibuat.',
    'ctx.fetched': 'data diambil', 'ctx.age': 'umur',
    'ctx.stale': 'Data ini sudah lebih dari enam jam. Jalankan make context untuk '
      + 'memperbaruinya. Ini adalah rekaman sesaat ketika data halaman dibuat, bukan aliran '
      + 'langsung.',
    'ctx.snapshot': 'Rekaman sesaat ketika data halaman dibuat, bukan aliran langsung.',

    'ev.alllabelled': 'Semua petak berlabel. Petak yang tidak tertanam sampai batas data '
      + 'dihitung sebagai gagal di sini.', 'ev.transonly': 'Hanya petak yang tertanam',
    'ev.transonlynote': 'populasi yang dipakai melatih model',
    'ev.timing': 'Waktu tanam', 'ev.timingnote': 'bersifat pengamatan, bukan sebab akibat',
    'ev.sens': 'Kepekaan label', 'ev.sensnote': 'ambang kegagalan diubah-ubah',
    'ev.val': 'Pemeriksaan label', 'ev.valnote': 'pemeriksaan manual citra Sentinel-2',
    'ev.checked': 'titik diperiksa', 'ev.agree': 'kesesuaian',
    'ev.nolookahead': 'Pemeriksaan tanpa bocoran masa depan', 'ev.limits': 'Keterbatasan',
    'tbl.group': 'kelompok', 'tbl.n': 'n', 'tbl.failed': 'puso', 'tbl.rate': 'tingkat',
    'tbl.ci': 'SK 95%', 'tbl.model': 'model', 'tbl.kind': 'jenis',
    'tbl.feature': 'fitur', 'tbl.removed': 'fitur dihapus', 'tbl.change': 'perubahan',
    'tbl.ratio': 'rasio', 'tbl.nfailed': 'jumlah puso',
    'cmd.help': 'Ketik nomor petak untuk melompat ke sana, atau head, middle, tail, failed, '
      + 'healthy untuk menyaring, atau clear untuk mengatur ulang. Escape menutup.',
    'cmd.ph': 'nomor petak, atau head / middle / tail / failed / healthy / clear',
    'foot.keys': 'Tombol 1 sampai 7 berpindah panel, tombol garis miring membuka perintah',
    'missing': 'belum dihitung',
  },
};

let LANG = 'en';
try {
  const saved = localStorage.getItem('tailguard-lang');
  if (saved && I18N[saved]) LANG = saved;
} catch (e) { /* storage blocked, keep the default */ }

/** Translate a key. Falls back to English, then to the key itself. */
function t(key) {
  return (I18N[LANG] && I18N[LANG][key]) || I18N.en[key] || key;
}

function setLang(lang, onChange) {
  if (!I18N[lang]) return;
  LANG = lang;
  try { localStorage.setItem('tailguard-lang', lang); } catch (e) { /* ignore */ }
  document.documentElement.lang = lang;
  applyStaticText();
  if (onChange) onChange();
}

/** Fill every element carrying a data-i18n attribute. */
function applyStaticText() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.getAttribute('data-i18n'));
  });
  ['en', 'id'].forEach((l) => {
    const b = document.getElementById('lang-' + l);
    if (b) b.setAttribute('aria-pressed', String(l === LANG));
  });
  const help = document.getElementById('cmdhelp');
  if (help) help.textContent = t('cmd.help');
  const input = document.getElementById('cmdinput');
  if (input) input.placeholder = t('cmd.ph');
  const keys = document.getElementById('foot-keys');
  if (keys) keys.textContent = t('foot.keys');
}
