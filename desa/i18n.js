/* TailGuard Desa: words. Bahasa Indonesia first, English second.
 * Every visible sentence lives here so the two languages stay in step. */
(function () {
  'use strict';
  const D = {
    id: {
      'boot': 'Memuat data…',
      'nav.home': 'Beranda', 'nav.desa': 'Desa', 'nav.field': 'Lahan', 'nav.check': 'Cek lapangan', 'nav.about': 'Metode',
      'home.h': 'Sawah mana yang perlu dikunjungi dulu saat kemarau? (Diputar ulang untuk kemarau 2023)',
      'home.p': 'TailGuard membaca radar dan citra satelit Sentinel untuk setiap petak contoh: kapan ditanam, apakah gagal pada El Niño 2023, dan seberapa jauh dari air irigasi. Pilih desa untuk melihat daftar kunjungan untuk PPL.',
      'home.search': 'Cari desa, kecamatan atau kabupaten',
      'home.ph': 'mis. Sukamulya, Tukdana',
      'home.withdata': 'Desa dengan data satelit', 'home.nodata': 'belum ada data',
      'home.fields': 'petak', 'home.failed': 'gagal/tak tanam 2023',
      'home.note': 'Data petak saat ini mencakup {n} desa di Indramayu dan Majalengka (kotak kajian 11 × 11 km). Desa lain bisa dicari, tetapi belum dihitung.',
      'oni.h': 'Status El Niño (ONI, NOAA)', 'oni.none': 'Data El Niño (ONI) belum dimuat. Coba lagi nanti.',
      'oni.el': 'El Niño', 'oni.la': 'La Niña', 'oni.neu': 'Netral',
      'oni.elx': 'Saat El Niño, musim kemarau biasanya lebih panjang dan kering. Aktifkan daftar kunjungan TailGuard sebelum musim gadu.',
      'oni.lax': 'Saat La Niña, hujan biasanya lebih banyak. Risiko kekeringan rendah, waspadai banjir.',
      'oni.neux': 'Kondisi normal. Pantau perkembangan setiap bulan.',
      'sub.visit': 'Kunjungi dulu', 'sub.plant': 'Kemajuan tanam', 'sub.wx': 'Cuaca BMKG', 'sub.share': 'Bagikan',
      'd.fields': 'petak contoh', 'd.modelled': 'dinilai model', 'd.failed': 'gagal/tak tanam 2023',
      'leg.risk': 'Risiko gagal (model 2023)', 'leg.hi': 'tinggi', 'leg.lo': 'rendah', 'leg.na': 'tidak dinilai',
      'leg.fail': 'gagal 2023 (satelit)', 'leg.check': 'sudah dicek lapangan',
      'v.intro': 'Urutan kunjungan menurut model TailGuard (musim gadu, El Niño 2023). Paling atas = paling berisiko. Alasan ditulis dari data satelit dan peta saluran.',
      'v.rank': 'Peringkat', 'v.risk': 'risiko', 'v.out': 'hasil 2023',
      'v.more': 'Tampilkan semua ({n})', 'v.none': 'Tidak ada petak di desa ini yang dinilai model (di luar jaringan saluran utama atau tanpa tanggal tanam). Lihat tab Kemajuan tanam.',
      'v.unmod': '{n} petak lain tidak dinilai model karena di luar jaringan saluran utama atau tanpa tanggal tanam.',
      'v.caveat': 'Catatan jujur: di kotak kajian, model yang hanya diberi koordinat (AUC 0,931) dan urutan menurut ketinggian tanah tanpa model (0,925) memprediksi sedikit lebih baik dari model (0,915). Nilai tambah model hanya alasannya yang bisa dijelaskan. Pola ini belum terbukti di wilayah lain, jadi jangan dipakai di desa lain tanpa cek lapangan.',
      'out.healthy': 'panen', 'out.failed': 'gagal', 'out.never_planted': 'tidak tanam', 'out.null': 'tidak diketahui',
      'p.gadu': 'Musim gadu 2026 (kemarau)', 'p.rendeng': 'Musim rendeng 2026/27 (hujan, sekarang)',
      'p.planted': 'sudah tanam', 'p.notyet': 'belum terlihat tanam', 'p.unclear': 'belum jelas',
      'p.share': '{a} dari {b} petak terdeteksi tanam',
      'p.median': 'Tanggal tanam tengah: {d}',
      'p.norend': 'Kemajuan tanam musim rendeng sekarang belum tersedia.',
      'p.belum': 'Belum terlihat tanam (cek ke lapangan)',
      'p.how': 'Cara kerja: saat sawah digenangi untuk tanam pindah, permukaan air yang licin memantulkan radar menjauh, sehingga sinyal VH Sentinel-1 turun tajam lalu naik lagi saat padi tumbuh. Titik terendah itu kami pakai sebagai perkiraan tanggal tanam (belum dicocokkan dengan tanggal dari petani). Radar menembus awan.',
      'p.src': 'Sentinel-1 RTC (ESA Copernicus), data sampai {d}',
      'w.none': 'Prakiraan BMKG untuk desa ini belum dimuat. Data diperbarui dua kali sehari; coba lagi nanti.',
      'w.src': 'Sumber: BMKG (Badan Meteorologi, Klimatologi, dan Geofisika)',
      'w.fetched': 'diambil {d}', 'w.rain': 'hujan', 'w.dry3': 'Tidak ada hujan berarti dalam 3 hari: prioritaskan air/pompa untuk petak teratas di daftar kunjungan.',
      'w.wet': 'Hujan diperkirakan turun dalam 3 hari ke depan.',
      'w.stale': 'Data ini lebih dari 24 jam. Perbarui sebelum dipakai.',
      's.intro': 'Pesan singkat untuk grup PPL, P3A atau kelompok tani, berisi petak yang perlu dicek dulu. Tidak perlu internet untuk membuatnya.',
      's.n': 'Jumlah petak', 's.wa': 'Buka di WhatsApp', 's.copy': 'Salin teks', 's.copied': 'Tersalin', 's.print': 'Cetak peta lapangan',
      's.msg.h': 'TailGuard Desa: {desa}, Kec. {kec}',
      's.msg.p': 'Petak yang disarankan dicek dulu (risiko gagal tertinggi saat kemarau):',
      's.msg.wx': 'Cuaca BMKG 3 hari: {w}',
      's.msg.f': 'Dari data satelit Sentinel. Mohon dicek di lapangan, bukan keputusan akhir.',
      'f.none': 'Pilih petak di peta atau di daftar kunjungan.',
      'f.h': 'Petak {id}', 'f.desa': 'Desa {d}', 'f.facts': 'Data petak', 'f.why': 'Kenapa berisiko',
      'f.pos': 'posisi di saluran', 'f.head': 'hulu', 'f.tail': 'hilir', 'f.hac': 'tinggi dari saluran', 'f.dcan': 'jarak ke saluran',
      'f.elev': 'ketinggian tanah', 'f.p23': 'tanam 2023', 'f.p22': 'tanam 2022', 'f.p26': 'tanam gadu 2026', 'f.o23': 'hasil gadu 2023',
      'f.ratio': 'hijau 2023 dibanding 2022', 'f.risk': 'risiko model 2023', 'f.rank': 'peringkat',
      'f.chart1': 'Radar Sentinel-1 VH (dB): turun tajam = sawah digenangi untuk tanam',
      'f.chart2': 'Kehijauan Sentinel-2 NDVI: puncak = padi paling hijau',
      'f.y22': '2022 (normal)', 'f.y23': '2023 (El Niño)', 'f.y26': '2026',
      'f.check': 'Catat cek lapangan untuk petak ini', 'f.checked': 'Sudah dicek: {n} catatan',
      'f.nav': 'Arahkan ke petak (Google Maps)', 'f.noseries': 'Kurva satelit untuk desa ini belum diunduh. Buka sekali saat ada internet.',
      'f.mo': ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
      'chk.h': 'Cek lapangan',
      'chk.p': 'Catat apa yang dikatakan petani atau P3A tentang sawah ini. Data tersimpan di HP ini saja sampai Anda mengekspornya. Jangan catat nama atau NIK.',
      'chk.new': '+ Catatan baru di lokasi saya', 'chk.csv': 'Ekspor CSV', 'chk.geo': 'Ekspor GeoJSON', 'chk.imp': 'Impor CSV',
      'chk.empty': 'Belum ada catatan.', 'chk.count': '{n} catatan tersimpan di HP ini',
      'chk.for': 'Petak', 'chk.gps': 'Ambil GPS', 'chk.gpsok': 'GPS: ±{m} m', 'chk.gpsno': 'GPS tidak tersedia. Catatan tetap memakai koordinat petak.',
      'chk.now': 'Kondisi sekarang', 'chk.g23': 'Musim kemarau 2023 (El Niño, "kemarau panjang")', 'chk.water': 'Sumber air',
      'chk.gol': 'Golongan air (jika tahu)', 'chk.conf': 'Seberapa yakin', 'chk.how': 'Cara mencatat', 'chk.note': 'Catatan (tanpa nama)',
      'chk.photo': 'Foto sawah (tanpa wajah). Foto tetap di HP ini dan tidak ikut diekspor.', 'chk.who': 'Pencatat (inisial)', 'chk.save': 'Simpan', 'chk.cancel': 'Batal', 'chk.del': 'Hapus',
      'chk.saved': 'Tersimpan', 'chk.delq': 'Ketuk lagi untuk menghapus',
      'opt.tanam': 'Sudah tanam', 'opt.belum_tanam': 'Belum tanam', 'opt.bera': 'Bera (dibiarkan)', 'opt.palawija': 'Palawija', 'opt.lainnya': 'Lainnya',
      'opt.panen_normal': 'Panen normal', 'opt.puso': 'Puso / gagal panen', 'opt.tidak_tanam': 'Tidak tanam', 'opt.tidak_tahu': 'Tidak tahu',
      'opt.irigasi': 'Irigasi (saluran)', 'opt.pompa': 'Pompa', 'opt.sumur': 'Sumur', 'opt.tadah_hujan': 'Tadah hujan', 'opt.campuran': 'Campuran',
      'opt.tinggi': 'Yakin', 'opt.sedang': 'Agak yakin', 'opt.rendah': 'Kurang yakin',
      'opt.dikunjungi': 'Dikunjungi langsung', 'opt.peta_kelompok': 'Ditandai di peta bersama kelompok', 'opt.telepon': 'Lewat telepon/WA',
      'v.hit': 'Cek dengan kejadian 2023: {a} dari {b} petak teratas di desa ini memang gagal atau tidak tanam.',
      's.printh': 'Daftar kunjungan PPL (bukan lembar cek buta)',
      'cred.live': ' Cuaca: BMKG. ONI: NOAA CPC.',
      'res.h': 'Pelajaran dari kemarau 2023 (El Niño)',
      'res.p': 'Jika PPL hanya sempat mengunjungi 1 dari 5 sawah (185 dari 925 petak), berapa dari 33 sawah yang gagal akan ditemukan?',
      'res.tail': 'Mulai dari hilir saluran (hipotesis awal kami)', 'res.rand': 'Acak', 'res.elev': 'Mulai dari tanah tertinggi',
      'res.head': 'Mulai dari hulu saluran', 'res.tg': 'TailGuard (model + alasan per petak)',
      'res.note': 'Kegagalan 2023 justru ada di tanah tinggi dekat hulu, bukan di hilir. Di sini aturan sederhana "mulai dari hulu" sama baiknya dengan TailGuard; TailGuard menambahkan alasan per petak. Pola ini belum terbukti di wilayah lain.',
      'home.nores': 'Tidak ada desa yang cocok dengan pencarian ini.',
      'd.nodata': 'Desa ini belum punya data petak satelit. Saat ini baru kotak kajian di perbatasan Indramayu dan Majalengka yang sudah dihitung.',
      'v.prio': 'prioritas', 'v.tier1': 'tinggi', 'v.tier2': 'sedang', 'v.tier3': 'rendah', 'v.of': 'peringkat {r} dari {n}',
      'm.h': 'Cek lapangan dibanding satelit', 'm.yes': 'cocok', 'm.no': 'tidak cocok', 'm.na': 'tidak bisa dibandingkan',
      'm.farmer': 'Petani/P3A', 'm.sat': 'Satelit',
      'm.tally': 'Cocok dengan label satelit (bermasalah vs panen): {a} dari {b} catatan yang bisa dibandingkan.',
      'a.h': 'Metode dan kejujuran data',
      'cred': 'Berisi data Copernicus Sentinel yang diolah (ESA). Saluran © kontributor OpenStreetMap (ODbL). Batas desa: cahyadsn/wilayah_boundaries (MIT). Peta dasar: Esri.',
      'net.off': 'Offline: memakai data tersimpan',
      'back': '← Kembali'
    },
    en: {
      'boot': 'Loading data…',
      'nav.home': 'Home', 'nav.desa': 'Village', 'nav.field': 'Field', 'nav.check': 'Field check', 'nav.about': 'Method',
      'home.h': 'Which rice fields should be visited first in a drought? (Shown as a replay of the 2023 dry season)',
      'home.p': 'TailGuard reads Sentinel radar and optical imagery for every sample field: when it was planted, whether it failed in the 2023 El Niño, and how far it is from irrigation water. Pick a village to get a visit list for the extension worker (PPL).',
      'home.search': 'Search village, sub-district or district',
      'home.ph': 'e.g. Sukamulya, Tukdana',
      'home.withdata': 'Villages with satellite data', 'home.nodata': 'no data yet',
      'home.fields': 'fields', 'home.failed': 'failed/unplanted 2023',
      'home.note': 'Field data currently covers {n} villages in Indramayu and Majalengka (an 11 × 11 km study box). Other villages can be searched but are not computed yet.',
      'oni.h': 'El Niño status (ONI, NOAA)', 'oni.none': 'El Niño data (ONI) is not loaded yet. Please check back later.',
      'oni.el': 'El Niño', 'oni.la': 'La Niña', 'oni.neu': 'Neutral',
      'oni.elx': 'In El Niño years the dry season is usually longer and drier. Turn on the TailGuard visit list before the dry-season crop.',
      'oni.lax': 'In La Niña years rain is usually above normal. Low drought risk; watch for floods.',
      'oni.neux': 'Normal conditions. Check again each month.',
      'sub.visit': 'Visit first', 'sub.plant': 'Planting progress', 'sub.wx': 'BMKG weather', 'sub.share': 'Share',
      'd.fields': 'sample fields', 'd.modelled': 'scored by model', 'd.failed': 'failed/unplanted 2023',
      'leg.risk': 'Failure risk (2023 model)', 'leg.hi': 'high', 'leg.lo': 'low', 'leg.na': 'not scored',
      'leg.fail': 'failed 2023 (satellite)', 'leg.check': 'field-checked',
      'v.intro': 'Visit order from the TailGuard model (dry season, 2023 El Niño). Top = highest risk. Reasons come from satellite data and the canal map.',
      'v.rank': 'Rank', 'v.risk': 'risk', 'v.out': '2023 outcome',
      'v.more': 'Show all ({n})', 'v.none': 'No field in this village is scored by the model (off the main canal network or no planting date). See Planting progress.',
      'v.unmod': '{n} other fields are not scored because they are off the main canal network or have no planting date.',
      'v.caveat': 'Honest note: in the study box, a model given only coordinates (AUC 0.931) and sorting by ground height with no model (0.925) predict slightly better than the model (0.915). Its only added value is reasons that can be explained. This pattern has not yet been shown elsewhere, so do not use it in other villages without field checks.',
      'out.healthy': 'harvested', 'out.failed': 'failed', 'out.never_planted': 'not planted', 'out.null': 'unknown',
      'p.gadu': 'Dry season 2026 (gadu)', 'p.rendeng': 'Wet season 2026/27 (rendeng, now)',
      'p.planted': 'planted', 'p.notyet': 'no planting seen yet', 'p.unclear': 'unclear',
      'p.share': '{a} of {b} fields detected as planted',
      'p.median': 'Median planting date: {d}',
      'p.norend': 'Planting progress for the current wet season is not available yet.',
      'p.belum': 'No planting seen yet (check in the field)',
      'p.how': 'How it works: when a paddy is flooded for transplanting, the smooth water reflects radar away, so Sentinel-1 VH drops sharply, then rises as rice grows. We use that minimum as the estimated planting date (not yet checked against dates from farmers). Radar sees through cloud.',
      'p.src': 'Sentinel-1 RTC (ESA Copernicus), data to {d}',
      'w.none': 'The BMKG forecast for this village is not loaded yet. It updates twice a day; please check back later.',
      'w.src': 'Source: BMKG (Indonesian Agency for Meteorology, Climatology and Geophysics)',
      'w.fetched': 'fetched {d}', 'w.rain': 'rain', 'w.dry3': 'No meaningful rain in 3 days: prioritise water/pumps for the top fields on the visit list.',
      'w.wet': 'Rain is expected in the next 3 days.',
      'w.stale': 'This data is over 24 hours old. Refresh before use.',
      's.intro': 'A short message for the PPL or P3A leader listing the fields to check first. The text can be made and copied without internet; sending by WhatsApp needs a signal.',
      's.n': 'Number of fields', 's.wa': 'Open in WhatsApp', 's.copy': 'Copy text', 's.copied': 'Copied', 's.print': 'Print field map',
      's.msg.h': 'TailGuard Desa: {desa}, Kec. {kec}',
      's.msg.p': 'Fields suggested for checking first (highest dry-season failure risk):',
      's.msg.wx': 'BMKG 3-day weather: {w}',
      's.msg.f': 'From Sentinel satellite data. Please check in the field; this is not a final decision.',
      'f.none': 'Pick a field on the map or in the visit list.',
      'f.h': 'Field {id}', 'f.desa': 'Village {d}', 'f.facts': 'Field data', 'f.why': 'Why it is at risk',
      'f.pos': 'position on canal', 'f.head': 'head', 'f.tail': 'tail', 'f.hac': 'height above canal', 'f.dcan': 'distance to canal',
      'f.elev': 'ground elevation', 'f.p23': 'planted 2023', 'f.p22': 'planted 2022', 'f.p26': 'planted dry season 2026', 'f.o23': '2023 dry-season outcome',
      'f.ratio': '2023 greenness vs 2022', 'f.risk': '2023 model risk', 'f.rank': 'rank',
      'f.chart1': 'Sentinel-1 VH radar (dB): sharp drop = field flooded for planting',
      'f.chart2': 'Sentinel-2 NDVI greenness: peak = rice at its greenest',
      'f.y22': '2022 (normal)', 'f.y23': '2023 (El Niño)', 'f.y26': '2026',
      'f.check': 'Record a field check for this field', 'f.checked': 'Checked: {n} records',
      'f.nav': 'Navigate to field (Google Maps)', 'f.noseries': 'Satellite curves for this village are not downloaded yet. Open it once while online.',
      'f.mo': ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
      'chk.h': 'Field check',
      'chk.p': 'Record what the farmer or water-user group says about this field. Records stay on this phone until you export them. Do not record names or ID numbers.',
      'chk.new': '+ New record at my location', 'chk.csv': 'Export CSV', 'chk.geo': 'Export GeoJSON', 'chk.imp': 'Import CSV',
      'chk.empty': 'No records yet.', 'chk.count': '{n} records saved on this phone',
      'chk.for': 'Field', 'chk.gps': 'Get GPS', 'chk.gpsok': 'GPS: ±{m} m', 'chk.gpsno': 'GPS not available. The record keeps the field coordinates.',
      'chk.now': 'Condition now', 'chk.g23': 'Dry season 2023 (El Niño, "long dry season")', 'chk.water': 'Water source',
      'chk.gol': 'Water rotation group (golongan) if known', 'chk.conf': 'How sure', 'chk.how': 'How recorded', 'chk.note': 'Note (no names)',
      'chk.photo': 'Photo of the field (no faces). Photos stay on this phone and are not exported.', 'chk.who': 'Recorder (initials)', 'chk.save': 'Save', 'chk.cancel': 'Cancel', 'chk.del': 'Delete',
      'chk.saved': 'Saved', 'chk.delq': 'Tap again to delete',
      'opt.tanam': 'Planted', 'opt.belum_tanam': 'Not planted yet', 'opt.bera': 'Fallow', 'opt.palawija': 'Other crop', 'opt.lainnya': 'Other',
      'opt.panen_normal': 'Normal harvest', 'opt.puso': 'Crop failure (puso)', 'opt.tidak_tanam': 'Not planted', 'opt.tidak_tahu': "Don't know",
      'opt.irigasi': 'Irrigation canal', 'opt.pompa': 'Pump', 'opt.sumur': 'Well', 'opt.tadah_hujan': 'Rain-fed', 'opt.campuran': 'Mixed',
      'opt.tinggi': 'Sure', 'opt.sedang': 'Fairly sure', 'opt.rendah': 'Not sure',
      'opt.dikunjungi': 'Visited in person', 'opt.peta_kelompok': 'Marked on a map with a group', 'opt.telepon': 'By phone/WhatsApp',
      'v.hit': 'Checked against 2023: {a} of the top {b} fields in this village did fail or go unplanted.',
      's.printh': 'Visit list for the extension officer (not a blind check sheet)',
      'cred.live': ' Weather: BMKG. ONI: NOAA CPC.',
      'res.h': 'What the 2023 drought taught us',
      'res.p': 'If an extension officer can only visit 1 in 5 fields (185 of 925), how many of the 33 failed fields would they find?',
      'res.tail': 'Start at the canal tail (our starting hypothesis)', 'res.rand': 'Random', 'res.elev': 'Start with the highest ground',
      'res.head': 'Start at the canal head', 'res.tg': 'TailGuard (model + a reason for each field)',
      'res.note': 'The 2023 failures were on high ground near the canal head, not at the tail. Here the simple "start at the head" rule does as well as TailGuard; TailGuard adds a reason for each field. This pattern has not been shown to hold in other areas.',
      'home.nores': 'No village matches this search.',
      'd.nodata': 'This village has no satellite field data yet. Only the study box on the Indramayu-Majalengka border has been computed so far.',
      'v.prio': 'priority', 'v.tier1': 'high', 'v.tier2': 'medium', 'v.tier3': 'low', 'v.of': 'rank {r} of {n}',
      'm.h': 'Field check vs satellite', 'm.yes': 'match', 'm.no': 'no match', 'm.na': 'cannot compare',
      'm.farmer': 'Farmer/P3A', 'm.sat': 'Satellite',
      'm.tally': 'Matches the satellite label (problem vs harvested): {a} of {b} comparable records.',
      'a.h': 'Method and data honesty',
      'cred': 'Contains modified Copernicus Sentinel data (ESA). Canals © OpenStreetMap contributors (ODbL). Village boundaries: cahyadsn/wilayah_boundaries (MIT). Basemap: Esri.',
      'net.off': 'Offline: using saved data',
      'back': '← Back'
    }
  };

  let lang = 'id';
  try { lang = localStorage.getItem('tgd-lang') || 'id'; } catch (e) { /* private mode */ }

  function t(k, vars) {
    let s = (D[lang] && D[lang][k] !== undefined) ? D[lang][k] : (D.id[k] !== undefined ? D.id[k] : k);
    if (typeof s === 'string' && vars) s = s.replace(/\{(\w+)\}/g, (m, v) => (vars[v] !== undefined ? vars[v] : m));
    return s;
  }

  /* The model's reasons are stored in English. Turn them into plain Bahasa
   * without changing any number. Unknown patterns are shown as they are. */
  const RX = [
    [/^Sits (\d+)% of the way down the canal network from the head \((raises|lowers) risk\)$/,
      (m) => `${+m[1] <= 33 ? 'Dekat hulu saluran' : (+m[1] <= 66 ? 'Di bagian tengah saluran' : 'Dekat hilir saluran')} (${m[1]}% dari hulu ke hilir)`],
    [/^Sits ([\d.]+) m below its nearest supply canal(?:, so gravity can reach it| \(estimated from a 30 m elevation map\)) \((raises|lowers) risk\)$/,
      (m) => `Tanahnya sekitar ${m[1].replace('.', ',')} m lebih rendah dari saluran terdekat (perkiraan peta ketinggian 30 m)`],
    [/^Sits ([\d.]+) m above its nearest supply canal(?:, so gravity cannot reach it| \(estimated from a 30 m elevation map\)) \((raises|lowers) risk\)$/,
      (m) => `Tanahnya sekitar ${m[1].replace('.', ',')} m lebih tinggi dari saluran terdekat (perkiraan peta ketinggian 30 m)`],
    [/^([\d,]+) m from the nearest mapped canal \((raises|lowers) risk\)$/,
      (m) => `${m[1].replace(',', '.')} m dari saluran terdekat`],
    [/^Ground elevation ([\d.]+) m \((raises|lowers) risk\)$/,
      (m) => `Ketinggian tanah ${m[1].replace('.', ',')} m`],
    [/^(\d+)% of upstream fields transplanted at least (\d+) days earlier \((raises|lowers) risk\)$/,
      (m) => `${m[1]}% sawah di hulu tanam minimal ${m[2]} hari lebih dulu`],
    [/^Transplanted on (\d+) (\w+) \(day (\d+)\) \((raises|lowers) risk\)$/,
      (m) => `Tanam ${m[1]} ${({ Jun: 'Juni', Jul: 'Juli', Aug: 'Agustus' })[m[2]] || m[2]} 2023`]
  ];
  function reason(s) {
    const up = /\(raises risk\)$/.test(s);
    if (lang === 'en') {
      const e = s.replace(/ \((raises|lowers) risk\)$/, '').replace(/, so gravity (can|cannot) reach it$/, ' (estimated from a 30 m elevation map)');
      const pm = e.match(/^Sits (\d+)% of the way down the canal network from the head$/);
      return { text: pm ? `${+pm[1] <= 33 ? 'Near the canal head' : (+pm[1] <= 66 ? 'In the middle of the canal network' : 'Near the canal tail')} (${pm[1]}% of the way from head to tail)` : e, up };
    }
    for (const [rx, f] of RX) { const m = s.match(rx); if (m) return { text: f(m), up }; }
    return { text: s, up };
  }

  function setLang(l) {
    lang = l;
    try { localStorage.setItem('tgd-lang', l); } catch (e) { /* ignore */ }
    document.documentElement.lang = l;
    document.querySelectorAll('[data-i]').forEach((el) => { el.textContent = t(el.dataset.i); });
    document.querySelectorAll('[data-iph]').forEach((el) => { el.placeholder = t(el.dataset.iph); });
  }

  window.I18N = { t, reason, setLang, get lang() { return lang; } };
})();
