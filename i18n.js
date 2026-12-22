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
    'ui.notes': 'Notes', 'ui.data': 'Data', 'find.ph': 'Find a district, village or street',
    'ui.exportCsv': 'Download the fields now shown as a spreadsheet, highest risk first',
    'ui.themeToggle': 'Switch between the dark and light palette',
    'ui.toLight': 'Light', 'ui.toDark': 'Dark', 'pl.loadfail': 'The Indramayu pilot files could not be loaded. Check the connection and try again.', 'pl.retry': 'Try again', 'pl.axDoyWeek': 'Day of year, week start', 'pl.axPlanted': 'Fields planted',
    'sb.auc': 'Model AUC', 'sb.fields': 'fields', 'sb.labelled': 'labelled', 'sb.mod': 'in model', 'sb.modtip': 'Fields on the mapped canal network that have a radar planting date. Only these can be scored by the model.',
    'sb.failed': 'failed', 'sb.cutoff': 'Data cutoff', 'sb.cutoffnote': 'radar planting dates use images up to 60 days later', 'sb.dataage': 'Latest scene',
    'sb.built': 'built',

    'tab.java': 'Shortfall map', 'tab.jdist': 'Districts', 'tab.jmodel': 'Model', 'tab.jevid': 'Evidence',
    'tab.group': 'First pilot, Indramayu 2023', 'tab.desa': 'Phone app', 'tab.jfield': 'My field',
    // Indramayu pilot study labels
    'src.fieldmap': 'Sentinel-1, Sentinel-2, OpenStreetMap canals, Copernicus DEM',
    'src.book': 'Sentinel-1 radar, transplanting date from the flooding minimum',
    'src.cum': 'Detected transplanting dates',
    'src.series': 'Sentinel-2 NDVI and Sentinel-1 VH',
    'src.disc': 'Spatial block cross-validation',
    'pl.dated': '{a} fields dated in 2023, {b} in 2022',
    'pl.noreasons': 'Top reasons not available until the model is trained.',
    'pl.fid': 'field id',
    'pl.lon': 'longitude',
    'pl.lat': 'latitude',
    'pl.canalpos': 'canal position',
    'pl.dcanal': 'dist to canal',
    'pl.elev': 'elevation',
    'pl.pl23': 'planted 2023',
    'pl.pl22': 'planted 2022',
    'pl.pk22': 'peak NDVI 2022',
    'pl.pk23': 'peak NDVI 2023',
    'pl.ratio': 'NDVI ratio',
    'pl.out23': '2023 outcome',
    'pl.rank': 'rank',
    'pl.risk': 'predicted risk',
    'pl.upstream': 'upstream early',
    'pl.reasons': 'Top reasons',
    'pl.coefin': 'coefficient × input',
    'pl.model': 'model',
    'pl.kind': 'kind',
    'pl.refitp': 'refit permutation p',
    'pl.shuffles': 'shuffles',
    'pl.nullauc': 'null AUC mean',
    'pl.featrm': 'feature removed',
    'pl.change': 'change',
    'pl.feat': 'feature',
    'pl.group': 'group',
    'pl.failed': 'failed',
    'pl.rate': 'rate',
    'pl.test': 'test',
    'pl.stat': 'statistic',
    'pl.pval': 'p-value',
    'pl.transonly': 'Transplanted fields only',
    'pl.transsrc': 'the population the model is trained on',
    'pl.timing': 'Planting timing',
    'pl.timingsrc': 'observational, not causal',
    'pl.lsens': 'Label sensitivity',
    'pl.lsenssrc': 'failure threshold swept',
    'pl.lratio': 'ratio',
    'pl.nfailed': 'n failed',
    'pl.lval': 'Label validation',
    'pl.lvalsrc': 'manual check of Sentinel-2 chips',
    'pl.npts': 'points checked',
    'pl.agree': 'agreement',
    'pl.limits': 'Limitations',
    'pl.bearing': 'bearing',
    'pl.fires': 'fires',
    'pl.dir': 'dir',
    'pl.place': 'place',
    'pl.allfields': 'All labelled fields. Fields never transplanted by the cut-off ({n}) count as failures here.',
    'pl.rankof': '{r} of {n}, top {p}%',
    'pl.relscore': 'relative score, use the rank',
    'pl.doy': 'day of year', 'pl.cumfields': 'cumulative fields', 'pl.meanndvi': 'mean NDVI',
    'pl.fpr': 'false positive rate',
    'pl.tpr': 'true positive rate',
    'tab.village': 'Desa', 'tab.pilot': 'Indramayu pilot (2023)', 'nav.main': 'Main menu', 'nav.pilot': 'Indramayu pilot sections',
    'tab.subnote': 'One 11 km area studied field by field, with canals and radar planting dates.',
    'tab.map': 'Field map', 'tab.book': 'Planting dates',
    'tab.field': 'Field', 'tab.area': 'Area',
    'tab.context': 'Conditions', 'tab.model': 'Model', 'tab.evidence': 'Evidence',

    'mode.risk': 'Predicted risk', 'mode.outcome': 'Actual outcome',
    'mode.position': 'Canal position', 'mode.height': 'Height above canal',
    'tool.select': 'Select area', 'tool.fires': 'Hazards',
    'season.2023': '2023 (El Niño)', 'season.2026': '2026',
    'season.label': 'season shown',
    'season.note2026': '2026 dry season, outcome window not complete when scored. Scores from the '
      + 'LightGBM version trained on 2023. Only 7 of 82 failures could be tested, so this view is a demonstration.',
    'season.note2023': 'The 2023 dry season (El Niño) the model was trained and tested on.',
    'base.sat': 'Satellite', 'base.street': 'Street', 'base.topo': 'Terrain',
    'base.dark': 'Dark', 'base.none': 'Plain',

    'panel.legend': 'Legend', 'panel.cumulative': 'Cumulative area planted',
    'panel.field': 'Field', 'panel.series': 'Time series',
    'panel.areasel': 'Selected area', 'panel.areacurves': 'Area time series',
    'panel.water': 'Water and weather', 'panel.air': 'Air quality and smoke',
    'panel.hazard': 'Hazards', 'panel.disc': 'Model performance',
    'panel.feat': 'Feature importance', 'panel.headtail': 'Failure rate by canal position',
    'panel.robust': 'Checks and limitations',
    'btn.clear': 'Clear', 'cmd.title': 'Command',

    'leg.position': 'Canal position', 'leg.posnote': '0 = head, 1 = tail',
    'leg.risk': 'Predicted risk', 'leg.quintile': 'quintile',
    'leg.lowest': 'lowest 20%', 'leg.fifths': 'fifths of the fields',
    'sb.studyarea': 'Indramayu, {y} dry season',
    'sb.model': 'model', 'sb.modelv': '2023 pilot, logistic', 'sb.modelv2026': 'LightGBM trained on 2023, demonstration', 'sb.modeltip': 'This study uses the 2023 pilot model (logistic regression, 6 inputs, this 11 km area). The Java map uses the Java-wide LightGBM model from the paper.',
    'area.hint': 'Drag a box on the map to select an area', 'area.cancel': 'Cancel (Esc)',
    'map.tilefail': 'Basemap images did not load, so the plain map is shown. The field dots are not affected.',
    'src.areamean': 'Mean of the selected fields', 'src.oof': 'Out-of-fold predictions',
    'model.valnote': '',
    'leg.highest': 'highest 20%', 'leg.norisk': 'no prediction',
    'leg.outcome': 'Actual outcome', 'leg.healthy': 'healthy', 'leg.failed': 'failed',
    'leg.never': 'never planted', 'leg.nolabel': 'not labelled',
    'leg.height': 'Height above canal', 'leg.above': 'above the canal',
    'leg.below': 'below the canal', 'leg.nopos': 'no position',
    'leg.supply': 'supply canal',
    'leg.drain': 'drain',
    'leg.shown': 'shown', 'leg.supplykm': 'supply km', 'leg.drainkm': 'drainage km',
    'leg.onnet': 'on network', 'leg.poselev': 'position vs elevation r',
    'leg.headnote': 'The ring marks the head of the supply network, the highest point on the mapped canals. Drains are dashed and are not part of the flow path. Marker size increases with risk.',

    'fld.none': 'No field selected',
    'fld.nonehelp': 'Click a field on the map, or press / for a field ID',
    'fld.id': 'field id', 'fld.lon': 'longitude', 'fld.lat': 'latitude',
    'fld.pos': 'canal position', 'fld.dist': 'distance to canal', 'fld.elev': 'elevation',
    'fld.hac': 'height above the canal', 'fld.plant23': 'planted in 2023',
    'fld.plant22': 'planted in 2022', 'fld.pk22': 'peak NDVI 2022',
    'fld.pk23': 'peak NDVI 2023', 'fld.ratio': 'NDVI ratio', 'fld.outcome': 'outcome',
    'fld.risk': 'predicted risk', 'fld.upstream': 'upstream fields planted earlier',
    'fld.reasons': 'Main factors', 'fld.noreasons': 'Not available until the model has been trained.',

    'area.none': 'No area selected',
    'area.nonehelp': 'Drag a box with Select area on the field map',
    'area.fields': 'sampled fields', 'area.labelled': 'labelled',
    'area.failed': 'failed', 'area.rate': 'failure rate', 'area.never': 'never transplanted',
    'area.meanrisk': 'mean predicted risk', 'area.maxrisk': 'highest risk field',
    'area.pos': 'canal position', 'area.elev': 'elevation', 'area.hac': 'height above canal',
    'area.dist': 'distance to canal', 'area.plant': 'transplanting dates',
    'area.size': 'selection size', 'area.empty': 'No sampled field falls inside this box. '
      + 'The sample is spaced at least 100 m apart, so a box smaller than roughly one '
      + 'hectare may contain none. Drag a larger box.',
    'area.dens': 'Sampling density is one point per',
    'area.note': 'All figures are measured at the sampled fields inside the box. Nothing is interpolated.',

    'ctx.scope': 'Context only. These readings are not inputs to the model, which uses satellite and terrain features.',
    'ctx.rain14': 'rainfall, past 14 days', 'ctx.et14': 'crop water demand, past 14 days',
    'ctx.bal': 'rainfall minus crop demand', 'ctx.balnote': 'Rainfall minus reference crop water demand. '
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
    'ctx.stale': 'These readings are more than six hours old. They are a snapshot taken when the page data was built, not a live stream.',
    'ctx.snapshot': 'A snapshot taken when the page data was built, not a live stream.',

    'ev.alllabelled': 'All labelled fields. Fields never transplanted by the cut-off count '
      + 'as failures here.', 'ev.transonly': 'Transplanted fields only',
    'ev.transonlynote': 'the population the model is trained on',
    'ev.timing': 'Planting timing', 'ev.timingnote': 'observational, not causal',
    'ev.sens': 'Label sensitivity', 'ev.sensnote': 'failure threshold swept',
    'ev.val': 'Label validation', 'ev.valnote': 'manual check of Sentinel-2 chips',
    'ev.checked': 'points checked', 'ev.agree': 'agreement',
    'ev.nolookahead': 'Look-ahead check', 'ev.limits': 'Limitations',
    'tbl.group': 'group', 'tbl.n': 'n', 'tbl.failed': 'failed', 'tbl.rate': 'rate',
    'tbl.ci': '95% CI, field bootstrap', 'tbl.model': 'model', 'tbl.kind': 'kind',
    'tbl.feature': 'feature', 'tbl.removed': 'feature removed', 'tbl.change': 'change',
    'tbl.ratio': 'ratio', 'tbl.nfailed': 'n failed',
    'cmd.help': 'Field ID, or head, middle, tail, failed, healthy, clear',
    'cmd.ph': 'Field ID, or head / middle / tail / failed / healthy / clear',
    'foot.keys': 'Keys 1 to 8 open the menu items.',
    'missing': 'not computed yet',
  },

  id: {
    'ui.export': 'Unduh CSV',
    'ui.notes': 'Catatan', 'find.ph': 'Cari kabupaten, desa atau jalan',
    'ui.exportCsv': 'Unduh petak yang sedang ditampilkan sebagai lembar sebar, risiko tertinggi dahulu',
    'ui.themeToggle': 'Ganti antara tampilan gelap dan terang',
    'ui.toLight': 'Terang', 'ui.toDark': 'Gelap', 'pl.loadfail': 'Berkas uji coba Indramayu tidak termuat. Periksa sambungan lalu coba lagi.', 'pl.retry': 'Coba lagi', 'pl.axDoyWeek': 'Hari ke dalam tahun, awal minggu', 'pl.axPlanted': 'Petak ditanam',
    'sb.auc': 'AUC model', 'sb.fields': 'petak', 'sb.labelled': 'berlabel', 'sb.mod': 'dalam model', 'sb.modtip': 'Petak di jaringan saluran yang terpetakan dan punya tanggal tanam dari radar. Hanya petak ini yang bisa dinilai model.',
    'sb.failed': 'puso', 'sb.cutoff': 'Batas data', 'sb.cutoffnote': 'tanggal tanam radar memakai citra sampai 60 hari sesudahnya', 'sb.dataage': 'Citra terbaru',
    'sb.built': 'dibuat',

    'tab.java': 'Peta kekurangan', 'tab.jdist': 'Kabupaten', 'tab.jmodel': 'Model', 'tab.jevid': 'Bukti',
    'tab.group': 'Uji coba pertama, Indramayu 2023', 'tab.desa': 'Aplikasi HP', 'tab.jfield': 'Sawah saya',
    // Indramayu pilot study labels
    'src.fieldmap': 'Sentinel-1, Sentinel-2, saluran OpenStreetMap, Copernicus DEM',
    'src.book': 'Radar Sentinel-1, tanggal tanam dari titik genangan terendah',
    'src.cum': 'Tanggal tanam yang terdeteksi',
    'src.series': 'NDVI Sentinel-2 dan VH Sentinel-1',
    'src.disc': 'Validasi silang blok spasial',
    'pl.dated': '{a} petak bertanggal di 2023, {b} di 2022',
    'pl.noreasons': 'Alasan utama belum tersedia sampai model dilatih.',
    'pl.fid': 'ID petak',
    'pl.lon': 'Bujur',
    'pl.lat': 'Lintang',
    'pl.canalpos': 'Posisi di saluran',
    'pl.dcanal': 'Jarak ke saluran',
    'pl.elev': 'Ketinggian',
    'pl.pl23': 'Tanam 2023',
    'pl.pl22': 'Tanam 2022',
    'pl.pk22': 'NDVI puncak 2022',
    'pl.pk23': 'NDVI puncak 2023',
    'pl.ratio': 'Rasio NDVI',
    'pl.out23': 'Hasil 2023',
    'pl.rank': 'Peringkat',
    'pl.risk': 'Risiko prediksi',
    'pl.upstream': 'Hulu tanam lebih awal',
    'pl.reasons': 'Alasan utama',
    'pl.coefin': 'Koefisien × input',
    'pl.model': 'Model',
    'pl.kind': 'Jenis',
    'pl.refitp': 'Nilai p permutasi ulang',
    'pl.shuffles': 'Jumlah acakan',
    'pl.nullauc': 'Rata-rata AUC acak',
    'pl.featrm': 'Fitur dihapus',
    'pl.change': 'Perubahan',
    'pl.feat': 'Fitur',
    'pl.group': 'Kelompok',
    'pl.failed': 'Gagal',
    'pl.rate': 'Laju',
    'pl.test': 'Uji',
    'pl.stat': 'Statistik',
    'pl.pval': 'Nilai p',
    'pl.transonly': 'Hanya petak yang ditanam',
    'pl.transsrc': 'Populasi tempat model dilatih',
    'pl.timing': 'Waktu tanam',
    'pl.timingsrc': 'Pengamatan, bukan sebab akibat',
    'pl.lsens': 'Kepekaan label',
    'pl.lsenssrc': 'Ambang gagal diubah bertahap',
    'pl.lratio': 'Rasio',
    'pl.nfailed': 'n gagal',
    'pl.lval': 'Validasi label',
    'pl.lvalsrc': 'Cek manual potongan citra Sentinel-2',
    'pl.npts': 'Titik dicek',
    'pl.agree': 'Kesesuaian',
    'pl.limits': 'Keterbatasan',
    'pl.bearing': 'Arah',
    'pl.fires': 'Titik api',
    'pl.dir': 'Arah',
    'pl.place': 'Tempat',
    'pl.allfields': 'Semua petak berlabel. Petak yang belum ditanam sampai batas waktu ({n}) dihitung gagal di sini.',
    'pl.rankof': '{r} dari {n}, {p}% teratas',
    'pl.relscore': 'skor relatif, pakai peringkat',
    'pl.doy': 'hari dalam tahun', 'pl.cumfields': 'jumlah petak kumulatif', 'pl.meanndvi': 'NDVI rata-rata',
    'pl.fpr': 'laju positif palsu',
    'pl.tpr': 'laju positif benar',
    'tab.village': 'Desa', 'tab.pilot': 'Uji coba Indramayu (2023)', 'nav.main': 'Menu utama', 'nav.pilot': 'Bagian uji coba Indramayu', 'ui.data': 'Data',
    'tab.subnote': 'Satu area 11 km yang dikaji petak demi petak, dengan saluran dan tanggal tanam dari radar.',
    'tab.map': 'Peta petak', 'tab.book': 'Tanggal tanam',
    'tab.field': 'Petak', 'tab.area': 'Wilayah',
    'tab.context': 'Kondisi', 'tab.model': 'Model', 'tab.evidence': 'Bukti',

    'mode.risk': 'Prediksi risiko', 'mode.outcome': 'Hasil sebenarnya',
    'mode.position': 'Posisi di saluran', 'mode.height': 'Tinggi di atas saluran',
    'tool.select': 'Pilih wilayah', 'tool.fires': 'Bencana',
    'season.2023': '2023 (El Niño)', 'season.2026': '2026',
    'season.label': 'musim ditampilkan',
    'season.note2026': 'Musim kemarau 2026, jendela hasil belum lengkap saat dinilai. Skor dari versi '
      + 'LightGBM yang dilatih pada 2023. Hanya 7 dari 82 kegagalan bisa diuji, jadi tampilan ini hanya peragaan.',
    'season.note2023': 'Musim kemarau 2023 (El Niño) tempat model dilatih dan diuji.',
    'base.sat': 'Satelit', 'base.street': 'Jalan', 'base.topo': 'Topografi',
    'base.dark': 'Gelap', 'base.none': 'Polos',

    'panel.legend': 'Legenda', 'panel.cumulative': 'Luas tanam kumulatif',
    'panel.field': 'Petak', 'panel.series': 'Deret waktu',
    'panel.areasel': 'Wilayah terpilih', 'panel.areacurves': 'Deret waktu wilayah',
    'panel.water': 'Air dan cuaca', 'panel.air': 'Kualitas udara dan asap',
    'panel.hazard': 'Bahaya', 'panel.disc': 'Kinerja model',
    'panel.feat': 'Pengaruh fitur', 'panel.headtail': 'Tingkat gagal menurut posisi saluran',
    'panel.robust': 'Pemeriksaan dan keterbatasan',
    'btn.clear': 'Hapus', 'cmd.title': 'Perintah',

    'leg.position': 'Posisi di saluran', 'leg.posnote': '0 = hulu, 1 = hilir',
    'leg.risk': 'Prediksi risiko', 'leg.quintile': 'kuintil',
    'leg.lowest': '20% terendah', 'leg.fifths': 'per seperlima petak',
    'sb.studyarea': 'Indramayu, musim kemarau {y}',
    'sb.model': 'model', 'sb.modelv': 'uji coba 2023, logistik', 'sb.modelv2026': 'LightGBM dilatih pada 2023, peragaan', 'sb.modeltip': 'Kajian ini memakai model uji coba 2023 (regresi logistik, 6 masukan, area 11 km ini). Peta Jawa memakai model LightGBM seluruh Jawa dari makalah.',
    'area.hint': 'Seret kotak di peta untuk memilih wilayah', 'area.cancel': 'Batal (Esc)',
    'map.tilefail': 'Gambar peta dasar tidak termuat, jadi peta polos ditampilkan. Titik petak tidak terpengaruh.',
    'src.areamean': 'Rata-rata petak yang dipilih', 'src.oof': 'Prediksi di luar lipatan (out-of-fold)',
    'model.valnote': 'Prediksi di luar lipatan dari 33 blok ruang berukuran 2000 m yang dikelompokkan menjadi 5 lipatan. Fitur bertanggal sampai 31 Agustus 2023, kecuali tanggal tanam radar yang dipastikan dengan citra sampai 60 hari sesudahnya. Jendela hasil (mulai 1 Juli) tumpang tindih dengan batas data selama 61 hari, dan 74% petak gagal sudah mencapai puncak NDVI pada 31 Agustus, jadi ini sebagian adalah konfirmasi, bukan hanya peringatan dini. Selang kepercayaan memakai bootstrap persentil 1000 sampel atas petak. Ada dua uji permutasi. Nilai p per model mengacak label terhadap prediksi uji yang tetap (1000 acakan), untuk menguji urutan. Untuk model terbaik ada uji yang lebih ketat, yaitu seluruh validasi silang dilatih ulang pada setiap label yang diacak, sehingga nilai p memperhitungkan seluruh prosedur pelatihan, termasuk kemampuan model mencocokkan derau.',
    'leg.highest': '20% tertinggi', 'leg.norisk': 'tanpa prediksi',
    'leg.outcome': 'Hasil sebenarnya', 'leg.healthy': 'sehat', 'leg.failed': 'puso',
    'leg.never': 'tidak pernah ditanam', 'leg.nolabel': 'tanpa label',
    'leg.height': 'Tinggi terhadap saluran', 'leg.above': 'di atas saluran',
    'leg.below': 'di bawah saluran', 'leg.nopos': 'tanpa posisi',
    'leg.supply': 'saluran pembawa',
    'leg.drain': 'saluran pembuang',
    'leg.shown': 'ditampilkan', 'leg.supplykm': 'km saluran irigasi',
    'leg.drainkm': 'km saluran pembuang', 'leg.onnet': 'di jaringan',
    'leg.poselev': 'r posisi dan elevasi',
    'leg.headnote': 'Lingkaran menandai hulu jaringan irigasi, yaitu titik tertinggi pada saluran yang terpetakan. Saluran pembuang digambar putus-putus dan tidak termasuk jalur aliran. Ukuran titik membesar sesuai risiko.',

    'fld.none': 'Belum ada petak dipilih',
    'fld.nonehelp': 'Klik petak di peta, atau tekan / untuk ID petak',
    'fld.id': 'nomor petak', 'fld.lon': 'bujur', 'fld.lat': 'lintang',
    'fld.pos': 'posisi di saluran', 'fld.dist': 'jarak ke saluran', 'fld.elev': 'elevasi',
    'fld.hac': 'tinggi terhadap saluran', 'fld.plant23': 'tanam 2023',
    'fld.plant22': 'tanam 2022', 'fld.pk22': 'puncak NDVI 2022',
    'fld.pk23': 'puncak NDVI 2023', 'fld.ratio': 'rasio NDVI', 'fld.outcome': 'hasil',
    'fld.risk': 'prediksi risiko', 'fld.upstream': 'petak hulu yang tanam lebih dulu',
    'fld.reasons': 'Faktor utama', 'fld.noreasons': 'Belum tersedia sebelum model dilatih.',

    'area.none': 'Belum ada wilayah dipilih',
    'area.nonehelp': 'Seret kotak dengan Pilih wilayah di peta petak',
    'area.fields': 'petak contoh', 'area.labelled': 'berlabel',
    'area.failed': 'puso', 'area.rate': 'tingkat gagal',
    'area.never': 'tidak tertanam', 'area.meanrisk': 'rata-rata prediksi risiko',
    'area.maxrisk': 'petak paling berisiko', 'area.pos': 'posisi di saluran',
    'area.elev': 'elevasi', 'area.hac': 'tinggi terhadap saluran',
    'area.dist': 'jarak ke saluran', 'area.plant': 'tanggal tanam',
    'area.size': 'ukuran pilihan',
    'area.empty': 'Tidak ada petak contoh di dalam kotak ini. Jarak antar titik contoh '
      + 'minimal 100 m, jadi kotak yang lebih kecil dari sekitar satu hektar bisa saja '
      + 'kosong. Seret kotak yang lebih besar.',
    'area.dens': 'Kerapatan contoh adalah satu titik per',
    'area.note': 'Semua angka diukur pada petak contoh di dalam kotak. Tidak ada interpolasi.',

    'ctx.scope': 'Hanya konteks. Data ini bukan masukan model. Model memakai fitur satelit dan medan.',
    'ctx.rain14': 'curah hujan, 14 hari terakhir',
    'ctx.et14': 'kebutuhan air tanaman, 14 hari terakhir',
    'ctx.bal': 'curah hujan dikurangi kebutuhan tanaman', 'ctx.balnote': 'Curah hujan dikurangi kebutuhan air tanaman '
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
    'ctx.stale': 'Data ini sudah lebih dari enam jam. Ini potret saat data halaman dibuat, bukan aliran langsung.',
    'ctx.snapshot': 'Rekaman sesaat ketika data halaman dibuat, bukan aliran langsung.',

    'ev.alllabelled': 'Semua petak berlabel. Petak yang tidak tertanam sampai batas data '
      + 'dihitung sebagai gagal di sini.', 'ev.transonly': 'Hanya petak yang tertanam',
    'ev.transonlynote': 'populasi yang dipakai melatih model',
    'ev.timing': 'Waktu tanam', 'ev.timingnote': 'bersifat pengamatan, bukan sebab akibat',
    'ev.sens': 'Kepekaan label', 'ev.sensnote': 'ambang kegagalan diubah-ubah',
    'ev.val': 'Pemeriksaan label', 'ev.valnote': 'pemeriksaan manual citra Sentinel-2',
    'ev.checked': 'titik diperiksa', 'ev.agree': 'kesesuaian',
    'ev.nolookahead': 'Pemeriksaan kebocoran data', 'ev.limits': 'Keterbatasan',
    'tbl.group': 'kelompok', 'tbl.n': 'n', 'tbl.failed': 'puso', 'tbl.rate': 'tingkat',
    'tbl.ci': 'SK 95%, bootstrap petak', 'tbl.model': 'model', 'tbl.kind': 'jenis',
    'tbl.feature': 'fitur', 'tbl.removed': 'fitur dihapus', 'tbl.change': 'perubahan',
    'tbl.ratio': 'rasio', 'tbl.nfailed': 'jumlah puso',
    'cmd.help': 'ID petak, atau head, middle, tail, failed, healthy, clear',
    'cmd.ph': 'ID petak, atau head / middle / tail / failed / healthy / clear',
    'foot.keys': 'Tombol 1 sampai 8 membuka menu.',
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
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.getAttribute('data-i18n-title'));
  });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    el.setAttribute('aria-label', el.placeholder);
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
