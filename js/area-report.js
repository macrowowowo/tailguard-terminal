/* TailGuard, selected area report.
 *
 * One screen that turns a box dragged on the map into a complete farm report
 * for that exact piece of land, however small it is.
 *
 * Every number here comes from one of three places and nowhere else.
 *   1. The box itself, which gives size and centre coordinates.
 *   2. window.Agro, which fetches live soil, terrain, weather and water for
 *      those coordinates, and which publishes crop requirements.
 *   3. The sampled fields of the TailGuard study, passed in as ctx.fields.
 * If a value is not in one of those, a dash is rendered with a tooltip saying
 * why. Nothing is invented and nothing is interpolated.
 *
 * window.Agro is built by another module and may be absent or partly broken.
 * Every read of it goes through a tolerant accessor, and every section can say
 * what it could not get.
 *
 * Public surface
 *   window.AreaReport.render(container, ctx)
 *   window.AreaReport.setCrop(cropId)
 *   window.AreaReport.getState()
 * with ctx = {bbox, fields, centre, hasModel, hasLabels}.
 */
(function () {
  'use strict';

  /* ===================================================================
     1. TEXT
     Own dictionary, English and Indonesian, kept in this module so that
     web/i18n.js is untouched. Plain words only. A farmer or an irrigation
     officer has to be able to read every line.
     =================================================================== */
  const DICT = {
    en: {
      /* shared */
      'loading': 'loading live data for this exact spot',
      's1.elevsrc': 'height from', 's1.fields': 'fields in the box',
      'loading.body': 'Reading soil, ground height, rainfall and sunshine for the centre of '
        + 'your box. This takes a few seconds the first time.',
      'err.tag': 'could not load the live data',
      'err.body': 'The live data could not be fetched for this spot. What failed is written '
        + 'below. Everything that comes from the box itself and from our satellite study is '
        + 'still shown.',
      'err.empty': 'the live data module answered with nothing',
      'noagro.tag': 'live data module missing',
      'noagro.body': 'The live data module did not load, so soil, weather, water and sunshine '
        + 'cannot be shown. The size of your box and our satellite study are still shown '
        + 'below. Reload the page to try again.',
      'retry': 'Try again',
      'nochart': 'The chart library did not load, so this chart cannot be drawn. The numbers '
        + 'above it are unaffected.',
      'nodata': 'not sent by the live data module',
      'srcbox': 'the box you drew',
      'srclive': 'live, for your coordinates',
      'srcstudy': 'tailguard satellite study',
      'unitunknown': 'the data source did not say what unit this number is in',
      'years': 'years',
      'year': 'year',
      'days': 'days',
      'day': 'day',
      'mm': 'mm',
      'usual': 'usual',
      'thisyear': 'this year',
      'copy': 'Copy',
      'copied': 'Copied',

      /* section 1 */
      's1.title': 'Where this is',
      's1.size': 'land size',
      's1.box': 'box you drew',
      's1.centre': 'centre point',
      's1.elev': 'height above the sea',
      's1.slope': 'slope across the box',
      's1.range': 'height range inside the box',
      's1.slopewhy': 'Slope needs more than one ground height inside the box. The live data '
        + 'module returned a single height, so the slope cannot be worked out.',
      's1.slopesmall': 'Your box is less than 100 m across. Ground height is sampled about '
        + 'every 30 m, so a slope worked out across a box this small would be noise rather '
        + 'than a measurement. The height range above is still a real reading.',
      's1.slopenote': 'The slope is the height range inside the box divided by the width of '
        + 'the box. It is rough. It tells you whether water will sit or run off.',
      's1.lowland': 'This is lowland.',
      's1.upland': 'This is upland.',
      's1.flat': 'The land is almost flat, so water will sit where you put it.',
      's1.gentle': 'The land leans a little, so water will drift to the low side.',
      's1.sloping': 'The land slopes, so water runs off and bunds have to hold it back.',
      's1.steep': 'The land is steep. Flooded rice needs terraces here.',
      's1.sentence1': 'You picked a piece of land of',
      's1.sentence2': 'hectares.',
      's1.sentence3': 'Its centre is at',
      's1.hasize': 'hectares',
      's1.small': 'This is smaller than one hectare, so it is a single small plot.',

      /* section 2 */
      's2.title': 'The land',
      's2.texture': 'soil type',
      's2.shares': 'clay / sand / silt',
      's2.clay': 'clay',
      's2.sand': 'sand',
      's2.silt': 'silt',
      's2.ph': 'acid or alkaline, pH',
      's2.soc': 'organic carbon',
      's2.nosoil': 'Soil numbers were not returned for this spot, so the soil type, the pH '
        + 'and the carbon cannot be shown.',
      's2.texwhy': 'The clay, sand and silt shares do not add up to one hundred percent, so '
        + 'the soil type cannot be named honestly.',
      's2.texmethod': 'The soil type is worked out from the clay, sand and silt shares using '
        + 'the USDA soil texture triangle.',
      's2.phmethod': 'The plain reading of the pH follows the acid and alkaline classes of '
        + 'the USDA soil survey manual.',
      's2.phwhy': 'No pH value was returned for this spot.',
      's2.socwhy': 'No organic carbon value was returned for this spot.',
      's2.m.clayey': 'This soil holds water well, which is what flooded rice wants.',
      's2.m.loamy': 'This soil holds water fairly well and is easy to work.',
      's2.m.sandy': 'This soil lets water through quickly, so a rice field here needs water '
        + 'again and again, or a packed floor.',
      's2.m.silty': 'This soil holds water well but can seal over and crust.',
      's2.m.phgood': 'Rice is comfortable at this pH.',
      's2.m.phacid': 'This is more acid than rice likes best. Lime raises the pH. Flooding '
        + 'also pushes the pH towards the middle on its own.',
      's2.m.phalk': 'This is more alkaline than rice likes best. Zinc and iron can get hard '
        + 'for the plant to take up.',
      's2.m.phplain': 'Rice grows best in soil that is near the middle of the scale, not '
        + 'strongly acid and not strongly alkaline.',
      's2.m.soc': 'Carbon is old plant matter in the soil. More of it holds water, feeds the '
        + 'crop and means less fertiliser is wasted.',

      /* section 3 */
      's3.title': 'Weather and water',
      's3.past': 'Past',
      's3.now': 'Now',
      's3.next': 'Next',
      's3.pastsub': 'measured rain and temperature, year by year',
      's3.nowsub': 'this year so far',
      's3.nextsub': 'the coming 16 days',
      's3.rainyear': 'rain per year',
      's3.rainmean': 'average rain per year',
      's3.tempmean': 'average temperature',
      's3.yearsused': 'complete years used',
      's3.partial': 'part year, not counted in the average',
      's3.ytd': 'rain this year so far',
      's3.ytdusual': 'usual by this date',
      's3.ytddiff': 'difference from usual',
      's3.last30': 'rain, last 30 days',
      's3.t30': 'average temperature, last 30 days',
      's3.sinceplant': 'rain since your planting date',
      's3.upto': 'measured up to',
      's3.next16': 'rain expected, next 16 days',
      's3.nextmax': 'hottest day expected',
      's3.nextmin': 'coolest night expected',
      's3.wet': 'days with rain over 5 mm',
      's3.bal': 'Water balance',
      's3.balsub': 'rain minus what the crop drinks',
      's3.demand': 'crop demand',
      's3.balnext': 'balance over the next 16 days',
      's3.balnote': 'The crop demand is the published seasonal water need of the chosen crop '
        + 'spread evenly over its growing cycle. It is a simple yardstick, not a measurement '
        + 'of this field. A negative balance is water the irrigation system or the pump has '
        + 'to supply.',
      's3.nopast': 'The rainfall archive was not returned for this spot, so past years '
        + 'cannot be shown.',
      's3.nonow': 'The archive does not reach the present, so this year so far cannot be '
        + 'worked out.',
      's3.nonext': 'The 16 day forecast was not returned for this spot.',
      's3.flood': 'River flow nearby',
      's3.floodnow': 'river flow now',
      's3.floodmax': 'highest river flow in the record',
      's3.floodnote': 'River flow is for the nearest modelled river reach, not for your '
        + 'field. It is a warning sign, not a flood map.',
      'ax.year': 'year',
      'ax.rainyear': 'rain, mm per year',
      'ax.temp': 'temperature, C',
      'ax.month': 'month',
      'ax.rainmonth': 'rain, mm per month',
      'ax.date': 'date',
      'ax.rainday': 'rain, mm per day',
      'ax.balmm': 'running water balance, mm',
      'ax.rad': 'solar energy, MJ per m2 per day',
      'ax.sun': 'sunshine, hours per day',
      'ax.doy': 'day of year',
      'ax.ndvi': 'average NDVI, greenness',
      'ax.fields': 'fields transplanted',

      /* section 4 */
      's4.title': 'Sunlight',
      's4.sub': 'measured sunshine and solar energy',
      's4.rad': 'solar energy per day',
      's4.sun': 'sunshine per day',
      's4.radrange': 'range of solar energy',
      's4.sunrange': 'range of sunshine',
      's4.none': 'Sunshine and solar energy were not returned for this spot.',
      's4.mean': 'Rice fills its grain with sunlight. A bright, dry ripening period usually '
        + 'gives a better harvest than a dull, cloudy one. A long stretch of cloud while the '
        + 'grain is filling is the pattern to watch for.',
      's4.unitsun': 'Sunshine arrives from the data source in seconds per day and is shown '
        + 'here in hours.',
      's4.unitrad': 'Solar energy arrives from the data source in watt hours per square metre '
        + 'and is shown here in megajoules per square metre.',

      /* section 5 */
      's5.title': 'What to grow',
      's5.sub': 'published crop needs against this exact spot',
      's5.crop': 'crop',
      's5.plant': 'planting date',
      's5.area': 'your field size, hectares',
      's5.areanote': 'The size starts as the size of the box you drew. Change it to your real '
        + 'field size.',
      's5.pick': 'Pick a crop',
      's5.nocrops': 'The crop list did not load, so the crop check cannot run.',
      's5.score': 'match with this land',
      's5.limiting': 'what holds it back',
      's5.f.temp': 'Mean temperature', 's5.f.rain': 'Yearly rainfall', 's5.f.ph': 'Soil pH',
      's5.b.good': 'good', 's5.b.marginal': 'marginal', 's5.b.poor': 'poor', 's5.b.unknown': '',
      's5.skipped': '{n} factor(s) left out because the value was not measured here.',
      's2.nosoilshort': 'Soil service (SoilGrids) did not answer for this spot. Soil type and pH are left out of this report.',
      's5.factor': 'what is checked',
      's5.value': 'here',
      's5.need': 'the crop needs',
      's5.verdict': 'verdict',
      's5.note': 'note',
      's5.cal': 'Crop calendar',
      's5.calplant': 'planting',
      's5.calhalf': 'half way through the cycle',
      's5.calharvest': 'harvest, about',
      's5.cycle': 'cycle length',
      's5.fromtoday': 'days from today',
      's5.water': 'Water for one season',
      's5.waterneed': 'water needed, whole season',
      's5.waterm3ha': 'that is, per hectare',
      's5.waterm3': 'for your field size',
      's5.rainsupply': 'rain normally supplies',
      's5.irrsupply': 'so irrigation must supply',
      's5.rainmethod': 'Normal rain for the growing window is the average of the same '
        + 'calendar days in the rainfall archive for this spot.',
      's5.honest': 'This verdict compares published crop requirements with measured '
        + 'conditions at your coordinates. It is not a yield forecast. It cannot see your '
        + 'seed, your fertiliser, your pests or your water turn.',
      's5.v.good': 'This land matches what the crop needs.',
      's5.v.ok': 'This land can grow the crop, with care.',
      's5.v.weak': 'This land is a poor match for the crop.',
      's5.v.bad': 'This land does not match what the crop needs.',
      's5.v.none': 'The crop check could not run for this crop.',
      's5.reqsrc': 'crop requirements from',
      's5.rice': 'What the TailGuard model adds for rice',
      's5.ricenote': 'The sections above are computed live for your coordinates and apply '
        + 'anywhere. The TailGuard failure model is different. It was trained and checked '
        + 'only inside our study area.',
      's5.model': 'model',
      's5.auc': 'how well it separates failed from healthy, AUC',
      's5.cutoff': 'features stop at',
      's5.modelnone': 'The trained model has not been loaded, so nothing can be added for '
        + 'rice.',

      /* section 6 */
      's6.title': 'This land in our satellite study',
      's6.sub': 'measured at the sampled fields inside your box',
      's6.n': 'sampled fields inside',
      's6.labelled': 'of those, labelled',
      's6.failed': 'failed in 2023',
      's6.rate': 'failure rate',
      's6.never': 'never transplanted',
      's6.risk': 'average predicted risk',
      's6.maxrisk': 'highest risk field',
      's6.hac': 'height above the canal',
      's6.elev': 'ground height',
      's6.dist': 'distance to the canal',
      's6.plant': 'transplanting day of year',
      's6.pos': 'position along the canal',
      's6.note': 'Every number in this block is measured at the sampled points inside your '
        + 'box. Nothing is filled in between them.',
      's6.ndvi': 'Greenness through the year',
      's6.plantchart': 'When these fields were transplanted',
      's6.nondvi': 'No cloud free greenness reading survived masking for these fields.',
      's6.noplant': 'No transplanting date was detected for these fields.',
      's6.empty.tag': 'outside our sampled points',
      's6.empty.1': 'No sampled point of our satellite study falls inside this box. Our '
        + 'points sit at least 100 m apart, so a small box can easily miss them all.',
      's6.empty.2': 'That means one thing only. The TailGuard failure risk model has been '
        + 'trained and checked inside the study area, and we will not quote a risk number '
        + 'for land it has not seen.',
      's6.empty.3': 'Everything else on this page still applies to your land. The soil, the '
        + 'ground height, the rain, the water balance, the sunshine and the crop check are '
        + 'all computed live for your exact coordinates, not copied from a nearby field.',
      's6.nearest': 'nearest sampled field',
      's6.nearestid': 'its field number',
      's6.nearestrisk': 'risk predicted there',
      's6.nearestnote': 'This distance is how far away our nearest measured point is. It is '
        + 'not a risk value for your land.',
      's6.inside': 'Your box is inside the study area, but between our sampled points.',
      's6.outside': 'Your box is outside the study area of this terminal.',
      's6.nofields': 'The sampled fields have not been loaded, so the distance to the nearest '
        + 'one cannot be worked out.',
      's6.nolabels': 'The 2023 outcome labels have not been built yet, so no field inside '
        + 'this box can be counted as failed or healthy.',
      's6.nolabelled': 'None of the sampled fields inside this box carries a checked 2023 '
        + 'outcome, so a failure rate cannot be worked out for it.',

      /* section 7 */
      's7.title': 'Read this out',
      's7.sub': 'the whole report in one line',
      'full': 'Open the full area report',
      's7.s1': 'This land is',
      's7.s2': 'hectares, centred at',
      's7.s3': 'The soil is',
      's7.s4': 'and the pH is',
      's7.s4b': 'The soil pH is',
      's7.s5': 'Rain over a normal year is about',
      's7.s6': 'The next 16 days should bring about',
      's7.s7': 'For',
      's7.s8': 'planted on',
      's7.s9': 'the season needs about',
      's7.s10': 'of water, which is about',
      's7.s11': 'cubic metres for',
      's7.s12': 'hectares.',
      's7.s13': 'Harvest would be about',
      's7.unknown': 'not known',
    },

    id: {
      'loading': 'memuat data langsung untuk titik ini',
      's1.elevsrc': 'tinggi dari', 's1.fields': 'petak di dalam kotak',
      'loading.body': 'Membaca tanah, tinggi lahan, curah hujan dan sinar matahari untuk '
        + 'tengah kotak Anda. Pertama kali butuh beberapa detik.',
      'err.tag': 'data langsung gagal dimuat',
      'err.body': 'Data langsung untuk titik ini gagal diambil. Penyebabnya tertulis di '
        + 'bawah. Semua yang berasal dari kotak Anda dan dari kajian satelit kami tetap '
        + 'ditampilkan.',
      'err.empty': 'modul data langsung tidak mengirim apa pun',
      'noagro.tag': 'modul data langsung tidak ada',
      'noagro.body': 'Modul data langsung tidak termuat, jadi tanah, cuaca, air dan sinar '
        + 'matahari tidak bisa ditampilkan. Ukuran kotak Anda dan kajian satelit kami tetap '
        + 'ditampilkan di bawah. Muat ulang halaman untuk mencoba lagi.',
      'retry': 'Coba lagi',
      'nochart': 'Pustaka grafik tidak termuat, jadi grafik ini tidak dapat digambar. Angka '
        + 'di atasnya tidak terpengaruh.',
      'nodata': 'tidak dikirim oleh modul data langsung',
      'srcbox': 'kotak yang Anda tarik',
      'srclive': 'langsung, untuk koordinat Anda',
      'srcstudy': 'kajian satelit tailguard',
      'unitunknown': 'sumber data tidak menyebut satuan angka ini',
      'years': 'tahun',
      'year': 'tahun',
      'days': 'hari',
      'day': 'hari',
      'mm': 'mm',
      'usual': 'biasanya',
      'thisyear': 'tahun ini',
      'copy': 'Salin',
      'copied': 'Tersalin',

      's1.title': 'Letak lahan ini',
      's1.size': 'luas lahan',
      's1.box': 'kotak yang Anda tarik',
      's1.centre': 'titik tengah',
      's1.elev': 'tinggi di atas permukaan laut',
      's1.slope': 'kemiringan di dalam kotak',
      's1.range': 'selisih tinggi di dalam kotak',
      's1.slopewhy': 'Kemiringan perlu lebih dari satu nilai tinggi lahan di dalam kotak. '
        + 'Modul data langsung hanya memberi satu nilai, jadi kemiringan tidak bisa dihitung.',
      's1.slopesmall': 'Kotak Anda kurang dari 100 m lebarnya. Tinggi lahan diukur sekitar '
        + 'setiap 30 m, jadi kemiringan yang dihitung pada kotak sekecil ini hanyalah derau, '
        + 'bukan pengukuran. Selisih tinggi di atas tetap bacaan yang nyata.',
      's1.slopenote': 'Kemiringan adalah selisih tinggi di dalam kotak dibagi lebar kotak. '
        + 'Angkanya kasar. Gunanya untuk tahu apakah air akan menggenang atau mengalir turun.',
      's1.lowland': 'Ini daerah dataran rendah.',
      's1.upland': 'Ini daerah dataran tinggi.',
      's1.flat': 'Lahan hampir datar, jadi air akan menggenang di tempatnya.',
      's1.gentle': 'Lahan sedikit miring, jadi air akan bergeser ke sisi yang rendah.',
      's1.sloping': 'Lahan miring, jadi air mengalir turun dan pematang harus menahannya.',
      's1.steep': 'Lahan terjal. Sawah genangan di sini butuh terasering.',
      's1.sentence1': 'Anda memilih lahan seluas',
      's1.sentence2': 'hektar.',
      's1.sentence3': 'Titik tengahnya di',
      's1.hasize': 'hektar',
      's1.small': 'Ini lebih kecil dari satu hektar, jadi hanya satu petak kecil.',

      's2.title': 'Tanahnya',
      's2.texture': 'jenis tanah',
      's2.shares': 'liat / pasir / debu',
      's2.clay': 'liat',
      's2.sand': 'pasir',
      's2.silt': 'debu',
      's2.ph': 'asam atau basa, pH',
      's2.soc': 'karbon organik',
      's2.nosoil': 'Angka tanah tidak dikirim untuk titik ini, jadi jenis tanah, pH dan '
        + 'karbon tidak bisa ditampilkan.',
      's2.texwhy': 'Bagian liat, pasir dan debu tidak berjumlah seratus persen, jadi jenis '
        + 'tanah tidak bisa disebut dengan jujur.',
      's2.texmethod': 'Jenis tanah dihitung dari bagian liat, pasir dan debu memakai segitiga '
        + 'tekstur tanah USDA.',
      's2.phmethod': 'Pembacaan sederhana pH mengikuti kelas asam dan basa dari buku panduan '
        + 'survei tanah USDA.',
      's2.phwhy': 'Tidak ada nilai pH yang dikirim untuk titik ini.',
      's2.socwhy': 'Tidak ada nilai karbon organik yang dikirim untuk titik ini.',
      's2.m.clayey': 'Tanah ini menahan air dengan baik, dan itu yang disukai sawah genangan.',
      's2.m.loamy': 'Tanah ini cukup menahan air dan mudah diolah.',
      's2.m.sandy': 'Tanah ini meloloskan air dengan cepat, jadi sawah di sini perlu diairi '
        + 'berulang kali, atau dasar yang dipadatkan.',
      's2.m.silty': 'Tanah ini menahan air dengan baik tetapi mudah memadat dan berkerak.',
      's2.m.phgood': 'Padi nyaman pada pH seperti ini.',
      's2.m.phacid': 'Ini lebih asam daripada yang paling disukai padi. Kapur menaikkan pH. '
        + 'Penggenangan juga mendorong pH ke tengah dengan sendirinya.',
      's2.m.phalk': 'Ini lebih basa daripada yang paling disukai padi. Seng dan besi bisa '
        + 'sulit diserap tanaman.',
      's2.m.phplain': 'Padi tumbuh paling baik di tanah yang mendekati tengah skala, tidak '
        + 'sangat asam dan tidak sangat basa.',
      's2.m.soc': 'Karbon adalah sisa tumbuhan lama di dalam tanah. Semakin banyak, semakin '
        + 'kuat tanah menahan air, memberi makan tanaman, dan semakin sedikit pupuk terbuang.',

      's3.title': 'Cuaca dan air',
      's3.past': 'Dulu',
      's3.now': 'Sekarang',
      's3.next': 'Nanti',
      's3.pastsub': 'hujan dan suhu terukur, tahun per tahun',
      's3.nowsub': 'tahun ini sampai hari ini',
      's3.nextsub': '16 hari ke depan',
      's3.rainyear': 'hujan per tahun',
      's3.rainmean': 'rata-rata hujan per tahun',
      's3.tempmean': 'rata-rata suhu',
      's3.yearsused': 'tahun penuh yang dipakai',
      's3.partial': 'tahun belum lengkap, tidak dihitung dalam rata-rata',
      's3.ytd': 'hujan tahun ini sampai sekarang',
      's3.ytdusual': 'biasanya sampai tanggal ini',
      's3.ytddiff': 'selisih dari biasanya',
      's3.last30': 'hujan, 30 hari terakhir',
      's3.t30': 'rata-rata suhu, 30 hari terakhir',
      's3.sinceplant': 'hujan sejak tanggal tanam Anda',
      's3.upto': 'terukur sampai',
      's3.next16': 'perkiraan hujan, 16 hari ke depan',
      's3.nextmax': 'hari terpanas yang diperkirakan',
      's3.nextmin': 'malam terdingin yang diperkirakan',
      's3.wet': 'hari dengan hujan di atas 5 mm',
      's3.bal': 'Neraca air',
      's3.balsub': 'hujan dikurangi kebutuhan tanaman',
      's3.demand': 'kebutuhan tanaman',
      's3.balnext': 'neraca 16 hari ke depan',
      's3.balnote': 'Kebutuhan tanaman adalah kebutuhan air satu musim yang diterbitkan untuk '
        + 'tanaman pilihan Anda, dibagi rata sepanjang umur tanaman. Ini tolok ukur sederhana, '
        + 'bukan pengukuran di petak Anda. Neraca negatif adalah air yang harus dipasok '
        + 'jaringan irigasi atau pompa.',
      's3.nopast': 'Arsip curah hujan tidak dikirim untuk titik ini, jadi tahun-tahun lalu '
        + 'tidak bisa ditampilkan.',
      's3.nonow': 'Arsip belum sampai hari ini, jadi hitungan tahun ini tidak bisa dibuat.',
      's3.nonext': 'Perkiraan 16 hari tidak dikirim untuk titik ini.',
      's3.flood': 'Aliran sungai di dekat sini',
      's3.floodnow': 'aliran sungai sekarang',
      's3.floodmax': 'aliran sungai tertinggi dalam catatan',
      's3.floodnote': 'Aliran sungai ini untuk penggal sungai terdekat dalam model, bukan '
        + 'untuk petak Anda. Ini tanda peringatan, bukan peta banjir.',
      'ax.year': 'tahun',
      'ax.rainyear': 'hujan, mm per tahun',
      'ax.temp': 'suhu, C',
      'ax.month': 'bulan',
      'ax.rainmonth': 'hujan, mm per bulan',
      'ax.date': 'tanggal',
      'ax.rainday': 'hujan, mm per hari',
      'ax.balmm': 'neraca air berjalan, mm',
      'ax.rad': 'energi matahari, MJ per m2 per hari',
      'ax.sun': 'sinar matahari, jam per hari',
      'ax.doy': 'hari ke berapa dalam setahun',
      'ax.ndvi': 'rata-rata NDVI, kehijauan',
      'ax.fields': 'petak yang ditanami',

      's4.title': 'Sinar matahari',
      's4.sub': 'sinar matahari dan energi matahari terukur',
      's4.rad': 'energi matahari per hari',
      's4.sun': 'lama sinar matahari per hari',
      's4.radrange': 'kisaran energi matahari',
      's4.sunrange': 'kisaran lama sinar matahari',
      's4.none': 'Sinar matahari dan energi matahari tidak dikirim untuk titik ini.',
      's4.mean': 'Padi mengisi bulirnya dengan cahaya matahari. Masa pengisian bulir yang '
        + 'terang dan kering biasanya memberi hasil lebih baik daripada yang mendung. Mendung '
        + 'panjang saat bulir sedang terisi adalah pola yang perlu diwaspadai.',
      's4.unitsun': 'Lama sinar matahari datang dari sumber data dalam detik per hari dan di '
        + 'sini ditampilkan dalam jam.',
      's4.unitrad': 'Energi matahari datang dari sumber data dalam watt jam per meter persegi '
        + 'dan di sini ditampilkan dalam megajoule per meter persegi.',

      's5.title': 'Mau tanam apa',
      's5.sub': 'kebutuhan tanaman yang diterbitkan dibanding titik ini',
      's5.crop': 'tanaman',
      's5.plant': 'tanggal tanam',
      's5.area': 'luas sawah Anda, hektar',
      's5.areanote': 'Luas ini mula-mula sama dengan luas kotak yang Anda tarik. Ubah sesuai '
        + 'luas sawah Anda yang sebenarnya.',
      's5.pick': 'Pilih tanaman',
      's5.nocrops': 'Daftar tanaman tidak termuat, jadi pemeriksaan tanaman tidak bisa jalan.',
      's5.score': 'kecocokan dengan lahan ini',
      's5.limiting': 'yang paling menghambat',
      's5.f.temp': 'Suhu rata-rata', 's5.f.rain': 'Curah hujan setahun', 's5.f.ph': 'pH tanah',
      's5.b.good': 'baik', 's5.b.marginal': 'cukup', 's5.b.poor': 'kurang', 's5.b.unknown': '',
      's5.skipped': '{n} faktor tidak dinilai karena nilainya tidak terukur di sini.',
      's2.nosoilshort': 'Layanan tanah (SoilGrids) tidak menjawab untuk titik ini. Jenis tanah dan pH tidak dimasukkan dalam laporan ini.',
      's5.factor': 'yang diperiksa',
      's5.value': 'di sini',
      's5.need': 'kebutuhan tanaman',
      's5.verdict': 'kesimpulan',
      's5.note': 'catatan',
      's5.cal': 'Kalender tanam',
      's5.calplant': 'tanam',
      's5.calhalf': 'setengah umur tanaman',
      's5.calharvest': 'panen, sekitar',
      's5.cycle': 'umur tanaman',
      's5.fromtoday': 'hari dari hari ini',
      's5.water': 'Air untuk satu musim',
      's5.waterneed': 'air yang dibutuhkan, satu musim penuh',
      's5.waterm3ha': 'artinya, per hektar',
      's5.waterm3': 'untuk luas sawah Anda',
      's5.rainsupply': 'hujan biasanya memberi',
      's5.irrsupply': 'jadi irigasi harus memberi',
      's5.rainmethod': 'Hujan normal untuk masa tanam adalah rata-rata tanggal yang sama '
        + 'dalam arsip curah hujan untuk titik ini.',
      's5.honest': 'Kesimpulan ini membandingkan kebutuhan tanaman yang diterbitkan dengan '
        + 'keadaan terukur di koordinat Anda. Ini bukan ramalan hasil panen. Ini tidak tahu '
        + 'benih, pupuk, hama atau jadwal air Anda.',
      's5.v.good': 'Lahan ini cocok dengan kebutuhan tanaman.',
      's5.v.ok': 'Lahan ini bisa ditanami, dengan perawatan.',
      's5.v.weak': 'Lahan ini kurang cocok untuk tanaman ini.',
      's5.v.bad': 'Lahan ini tidak cocok dengan kebutuhan tanaman ini.',
      's5.v.none': 'Pemeriksaan tanaman tidak bisa dijalankan untuk tanaman ini.',
      's5.reqsrc': 'kebutuhan tanaman dari',
      's5.rice': 'Tambahan dari model TailGuard untuk padi',
      's5.ricenote': 'Bagian di atas dihitung langsung untuk koordinat Anda dan berlaku di '
        + 'mana saja. Model kegagalan TailGuard berbeda. Model itu dilatih dan diuji hanya di '
        + 'dalam wilayah kajian kami.',
      's5.model': 'model',
      's5.auc': 'kemampuan memisahkan puso dari sehat, AUC',
      's5.cutoff': 'fitur berhenti pada',
      's5.modelnone': 'Model terlatih belum dimuat, jadi tidak ada tambahan untuk padi.',

      's6.title': 'Lahan ini di kajian satelit kami',
      's6.sub': 'terukur pada petak contoh di dalam kotak Anda',
      's6.n': 'petak contoh di dalamnya',
      's6.labelled': 'di antaranya, berlabel',
      's6.failed': 'puso pada 2023',
      's6.rate': 'tingkat kegagalan',
      's6.never': 'tidak pernah tertanam',
      's6.risk': 'rata-rata prediksi risiko',
      's6.maxrisk': 'petak paling berisiko',
      's6.hac': 'tinggi terhadap saluran',
      's6.elev': 'tinggi lahan',
      's6.dist': 'jarak ke saluran',
      's6.plant': 'hari tanam dalam setahun',
      's6.pos': 'posisi sepanjang saluran',
      's6.note': 'Semua angka di blok ini diukur pada titik contoh di dalam kotak Anda. Tidak '
        + 'ada nilai yang diisi di antaranya.',
      's6.ndvi': 'Kehijauan sepanjang tahun',
      's6.plantchart': 'Kapan petak-petak ini ditanami',
      's6.nondvi': 'Tidak ada bacaan kehijauan bebas awan yang lolos penyaringan untuk petak '
        + 'ini.',
      's6.noplant': 'Tidak ada tanggal tanam yang terdeteksi untuk petak ini.',
      's6.empty.tag': 'di luar titik contoh kami',
      's6.empty.1': 'Tidak ada titik contoh kajian satelit kami di dalam kotak ini. Titik '
        + 'kami berjarak minimal 100 m, jadi kotak kecil mudah melewatkan semuanya.',
      's6.empty.2': 'Artinya hanya satu hal. Model risiko kegagalan TailGuard dilatih dan '
        + 'diuji di dalam wilayah kajian, dan kami tidak akan menyebut angka risiko untuk '
        + 'lahan yang belum pernah dilihatnya.',
      's6.empty.3': 'Semua hal lain di halaman ini tetap berlaku untuk lahan Anda. Tanah, '
        + 'tinggi lahan, hujan, neraca air, sinar matahari dan pemeriksaan tanaman semuanya '
        + 'dihitung langsung untuk koordinat Anda, bukan disalin dari petak di dekatnya.',
      's6.nearest': 'petak contoh terdekat',
      's6.nearestid': 'nomor petaknya',
      's6.nearestrisk': 'risiko yang diprediksi di sana',
      's6.nearestnote': 'Jarak ini adalah seberapa jauh titik terukur terdekat kami. Ini '
        + 'bukan nilai risiko untuk lahan Anda.',
      's6.inside': 'Kotak Anda berada di dalam wilayah kajian, tetapi di antara titik contoh '
        + 'kami.',
      's6.outside': 'Kotak Anda berada di luar wilayah kajian terminal ini.',
      's6.nofields': 'Petak contoh belum dimuat, jadi jarak ke yang terdekat tidak bisa '
        + 'dihitung.',
      's6.nolabels': 'Label hasil 2023 belum dibuat, jadi tidak ada petak di dalam kotak ini '
        + 'yang bisa dihitung puso atau sehat.',
      's6.nolabelled': 'Tidak ada petak contoh di dalam kotak ini yang punya hasil 2023 '
        + 'terperiksa, jadi tingkat kegagalan tidak bisa dihitung.',

      's7.title': 'Bacakan ini',
      's7.sub': 'seluruh laporan dalam satu baris',
      'full': 'Buka laporan area lengkap',
      's7.s1': 'Lahan ini seluas',
      's7.s2': 'hektar, berpusat di',
      's7.s3': 'Tanahnya',
      's7.s4': 'dan pH-nya',
      's7.s4b': 'pH tanahnya',
      's7.s5': 'Hujan dalam satu tahun normal sekitar',
      's7.s6': '16 hari ke depan diperkirakan membawa sekitar',
      's7.s7': 'Untuk',
      's7.s8': 'yang ditanam pada',
      's7.s9': 'satu musim butuh sekitar',
      's7.s10': 'air, yaitu sekitar',
      's7.s11': 'meter kubik untuk',
      's7.s12': 'hektar.',
      's7.s13': 'Panen sekitar',
      's7.unknown': 'belum diketahui',
    },
  };

  /* The twelve USDA texture classes, named in both languages. */
  const TEXTURE = {
    'sand': { en: 'sand', id: 'pasir', group: 'sandy' },
    'loamy sand': { en: 'loamy sand', id: 'pasir berlempung', group: 'sandy' },
    'sandy loam': { en: 'sandy loam', id: 'lempung berpasir', group: 'sandy' },
    'loam': { en: 'loam', id: 'lempung', group: 'loamy' },
    'silt loam': { en: 'silt loam', id: 'lempung berdebu', group: 'silty' },
    'silt': { en: 'silt', id: 'debu', group: 'silty' },
    'sandy clay loam': { en: 'sandy clay loam', id: 'lempung liat berpasir', group: 'loamy' },
    'clay loam': { en: 'clay loam', id: 'lempung berliat', group: 'clayey' },
    'silty clay loam': { en: 'silty clay loam', id: 'lempung liat berdebu', group: 'clayey' },
    'sandy clay': { en: 'sandy clay', id: 'liat berpasir', group: 'clayey' },
    'silty clay': { en: 'silty clay', id: 'liat berdebu', group: 'clayey' },
    'clay': { en: 'clay', id: 'liat', group: 'clayey' },
  };

  /* Acid and alkaline classes of the USDA soil survey manual. */
  const PH_CLASS = [
    { max: 3.5, en: 'extremely acid', id: 'asam ekstrem' },
    { max: 4.5, en: 'very strongly acid', id: 'amat sangat asam' },
    { max: 5.1, en: 'strongly acid', id: 'sangat asam' },
    { max: 5.6, en: 'acid', id: 'asam' },
    { max: 6.1, en: 'moderately acid', id: 'agak asam' },
    { max: 6.6, en: 'slightly acid', id: 'sedikit asam' },
    { max: 7.4, en: 'neutral', id: 'netral' },
    { max: 7.9, en: 'slightly alkaline', id: 'sedikit basa' },
    { max: 8.5, en: 'moderately alkaline', id: 'agak basa' },
    { max: 9.1, en: 'strongly alkaline', id: 'basa' },
    { max: Infinity, en: 'very strongly alkaline', id: 'sangat basa' },
  ];

  const MONTHS = {
    en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    id: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
  };

  /* ===================================================================
     2. HELPERS BORROWED FROM window.TG, WITH FALLBACKS
     The terminal owns the visual language. If TG is not there, this
     module still has to render rather than throw.
     =================================================================== */
  const TG = () => (window.TG || {});
  const lang = () => (TG().lang === 'id' ? 'id' : 'en');

  function T(key) {
    const L = DICT[lang()] || DICT.en;
    if (typeof L[key] === 'string') return L[key];
    if (typeof DICT.en[key] === 'string') return DICT.en[key];
    return key;
  }

  const DASH = () => (typeof TG().DASH === 'string' ? TG().DASH : '&ndash;');
  const RSEP = () => (typeof TG().RANGE_SEP === 'string' ? TG().RANGE_SEP : ' to ');

  const isNum = (v) => (typeof v === 'number' && isFinite(v));

  function esc(s) {
    if (typeof TG().esc === 'function') return TG().esc(s);
    return String(s).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function fmt(v, d) {
    const dd = (d === undefined ? 2 : d);
    return isNum(v) ? v.toFixed(dd) : null;
  }

  /** A number at a sensible number of decimals for its size. */
  function numv(v) {
    if (!isNum(v)) return null;
    const a = Math.abs(v);
    return v.toFixed(a >= 100 ? 0 : (a >= 10 ? 1 : 2));
  }

  /** A value, or a dash that carries the reason it is absent. */
  function cell(value, reason) {
    if (typeof TG().cell === 'function') return TG().cell(value, reason);
    if (value === null || value === undefined || value === '') {
      return '<span class="missing" title="' + esc(reason || T('nodata')) + '">'
        + DASH() + '</span>';
    }
    return esc(String(value));
  }

  function emptyState(tag, text) {
    if (typeof TG().emptyState === 'function') return TG().emptyState(tag, text);
    return '<div class="empty"><span class="tag">' + esc(tag) + '</span><p>'
      + esc(text) + '</p></div>';
  }

  function axis(extra) {
    const base = TG().AXIS || {
      stroke: '#8a929d',
      grid: { stroke: '#1b1f25', width: 1 },
      ticks: { stroke: '#2f353e', width: 1 },
      font: '11px "Source Sans 3", sans-serif',
      labelFont: '11px "Source Sans 3", sans-serif',
      labelSize: 22,
    };
    return Object.assign({}, base, extra || {});
  }

  /* Small building blocks used by every section. */
  const kv = (k, v) => '<dt>' + esc(k) + '</dt><dd>' + v + '</dd>';
  const dl = (rows, style) => '<dl class="kv"' + (style ? ' style="' + style + '"' : '')
    + '>' + rows.join('') + '</dl>';
  const note = (s) => '<p class="ar-note">' + esc(s) + '</p>';
  const say = (s) => '<p class="ar-say">' + esc(s) + '</p>';
  const sub = (s) => '<div class="ar-sub">' + esc(s) + '</div>';

  /* ===================================================================
     3. ICONOGRAPHY
     Small inline SVG, stroked in the current colour. No emoji, nothing
     to download.
     =================================================================== */
  const SVG = (body) => '<svg class="ar-svg" viewBox="0 0 16 16" width="14" height="14" '
    + 'fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true" focusable="false">' + body + '</svg>';

  const ICON = {
    pin: SVG('<path d="M8 14.5s4.5-4.2 4.5-7.5a4.5 4.5 0 1 0-9 0C3.5 10.3 8 14.5 8 14.5z"/>'
      + '<circle cx="8" cy="6.8" r="1.6"/>'),
    soil: SVG('<path d="M1.5 5.5h13"/><path d="M1.5 9h13"/><path d="M1.5 12.5h13"/>'
      + '<path d="M5 5.5V3"/><path d="M8 5.5V2"/><path d="M11 5.5V3.5"/>'),
    water: SVG('<path d="M3 4.5h10"/><path d="M4.5 4.5 6 9"/><path d="M11.5 4.5 10 9"/>'
      + '<path d="M2.5 12c1.2 0 1.2-1 2.4-1s1.2 1 2.4 1 1.2-1 2.4-1 1.2 1 2.4 1"/>'
      + '<path d="M2.5 14.5c1.2 0 1.2-1 2.4-1s1.2 1 2.4 1 1.2-1 2.4-1 1.2 1 2.4 1"/>'),
    sun: SVG('<circle cx="8" cy="8" r="3"/><path d="M8 1v1.6"/><path d="M8 13.4V15"/>'
      + '<path d="M1 8h1.6"/><path d="M13.4 8H15"/><path d="M3.1 3.1 4.2 4.2"/>'
      + '<path d="M11.8 11.8 12.9 12.9"/><path d="M12.9 3.1 11.8 4.2"/>'
      + '<path d="M4.2 11.8 3.1 12.9"/>'),
    seed: SVG('<path d="M8 14.5V7"/><path d="M8 7C8 4 10 2 13.5 1.8 13.3 5.3 11 7 8 7z"/>'
      + '<path d="M8 10.5C6 10.5 4 9 3.2 6.6 5.8 6.6 7.6 8 8 10.5z"/>'),
    sat: SVG('<path d="M6.3 6.3 2.8 9.8l3.4 3.4 3.5-3.5"/><path d="M9.7 2.9 6.2 6.4"/>'
      + '<path d="M13.1 6.3 9.6 9.8"/><path d="M8 1.5 14.5 8"/>'
      + '<path d="M10.8 12.6a3.8 3.8 0 0 0 1.8-1.8"/>'),
    speak: SVG('<path d="M2.5 6.5h2.2L8.5 3.5v9L4.7 9.5H2.5z"/>'
      + '<path d="M11 6a3 3 0 0 1 0 4"/><path d="M12.8 4a5.5 5.5 0 0 1 0 8"/>'),
  };

  /* ===================================================================
     4. TOLERANT READERS FOR window.Agro
     The shape of the payload is a contract, not a guarantee. Each reader
     tries the documented key first, then common aliases, and gives up
     honestly rather than guessing.
     =================================================================== */

  /** Unwrap a scalar that may be wrapped as {value, unit} or a depth stack. */
  function unwrap(x) {
    if (isNum(x)) return { v: x, unit: null };
    if (Array.isArray(x)) {
      for (let i = 0; i < x.length; i++) {
        const got = unwrap(x[i]);
        if (got) return got;
      }
      return null;
    }
    if (x && typeof x === 'object') {
      const keys = ['value', 'mean', 'val', 'v', 'avg', 'average', 'median', 'mid'];
      for (let i = 0; i < keys.length; i++) {
        if (isNum(x[keys[i]])) {
          return { v: x[keys[i]], unit: x.unit || x.units || null };
        }
      }
      /* A depth stack such as layers or depths, take the shallowest entry. */
      const stacks = ['layers', 'depths', 'values', 'data'];
      for (let i = 0; i < stacks.length; i++) {
        if (Array.isArray(x[stacks[i]])) {
          const got = unwrap(x[stacks[i]]);
          if (got) return { v: got.v, unit: got.unit || x.unit || x.units || null };
        }
      }
    }
    return null;
  }

  /** First readable scalar among several candidate key names. */
  function pick(obj, keys) {
    if (!obj || typeof obj !== 'object') return null;
    for (let i = 0; i < keys.length; i++) {
      if (Object.prototype.hasOwnProperty.call(obj, keys[i])) {
        const got = unwrap(obj[keys[i]]);
        if (got) return got;
      }
    }
    const own = Object.keys(obj);
    for (let i = 0; i < keys.length; i++) {
      const needle = keys[i].toLowerCase();
      for (let j = 0; j < own.length; j++) {
        if (own[j].toLowerCase() === needle) {
          const got = unwrap(obj[own[j]]);
          if (got) return got;
        }
      }
    }
    return null;
  }

  const pickNum = (obj, keys) => {
    const got = pick(obj, keys);
    return got ? got.v : null;
  };

  /** Availability reason recorded by the live data module. */
  function avail(site, key, fallback) {
    const a = site && site.available ? site.available[key] : null;
    if (a === 'loading') return T('loading');
    if (typeof a === 'string') return a;
    return fallback || T('nodata');
  }

  /* True while a source has not answered yet, so a panel can say
     "loading" instead of "not returned". */
  function pending(key) {
    return !!(ST.site && ST.site.available && ST.site.available[key] === 'loading');
  }

  /* -------- daily series ------------------------------------------------ */
  const K = {
    time: ['time', 'times', 'dates', 'date', 'days'],
    rain: ['precipitation_sum', 'precipitation', 'rain_sum', 'rain', 'precip',
      'precipitation_mm', 'rain_mm'],
    tmax: ['temperature_2m_max', 'temp_max', 'tmax', 'temperature_max', 'temp_max_c'],
    tmin: ['temperature_2m_min', 'temp_min', 'tmin', 'temperature_min', 'temp_min_c'],
    tmean: ['temperature_2m_mean', 'temp_mean', 'tmean', 'temperature_mean', 'temp_mean_c',
      'temperature_2m', 'temperature'],
    et0: ['et0_fao_evapotranspiration', 'et0', 'et0_mm', 'evapotranspiration',
      'reference_evapotranspiration'],
    rad: ['shortwave_radiation_sum', 'solar_radiation_sum', 'radiation_sum', 'shortwave_radiation',
      'solar_radiation', 'radiation'],
    sun: ['sunshine_duration', 'sunshine_hours', 'sunshine', 'sun_hours', 'daylight_duration'],
    flow: ['river_discharge', 'discharge', 'river_discharge_mean', 'flow'],
  };

  /**
   * Find a daily table inside a climate node. Returns a handle with the parsed
   * dates and a column reader, or null when there is nothing array shaped.
   */
  function daily(node) {
    if (!node || typeof node !== 'object') return null;
    const cands = [node, node.daily, node.data, node.series, node.archive, node.history,
      node.records, node.table];
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
      let tk = null;
      for (let j = 0; j < K.time.length; j++) {
        if (Array.isArray(c[K.time[j]]) && c[K.time[j]].length) { tk = K.time[j]; break; }
      }
      if (!tk) continue;
      const n = c[tk].length;
      const own = Object.keys(c);
      const hasNum = own.some((k) => k !== tk && Array.isArray(c[k]) && c[k].length === n
        && c[k].some(isNum));
      if (!hasNum) continue;
      const dates = c[tk].map(toDate);
      if (!dates.some((d) => d !== null)) continue;
      return { obj: c, n: n, dates: dates, timeKey: tk };
    }
    return null;
  }

  /** One column of a daily table, by documented key then by alias. */
  function col(dn, keys) {
    if (!dn) return null;
    for (let i = 0; i < keys.length; i++) {
      const a = dn.obj[keys[i]];
      if (Array.isArray(a) && a.length === dn.n) return a;
    }
    const own = Object.keys(dn.obj);
    for (let i = 0; i < keys.length; i++) {
      const needle = keys[i].toLowerCase();
      for (let j = 0; j < own.length; j++) {
        const name = own[j].toLowerCase();
        if (name === needle || name.indexOf(needle) >= 0) {
          const a = dn.obj[own[j]];
          if (Array.isArray(a) && a.length === dn.n && a.some(isNum)) return a;
        }
      }
    }
    return null;
  }

  function toDate(v) {
    if (v instanceof Date) return isFinite(v.getTime()) ? v : null;
    if (isNum(v)) {
      const ms = v > 1e11 ? v : v * 1000;
      const d = new Date(ms);
      return isFinite(d.getTime()) ? d : null;
    }
    if (typeof v === 'string' && v.length >= 8) {
      const iso = v.length === 10 ? v + 'T00:00:00Z' : v;
      const d = new Date(iso);
      return isFinite(d.getTime()) ? d : null;
    }
    return null;
  }

  /* Honest unit normalisation. Each rule is written down and each one is
     reported to the reader when it fires. */
  function fixTemp(arr) {
    if (!arr) return null;
    const mx = Math.max.apply(null, arr.filter(isNum).concat([-999]));
    if (mx > 150) return { v: arr.map((x) => (isNum(x) ? x - 273.15 : null)), converted: true };
    return { v: arr, converted: false };
  }

  function fixSun(arr) {
    if (!arr) return null;
    const mx = Math.max.apply(null, arr.filter(isNum).concat([-1]));
    if (mx > 24) return { v: arr.map((x) => (isNum(x) ? x / 3600 : null)), converted: true };
    return { v: arr, converted: false };
  }

  function fixRad(arr) {
    if (!arr) return null;
    const mx = Math.max.apply(null, arr.filter(isNum).concat([-1]));
    /* Daily shortwave sums are tens of MJ per square metre. Anything in the
       thousands is watt hours per square metre. One Wh is 0.0036 MJ. */
    if (mx > 200) return { v: arr.map((x) => (isNum(x) ? x * 0.0036 : null)), converted: true };
    return { v: arr, converted: false };
  }

  /* -------- plain statistics ------------------------------------------- */
  const sum = (a) => a.filter(isNum).reduce((x, y) => x + y, 0);
  const mean = (a) => {
    const v = a.filter(isNum);
    return v.length ? sum(v) / v.length : null;
  };
  const minOf = (a) => {
    const v = a.filter(isNum);
    return v.length ? Math.min.apply(null, v) : null;
  };
  const maxOf = (a) => {
    const v = a.filter(isNum);
    return v.length ? Math.max.apply(null, v) : null;
  };

  function stat(vals, d) {
    const v = vals.filter(isNum).slice().sort((a, b) => a - b);
    if (!v.length) return null;
    const q = (f) => v[Math.min(v.length - 1, Math.floor(f * (v.length - 1)))];
    return {
      n: v.length, min: v[0], max: v[v.length - 1], med: q(0.5),
      mean: sum(v) / v.length, d: (d === undefined ? 1 : d),
    };
  }

  function statRow(label, st, unit) {
    if (!st) return kv(label, cell(null, T('nodata')));
    const d = st.d;
    return kv(label, st.min.toFixed(d) + RSEP() + st.max.toFixed(d)
      + (unit ? ' ' + unit : '') + '  (med ' + st.med.toFixed(d) + ')');
  }

  /* ===================================================================
     5. SOIL SCIENCE
     The USDA texture triangle, implemented from its published boundaries.
     Inputs are percentages of clay, sand and silt that add to 100.
     =================================================================== */
  function usdaTexture(sand, silt, clay) {
    if (!isNum(sand) || !isNum(silt) || !isNum(clay)) return null;
    if (silt + 1.5 * clay < 15) return 'sand';
    if (silt + 1.5 * clay >= 15 && silt + 2 * clay < 30) return 'loamy sand';
    if ((clay >= 7 && clay < 20 && sand > 52 && silt + 2 * clay >= 30)
      || (clay < 7 && silt < 50 && silt + 2 * clay >= 30)) return 'sandy loam';
    if (clay >= 7 && clay < 27 && silt >= 28 && silt < 50 && sand <= 52) return 'loam';
    if ((silt >= 50 && clay >= 12 && clay < 27)
      || (silt >= 50 && silt < 80 && clay < 12)) return 'silt loam';
    if (silt >= 80 && clay < 12) return 'silt';
    if (clay >= 20 && clay < 35 && silt < 28 && sand > 45) return 'sandy clay loam';
    if (clay >= 27 && clay < 40 && sand > 20 && sand <= 45) return 'clay loam';
    if (clay >= 27 && clay < 40 && sand <= 20) return 'silty clay loam';
    if (clay >= 35 && sand > 45) return 'sandy clay';
    if (clay >= 40 && silt >= 40) return 'silty clay';
    if (clay >= 40 && sand <= 45 && silt < 40) return 'clay';
    return null;
  }

  /**
   * Read clay, sand and silt and bring them onto a percentage scale.
   * Three scales are tried, percent, grams per kilogram and plain fractions.
   * The one whose total lands near one hundred wins. If none does, the shares
   * are returned flagged and no texture class is named.
   */
  function fractions(soil) {
    if (!soil || typeof soil !== 'object') return null;
    /* agro.js hands over soil.topsoil (thickness-weighted 0-30 cm means). */
    const node = (soil.topsoil && typeof soil.topsoil === 'object') ? soil.topsoil
      : ((soil.properties && typeof soil.properties === 'object') ? soil.properties : soil);
    let clay = pickNum(node, ['clay', 'clay_pct', 'clay_percent', 'clay_g_kg', 'clay_gkg']);
    let sand = pickNum(node, ['sand', 'sand_pct', 'sand_percent', 'sand_g_kg', 'sand_gkg']);
    let silt = pickNum(node, ['silt', 'silt_pct', 'silt_percent', 'silt_g_kg', 'silt_gkg']);
    if (!isNum(clay) && !isNum(sand) && !isNum(silt)) return null;

    let derived = null;
    const scales = [1, 0.1, 100, 0.01];
    for (let i = 0; i < scales.length; i++) {
      const s = scales[i];
      const c = isNum(clay) ? clay * s : null;
      const sa = isNum(sand) ? sand * s : null;
      const si = isNum(silt) ? silt * s : null;
      const have = [c, sa, si].filter(isNum);
      if (have.length === 3) {
        const tot = c + sa + si;
        if (tot > 90 && tot < 110) {
          return { clay: c, sand: sa, silt: si, ok: true, derived: null, total: tot };
        }
      } else if (have.length === 2) {
        const tot = sum(have);
        if (tot > 1 && tot < 100) {
          /* The three shares must add to one hundred, so the missing one is
             the remainder. That is arithmetic, not an invented number. */
          const rest = 100 - tot;
          derived = !isNum(c) ? 'clay' : (!isNum(sa) ? 'sand' : 'silt');
          return {
            clay: isNum(c) ? c : rest,
            sand: isNum(sa) ? sa : rest,
            silt: isNum(si) ? si : rest,
            ok: true, derived: derived, total: 100,
          };
        }
      }
    }
    return {
      clay: clay, sand: sand, silt: silt, ok: false, derived: null,
      total: sum([clay, sand, silt].filter(isNum)),
    };
  }

  function soilPh(soil) {
    if (!soil || typeof soil !== 'object') return null;
    /* agro.js hands over soil.topsoil (thickness-weighted 0-30 cm means). */
    const node = (soil.topsoil && typeof soil.topsoil === 'object') ? soil.topsoil
      : ((soil.properties && typeof soil.properties === 'object') ? soil.properties : soil);
    const got = pick(node, ['ph', 'phh2o', 'ph_h2o', 'ph_water', 'soil_ph', 'phkcl']);
    if (!got) return null;
    let v = got.v;
    const unit = String(got.unit || '').toLowerCase();
    let scaled = false;
    /* Several soil archives publish pH multiplied by ten so it fits an
       integer field. A pH above fourteen does not exist, so that is safe. */
    if (v > 14 || unit.indexOf('*10') >= 0 || unit.indexOf('x10') >= 0) { v = v / 10; scaled = true; }
    if (v < 0 || v > 14) return null;
    return { v: v, scaled: scaled };
  }

  function phReading(v) {
    for (let i = 0; i < PH_CLASS.length; i++) {
      if (v < PH_CLASS[i].max) return PH_CLASS[i][lang()] || PH_CLASS[i].en;
    }
    return null;
  }

  function soilCarbon(soil) {
    if (!soil || typeof soil !== 'object') return null;
    /* agro.js hands over soil.topsoil (thickness-weighted 0-30 cm means). */
    const node = (soil.topsoil && typeof soil.topsoil === 'object') ? soil.topsoil
      : ((soil.properties && typeof soil.properties === 'object') ? soil.properties : soil);
    const got = pick(node, ['soc', 'organic_carbon', 'carbon', 'soc_g_kg', 'ocd', 'oc']);
    if (!got) return null;
    const unit = String(got.unit || '').toLowerCase();
    if (unit.indexOf('dg/kg') >= 0) return { v: got.v / 10, unit: 'g/kg', note: true };
    if (unit.indexOf('g/kg') >= 0) return { v: got.v, unit: 'g/kg', note: false };
    if (unit.indexOf('%') >= 0) return { v: got.v, unit: '%', note: false };
    return { v: got.v, unit: null, note: false };
  }

  /* ===================================================================
     6. GEOMETRY
     =================================================================== */
  function boxGeom(bbox) {
    if (!bbox || bbox.length < 4) return null;
    const w = Number(bbox[0]), s = Number(bbox[1]), e = Number(bbox[2]), n = Number(bbox[3]);
    if (![w, s, e, n].every(isNum)) return null;
    const midLat = (s + n) / 2;
    /* One degree of latitude is about 111.32 km. A degree of longitude
       shrinks with the cosine of the latitude. Same arithmetic as the map
       panel uses, so the two screens cannot disagree. */
    const kmX = Math.abs(e - w) * 111.32 * Math.cos(midLat * Math.PI / 180);
    const kmY = Math.abs(n - s) * 111.32;
    return {
      w: w, s: s, e: e, n: n, kmX: kmX, kmY: kmY, ha: kmX * kmY * 100,
      centre: { lat: midLat, lon: (w + e) / 2 },
    };
  }

  function haversine(a, b) {
    const R = 6371008.8, d = Math.PI / 180;
    const dlat = (b.lat - a.lat) * d, dlon = (b.lon - a.lon) * d;
    const h = Math.sin(dlat / 2) * Math.sin(dlat / 2)
      + Math.cos(a.lat * d) * Math.cos(b.lat * d) * Math.sin(dlon / 2) * Math.sin(dlon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function coordText(c) {
    if (!c || !isNum(c.lat) || !isNum(c.lon)) return null;
    const ns = c.lat >= 0 ? 'N' : 'S';
    const ew = c.lon >= 0 ? 'E' : 'W';
    return Math.abs(c.lat).toFixed(4) + ' ' + ns + ', ' + Math.abs(c.lon).toFixed(4) + ' ' + ew;
  }

  /* ===================================================================
     7. DATES
     =================================================================== */
  const DAY = 86400000;
  const iso = (d) => d.toISOString().slice(0, 10);
  const todayISO = () => iso(new Date());
  const doyOf = (d) => Math.floor((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())
    - Date.UTC(d.getUTCFullYear(), 0, 1)) / DAY) + 1;

  function addDays(d, n) {
    return new Date(d.getTime() + n * DAY);
  }

  function dateText(d) {
    if (!d || !isFinite(d.getTime())) return null;
    const m = MONTHS[lang()] || MONTHS.en;
    return d.getUTCDate() + ' ' + m[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
  }

  /* Big numbers get their digits grouped, so the read out line can actually be
     read aloud. A space is the separator in both languages, where a comma and
     a full stop mean opposite things. */
  function grouped(v, d) {
    const t = fmt(v, d === undefined ? 0 : d);
    if (t === null) return null;
    const parts = t.split('.');
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    return parts.join('.');
  }

  const shortDate = (d) => {
    if (!d) return '';
    const m = MONTHS[lang()] || MONTHS.en;
    return d.getUTCDate() + ' ' + m[d.getUTCMonth()];
  };

  /* ===================================================================
     8. MODULE STATE
     =================================================================== */
  const ST = {
    el: null,
    ctx: null,
    geom: null,
    site: null,
    status: 'idle',   /* idle, loading, ready, error, noagro */
    error: null,
    token: 0,
    cropId: null,
    plantDate: null,
    areaHa: null,
    sayLine: null,
    texture: null,
  };

  /* ===================================================================
     9. STYLE
     Injected once. Reuses the terminal classes .box .ph .kv .t .btn
     .missing .empty so the report cannot drift from the rest of the
     interface, and adds only what is missing.
     =================================================================== */
  function injectCSS() {
    if (document.getElementById('ar-style')) return;
    const css = [
      '#ar-root{display:flex;flex-direction:column;gap:12px;padding-bottom:20px}',
      '.ar-sec{border:1px solid var(--line);background:var(--panel)}',
      '.ar-sec > .ph{border-bottom:1px solid var(--line);background:var(--panel-alt)}',
      '.ar-sec > .ph h2{font-family:var(--mono);font-size:11px;font-weight:600;',
      'color:var(--text);margin:0}',
      '.ar-ico{display:inline-flex;align-self:center;color:var(--amber)}',
      '.ar-svg{display:block}',
      '.ar-body{padding:10px}',
      '.ar-grid{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}',
      '.ar-grid3{display:grid;gap:1px;background:var(--line);',
      'grid-template-columns:repeat(auto-fit,minmax(230px,1fr))}',
      '.ar-cellbox{background:var(--panel);padding:10px}',
      '.ar-sub{font-family:var(--mono);font-size:10px;',
      'color:var(--amber);border-bottom:1px solid var(--amber-dim);',
      'padding-bottom:3px;margin:0 0 8px}',
      '.ar-note{color:var(--faint);font-size:11px;line-height:1.6;margin:8px 0 0;max-width:72ch}',
      '.ar-say{color:var(--text);font-size:12px;line-height:1.65;margin:6px 0 0;max-width:72ch}',
      '.ar-chart{width:100%;height:160px;margin-top:10px;border-top:1px solid var(--line)}',
      '.ar-chart.tall{height:190px}',
      '.ar-ctl{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;',
      'padding-bottom:10px;border-bottom:1px solid var(--line);margin-bottom:10px}',
      '.ar-f{display:flex;flex-direction:column;gap:4px}',
      '.ar-f label{font-family:var(--mono);font-size:10px;',
      'color:var(--faint)}',
      '.ar-f select,.ar-f input{background:#151a20;color:var(--text);',
      'border:1px solid var(--line-ctl);font-family:var(--mono);font-size:12px;',
      'padding:4px 6px;min-width:150px;border-radius:0}',
      '.ar-f input{min-width:110px}',
      '.ar-score{display:flex;align-items:baseline;gap:8px;font-family:var(--mono)}',
      '.ar-score b{font-size:22px;font-variant-numeric:tabular-nums;color:var(--text)}',
      '.ar-score span{font-size:10px;',
      'color:var(--faint)}',
      '.ar-bar{height:6px;background:#1a1f26;border:1px solid var(--line);margin-top:6px}',
      '.ar-bar i{display:block;height:100%}',
      '.ar-verdict{padding:6px 0;margin-top:10px;',
      'font-size:13px;line-height:1.55;color:var(--text)}',
      '.ar-big{font-family:var(--mono);font-size:15px;line-height:1.7;color:var(--text);',
      'max-width:78ch;font-variant-numeric:tabular-nums}',
      '.ar-chip{display:inline-block;font-family:var(--mono);font-size:10px;',
      'border:1px solid var(--line-bright);',
      'color:var(--dim);padding:1px 6px;margin-right:6px}',
      '.ar-load{display:flex;align-items:center;gap:10px;font-family:var(--mono);',
      'font-size:11px;color:var(--amber)}',
      '.ar-load i{display:block;width:34px;height:4px;background:var(--line);',
      'position:relative;overflow:hidden}',
      '.ar-load i::after{content:"";position:absolute;inset:0;width:40%;',
      'background:var(--amber);animation:ar-slide 1.1s linear infinite}',
      '@keyframes ar-slide{from{transform:translateX(-100%)}to{transform:translateX(250%)}}',
      '@media (prefers-reduced-motion: reduce){.ar-load i::after{animation:none;width:100%}}',
      '@media (pointer: coarse){.ar-f select,.ar-f input{min-height:44px;font-size:13px;',
      'padding:10px}}',
    ].join('');
    const el = document.createElement('style');
    el.id = 'ar-style';
    el.textContent = css;
    document.head.appendChild(el);
  }

  /* ===================================================================
     10. SECTION FRAME
     =================================================================== */
  function section(id, icon, title, src, body) {
    return '<section class="ar-sec" data-ar="' + id + '">'
      + '<div class="ph"><span class="ar-ico">' + icon + '</span>'
      + '<h2>' + esc(title) + '</h2>'
      + (src ? '<span class="src">' + esc(src) + '</span>' : '')
      + '</div><div class="ar-body">' + body + '</div></section>';
  }

  function loadingBlock() {
    return '<div class="ar-load"><i></i><span>' + esc(T('loading')) + '</span></div>'
      + note(T('loading.body'));
  }

  function failBlock() {
    if (ST.status === 'noagro') {
      return emptyState(T('noagro.tag'), T('noagro.body'));
    }
    return emptyState(T('err.tag'), T('err.body'))
      + '<p class="ar-note keep" style="color:var(--bad)">' + esc(String(ST.error || '')) + '</p>'
      + '<p style="margin-top:10px"><button class="btn" id="ar-retry">'
      + esc(T('retry')) + '</button></p>';
  }

  /* A section body that needs the live data, or the reason it has none. */
  function liveBody(builder) {
    if (ST.status === 'loading' || ST.status === 'idle') return loadingBlock();
    if (ST.status !== 'ready') return failBlock();
    try {
      return builder();
    } catch (e) {
      return emptyState(T('err.tag'), String((e && e.message) || e));
    }
  }

  /* ===================================================================
     11. SECTION 1, WHERE THIS IS
     =================================================================== */
  function elevationRead(site) {
    const node = site ? site.elevation : null;
    if (node === null || node === undefined) return null;
    if (isNum(node)) return { mean: node, min: null, max: null, n: 1 };
    if (Array.isArray(node)) {
      const v = node.map((x) => (isNum(x) ? x : (unwrap(x) ? unwrap(x).v : null))).filter(isNum);
      if (!v.length) return null;
      return { mean: mean(v), min: minOf(v), max: maxOf(v), n: v.length };
    }
    if (typeof node === 'object') {
      const m = pickNum(node, ['elevation', 'value', 'mean', 'm', 'metres', 'meters', 'alt']);
      const lo = pickNum(node, ['min', 'minimum', 'low']);
      const hi = pickNum(node, ['max', 'maximum', 'high']);
      const arr = ['samples', 'values', 'elevations', 'points'].map((k) => node[k])
        .find((x) => Array.isArray(x));
      if (Array.isArray(arr)) {
        const v = arr.map((x) => (isNum(x) ? x : (unwrap(x) ? unwrap(x).v : null))).filter(isNum);
        if (v.length) return { mean: mean(v), min: minOf(v), max: maxOf(v), n: v.length };
      }
      if (isNum(m) || isNum(lo) || isNum(hi)) {
        return {
          mean: isNum(m) ? m : mean([lo, hi].filter(isNum)),
          min: isNum(lo) ? lo : null, max: isNum(hi) ? hi : null,
          n: (isNum(lo) && isNum(hi)) ? 2 : 1,
        };
      }
    }
    return null;
  }

  /* A slope is only worth quoting when the box is wider than a few cells of
     the height data. Copernicus style terrain is sampled about every 30 m, so
     a height range spread across a 40 m box is the sampling, not the land.
     Below this width the range is still reported, the slope is not. */
  const SLOPE_MIN_RUN_M = 100;

  function slopeFrom(elev, geom) {
    if (!elev || !isNum(elev.min) || !isNum(elev.max) || !geom) return null;
    const rise = elev.max - elev.min;
    const run = Math.max(geom.kmX, geom.kmY) * 1000;
    if (!isNum(rise) || !isNum(run) || run <= 0) return null;
    if (run < SLOPE_MIN_RUN_M) return { tooSmall: true, rise: rise, run: run };
    return { pct: 100 * rise / run, rise: rise, run: run };
  }

  function slopeWords(pct) {
    if (!isNum(pct)) return null;
    if (pct < 2) return T('s1.flat');
    if (pct < 6) return T('s1.gentle');
    if (pct < 13) return T('s1.sloping');
    return T('s1.steep');
  }

  function sec1() {
    const g = ST.geom;
    const rows = [];
    if (g) {
      rows.push(kv(T('s1.size'), '<b>' + g.ha.toFixed(g.ha < 10 ? 2 : 1) + '</b> ha'));
      rows.push(kv(T('s1.box'), (g.kmX * 1000).toFixed(0) + ' m x ' + (g.kmY * 1000).toFixed(0)
        + ' m'));
      rows.push(kv(T('s1.centre'), coordText(g.centre) || cell(null, T('nodata'))));
    } else {
      rows.push(kv(T('s1.size'), cell(null, T('nodata'))));
    }

    /* Height: the Copernicus DEM values of the study fields inside the box
       come first (already on the page, and they give a real range); the
       single Open-Meteo point is the fallback when the box holds fewer than
       two fields. */
    const demV = ((ST.ctx && Array.isArray(ST.ctx.fields)) ? ST.ctx.fields : [])
      .map((p) => Number(p.elevation_m)).filter(isNum);
    const elev = demV.length >= 2
      ? { mean: mean(demV), min: minOf(demV), max: maxOf(demV), n: demV.length, dem: true }
      : ((ST.status === 'ready') ? elevationRead(ST.site) : null);
    const elevReason = ST.status === 'ready'
      ? avail(ST.site, 'elevation', T('nodata'))
      : (ST.status === 'loading' ? T('loading') : T('err.tag'));
    rows.push(kv(T('s1.elev'), elev && isNum(elev.mean)
      ? fmt(elev.mean, 1) + ' m' : cell(null, elevReason)));

    const slope = slopeFrom(elev, g);
    if (elev && isNum(elev.min) && isNum(elev.max)) {
      rows.push(kv(T('s1.range'), fmt(elev.min, 1) + RSEP() + fmt(elev.max, 1) + ' m'));
    }
    if (elev && elev.dem) rows.push(kv(T('s1.elevsrc'), 'Copernicus DEM, ' + elev.n + ' ' + T('s1.fields')));
    /* No row at all when there is no range to measure a slope from. */
    if (slope) {
      rows.push(kv(T('s1.slope'), !slope.tooSmall
        ? fmt(slope.pct, 1) + ' %  (' + fmt(slope.rise, 1) + ' m / ' + fmt(slope.run, 0) + ' m)'
        : cell(null, T('s1.slopesmall'))));
    }

    /* The plain sentence. Only real values enter it. */
    const bits = [];
    if (g) {
      bits.push(T('s1.sentence1') + ' ' + g.ha.toFixed(g.ha < 10 ? 2 : 1) + ' '
        + T('s1.sentence2'));
      if (g.ha < 1) bits.push(T('s1.small'));
      bits.push(T('s1.sentence3') + ' ' + coordText(g.centre) + '.');
    }
    if (elev && isNum(elev.mean)) {
      bits.push((elev.mean < 200 ? T('s1.lowland') : T('s1.upland')));
    }
    if (slope && !slope.tooSmall) bits.push(slopeWords(slope.pct));

    return dl(rows) + say(bits.join(' '))
      + ((slope && !slope.tooSmall) ? note(T('s1.slopenote')) : '');
  }

  /* ===================================================================
     12. SECTION 2, THE LAND
     =================================================================== */
  function riceCrop() {
    const crops = (window.Agro && Array.isArray(window.Agro.CROPS)) ? window.Agro.CROPS : [];
    return crops.find((c) => /rice|padi/i.test(String(c.id) + ' ' + String(c.name_en) + ' '
      + String(c.name_id))) || null;
  }

  function sec2() {
    const soil = ST.site ? ST.site.soil : null;
    if (!soil && pending('soil')) return loadingBlock();
    if (!soil) return note(T('s2.nosoilshort'));

    const fr = fractions(soil);
    const ph = soilPh(soil);
    const soc = soilCarbon(soil);
    const rows = [];
    let texKey = null;

    if (fr && fr.ok) {
      texKey = usdaTexture(fr.sand, fr.silt, fr.clay);
    }
    const texName = texKey && TEXTURE[texKey] ? (TEXTURE[texKey][lang()] || TEXTURE[texKey].en)
      : null;
    rows.push(kv(T('s2.texture'), texName
      ? '<b>' + esc(texName) + '</b>'
      : cell(null, fr ? T('s2.texwhy') : avail(ST.site, 'soil', T('nodata')))));
    const share = (key, v) => (isNum(v)
      ? fmt(v, 0) + (fr.derived === key ? '*' : '') : DASH());
    rows.push(kv(T('s2.shares'), fr
      ? share('clay', fr.clay) + ' / ' + share('sand', fr.sand) + ' / '
        + share('silt', fr.silt) + ' %'
      : cell(null, T('nodata'))));
    rows.push(kv(T('s2.ph'), ph
      ? fmt(ph.v, 1) + '  <span style="color:var(--dim)">' + esc(phReading(ph.v) || '')
        + '</span>'
      : cell(null, T('s2.phwhy'))));
    rows.push(kv(T('s2.soc'), soc && isNum(soc.v)
      ? fmt(soc.v, 1) + (soc.unit ? ' ' + soc.unit
        : ' <span class="missing" title="' + esc(T('unitunknown')) + '">?</span>')
      : cell(null, T('s2.socwhy'))));

    /* One plain sentence per reading, each one about growing rice. */
    const lines = [];
    if (texKey && TEXTURE[texKey]) {
      lines.push(T('s2.m.' + TEXTURE[texKey].group));
    }
    if (ph) {
      const rc = riceCrop();
      if (rc && isNum(rc.ph_opt_min) && isNum(rc.ph_opt_max)) {
        if (ph.v < rc.ph_opt_min) lines.push(T('s2.m.phacid'));
        else if (ph.v > rc.ph_opt_max) lines.push(T('s2.m.phalk'));
        else lines.push(T('s2.m.phgood'));
      } else {
        lines.push(T('s2.m.phplain'));
      }
    }
    if (soc && isNum(soc.v)) lines.push(T('s2.m.soc'));

    const notes = [T('s2.texmethod'), T('s2.phmethod')];
    if (fr && fr.derived) {
      notes.push('* ' + T('s2.' + fr.derived) + ' = 100 - '
        + (lang() === 'id' ? 'dua yang lain' : 'the other two') + '.');
    }
    const src = soil && (soil.source || soil.source_url)
      ? String(soil.source || soil.source_url) : null;
    if (src) notes.push(src);

    return dl(rows)
      + (lines.length ? say(lines.join(' ')) : '')
      + note(notes.join(' '));
  }

  /* ===================================================================
     13. CLIMATE MATHS
     Everything here is computed from the archive and forecast tables the
     live module returns. No constants are assumed about the place.
     =================================================================== */
  function yearly(dn) {
    if (!dn) return null;
    const rain = col(dn, K.rain);
    const tm = fixTemp(col(dn, K.tmean) || null);
    const tx = fixTemp(col(dn, K.tmax) || null);
    const tn = fixTemp(col(dn, K.tmin) || null);
    if (!rain) return null;
    const by = new Map();
    for (let i = 0; i < dn.n; i++) {
      const d = dn.dates[i];
      if (!d) continue;
      const y = d.getUTCFullYear();
      if (!by.has(y)) by.set(y, { year: y, rain: 0, days: 0, temps: [] });
      const row = by.get(y);
      row.days += 1;
      if (isNum(rain[i])) row.rain += rain[i];
      let tv = null;
      if (tm && isNum(tm.v[i])) tv = tm.v[i];
      else if (tx && tn && isNum(tx.v[i]) && isNum(tn.v[i])) tv = (tx.v[i] + tn.v[i]) / 2;
      if (isNum(tv)) row.temps.push(tv);
    }
    const out = [...by.values()].sort((a, b) => a.year - b.year).map((r) => ({
      year: r.year, rain: r.rain, days: r.days,
      temp: r.temps.length ? mean(r.temps) : null,
      full: r.days >= 360,
    }));
    return out.length ? out : null;
  }

  /** Rain summed between two day of year bounds, year by year. */
  function rainByYearToDoy(dn, doyMax) {
    const rain = col(dn, K.rain);
    if (!rain) return null;
    const by = new Map();
    for (let i = 0; i < dn.n; i++) {
      const d = dn.dates[i];
      if (!d) continue;
      const doy = doyOf(d);
      if (doy > doyMax) continue;
      const y = d.getUTCFullYear();
      if (!by.has(y)) by.set(y, { sum: 0, days: 0 });
      const row = by.get(y);
      row.days += 1;
      if (isNum(rain[i])) row.sum += rain[i];
    }
    return by;
  }

  /** Mean rain for each day of year across every year in the archive. */
  function rainClimatology(dn) {
    const rain = col(dn, K.rain);
    if (!rain) return null;
    const acc = new Map();
    const years = new Set();
    for (let i = 0; i < dn.n; i++) {
      const d = dn.dates[i];
      if (!d || !isNum(rain[i])) continue;
      const doy = doyOf(d);
      years.add(d.getUTCFullYear());
      const cur = acc.get(doy) || [0, 0];
      acc.set(doy, [cur[0] + rain[i], cur[1] + 1]);
    }
    if (!acc.size) return null;
    const map = new Map();
    acc.forEach((v, k) => map.set(k, v[0] / v[1]));
    return { byDoy: map, years: years.size };
  }

  /** Expected rain over a window of days, from the archive climatology. */
  function climRain(clim, start, days) {
    if (!clim || !start || !isNum(days)) return null;
    let total = 0, hit = 0;
    for (let i = 0; i < days; i++) {
      const d = addDays(start, i);
      const v = clim.byDoy.get(doyOf(d));
      if (isNum(v)) { total += v; hit += 1; }
    }
    if (!hit) return null;
    return { mm: total, covered: hit, days: days, years: clim.years };
  }

  function monthlyRain(dn, year) {
    const rain = col(dn, K.rain);
    if (!rain) return null;
    const out = new Array(12).fill(null);
    const cnt = new Array(12).fill(0);
    for (let i = 0; i < dn.n; i++) {
      const d = dn.dates[i];
      if (!d || d.getUTCFullYear() !== year || !isNum(rain[i])) continue;
      const m = d.getUTCMonth();
      out[m] = (out[m] === null ? 0 : out[m]) + rain[i];
      cnt[m] += 1;
    }
    return out.some((x) => x !== null) ? { mm: out, days: cnt } : null;
  }

  function monthlyNormal(dn) {
    const rain = col(dn, K.rain);
    if (!rain) return null;
    const acc = new Array(12).fill(0);
    const yrs = new Array(12).fill(null).map(() => new Set());
    for (let i = 0; i < dn.n; i++) {
      const d = dn.dates[i];
      if (!d || !isNum(rain[i])) continue;
      const m = d.getUTCMonth();
      acc[m] += rain[i];
      yrs[m].add(d.getUTCFullYear());
    }
    const out = acc.map((v, m) => (yrs[m].size ? v / yrs[m].size : null));
    return out.some(isNum) ? out : null;
  }

  /* ===================================================================
     14. SECTION 3, WEATHER AND WATER
     =================================================================== */
  function chosenCrop() {
    const crops = (window.Agro && Array.isArray(window.Agro.CROPS)) ? window.Agro.CROPS : [];
    if (!crops.length) return null;
    if (ST.cropId) {
      const hit = crops.find((c) => String(c.id) === String(ST.cropId));
      if (hit) return hit;
    }
    return riceCrop() || crops[0];
  }

  /* The crop records in agro.js store ranges, for example water_mm {min, max}
     and cycle_days_fao {min, max}. These two read the middle of the range,
     FAO figure first, so every panel uses the same single number. */
  function midOf(r) {
    if (isNum(r)) return r;
    if (r && isNum(r.min) && isNum(r.max)) return (r.min + r.max) / 2;
    return null;
  }
  function cropWater(crop) {
    if (!crop) return null;
    return midOf(crop.water_need_mm) ?? midOf(crop.water_mm);
  }
  function cropCycle(crop) {
    if (!crop) return null;
    const v = midOf(crop.cycle_days_fao) ?? midOf(crop.cycle_days)
      ?? (crop.stage_days && isNum(crop.stage_days.total) ? crop.stage_days.total : null);
    return isNum(v) && v > 0 ? Math.round(v) : null;
  }

  /* "Needs" column of the crop check: preferred range, then the absolute
     range in brackets, read from the band agro.js returns. */
  function needText(b) {
    const r = (x) => (Array.isArray(x) && isNum(x[0]) && isNum(x[1]))
      ? numv(x[0]) + RSEP() + numv(x[1]) : null;
    const o = r(b.optimal), a = r(b.absolute);
    const u = b.unit ? ' ' + esc(b.unit) : '';
    if (!o && !a) return '';
    return esc(o || a) + u + (o && a ? ' <span style="color:var(--faint)">(' + esc(a) + ')</span>' : '');
  }

  function dailyDemand(crop) {
    const w = cropWater(crop), c = cropCycle(crop);
    return (isNum(w) && isNum(c)) ? w / c : null;
  }

  function sec3() {
    const cl = (ST.site && ST.site.climate) ? ST.site.climate : null;
    if (!cl) {
      return pending('past') ? loadingBlock() : note(T('s3.nopast'));
    }
    const past = daily(cl.past);
    const fc = daily(cl.forecast);
    const crop = chosenCrop();
    const demand = dailyDemand(crop);

    /* ---- PAST --------------------------------------------------------- */
    let pastHtml;
    const ys = past ? yearly(past) : null;
    if (!ys) {
      pastHtml = pending('past') ? loadingBlock() : note(T('s3.nopast'));
    } else {
      const full = ys.filter((y) => y.full);
      const rows = [];
      rows.push(kv(T('s3.rainmean'), full.length
        ? fmt(mean(full.map((y) => y.rain)), 0) + ' mm' : cell(null, T('s3.nopast'))));
      rows.push(kv(T('s3.tempmean'), full.length && full.some((y) => isNum(y.temp))
        ? fmt(mean(full.map((y) => y.temp)), 1) + ' C' : cell(null, T('nodata'))));
      rows.push(kv(T('s3.yearsused'), full.length + ' ' + T('years')));
      const tbl = '<table class="t" style="margin-top:8px"><thead><tr>'
        + '<th>' + esc(T('ax.year')) + '</th>'
        + '<th class="num">' + esc(T('ax.rainyear')) + '</th>'
        + '<th class="num">' + esc(T('ax.temp')) + '</th>'
        + '<th>' + esc(T('days')) + '</th></tr></thead><tbody>'
        + ys.slice(-12).map((y) => '<tr><td class="mono">' + y.year + '</td>'
          + '<td class="num">' + fmt(y.rain, 0) + '</td>'
          + '<td class="num">' + cell(fmt(y.temp, 1), T('nodata')) + '</td>'
          + '<td class="mono" style="color:var(--faint)">' + y.days
          + (y.full ? '' : ' <span title="' + esc(T('s3.partial')) + '">*</span>')
          + '</td></tr>').join('')
        + '</tbody></table>';
      pastHtml = dl(rows) + tbl + '<div class="ar-chart" id="ar-ch-past"></div>';
    }

    /* ---- NOW ---------------------------------------------------------- */
    let nowHtml;
    if (!past) {
      nowHtml = pending('past') ? loadingBlock() : note(T('s3.nonow'));
    } else {
      const last = past.dates.filter(Boolean).sort((a, b) => a - b).pop();
      const rain = col(past, K.rain);
      const tmeanC = fixTemp(col(past, K.tmean) || null);
      const thisYear = last ? last.getUTCFullYear() : null;
      const doyMax = last ? doyOf(last) : null;
      const byYear = (isNum(doyMax)) ? rainByYearToDoy(past, doyMax) : null;
      const ytd = byYear && byYear.has(thisYear) ? byYear.get(thisYear).sum : null;
      let usual = null;
      if (byYear) {
        const others = [];
        byYear.forEach((v, y) => {
          if (y !== thisYear && v.days >= doyMax * 0.9) others.push(v.sum);
        });
        if (others.length) usual = mean(others);
      }
      /* Last 30 days of the archive. */
      const idxs = [];
      for (let i = 0; i < past.n; i++) {
        const d = past.dates[i];
        if (d && last && (last - d) <= 29 * DAY) idxs.push(i);
      }
      const r30 = rain ? sum(idxs.map((i) => rain[i])) : null;
      const t30 = tmeanC ? mean(idxs.map((i) => tmeanC.v[i])) : null;

      let sinceRain = null;
      const pd = ST.plantDate ? toDate(ST.plantDate) : null;
      if (pd && rain && last && pd <= last) {
        let s = 0, hit = 0;
        for (let i = 0; i < past.n; i++) {
          const d = past.dates[i];
          if (d && d >= pd && isNum(rain[i])) { s += rain[i]; hit += 1; }
        }
        if (hit) sinceRain = s;
      }

      const rows = [];
      rows.push(kv(T('s3.ytd'), isNum(ytd) ? '<b>' + fmt(ytd, 0) + '</b> mm'
        : cell(null, T('s3.nonow'))));
      rows.push(kv(T('s3.ytdusual'), isNum(usual) ? fmt(usual, 0) + ' mm'
        : cell(null, T('s3.nopast'))));
      if (isNum(ytd) && isNum(usual)) {
        const diff = ytd - usual;
        const colr = diff < 0 ? 'var(--warn)' : 'var(--ok)';
        rows.push(kv(T('s3.ytddiff'), '<span style="color:' + colr + '">'
          + (diff > 0 ? '+' : '') + fmt(diff, 0) + ' mm</span>'));
      }
      rows.push(kv(T('s3.last30'), isNum(r30) ? fmt(r30, 0) + ' mm' : cell(null, T('nodata'))));
      rows.push(kv(T('s3.t30'), isNum(t30) ? fmt(t30, 1) + ' C' : cell(null, T('nodata'))));
      if (isNum(sinceRain)) rows.push(kv(T('s3.sinceplant'), fmt(sinceRain, 0) + ' mm'));
      rows.push(kv(T('s3.upto'), last ? dateText(last) : cell(null, T('nodata'))));
      nowHtml = dl(rows) + '<div class="ar-chart" id="ar-ch-now"></div>';
    }

    /* ---- NEXT --------------------------------------------------------- */
    let nextHtml;
    if (!fc) {
      nextHtml = note(T('s3.nonext'));
    } else {
      const rain = col(fc, K.rain);
      const tx = fixTemp(col(fc, K.tmax) || null);
      const tn = fixTemp(col(fc, K.tmin) || null);
      const rows = [];
      rows.push(kv(T('s3.next16'), rain ? '<b>' + fmt(sum(rain), 0) + '</b> mm'
        : cell(null, T('nodata'))));
      rows.push(kv(T('s3.wet'), rain
        ? String(rain.filter((x) => isNum(x) && x > 5).length) + ' / ' + fc.n
        : cell(null, T('nodata'))));
      rows.push(kv(T('s3.nextmax'), tx && isNum(maxOf(tx.v)) ? fmt(maxOf(tx.v), 1) + ' C'
        : cell(null, T('nodata'))));
      rows.push(kv(T('s3.nextmin'), tn && isNum(minOf(tn.v)) ? fmt(minOf(tn.v), 1) + ' C'
        : cell(null, T('nodata'))));
      nextHtml = dl(rows) + '<div class="ar-chart" id="ar-ch-next"></div>';
    }

    /* ---- WATER BALANCE ------------------------------------------------ */
    const balRows = [];
    balRows.push(kv(T('s5.crop'), crop
      ? esc(lang() === 'id' ? (crop.name_id || crop.name_en) : (crop.name_en || crop.name_id))
      : cell(null, T('s5.nocrops'))));
    balRows.push(kv(T('s3.demand'), isNum(demand) ? fmt(demand, 1) + ' mm / ' + T('day')
      : cell(null, T('s5.nocrops'))));
    let balNext = null;
    if (fc && isNum(demand)) {
      const rain = col(fc, K.rain);
      if (rain) balNext = sum(rain) - demand * fc.n;
    }
    balRows.push(kv(T('s3.balnext'), isNum(balNext)
      ? '<span style="color:' + (balNext < 0 ? 'var(--bad)' : 'var(--ok)') + '">'
        + (balNext > 0 ? '+' : '') + fmt(balNext, 0) + ' mm</span>'
      : cell(null, fc ? T('s5.nocrops') : T('s3.nonext'))));

    /* Flood, only if the live module sent it. */
    const fl = daily(cl.flood);
    const flRows = [];
    if (fl) {
      const q = col(fl, K.flow);
      if (q) {
        const lastIdx = q.map((v, i) => (isNum(v) ? i : -1)).filter((i) => i >= 0).pop();
        flRows.push(kv(T('s3.floodnow'), isNum(q[lastIdx])
          ? fmt(q[lastIdx], 1) + ' m3/s' : cell(null, T('nodata'))));
        flRows.push(kv(T('s3.floodmax'), isNum(maxOf(q)) ? fmt(maxOf(q), 1) + ' m3/s'
          : cell(null, T('nodata'))));
      }
    }

    return '<div class="ar-grid3">'
      + '<div class="ar-cellbox">' + sub(T('s3.past') + ', ' + T('s3.pastsub')) + pastHtml + '</div>'
      + '<div class="ar-cellbox">' + sub(T('s3.now') + ', ' + T('s3.nowsub')) + nowHtml + '</div>'
      + '<div class="ar-cellbox">' + sub(T('s3.next') + ', ' + T('s3.nextsub')) + nextHtml + '</div>'
      + '</div>'
      + '<div style="margin-top:12px">' + sub(T('s3.bal') + ', ' + T('s3.balsub'))
      + dl(balRows) + '<div class="ar-chart" id="ar-ch-bal"></div>'
      + note(T('s3.balnote')) + '</div>'
      + (flRows.length
        ? '<div style="margin-top:12px">' + sub(T('s3.flood')) + dl(flRows)
          + note(T('s3.floodnote')) + '</div>'
        : '');
  }

  /* ===================================================================
     15. SECTION 4, SUNLIGHT
     =================================================================== */
  function sec4() {
    const cl = (ST.site && ST.site.climate) ? ST.site.climate : null;
    const fc = cl ? daily(cl.forecast) : null;
    const past = cl ? daily(cl.past) : null;
    const src = fc && (col(fc, K.rad) || col(fc, K.sun)) ? fc : past;
    if (!src) return (pending('forecast') || pending('past')) ? loadingBlock() : note(T('s4.none'));

    const radRaw = col(src, K.rad);
    const sunRaw = col(src, K.sun);
    if (!radRaw && !sunRaw) {
      return note(T('s4.none'));
    }
    const rad = radRaw ? fixRad(radRaw) : null;
    const sn = sunRaw ? fixSun(sunRaw) : null;

    /* Use the tail of the series, so the figures describe now and soon. */
    const keep = Math.min(src.n, 30);
    const from = src.n - keep;
    const radW = rad ? rad.v.slice(from) : null;
    const sunW = sn ? sn.v.slice(from) : null;

    const rows = [];
    rows.push(kv(T('s4.rad'), radW && isNum(mean(radW))
      ? '<b>' + fmt(mean(radW), 1) + '</b> MJ/m2' : cell(null, T('nodata'))));
    rows.push(kv(T('s4.radrange'), radW && isNum(minOf(radW))
      ? fmt(minOf(radW), 1) + RSEP() + fmt(maxOf(radW), 1) + ' MJ/m2'
      : cell(null, T('nodata'))));
    rows.push(kv(T('s4.sun'), sunW && isNum(mean(sunW))
      ? '<b>' + fmt(mean(sunW), 1) + '</b> h' : cell(null, T('nodata'))));
    rows.push(kv(T('s4.sunrange'), sunW && isNum(minOf(sunW))
      ? fmt(minOf(sunW), 1) + RSEP() + fmt(maxOf(sunW), 1) + ' h'
      : cell(null, T('nodata'))));

    const notes = [];
    if (sn && sn.converted) notes.push(T('s4.unitsun'));
    if (rad && rad.converted) notes.push(T('s4.unitrad'));

    return dl(rows) + say(T('s4.mean'))
      + '<div class="ar-chart" id="ar-ch-sun"></div>'
      + (notes.length ? note(notes.join(' ')) : '');
  }

  /* ===================================================================
     16. SECTION 5, WHAT TO GROW
     =================================================================== */
  function cropName(c) {
    if (!c) return '';
    return lang() === 'id' ? (c.name_id || c.name_en || c.id) : (c.name_en || c.name_id || c.id);
  }

  function verdictColour(s) {
    const v = String(s === null || s === undefined ? '' : s).toLowerCase();
    if (/unsuit|not suit|too |poor|bad|fail|outside|tidak|buruk|kurang|terlalu/.test(v)) {
      return 'var(--bad)';
    }
    if (/marginal|border|near|fair|ok\b|cukup|sedang|agak|hampir/.test(v)) return 'var(--warn)';
    if (/good|ideal|optimal|best|suitable|within|yes|cocok|baik|sesuai|dalam/.test(v)) {
      return 'var(--ok)';
    }
    return 'var(--dim)';
  }

  function scoreOf(suit) {
    if (!suit) return null;
    const s = suit.score;
    if (!isNum(s)) return null;
    /* A score may arrive as a share of one or as a percentage. */
    return s <= 1 ? { pct: s * 100, fraction: true } : { pct: s, fraction: false };
  }

  function verdictWords(pct) {
    if (!isNum(pct)) return T('s5.v.none');
    if (pct >= 75) return T('s5.v.good');
    if (pct >= 50) return T('s5.v.ok');
    if (pct >= 25) return T('s5.v.weak');
    return T('s5.v.bad');
  }

  function cropForm() {
    const crops = (window.Agro && Array.isArray(window.Agro.CROPS)) ? window.Agro.CROPS : [];
    if (!crops.length) return note(T('s5.nocrops'));
    const chosen = chosenCrop();
    const opts = crops.map((c) => '<option value="' + esc(c.id) + '"'
      + (chosen && String(c.id) === String(chosen.id) ? ' selected' : '') + '>'
      + esc(cropName(c)) + '</option>').join('');
    return '<div class="ar-ctl">'
      + '<div class="ar-f"><label for="ar-crop">' + esc(T('s5.crop')) + '</label>'
      + '<select id="ar-crop">' + opts + '</select></div>'
      + '<div class="ar-f"><label for="ar-date">' + esc(T('s5.plant')) + '</label>'
      + '<input type="date" id="ar-date" value="' + esc(ST.plantDate || '') + '"></div>'
      + '<div class="ar-f"><label for="ar-ha">' + esc(T('s5.area')) + '</label>'
      + '<input type="number" id="ar-ha" min="0.01" step="0.01" value="'
      + esc(isNum(ST.areaHa) ? ST.areaHa : '') + '"></div>'
      + '</div>';
  }

  function cropOut() {
    const crop = chosenCrop();
    if (!crop) return note(T('s5.nocrops'));
    const A = window.Agro || {};
    const cname = cropName(crop);

    /* ---- suitability -------------------------------------------------- */
    let suit = null, suitErr = null;
    if (typeof A.suitability === 'function' && ST.site) {
      try {
        suit = A.suitability(ST.site, crop.id);
      } catch (e) {
        suitErr = (e && e.message) ? e.message : String(e);
      }
    }
    const sc = scoreOf(suit);
    let html = '';

    if (sc) {
      const colr = sc.pct >= 75 ? 'var(--ok)' : (sc.pct >= 50 ? 'var(--warn)' : 'var(--bad)');
      html += '<div class="ar-score"><b>' + fmt(sc.pct, 0) + '</b><span>/ 100 '
        + esc(T('s5.score')) + '</span></div>'
        + '<div class="ar-bar"><i style="width:' + Math.max(0, Math.min(100, sc.pct)).toFixed(0)
        + '%;background:' + colr + '"></i></div>';
    } else {
      html += dl([kv(T('s5.score'), cell(null, suitErr || T('s5.v.none')))]);
    }

    /* Rows with no measured value are left out rather than shown as
       "unknown"; the count of left-out rows is stated once underneath. */
    const allBands = (suit && Array.isArray(suit.bands)) ? suit.bands : [];
    const bands = allBands.filter((b) => b.verdict !== 'unknown');
    const skipped = allBands.length - bands.length;
    if (bands.length) {
      html += '<table class="t" style="margin-top:10px"><thead><tr>'
        + '<th>' + esc(T('s5.factor')) + '</th>'
        + '<th>' + esc(T('s5.value')) + '</th>'
        + '<th>' + esc(T('s5.need')) + '</th>'
        + '<th>' + esc(T('s5.verdict')) + '</th>'
        + '<th>' + esc(T('s5.note')) + '</th></tr></thead><tbody>'
        + bands.map((b) => '<tr>'
          + '<td>' + esc(b.label || T('s5.f.' + b.factor)) + '</td>'
          + '<td class="mono">' + cell(isNum(b.value) ? numv(b.value) : b.value, T('nodata'))
          + '</td>'
          + '<td class="mono" style="color:var(--dim)">' + needText(b) + '</td>'
          + '<td style="color:' + verdictColour(b.verdict) + '">' + esc(T('s5.b.' + b.verdict))
          + '</td>'
          /* An empty note is a choice by the crop module, not a missing value,
             so it renders as an empty cell rather than as a dash. */
          + '<td style="white-space:normal;color:var(--faint)">'
          + (b.why ? esc(String(b.why)) : '')
          + '</td></tr>').join('')
        + '</tbody></table>';
    }
    if (skipped > 0) {
      html += note(T('s5.skipped').replace('{n}', String(skipped))
        + (pending('soil') || pending('past') ? ' ' + T('loading') + '.' : ''));
    }
    const lim = (suit && Array.isArray(suit.limiting)) ? suit.limiting : [];
    if (lim.length) {
      html += dl([kv(T('s5.limiting'), '<span style="color:var(--warn)">'
        + esc(lim.map((f) => T('s5.f.' + f)).join(', ')) + '</span>')], 'margin-top:10px');
    }

    /* ---- calendar ----------------------------------------------------- */
    const pd = ST.plantDate ? toDate(ST.plantDate) : null;
    const cyc = cropCycle(crop);
    const calRows = [];
    calRows.push(kv(T('s5.cycle'), isNum(cyc) ? cyc + ' ' + T('days')
      : cell(null, T('nodata'))));
    if (pd && isNum(cyc)) {
      const half = addDays(pd, Math.round(cyc / 2));
      const harvest = addDays(pd, cyc);
      const left = Math.round((harvest - new Date()) / DAY);
      calRows.push(kv(T('s5.calplant'), dateText(pd)));
      calRows.push(kv(T('s5.calhalf'), dateText(half)));
      calRows.push(kv(T('s5.calharvest'), '<b>' + esc(dateText(harvest)) + '</b>'));
      calRows.push(kv(T('s5.fromtoday'), String(left)));
    } else {
      calRows.push(kv(T('s5.calplant'), pd ? dateText(pd) : cell(null, T('s5.plant'))));
      calRows.push(kv(T('s5.calharvest'), cell(null, pd ? T('nodata') : T('s5.plant'))));
    }

    /* ---- water -------------------------------------------------------- */
    const need = cropWater(crop);
    const ha = isNum(ST.areaHa) ? ST.areaHa : null;
    /* One millimetre of water over one hectare is ten cubic metres. */
    const m3ha = isNum(need) ? need * 10 : null;
    const m3 = (isNum(m3ha) && isNum(ha)) ? m3ha * ha : null;
    const wRows = [];
    wRows.push(kv(T('s5.waterneed'), isNum(need) ? '<b>' + fmt(need, 0) + '</b> mm'
      : cell(null, T('nodata'))));
    wRows.push(kv(T('s5.waterm3ha'), isNum(m3ha) ? grouped(m3ha) + ' m3 / ha'
      : cell(null, T('nodata'))));
    wRows.push(kv(T('s5.waterm3'), isNum(m3)
      ? '<b>' + grouped(m3) + '</b> m3  (' + fmt(ha, 2) + ' ha)'
      : cell(null, isNum(ha) ? T('nodata') : T('s5.area'))));

    const cl = (ST.site && ST.site.climate) ? ST.site.climate : null;
    const past = cl ? daily(cl.past) : null;
    const clim = past ? rainClimatology(past) : null;
    const cr = (clim && pd && isNum(cyc)) ? climRain(clim, pd, cyc) : null;
    wRows.push(kv(T('s5.rainsupply'), cr ? fmt(cr.mm, 0) + ' mm  ('
      + cr.years + ' ' + T('years') + ')' : cell(null, T('s3.nopast'))));
    if (cr && isNum(need)) {
      const gap = need - cr.mm;
      wRows.push(kv(T('s5.irrsupply'), '<span style="color:'
        + (gap > 0 ? 'var(--amber)' : 'var(--ok)') + '">' + fmt(Math.max(0, gap), 0)
        + ' mm</span>'));
    }

    /* ---- verdict ------------------------------------------------------ */
    const vwords = verdictWords(sc ? sc.pct : null);
    const summary = (suit && typeof suit.summary === 'string' && suit.summary)
      ? suit.summary : null;
    html += '<div class="ar-grid" style="margin-top:12px">'
      + '<div>' + sub(T('s5.cal')) + dl(calRows) + '</div>'
      + '<div>' + sub(T('s5.water')) + dl(wRows)
      + (cr ? note(T('s5.rainmethod')) : '') + '</div>'
      + '</div>'
      + '<div class="ar-verdict">' + esc(vwords.replace(/\bthe crop\b/, cname)
        .replace(/\btanaman ini\b/, cname)) + (summary ? ' ' + esc(summary) : '') + '</div>'
      + note(T('s5.honest'));

    const reqSrc = crop.source || crop.source_url;
    if (reqSrc) {
      const url = crop.source_url && /^https?:\/\//.test(String(crop.source_url))
        ? String(crop.source_url) : null;
      html += note(T('s5.reqsrc') + ' ' + String(crop.source || url));
      if (url) {
        html += '<p class="ar-note keep"><a href="' + esc(url) + '" target="_blank" '
          + 'rel="noopener noreferrer" style="color:var(--dim)">' + esc(url) + '</a></p>';
      }
    }

    /* ---- rice gets the TailGuard model on top -------------------------- */
    const rc = riceCrop();
    if (rc && String(rc.id) === String(crop.id)) html += riceExtra();
    return html;
  }

  function riceExtra() {
    const st = TG().state || {};
    const m = st.model || null;
    let body;
    if (!m || !m.best) {
      body = note(T('s5.modelnone'));
    } else {
      const rows = [];
      rows.push(kv(T('s5.model'), cell(m.best.model, T('nodata'))));
      rows.push(kv(T('s5.auc'), isNum(m.best.auc)
        ? fmt(m.best.auc, 3) + (Array.isArray(m.best.ci95) && m.best.ci95.every(isNum)
          ? '  (95% CI ' + fmt(m.best.ci95[0], 3) + ', ' + fmt(m.best.ci95[1], 3) + ')' : '')
        : cell(null, T('nodata'))));
      rows.push(kv(T('s5.cutoff'), cell(m.feature_cutoff, T('nodata'))));
      const f = (ST.ctx && Array.isArray(ST.ctx.fields)) ? ST.ctx.fields : [];
      const risks = f.map((p) => p.risk).filter(isNum);
      rows.push(kv(T('s6.risk'), risks.length ? fmt(mean(risks), 3)
        : cell(null, T('s6.empty.2'))));
      body = dl(rows)
        + (m.validation_note ? note(String(m.validation_note)) : '')
        + note(T('s5.ricenote'));
    }
    return '<div style="margin-top:14px;border-top:1px solid var(--line);padding-top:10px">'
      + sub(T('s5.rice')) + body + '</div>';
  }

  /* ===================================================================
     17. SECTION 6, THIS LAND IN OUR SATELLITE STUDY
     =================================================================== */
  function nearestField() {
    const st = TG().state || {};
    const props = Array.isArray(st.props) ? st.props : [];
    const c = ST.geom ? ST.geom.centre : (ST.ctx ? ST.ctx.centre : null);
    if (!props.length || !c) return null;
    let best = null;
    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (!isNum(p.lat) || !isNum(p.lon)) continue;
      const d = haversine(c, { lat: p.lat, lon: p.lon });
      if (!best || d < best.m) best = { m: d, p: p };
    }
    return best;
  }

  function insideStudy() {
    const st = TG().state || {};
    const bb = st.manifest ? st.manifest.aoi_bbox_w_s_e_n : null;
    const c = ST.geom ? ST.geom.centre : null;
    if (!Array.isArray(bb) || bb.length < 4 || !c) return null;
    return c.lon >= bb[0] && c.lon <= bb[2] && c.lat >= bb[1] && c.lat <= bb[3];
  }

  function sec6() {
    const f = (ST.ctx && Array.isArray(ST.ctx.fields)) ? ST.ctx.fields : [];

    /* ---- the case that matters most, nothing sampled inside ----------- */
    if (!f.length) {
      const near = nearestField();
      const ins = insideStudy();
      const rows = [];
      if (near) {
        rows.push(kv(T('s6.nearest'), near.m < 1000
          ? fmt(near.m, 0) + ' m' : fmt(near.m / 1000, 2) + ' km'));
        rows.push(kv(T('s6.nearestid'), esc(String(near.p.point_id))));
        rows.push(kv(T('s6.nearestrisk'), isNum(near.p.risk) ? fmt(near.p.risk, 3)
          : cell(null, T('s6.empty.2'))));
      } else {
        rows.push(kv(T('s6.nearest'), cell(null, T('s6.nofields'))));
      }
      return emptyState(T('s6.empty.tag'), T('s6.empty.1'))
        + '<div style="padding:0 0 4px">'
        + say(T('s6.empty.2'))
        + say(T('s6.empty.3'))
        + (ins === null ? '' : say(ins ? T('s6.inside') : T('s6.outside')))
        + dl(rows, 'margin-top:10px')
        + note(T('s6.nearestnote'))
        + '</div>';
    }

    /* ---- measured values at the sampled fields ------------------------ */
    const lab = f.filter((p) => p.is_labelled === true || p.is_labelled === 1);
    const failed = lab.filter((p) => p.failed_2023 === 1);
    const never = f.filter((p) => p.outcome_2023 === 'never_planted');
    const risks = f.map((p) => p.risk).filter(isNum);
    const top = f.filter((p) => isNum(p.risk)).sort((a, b) => b.risk - a.risk)[0];
    const noLab = ST.ctx && ST.ctx.hasLabels === false;
    const noModel = ST.ctx && ST.ctx.hasModel === false;

    const rows = [];
    rows.push(kv(T('s6.n'), String(f.length)));
    rows.push(kv(T('s6.labelled'), String(lab.length)));
    rows.push(kv(T('s6.failed'), lab.length ? String(failed.length)
      : cell(null, noLab ? T('s6.nolabels') : T('s6.nolabelled'))));
    rows.push(kv(T('s6.rate'), lab.length
      ? (100 * failed.length / lab.length).toFixed(1) + ' %'
      : cell(null, noLab ? T('s6.nolabels') : T('s6.nolabelled'))));
    rows.push(kv(T('s6.never'), String(never.length)));
    rows.push(kv(T('s6.risk'), risks.length ? fmt(mean(risks), 3)
      : cell(null, noModel ? T('s5.modelnone') : T('nodata'))));
    rows.push(kv(T('s6.maxrisk'), top ? esc(String(top.point_id)) + '  ' + fmt(top.risk, 3)
      : cell(null, noModel ? T('s5.modelnone') : T('nodata'))));

    const rows2 = [];
    rows2.push(statRow(T('s6.pos'), stat(f.map((p) => p.head_tail_position), 2), ''));
    rows2.push(statRow(T('s6.hac'), stat(f.map((p) => p.height_above_canal_m), 1), 'm'));
    rows2.push(statRow(T('s6.elev'), stat(f.map((p) => p.elevation_m), 1), 'm'));
    rows2.push(statRow(T('s6.dist'), stat(f.map((p) => p.distance_to_canal_m), 0), 'm'));
    rows2.push(statRow(T('s6.plant'), stat(f.map((p) => p.planting_doy_2023), 0), 'doy'));

    return '<div class="ar-grid">'
      + '<div>' + dl(rows) + '</div>'
      + '<div>' + dl(rows2) + '</div>'
      + '</div>'
      + '<div class="ar-grid" style="margin-top:4px">'
      + '<div>' + sub(T('s6.ndvi')) + '<div class="ar-chart tall" id="ar-ch-ndvi"></div></div>'
      + '<div>' + sub(T('s6.plantchart'))
      + '<div class="ar-chart tall" id="ar-ch-plant"></div></div>'
      + '</div>'
      + note(T('s6.note'));
  }

  /* ===================================================================
     18. SECTION 7, THE LINE TO READ OUT
     =================================================================== */
  function buildSayLine() {
    const g = ST.geom;
    const parts = [];
    const unk = T('s7.unknown');

    if (g) {
      parts.push(T('s7.s1') + ' ' + g.ha.toFixed(g.ha < 10 ? 2 : 1) + ' ' + T('s7.s2')
        + ' ' + coordText(g.centre) + '.');
    }

    if (ST.status === 'ready') {
      const soil = ST.site ? ST.site.soil : null;
      const fr = fractions(soil);
      const tex = (fr && fr.ok) ? usdaTexture(fr.sand, fr.silt, fr.clay) : null;
      const texName = tex && TEXTURE[tex] ? (TEXTURE[tex][lang()] || TEXTURE[tex].en) : null;
      const ph = soilPh(soil);
      if (texName || ph) {
        /* Say only the parts that were measured. */
        if (texName && ph) {
          parts.push(T('s7.s3') + ' ' + texName + ' ' + T('s7.s4') + ' ' + fmt(ph.v, 1) + '.');
        } else if (texName) {
          parts.push(T('s7.s3') + ' ' + texName + '.');
        } else {
          parts.push(T('s7.s4b') + ' ' + fmt(ph.v, 1) + '.');
        }
      }
      const cl = ST.site ? ST.site.climate : null;
      const past = cl ? daily(cl.past) : null;
      const ys = past ? yearly(past) : null;
      const full = ys ? ys.filter((y) => y.full) : [];
      if (full.length) {
        parts.push(T('s7.s5') + ' ' + grouped(mean(full.map((y) => y.rain))) + ' mm.');
      }
      const fc = cl ? daily(cl.forecast) : null;
      const fr16 = fc ? col(fc, K.rain) : null;
      if (fr16) parts.push(T('s7.s6') + ' ' + fmt(sum(fr16), 0) + ' mm.');
    }

    const crop = chosenCrop();
    const pd = ST.plantDate ? toDate(ST.plantDate) : null;
    if (crop) {
      const need = cropWater(crop);
      const ha = isNum(ST.areaHa) ? ST.areaHa : null;
      const m3 = (isNum(need) && isNum(ha)) ? need * 10 * ha : null;
      /* Only clauses with a real number are spoken. A missing value drops
         its clause instead of reading out "unknown". */
      if (isNum(need)) {
        parts.push(T('s7.s7') + ' ' + cropName(crop)
          + (pd ? ' ' + T('s7.s8') + ' ' + dateText(pd) : '')
          + ' ' + T('s7.s9') + ' ' + grouped(need) + ' mm'
          + (isNum(m3) && isNum(ha)
            ? ' ' + T('s7.s10') + ' ' + grouped(m3) + ' ' + T('s7.s11') + ' ' + fmt(ha, 2)
              + ' ' + T('s7.s12')
            : '.'));
      }
      const cyc = cropCycle(crop);
      if (pd && isNum(cyc)) {
        parts.push(T('s7.s13') + ' ' + dateText(addDays(pd, cyc)) + '.');
      }
    }
    return parts.join(' ');
  }

  function sec7() {
    ST.sayLine = buildSayLine();
    return '<p class="ar-big" id="ar-sayline">' + esc(ST.sayLine) + '</p>'
      + '<p style="margin-top:10px"><button class="btn" id="ar-copy">'
      + esc(T('copy')) + '</button></p>';
  }

  /* ===================================================================
     19. CHARTS
     Each chart carries axis labels with units. uPlot is reached through
     window.TG.mkChart so the look matches the rest of the terminal.
     =================================================================== */
  function chart(id, opts, data) {
    const host = document.getElementById(id);
    if (!host) return;
    const mk = TG().mkChart;
    if (typeof mk !== 'function' || typeof window.uPlot === 'undefined') {
      host.innerHTML = note(T('nochart'));
      return;
    }
    try {
      mk(id, opts, data);
    } catch (e) {
      host.innerHTML = note(T('nochart') + ' ' + ((e && e.message) || ''));
    }
  }

  const bars = (w) => (typeof window.uPlot !== 'undefined'
    ? window.uPlot.paths.bars({ size: [w || 0.6, 20] }) : undefined);

  function labelAxis(labels) {
    return axis({
      label: T('ax.date'),
      values: (u, splits) => splits.map((v) => {
        const i = Math.round(v);
        return (i >= 0 && i < labels.length && Math.abs(v - i) < 0.001) ? labels[i] : '';
      }),
    });
  }

  function drawCharts() {
    if (ST.status === 'ready') {
      drawClimateCharts();
      drawSunChart();
    }
    drawStudyCharts();
  }

  function drawClimateCharts() {
    const cl = (ST.site && ST.site.climate) ? ST.site.climate : null;
    if (!cl) return;
    const past = daily(cl.past);
    const fc = daily(cl.forecast);

    /* PAST, rain bars per year with the mean temperature on top. */
    const ys = past ? yearly(past) : null;
    if (ys) {
      const full = ys.filter((y) => y.full);
      const use = full.length ? full : ys;
      const xs = use.map((y, i) => i);
      const labels = use.map((y) => String(y.year));
      chart('ar-ch-past', {
        cursor: { y: false },
        scales: { x: { time: false } },
        axes: [
          axis({
            label: T('ax.year'),
            values: (u, splits) => splits.map((v) => {
              const i = Math.round(v);
              return (i >= 0 && i < labels.length && Math.abs(v - i) < 0.001) ? labels[i] : '';
            }),
          }),
          axis({ label: T('ax.rainyear') }),
          axis({ scale: 'C', side: 1, label: T('ax.temp') }),
        ],
        series: [{},
          {
            label: T('s3.rainyear'), stroke: '#4a7fb5', fill: 'rgba(74,127,181,0.38)',
            width: 1, paths: bars(0.55),
          },
          { label: T('s3.tempmean'), stroke: '#ffb000', width: 1.6, scale: 'C', spanGaps: true },
        ],
      }, [xs, use.map((y) => y.rain), use.map((y) => y.temp)]);
    }

    /* NOW, this year month by month against the archive average. */
    if (past) {
      const last = past.dates.filter(Boolean).sort((a, b) => a - b).pop();
      const yr = last ? last.getUTCFullYear() : null;
      const cur = isNum(yr) ? monthlyRain(past, yr) : null;
      const nor = monthlyNormal(past);
      if (cur || nor) {
        const labels = MONTHS[lang()] || MONTHS.en;
        const xs = labels.map((m, i) => i);
        chart('ar-ch-now', {
          cursor: { y: false },
          scales: { x: { time: false } },
          axes: [
            axis({
              label: T('ax.month'),
              values: (u, splits) => splits.map((v) => {
                const i = Math.round(v);
                return (i >= 0 && i < 12 && Math.abs(v - i) < 0.001) ? labels[i] : '';
              }),
            }),
            axis({ label: T('ax.rainmonth') }),
          ],
          series: [{},
            {
              label: T('thisyear'), stroke: '#4a7fb5', fill: 'rgba(74,127,181,0.38)',
              width: 1, paths: bars(0.5),
            },
            { label: T('usual'), stroke: '#ffb000', width: 1.6, spanGaps: true },
          ],
        }, [xs, cur ? cur.mm : new Array(12).fill(null), nor || new Array(12).fill(null)]);
      }
    }

    /* NEXT, the daily forecast. */
    if (fc) {
      const rain = col(fc, K.rain);
      const tx = fixTemp(col(fc, K.tmax) || null);
      const labels = fc.dates.map((d) => (d ? shortDate(d) : ''));
      const xs = labels.map((x, i) => i);
      chart('ar-ch-next', {
        cursor: { y: false },
        scales: { x: { time: false } },
        axes: [labelAxis(labels), axis({ label: T('ax.rainday') }),
          axis({ scale: 'C', side: 1, label: T('ax.temp') })],
        series: [{},
          {
            label: T('s3.rainyear'), stroke: '#4a7fb5', fill: 'rgba(74,127,181,0.38)',
            width: 1, paths: bars(0.5),
          },
          { label: T('s3.nextmax'), stroke: '#ffb000', width: 1.6, scale: 'C', spanGaps: true },
        ],
      }, [xs, rain || new Array(fc.n).fill(null),
        tx ? tx.v : new Array(fc.n).fill(null)]);

      /* The running water balance over the same days. */
      const demand = dailyDemand(chosenCrop());
      if (rain && isNum(demand)) {
        let acc = 0;
        const bal = rain.map((r) => {
          acc += (isNum(r) ? r : 0) - demand;
          return acc;
        });
        chart('ar-ch-bal', {
          cursor: { y: false },
          scales: { x: { time: false } },
          axes: [labelAxis(labels), axis({ label: T('ax.balmm') })],
          series: [{},
            { label: T('s3.bal'), stroke: '#ffb000', width: 1.8, spanGaps: true },
            { label: '0', stroke: '#5d6673', width: 1, dash: [4, 3] },
          ],
        }, [xs, bal, xs.map(() => 0)]);
      }
    }
  }

  function drawSunChart() {
    const cl = (ST.site && ST.site.climate) ? ST.site.climate : null;
    if (!cl) return;
    const fc = daily(cl.forecast);
    const past = daily(cl.past);
    const src = (fc && (col(fc, K.rad) || col(fc, K.sun))) ? fc : past;
    if (!src) return;
    const radRaw = col(src, K.rad);
    const sunRaw = col(src, K.sun);
    if (!radRaw && !sunRaw) return;
    const rad = radRaw ? fixRad(radRaw) : null;
    const sn = sunRaw ? fixSun(sunRaw) : null;
    const keep = Math.min(src.n, 30);
    const from = src.n - keep;
    const labels = src.dates.slice(from).map((d) => (d ? shortDate(d) : ''));
    const xs = labels.map((x, i) => i);
    chart('ar-ch-sun', {
      cursor: { y: false },
      scales: { x: { time: false } },
      axes: [labelAxis(labels), axis({ label: T('ax.rad') }),
        axis({ scale: 'h', side: 1, label: T('ax.sun') })],
      series: [{},
        {
          label: T('s4.rad'), stroke: '#ffb000', fill: 'rgba(255,176,0,0.22)',
          width: 1.6, spanGaps: true,
        },
        { label: T('s4.sun'), stroke: '#35997a', width: 1.6, scale: 'h', spanGaps: true },
      ],
    }, [xs, rad ? rad.v.slice(from) : xs.map(() => null),
      sn ? sn.v.slice(from) : xs.map(() => null)]);
  }

  function drawStudyCharts() {
    const f = (ST.ctx && Array.isArray(ST.ctx.fields)) ? ST.ctx.fields : [];
    if (!f.length) return;
    const st = TG().state || {};
    const series = st.series || {};

    const curve = (year) => {
      const acc = new Map();
      f.forEach((p) => {
        const ser = (series[p.point_id] || {}).ndvi || [];
        ser.forEach((r) => {
          const v = r[1];
          if (!isNum(v)) return;
          const d = toDate(r[0]);
          if (!d || d.getUTCFullYear() !== year) return;
          const doy = doyOf(d);
          const cur = acc.get(doy) || [0, 0];
          acc.set(doy, [cur[0] + v, cur[1] + 1]);
        });
      });
      const xs = [...acc.keys()].sort((a, b) => a - b);
      return [xs, xs.map((x) => acc.get(x)[0] / acc.get(x)[1])];
    };
    const a = curve(2022), b = curve(2023);
    const xs = Array.from(new Set(a[0].concat(b[0]))).sort((x, y) => x - y);
    if (xs.length) {
      const look = (s) => {
        const m = new Map();
        s[0].forEach((x, i) => m.set(x, s[1][i]));
        return xs.map((x) => (m.has(x) ? m.get(x) : null));
      };
      chart('ar-ch-ndvi', {
        cursor: { y: false },
        scales: { x: { time: false } },
        axes: [axis({ label: T('ax.doy') }), axis({ label: T('ax.ndvi') })],
        series: [{},
          { label: '2022', stroke: '#777e88', width: 1.4, spanGaps: true },
          { label: '2023', stroke: '#ffb000', width: 1.8, spanGaps: true },
        ],
      }, [xs, look(a), look(b)]);
    } else {
      const host = document.getElementById('ar-ch-ndvi');
      if (host) host.innerHTML = note(T('s6.nondvi'));
    }

    const bins = {};
    f.forEach((p) => {
      if (!isNum(p.planting_doy_2023)) return;
      const wk = Math.floor((p.planting_doy_2023 - 1) / 7) * 7 + 1;
      bins[wk] = (bins[wk] || 0) + 1;
    });
    const bx = Object.keys(bins).map(Number).sort((x, y) => x - y);
    if (bx.length) {
      chart('ar-ch-plant', {
        cursor: { y: false },
        scales: { x: { time: false } },
        axes: [axis({ label: T('ax.doy') }), axis({ label: T('ax.fields') })],
        series: [{},
          {
            label: '2023', stroke: '#ffb000', fill: 'rgba(255,176,0,0.40)',
            width: 1, paths: bars(0.5),
          },
        ],
      }, [bx, bx.map((x) => bins[x])]);
    } else {
      const host = document.getElementById('ar-ch-plant');
      if (host) host.innerHTML = note(T('s6.noplant'));
    }
  }

  /* ===================================================================
     20. PAINT AND WIRE
     =================================================================== */
  function paint() {
    if (!ST.el) return;
    const srcLive = ST.status === 'ready' ? T('srclive') : '';
    /* The shared report (js/report.js) covers all of Java with more sources.
       When it is on the page, offer it here too; the pilot report stays. */
    const full = window.TGReport && ST.ctx && Array.isArray(ST.ctx.bbox)
      ? '<p class="ar-full"><button type="button" class="btn" id="ar-full">' + esc(T('full')) + '</button></p>' : '';
    const html = '<div id="ar-root">' + full
      + section('s1', ICON.pin, T('s1.title'), T('srcbox'), sec1())
      + section('s2', ICON.soil, T('s2.title'), srcLive, liveBody(sec2))
      + section('s3', ICON.water, T('s3.title'), srcLive, liveBody(sec3))
      + section('s4', ICON.sun, T('s4.title'), srcLive, liveBody(sec4))
      + section('s5', ICON.seed, T('s5.title'), T('s5.sub'),
        cropForm() + '<div id="ar-crop-out">'
        + (ST.status === 'ready' || ST.status === 'noagro' || ST.status === 'error'
          ? cropOut() : loadingBlock()) + '</div>')
      + section('s6', ICON.sat, T('s6.title'), T('srcstudy'), sec6())
      + section('s7', ICON.speak, T('s7.title'), T('s7.sub'), sec7())
      + '</div>';
    ST.el.innerHTML = html;
    wire();
    drawCharts();
  }

  /** Repaint only the crop result and the read out line, so typing is safe. */
  function paintCrop() {
    const out = document.getElementById('ar-crop-out');
    if (out) out.innerHTML = (ST.status === 'loading' || ST.status === 'idle')
      ? loadingBlock() : cropOut();
    const line = document.getElementById('ar-sayline');
    if (line) {
      ST.sayLine = buildSayLine();
      line.textContent = ST.sayLine;
    }
    /* The water balance follows the chosen crop. */
    if (ST.status === 'ready') drawClimateCharts();
  }

  function wire() {
    const sel = document.getElementById('ar-crop');
    if (sel) {
      sel.addEventListener('change', () => {
        ST.cropId = sel.value;
        paintCrop();
      });
    }
    const dt = document.getElementById('ar-date');
    if (dt) {
      dt.addEventListener('change', () => {
        ST.plantDate = dt.value || null;
        paintCrop();
      });
    }
    const ha = document.getElementById('ar-ha');
    if (ha) {
      ha.addEventListener('change', () => {
        const v = parseFloat(ha.value);
        ST.areaHa = isNum(v) && v > 0 ? v : null;
        paintCrop();
      });
    }
    const full = document.getElementById('ar-full');
    if (full) {
      full.addEventListener('click', () => {
        const b = ST.ctx.bbox.map(Number);
        window.TGReport.open(document.body, { kind: 'area', bbox: b, center: [(b[1] + b[3]) / 2, (b[0] + b[2]) / 2], lang: lang(), year: 2026, cutoff: (window.JavaMap && JavaMap.state && JavaMap.state.cutoff) || localStorage.getItem('tg-cutoff') || '0601' });
      });
    }
    const retry = document.getElementById('ar-retry');
    if (retry) {
      retry.addEventListener('click', () => {
        ST.status = 'loading';
        paint();
        load(++ST.token);
      });
    }
    const copy = document.getElementById('ar-copy');
    if (copy) {
      copy.addEventListener('click', () => {
        const text = ST.sayLine || '';
        const done = () => { copy.textContent = T('copied'); };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, () => {});
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); done(); } catch (e) { /* nothing to do */ }
          document.body.removeChild(ta);
        }
      });
    }
  }

  /* ===================================================================
     21. LOAD
     =================================================================== */
  function load(token) {
    const A = window.Agro;
    if (!A || typeof A.fetchSite !== 'function') {
      ST.status = 'noagro';
      ST.error = null;
      paint();
      return;
    }
    const c = ST.geom ? ST.geom.centre : (ST.ctx ? ST.ctx.centre : null);
    if (!c || !isNum(c.lat) || !isNum(c.lon)) {
      ST.status = 'error';
      ST.error = 'no centre coordinates for this box';
      paint();
      return;
    }
    /* Paint each panel the moment its own source lands. The soil service and
     * the Overpass canal mirror are both routinely slow, and waiting for them
     * used to hold the weather, water and sunshine panels on "loading" long
     * after their data had arrived. Panels that are still waiting say so, by
     * reading site.available, which marks an unsettled source as loading. */
    Promise.resolve()
      .then(() => A.fetchSite({
        lat: c.lat,
        lon: c.lon,
        bbox: ST.ctx ? ST.ctx.bbox : null,
        onPartial: (partial) => {
          if (token !== ST.token) return;
          ST.site = partial;
          ST.status = 'ready';
          ST.error = null;
          paint();
        },
      }))
      .then((site) => {
        if (token !== ST.token) return;
        if (!site || typeof site !== 'object') throw new Error(T('err.empty'));
        ST.site = site;
        ST.status = 'ready';
        ST.error = null;
        paint();
      })
      .catch((e) => {
        if (token !== ST.token) return;
        ST.site = null;
        ST.status = 'error';
        ST.error = (e && e.message) ? e.message : String(e);
        paint();
      });
  }

  /* ===================================================================
     22. PUBLIC SURFACE
     =================================================================== */
  function render(container, ctx) {
    if (!container) return;
    injectCSS();
    ST.el = container;
    ST.ctx = ctx || {};
    ST.geom = boxGeom(ST.ctx.bbox) || (ST.ctx.centre
      ? { ha: NaN, kmX: NaN, kmY: NaN, centre: ST.ctx.centre } : null);
    if (ST.geom && !isNum(ST.geom.ha) && ST.ctx.centre) ST.geom.centre = ST.ctx.centre;
    ST.site = null;
    ST.error = null;
    ST.status = 'loading';
    ST.areaHa = (ST.geom && isNum(ST.geom.ha)) ? Math.round(ST.geom.ha * 100) / 100 : null;
    if (!ST.plantDate) ST.plantDate = todayISO();
    const crops = (window.Agro && Array.isArray(window.Agro.CROPS)) ? window.Agro.CROPS : [];
    if (ST.cropId && !crops.some((c) => String(c.id) === String(ST.cropId))) ST.cropId = null;
    paint();
    load(++ST.token);
  }

  function setCrop(cropId) {
    ST.cropId = cropId === null || cropId === undefined ? null : String(cropId);
    const sel = document.getElementById('ar-crop');
    if (sel && ST.cropId) sel.value = ST.cropId;
    paintCrop();
  }

  function getState() {
    const crop = chosenCrop();
    const soil = (ST.status === 'ready' && ST.site) ? ST.site.soil : null;
    const fr = fractions(soil);
    const tex = (fr && fr.ok) ? usdaTexture(fr.sand, fr.silt, fr.clay) : null;
    return {
      status: ST.status,
      error: ST.error,
      lang: lang(),
      bbox: ST.ctx ? ST.ctx.bbox : null,
      centre: ST.geom ? ST.geom.centre : null,
      hectares: ST.geom && isNum(ST.geom.ha) ? ST.geom.ha : null,
      fieldsInside: (ST.ctx && Array.isArray(ST.ctx.fields)) ? ST.ctx.fields.length : 0,
      hasSite: !!ST.site,
      cropId: crop ? crop.id : null,
      plantDate: ST.plantDate,
      areaHa: ST.areaHa,
      texture: tex,
      summary: ST.sayLine,
    };
  }

  window.AreaReport = { render: render, setCrop: setCrop, getState: getState };
}());
