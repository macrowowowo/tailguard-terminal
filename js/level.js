/* TailGuard, one level, rank and reasons function for every view of a cell.
 *
 * The Java map card (java/java.js), its Select area summary and My field
 * (desa/sawah.js) all describe a cell through TGLevel, so the same spot always
 * gets the same level, chance, rank and reasons, in English and Indonesian.
 * No dependencies. In Node, require('./js/level.js') returns the same object.
 *
 * TGLevel.describe(cell, lang, opts)
 *   cell  { band, q, why }
 *         band  chance band 0..4 from the cell files (bits 4-6), 7 = no chance stated
 *         q     rank fifth in its region 0..4 (bits 0-2), null if unknown
 *         why   TGLevel.decodeWhy(...) result, or null / 'none' when there is no reasons file
 *   lang  'en' or 'id' (anything else is read as 'id', the farmers' language)
 *   opts  { mean } stated chance per band (cells/index.json chance.mean), for chanceIn100
 *   returns {
 *     band, q, key ('high' | 'watch' | 'low' | 'none'), light ('bahaya' | 'waspada' | 'aman' | null),
 *     level     label of the level, e.g. 'Worth watching'
 *     chance    the band as words, e.g. '3 to 10 in 100'
 *     chanceIn100  'Of 100 fields with a score like this, about 6 had ...' ('' without opts.mean)
 *     rank      e.g. 'Highest 20%' (the label under 'Rank in its region')
 *     rankLong  e.g. 'Highest 20% in its region'
 *     reasons   { up: {group, label, hint} | null, dn: {group, label, hint} | null,
 *                 ndvi, lswi, typNdvi, typLswi, has } where has is false when no reasons file
 *     summary   one plain sentence with chance, rank and the main reason
 *   }
 *
 * Level rule. Chance band 3 or 4 (10 in 100 or more) is 'high'. Band 2 (3 to
 * 10 in 100) is 'watch'. Band 0 or 1 is 'low', except a cell in the highest
 * fifth of its region, which is 'watch', so a cell the map ranks highest 20%
 * is never called low. Band 7 is 'none'.
 * Traffic light for later phases, from the level: high = bahaya, watch =
 * waspada, low = aman. Not shown on screen yet.
 *
 * TGLevel.decodeWhy(g, nd, lw, typ)  the three bytes of one cell in a .why file
 *   (tools/build_why.py) to { up, dn, ndvi, lswi, typ }, or 'none' for g = 63.
 * TGLevel.t(key, lang)  shared labels (raised, lowered, rankHead, chanceHead, levelHead, ...).
 * TGLevel.COST  compute cost per season for all of Java, the one figure the site uses.
 * TGLevel.costText(lang)  that figure as text.
 *
 * Two versions of the forecast (cutoffs). '0601' uses satellite data to 1 June,
 * the early warning about a month before the season. '0630' uses data to
 * 30 June. The cell files of the 30 June version are cells/<TILE>_<YEAR>.bin
 * and .why, the 1 June version cells/<TILE>_<YEAR>_0601.bin and .why.
 *   describe(cell, lang, { mean, cutoff })  with cutoff '0601' the reason
 *     "Greenness just before 30 June" reads "Greenness just before 1 June"
 *   t(key, lang, cutoff)  with cutoff '0601' the source line names the 1 June version
 *   CUTOFFS  ['0601', '0630']
 *   cutLabel(cutoff, lang, long)  '1 June' or, long, '1 June version, early warning'
 *   groupLabel(group, lang, cutoff)  the name of one reason group
 *   fileKey(index, tile, year, cutoff)  { key, cutoff, fallback } of the cell
 *     file to read, the 30 June file when the 1 June one is missing, or null
 *   chanceFor(index, cutoff)  the { edges, mean } block of that version
 */
(function (root) {
  'use strict';

  const S = {
    en: {
      level: { high: 'Worth checking with your PPL', watch: 'Worth watching', low: 'Low', none: 'No chance stated' },
      chance: ['Under 1 in 100', '1 to 3 in 100', '3 to 10 in 100', '10 to 25 in 100', 'Over 25 in 100'],
      noChance: 'Not stated',
      of100: 'Of 100 fields with a score like this, about {x} had a dry-season planting shortfall.',
      lt1: 'Of 100 fields with a score like this, fewer than 1 had a dry-season planting shortfall.',
      wordsOnly: 'Over 25 in 100 is shown as a word only. Too few cells to check the number.',
      rank: ['Lowest 20%', '20 to 40%', '40 to 60%', '60 to 80%', 'Highest 20%'],
      inRegion: 'in its region',
      group: ['Greenness just before 30 June', 'Greenness over the whole season', 'Wetness and flooding', 'Fields around it', 'Terrain and land cover', 'Number and age of clear images'],
      hintUp: ['Often means less green than nearby land in June, or greenness falling, so little sign of a new crop.', 'Often means the main crop peaked late or weakly this season.', 'Often means drier soil or no recent flooding for planting.', 'Often means the rice land around it looks the same way.', 'Often means higher or steeper ground, or less rice land around it.', 'Often means clouds left few recent images, so the model is less sure.'],
      hintDn: ['Greenness just before 30 June looks normal.', 'The crop over the season looks normal.', 'Wetness and flooding look normal.', 'Fields around it look normal.', 'Terrain and land cover look normal.', 'There are enough recent clear images.'],
      raisedBy: 'Raised most by', loweredBy: 'Lowered most by',
      t: {
        levelHead: 'Level', chanceHead: 'Chance', rankHead: 'Rank in its region', whyHead: 'What drives this chance',
        raised: 'Raised the score most', lowered: 'Lowered it most', nothing: 'nothing stands out',
        green: 'Greenness, last image', wet: 'Wetness, last image', typical: 'region typical', noimg: 'no clear image',
        whyNone: 'Per-cell reasons are not available for this region yet.',
        src: 'Read from the model itself (LightGBM contributions, 30 June version). Rainfall is not an input.',
        src0601: 'Read from the model itself (LightGBM contributions, 1 June version). Rainfall is not an input.',
      },
      group0601: 'Greenness just before 1 June', hintDn0601: 'Greenness just before 1 June looks normal.',
      hintUp0601: 'Often means less green than nearby land in May, or greenness falling, so little sign of a new crop.',
      cut: { '0601': '1 June', '0630': '30 June' },
      cutLong: { '0601': '1 June version, early warning', '0630': '30 June version' },
    },
    id: {
      level: { high: 'Perlu dicek bersama PPL', watch: 'Perlu dipantau', low: 'Rendah', none: 'Peluang tidak dinyatakan' },
      chance: ['Di bawah 1 dari 100', '1 sampai 3 dari 100', '3 sampai 10 dari 100', '10 sampai 25 dari 100', 'Di atas 25 dari 100'],
      noChance: 'Tidak dinyatakan',
      of100: 'Dari 100 sawah dengan skor seperti ini, sekitar {x} kurang tanam pada kemarau.',
      lt1: 'Dari 100 sawah dengan skor seperti ini, kurang dari 1 yang kurang tanam pada kemarau.',
      wordsOnly: 'Di atas 25 dari 100 hanya ditampilkan sebagai kata. Terlalu sedikit sel untuk memeriksa angkanya.',
      rank: ['20% terendah', '20 sampai 40%', '40 sampai 60%', '60 sampai 80%', '20% tertinggi'],
      inRegion: 'di wilayahnya',
      group: ['Kehijauan menjelang 30 Juni', 'Kehijauan sepanjang musim', 'Kebasahan dan genangan', 'Sawah di sekitarnya', 'Medan dan tutupan lahan', 'Jumlah dan umur citra jernih'],
      hintUp: ['Biasanya berarti kurang hijau dibanding lahan sekitar pada bulan Juni, atau kehijauan menurun, jadi tanda tanaman baru sedikit.', 'Biasanya berarti puncak tanaman utama musim ini terlambat atau lemah.', 'Biasanya berarti tanah lebih kering atau belum ada genangan untuk tanam.', 'Biasanya berarti sawah di sekitarnya terlihat sama.', 'Biasanya berarti lahan lebih tinggi atau lebih miring, atau sawah di sekitarnya sedikit.', 'Biasanya berarti awan membuat citra terbaru sedikit, jadi model kurang yakin.'],
      hintDn: ['Kehijauan menjelang 30 Juni terlihat normal.', 'Tanaman sepanjang musim terlihat normal.', 'Kebasahan dan genangan terlihat normal.', 'Sawah di sekitarnya terlihat normal.', 'Medan dan tutupan lahan terlihat normal.', 'Citra jernih terbaru cukup banyak.'],
      raisedBy: 'Paling dinaikkan oleh', loweredBy: 'Paling diturunkan oleh',
      t: {
        levelHead: 'Tingkat', chanceHead: 'Peluang', rankHead: 'Peringkat di wilayahnya', whyHead: 'Penyebab peluang ini',
        raised: 'Paling menaikkan skor', lowered: 'Paling menurunkan', nothing: 'tidak ada yang menonjol',
        green: 'Kehijauan, citra terakhir', wet: 'Kebasahan, citra terakhir', typical: 'umumnya di wilayah', noimg: 'tidak ada citra jernih',
        whyNone: 'Alasan per petak belum tersedia untuk wilayah ini.',
        src: 'Dibaca dari model itu sendiri (kontribusi LightGBM, versi 30 Juni). Curah hujan bukan masukan.',
        src0601: 'Dibaca dari model itu sendiri (kontribusi LightGBM, versi 1 Juni). Curah hujan bukan masukan.',
      },
      group0601: 'Kehijauan menjelang 1 Juni', hintDn0601: 'Kehijauan menjelang 1 Juni terlihat normal.',
      hintUp0601: 'Biasanya berarti kurang hijau dibanding lahan sekitar pada bulan Mei, atau kehijauan menurun, jadi tanda tanaman baru sedikit.',
      cut: { '0601': '1 Juni', '0630': '30 Juni' },
      cutLong: { '0601': 'Versi 1 Juni, peringatan dini', '0630': 'Versi 30 Juni' },
    },
  };

  /* Compute cost per season for all of Java on a rented computer (paper
     Section 7), and the exchange rate used. Every page reads it from here. */
  const COST = { usdPerSeason: 7, rpPerUsd: 18417 };
  COST.rpPerSeason = Math.round((COST.usdPerSeason * COST.rpPerUsd) / 1000) * 1000;

  const L = (lang) => (lang === 'en' ? 'en' : 'id');
  const int = (v, lang) => Math.round(v).toLocaleString(L(lang) === 'id' ? 'id-ID' : 'en-US');
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const two = (v, lang) => (v == null ? '\u2013' : (L(lang) === 'id' ? v.toFixed(2).replace('.', ',') : v.toFixed(2)));

  function levelKey(band, q) {
    if (band == null || band > 4 || band < 0) return 'none';
    if (band >= 3) return 'high';
    if (band === 2 || q === 4) return 'watch';
    return 'low';
  }
  const LIGHT = { high: 'bahaya', watch: 'waspada', low: 'aman', none: null };

  function decodeWhy(g, nd, lw, typ) {
    if (g == null || g === 63) return 'none';
    const up = g & 7, dn = (g >> 3) & 7;
    return {
      up: up < 6 ? up : null, dn: dn < 6 ? dn : null,
      ndvi: nd == null || nd === 255 ? null : nd / 250,
      lswi: lw == null || lw === 255 ? null : lw / 250 - 0.5,
      typ: typ || null,
    };
  }

  /* Chance groups whose stated number failed the factor-of-two check of
     chance/RULES.md (stated and seen differ by more than two times). They are
     shown as a word only, never as a number. Source cells/chance_0601.json
     words_only (pooled): at 1 June the group over 25 in 100 (26 cells,
     stated 29, seen 8). The 30 June groups all pass pooled. */
  const WORDS_ONLY = { '0601': [4] };
  const wordsOnly = (band, cutoff) => !!(cutoff && WORDS_ONLY[cutoff] && WORDS_ONLY[cutoff].indexOf(band) >= 0);

  function chanceIn100(band, lang, mean, cutoff) {
    const v = mean && mean[band];
    if (typeof v !== 'number' || band > 4) return '';
    const s = S[L(lang)];
    if (wordsOnly(band, cutoff)) return s.wordsOnly;
    return v * 100 < 1 ? s.lt1 : s.of100.replace('{x}', String(Math.round(v * 100)));
  }

  function describe(cell, lang, opts) {
    const s = S[L(lang)], o = opts || {};
    const band = cell && typeof cell.band === 'number' ? cell.band : 7;
    const q = cell && typeof cell.q === 'number' && cell.q >= 0 && cell.q <= 4 ? cell.q : null;
    const key = levelKey(band, q);
    const w = cell && cell.why && cell.why !== 'none' ? cell.why : null;
    const reasons = { up: null, dn: null, ndvi: null, lswi: null, typNdvi: null, typLswi: null, has: !!w };
    if (w) {
      /* Group codes 0 to 5 name a reason. 6 and 7 mean none (raw .why codes). */
      const ok = (g) => typeof g === 'number' && g >= 0 && g < 6 && !!s.group[g];
      const early = o.cutoff === '0601';
      if (ok(w.up)) reasons.up = { group: w.up, label: groupLabel(w.up, lang, o.cutoff), hint: early && w.up === 0 ? s.hintUp0601 : s.hintUp[w.up] };
      if (ok(w.dn)) reasons.dn = { group: w.dn, label: groupLabel(w.dn, lang, o.cutoff), hint: early && w.dn === 0 ? s.hintDn0601 : s.hintDn[w.dn] };
      reasons.ndvi = w.ndvi; reasons.lswi = w.lswi;
      if (w.typ) { reasons.typNdvi = w.typ.ndvi; reasons.typLswi = w.typ.lswi; }
    }
    const chance = band <= 4 ? s.chance[band] : s.noChance;
    const rank = q == null ? '' : s.rank[q];
    const rankLong = q == null ? '' : rank + ' ' + s.inRegion;
    const parts = [chance + '.'];
    if (rankLong) parts.push(rankLong + '.');
    if (reasons.up) parts.push(s.raisedBy + ' ' + lower(reasons.up.label) + '.');
    else if (reasons.dn) parts.push(s.loweredBy + ' ' + lower(reasons.dn.label) + '.');
    return {
      band, q, key, light: LIGHT[key], level: s.level[key],
      chance, chanceIn100: chanceIn100(band, lang, o.mean, o.cutoff), rank, rankLong, reasons,
      summary: parts.join(' '),
    };
  }

  function t(key, lang, cutoff) {
    const tt = S[L(lang)].t;
    return cutoff === '0601' && tt[key + '0601'] ? tt[key + '0601'] : tt[key];
  }

  /* ------------------------------------------------- the two versions */
  const CUTOFFS = ['0601', '0630'];
  const cutLabel = (cutoff, lang, long) => S[L(lang)][long ? 'cutLong' : 'cut'][cutoff === '0601' ? '0601' : '0630'];
  function groupLabel(g, lang, cutoff) {
    const s = S[L(lang)];
    return g === 0 && cutoff === '0601' ? s.group0601 : s.group[g];
  }
  /* The cell file of one tile and season for a version. The 1 June file when
     it exists, else the 30 June file with fallback true. null without either. */
  function fileKey(index, tile, year, cutoff) {
    const files = (index && index.files) || {}, base = tile + '_' + year;
    if (cutoff === '0601' && files[base + '_0601']) return { key: base + '_0601', cutoff: '0601', fallback: false };
    if (files[base]) return { key: base, cutoff: '0630', fallback: cutoff === '0601' };
    return null;
  }
  /* Stated chance per band of a version (cells/index.json). The 1 June block
     is "chance_0601"; the 30 June block "chance" is used when it is missing. */
  const chanceFor = (index, cutoff) => (index && ((cutoff === '0601' && index.chance_0601) || index.chance)) || null;

  function costText(lang) {
    return L(lang) === 'en'
      ? 'Under US$' + COST.usdPerSeason + ' (Rp ' + int(COST.rpPerSeason, 'en') + ') rented, Rp ' + int(COST.rpPerUsd, 'en') + ' per US$'
      : 'Di bawah US$' + COST.usdPerSeason + ' (Rp ' + int(COST.rpPerSeason, 'id') + ') bila sewa, Rp ' + int(COST.rpPerUsd, 'id') + ' per US$';
  }

  const api = { describe, decodeWhy, levelKey, chanceIn100, t, two, costText, COST, strings: S,
    CUTOFFS, cutLabel, groupLabel, fileKey, chanceFor, wordsOnly, WORDS_ONLY };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.TGLevel = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : null));
