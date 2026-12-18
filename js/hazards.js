/* TailGuard, one unified disasters and hazards panel.
 *
 * Every hazard that could reach this farm in one severity ordered list, each
 * type with its own symbol and its own colour. The data comes from
 * web/data/context.json under the `hazards` key, built by src/fetch_context.py.
 *
 * Three things this module does NOT do.
 *   It does not decide severity. Severity arrives already set, with the name of
 *   the rule that set it, and every rule is written out in the JSON under
 *   hazards.severity_rules. The panel only sorts and draws.
 *   It does not invent a hazard. A hazard type with no free keyless source is
 *   listed as not monitored, with the reason, instead of being filled in.
 *   It does not estimate impact. The one short sentence under each hazard says
 *   what to look at or what to do, never a predicted loss.
 *
 * Colour and contrast. Each of the eight hazard colours was measured against
 * the panel background #111418 with the WCAG 2.1 relative luminance formula.
 * The lowest ratio is 5.30 to 1 and the highest 12.27 to 1, so every one clears
 * the 3 to 1 threshold for non-text graphics and also the 4.5 to 1 threshold
 * for text. Call Hazards.contrast() to recompute the whole table in the
 * browser, so the claim is checkable and cannot drift from the code.
 *
 * Colour is the second cue, not the first. Eight hues cannot all be told apart
 * by everyone, so the symbol shape carries the type, the type is written out in
 * words, and severity is carried by the list order and by a word, never by
 * colour alone.
 */
(function () {
  'use strict';

  var ROOT = (typeof window !== 'undefined') ? window : globalThis;
  var PANEL_BG = '#111418';   // var(--panel) in web/styles.css

  /* ------------------------------------------------------------- symbols
   * One inline SVG path per hazard type, drawn as strokes in a 24 by 24 box.
   * Strokes rather than fills because a thin outline stays legible at 16 px,
   * and because one path string per type keeps this map easy to read.
   * No emoji anywhere. An emoji is a font the reader may not have, renders in
   * a colour we do not control and is announced badly by screen readers.
   */
  var SYMBOLS = {
    fire: {
      colour: '#ffa033',
      // Flame with an inner curl.
      d: 'M12 2.6c3 4.1 5.2 5.4 5.2 9.2a5.2 5.2 0 0 1 -10.4 0c0 -2.4 1.3 -3.8 '
        + '2.4 -4.8 0 1.9 0.8 2.9 2 3.4 0.4 -3.4 -1.2 -5.6 0.8 -7.8z',
    },
    flood: {
      colour: '#4a9cff',
      // Two waves with an arrow above them, water rising.
      d: 'M3 13.6c1.9 -1.7 3.4 -1.7 5.3 0 1.9 1.7 3.4 1.7 5.3 0 1.9 -1.7 3.4 -1.7 5.3 0'
        + 'M3 18.2c1.9 -1.7 3.4 -1.7 5.3 0 1.9 1.7 3.4 1.7 5.3 0 1.9 -1.7 3.4 -1.7 5.3 0'
        + 'M12 10V3.2M9 6.2 12 3.2 15 6.2',
    },
    earthquake: {
      colour: '#ab8cf7',
      // Seismograph trace, flat then two sharp swings.
      d: 'M2 12.5 L5.4 12.5 L7.8 5.2 L10.8 19.6 L13.8 8.4 L16 12.5 L22 12.5',
    },
    volcano: {
      colour: '#ff3b5c',
      // Cone on a ground line, open crater, three spikes of ejecta.
      d: 'M2.6 20.4H21.4M4 20.4 L8.9 10.4H15.1L20 20.4M9.2 10.4H14.8'
        + 'M12 7.8V3.4M8.7 8 L7.3 5M15.3 8 L16.7 5',
    },
    drought: {
      colour: '#e8d44d',
      // Sun with rays above cracked ground.
      d: 'M12 3.6a3 3 0 0 1 0 6 3 3 0 0 1 0 -6M12 1V2.3M7.9 2.7 L8.8 3.7'
        + 'M16.1 2.7 L15.2 3.7M4.4 6.6H5.7M18.3 6.6H19.6'
        + 'M3 15.6H21M7 15.6 L5.6 20.4M12 15.6 L13.1 20.4M17 15.6 L15.6 20.4',
    },
    storm: {
      colour: '#2ad2cf',
      // Cloud with a lightning bolt.
      d: 'M7.2 14.8a3.6 3.6 0 0 1 0.5 -7.1 5 5 0 0 1 9.4 1.3 3.1 3.1 0 0 1 -0.4 5.8'
        + 'M7.2 14.8H16.7M13.2 12.4 L10 17.4H12.8L11.4 21.6',
    },
    heat: {
      colour: '#ff6ec7',
      // Thermometer with a full bulb and three scale marks.
      d: 'M14 14.9V5.4a2 2 0 0 0 -4 0v9.5a3.3 3.3 0 1 0 4 0'
        + 'M16.8 7.4H19.8M16.8 11H19.8M16.8 14.6H19.8M12 11.4V16.4',
    },
    rain: {
      colour: '#7cc4ff',
      // Cloud with three falling drops.
      d: 'M7.2 12.4a3.6 3.6 0 0 1 0.5 -7.1 5 5 0 0 1 9.4 1.3 3.1 3.1 0 0 1 -0.4 5.8'
        + 'M7.2 12.4H16.7M8.4 15.4 L7.2 18.8M12 15.4 L10.8 18.8M15.6 15.4 L14.4 18.8',
    },
    tsunami: {
      colour: '#8fd9ff',
      // Tall breaking wave over a flat shore line.
      d: 'M2.2 19.6H21.8M3 16c0 -7 4.6 -11.4 9.4 -11.4 3.4 0 5.8 2.1 5.8 4.7 0 2.1 '
        + '-1.6 3.6 -3.5 3.6 -1.5 0 -2.6 -1 -2.6 -2.3 0 -1.1 0.8 -1.9 1.8 -1.9'
        + 'M3 16c2.6 -1.9 5 -1.9 7.6 0',
    },
    pest: {
      colour: '#5fd35f',
      // Beetle, oval body, two antennae, three legs each side.
      d: 'M12 7.6c2.2 0 3.9 2.3 3.9 5.1 0 2.8 -1.7 5.1 -3.9 5.1 -2.2 0 -3.9 -2.3 -3.9 -5.1 '
        + '0 -2.8 1.7 -5.1 3.9 -5.1M12 7.6V5.2M10.1 3.3 L12 5.2 L13.9 3.3'
        + 'M8.3 10.2H6.3M8.3 13.4H6.1M8.3 16.4 L6.7 17.8'
        + 'M15.7 10.2H17.7M15.7 13.4H17.9M15.7 16.4 L17.3 17.8M12 9.2V16.8',
    },
  };

  // Marker radius on the map, in pixels, by severity. Severity is encoded twice,
  // in the size and in the word, so it survives any colour vision.
  var MAP_RADIUS = { extreme: 11, high: 9, moderate: 7, low: 5 };
  var SEVERITY_ORDER = ['extreme', 'high', 'moderate', 'low'];
  var RANK = { extreme: 4, high: 3, moderate: 2, low: 1 };

  /* --------------------------------------------------------------- strings
   * This module keeps its own dictionary so web/i18n.js is untouched.
   * Short sentences. A farmer or an irrigation officer has to understand every
   * line of this without a glossary.
   */
  var STR = {
    en: {
      'panel.title': 'Disasters and hazards',
      'panel.one': 'One list for every hazard that could reach this farm.',
      'panel.worst': 'worst now',
      'panel.count': 'hazards listed',
      'panel.asat': 'data from',
      'panel.quiet': 'No hazard reaches a warning level right now.',
      'panel.quietsub': 'The feeds answered. Nothing in them passed a threshold.',
      'panel.nodata': 'No hazard data yet',
      'panel.nodatasub': 'Run python src/fetch_context.py to build it.',
      'panel.old': 'This context.json was built before the hazard list existed.',
      'panel.oldsub': 'Run python src/fetch_context.py again.',
      'panel.notmon': 'Not monitored',
      'panel.rulenote': 'Every severity above comes from a written rule, not a guess. '
        + 'The rules are in context.json under hazards.severity_rules.',
      'panel.distnote': 'Distance and direction are measured from the centre of the '
        + 'study area to the hazard.',
      'panel.more': 'more of this kind',
      'panel.from': 'from',
      'panel.open': 'open the source',
      'panel.atfield': 'At your field.',
      'panel.unknownwhere': 'Position not published.',
      'panel.km': 'km to the',
      'panel.when': 'seen',
      'panel.novalue': 'the source publishes no number for this',

      'sev.extreme': 'extreme',
      'sev.high': 'high',
      'sev.moderate': 'moderate',
      'sev.low': 'low',

      'type.fire': 'Fire',
      'type.flood': 'Flood',
      'type.earthquake': 'Earthquake',
      'type.volcano': 'Volcano',
      'type.drought': 'Drought',
      'type.storm': 'Strong wind',
      'type.heat': 'Heat',
      'type.rain': 'Heavy rain',
      'type.pest': 'Pests',
      'type.tsunami': 'Tsunami',

      // Units, short and in words, because the feeds write them for engineers.
      'unit.magnitude': 'magnitude',
      'unit.percent of normal': 'out of 100 mm of normal rain',
      'unit.MW of radiated heat': 'MW of heat',
      'unit.VIIRS hot spots within 10 km of the summit': 'satellite hot spots near the summit',
      'unit.mm in one day': 'mm in one day',
      'unit.C': 'degrees',
      'unit.km/h': 'km an hour',

      'dir.N': 'north', 'dir.NE': 'north east', 'dir.E': 'east',
      'dir.SE': 'south east', 'dir.S': 'south', 'dir.SW': 'south west',
      'dir.W': 'west', 'dir.NW': 'north west',

      'title.fire': 'Fire burning',
      'title.fire.upwind': 'Fire burning upwind',
      'title.earthquake': 'Earthquake, strength {v}',
      'title.volcano.erupting': '{name} volcano is erupting',
      'title.volcano.continuing': '{name} volcano is still erupting',
      'title.volcano.unrest': '{name} volcano is waking up',
      'title.volcano.other': '{name} volcano is being watched',
      'title.flood': 'River water is high, {v} cubic metres a second',
      'title.drought': 'Rain is only {v} out of every 100 mm you normally get',
      'title.rain': 'Heavy rain coming, {v} mm in one day',
      'title.heat': 'Hot days coming, up to {v} degrees',
      'title.storm': 'Strong wind coming, {v} km an hour',

      'mean.fire.extreme': 'Fire is at the field. Get people and animals out first.',
      'mean.fire.high': 'The wind blows from the fire to here. Check the air reading.',
      'mean.fire.moderate': 'Close enough that smoke can arrive. Check the air reading.',
      'mean.fire.low': 'Too far to burn your field. Smoke can still travel.',
      'mean.earthquake.extreme': 'Big and close. Walk the canal and look for new cracks.',
      'mean.earthquake.high': 'Big and not far. Look at the canal walls and the gates.',
      'mean.earthquake.moderate': 'You may have felt it. A look at the gates is worth it.',
      'mean.earthquake.low': 'Too far to damage your field.',
      'mean.volcano.extreme': 'Close and erupting. Ash can fall on the crop.',
      'mean.volcano.high': 'Erupting in this region. Wind can carry ash a long way.',
      'mean.volcano.moderate': 'Erupting, but far away. Watch if the wind turns this way.',
      'mean.volcano.low': 'Listed this week. No effect expected here.',
      'mean.flood.extreme': 'River very high. Low fields beside the canal can go under.',
      'mean.flood.high': 'River high. Keep the drains open and watch the canal.',
      'mean.flood.moderate': 'River above normal. Keep the drains open.',
      'mean.flood.low': 'River a little above normal.',
      'mean.drought.extreme': 'Far less rain than normal. The canal must supply much more water.',
      'mean.drought.high': 'Much less rain than normal. Expect to irrigate more.',
      'mean.drought.moderate': 'Less rain than normal. Expect to irrigate more.',
      'mean.drought.low': 'A little less rain than normal. Nothing to do yet.',
      'mean.rain.extreme': 'Very heavy rain. Open the drains before it arrives.',
      'mean.rain.high': 'Very heavy rain. Open the drains before it arrives.',
      'mean.rain.moderate': 'Heavy rain. Check that the drains are clear.',
      'mean.rain.low': 'Rain on the way. Check the drains.',
      'mean.heat.extreme': 'Many days above 35 degrees. Rice flowering now may set no grain.',
      'mean.heat.high': 'Several days above 35 degrees. Keep water in the field if you can.',
      'mean.heat.moderate': 'One hot day above 35 degrees. Keep water in the field.',
      'mean.heat.low': 'Warm days ahead.',
      'mean.storm.extreme': 'Storm force wind. Tall rice can be flattened.',
      'mean.storm.high': 'Gale force wind. Tall rice can be flattened.',
      'mean.storm.moderate': 'Strong wind. Tall rice may lean over.',
      'mean.storm.low': 'Strong wind reported, far from here.',
      'mean.pest.low': 'Not monitored.',
    },
    id: {
      'panel.title': 'Bencana dan bahaya',
      'panel.one': 'Satu daftar untuk semua bahaya yang bisa sampai ke sawah ini.',
      'panel.worst': 'paling berat sekarang',
      'panel.count': 'bahaya terdaftar',
      'panel.asat': 'data dari',
      'panel.quiet': 'Saat ini tidak ada bahaya yang mencapai batas peringatan.',
      'panel.quietsub': 'Semua sumber data menjawab. Tidak ada yang melewati batas.',
      'panel.nodata': 'Belum ada data bahaya',
      'panel.nodatasub': 'Jalankan python src/fetch_context.py untuk membuatnya.',
      'panel.old': 'File context.json ini dibuat sebelum daftar bahaya ada.',
      'panel.oldsub': 'Jalankan python src/fetch_context.py sekali lagi.',
      'panel.notmon': 'Tidak dipantau',
      'panel.rulenote': 'Setiap tingkat bahaya di atas berasal dari aturan tertulis, bukan '
        + 'kira-kira. Aturannya ada di context.json pada hazards.severity_rules.',
      'panel.distnote': 'Jarak dan arah diukur dari tengah wilayah kajian ke lokasi bahaya.',
      'panel.more': 'lagi yang sejenis',
      'panel.from': 'dari',
      'panel.open': 'buka sumbernya',
      'panel.atfield': 'Di sawah Anda.',
      'panel.unknownwhere': 'Lokasi tidak diterbitkan.',
      'panel.km': 'km ke arah',
      'panel.when': 'terpantau',
      'panel.novalue': 'sumber tidak menerbitkan angka untuk ini',

      'sev.extreme': 'ekstrem',
      'sev.high': 'tinggi',
      'sev.moderate': 'sedang',
      'sev.low': 'rendah',

      'type.fire': 'Kebakaran',
      'type.flood': 'Banjir',
      'type.earthquake': 'Gempa bumi',
      'type.volcano': 'Gunung berapi',
      'type.drought': 'Kekeringan',
      'type.storm': 'Angin kencang',
      'type.heat': 'Cuaca panas',
      'type.rain': 'Hujan lebat',
      'type.pest': 'Hama',
      'type.tsunami': 'Tsunami',

      'unit.magnitude': 'kekuatan',
      'unit.percent of normal': 'dari 100 mm hujan normal',
      'unit.MW of radiated heat': 'MW panas',
      'unit.VIIRS hot spots within 10 km of the summit': 'titik panas satelit dekat puncak',
      'unit.mm in one day': 'mm dalam satu hari',
      'unit.C': 'derajat',
      'unit.km/h': 'km per jam',

      'dir.N': 'utara', 'dir.NE': 'timur laut', 'dir.E': 'timur',
      'dir.SE': 'tenggara', 'dir.S': 'selatan', 'dir.SW': 'barat daya',
      'dir.W': 'barat', 'dir.NW': 'barat laut',

      'title.fire': 'Ada kebakaran',
      'title.fire.upwind': 'Ada kebakaran di arah datangnya angin',
      'title.earthquake': 'Gempa bumi, kekuatan {v}',
      'title.volcano.erupting': 'Gunung {name} sedang meletus',
      'title.volcano.continuing': 'Gunung {name} masih meletus',
      'title.volcano.unrest': 'Gunung {name} mulai bergejolak',
      'title.volcano.other': 'Gunung {name} sedang diawasi',
      'title.flood': 'Air sungai tinggi, {v} meter kubik per detik',
      'title.drought': 'Hujan hanya {v} dari setiap 100 mm yang biasanya turun',
      'title.rain': 'Hujan lebat akan datang, {v} mm dalam satu hari',
      'title.heat': 'Hari panas akan datang, sampai {v} derajat',
      'title.storm': 'Angin kencang akan datang, {v} km per jam',

      'mean.fire.extreme': 'Api ada di sawah. Keluarkan orang dan hewan lebih dulu.',
      'mean.fire.high': 'Angin bertiup dari arah kebakaran ke sini. Lihat angka udara.',
      'mean.fire.moderate': 'Cukup dekat sehingga asap bisa sampai. Lihat angka udara.',
      'mean.fire.low': 'Terlalu jauh untuk membakar sawah Anda. Asap masih bisa terbawa.',
      'mean.earthquake.extreme': 'Besar dan dekat. Jalan di sepanjang saluran, cari '
        + 'keretakan baru.',
      'mean.earthquake.high': 'Besar dan tidak jauh. Periksa tanggul saluran dan pintu air.',
      'mean.earthquake.moderate': 'Mungkin terasa. Sebaiknya periksa pintu air.',
      'mean.earthquake.low': 'Terlalu jauh untuk merusak sawah Anda.',
      'mean.volcano.extreme': 'Dekat dan sedang meletus. Abu bisa jatuh di tanaman.',
      'mean.volcano.high': 'Meletus di wilayah ini. Angin bisa membawa abu sangat jauh.',
      'mean.volcano.moderate': 'Meletus, tetapi jauh. Perhatikan bila angin berbalik ke sini.',
      'mean.volcano.low': 'Tercatat minggu ini. Tidak diperkirakan berdampak di sini.',
      'mean.flood.extreme': 'Sungai sangat tinggi. Sawah rendah di tepi saluran bisa '
        + 'terendam.',
      'mean.flood.high': 'Sungai tinggi. Buka saluran pembuang dan awasi saluran.',
      'mean.flood.moderate': 'Sungai di atas normal. Buka saluran pembuang.',
      'mean.flood.low': 'Sungai sedikit di atas normal.',
      'mean.drought.extreme': 'Hujan jauh di bawah normal. Saluran harus memberi air '
        + 'jauh lebih banyak.',
      'mean.drought.high': 'Hujan banyak berkurang. Siapkan pengairan lebih sering.',
      'mean.drought.moderate': 'Hujan di bawah normal. Siapkan pengairan lebih sering.',
      'mean.drought.low': 'Hujan sedikit di bawah normal. Belum perlu tindakan.',
      'mean.rain.extreme': 'Hujan sangat lebat. Buka saluran pembuang sebelum hujan datang.',
      'mean.rain.high': 'Hujan sangat lebat. Buka saluran pembuang sebelum hujan datang.',
      'mean.rain.moderate': 'Hujan lebat. Pastikan saluran pembuang lancar.',
      'mean.rain.low': 'Hujan akan datang. Periksa saluran pembuang.',
      'mean.heat.extreme': 'Banyak hari di atas 35 derajat. Padi yang sedang berbunga '
        + 'bisa gagal mengisi bulir.',
      'mean.heat.high': 'Beberapa hari di atas 35 derajat. Jaga air tetap di sawah bila bisa.',
      'mean.heat.moderate': 'Satu hari panas di atas 35 derajat. Jaga air tetap di sawah.',
      'mean.heat.low': 'Hari hangat akan datang.',
      'mean.storm.extreme': 'Angin sekuat badai. Padi yang tinggi bisa rebah.',
      'mean.storm.high': 'Angin sangat kencang. Padi yang tinggi bisa rebah.',
      'mean.storm.moderate': 'Angin kencang. Padi yang tinggi bisa miring.',
      'mean.storm.low': 'Angin kencang dilaporkan, jauh dari sini.',
      'mean.pest.low': 'Tidak dipantau.',
    },
  };

  /* --------------------------------------------------------------- helpers */
  var TG = ROOT.TG || {};

  function lang() {
    var l = TG.lang;
    return (l === 'id') ? 'id' : 'en';
  }

  function t(key, vars) {
    var dict = STR[lang()] || STR.en;
    var s = dict[key];
    if (s === undefined) s = STR.en[key];
    if (s === undefined) return key;
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
  }

  /** True only if the key really exists, so a caller can fall back properly.
      t() returns the key itself when it misses, which is truthy and would
      otherwise defeat every `t(k) || fallback`. */
  function hasStr(key) {
    var dict = STR[lang()] || STR.en;
    return dict[key] !== undefined || STR.en[key] !== undefined;
  }

  /** The unit in words, translated where we know it, raw where we do not. */
  function unitLabel(unit) {
    if (!unit) return '';
    return hasStr('unit.' + unit) ? t('unit.' + unit) : String(unit);
  }

  /* Only http and https may become a link. The source strings come from third
     party feeds, and a javascript: or data: href in one of them would run in
     the reader's browser. A rejected URL is shown as plain text instead. */
  function safeUrl(u) {
    if (!u) return null;
    var s = String(u).trim();
    return /^https?:\/\//i.test(s) ? s : null;
  }

  // Use the shared escaper when app.js is loaded, otherwise our own, so this
  // module still works if it is ever opened on its own.
  function esc(s) {
    if (typeof TG.esc === 'function') return TG.esc(s);
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* ---- contrast, so the colour claim in the header comment is checkable */
  function channels(hex) {
    var h = String(hex).replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [0, 2, 4].map(function (i) { return parseInt(h.slice(i, i + 2), 16) / 255; });
  }

  /** WCAG 2.1 relative luminance. */
  function luminance(hex) {
    var c = channels(hex).map(function (v) {
      return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }

  function contrastRatio(a, b) {
    var la = luminance(a), lb = luminance(b);
    return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
  }

  /**
   * Every hazard colour measured against the panel background.
   * 3 to 1 is the WCAG 2.1 threshold for non-text graphics, 4.5 to 1 for text.
   */
  function contrast(background) {
    var bg = background || PANEL_BG;
    return Object.keys(SYMBOLS).map(function (k) {
      var r = contrastRatio(SYMBOLS[k].colour, bg);
      return {
        type: k, colour: SYMBOLS[k].colour, background: bg,
        ratio: Math.round(r * 100) / 100,
        passes_graphic_3to1: r >= 3,
        passes_text_4point5to1: r >= 4.5,
      };
    });
  }

  /** Inline SVG for one hazard type, in that type's colour. */
  function svg(type, size, colour) {
    var sym = SYMBOLS[type];
    if (!sym) return '';
    var px = size || 20;
    return '<svg class="hz-sym" width="' + px + '" height="' + px + '" viewBox="0 0 24 24"'
      + ' fill="none" stroke="' + esc(colour || sym.colour) + '" stroke-width="1.7"'
      + ' stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"'
      + ' focusable="false"><path d="' + esc(sym.d) + '"/></svg>';
  }

  /** Compass bearing to one of eight plain words. */
  function direction(rec) {
    var deg = rec.bearing_deg;
    if (typeof deg !== 'number') {
      // Fall back to the 16 point code the data carries, folded to 8 points.
      var code = String(rec.bearing || '').toUpperCase();
      if (!code) return null;
      var idx16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
        'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'].indexOf(code);
      if (idx16 < 0) return null;
      deg = idx16 * 22.5;
    }
    var eight = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    return t('dir.' + eight[Math.round(deg / 45) % 8]);
  }

  /** "136 km to the south west", or "At your field" where there is no direction. */
  function wherePhrase(rec) {
    if (rec.distance_km === null || rec.distance_km === undefined) {
      return t('panel.unknownwhere');
    }
    if (rec.distance_km === 0) return t('panel.atfield');
    var dir = direction(rec);
    var km = (rec.distance_km >= 100)
      ? Math.round(rec.distance_km) : rec.distance_km;
    if (!dir) return km + ' km.';
    return km + ' ' + t('panel.km') + ' ' + dir + '.';
  }

  /* Plain language title. Built here rather than taken from the record, because
     the record's own title is English only. The numbers are the record's. */
  function plainTitle(rec) {
    var d = rec.detail || {};
    switch (rec.type) {
      case 'fire':
        return d.upwind ? t('title.fire.upwind') : t('title.fire');
      case 'earthquake':
        return t('title.earthquake', { v: rec.value });
      case 'volcano': {
        var name = d.volcano || '';
        var st = String(d.gvp_status || '').toLowerCase();
        var key = st.indexOf('new eruptive') === 0 ? 'title.volcano.erupting'
          : st.indexOf('eruptive') >= 0 || st.indexOf('ongoing') >= 0
            ? 'title.volcano.continuing'
            : st.indexOf('unrest') >= 0 ? 'title.volcano.unrest'
              : 'title.volcano.other';
        return name ? t(key, { name: name }) : t('type.volcano');
      }
      case 'flood':
        return rec.value === null || rec.value === undefined
          ? t('type.flood') : t('title.flood', { v: rec.value });
      case 'drought':
        return rec.value === null || rec.value === undefined
          ? t('type.drought') : t('title.drought', { v: Math.round(rec.value) });
      case 'rain':
        return t('title.rain', { v: rec.value });
      case 'heat':
        return t('title.heat', { v: rec.value });
      case 'storm':
        // A wind forecast has a km/h figure. A GDACS cyclone notice does not,
        // so it keeps the name the feed gave it.
        return rec.severity_rule === 'wind.beaufort'
          ? t('title.storm', { v: rec.value })
          : (rec.title || t('type.storm'));
      default:
        return rec.title
          || (hasStr('type.' + rec.type) ? t('type.' + rec.type) : rec.type);
    }
  }

  /** One short sentence, what this means for the farm. */
  function meaning(rec) {
    var k = 'mean.' + rec.type + '.' + rec.severity;
    var dict = STR[lang()] || STR.en;
    if (dict[k] !== undefined || STR.en[k] !== undefined) return t(k);
    return '';
  }

  /** "2026-11-10 14:31", the same shape the rest of the terminal uses. */
  function whenText(s) {
    if (!s) return '';
    var str = String(s);
    if (/^\d{4}-\d\d-\d\d$/.test(str)) return str;
    var m = str.match(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d)/);
    return m ? m[1] + ' ' + m[2] : str;
  }

  /* ------------------------------------------------------------ stylesheet
   * The module brings its own rules, keyed on its own class names, and reads
   * every colour from the theme tokens in web/styles.css. Nothing here edits
   * that file. Injected once.
   */
  var CSS = ''
    + '.hz-wrap{font-family:var(--sans)}'
    + '.hz-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;'
      + 'padding-bottom:8px;border-bottom:1px solid var(--line)}'
    + '.hz-worst{font-family:var(--mono);font-size:11px;'
      + 'padding:2px 7px;border:1px solid currentColor}'
    + '.hz-meta{font-family:var(--mono);font-size:11px;color:var(--dim)}'
    + '.hz-list{list-style:none;margin:0;padding:0}'
    + '.hz-item{display:grid;grid-template-columns:28px 1fr;gap:10px;'
      + 'padding:10px 0;border-bottom:1px solid var(--line);min-height:44px}'
    + '.hz-item:last-child{border-bottom:0}'
    + '.hz-icon{display:flex;align-items:flex-start;justify-content:center;padding-top:1px}'
    + '.hz-title{font-size:13px;color:var(--text);font-weight:600;line-height:1.35}'
    + '.hz-row2{font-family:var(--mono);font-size:11px;color:var(--dim);margin-top:3px;'
      + 'display:flex;flex-wrap:wrap;gap:4px 10px;align-items:baseline}'
    + '.hz-sev{font-family:var(--mono);font-size:10px;'
      + 'border:1px solid currentColor;padding:0 4px}'
    + '.hz-mean{font-size:12px;color:var(--text);margin-top:4px;line-height:1.45}'
    + '.hz-src{font-family:var(--mono);font-size:10px;color:var(--faint);margin-top:4px}'
    + '.hz-src a{color:var(--faint);text-decoration:underline;'
      + 'display:inline-block;padding:2px 0}'
    + '.hz-src a:hover{color:var(--text)}'
    + '.hz-wrap a:focus-visible,.hz-wrap [tabindex]:focus-visible{'
      + 'outline:2px solid var(--amber);outline-offset:2px}'
    + '.hz-notmon{margin-top:12px;padding-top:8px;border-top:1px solid var(--line)}'
    + '.hz-notmon h4{font-family:var(--mono);font-size:10px;'
      + 'color:var(--dim);margin:0 0 6px;font-weight:500}'
    + '.hz-nm{display:flex;align-items:center;gap:8px;font-size:12px;'
      + 'color:var(--faint);padding:3px 0;min-height:24px}'
    + '.hz-nm .hz-dash{font-family:var(--mono);color:var(--dim);cursor:help;'
      + 'border-bottom:1px dotted var(--line-bright)}'
    + '.hz-note{color:var(--faint);font-size:11px;margin-top:10px;line-height:1.6}'
    // Severity is in the word and in the order. The tint is a third cue only.
    + '.hz-item[data-sev="extreme"]{background:rgba(255,59,92,.07)}'
    + '.hz-item[data-sev="high"]{background:rgba(255,160,51,.05)}'
    + '@media (pointer:coarse){'
      + '.hz-item{padding:14px 0;min-height:56px}'
      + '.hz-src a{min-height:44px;line-height:44px}'
      + '.hz-nm{min-height:44px}}'
    + '@media (prefers-reduced-motion:no-preference){'
      + '.hz-src a{transition:color .15s ease}}';

  function ensureStyle() {
    if (typeof document === 'undefined') return;
    if (document.getElementById('hz-style')) return;
    var el = document.createElement('style');
    el.id = 'hz-style';
    el.textContent = CSS;
    document.head.appendChild(el);
  }

  /* ----------------------------------------------------------------- render */
  function emptyBlock(title, sub) {
    if (typeof TG.emptyState === 'function') return TG.emptyState(title, sub);
    return '<div class="hz-note"><strong>' + esc(title) + '</strong><br>' + esc(sub) + '</div>';
  }

  /** The list, already severity ordered by the builder, re-sorted defensively. */
  function ordered(items) {
    return items.slice().sort(function (a, b) {
      var ra = RANK[a.severity] || 0, rb = RANK[b.severity] || 0;
      if (ra !== rb) return rb - ra;
      var da = (a.distance_km === null || a.distance_km === undefined) ? 1e9 : a.distance_km;
      var db = (b.distance_km === null || b.distance_km === undefined) ? 1e9 : b.distance_km;
      return da - db;
    });
  }

  function itemHtml(rec) {
    var sym = SYMBOLS[rec.type] || { colour: 'var(--dim)', d: '' };
    var colour = sym.colour;
    var typeName = hasStr('type.' + rec.type) ? t('type.' + rec.type) : rec.type;
    var extra = (rec.type_count && rec.type_count > 1)
      ? (rec.type_count - 1) + ' ' + t('panel.more') : '';
    var when = whenText(rec.when);
    var unit = unitLabel(rec.unit);
    var valueBit = (rec.value === null || rec.value === undefined)
      // House rule, a value that cannot be shown is a dash with the reason.
      ? '<span class="hz-dash" tabindex="0" title="'
        + esc(rec.unit || t('panel.novalue')) + '">' + (TG.DASH || '-') + '</span>'
      : esc(rec.value) + (unit ? ' ' + esc(unit) : '');

    var bits = [
      '<span class="hz-sev" style="color:' + esc(colour) + '">'
        + esc(t('sev.' + rec.severity)) + '</span>',
      '<span>' + esc(typeName) + '</span>',
      '<span>' + esc(wherePhrase(rec)) + '</span>',
      '<span>' + valueBit + '</span>',
    ];
    if (when) bits.push('<span>' + esc(t('panel.when')) + ' ' + esc(when) + '</span>');
    if (extra) bits.push('<span>' + esc(extra) + '</span>');

    var src = '';
    if (rec.source) {
      var href = safeUrl(rec.url);
      src = esc(t('panel.from')) + ' ' + (href
        ? '<a href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">'
          + esc(rec.source) + '</a>'
        : esc(rec.source));
    }
    var mean = meaning(rec);

    return '<li class="hz-item" data-sev="' + esc(rec.severity) + '"'
      + ' data-type="' + esc(rec.type) + '">'
      + '<span class="hz-icon">' + svg(rec.type, 22) + '</span>'
      + '<span>'
        + '<span class="hz-title">' + esc(plainTitle(rec)) + '</span>'
        + '<span class="hz-row2">' + bits.join('') + '</span>'
        + (mean ? '<span class="hz-mean">' + esc(mean) + '</span>' : '')
        + (src ? '<span class="hz-src">' + src + '</span>' : '')
      + '</span></li>';
  }

  function notMonitoredHtml(list) {
    if (!list || !list.length) return '';
    return '<div class="hz-notmon"><h4>' + esc(t('panel.notmon')) + '</h4>'
      + list.map(function (n) {
        var why = n.reason || '';
        if (n.would_need) why = why + ' ' + n.would_need;
        var name = hasStr('type.' + n.type) ? t('type.' + n.type) : n.type;
        return '<div class="hz-nm">' + svg(n.type, 18)
          + '<span>' + esc(name) + '</span>'
          + '<span class="hz-dash" tabindex="0" title="' + esc(why) + '">'
          + (TG.DASH || '-') + '</span></div>';
      }).join('')
      + '</div>';
  }

  /**
   * Draw the one unified hazard panel into `container`.
   * `context` is the parsed web/data/context.json.
   */
  function render(container, context) {
    var host = (typeof container === 'string' && typeof document !== 'undefined')
      ? document.getElementById(container) : container;
    if (!host) return;
    ensureStyle();

    if (!context) {
      host.innerHTML = emptyBlock(t('panel.nodata'), t('panel.nodatasub'));
      return;
    }
    var H = context.hazards;
    if (!H) {
      // The file exists but predates the hazard list, or the build failed.
      var why = (context.available && context.available.hazards
        && context.available.hazards !== true)
        ? String(context.available.hazards) : t('panel.oldsub');
      host.innerHTML = emptyBlock(t('panel.old'), why);
      return;
    }

    var items = ordered(H.items || []);
    var worst = H.worst_severity;
    var worstColour = worst === 'extreme' ? 'var(--bad)'
      : worst === 'high' ? 'var(--amber)'
        : worst === 'moderate' ? 'var(--amber)' : 'var(--ok)';

    var head = '<div class="hz-head">'
      + (worst
        ? '<span class="hz-worst" style="color:' + worstColour + '">'
          + esc(t('sev.' + worst)) + '</span>' : '')
      + '<span class="hz-meta">' + items.length + ' ' + esc(t('panel.count')) + '</span>'
      + (H.generated_utc
        ? '<span class="hz-meta">' + esc(t('panel.asat')) + ' '
          + esc(whenText(H.generated_utc)) + '</span>' : '')
      + '</div>';

    var body = items.length
      ? '<ul class="hz-list">' + items.map(itemHtml).join('') + '</ul>'
      : emptyBlock(t('panel.quiet'), t('panel.quietsub'));

    host.innerHTML = '<div class="hz-wrap">' + head + body
      + notMonitoredHtml(H.not_monitored)
      + '<p class="hz-note">' + esc(t('panel.one')) + ' ' + esc(t('panel.distnote'))
      + ' ' + esc(t('panel.rulenote')) + '</p>'
      + '</div>';
  }

  /* -------------------------------------------------------------- map layers
   * GeoJSON plus MapLibre layer specifications. Circles rather than image
   * sprites, because a sprite needs the images loaded into the map's style
   * before the layer can be added and a circle does not. The SVG symbol is
   * still exposed for the list and for a legend, which is where a reader can
   * actually see the shape at a useful size.
   *
   * Type is carried by colour, severity by radius. The white ring is what
   * separates a hazard marker from the risk points the model draws on the same
   * map, which have no ring. Hue alone would not do it, because the risk ramp
   * is also green through amber to red.
   */
  function mapLayers(context) {
    var H = (context && context.hazards) || null;
    var items = (H && H.items) || [];
    var features = [];

    items.forEach(function (rec, i) {
      if (typeof rec.lat !== 'number' || typeof rec.lon !== 'number') return;
      var sym = SYMBOLS[rec.type];
      features.push({
        type: 'Feature',
        id: i + 1,
        geometry: { type: 'Point', coordinates: [rec.lon, rec.lat] },
        properties: {
          hazard_type: rec.type,
          severity: rec.severity,
          severity_rank: RANK[rec.severity] || 0,
          radius: MAP_RADIUS[rec.severity] || 5,
          colour: sym ? sym.colour : '#8a929d',
          label: plainTitle(rec),
          type_label: hasStr('type.' + rec.type) ? t('type.' + rec.type) : rec.type,
          severity_label: t('sev.' + rec.severity),
          where: wherePhrase(rec),
          meaning: meaning(rec),
          distance_km: rec.distance_km,
          bearing: rec.bearing,
          value: rec.value,
          unit: unitLabel(rec.unit),
          unit_raw: rec.unit,
          when: whenText(rec.when),
          source: rec.source,
          url: safeUrl(rec.url),
        },
      });
    });

    var data = { type: 'FeatureCollection', features: features };
    var sourceId = 'tg-hazards';

    // Colour straight from the feature property, so the palette lives in one
    // place in this file and the layer spec cannot drift from it.
    var layers = [
      {
        id: 'tg-hazard-halo',
        type: 'circle',
        source: sourceId,
        paint: {
          'circle-radius': ['*', ['get', 'radius'], 2.1],
          'circle-color': ['get', 'colour'],
          'circle-opacity': 0.16,
          'circle-blur': 0.35,
        },
      },
      {
        id: 'tg-hazard-point',
        type: 'circle',
        source: sourceId,
        paint: {
          'circle-radius': ['get', 'radius'],
          'circle-color': ['get', 'colour'],
          'circle-opacity': 0.95,
          'circle-stroke-width': 1.6,
          'circle-stroke-color': '#ffffff',
          'circle-stroke-opacity': 0.9,
        },
      },
    ];

    var legend = Object.keys(SYMBOLS).map(function (k) {
      return {
        type: k,
        label: t('type.' + k),
        colour: SYMBOLS[k].colour,
        path: SYMBOLS[k].d,
        svg: svg(k, 18),
        contrast_vs_panel: Math.round(contrastRatio(SYMBOLS[k].colour, PANEL_BG) * 100) / 100,
      };
    });

    return {
      sourceId: sourceId,
      source: { type: 'geojson', data: data },
      geojson: data,
      layers: layers,
      layerIds: layers.map(function (l) { return l.id; }),
      radiusBySeverity: MAP_RADIUS,
      legend: legend,
      count: features.length,
      skipped_no_position: items.length - features.length,
      note: 'Circle layers, colour by hazard type and radius by severity. The white '
        + 'ring is what tells a hazard marker apart from a model risk point, because '
        + 'the risk ramp uses warm colours too. Add the source under sourceId, then '
        + 'add the layers in the order given so the halo sits under the dot.',
    };
  }

  /* --------------------------------------------------------- any centre
   * data/context.json is built for the Indramayu study centre, but its fire,
   * earthquake and GDACS lists carry their own coordinates. around() measures
   * them again from any point in Java, so the area report can say what is near
   * the selected box. Distances are great-circle (haversine, mean Earth radius
   * 6371 km). Bearings are the initial compass direction from the point.
   */
  function distanceKm(lat1, lon1, lat2, lon2) {
    var r = Math.PI / 180;
    var dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
      + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function bearingDeg(lat1, lon1, lat2, lon2) {
    var r = Math.PI / 180;
    var y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
    var x = Math.cos(lat1 * r) * Math.sin(lat2 * r)
      - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
    return (Math.atan2(y, x) / r + 360) % 360;
  }

  /* Eight compass points, 0 = north, 1 = north-east and so on. */
  function octant(deg) { return Math.round(deg / 45) % 8; }

  /**
   * What in `context` lies near (lat, lon).
   *   opts.fireKm   radii for fire counts, default [25, 100]
   *   opts.quakeKm  earthquake radius, default 300
   *   opts.floodKm  GDACS flood radius, default 300
   * Returns null without a context. Every list is sorted nearest first and
   * every record carries km, deg and oct (0..7).
   */
  function around(context, lat, lon, opts) {
    if (!context || typeof lat !== 'number' || typeof lon !== 'number') return null;
    opts = opts || {};
    var fireKm = opts.fireKm || [25, 100];
    var quakeKm = opts.quakeKm || 300;
    var floodKm = opts.floodKm || 300;
    function place(rec, la, lo) {
      var km = distanceKm(lat, lon, la, lo), deg = bearingDeg(lat, lon, la, lo);
      var out = {}; for (var k in rec) if (Object.prototype.hasOwnProperty.call(rec, k)) out[k] = rec[k];
      out.km = km; out.deg = deg; out.oct = octant(deg);
      return out;
    }
    var res = { generated_utc: context.generated_utc || null, fires: null, quakes: null, floods: null };
    var F = context.fires;
    if (F && Array.isArray(F.nearest)) {
      var fires = F.nearest.filter(function (f) { return typeof f.lat === 'number' && typeof f.lon === 'number'; })
        .map(function (f) { return place(f, f.lat, f.lon); })
        .sort(function (a, b) { return a.km - b.km; });
      res.fires = { source: F.source || null, near: fires[0] || null, total: fires.length,
        within: fireKm.map(function (r) { return { km: r, n: fires.filter(function (f) { return f.km <= r; }).length }; }) };
    }
    var Q = context.earthquakes;
    if (Q && Array.isArray(Q.events)) {
      res.quakes = { source: Q.source || null, window_days: Q.window_days || null,
        events: Q.events.filter(function (e) { return typeof e.lat === 'number' && typeof e.lon === 'number'; })
          .map(function (e) { return place(e, e.lat, e.lon); })
          .filter(function (e) { return e.km <= quakeKm; })
          .sort(function (a, b) { return a.km - b.km; }) };
    }
    var G = context.gdacs;
    if (G && Array.isArray(G.hazards)) {
      res.floods = { source: G.source || null,
        events: G.hazards.filter(function (h) { return h.type === 'flood' && typeof h.lat === 'number' && typeof h.lon === 'number'; })
          .map(function (h) { return place(h, h.lat, h.lon); })
          .filter(function (h) { return h.km <= floodKm; })
          .sort(function (a, b) { return a.km - b.km; }) };
    }
    return res;
  }

  ROOT.Hazards = {
    around: around,
    distanceKm: distanceKm,
    bearingDeg: bearingDeg,
    octant: octant,
    SYMBOLS: SYMBOLS,
    STR: STR,
    SEVERITY_ORDER: SEVERITY_ORDER,
    MAP_RADIUS: MAP_RADIUS,
    PANEL_BG: PANEL_BG,
    render: render,
    mapLayers: mapLayers,
    svg: svg,
    contrast: contrast,
    contrastRatio: contrastRatio,
    luminance: luminance,
    t: t,
    plainTitle: plainTitle,
    wherePhrase: wherePhrase,
    meaning: meaning,
  };
}());
