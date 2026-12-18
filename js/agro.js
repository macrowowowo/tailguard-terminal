/* TailGuard - agro.js
 *
 * Purpose
 *   Give any selected point on Earth real agronomic data, using only free
 *   APIs that need no key and that send CORS headers, so a static page can
 *   call them straight from the browser.
 *
 * What this file does NOT do
 *   It does not predict yield. It compares the measured site against published
 *   crop requirements and shows the comparison. Nothing here is a trained
 *   model and nothing here is a guess.
 *
 * Rule followed everywhere in this file
 *   Every number in CROPS comes from a published source named in the record.
 *   Where a source has no number, the field is null. Nothing is invented.
 *
 * Endpoints used, all verified by curl on 2026-11-29 for lat -6.55 lon 108.27
 * (Indramayu, West Java). Each one returned real data, needed no API key, and
 * answered with "access-control-allow-origin: *".
 *
 *   SoilGrids v2.0 (ISRIC)   https://rest.isric.org/soilgrids/v2.0/properties/query
 *     Verified. Sends CORS "*" on success and on error. Warning, this service
 *     is rate limited to a few calls per minute per IP and answers HTTP 500
 *     (not 429) when the limit is hit, so this file retries with backoff and
 *     degrades to "soil not available" instead of throwing.
 *     Raw values are integers. The real value is raw / unit_measure.d_factor,
 *     and d_factor is read from the response, never hardcoded here.
 *     Confirmed in the response, for example bdod carries
 *     {"d_factor":100,"mapped_units":"cg/cm3","target_units":"kg/dm3"}.
 *
 *   Open-Meteo archive      https://archive-api.open-meteo.com/v1/archive
 *   Open-Meteo forecast     https://api.open-meteo.com/v1/forecast
 *   Open-Meteo elevation    https://api.open-meteo.com/v1/elevation
 *   Open-Meteo flood        https://flood-api.open-meteo.com/v1/flood
 *   Open-Meteo climate      https://climate-api.open-meteo.com/v1/climate
 *     All five verified, all keyless, all send CORS "*".
 *
 *   Overpass (OpenStreetMap) https://overpass-api.de/api/interpreter
 *     Verified, sends CORS "*". It sheds load under pressure by answering
 *     HTTP 406 or 429, so this file retries and degrades.
 */
(function () {
  'use strict';

  var VERSION = '1.0.0';

  /* Where the module attaches itself. In a browser this is window, which is
   * what the page uses. Under Node, used by agro.test.mjs, it is globalThis,
   * so the same file can be loaded and checked outside a browser. */
  var root = (typeof window !== 'undefined') ? window
    : (typeof globalThis !== 'undefined') ? globalThis : {};

  /* ------------------------------------------------------------------ *
   * 1. SOURCES
   * Every crop number and every formula points at one of these.
   * ------------------------------------------------------------------ */
  var SOURCES = {
    ecocrop: {
      id: 'ecocrop',
      title: 'FAO ECOCROP, crop ecological requirements database',
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/home',
      note: 'Fields used are TOPMN and TOPMX (optimal temperature), TMIN and '
        + 'TMAX (absolute temperature), ROPMN and ROPMX (optimal mean annual '
        + 'rainfall), RMIN and RMAX (absolute mean annual rainfall), PHOPMN '
        + 'and PHOPMX (optimal soil pH), PHMIN and PHMAX (absolute soil pH), '
        + 'GMIN and GMAX (crop cycle in days).'
    },
    fao_m3_t4: {
      id: 'fao_m3_t4',
      title: 'FAO Irrigation Water Management Training Manual 3, Table 4, '
        + 'indicative values of the total growing period',
      url: 'https://www.fao.org/4/s2022e/s2022e02.htm'
    },
    fao_m3_t5: {
      id: 'fao_m3_t5',
      title: 'FAO Irrigation Water Management Training Manual 3, Table 5, '
        + 'approximate values of seasonal crop water needs',
      url: 'https://www.fao.org/4/s2022e/s2022e02.htm'
    },
    fao_m3_t6: {
      id: 'fao_m3_t6',
      title: 'FAO Irrigation Water Management Training Manual 3, Chapter 3, '
        + 'Table 6, rainfall and effective rainfall',
      url: 'https://www.fao.org/4/s2022e/s2022e03.htm'
    },
    fao_m3_ch4: {
      id: 'fao_m3_ch4',
      title: 'FAO Irrigation Water Management Training Manual 3, Chapter 4, '
        + 'irrigation water needs',
      url: 'https://www.fao.org/4/S2022E/s2022e04.htm'
    },
    fao56_t12: {
      id: 'fao56_t12',
      title: 'FAO Irrigation and Drainage Paper 56, Table 12, single crop '
        + 'coefficients Kc',
      url: 'https://www.fao.org/4/x0490e/x0490e0b.htm'
    },
    fao56_t11: {
      id: 'fao56_t11',
      title: 'FAO Irrigation and Drainage Paper 56, Table 11, lengths of crop '
        + 'growth stages',
      url: 'https://www.fao.org/4/x0490e/x0490e0b.htm'
    },
    fao56_eq58: {
      id: 'fao56_eq58',
      title: 'FAO Irrigation and Drainage Paper 56, Chapter 6, equation 58, '
        + 'ETc = Kc x ETo',
      url: 'https://www.fao.org/4/x0490e/x0490e0b.htm'
    },
    fao_aez_lgp: {
      id: 'fao_aez_lgp',
      title: 'FAO agro-ecological zones method, length of growing period. '
        + 'The growing period runs while rainfall is at least half of '
        + 'potential evapotranspiration.',
      url: 'https://www.fao.org/4/w2962e/w2962e-03.htm'
    },
    etccdi_cdd: {
      id: 'etccdi_cdd',
      title: 'WMO ETCCDI climate index CDD, consecutive dry days, defined as '
        + 'the longest run of days with rainfall below 1 mm',
      url: 'https://etccdi.pacificclimate.org/list_27_indices.shtml'
    },
    mcmaster1997: {
      id: 'mcmaster1997',
      title: 'McMaster G S and Wilhelm W W 1997, Growing degree-days, one '
        + 'equation, two interpretations, Agricultural and Forest Meteorology '
        + '87, pages 291 to 300. Method 1 is used here.',
      url: 'https://doi.org/10.1016/S0168-1923(97)00027-0'
    },
    soilgrids: {
      id: 'soilgrids',
      title: 'ISRIC SoilGrids v2.0, global gridded soil property maps at 250 m',
      url: 'https://www.isric.org/explore/soilgrids'
    },
    open_meteo: {
      id: 'open_meteo',
      title: 'Open-Meteo, free weather and climate APIs. The archive is built '
        + 'on ERA5 and ERA5-Land reanalysis.',
      url: 'https://open-meteo.com/'
    },
    glofas: {
      id: 'glofas',
      title: 'Open-Meteo flood API, river discharge from the Global Flood '
        + 'Awareness System GloFAS',
      url: 'https://open-meteo.com/en/docs/flood-api'
    },
    osm: {
      id: 'osm',
      title: 'OpenStreetMap by way of the Overpass API, waterway tags canal, '
        + 'drain and ditch. Map data is open data from OpenStreetMap '
        + 'contributors, licensed under the ODbL.',
      url: 'https://www.openstreetmap.org/copyright'
    }
  };

  /* ------------------------------------------------------------------ *
   * 2. CROPS
   *
   * Nine crops grown in Indonesia.
   *
   * How to read a record
   *   temp_c.opt    optimal mean temperature range in degrees C
   *   temp_c.abs    absolute temperature range in degrees C, outside this the
   *                 crop is not expected to grow
   *   rain_mm       mean ANNUAL rainfall in mm, this is the basis ECOCROP uses
   *   ph            soil pH in water
   *   cycle_days    crop cycle length in days
   *   water_mm      water need over the whole growing period in mm
   *   kc            FAO crop coefficient, used to turn ET0 into crop demand
   *   gdd_base_c    base temperature for growing degree days. This is taken
   *                 from the ECOCROP absolute minimum temperature TMIN, which
   *                 is the temperature below which the crop stops growing.
   *                 That is the agronomic meaning of a base temperature. For
   *                 rice ECOCROP states in words "growth arrested below 10 C"
   *                 and TMIN is 10, which confirms the reading.
   *
   * A null means no published number was found for that field. It is left
   * null on purpose. It is never filled with a guess.
   *
   * Every range below was read from the sources named in the record and
   * checked against FAO pages on 2026-11-29.
   * ------------------------------------------------------------------ */
  var CROPS = [
    {
      id: 'paddy_rice',
      name_en: 'Paddy rice, lowland',
      name_id: 'Padi sawah',
      sci: 'Oryza sativa',
      ecocrop_code: 1574,
      temp_c: { opt: [20, 30], abs: [10, 36] },
      rain_mm: { opt: [1500, 2000], abs: [1000, 4000], basis: 'annual' },
      ph: { opt: [5.5, 7.0], abs: [4.5, 9.0] },
      cycle_days: { min: 80, max: 180, src: 'ecocrop' },
      cycle_days_fao: { min: 90, max: 150, src: 'fao_m3_t4', label: 'Rice' },
      water_mm: { min: 450, max: 700, src: 'fao_m3_t5', label: 'Rice (paddy)' },
      kc: { ini: 1.05, mid: 1.20, end: [0.90, 0.60], src: 'fao56_t12', label: 'Rice' },
      stage_days: { ini: 30, dev: 30, mid: 60, late: 30, total: 150,
        src: 'fao56_t11', label: 'Rice, Tropics, planted Dec or May' },
      gdd_base_c: 10,
      ponded: true,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12', 'fao56_t11'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=1574',
      note_en: 'Lowland paddy is grown in standing water. Real field water use '
        + 'is higher than the figures here because water also soaks down '
        + 'through the soil and is used to flood the field before planting.',
      note_id: 'Padi sawah ditanam dengan air tergenang. Pemakaian air di '
        + 'lapangan lebih tinggi dari angka ini karena air juga meresap ke '
        + 'bawah dan dipakai untuk menggenangi sawah sebelum tanam.'
    },
    {
      id: 'maize',
      name_en: 'Maize',
      name_id: 'Jagung',
      sci: 'Zea mays',
      ecocrop_code: 2175,
      temp_c: { opt: [18, 33], abs: [10, 47] },
      rain_mm: { opt: [600, 1200], abs: [400, 1800], basis: 'annual' },
      ph: { opt: [5.0, 7.0], abs: [4.5, 8.5] },
      cycle_days: { min: 65, max: 365, src: 'ecocrop' },
      cycle_days_fao: { min: 125, max: 180, src: 'fao_m3_t4', label: 'Maize grain' },
      water_mm: { min: 500, max: 800, src: 'fao_m3_t5', label: 'Maize' },
      kc: { ini: 0.30, mid: 1.20, end: [0.60, 0.35], src: 'fao56_t12',
        label: 'Maize, Field (grain). Kc_ini is the Cereals group value 0.30.' },
      stage_days: null,
      gdd_base_c: 10,
      ponded: false,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=2175'
    },
    {
      id: 'soybean',
      name_en: 'Soybean',
      name_id: 'Kedelai',
      sci: 'Glycine max',
      ecocrop_code: 1150,
      temp_c: { opt: [20, 33], abs: [10, 38] },
      rain_mm: { opt: [600, 1500], abs: [450, 1800], basis: 'annual' },
      ph: { opt: [5.5, 6.5], abs: [4.5, 8.4] },
      cycle_days: { min: 75, max: 180, src: 'ecocrop' },
      cycle_days_fao: { min: 135, max: 150, src: 'fao_m3_t4', label: 'Soybean' },
      water_mm: { min: 450, max: 700, src: 'fao_m3_t5', label: 'Soybean' },
      kc: { ini: 0.40, mid: 1.15, end: [0.50, 0.50], src: 'fao56_t12',
        label: 'Soybeans. Kc_ini is the Legumes group value 0.40.' },
      stage_days: { ini: 15, dev: 15, mid: 40, late: 15, total: 85,
        src: 'fao56_t11', label: 'Soybeans, Tropics, planted Dec' },
      gdd_base_c: 10,
      ponded: false,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12', 'fao56_t11'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=1150'
    },
    {
      id: 'peanut',
      name_en: 'Peanut, groundnut',
      name_id: 'Kacang tanah',
      sci: 'Arachis hypogaea',
      ecocrop_code: 2199,
      temp_c: { opt: [22, 32], abs: [10, 45] },
      rain_mm: { opt: [600, 1500], abs: [400, 4000], basis: 'annual' },
      ph: { opt: [5.5, 6.5], abs: [4.5, 8.5] },
      cycle_days: { min: 90, max: 150, src: 'ecocrop' },
      cycle_days_fao: { min: 130, max: 140, src: 'fao_m3_t4', label: 'Peanut/Groundnut' },
      water_mm: { min: 500, max: 700, src: 'fao_m3_t5', label: 'Peanut' },
      kc: { ini: 0.40, mid: 1.15, end: [0.60, 0.60], src: 'fao56_t12',
        label: 'Groundnut (Peanut). Kc_ini is the Legumes group value 0.40.' },
      stage_days: { ini: 25, dev: 35, mid: 45, late: 25, total: 130,
        src: 'fao56_t11', label: 'Groundnut, dry season, West Africa' },
      gdd_base_c: 10,
      ponded: false,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12', 'fao56_t11'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=2199'
    },
    {
      id: 'mung_bean',
      name_en: 'Mung bean',
      name_id: 'Kacang hijau',
      sci: 'Vigna radiata',
      ecocrop_code: 2150,
      temp_c: { opt: [21, 36], abs: [8, 40] },
      rain_mm: { opt: [650, 900], abs: [500, 1250], basis: 'annual' },
      ph: { opt: [5.5, 6.2], abs: [4.3, 8.3] },
      cycle_days: { min: 50, max: 120, src: 'ecocrop' },
      cycle_days_fao: null,
      /* FAO Training Manual 3 Table 5 has no mung bean row, so the seasonal
       * water need is left null rather than borrowed from another crop. */
      water_mm: null,
      kc: { ini: 0.40, mid: 1.05, end: [0.60, 0.35], src: 'fao56_t12',
        label: 'Green Gram and Cowpeas. Green gram is mung bean. '
          + 'Kc_ini is the Legumes group value 0.40.' },
      stage_days: null,
      gdd_base_c: 8,
      ponded: false,
      src: ['ecocrop', 'fao56_t12'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=2150',
      note_en: 'No published seasonal water need was found for mung bean in '
        + 'the FAO tables used here, so water balance for this crop is worked '
        + 'out from the crop coefficient instead.',
      note_id: 'Kebutuhan air musiman kacang hijau tidak ada di tabel FAO yang '
        + 'dipakai di sini, jadi neraca air dihitung dari koefisien tanaman.'
    },
    {
      id: 'chilli',
      name_en: 'Chilli',
      name_id: 'Cabai',
      sci: 'Capsicum annuum',
      ecocrop_code: 618,
      temp_c: { opt: [17, 30], abs: [8, 35] },
      rain_mm: { opt: [600, 1250], abs: [500, 1700], basis: 'annual' },
      ph: { opt: [5.5, 6.8], abs: [4.5, 7.0] },
      cycle_days: { min: 60, max: 180, src: 'ecocrop' },
      cycle_days_fao: { min: 120, max: 210, src: 'fao_m3_t4', label: 'Pepper' },
      water_mm: { min: 600, max: 900, src: 'fao_m3_t5', label: 'Pepper' },
      kc: { ini: 0.60, mid: 1.05, end: [0.90, 0.90], src: 'fao56_t12',
        label: 'Sweet Peppers (bell). Kc_ini is the Solanaceae group value 0.60.' },
      stage_days: null,
      gdd_base_c: 8,
      ponded: false,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=618',
      note_en: 'The FAO water and growing period figures are for pepper, the '
        + 'group that includes chilli.',
      note_id: 'Angka air dan umur tanaman dari FAO adalah untuk kelompok '
        + 'paprika dan cabai.'
    },
    {
      id: 'shallot',
      name_en: 'Shallot',
      name_id: 'Bawang merah',
      sci: 'Allium cepa',
      ecocrop_code: 364,
      temp_c: { opt: [12, 25], abs: [4, 30] },
      rain_mm: { opt: [350, 600], abs: [300, 2800], basis: 'annual' },
      ph: { opt: [6.0, 7.0], abs: [4.3, 8.3] },
      cycle_days: { min: 85, max: 175, src: 'ecocrop' },
      cycle_days_fao: { min: 150, max: 210, src: 'fao_m3_t4', label: 'Onion dry' },
      water_mm: { min: 350, max: 550, src: 'fao_m3_t5', label: 'Onion' },
      kc: { ini: 0.70, mid: 1.05, end: [0.75, 0.75], src: 'fao56_t12',
        label: 'Onions, dry. Kc_ini is the Small Vegetables group value 0.70.' },
      stage_days: { ini: 15, dev: 25, mid: 70, late: 40, total: 150,
        src: 'fao56_t11', label: 'Onion (dry), Mediterranean, planted April' },
      gdd_base_c: 4,
      ponded: false,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12', 'fao56_t11'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=364',
      note_en: 'Shallot is a form of Allium cepa. ECOCROP has no separate '
        + 'shallot record, so the Allium cepa record is used and named here. '
        + 'The optimal temperature range suits cool highlands, so lowland '
        + 'shallot will usually read as marginal on temperature.',
      note_id: 'Bawang merah termasuk Allium cepa. ECOCROP tidak punya catatan '
        + 'khusus bawang merah, jadi dipakai catatan Allium cepa. Rentang suhu '
        + 'optimalnya cocok untuk dataran tinggi yang sejuk, sehingga bawang '
        + 'merah di dataran rendah biasanya terbaca kurang pas pada suhu.'
    },
    {
      id: 'sugarcane',
      name_en: 'Sugarcane',
      name_id: 'Tebu',
      sci: 'Saccharum officinarum',
      ecocrop_code: 1884,
      temp_c: { opt: [24, 37], abs: [15, 41] },
      rain_mm: { opt: [1500, 2000], abs: [1000, 5000], basis: 'annual' },
      ph: { opt: [5.0, 8.0], abs: [4.5, 9.0] },
      cycle_days: { min: 210, max: 365, src: 'ecocrop' },
      cycle_days_fao: { min: 270, max: 365, src: 'fao_m3_t4', label: 'Sugarcane' },
      water_mm: { min: 1500, max: 2500, src: 'fao_m3_t5', label: 'Sugarcane' },
      kc: { ini: 0.40, mid: 1.25, end: [0.75, 0.75], src: 'fao56_t12',
        label: 'Sugar Cane' },
      stage_days: { ini: 35, dev: 60, mid: 190, late: 120, total: 405,
        src: 'fao56_t11', label: 'Sugarcane, virgin, low latitudes' },
      gdd_base_c: 15,
      ponded: false,
      src: ['ecocrop', 'fao_m3_t4', 'fao_m3_t5', 'fao56_t12', 'fao56_t11'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=1884'
    },
    {
      id: 'cassava',
      name_en: 'Cassava',
      name_id: 'Ubi kayu',
      sci: 'Manihot esculenta',
      ecocrop_code: 1420,
      temp_c: { opt: [20, 29], abs: [10, 35] },
      rain_mm: { opt: [1000, 1500], abs: [500, 5000], basis: 'annual' },
      ph: { opt: [5.5, 8.0], abs: [4.0, 9.0] },
      cycle_days: { min: 180, max: 365, src: 'ecocrop' },
      cycle_days_fao: null,
      /* FAO Training Manual 3 Table 5 has no cassava row, so this is null. */
      water_mm: null,
      kc: { ini: 0.30, mid: 0.80, end: [0.30, 0.30], src: 'fao56_t12',
        label: 'Cassava, year 1' },
      stage_days: { ini: 20, dev: 40, mid: 90, late: 60, total: 210,
        src: 'fao56_t11', label: 'Cassava year 1, rainy season, tropical regions' },
      gdd_base_c: 10,
      ponded: false,
      src: ['ecocrop', 'fao56_t12', 'fao56_t11'],
      url: 'https://ecocrop.apps.fao.org/ecocrop/srv/en/cropView?id=1420',
      note_en: 'No published seasonal water need was found for cassava in the '
        + 'FAO tables used here, so water balance for this crop is worked out '
        + 'from the crop coefficient instead.',
      note_id: 'Kebutuhan air musiman ubi kayu tidak ada di tabel FAO yang '
        + 'dipakai di sini, jadi neraca air dihitung dari koefisien tanaman.'
    }
  ];

  /* ------------------------------------------------------------------ *
   * 3. WORDS, English and Indonesian
   * This module keeps its own small dictionary. It does not touch i18n.js.
   * ------------------------------------------------------------------ */
  var STR = {
    en: {
      good: 'good',
      marginal: 'marginal',
      poor: 'poor',
      unknown: 'not known',
      f_temp: 'Temperature',
      f_rain: 'Rainfall',
      f_ph: 'Soil pH',
      v_temp: 'average day temperature',
      v_rain: 'rainfall in a year',
      v_ph: 'soil pH in the top 30 cm',
      inrange: 'This sits inside the range the crop prefers.',
      inabs: 'The crop can still grow here, but this is outside the range it prefers.',
      outabs: 'This is outside the range where the crop is expected to grow.',
      nodata: 'No measured value, so this factor was left out of the score.',
      too_low: 'too low',
      too_high: 'too high',
      sum_head: 'This is a comparison against published crop requirements. '
        + 'It is not a yield prediction.',
      sum_score: 'Score {score} out of 100. {n} of {m} factors scored.',
      sum_limit: 'Weakest factor, {list}.',
      sum_all_good: 'Every factor that could be measured sits in the preferred range.',
      sum_none: 'Nothing could be scored because no site data arrived.',
      err_net: 'The service could not be reached.',
      err_http: 'The service answered with an error, code {code}.',
      err_shape: 'The answer did not have the expected shape.',
      err_nodata: 'The service answered but had no value for this place.',
      err_rate: 'The service is busy and asked us to slow down. Try again in a minute.',
      err_nocrop: 'That crop is not in the list.',
      err_nosite: 'No site data was given.',
      err_latlon: 'Latitude or longitude is missing or out of range.',
      err_nobbox: 'No box was selected, so canals were not searched.'
    },
    id: {
      good: 'cocok',
      marginal: 'kurang pas',
      poor: 'tidak cocok',
      unknown: 'belum diketahui',
      f_temp: 'Suhu',
      f_rain: 'Curah hujan',
      f_ph: 'pH tanah',
      v_temp: 'suhu rata rata harian',
      v_rain: 'curah hujan satu tahun',
      v_ph: 'pH tanah di 30 cm teratas',
      inrange: 'Nilai ini ada di dalam rentang yang disukai tanaman.',
      inabs: 'Tanaman masih bisa tumbuh, tetapi nilai ini di luar rentang yang disukai.',
      outabs: 'Nilai ini di luar rentang tempat tanaman diperkirakan bisa tumbuh.',
      nodata: 'Tidak ada nilai terukur, jadi faktor ini tidak dihitung dalam nilai.',
      too_low: 'terlalu rendah',
      too_high: 'terlalu tinggi',
      sum_head: 'Ini perbandingan dengan syarat tanaman yang sudah '
        + 'diterbitkan. Ini bukan ramalan hasil panen.',
      sum_score: 'Nilai {score} dari 100. {n} dari {m} faktor dihitung.',
      sum_limit: 'Faktor paling lemah, {list}.',
      sum_all_good: 'Semua faktor yang bisa diukur ada di rentang yang disukai.',
      sum_none: 'Tidak ada yang bisa dinilai karena data lokasi tidak masuk.',
      err_net: 'Layanan tidak bisa dihubungi.',
      err_http: 'Layanan menjawab dengan galat, kode {code}.',
      err_shape: 'Bentuk jawaban tidak seperti yang diharapkan.',
      err_nodata: 'Layanan menjawab tetapi tidak punya nilai untuk tempat ini.',
      err_rate: 'Layanan sedang sibuk dan meminta kita melambat. Coba lagi '
        + 'satu menit lagi.',
      err_nocrop: 'Tanaman itu tidak ada di daftar.',
      err_nosite: 'Data lokasi tidak diberikan.',
      err_latlon: 'Lintang atau bujur kosong atau di luar jangkauan.',
      err_nobbox: 'Tidak ada kotak terpilih, jadi saluran air tidak dicari.'
    }
  };

  function lang() {
    var TG = root.TG;
    var L = TG && TG.lang;
    if (typeof L === 'function') { try { L = L(); } catch (e) { L = null; } }
    if (L !== 'en' && L !== 'id') {
      L = (TG && TG.state && TG.state.lang) || null;
    }
    return (L === 'id') ? 'id' : 'en';
  }

  function T(key, vars) {
    var L = lang();
    var s = (STR[L] && STR[L][key]);
    if (s == null) s = STR.en[key];
    if (s == null) return key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }

  /* ------------------------------------------------------------------ *
   * 4. SMALL HELPERS
   * ------------------------------------------------------------------ */
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function round(v, d) {
    if (!isNum(v)) return null;
    var p = Math.pow(10, d == null ? 1 : d);
    return Math.round(v * p) / p;
  }
  function mean(a) {
    var s = 0, n = 0, i;
    for (i = 0; i < a.length; i++) if (isNum(a[i])) { s += a[i]; n++; }
    return n ? s / n : null;
  }
  function sum(a) {
    var s = 0, n = 0, i;
    for (i = 0; i < a.length; i++) if (isNum(a[i])) { s += a[i]; n++; }
    return n ? s : null;
  }
  function iso(d) { return d.toISOString().slice(0, 10); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function validLatLon(lat, lon) {
    return isNum(lat) && isNum(lon) && lat >= -90 && lat <= 90
      && lon >= -180 && lon <= 180;
  }

  /* Why a request failed, in words a person can read. */
  function reason(e) {
    if (e && e.pending) return 'loading';
    if (!e) return T('err_net');
    if (e.rate) return T('err_rate');
    if (isNum(e.status)) return T('err_http', { code: e.status });
    if (e.shape) return T('err_shape');
    if (e.empty) return T('err_nodata');
    return T('err_net');
  }

  /* fetch with a timeout, a retry and backoff. Never throws past the caller. */
  function getJSON(url, opt) {
    opt = opt || {};
    var tries = opt.tries || 3;
    var timeout = opt.timeout || 20000;
    var base = opt.backoff || 900;

    function attempt(n) {
      var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, timeout);
      var init = { method: opt.method || 'GET', headers: { Accept: 'application/json' } };
      if (ctrl) init.signal = ctrl.signal;
      if (opt.body != null) {
        init.body = opt.body;
        init.headers['Content-Type'] = opt.contentType
          || 'application/x-www-form-urlencoded';
      }
      return fetch(url, init).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) {
          var err = { status: r.status };
          /* 429 and 406 are "slow down" answers. 500 from SoilGrids is the
           * same thing in practice, it answers 500 when rate limited. */
          if (r.status === 429 || r.status === 406 || r.status === 503
            || r.status === 500) err.rate = true;
          throw err;
        }
        return r.json();
      }).catch(function (e) {
        clearTimeout(timer);
        var err = (e && isNum(e.status)) ? e : { net: true, rate: !!(e && e.rate) };
        /* A bad request or a missing page will not get better by asking
         * again, so those are not retried. */
        var hard = (err.status === 400 || err.status === 401
          || err.status === 403 || err.status === 404 || err.status === 422);
        if (!hard && n < tries) {
          var wait = base * Math.pow(2, n - 1) + Math.floor(Math.random() * 400);
          return sleep(wait).then(function () { return attempt(n + 1); });
        }
        return Promise.reject(err);
      });
    }
    return attempt(1);
  }

  /* ------------------------------------------------------------------ *
   * 5. DERIVED AGRONOMY
   * Each formula is written out with the source it comes from.
   * ------------------------------------------------------------------ */

  /* Growing degree days, GDD.
   *
   *   GDD = sum over days of max(0, Tmean - Tbase)
   *   Tmean = (Tmax + Tmin) / 2
   *
   * This is Method 1 in McMaster and Wilhelm 1997. If an upper limit is
   * given, Tmax and Tmin are first clipped to it, which is the usual way to
   * stop very hot days from adding heat the crop cannot use.
   *
   * Source, McMaster G S and Wilhelm W W 1997, Agricultural and Forest
   * Meteorology 87, 291 to 300.
   * Base temperature comes from the ECOCROP absolute minimum temperature of
   * the crop, see the CROPS block above.
   */
  function gdd(tmax, tmin, baseC, capC) {
    if (!tmax || !tmin || !isNum(baseC)) return null;
    var total = 0, days = 0, i, hi, lo, tm;
    for (i = 0; i < tmax.length; i++) {
      hi = tmax[i]; lo = tmin[i];
      if (!isNum(hi) || !isNum(lo)) continue;
      if (isNum(capC)) { if (hi > capC) hi = capC; if (lo > capC) lo = capC; }
      tm = (hi + lo) / 2;
      if (tm > baseC) total += (tm - baseC);
      days++;
    }
    return days ? { gdd: round(total, 0), days: days, base_c: baseC,
      cap_c: isNum(capC) ? capC : null } : null;
  }

  /* Length of the wet season, in months.
   *
   * FAO agro-ecological zones method. A month counts as part of the growing
   * period when rainfall is at least half of potential evapotranspiration,
   * that is  P >= 0.5 * ET0. The FAO text says the effectiveness of early
   * rains increases considerably once P equals or exceeds half of ET.
   * The longest unbroken run of such months is reported, and the wrap from
   * December back to January is allowed because the wet season in Java
   * crosses the new year.
   *
   * Source, FAO, https://www.fao.org/4/w2962e/w2962e-03.htm
   */
  function wetSeason(monthRain, monthEt0) {
    if (!monthRain || !monthEt0) return null;
    var wet = [], m, ok = 0;
    for (m = 0; m < 12; m++) {
      var p = monthRain[m], e = monthEt0[m];
      var isWet = (isNum(p) && isNum(e) && e > 0) ? (p >= 0.5 * e) : null;
      wet.push(isWet);
      if (isWet) ok++;
    }
    if (ok === 0) return { months: 0, start_month: null, end_month: null, wet: wet };
    if (ok === 12) return { months: 12, start_month: 1, end_month: 12, wet: wet };
    /* longest run, allowed to wrap past December */
    var best = 0, bestStart = null, run = 0, start = null, i, idx;
    for (i = 0; i < 24; i++) {
      idx = i % 12;
      if (wet[idx]) {
        if (run === 0) start = idx;
        run++;
        if (run > best && run <= 12) { best = run; bestStart = start; }
      } else { run = 0; start = null; }
    }
    return {
      months: best,
      start_month: bestStart == null ? null : bestStart + 1,
      end_month: bestStart == null ? null : ((bestStart + best - 1) % 12) + 1,
      wet: wet
    };
  }

  /* Longest dry spell, in days.
   *
   * The WMO ETCCDI index CDD, consecutive dry days. A dry day is a day with
   * rainfall below 1 mm. The index is the longest run of such days.
   *
   * Source, ETCCDI list of 27 indices, index CDD.
   */
  function drySpell(rain, dates) {
    if (!rain) return null;
    var best = 0, run = 0, bestEnd = -1, i;
    for (i = 0; i < rain.length; i++) {
      if (!isNum(rain[i])) { run = 0; continue; }
      if (rain[i] < 1) {
        run++;
        if (run > best) { best = run; bestEnd = i; }
      } else run = 0;
    }
    var out = { days: best, threshold_mm: 1 };
    if (dates && bestEnd >= 0 && best > 0) {
      out.ended = dates[bestEnd] || null;
      out.started = dates[bestEnd - best + 1] || null;
    }
    return out;
  }

  /* Effective rainfall, mm per month.
   *
   *   Pe = 0.6 * P - 10   when P is below 75 mm per month
   *   Pe = 0.8 * P - 25   when P is 75 mm per month or more
   *   Pe is never below zero
   *
   * This is FAO Irrigation Water Management Training Manual 3, Chapter 3,
   * Table 6. The two lines reproduce every row of that table exactly, and
   * they also reproduce the worked example in Chapter 4 of the same manual,
   * where P of 20, 38, 40, 80 and 16 mm gives Pe of 2, 13, 14, 39 and 0 mm.
   * That check was run before this code was written.
   *
   * Source, https://www.fao.org/4/s2022e/s2022e03.htm
   */
  function effectiveRain(pMonth) {
    if (!isNum(pMonth)) return null;
    var pe = (pMonth >= 75) ? (0.8 * pMonth - 25) : (0.6 * pMonth - 10);
    return pe > 0 ? pe : 0;
  }

  /* Crop water demand over a growing period, mm.
   *
   *   ETc = Kc * ET0        FAO Paper 56, equation 58
   *
   * A single mid season Kc is used across the whole cycle, which is the
   * simple approach. The Kc used is reported back so the reader can see it.
   *
   * Source, https://www.fao.org/4/x0490e/x0490e0b.htm
   */
  function cropDemand(et0Daily, kcMid, cycleDays) {
    if (!et0Daily || !isNum(kcMid)) return null;
    var n = Math.min(cycleDays || et0Daily.length, et0Daily.length);
    var slice = et0Daily.slice(et0Daily.length - n);
    var e = sum(slice);
    if (!isNum(e)) return null;
    return { etc_mm: round(kcMid * e, 1), et0_mm: round(e, 1),
      kc_used: kcMid, days: n };
  }

  /* Seasonal water balance and irrigation need, mm.
   *
   *   crop water need   ETc = Kc * ET0                FAO 56 eq 58
   *   effective rain    Pe  from Table 6              FAO Manual 3 ch 3
   *   irrigation need   IN  = ETc - Pe, never below 0 FAO Manual 3 ch 4
   *
   * Two balances are reported.
   *   balance_total_mm uses all the rain that fell. It shows whether enough
   *     rain fell at all.
   *   balance_effective_mm uses effective rain only. It is the honest one for
   *     irrigation planning, because some rain runs off or soaks past the
   *     roots.
   *
   * Sources, FAO Manual 3 chapters 3 and 4, FAO Paper 56 equation 58.
   *
   * Which months make up the season
   *   season "wettest" picks the run of months with the most rain. That is
   *     where a farmer would put a rainfed crop, so it shows the best case.
   *   season "driest" picks the run with the least rain. For an irrigation
   *     scheme this is the number that matters, because it is the season when
   *     the canal has to supply almost everything.
   *   season may also be a month number from 1 to 12 to fix the start.
   * The run is allowed to wrap past December.
   */
  function waterBalance(monthRain, monthEt0, kcMid, cycleDays, opt) {
    if (!monthRain || !monthEt0 || !isNum(kcMid)) return null;
    opt = opt || {};
    var want = opt.season == null ? 'wettest' : opt.season;
    var months = Math.max(1, Math.min(12, Math.round((cycleDays || 120) / 30)));
    var i, j, s, idx, bestStart;

    if (isNum(want)) {
      bestStart = ((Math.round(want) - 1) % 12 + 12) % 12;
    } else {
      var driest = (want === 'driest');
      var bestSum = driest ? Infinity : -Infinity;
      bestStart = 0;
      for (i = 0; i < 12; i++) {
        s = 0;
        for (j = 0; j < months; j++) {
          idx = (i + j) % 12;
          if (isNum(monthRain[idx])) s += monthRain[idx];
        }
        if (driest ? (s < bestSum) : (s > bestSum)) { bestSum = s; bestStart = i; }
      }
    }
    var rainTot = 0, rainEff = 0, et0Tot = 0, used = 0;
    for (j = 0; j < months; j++) {
      idx = (bestStart + j) % 12;
      var p = monthRain[idx], e = monthEt0[idx];
      if (isNum(p)) { rainTot += p; rainEff += effectiveRain(p); }
      if (isNum(e)) { et0Tot += e; used++; }
    }
    if (!used) return null;
    var etc = kcMid * et0Tot;
    var inNeed = etc - rainEff;
    return {
      season: isNum(want) ? ('starts month ' + (bestStart + 1)) : want,
      season_months: months,
      start_month: bestStart + 1,
      end_month: ((bestStart + months - 1) % 12) + 1,
      rain_mm: round(rainTot, 1),
      rain_effective_mm: round(rainEff, 1),
      et0_mm: round(et0Tot, 1),
      kc_used: kcMid,
      crop_need_mm: round(etc, 1),
      balance_total_mm: round(rainTot - etc, 1),
      balance_effective_mm: round(rainEff - etc, 1),
      irrigation_need_mm: round(inNeed > 0 ? inNeed : 0, 1),
      src: ['fao56_eq58', 'fao_m3_t6', 'fao_m3_ch4']
    };
  }

  /* ------------------------------------------------------------------ *
   * 6. FETCHERS, one per service
   * Every one of these resolves. None of them throws.
   * ------------------------------------------------------------------ */

  var OM_DAILY = ['temperature_2m_max', 'temperature_2m_min', 'precipitation_sum',
    'et0_fao_evapotranspiration', 'shortwave_radiation_sum', 'sunshine_duration'];

  /* Elevation, metres above sea level. Verified keyless with CORS "*". */
  function fetchElevation(lat, lon) {
    var url = 'https://api.open-meteo.com/v1/elevation?latitude=' + lat
      + '&longitude=' + lon;
    return getJSON(url, { tries: 3, timeout: 15000 }).then(function (d) {
      if (!d || !d.elevation || !isNum(d.elevation[0])) throw { shape: true };
      return { elevation_m: d.elevation[0], src: 'open_meteo' };
    });
  }

  /* Soil from SoilGrids v2.0.
   *
   * Raw values are integers. The real value is raw divided by
   * unit_measure.d_factor, which is read from the response itself. It is
   * never hardcoded here, because the task is to use what the service
   * reports. Verified in the live response, for example bdod carries
   * d_factor 100 and converts cg/cm3 to kg/dm3.
   *
   * This service is rate limited and answers HTTP 500 when the limit is hit,
   * so properties are asked for in small batches, each batch is retried, and
   * whatever arrives is kept. A batch that never arrives is reported as
   * missing rather than filled in.
   *
   * Measured behaviour on 2026-11-29, which is why the fallback below exists.
   * At lat -6.55 lon 108.27 the service answered 200 for bdod every time but
   * 500 every time for phh2o, while phh2o answered 200 at other places on
   * Earth, for example pH 4.6 in the Netherlands and pH 5.8 in Brazil. So a
   * single bad property can sink a whole batch. When a batch fails, each
   * property in it is therefore asked for on its own, so the good ones are
   * still recovered and only the genuinely broken ones are reported missing.
   */
  var SOIL_PROPS = ['phh2o', 'clay', 'sand', 'silt', 'soc', 'cec', 'bdod', 'nitrogen'];
  var SOIL_DEPTHS = ['0-5cm', '5-15cm', '15-30cm'];

  function soilURL(lat, lon, props, depths) {
    var u = 'https://rest.isric.org/soilgrids/v2.0/properties/query?lon=' + lon
      + '&lat=' + lat;
    props.forEach(function (p) { u += '&property=' + p; });
    depths.forEach(function (d) { u += '&depth=' + d; });
    return u + '&value=mean';
  }

  function fetchSoil(lat, lon, opt) {
    opt = opt || {};
    var props = opt.props || SOIL_PROPS;
    var depths = opt.depths || SOIL_DEPTHS;
    var batch = opt.batch || 4;
    var groups = [], i;
    for (i = 0; i < props.length; i += batch) {
      groups.push(props.slice(i, i + batch));
    }
    var out = { props: {}, depths: depths, missing: [], src: 'soilgrids' };

    /* Read the layers of one answer into out.props. The real value is always
     * raw divided by d_factor, and d_factor comes from the answer itself. */
    function take(d) {
      var layers = d && d.properties && d.properties.layers;
      if (!layers || !layers.length) throw { shape: true };
      layers.forEach(function (L) {
        var um = L.unit_measure || {};
        var f = isNum(um.d_factor) && um.d_factor !== 0 ? um.d_factor : 1;
        var rec = {
          name: L.name,
          d_factor: f,
          units: um.target_units || null,
          mapped_units: um.mapped_units || null,
          depths: {},
          raw: {}
        };
        (L.depths || []).forEach(function (dd) {
          var raw = dd.values ? dd.values.mean : null;
          rec.raw[dd.label] = isNum(raw) ? raw : null;
          /* scaling, real value = raw / d_factor */
          rec.depths[dd.label] = isNum(raw) ? raw / f : null;
        });
        out.props[L.name] = rec;
      });
    }

    function askOne(p) {
      return getJSON(soilURL(lat, lon, [p], depths),
        { tries: 1, timeout: 30000, backoff: 600 })
        .then(take)
        .catch(function (e) { out.missing.push({ prop: p, why: reason(e) }); });
    }

    return groups.reduce(function (chain, g) {
      return chain.then(function () {
        /* Measured 17 Dec 2026 from Indonesia: one SoilGrids answer took about
         * 15 s, so the old 9 s limit gave up on every request. */
        return getJSON(soilURL(lat, lon, g, depths), { tries: 2, timeout: 40000, backoff: 1500 })
          .then(take)
          .catch(function (e) {
            /* The batch failed. One broken property can sink the whole batch,
             * so ask for each one on its own to save the good ones. */
            if (g.length === 1) {
              out.missing.push({ prop: g[0], why: reason(e) });
              return;
            }
            return g.reduce(function (c2, p) {
              return c2.then(function () { return askOne(p); });
            }, Promise.resolve());
          });
      });
    }, Promise.resolve()).then(function () {
      if (!Object.keys(out.props).length) {
        var why = out.missing.length ? out.missing[0].why : T('err_net');
        throw { soil: true, why: why };
      }
      /* Handy roll ups over the top 30 cm. SoilGrids depth slices are
       * 0 to 5, 5 to 15 and 15 to 30 cm, so a thickness weighted mean is
       * used, weights 5, 10 and 15. */
      var W = { '0-5cm': 5, '5-15cm': 10, '15-30cm': 15 };
      out.topsoil = {};
      Object.keys(out.props).forEach(function (k) {
        var rec = out.props[k], num = 0, den = 0;
        Object.keys(rec.depths).forEach(function (dl) {
          var v = rec.depths[dl], w = W[dl];
          if (isNum(v) && isNum(w)) { num += v * w; den += w; }
        });
        out.topsoil[k] = den ? round(num / den, 3) : null;
      });
      /* Texture class is not computed here. Giving a texture name needs the
       * USDA triangle, and the shares must add to 100. Only the measured
       * shares are reported. */
      return out;
    });
  }

  /* Past daily weather from the Open-Meteo archive, plus monthly normals. */
  function fetchPast(lat, lon, years) {
    years = years || 10;
    var end = new Date(Date.now() - 6 * 86400000); /* archive lags a few days */
    var start = new Date(end.getTime());
    start.setUTCFullYear(start.getUTCFullYear() - years);
    var url = 'https://archive-api.open-meteo.com/v1/archive?latitude=' + lat
      + '&longitude=' + lon
      + '&start_date=' + iso(start) + '&end_date=' + iso(end)
      + '&daily=' + OM_DAILY.join(',') + '&timezone=auto';
    return getJSON(url, { tries: 3, timeout: 45000 }).then(function (d) {
      var dy = d && d.daily;
      if (!dy || !dy.time || !dy.time.length) throw { shape: true };
      return {
        start: dy.time[0],
        end: dy.time[dy.time.length - 1],
        days: dy.time.length,
        years: years,
        grid_lat: d.latitude,
        grid_lon: d.longitude,
        elevation_m: isNum(d.elevation) ? d.elevation : null,
        units: d.daily_units || null,
        daily: dy,
        src: 'open_meteo'
      };
    });
  }

  /* Monthly and yearly normals worked out from the archive days.
   * A normal here is the plain average of the years on record. */
  function normalsFrom(past) {
    if (!past || !past.daily || !past.daily.time) return null;
    var dy = past.daily, t = dy.time;
    var yrs = {}, i;

    /* First pass, count the days in each calendar year and total the year. */
    for (i = 0; i < t.length; i++) {
      var y0 = t[i].slice(0, 4);
      if (!yrs[y0]) yrs[y0] = { rain: 0, et0: 0, days: 0 };
      var p0 = dy.precipitation_sum ? dy.precipitation_sum[i] : null;
      var e0 = dy.et0_fao_evapotranspiration ? dy.et0_fao_evapotranspiration[i] : null;
      if (isNum(p0)) yrs[y0].rain += p0;
      if (isNum(e0)) yrs[y0].et0 += e0;
      yrs[y0].days++;
    }

    /* Only whole calendar years are used. A part year at either end would
     * drag a yearly total or a monthly normal down, which would be wrong. */
    var whole = Object.keys(yrs).filter(function (y) { return yrs[y].days >= 365; });
    var isWhole = {};
    whole.forEach(function (y) { isWhole[y] = true; });
    var annRain = mean(whole.map(function (y) { return yrs[y].rain; }));
    var annEt0 = mean(whole.map(function (y) { return yrs[y].et0; }));
    var nYears = whole.length;

    /* Second pass, monthly figures from whole years only. */
    var moR = {}, moE = {}, moTx = {}, moTn = {};
    var tAll = [], nAll = [];
    for (i = 0; i < t.length; i++) {
      if (!isWhole[t[i].slice(0, 4)]) continue;
      var m0 = parseInt(t[i].slice(5, 7), 10) - 1;
      var p = dy.precipitation_sum ? dy.precipitation_sum[i] : null;
      var e = dy.et0_fao_evapotranspiration ? dy.et0_fao_evapotranspiration[i] : null;
      (moR[m0] = moR[m0] || []).push(isNum(p) ? p : null);
      (moE[m0] = moE[m0] || []).push(isNum(e) ? e : null);
      if (dy.temperature_2m_max) {
        (moTx[m0] = moTx[m0] || []).push(dy.temperature_2m_max[i]);
        tAll.push(dy.temperature_2m_max[i]);
      }
      if (dy.temperature_2m_min) {
        (moTn[m0] = moTn[m0] || []).push(dy.temperature_2m_min[i]);
        nAll.push(dy.temperature_2m_min[i]);
      }
    }

    if (!nYears) return null;

    var monthRain = [], monthEt0 = [], monthTmax = [], monthTmin = [], m;
    for (m = 0; m < 12; m++) {
      /* monthly total averaged over the whole years on record */
      var rs = sum(moR[m] || []), es = sum(moE[m] || []);
      monthRain.push(isNum(rs) ? round(rs / nYears, 1) : null);
      monthEt0.push(isNum(es) ? round(es / nYears, 1) : null);
      monthTmax.push(round(mean(moTx[m] || []), 1));
      monthTmin.push(round(mean(moTn[m] || []), 1));
    }
    var tmax = mean(tAll);
    var tmin = mean(nAll);

    var out = {
      years_used: nYears,
      annual_rain_mm: round(annRain, 1),
      annual_et0_mm: round(annEt0, 1),
      mean_tmax_c: round(tmax, 2),
      mean_tmin_c: round(tmin, 2),
      mean_temp_c: (isNum(tmax) && isNum(tmin)) ? round((tmax + tmin) / 2, 2) : null,
      month_rain_mm: monthRain,
      month_et0_mm: monthEt0,
      month_tmax_c: monthTmax,
      month_tmin_c: monthTmin,
      annual_rain_by_year: {},
      src: 'open_meteo'
    };
    whole.forEach(function (y) { out.annual_rain_by_year[y] = round(yrs[y].rain, 1); });
    out.wet_season = wetSeason(monthRain, monthEt0);
    out.dry_spell = drySpell(dy.precipitation_sum, t);
    return out;
  }

  /* Next 16 days from the Open-Meteo forecast. */
  function fetchForecast(lat, lon) {
    var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + lat
      + '&longitude=' + lon
      + '&daily=' + OM_DAILY.concat(['precipitation_probability_max']).join(',')
      + '&forecast_days=16&timezone=auto';
    return getJSON(url, { tries: 3, timeout: 20000 }).then(function (d) {
      var dy = d && d.daily;
      if (!dy || !dy.time || !dy.time.length) throw { shape: true };
      return {
        days: dy.time.length,
        start: dy.time[0],
        end: dy.time[dy.time.length - 1],
        rain_total_mm: round(sum(dy.precipitation_sum || []), 1),
        et0_total_mm: round(sum(dy.et0_fao_evapotranspiration || []), 1),
        units: d.daily_units || null,
        daily: dy,
        src: 'open_meteo'
      };
    });
  }

  /* River discharge from the flood API, which serves GloFAS.
   * A point away from a mapped river has no value, and that is reported as
   * "no value for this place" rather than as a zero. */
  function fetchFlood(lat, lon) {
    var url = 'https://flood-api.open-meteo.com/v1/flood?latitude=' + lat
      + '&longitude=' + lon
      + '&daily=river_discharge,river_discharge_mean'
      + '&past_days=30&forecast_days=30';
    return getJSON(url, { tries: 2, timeout: 20000 }).then(function (d) {
      var dy = d && d.daily;
      if (!dy || !dy.time) throw { shape: true };
      var q = (dy.river_discharge || []).filter(isNum);
      if (!q.length) throw { empty: true };
      return {
        days: dy.time.length,
        start: dy.time[0],
        end: dy.time[dy.time.length - 1],
        discharge_now_m3s: round(q[q.length - 1], 3),
        discharge_min_m3s: round(Math.min.apply(null, q), 3),
        discharge_max_m3s: round(Math.max.apply(null, q), 3),
        discharge_mean_m3s: round(mean(q), 3),
        units: (d.daily_units && d.daily_units.river_discharge) || 'm3/s',
        daily: dy,
        src: 'glofas'
      };
    });
  }

  /* Downscaled climate projections, for a look further ahead.
   * Verified keyless with CORS "*". Not every model covers every point, so
   * models with no values are reported as empty instead of as zero.
   *
   * The service only holds dates from 1950 to 2050. Asking for a date past
   * 2050-12-31 is answered with HTTP 400 and the words "Invalid date", which
   * was checked on 2026-11-29. So the window is clamped here instead of
   * letting the call fail. */
  var CLIMATE_MIN = '1950-01-01', CLIMATE_MAX = '2050-12-31';

  function fetchClimate(lat, lon, opt) {
    opt = opt || {};
    var models = opt.models || ['MRI_AGCM3_2_S'];
    var s = opt.start || '2041-01-01', e = opt.end || CLIMATE_MAX;
    if (s < CLIMATE_MIN) s = CLIMATE_MIN;
    if (e > CLIMATE_MAX) e = CLIMATE_MAX;
    var url = 'https://climate-api.open-meteo.com/v1/climate?latitude=' + lat
      + '&longitude=' + lon + '&start_date=' + s + '&end_date=' + e
      + '&models=' + models.join(',')
      + '&daily=temperature_2m_max,temperature_2m_min,precipitation_sum';
    return getJSON(url, { tries: 2, timeout: 45000 }).then(function (d) {
      var dy = d && d.daily;
      if (!dy || !dy.time || !dy.time.length) throw { shape: true };
      var out = { start: dy.time[0], end: dy.time[dy.time.length - 1],
        models: {}, src: 'open_meteo' };
      var any = false;
      /* Watch out for the key naming. When one model is asked for, the keys
       * come back plain, for example precipitation_sum. When two or more are
       * asked for, the model name is added, for example
       * precipitation_sum_MRI_AGCM3_2_S. Both shapes were checked against the
       * live service on 2026-11-29, so both are handled here. */
      function pick(field, m) {
        return dy[field + '_' + m] || (models.length === 1 ? dy[field] : null) || [];
      }
      models.forEach(function (m) {
        var r = pick('precipitation_sum', m);
        var tx = pick('temperature_2m_max', m);
        var tn = pick('temperature_2m_min', m);
        var rs = sum(r), n = r.filter(isNum).length;
        if (!n) { out.models[m] = null; return; }
        any = true;
        var nYears = n / 365.25;
        out.models[m] = {
          annual_rain_mm: round(rs / nYears, 1),
          mean_tmax_c: round(mean(tx), 2),
          mean_tmin_c: round(mean(tn), 2),
          days: n
        };
      });
      if (!any) throw { empty: true };
      return out;
    });
  }

  /* Canals, drains and ditches from OpenStreetMap through Overpass.
   *
   * Verified on 2026-11-29 against https://overpass-api.de/api/interpreter.
   * It answered HTTP 200 with "access-control-allow-origin: *" and returned
   * 26 real features for the Indramayu box, 4 tagged canal and 22 tagged
   * ditch, including a named one, "Saluran Irigasi Sindupraja".
   *
   * Overpass protects itself. Under load it answers HTTP 429 or 406, and an
   * IP that asks too often is dropped with no answer at all. So this retries,
   * then degrades to "not available" with the reason. It never throws.
   *
   * The mirrors below are the ones the OpenStreetMap wiki lists. They are NOT
   * verified from here, so they are offered as a choice and never used
   * silently. Pass endpoint to pick one.
   */
  var OVERPASS_MIRRORS = [
    'https://overpass-api.de/api/interpreter',
    'https://overpass.kumi.systems/api/interpreter',
    'https://overpass.private.coffee/api/interpreter'
  ];

  function fetchCanals(bbox, opt) {
    opt = opt || {};
    if (!bbox || bbox.length !== 4) return Promise.reject({ nobbox: true });
    /* bbox order here is south, west, north, east, which is Overpass order */
    var s = Math.min(bbox[0], bbox[2]), n = Math.max(bbox[0], bbox[2]);
    var w = Math.min(bbox[1], bbox[3]), e = Math.max(bbox[1], bbox[3]);
    var box = s + ',' + w + ',' + n + ',' + e;
    var limit = opt.limit || 200;
    var q = '[out:json][timeout:25];('
      + 'way["waterway"="canal"](' + box + ');'
      + 'way["waterway"="drain"](' + box + ');'
      + 'way["waterway"="ditch"](' + box + ');'
      + ');out tags center ' + limit + ';';
    /* The default is the one endpoint that was actually verified. */
    var url = opt.endpoint || OVERPASS_MIRRORS[0];
    return getJSON(url, {
      method: 'POST',
      body: 'data=' + encodeURIComponent(q),
      tries: 3, timeout: 40000, backoff: 1500
    }).then(function (d) {
      if (!d || !d.elements) throw { shape: true };
      var counts = { canal: 0, drain: 0, ditch: 0 };
      var items = d.elements.map(function (el) {
        var tg = el.tags || {};
        if (counts[tg.waterway] != null) counts[tg.waterway]++;
        return {
          id: el.id,
          kind: tg.waterway || null,
          name: tg.name || null,
          lat: el.center ? el.center.lat : null,
          lon: el.center ? el.center.lon : null
        };
      });
      return { count: items.length, counts: counts, items: items,
        bbox: [s, w, n, e], src: 'osm' };
    });
  }

  /* ------------------------------------------------------------------ *
   * 7. fetchSite
   * ------------------------------------------------------------------ */
  var cache = Object.create(null);

  function cacheKey(lat, lon, bbox) {
    /* rounded coordinate, 3 decimals is about 100 m */
    var k = lat.toFixed(3) + ',' + lon.toFixed(3);
    if (bbox && bbox.length === 4) {
      k += '|' + bbox.map(function (v) { return Number(v).toFixed(3); }).join(',');
    }
    return k;
  }

  function fetchSite(arg) {
    arg = arg || {};
    var lat = Number(arg.lat), lon = Number(arg.lon), bbox = arg.bbox || null;

    if (!validLatLon(lat, lon)) {
      return Promise.resolve({
        lat: arg.lat, lon: arg.lon, bbox: bbox,
        elevation: null, soil: null,
        climate: { past: null, normals: null, forecast: null, flood: null, projection: null },
        canals: null,
        available: {
          elevation: T('err_latlon'), soil: T('err_latlon'),
          past: T('err_latlon'), normals: T('err_latlon'),
          forecast: T('err_latlon'), flood: T('err_latlon'),
          projection: T('err_latlon'), canals: T('err_latlon')
        },
        fetched_at: new Date().toISOString(),
        sources: SOURCES
      });
    }

    var key = cacheKey(lat, lon, bbox);
    if (!arg.refresh && cache[key]) return Promise.resolve(cache[key]);

    var wantProjection = arg.projection === true;   /* slow, so opt in */
    var jobs = [
      fetchElevation(lat, lon),
      fetchSoil(lat, lon, arg.soil),
      fetchPast(lat, lon, arg.years || 10),
      fetchForecast(lat, lon),
      fetchFlood(lat, lon),
      wantProjection ? fetchClimate(lat, lon, arg.climate) : Promise.reject({ skipped: true }),
      bbox ? fetchCanals(bbox, arg.canals) : Promise.reject({ nobbox: true })
    ];

    /* Build a site object from however many jobs have settled so far.
     * A job that has not landed yet is marked pending rather than failed, so a
     * panel can say "still loading" instead of "not available". */
    function buildSite(r, isFinal) {
      var elev = r[0], soil = r[1], past = r[2], fc = r[3], fl = r[4],
        proj = r[5], can = r[6];

      var site = {
        lat: lat, lon: lon, bbox: bbox,
        elevation: elev.ok ? elev.value : null,
        soil: soil.ok ? soil.value : null,
        climate: {
          past: past.ok ? past.value : null,
          normals: null,
          forecast: fc.ok ? fc.value : null,
          flood: fl.ok ? fl.value : null,
          projection: proj.ok ? proj.value : null
        },
        canals: can.ok ? can.value : null,
        available: {},
        fetched_at: new Date().toISOString(),
        sources: SOURCES,
        version: VERSION
      };

      /* normals are worked out from the past days we already have */
      if (past.ok) {
        var nm = null;
        try { nm = normalsFrom(past.value); } catch (e) { nm = null; }
        site.climate.normals = nm;
      }

      /* elevation falls back to the figure the archive reports for the grid
       * cell, which is a real measured value from the same service */
      if (!elev.ok && past.ok && isNum(past.value.elevation_m)) {
        site.elevation = { elevation_m: past.value.elevation_m,
          src: 'open_meteo', note: 'from the archive grid cell' };
      }

      site.available.elevation = site.elevation ? true : reason(elev.error);
      site.available.soil = soil.ok ? true
        : (soil.error && soil.error.why ? soil.error.why : reason(soil.error));
      site.available.past = past.ok ? true : reason(past.error);
      site.available.normals = site.climate.normals ? true
        : (past.ok ? T('err_shape') : reason(past.error));
      site.available.forecast = fc.ok ? true : reason(fc.error);
      site.available.flood = fl.ok ? true : reason(fl.error);
      site.available.projection = proj.ok ? true
        : (proj.error && proj.error.skipped
          ? 'not requested, pass projection true to fetch it'
          : reason(proj.error));
      site.available.canals = can.ok ? true
        : (can.error && can.error.nobbox ? T('err_nobbox') : reason(can.error));

      /* partly missing soil is still useful, so say which parts are missing */
      if (soil.ok && soil.value.missing && soil.value.missing.length) {
        site.available.soil = soil.value.missing.map(function (m) {
          return m.prop;
        }).join(', ') + ' missing. ' + soil.value.missing[0].why;
      }

      if (isFinal) cache[key] = site;
      return site;
    }

    /* Paint as each source lands rather than waiting for the slowest.
     * SoilGrids and Overpass are both routinely slow or down, and holding the
     * weather, water and sunshine panels hostage to them is why the report
     * used to sit on "loading" for minutes. */
    var settled = jobs.map(function () { return { ok: false, error: { pending: true } }; });
    var onPartial = (typeof arg.onPartial === 'function') ? arg.onPartial : null;
    if (onPartial) {
      jobs.forEach(function (job, idx) {
        job.then(
          function (v) { settled[idx] = { ok: true, value: v }; },
          function (e) { settled[idx] = { ok: false, error: e }; }
        ).then(function () {
          try { onPartial(buildSite(settled, false)); } catch (e) { /* never break the chain */ }
        });
      });
    }

    return Promise.all(jobs.map(function (p) {
      return p.then(
        function (v) { return { ok: true, value: v }; },
        function (e) { return { ok: false, error: e }; }
      );
    })).then(function (r) { return buildSite(r, true); });
  }

  /* ------------------------------------------------------------------ *
   * 8. suitability
   *
   * How the score works, in plain words.
   *   Each factor is compared with the published range for the crop.
   *     inside the preferred range            good      1.0 point
   *     inside the absolute range only        marginal  0.5 point
   *     outside the absolute range            poor      0.0 point
   *     no measured value                     not known not scored
   *   score = 100 x points earned / factors scored
   *
   * Every factor carries equal weight. That is a choice, and it is stated
   * here and in the summary so nobody mistakes it for a tuned model. There
   * is no machine learning here and no yield estimate.
   * ------------------------------------------------------------------ */
  var POINTS = { good: 1, marginal: 0.5, poor: 0 };

  function judge(value, opt, abs) {
    if (!isNum(value)) return 'unknown';
    if (opt && isNum(opt[0]) && isNum(opt[1]) && value >= opt[0] && value <= opt[1]) {
      return 'good';
    }
    if (abs && isNum(abs[0]) && isNum(abs[1]) && value >= abs[0] && value <= abs[1]) {
      return 'marginal';
    }
    if (!abs || !isNum(abs[0]) || !isNum(abs[1])) return 'unknown';
    return 'poor';
  }

  function side(value, range) {
    if (!isNum(value) || !range) return null;
    if (isNum(range[0]) && value < range[0]) return T('too_low');
    if (isNum(range[1]) && value > range[1]) return T('too_high');
    return null;
  }

  function band(factorKey, label, value, unit, req, srcId, dp) {
    var opt = req && req.opt, abs = req && req.abs;
    var verdict = judge(value, opt, abs);
    var why;
    if (verdict === 'good') why = T('inrange');
    else if (verdict === 'marginal') {
      var s1 = side(value, opt);
      why = T('inabs') + (s1 ? ' ' + T('f_' + factorKey) + ' ' + s1 + '.' : '');
    } else if (verdict === 'poor') {
      var s2 = side(value, abs);
      why = T('outabs') + (s2 ? ' ' + T('f_' + factorKey) + ' ' + s2 + '.' : '');
    } else why = T('nodata');

    return {
      factor: factorKey,
      label: label,
      value: isNum(value) ? round(value, dp == null ? 1 : dp) : null,
      unit: unit,
      optimal: opt || null,
      absolute: abs || null,
      verdict: verdict,
      points: verdict === 'unknown' ? null : POINTS[verdict],
      why: why,
      source: srcId ? (SOURCES[srcId] || null) : null
    };
  }

  function cropById(id) {
    var i;
    for (i = 0; i < CROPS.length; i++) if (CROPS[i].id === id) return CROPS[i];
    return null;
  }

  function suitability(site, cropId) {
    var crop = cropById(cropId);
    if (!crop) {
      return { score: null, bands: [], limiting: [], summary: T('err_nocrop'),
        crop: null };
    }
    if (!site) {
      return { score: null, bands: [], limiting: [], summary: T('err_nosite'),
        crop: { id: crop.id, name_en: crop.name_en, name_id: crop.name_id } };
    }

    var nm = site.climate && site.climate.normals;
    var tempC = nm ? nm.mean_temp_c : null;
    var rainMm = nm ? nm.annual_rain_mm : null;
    var phVal = (site.soil && site.soil.topsoil) ? site.soil.topsoil.phh2o : null;

    var bands = [
      band('temp', T('v_temp'), tempC, 'C', crop.temp_c, 'ecocrop', 1),
      band('rain', T('v_rain'), rainMm, 'mm', crop.rain_mm, 'ecocrop', 0),
      band('ph', T('v_ph'), phVal, 'pH', crop.ph, 'ecocrop', 2)
    ];

    /* tell the reader where each measured value came from */
    bands[0].measured_from = nm ? SOURCES.open_meteo : null;
    bands[1].measured_from = nm ? SOURCES.open_meteo : null;
    bands[2].measured_from = phVal != null ? SOURCES.soilgrids : null;
    if (!nm) {
      bands[0].why = site.available ? String(site.available.normals) : T('nodata');
      bands[1].why = bands[0].why;
    }
    if (phVal == null) {
      bands[2].why = (site.available && site.available.soil !== true)
        ? String(site.available.soil) : T('nodata');
    }

    var scored = bands.filter(function (b) { return b.verdict !== 'unknown'; });
    var score = null;
    if (scored.length) {
      var pts = scored.reduce(function (a, b) { return a + b.points; }, 0);
      score = Math.round(100 * pts / scored.length);
    }

    /* limiting factors are the scored ones with the worst verdict */
    var limiting = [];
    if (scored.length) {
      var worst = Math.min.apply(null, scored.map(function (b) { return b.points; }));
      if (worst < 1) {
        limiting = scored.filter(function (b) { return b.points === worst; })
          .map(function (b) { return b.factor; });
      }
    }

    /* plain language summary, always says what this is and is not */
    var parts = [T('sum_head')];
    if (score == null) parts.push(T('sum_none'));
    else {
      parts.push(T('sum_score', { score: score, n: scored.length, m: bands.length }));
      if (limiting.length) {
        parts.push(T('sum_limit', {
          list: limiting.map(function (f) { return T('f_' + f); }).join(', ')
        }));
      } else parts.push(T('sum_all_good'));
    }
    var note = (lang() === 'id') ? crop.note_id : crop.note_en;
    if (note) parts.push(note);

    return {
      score: score,
      bands: bands,
      limiting: limiting,
      summary: parts.join(' '),
      is_yield_prediction: false,
      method: 'Each factor is compared with the published range for the crop. '
        + 'Inside the preferred range scores 1, inside the absolute range only '
        + 'scores 0.5, outside it scores 0. Factors carry equal weight. '
        + 'Factors with no measured value are left out.',
      scored_count: scored.length,
      factor_count: bands.length,
      crop: {
        id: crop.id, name_en: crop.name_en, name_id: crop.name_id,
        sci: crop.sci, ecocrop_code: crop.ecocrop_code, url: crop.url
      }
    };
  }

  /* ------------------------------------------------------------------ *
   * 9. agronomy, the derived numbers for one crop at one site
   * ------------------------------------------------------------------ */
  function agronomy(site, cropId) {
    var crop = cropById(cropId);
    if (!crop || !site) return null;
    var nm = site.climate && site.climate.normals;
    var past = site.climate && site.climate.past;
    var out = {
      crop: { id: crop.id, name_en: crop.name_en, name_id: crop.name_id },
      available: {},
      sources: {
        gdd: SOURCES.mcmaster1997,
        wet_season: SOURCES.fao_aez_lgp,
        dry_spell: SOURCES.etccdi_cdd,
        water: [SOURCES.fao56_eq58, SOURCES.fao_m3_t6, SOURCES.fao_m3_ch4]
      }
    };

    /* cycle length, prefer the FAO figure, fall back to ECOCROP */
    var cyc = null;
    if (crop.cycle_days_fao && isNum(crop.cycle_days_fao.min)) {
      cyc = Math.round((crop.cycle_days_fao.min + crop.cycle_days_fao.max) / 2);
      out.cycle_days = { days: cyc, from: 'fao_m3_t4' };
    } else if (crop.cycle_days && isNum(crop.cycle_days.min)) {
      cyc = Math.round((crop.cycle_days.min + crop.cycle_days.max) / 2);
      out.cycle_days = { days: cyc, from: 'ecocrop' };
    } else { out.cycle_days = null; }

    /* growing degree days over the most recent cycle in the archive */
    if (past && past.daily && past.daily.temperature_2m_max) {
      var tx = past.daily.temperature_2m_max, tn = past.daily.temperature_2m_min;
      var n = Math.min(cyc || 120, tx.length);
      var g = gdd(tx.slice(tx.length - n), tn.slice(tn.length - n),
        crop.gdd_base_c, crop.temp_c ? crop.temp_c.abs[1] : null);
      out.gdd = g;
      out.available.gdd = g ? true : T('err_shape');
    } else {
      out.gdd = null;
      out.available.gdd = site.available ? String(site.available.past) : T('nodata');
    }

    /* wet season and dry spell already live on the normals */
    out.wet_season = nm ? nm.wet_season : null;
    out.available.wet_season = out.wet_season ? true
      : (site.available ? String(site.available.normals) : T('nodata'));
    out.dry_spell = nm ? nm.dry_spell : null;
    out.available.dry_spell = out.dry_spell ? true
      : (site.available ? String(site.available.normals) : T('nodata'));

    /* seasonal water balance and irrigation need */
    if (nm && crop.kc && isNum(crop.kc.mid)) {
      var wb = waterBalance(nm.month_rain_mm, nm.month_et0_mm, crop.kc.mid, cyc,
        { season: 'wettest' });
      out.water = wb;
      out.available.water = wb ? true : T('err_shape');
      /* The dry season case as well. For an irrigation scheme this is the
       * number that matters, because it is when the canal has to supply
       * nearly all the water. */
      var wbd = waterBalance(nm.month_rain_mm, nm.month_et0_mm, crop.kc.mid, cyc,
        { season: 'driest' });
      out.water_dry_season = wbd;
      out.available.water_dry_season = wbd ? true : T('err_shape');
      /* also show the published seasonal water need next to our figure, so
       * the reader can compare. Null when FAO has no row for this crop. */
      out.published_water_need_mm = crop.water_mm
        ? { min: crop.water_mm.min, max: crop.water_mm.max,
          source: SOURCES[crop.water_mm.src], label: crop.water_mm.label }
        : null;
      if (wb && crop.ponded) {
        wb.note_en = 'Paddy is grown in standing water. Real need is higher '
          + 'than this because water also soaks downward and is used to flood '
          + 'the field before planting. Those two amounts are not counted here.';
        wb.note_id = 'Padi ditanam dengan air tergenang. Kebutuhan nyata lebih '
          + 'tinggi karena air juga meresap ke bawah dan dipakai untuk '
          + 'menggenangi sawah sebelum tanam. Dua hal itu tidak dihitung di sini.';
      }
    } else {
      out.water = null;
      out.water_dry_season = null;
      out.available.water = site.available ? String(site.available.normals)
        : T('nodata');
      out.available.water_dry_season = out.available.water;
      out.published_water_need_mm = null;
    }
    return out;
  }

  /* ------------------------------------------------------------------ *
   * USDA soil texture class from sand, silt and clay percentages.
   * The published triangle boundaries (USDA Soil Survey Manual), the same
   * rules js/area-report.js uses. Returns the class key in English, for
   * example 'silty clay', or null when a share is missing.
   * ------------------------------------------------------------------ */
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

  /* pH class index 0..10 on the USDA soil survey manual scale
   * (extremely acid ... very strongly alkaline), or null. */
  var PH_EDGES = [3.5, 4.5, 5.1, 5.6, 6.1, 6.6, 7.4, 7.9, 8.5, 9.1];
  function phClass(v) {
    if (!isNum(v)) return null;
    var i = 0;
    while (i < PH_EDGES.length && v >= PH_EDGES[i]) i++;
    return i;
  }

  /* ------------------------------------------------------------------ *
   * 10. what this module hands to the page
   * ------------------------------------------------------------------ */
  root.Agro = {
    VERSION: VERSION,
    CROPS: CROPS,
    SOURCES: SOURCES,
    STRINGS: STR,

    cropById: cropById,
    cropIds: function () { return CROPS.map(function (c) { return c.id; }); },

    fetchSite: fetchSite,
    suitability: suitability,
    agronomy: agronomy,

    /* single fetchers, handy for retrying just one panel */
    fetchElevation: fetchElevation,
    fetchSoil: fetchSoil,
    fetchPast: fetchPast,
    fetchForecast: fetchForecast,
    fetchFlood: fetchFlood,
    fetchClimate: fetchClimate,
    fetchCanals: fetchCanals,
    OVERPASS_MIRRORS: OVERPASS_MIRRORS,

    /* formulas, exposed so they can be checked and tested */
    gdd: gdd,
    wetSeason: wetSeason,
    drySpell: drySpell,
    effectiveRain: effectiveRain,
    cropDemand: cropDemand,
    waterBalance: waterBalance,
    normalsFrom: normalsFrom,
    usdaTexture: usdaTexture,
    phClass: phClass,

    t: T,
    clearCache: function () { cache = Object.create(null); },
    cacheSize: function () { return Object.keys(cache).length; }
  };

  /* Node can import this file for testing. The browser ignores this. */
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = root.Agro;
  }
})();
