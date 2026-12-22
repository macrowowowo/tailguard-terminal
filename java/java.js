/* Java-wide part of the site: the risk map of every scored cell, the district
 * table, and the model and evidence panels.
 *
 * Data files (see tools/build_java_map.py):
 *   data/java.json              scores per region, cutoff and season
 *   data/cells/index.json       origin and size of each cell file
 *   data/cells/overview_Y.bin   a sample of every region, for the wide view
 *   data/cells/TILE_Y.bin       every scored cell of one region and season
 *   data/cells/TILE_Y_0601.bin  the same for the 1 June version (data to 1 June),
 *                               with its own .why file, when it is published
 *
 *   data/admin/*.geojson        kabupaten and kecamatan outlines
 *   data/districts.json         cell counts per kabupaten and kecamatan
 *
 * Use: JavaMap.mount({ panels: {map, districts, model, evidence}, base: 'java/', lang, showMap, showDistricts, openStudy })
 *      JavaMap.refresh()  after a language or theme change
 *      JavaMap.resize()   after the map panel becomes visible
 *
 * Two versions of the forecast. The map opens on the 1 June version (data to
 * 1 June, the early warning about a month before the season); a switch in the
 * map toolbar shows the 30 June version instead. The choice is kept in
 * localStorage 'tg-cutoff' and can be set by a link with ?cut=0601 or ?cut=0630.
 * Where a 1 June file is missing the 30 June file of that region is shown,
 * with a visible note.
 *      JavaMap.state.cutoff        '0601' or '0630', the version chosen
 *      JavaMap.cutoff()            { cutoff, shown, available }: cutoff is the
 *                                  version chosen, shown the one on the map
 *                                  ('0630' while no 1 June file is published),
 *                                  available ['0601', '0630'] or ['0630']
 *      JavaMap.setCutoff(c)        switch, as the toolbar does
 *      JavaMap.openReport(ctx)     the side panel with window.TGReport.open
 *                                  (contract C), when js/report.js is loaded
 *      window event 'tg-cutoff'    detail as JavaMap.cutoff(), on every switch,
 *                                  and once with initial: true when the data
 *                                  has loaded
 */
(function () {
'use strict';

let BASE = '';
let getLang = () => 'en';
let openStudy = null;
const host = { showMap: () => {}, showDistricts: () => {} };
/* Centre of the 11 km Indramayu study area (data/manifest.json, aoi_bbox). */
const STUDY = [108.27, -6.55];


const $ = (id) => document.getElementById('jv-' + id);
const RISK = ['#1f6f54', '#35997a', '#ffb000', '#f0701e', '#ff5a5f'];
const SIZE = [0.7, 0.8, 1.0, 1.25, 1.5];
const DETAIL_ZOOM = 8.6;
const JAVA_BOUNDS = [[105.0, -8.9], [114.4, -5.6]];
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
const BASEMAPS = {
  sat: { tiles: [ESRI + 'World_Imagery/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, Maxar, Earthstar Geographics', maxzoom: 18 },
  street: { tiles: [ESRI + 'World_Street_Map/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors', maxzoom: 18 },
  dark: { tiles: [ESRI + 'Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'], attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors', maxzoom: 16 },
  none: { tiles: null, attribution: '', maxzoom: 20 },
};

const T = {
  en: {
    'sb.where': 'Java, dry-season planting shortfall', 'sb.cells': 'Cells on the map', 'sb.kab': 'Districts',
    'sb.tested': 'Tiles in the test', 'sb.later': 'Tiles checked afterwards', 'sb.scoredof': 'scored of', 'sb.frozen': 'Test rules fixed',
    'sb.cellsize': 'Cell size', 'sb.cut': 'Data cutoff', 'v.cut': '30 June',
    'map.title': 'Shortfall map of Java', 'map.note': 'Rank splits each region into fifths. Chance means out of 100 cells given the same score, about how many had no proper dry-season crop from July to November. It is matched on other regions and the other season, never on the same place. Click a dot for its card, or drag a box with Select area.', 'map.src': 'Sentinel-2, data to {cut}',
    'season.past': 'The {y} season is over. These are past results, scored as if on {c} {y}. Next forecast June 2027.',
    'season.seen': 'The {y} season is over. This is what the satellite saw from July to November {y}. Next forecast June 2027.',
    'mode.chance': 'Chance', 'mode.rank': 'Rank', 'mode.outcome': 'Observed outcome', 'tool.area': 'Select area', 'tool.clear': 'Clear', 'map.all': 'All of Java',
    'base.sat': 'Satellite', 'base.street': 'Street', 'base.dark': 'Dark', 'base.none': 'Plain',
    'side.legend': 'Legend', 'side.sel': 'Selected', 'side.top': 'Largest expected shortfall', 'top.note': 'Follows the size of the rice area. Not a list of the most affected districts.', 'side.cover': 'Coverage', 'side.hit': 'Ranking against outcome',
    'hit.all': 'Shortfall, all cells', 'hit.top': 'Shortfall, highest fifth', 'hit.rest': 'Shortfall, other cells', 'hit.rec': 'Shortfalls inside the highest fifth', 'side.sources': 'Sources',
    'side.regions': 'Ten tested regions', 'side.lead': 'Score by data cutoff', 'side.limits': 'Limits', 'side.method': 'Method',
    'leg.rank': 'Rank within its region (relative)', 'leg.chance': 'Chance of planting shortfall, July to November',
    'leg.p': ['Under 1 in 100', '1 to 3 in 100', '3 to 10 in 100', '10 to 25 in 100', 'Over 25 in 100'], 'leg.nop': 'No chance stated',
    'leg.top': 'The highest 20% held {p} of the {y} shortfall cells. Random order would find about 20%.',
    'leg.avg': 'Java average {x}.', 'leg.mid': '3 to 10 in 100 is about {x} on average, and most of that land had a normal crop.',
    'leg.fit': 'Chances were fitted on two dry seasons, 2023 and 2026. In a normal year the real chance is lower.',
    'f.about': 'about', 'f.in100': 'in 100', 'f.under1': 'under 1 in 100', 'leg.q': ['Lowest 20%', '20 to 40%', '40 to 60%', '60 to 80%', 'Highest 20%'],
    'leg.outcome': 'Dry-season crop', 'leg.short': 'Shortfall', 'leg.normal': 'Normal',
    'leg.home': 'First study area', 'leg.kab': 'District boundary', 'home.open': 'Indramayu field study',
    'leg.note.wide': 'Sample of cells', 'leg.note.light': 'Squares of about 2 km, averaged. Zoom in for every cell',
    'note.of': 'of',
    'leg.note.detail': 'Every cell in view',
    'sel.none': 'Click a dot or a subdistrict on the map, or search for a district',
    'why.h': 'What drives this chance', 'why.pick': 'Click a dot, or drag a box with Select area, to see what drives the chance there.', 'why.up': 'Raised the score most', 'why.dn': 'Lowered it most', 'why.nothing': 'nothing stands out',
    'why.g': ['Greenness just before 30 June', 'Greenness over the whole season', 'Wetness and flooding', 'Neighbouring rice land', 'Terrain and land cover', 'Number and age of clear images'],
    'why.hint': ['Often means less green than nearby land in June, or greenness falling, so little sign of a new crop.', 'Often means the main crop peaked late or weakly this season.', 'Often means drier soil or no recent flooding for planting.', 'Often means the rice land around it looks the same way.', 'Often means higher or steeper ground, or less rice land around it.', 'Often means clouds left few recent images, so the model is less sure.'],
    'why.green': 'Greenness, last image', 'why.wet': 'Wetness, last image', 'why.typ': 'region typical', 'why.noimg': 'no clear image',
    'why.src': 'Read from the model itself (LightGBM contributions, {cut} version). Rainfall is not an input.',
    'why.areaup': 'Main reason for higher scores', 'why.cells': 'of cells', 'why.wait': 'Reading', 'why.rel': 'Rank is relative. One fifth of each region is always in the top class, in good years too.',
    'cell.h': 'Cell (80 m)', 'cell.at': 'Location', 'cell.chance': 'Chance', 'cell.rank': 'Rank in its region', 'cell.out': 'Seen', 'cell.nochance': 'not stated', 'cell.why': 'What drives the score', 'cell.whyv': 'Wetness and greenness of the latest images, see Model tab',
    'adv.h': 'Suggested next step', 'adv.past': 'Suggested step at the time', 'lvl.past': 'Level on {c} {y}', 'adv.src': 'General guidance, not a model output. Sources are IRRI (alternate wetting and drying), Balitbangtan and Kementan (Inpari Tadah Hujan varieties), and Kementan KATAM Terpadu (planting calendar).',
    'adv': [['Normal routine.', 'Keep to the planting calendar (KATAM Terpadu) and the usual water turns.'], ['Normal routine.', 'Keep to the planting calendar (KATAM Terpadu) and the usual water turns.'], ['Ask about the plan.', 'Ask whether a dry-season rice crop is planned here, or palawija or a rest. If water is the reason, ask the P3A whether water turns reach this area. AWD stretches the water that does arrive.'], ['Visit early.', 'Ask whether a dry-season rice crop is planned, or palawija or a rest. If water is the reason, check whether it reaches the land. A short-duration or drought-tolerant variety (Inpari Tadah Hujan series) or palawija may fit better, with AWD.'], ['Visit first.', 'Ask whether a dry-season rice crop is planned, or palawija or a rest. If water is the reason, check whether it reaches the land. A short-duration or drought-tolerant variety (Inpari Tadah Hujan series) or palawija may fit better, with AWD.']],
    'share.wa': 'Share to WhatsApp', 'share.print': 'Print', 'share.avg': 'Java average', 'share.src': 'Sentinel-2, data to {cut}', 'lim.to': 'to', 'lim.tiles': 'tiles',
    'lim.l1': 'Later check, margin at 1 June', 'lim.l2': 'Later check, margin at 30 June', 'lim.inel': 'Later tiles too small to score', 'lim.spread': 'Shortfall seen where 3 to 10 in 100 was stated, by tile', 'lim.mid': 'middle 80% of tiles', 'lim.max': 'Highest chance the model states',
    'sel.nodata': 'No rice cells scored',
    'sel.cells': 'Rice area scored', 'sel.chance': 'Chance of shortfall', 'sel.java': 'Java average', 'sel.exp': 'Expected shortfall', 'sel.seen': 'Shortfall seen', 'scout.h': 'Places to check first', 'scout.none': 'No cell in this box has a chance of 3 in 100 or more.', 'scout.where': 'Location (opens Google Maps)', 'scout.note': 'Chance 3 in 100 or more, highest rank fifth first, then highest chance, at least 300 m apart. Scores come in coarse steps, so many places tie. Ties are ordered by the average rank of the rice land within 500 m. 80 m satellite cells, not single plots.', 'scout.wa': 'Send to WhatsApp', 'scout.print': 'Print', 'scout.done': 'Checked', 'scout.msg': 'TailGuard places to check, dry season', 'scout.honest': 'Satellite estimate (data to {cut}), not a certainty. Check on the ground.',
    'area.land': 'Land inside the highest fifth', 'area.hitall': 'Shortfalls inside the highest fifth, all of Java', 'area.few': 'Too few shortfall cells to say ({n})',
    'side.area': 'Selected area', 'area.none': 'Press Select area, then drag a box on the map', 'area.big': 'Box too large. Zoom in and draw a smaller one.', 'area.hint': 'Drag a box on the map to select an area', 'area.cancel': 'Cancel (Esc)', 'map.tilefail': 'Basemap images did not load, so the plain map is shown. The data dots are not affected.', 'area.empty': 'No scored rice land in this box', 'area.wait': 'Counting', 'area.done': 'Results are in the panel under Selected area',
    'side.check': 'Chance stated against shortfall seen', 'chk.band': 'Stated chance', 'chk.seen': 'Seen', 'chk.share': 'Share of land',
    'sel.open': 'Districts table', 'top.ha': 'Expected (ha)', 'top.share': 'In 100', 'find.kab': 'District', 'find.kec': 'Subdistrict', 'find.none': 'No match', 'find.desa': 'Village', 'find.places': 'Places and streets', 'find.busy': 'Searching streets', 'find.outside': 'No scored rice land here', 'unit.ha': 'ha', 'unit.cells': 'cells',
    'dist.title': 'Districts', 'dist.src': 'Kemendagri 2025 boundaries, simplified',
    'dist.name': 'District', 'dist.cells': 'Rice area scored (ha)', 'dist.chance': 'Chance (in 100)', 'dist.exp': 'Expected shortfall (ha)', 'dist.seen': 'Seen (in 100)',
    'dist.short': 'Shortfall seen (ha)', 'dist.map': 'Map', 'dist.sub': 'subdistricts', 'dist.sub1': 'subdistrict', 'dist.sub0': 'too little rice to list by subdistrict',
    'prov.all': 'All of Java', 'prov.36': 'Banten', 'prov.31': 'Jakarta', 'prov.32': 'West Java', 'prov.33': 'Central Java', 'prov.34': 'Yogyakarta', 'prov.35': 'East Java',
    'dist.acc': '{v}, {y}. The expected shortfall was off by more than two times in {a} of {n} districts, and by more than five times in {b}. It mostly follows the size of the rice area, so it does not show which districts were hit hardest. Districts under 1,000 ha are not counted here.',
    'dist.note': 'Expected shortfall is the sum of the stated chances of the cells. One cell is 0.64 ha. Subdistricts with fewer than 50 scored cells (32 ha) are not listed.',
    'model.title': 'Model', 'model.src': 'LightGBM, AUC by region',
    'tbl.region': 'Region', 'tbl.c1': '1 Jun', 'tbl.c2': '30 Jun', 'tbl.mean': 'Mean of 10', 'tbl.meanl': 'Mean', 'tbl.won': 'Ahead of rule',
    'tbl.note': 'AUC of the model, with the best single-feature rule in grey. The last column is the model at 30 June in the season shown on the map. Click a region to open it on the map.',
    'later.title': 'Rest of Java, checked afterwards', 'side.tested': 'Fixed test',
    'adds.title': 'What the model adds over simple rules', 'adds.when': 'Data up to', 'adds.set': 'Regions', 'adds.m': 'Model', 'adds.r': 'Best rule', 'adds.d': 'Lead (95% range)', 'adds.won': 'Ahead in',
    'adds.jun1': '1 June, a month before the season', 'adds.jun30': '30 June, season starting', 'adds.test': '10 tested', 'adds.later': '13 more, checked later',
    'adds.yes': 'Adds', 'adds.yesv': 'A clear early warning on 1 June, one method for all of Java, a chance for every 80 m cell',
    'adds.no': 'Does not add', 'adds.nov': 'At 30 June the lead is small and not clear in the later check. Jember scores 0.51 (no skill).',
    'head.cut': 'Data to', 'head.m': 'Model AUC', 'head.r': 'Best rule', 'head.w': 'Ahead', 'head.1': '1 June, early warning', 'head.2': '30 June, season starting', 'head.l': 'later', 'head.of': 'of',
    'later.note': 'These tiles were scored on 17 December 2026, after the test, with the same rules and no change to the model. No tile here was used for training.',
    'lead.note': 'Mean of the ten tested regions. The band is the 95% range. From 15 July the season being scored has started, so those points are monitoring, not forecasts.',
    'lead.model': 'Model', 'lead.rule': 'Best single rule', 'lead.fc': 'Before the season', 'lead.nc': 'Season under way',
    'imp.title': 'Feature importance', 'imp.note': 'Share of the total gain across the trees, averaged over the test folds.',
    imp: {
      lswi_last: 'Wetness, last clear image', ndvi_slope_45: 'Greenness trend, 45 days', elev: 'Elevation',
      doy_max_season: 'Date of peak greenness', age_last: 'Days since last clear image', nb_flood_share: 'Flooded share nearby',
    },
    'ev.title': 'Evidence', 'ev.checks': 'Checks', 'ev.since': 'Since the first version', 'ev.first': 'First version', 'ev.now': 'Now',
    'ev.open': 'First version', 'ev.pilot': 'First pilot, Indramayu 2023', 'ev.repro': 'Reproduce our results', 'ev.gt': 'Open ground-truth data', 'ev.start': 'Start page',
    'pop.chance': 'Chance', 'pop.rank': 'Rank', 'pop.out': 'Outcome', 'note.loading': 'Loading cells', 'light.zoom': 'Opening the 80 m cells here', 'note.none': 'This region has no scores for',
    'cut.0601': '1 June', 'cut.0630': '30 June', 'cut.v.0601': '1 June version, early warning', 'cut.v.0630': '30 June version', 'cut.s.0601': '1 June version', 'cut.s.0630': '30 June version',
    'cut.why': 'The 1 June version comes a month before the 1 July to 30 November window, and its lead over the best simple rule is wider than the 30 June version\'s (+0.13 against +0.03 AUC). The 30 June version scores higher overall, but the rule nearly matches it.',
    'lim.max0601': 'About {x}. Over 25 in 100 only for {n} cells, shown as a word only, too few cells to check the number',
    'lim.early': 'Chances at 1 June', 'lim.earlyv': 'Close together. {p} of cells under 10 in 100. Over 25 in 100 is shown as a word only',
    'hit.0601': 'At 1 June the chances are close together. Few places are over 10 in 100. Over 25 in 100 is shown as a word only, too few cells to check the number.',
    'cut.group': 'Data to', 'cut.label': 'Version', 'cut.src': 'Sentinel-2, data to {cut}', 'head.on': 'On the map',
    'cut.none': 'The 1 June version is not published yet, so the 30 June version is shown',
    'cut.fb': 'Part of this view has no 1 June version, the 30 June version is shown there',
    'cut.fbwide': 'The wide view shows the 30 June version. Zoom in for the 1 June cells',
    'cut.fbcell': '30 June version, this region has no 1 June version',
    'cut.fbdist': 'These are the 30 June numbers. The 1 June district table is not published yet',
    'cut.fbhit': 'This check is for the 30 June version. The 1 June check is not published yet',
    'cut.fbarea': 'Part of this box has no 1 June version, the 30 June version is used there',
    'box.h': 'Selected area', 'box.chance': 'Chance of shortfall', 'box.raised': 'Raised most by {g} in {p} of cells', 'box.lowered': 'Lowered most by {g} in {p} of cells',
    'box.cover': 'Reasons known for {p} of the cells', 'box.report': 'Full report', 'box.places': 'Places to check', 'box.close': 'Close',
    'box.src': 'Satellite estimate, not a certainty. Reasons read from the model itself (LightGBM contributions).', 'box.ofcells': '{p} of cells', 'box.noreason': 'No reasons file for the cells in this box yet',
    'rep.h': 'Full report', 'rep.close': 'Close', 'rep.cell': '3 km around the cell at {ll}', 'rep.near': 'Area near {name}', 'rep.box': 'Selected area', 'rep.fail': 'The report could not be opened. Reload the page and try again.',
    'find.vbusy': 'Loading villages',
    limits: [
      ['Shortfall cells with no dry-season crop seen', '84%'],
      ['Shortfall cells planted, then lost', '16%'],
      ['Score in a normal year', '0.83'],
      ['Specific to drought damage', 'No'],
      ['Field check, 60 spots near Tasikmalaya', 'Not done yet, planned January 2027'],
      ['User test with PPL officers or farmers', 'Not done yet'],
      ['Radar check of the label, rules set in advance', 'Failed. Tasikmalaya gap 14.7 points, 15 needed, AUC 0.62. Jember no agreement'],
      ['Seasons the chances were fitted on', '2023 and 2026, both dry. The real chance is lower in a normal year'],
      ['Chance values against one flat average', 'Brier skill {brier}, small'],
      ['Sealed 2027 forecast', 'Rules and code hashed 17 Dec 2026 (SHA-256 775fa263), scored December 2027'],
      ['Margin over the rule, 30 June', '+0.033 (+0.001 to +0.066)'],
      ['Gap before the season, 30 June cutoff', '1 day'],
      ['Gap before the season, 1 June cutoff', '30 days'],
      ['Lowest region, 30 June', 'Jember, 0.51'],
      ['Rest of Java', 'Scored after the test, same rules', 'later'],
      ['Indramayu study area', 'Scored, not counted in the test'],
    ],
    'envi.title': 'Environmental impact', 'cost.title': 'Cost and scale',
    'imp.n': 'Rice land scored', 'imp.exp': 'Expected shortfall', 'imp.seen': 'Shortfall seen',
    'imp.visit': 'Shortfall found by checking the top fifth first', 'imp.visitv': 'Whole map {p}. Average of the ten test regions {t}', 'imp.time': 'Warning before the season', 'imp.timev': 'About 30 days, 1 June version',
    'imp.water': 'Water saving where planted and short of water', 'imp.waterv': 'Up to about 30% with alternate wetting and drying (IRRI)',
    'imp.t': 'Harvest-loss estimate', 'imp.tv': 'Not made. 84% of shortfall cells had no dry-season crop to lose',
    cost: [
      ['Satellite data', 'Rp 0, Copernicus Sentinel-2 on a public AWS bucket'],
      ['Hosting and live data', 'Rp 0, GitHub Pages and GitHub Actions'],
      ['Compute, ten-region test', '191 minutes on one 4-core computer'],
      ['Compute cost, ten-region test', 'Rp 0 on an own computer, about US$0.64 (Rp 12,000) rented at US$0.20 an hour'],
      ['Compute cost per season, all of Java', '{cost}'],
      ['Compute cost per 1,000 ha, all of Java', 'Under Rp {per1000}'],
      ['Area covered', '{area} ha of rice land, 104 districts, 80 m cells'],
      ['Extension staff time', 'Check one fifth of the land first'],
      ['Scaling to Indonesia', 'Same pipeline per Sentinel-2 tile. Each island needs its own season calendar and a fixed-rule test first'],
      ['Who would run it', 'District agriculture offices (Dinas Pertanian), extension staff (PPL), water user groups (P3A)'],
    ],
    method: [
      ['What is predicted', 'Dry-season planting shortfall means no proper rice crop seen from July to November. Mostly no crop seen (84%), some planted then lost (16%).'],
      ['Test rules fixed', '16 Dec 2026, before any result'],
      ['Model', 'LightGBM, 300 trees, depth 4'],
      ['Inputs', 'Sentinel-2 greenness and wetness, neighbourhood values, elevation, land cover'],
      ['Coordinates as input', 'None'],
      ['Training data', 'Other regions and other seasons'],
      ['Buffer around the scored region', '20 km'],
      ['Comparison', 'Best single-feature rule, chosen on training regions'],
      ['Label', 'July to November peak greenness below 60% of usual'],
      ['Seasons', '2019, 2023, 2026'],
      ['Cell size', '80 m (0.64 ha)'],
      ['Chance', 'Score matched to outcomes in other tiles and the other season'],
    ],
    checks: [
      ['Shuffled labels', 'AUC 0.50 (0.48 to 0.53)'],
      ['Features recomputed from raw files', 'Match'],
      ['Scenes dated after the cutoff', 'Blocked by a unit test'],
      ['Code hashed before the run', 'Yes'],
      ['Runs of the test', '1'],
    ],
    sources: [
      ['Optical imagery', 'Copernicus Sentinel-2 (ESA), modified'],
      ['Elevation', 'Copernicus DEM (ESA)'],
      ['Land cover', 'ESA WorldCover'],
      ['Boundaries', 'Kemendagri 2025 codes, cahyadsn/wilayah_boundaries (MIT)'],
      ['Basemap', 'Esri with HERE, Garmin, Maxar, OpenStreetMap contributors'],
      ['Radar, Indramayu study', 'Copernicus Sentinel-1 (ESA), modified'],
      ['Canals, Indramayu study', 'OpenStreetMap contributors, ODbL'],
      ['Weather and air quality', 'Open-Meteo with Copernicus CAMS'],
      ['Fires', 'NASA FIRMS'],
      ['Earthquakes', 'USGS'],
      ['Code', 'Written by an AI coding assistant, Claude (Anthropic), run by Akmal\'s father, Agus Abdullah. See README and paper Section 10'],
    ],
    since: [
      ['Area', '11 km around Indramayu, 1,600 sampled fields', 'All of Java, {cells} rice cells', 'Ten regions of Java, {cells} rice cells'],
      ['Seasons', '2023', '2019, 2023 and 2026'],
      ['Score on places it never saw', 'About 0.55 on 40 nearby areas', '0.73 at 1 June and 0.83 at 30 June, ten regions'],
      ['Against the best simple rule', 'A map-position model scored higher, 0.931 against 0.915', 'Ahead in 10 of 10 regions at 1 June'],
      ['Earliest ranking', '31 August', '1 June, a month before the season'],
      ['Inputs', 'Satellite, canal map and radar planting dates', 'Satellite, elevation and land cover'],
    ],
  },
  id: {
    'sb.where': 'Jawa, kekurangan tanam musim kemarau (tidak terlihat ada tanaman atau gagal)', 'sb.cells': 'Sel di peta', 'sb.kab': 'Kabupaten/kota',
    'sb.tested': 'Wilayah dalam uji', 'sb.later': 'Wilayah diperiksa kemudian', 'sb.scoredof': 'dinilai dari', 'sb.frozen': 'Aturan uji ditetapkan',
    'sb.cellsize': 'Ukuran sel', 'sb.cut': 'Batas data', 'v.cut': '30 Juni',
    'map.title': 'Peta kekurangan Jawa', 'map.note': 'Peringkat membagi tiap wilayah menjadi lima. Peluang berarti dari 100 sel dengan skor yang sama, sekitar berapa yang tidak punya tanaman musim kemarau yang layak dari Juli sampai November. Dicocokkan dengan wilayah lain dan musim lain, tidak pernah dengan tempat yang sama. Klik titik untuk kartunya, atau seret kotak dengan Pilih area.', 'map.src': 'Sentinel-2, data sampai {cut}',
    'season.past': 'Musim {y} sudah selesai. Ini hasil lampau, dihitung seolah-olah pada {c} {y}. Prakiraan berikutnya Juni 2027.',
    'season.seen': 'Musim {y} sudah selesai. Ini yang terlihat satelit dari Juli sampai November {y}. Prakiraan berikutnya Juni 2027.',
    'mode.chance': 'Peluang', 'mode.rank': 'Peringkat', 'mode.outcome': 'Hasil teramati', 'tool.area': 'Pilih area', 'tool.clear': 'Hapus', 'map.all': 'Seluruh Jawa',
    'base.sat': 'Satelit', 'base.street': 'Jalan', 'base.dark': 'Gelap', 'base.none': 'Polos',
    'side.legend': 'Legenda', 'side.sel': 'Pilihan', 'side.top': 'Perkiraan kekurangan terbesar', 'top.note': 'Mengikuti luas sawah. Bukan daftar kabupaten yang paling terdampak.', 'side.cover': 'Cakupan', 'side.hit': 'Peringkat dibanding hasil',
    'hit.all': 'Kekurangan, semua sel', 'hit.top': 'Kekurangan, seperlima tertinggi', 'hit.rest': 'Kekurangan, sel lainnya', 'hit.rec': 'Kekurangan di dalam seperlima tertinggi', 'side.sources': 'Sumber',
    'side.regions': 'Sepuluh wilayah yang diuji', 'side.lead': 'Skor menurut batas data', 'side.limits': 'Keterbatasan', 'side.method': 'Metode',
    'leg.rank': 'Peringkat di dalam wilayahnya (relatif)', 'leg.chance': 'Peluang kekurangan tanam, Juli sampai November',
    'leg.p': ['Di bawah 1 dari 100', '1 sampai 3 dari 100', '3 sampai 10 dari 100', '10 sampai 25 dari 100', 'Di atas 25 dari 100'], 'leg.nop': 'Peluang tidak dinyatakan',
    'leg.top': '20% tertinggi memuat {p} dari sel kekurangan {y}. Urutan acak menemukan sekitar 20%.',
    'leg.avg': 'Rata-rata Jawa {x}.', 'leg.mid': '3 sampai 10 dari 100 rata-rata sekitar {x}, dan sebagian besar lahan itu punya tanaman normal.',
    'leg.fit': 'Peluang dicocokkan pada dua musim kering, 2023 dan 2026. Pada tahun normal peluang sebenarnya lebih rendah.',
    'f.about': 'sekitar', 'f.in100': 'dari 100', 'f.under1': 'di bawah 1 dari 100', 'leg.q': ['20% terendah', '20 sampai 40%', '40 sampai 60%', '60 sampai 80%', '20% tertinggi'],
    'leg.outcome': 'Tanaman musim kemarau', 'leg.short': 'Kekurangan', 'leg.normal': 'Normal',
    'leg.home': 'Wilayah studi pertama', 'leg.kab': 'Batas kabupaten/kota', 'home.open': 'Studi petak Indramayu',
    'leg.note.wide': 'Contoh sel', 'leg.note.light': 'Kotak sekitar 2 km, dirata-rata. Perbesar untuk melihat tiap sel',
    'leg.note.detail': 'Semua sel di layar',
    'sel.none': 'Klik titik atau kecamatan di peta, atau cari kabupaten',
    'why.h': 'Penyebab peluang ini', 'why.pick': 'Klik titik, atau seret kotak dengan Pilih area, untuk melihat penyebab peluang di sana.', 'why.up': 'Paling menaikkan skor', 'why.dn': 'Paling menurunkan', 'why.nothing': 'tidak ada yang menonjol',
    'why.g': ['Kehijauan menjelang 30 Juni', 'Kehijauan sepanjang musim', 'Kebasahan dan genangan', 'Sawah di sekitarnya', 'Medan dan tutupan lahan', 'Jumlah dan umur citra jernih'],
    'why.hint': ['Biasanya berarti kurang hijau dibanding lahan sekitar pada bulan Juni, atau kehijauan menurun, jadi tanda tanaman baru sedikit.', 'Biasanya berarti puncak tanaman utama musim ini terlambat atau lemah.', 'Biasanya berarti tanah lebih kering atau belum ada genangan untuk tanam.', 'Biasanya berarti sawah di sekitarnya terlihat sama.', 'Biasanya berarti lahan lebih tinggi atau lebih miring, atau sawah di sekitarnya sedikit.', 'Biasanya berarti awan membuat citra terbaru sedikit, jadi model kurang yakin.'],
    'why.green': 'Kehijauan, citra terakhir', 'why.wet': 'Kebasahan, citra terakhir', 'why.typ': 'umumnya di wilayah', 'why.noimg': 'tidak ada citra jernih',
    'why.src': 'Dibaca dari model itu sendiri (kontribusi LightGBM, versi {cut}). Curah hujan bukan masukan.',
    'why.areaup': 'Alasan utama skor lebih tinggi', 'why.cells': 'sel', 'why.wait': 'Membaca', 'why.rel': 'Peringkat bersifat relatif. Seperlima tiap wilayah selalu masuk kelas teratas, juga pada tahun yang baik.',
    'cell.h': 'Sel (80 m)', 'cell.at': 'Lokasi', 'cell.chance': 'Peluang', 'cell.rank': 'Peringkat di wilayahnya', 'cell.out': 'Teramati', 'cell.nochance': 'tidak dinyatakan', 'cell.why': 'Yang menentukan skor', 'cell.whyv': 'Kebasahan dan kehijauan citra terakhir, lihat tab Model',
    'adv.h': 'Langkah yang disarankan', 'adv.past': 'Langkah yang disarankan saat itu', 'lvl.past': 'Tingkat per {c} {y}', 'adv.src': 'Panduan umum, bukan keluaran model. Sumbernya IRRI (pengairan basah kering berselang), Balitbangtan dan Kementan (varietas Inpari Tadah Hujan), serta Kementan KATAM Terpadu (kalender tanam).',
    'adv': [['Rutin seperti biasa.', 'Ikuti kalender tanam (KATAM Terpadu) dan giliran air biasa.'], ['Rutin seperti biasa.', 'Ikuti kalender tanam (KATAM Terpadu) dan giliran air biasa.'], ['Tanyakan rencananya.', 'Tanyakan apakah padi musim kemarau direncanakan di sini, atau palawija atau bera. Jika air penyebabnya, tanyakan ke P3A apakah giliran air sampai ke area ini. AWD membuat air yang datang lebih awet.'], ['Kunjungi lebih awal.', 'Tanyakan apakah padi musim kemarau direncanakan, atau palawija atau bera. Jika air penyebabnya, cek apakah air sampai ke lahan. Varietas umur pendek atau tahan kering (seri Inpari Tadah Hujan) atau palawija mungkin lebih cocok, dengan AWD.'], ['Kunjungi pertama.', 'Tanyakan apakah padi musim kemarau direncanakan, atau palawija atau bera. Jika air penyebabnya, cek apakah air sampai ke lahan. Varietas umur pendek atau tahan kering (seri Inpari Tadah Hujan) atau palawija mungkin lebih cocok, dengan AWD.']],
    'share.wa': 'Bagikan ke WhatsApp', 'share.print': 'Cetak', 'share.avg': 'Rata-rata Jawa', 'share.src': 'Sentinel-2, data sampai {cut}', 'lim.to': 'sampai', 'lim.tiles': 'wilayah',
    'lim.l1': 'Pemeriksaan kemudian, selisih pada 1 Juni', 'lim.l2': 'Pemeriksaan kemudian, selisih pada 30 Juni', 'lim.inel': 'Wilayah kemudian yang terlalu kecil untuk dinilai', 'lim.spread': 'Kekurangan teramati saat dinyatakan 3 sampai 10 dari 100, per wilayah', 'lim.mid': '80% wilayah di tengah', 'lim.max': 'Peluang tertinggi yang dinyatakan model',
    'sel.nodata': 'Tidak ada sel sawah dinilai',
    'sel.cells': 'Luas sawah dinilai', 'sel.chance': 'Peluang kekurangan', 'sel.java': 'Rata-rata Jawa', 'sel.exp': 'Perkiraan kekurangan', 'sel.seen': 'Kekurangan teramati', 'scout.h': 'Tempat yang dicek dulu', 'scout.none': 'Tidak ada sel di kotak ini dengan peluang 3 dari 100 atau lebih.', 'scout.where': 'Lokasi (buka Google Maps)', 'scout.note': 'Peluang 3 dari 100 atau lebih, seperlima peringkat tertinggi dulu, lalu peluang tertinggi, berjarak minimal 300 m. Skor dibagi dalam langkah kasar, jadi banyak tempat bernilai sama. Yang sama diurutkan menurut rata-rata peringkat sawah dalam jarak 500 m. Sel satelit 80 m, bukan satu petak.', 'scout.wa': 'Kirim ke WhatsApp', 'scout.print': 'Cetak', 'scout.done': 'Sudah dicek', 'scout.msg': 'Tempat yang dicek dulu menurut TailGuard, kemarau', 'scout.honest': 'Perkiraan satelit (data sampai {cut}), bukan kepastian. Cek langsung di lapangan.',
    'area.land': 'Lahan di dalam seperlima tertinggi', 'area.hitall': 'Kekurangan di dalam seperlima tertinggi, seluruh Jawa', 'area.few': 'Sel kekurangan terlalu sedikit untuk dinilai ({n})',
    'side.area': 'Area terpilih', 'area.none': 'Tekan Pilih area, lalu seret kotak di peta', 'area.big': 'Kotak terlalu besar. Perbesar peta dan buat kotak yang lebih kecil.', 'area.hint': 'Seret kotak di peta untuk memilih wilayah', 'area.cancel': 'Batal (Esc)', 'map.tilefail': 'Gambar peta dasar tidak termuat, jadi peta polos ditampilkan. Titik data tidak terpengaruh.', 'area.empty': 'Tidak ada sawah yang dinilai di kotak ini', 'area.wait': 'Menghitung', 'area.done': 'Hasil ada di panel, bagian Area terpilih',
    'side.check': 'Peluang dinyatakan dibanding kekurangan teramati', 'chk.band': 'Peluang dinyatakan', 'chk.seen': 'Teramati', 'chk.share': 'Porsi lahan',
    'sel.open': 'Tabel kabupaten', 'top.ha': 'Perkiraan (ha)', 'top.share': 'Dari 100', 'find.kab': 'Kabupaten/kota', 'find.kec': 'Kecamatan', 'find.none': 'Tidak ditemukan', 'find.desa': 'Desa', 'find.places': 'Tempat dan jalan', 'find.busy': 'Mencari jalan', 'find.outside': 'Tidak ada sawah yang dinilai di sini', 'unit.ha': 'ha', 'unit.cells': 'sel',
    'dist.title': 'Kabupaten', 'dist.src': 'Batas Kemendagri 2025, disederhanakan',
    'dist.name': 'Kabupaten/kota', 'dist.cells': 'Luas sawah dinilai (ha)', 'dist.chance': 'Peluang (dari 100)', 'dist.exp': 'Perkiraan kekurangan (ha)', 'dist.seen': 'Teramati (dari 100)',
    'dist.short': 'Kekurangan teramati (ha)', 'dist.map': 'Peta', 'dist.sub': 'kecamatan', 'dist.sub1': 'kecamatan', 'dist.sub0': 'sawah terlalu sedikit untuk dirinci per kecamatan',
    'prov.all': 'Seluruh Jawa', 'prov.36': 'Banten', 'prov.31': 'Jakarta', 'prov.32': 'Jawa Barat', 'prov.33': 'Jawa Tengah', 'prov.34': 'Yogyakarta', 'prov.35': 'Jawa Timur',
    'dist.acc': '{v}, {y}. Perkiraan kekurangan meleset lebih dari dua kali di {a} dari {n} kabupaten/kota, dan lebih dari lima kali di {b}. Angkanya terutama mengikuti luas sawah, jadi tidak menunjukkan kabupaten yang paling terdampak. Kabupaten di bawah 1.000 ha tidak dihitung di sini.',
    'dist.note': 'Perkiraan kekurangan adalah jumlah peluang yang dinyatakan untuk tiap sel. Satu sel seluas 0,64 ha. Kecamatan dengan kurang dari 50 sel dinilai (32 ha) tidak dicantumkan.',
    'model.title': 'Model', 'model.src': 'LightGBM, AUC per wilayah',
    'tbl.region': 'Wilayah', 'tbl.c1': '1 Jun', 'tbl.c2': '30 Jun', 'tbl.mean': 'Rata-rata 10', 'tbl.meanl': 'Rata-rata', 'tbl.won': 'Unggul atas aturan',
    'tbl.note': 'AUC model, dengan aturan satu fitur terbaik berwarna abu-abu. Kolom terakhir adalah model pada 30 Juni untuk musim yang ditampilkan di peta. Klik wilayah untuk membukanya di peta.',
    'later.title': 'Bagian Jawa lainnya, diperiksa kemudian', 'side.tested': 'Uji tetap',
    'adds.title': 'Nilai tambah model dibanding aturan sederhana', 'adds.when': 'Data sampai', 'adds.set': 'Wilayah', 'adds.m': 'Model', 'adds.r': 'Aturan terbaik', 'adds.d': 'Selisih (rentang 95%)', 'adds.won': 'Unggul di',
    'adds.jun1': '1 Juni, sebulan sebelum musim', 'adds.jun30': '30 Juni, musim dimulai', 'adds.test': '10 diuji', 'adds.later': '13 lagi, diperiksa kemudian',
    'adds.yes': 'Menambah', 'adds.yesv': 'Peringatan dini yang jelas pada 1 Juni, satu metode untuk seluruh Jawa, peluang untuk setiap sel 80 m',
    'adds.no': 'Tidak menambah', 'adds.nov': 'Pada 30 Juni selisihnya kecil dan tidak jelas di pemeriksaan kemudian. Jember bernilai 0,51 (tanpa kemampuan).',
    'head.cut': 'Data sampai', 'head.m': 'AUC model', 'head.r': 'Aturan terbaik', 'head.w': 'Unggul', 'head.1': '1 Juni, peringatan dini', 'head.2': '30 Juni, musim dimulai', 'head.l': 'lanjutan', 'head.of': 'dari',
    'later.note': 'Wilayah-wilayah ini dinilai pada 17 Desember 2026, sesudah uji, dengan aturan yang sama dan tanpa mengubah model. Tidak ada wilayah di sini yang dipakai untuk melatih.',
    'lead.note': 'Rata-rata sepuluh wilayah yang diuji. Pita adalah rentang 95%. Mulai 15 Juli musim yang dinilai sudah berjalan, jadi titik itu pemantauan, bukan prakiraan.',
    'lead.model': 'Model', 'lead.rule': 'Aturan tunggal terbaik', 'lead.fc': 'Sebelum musim', 'lead.nc': 'Musim berjalan',
    'imp.title': 'Kepentingan fitur', 'imp.note': 'Porsi dari total gain seluruh pohon, dirata-ratakan pada semua lipatan uji.',
    imp: {
      lswi_last: 'Kebasahan, citra cerah terakhir', ndvi_slope_45: 'Tren kehijauan, 45 hari', elev: 'Ketinggian',
      doy_max_season: 'Tanggal puncak kehijauan', age_last: 'Hari sejak citra cerah terakhir', nb_flood_share: 'Porsi tergenang di sekitar',
    },
    'ev.title': 'Bukti', 'ev.checks': 'Pemeriksaan', 'ev.since': 'Sejak versi pertama', 'ev.first': 'Versi pertama', 'ev.now': 'Sekarang',
    'ev.open': 'Versi pertama', 'ev.pilot': 'Uji coba pertama, Indramayu 2023', 'ev.repro': 'Ulangi hasil kami', 'ev.gt': 'Data cek lapangan terbuka', 'ev.start': 'Halaman mulai',
    'pop.chance': 'Peluang', 'pop.rank': 'Peringkat', 'pop.out': 'Hasil', 'note.loading': 'Memuat sel', 'light.zoom': 'Membuka sel 80 m di sini', 'note.of': 'dari', 'note.none': 'Wilayah ini tidak memiliki skor untuk',
    'cut.0601': '1 Juni', 'cut.0630': '30 Juni', 'cut.v.0601': 'Versi 1 Juni, peringatan dini', 'cut.v.0630': 'Versi 30 Juni', 'cut.s.0601': 'Versi 1 Juni', 'cut.s.0630': 'Versi 30 Juni',
    'cut.why': 'Versi 1 Juni datang sebulan sebelum jendela 1 Juli sampai 30 November, dan selisihnya dari aturan sederhana terbaik lebih besar daripada versi 30 Juni (+0,13 lawan +0,03 AUC). Versi 30 Juni skornya lebih tinggi secara umum, tetapi aturan itu hampir menyamainya.',
    'lim.max0601': 'Sekitar {x}. Di atas 25 dari 100 hanya untuk {n} sel, ditampilkan sebagai kata saja, terlalu sedikit sel untuk memeriksa angkanya',
    'lim.early': 'Peluang pada 1 Juni', 'lim.earlyv': 'Berdekatan. {p} sel di bawah 10 dari 100. Di atas 25 dari 100 hanya ditampilkan sebagai kata',
    'hit.0601': 'Pada 1 Juni peluangnya berdekatan. Sedikit tempat di atas 10 dari 100. Di atas 25 dari 100 hanya ditampilkan sebagai kata, terlalu sedikit sel untuk memeriksa angkanya.',
    'cut.group': 'Data sampai', 'cut.label': 'Versi', 'cut.src': 'Sentinel-2, data sampai {cut}', 'head.on': 'Di peta',
    'cut.none': 'Versi 1 Juni belum terbit, jadi versi 30 Juni yang ditampilkan',
    'cut.fb': 'Sebagian peta ini belum punya versi 1 Juni, di sana versi 30 Juni yang ditampilkan',
    'cut.fbwide': 'Tampilan luas memakai versi 30 Juni. Perbesar peta untuk sel versi 1 Juni',
    'cut.fbcell': 'Versi 30 Juni, wilayah ini belum punya versi 1 Juni',
    'cut.fbdist': 'Angka ini versi 30 Juni. Tabel kabupaten versi 1 Juni belum terbit',
    'cut.fbhit': 'Pemeriksaan ini untuk versi 30 Juni. Pemeriksaan versi 1 Juni belum terbit',
    'cut.fbarea': 'Sebagian kotak ini belum punya versi 1 Juni, di sana dipakai versi 30 Juni',
    'box.h': 'Area terpilih', 'box.chance': 'Peluang kekurangan', 'box.raised': 'Paling dinaikkan oleh {g} di {p} sel', 'box.lowered': 'Paling diturunkan oleh {g} di {p} sel',
    'box.cover': 'Alasan diketahui untuk {p} sel', 'box.report': 'Laporan lengkap', 'box.places': 'Tempat yang dicek', 'box.close': 'Tutup',
    'box.src': 'Perkiraan satelit, bukan kepastian. Alasan dibaca dari model itu sendiri (kontribusi LightGBM).', 'box.ofcells': '{p} sel', 'box.noreason': 'Belum ada berkas alasan untuk sel di kotak ini',
    'rep.h': 'Laporan lengkap', 'rep.close': 'Tutup', 'rep.cell': '3 km di sekitar sel di {ll}', 'rep.near': 'Area dekat {name}', 'rep.box': 'Area terpilih', 'rep.fail': 'Laporan tidak dapat dibuka. Muat ulang halaman lalu coba lagi.',
    'find.vbusy': 'Memuat desa',
    limits: [
      ['Sel kekurangan tanpa tanaman musim kemarau', '84%'],
      ['Sel kekurangan yang ditanami lalu gagal', '16%'],
      ['Skor pada tahun normal', '0,83'],
      ['Khusus kerusakan akibat kekeringan', 'Tidak'],
      ['Cek lapangan, 60 titik dekat Tasikmalaya', 'Belum, direncanakan Januari 2027'],
      ['Uji pengguna dengan PPL atau petani', 'Belum'],
      ['Cek radar atas label, aturan ditetapkan lebih dulu', 'Gagal. Selisih Tasikmalaya 14,7 poin, perlu 15, AUC 0,62. Jember tidak cocok'],
      ['Musim untuk mencocokkan peluang', '2023 dan 2026, keduanya kering. Peluang sebenarnya lebih rendah pada tahun normal'],
      ['Nilai peluang dibanding satu rata-rata datar', 'Brier skill {brier}, kecil'],
      ['Prakiraan 2027 yang disegel', 'Aturan dan kode di-hash 17 Des 2026 (SHA-256 775fa263), dinilai Desember 2027'],
      ['Selisih atas aturan, 30 Juni', '+0,033 (+0,001 sampai +0,066)'],
      ['Jarak ke awal musim, batas 30 Juni', '1 hari'],
      ['Jarak ke awal musim, batas 1 Juni', '30 hari'],
      ['Wilayah terendah, 30 Juni', 'Jember, 0,51'],
      ['Bagian Jawa lainnya', 'Dinilai sesudah uji, aturan sama', 'later'],
      ['Wilayah studi Indramayu', 'Dinilai, tidak dihitung dalam uji'],
    ],
    'envi.title': 'Dampak lingkungan', 'cost.title': 'Biaya dan skala',
    'imp.n': 'Sawah dinilai', 'imp.exp': 'Perkiraan kekurangan', 'imp.seen': 'Kekurangan teramati',
    'imp.visit': 'Kekurangan yang ditemukan dengan mengecek seperlima teratas dulu', 'imp.visitv': 'Seluruh peta {p}. Rata-rata sepuluh wilayah uji {t}', 'imp.time': 'Peringatan sebelum musim', 'imp.timev': 'Sekitar 30 hari, versi 1 Juni',
    'imp.water': 'Hemat air bila sudah ditanam dan kurang air', 'imp.waterv': 'Sampai sekitar 30% dengan pengairan basah kering berselang (IRRI)',
    'imp.t': 'Perkiraan kehilangan panen', 'imp.tv': 'Tidak dibuat. 84% sel kekurangan tidak punya tanaman kemarau yang bisa hilang',
    cost: [
      ['Data satelit', 'Rp 0, Copernicus Sentinel-2 di bucket publik AWS'],
      ['Hosting dan data langsung', 'Rp 0, GitHub Pages dan GitHub Actions'],
      ['Komputasi, uji sepuluh wilayah', '191 menit di satu komputer 4 inti'],
      ['Biaya komputasi, uji sepuluh wilayah', 'Rp 0 di komputer sendiri, sekitar US$0,64 (Rp 12.000) bila sewa US$0,20 per jam'],
      ['Biaya komputasi per musim, seluruh Jawa', '{cost}'],
      ['Biaya komputasi per 1.000 ha, seluruh Jawa', 'Di bawah Rp {per1000}'],
      ['Luas tercakup', '{area} ha sawah, 104 kabupaten/kota, sel 80 m'],
      ['Waktu penyuluh', 'Cek seperlima lahan lebih dulu'],
      ['Perluasan ke Indonesia', 'Alur yang sama per wilayah citra Sentinel-2. Tiap pulau butuh kalender musimnya sendiri dan uji aturan tetap lebih dulu'],
      ['Siapa yang menjalankan', 'Dinas Pertanian kabupaten, penyuluh (PPL), kelompok pemakai air (P3A)'],
    ],
    method: [
      ['Yang diprediksi', 'Kekurangan tanam musim kemarau berarti tidak ada tanaman padi yang layak dari Juli sampai November. Sebagian besar tidak terlihat ada tanaman (84%), sebagian ditanami lalu gagal (16%).'],
      ['Aturan uji ditetapkan', '16 Des 2026, sebelum ada hasil'],
      ['Model', 'LightGBM, 300 pohon, kedalaman 4'],
      ['Masukan', 'Kehijauan dan kebasahan Sentinel-2, nilai sekitar, ketinggian, tutupan lahan'],
      ['Koordinat sebagai masukan', 'Tidak ada'],
      ['Data latih', 'Wilayah lain dan musim lain'],
      ['Penyangga di sekitar wilayah yang dinilai', '20 km'],
      ['Pembanding', 'Aturan satu fitur terbaik, dipilih pada wilayah latih'],
      ['Label', 'Puncak kehijauan Juli sampai November di bawah 60% dari biasanya'],
      ['Musim', '2019, 2023, 2026'],
      ['Ukuran sel', '80 m (0,64 ha)'],
      ['Peluang', 'Skor dicocokkan dengan hasil di wilayah lain dan musim lain'],
    ],
    checks: [
      ['Label diacak', 'AUC 0,50 (0,48 sampai 0,53)'],
      ['Fitur dihitung ulang dari berkas mentah', 'Sama'],
      ['Citra bertanggal sesudah batas data', 'Ditolak oleh uji unit'],
      ['Kode di-hash sebelum dijalankan', 'Ya'],
      ['Jumlah uji dijalankan', '1'],
    ],
    sources: [
      ['Citra optik', 'Copernicus Sentinel-2 (ESA), dimodifikasi'],
      ['Ketinggian', 'Copernicus DEM (ESA)'],
      ['Tutupan lahan', 'ESA WorldCover'],
      ['Batas wilayah', 'Kode Kemendagri 2025, cahyadsn/wilayah_boundaries (MIT)'],
      ['Peta dasar', 'Esri dengan HERE, Garmin, Maxar, kontributor OpenStreetMap'],
      ['Radar, studi Indramayu', 'Copernicus Sentinel-1 (ESA), dimodifikasi'],
      ['Saluran, studi Indramayu', 'Kontributor OpenStreetMap, ODbL'],
      ['Cuaca dan kualitas udara', 'Open-Meteo dengan Copernicus CAMS'],
      ['Kebakaran', 'NASA FIRMS'],
      ['Gempa', 'USGS'],
      ['Kode', 'Ditulis oleh asisten coding AI, Claude (Anthropic), dijalankan oleh ayah Akmal, Agus Abdullah. Lihat README dan makalah Bagian 10'],
    ],
    since: [
      ['Wilayah', '11 km di sekitar Indramayu, 1.600 petak contoh', 'Seluruh Jawa, {cells} sel sawah', 'Sepuluh wilayah di Jawa, {cells} sel sawah'],
      ['Musim', '2023', '2019, 2023, dan 2026'],
      ['Skor di tempat yang belum pernah dilihat', 'Sekitar 0,55 di 40 area terdekat', '0,73 pada 1 Juni dan 0,83 pada 30 Juni, sepuluh wilayah'],
      ['Dibanding aturan sederhana terbaik', 'Model posisi di peta lebih tinggi, 0,931 lawan 0,915', 'Unggul di 10 dari 10 wilayah pada 1 Juni'],
      ['Peringkat paling awal', '31 Agustus', '1 Juni, sebulan sebelum musim'],
      ['Masukan', 'Satelit, peta saluran, dan tanggal tanam dari radar', 'Satelit, ketinggian, dan tutupan lahan'],
    ],
  },
};
const CUT_LABEL = { '0601': '1 Jun', '0615': '15 Jun', '0630': '30 Jun', '0715': '15 Jul', '0731': '31 Jul', '0815': '15 Aug', '0831': '31 Aug' };
const CUT_LABEL_ID = Object.assign({}, CUT_LABEL, { '0815': '15 Agu', '0831': '31 Agu' });

const S = {
  year: 2026, mode: 'rank', base: 'sat', fitted: false,
  raw: {}, why: {}, whyMeta: null, area: null, tool: false,   // cell files kept for area counts; the selected box; box tool on
  data: null, index: null, dist: null, map: null,
  sel: null,           // selected kecamatan {k: code, n: name}
  find: null,          // district search box
  prov: 'all', sort: 'exp', open: new Set(),   // district table
  overview: {},        // year -> FeatureCollection
  light: {}, lightMeta: null,   // phones: year -> FeatureCollection of about 2 km squares (data/overview.json)
  phone: false,        // small screen or touch: draw the light overview first, full cells on zoom
  prog: { n: 0, d: 0 },   // cell files asked for and finished, for the progress line
  detail: {},          // cell file key ("TILE_YEAR" or "TILE_YEAR_0601") -> 'loading' | 'ready' | 'none'
  labels: [],
  cutoff: '0601',      // version chosen: '0601' data to 1 June (default), '0630' data to 30 June
  fbTiles: new Set(),  // tiles drawn from the 30 June file while the 1 June version is shown
  fbWide: false,       // the wide view or phone squares are the 30 June version
  distCut: {},         // '0601' -> district table of the 1 June version, when published
  gen: 0,              // counts map reloads (season or version), so late cell files are dropped
};
const lang = () => (T[getLang()] ? getLang() : 'en');
const t = (k) => (T[lang()][k] !== undefined ? T[lang()][k] : T.en[k]);
const num = (v, d) => {
  if (v === null || v === undefined || Number.isNaN(v)) return '\u2013';
  const s = (Math.round(v * 10 ** (d || 2) + 1e-9) / 10 ** (d || 2)).toFixed(d || 2);
  return lang() === 'id' ? s.replace('.', ',') : s;
};
const isLight = () => {
  const a = document.documentElement.getAttribute('data-theme');
  return a ? a === 'light' : window.matchMedia('(prefers-color-scheme: light)').matches;
};
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ----------------------------------------------------------------- text */
const big = (v) => (v === null || v === undefined ? '\u2013' : Math.round(v).toLocaleString(lang() === 'id' ? 'id-ID' : 'en-US'));
const pct = (a, b) => (b > 0 ? Math.round((100 * a) / b) + '%' : '\u2013');
const setText = (id, v) => { const el = $(id); if (el) el.textContent = v; };
/* A share as a count in 100, the form farmers read most easily. */
const in100 = (x) => (x === null || x === undefined || Number.isNaN(x) ? '\u2013'
  : x < 0.005 ? t('f.under1') : (x < 0.095 ? (Math.round(x * 1000) / 10).toLocaleString(lang() === 'id' ? 'id-ID' : 'en-US') : Math.round(x * 100)) + ' ' + t('f.in100'));
const n100 = (x) => (x < 0.0005 ? '0' : (Math.round(x * 1000) / 10).toLocaleString(lang() === 'id' ? 'id-ID' : 'en-US'));
const GREY = '#7a828c';

/* ------------------------------------------------------------- versions */
const CUTS = ['0601', '0630'];
const CUT_STORE = 'tg-cutoff';
/* The version asked for by the link (?cut=0601 or #...cut=0630), else the
   one kept from the last visit, else 1 June. */
function initialCut() {
  try {
    const m = (location.search + '&' + location.hash).match(/[?&#]cut=(0601|0630)\b/);
    if (m) return m[1];
    const v = localStorage.getItem(CUT_STORE);
    if (CUTS.includes(v)) return v;
  } catch (e) { /* storage blocked */ }
  return '0601';
}
/* Is any 1 June cell file published? */
const has0601 = () => !!(S.index && S.index.files && Object.keys(S.index.files).some((k) => /_0601$/.test(k)));
/* The version on screen: 1 June when chosen and published, else 30 June. */
const cutShown = () => (S.cutoff === '0601' && has0601() ? '0601' : '0630');
const cutOfKey = (key) => (/_0601$/.test(key) ? '0601' : '0630');
const cutWord = (c) => t('cut.' + (c || cutShown()));
const cutLong = (c) => t('cut.v.' + (c || cutShown()));
/* A string with the version's date put in for {cut}. */
const tc = (k, c) => { const v = t(k); return typeof v === 'string' ? v.replace('{cut}', cutWord(c)) : v; };
/* The dry season runs to 30 November. After that the map shows past results,
   and says so over the map, in shared text and on printed pages. */
const seasonOver = (y) => Date.now() >= Date.UTC(y || S.year, 11, 1);
const seasonLine = (cut, seen) => (seasonOver() ? t(seen ? 'season.seen' : 'season.past').replace(/\{y\}/g, S.year).replace('{c}', cutWord(cut)) : '');
/* The cell file of one tile and season for the version shown. */
function fileKey(tile, year, cut) {
  const want = cut || cutShown(), files = S.index.files, base = tile + '_' + year;
  if (want === '0601' && files[base + '_0601']) return { key: base + '_0601', cut: '0601', fb: false };
  if (files[base]) return { key: base, cut: '0630', fb: want === '0601' };
  return null;
}
/* Stated chance per band ({edges, mean}) of a version. */
const chanceOf = (c) => (window.TGLevel && TGLevel.chanceFor ? TGLevel.chanceFor(S.index, c || cutShown()) : ((c || cutShown()) === '0601' && S.index.chance_0601) || S.index.chance);
/* District table of the version shown, or the 30 June one when the 1 June
   table is not published. distFb() is true in that case. */
const D = () => (cutShown() === '0601' && S.distCut['0601']) || S.dist;
const distFb = () => cutShown() === '0601' && !S.distCut['0601'];
/* The check of stated against seen chance for a version (java.json). */
function relOf(c) {
  if ((c || cutShown()) !== '0601') return { chance: S.data.chance, fb: false };
  const x = S.data.chance_0601 || (S.data.chance_by_cut && S.data.chance_by_cut['0601']) || (S.index.chance_0601 && S.index.chance_0601.reliability ? S.index.chance_0601 : null);
  return x && x.reliability ? { chance: x, fb: false } : { chance: S.data.chance, fb: true };
}

function applyText() {
  if (!$('limits')) return;
  document.querySelectorAll('[data-t]').forEach((el) => { el.textContent = tc(el.getAttribute('data-t')); });
  ['limits', 'method', 'checks', 'sources'].forEach((k) => {
    let rows = t(k).filter((r) => r[2] !== 'later' || hasLater());
    if (k === 'limits' && hasLater()) {
      /* The later check's own margins, straight from the data file. */
      const L = S.data.later.cut, sg = (v) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + num(Math.abs(v), 3);
      const span = (c) => sg(c.d) + ' (' + sg(c.dlb) + ' ' + t('lim.to') + ' ' + sg(c.dub) + '), ' + c.T + ' ' + t('lim.tiles');
      rows = rows.concat([[t('lim.l1'), span(L['0601'])], [t('lim.l2'), span(L['0630'])],
        [t('lim.inel'), String(S.data.later.tiles - L['0601'].T)]]);
    }
    if (k === 'limits' && S.data && S.data.chance) {
      /* These rows follow the version on the map, and say which it is. */
      const rel = relOf(), C = rel.chance, P = C.reliability.pooled, r = P.table[2];
      const vc = rel.fb ? '0630' : cutShown(), vt = ', ' + lower1(t('cut.s.' + vc));
      rows = rows.map((x) => [x[0], String(x[1]).replace('{brier}', num(P.skill, 3) + vt)]);
      const top = P.table[4];
      const max = vc === '0601' && window.TGLevel && TGLevel.wordsOnly && TGLevel.wordsOnly(4, '0601')
        ? t('lim.max0601').replace('{x}', in100(C.stated[3])).replace('{n}', big(top ? top.n : 0))
        : t('f.about') + ' ' + in100(C.stated[4]);
      rows = rows.concat([[t('lim.spread') + vt, n100(r.tile_lo) + ' ' + t('lim.to') + ' ' + n100(r.tile_hi) + ' ' + t('f.in100') + ' (' + t('lim.mid') + ')'],
        [t('lim.max') + vt, max]]);
      if (vc === '0601') {
        const under10 = P.table.slice(0, 3).reduce((a, x) => a + x.n, 0) / Math.max(1, P.n);
        rows.push([t('lim.early'), t('lim.earlyv').replace('{p}', (Math.round(under10 * 1000) / 10).toLocaleString(lang() === 'id' ? 'id-ID' : 'en-US') + '%')]);
      }
    } else if (k === 'limits') rows = rows.map((x) => [x[0], String(x[1]).replace('{brier}', num(0.059, 3))]);
    $(k).innerHTML = rows.map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1] + '</td></tr>').join('');
  });
  if (!S.data) return;
  drawCutUI();
  drawTable(); drawLater(); drawLead(); drawLegend(); drawImportance(); drawSince(); drawImpact(); drawSel(); drawTop(); drawHit(); drawArea(); drawCover(); drawDistricts();
  drawBoxPop(); reportText();
  placeNames();
}

/* The version switches (map and Districts toolbars), the version named in the
   panel headers and the note over the map. */
function drawCutUI() {
  const shown = cutShown(), none = !has0601();
  document.querySelectorAll('[data-cut]').forEach((b) => {
    b.textContent = cutWord(b.dataset.cut);
    b.setAttribute('aria-pressed', String(b.dataset.cut === shown));
    if (b.dataset.cut === '0601' && none) { b.setAttribute('aria-disabled', 'true'); b.title = t('cut.none'); }
    else { b.removeAttribute('aria-disabled'); b.removeAttribute('title'); }
  });
  document.querySelectorAll('.jv-cutgrp').forEach((g) => g.setAttribute('aria-label', t('cut.group')));
  /* Each heading names the version of its own numbers: the district table and
     the check of stated against seen are the 30 June ones until their 1 June
     versions are published. */
  const of = { dist: distFb() ? '0630' : shown, hit: S.data && relOf().fb ? '0630' : shown };
  document.querySelectorAll('.jv-ver').forEach((el) => {
    const c = of[el.dataset.of] || shown;
    const v = el.dataset.long ? cutLong(c) : t('cut.s.' + c);
    el.textContent = el.classList.contains('jv-lc') ? lower1(v) : v;
  });
  const df = $('dist-fb');
  if (df) { df.hidden = !distFb(); df.textContent = t('cut.fbdist'); }
  drawSeason();
  cutNote();
}
function drawSeason() {
  const el = $('season'); if (!el) return;
  el.textContent = seasonLine(null, S.mode === 'outcome');
  el.hidden = !el.textContent;
}
/* One short line over the map: the version shown, and where the 30 June
   version stands in for a missing 1 June file. */
function cutNote() {
  const el = $('cut-note'); if (!el) return;
  let fb = '';
  if (S.cutoff === '0601' && S.index && !has0601()) fb = t('cut.none');
  else if (cutShown() === '0601' && S.map) {
    if (S.map.getZoom() < DETAIL_ZOOM) { if (S.fbWide) fb = t('cut.fbwide'); }
    else if (S.fbTiles.size) {
      const b = S.map.getBounds();
      const inView = [...S.fbTiles].some((tile) => {
        const m = S.index.files[tile + '_' + S.year]; if (!m) return false;
        const bb = m.bbox;
        return !(bb[2] < b.getWest() || bb[0] > b.getEast() || bb[3] < b.getSouth() || bb[1] > b.getNorth());
      });
      if (inView) fb = t('cut.fb');
    }
  }
  el.innerHTML = '<span class="v"></span>' + (fb ? '<span class="fb"></span>' : '');
  el.firstChild.textContent = cutLong();
  if (fb) el.lastChild.textContent = fb;
  el.classList.toggle('warn', !!fb);
}

function drawLegend() {
  const rows = [];
  const dot = (c, f) => '<span class="slot"><span class="dot" style="background:' + c + ';width:' + Math.round(8 * f) + 'px;height:' + Math.round(8 * f) + 'px"></span></span>';
  if (S.mode !== 'outcome') rows.push('<div class="row jv-legver"><span class="vtag">' + esc(cutLong()) + '</span></div>');
  if (S.mode === 'chance') {
    rows.push('<div class="row"><b>' + t('leg.chance') + '</b></div>');
    for (let q = 4; q >= 0; q--) rows.push('<div class="row">' + dot(RISK[q], SIZE[q]) + t('leg.p')[q] + '</div>');
  } else if (S.mode === 'rank') {
    rows.push('<div class="row"><b>' + t('leg.rank') + '</b></div>');
    for (let q = 4; q >= 0; q--) rows.push('<div class="row">' + dot(RISK[q], SIZE[q]) + t('leg.q')[q] + '</div>');
  } else {
    rows.push('<div class="row"><b>' + t('leg.outcome') + ' ' + S.year + '</b></div>');
    rows.push('<div class="row">' + dot(RISK[4], 1.4) + t('leg.short') + '</div>');
    rows.push('<div class="row">' + dot(RISK[1], 0.8) + t('leg.normal') + '</div>');
  }
  rows.push('<div class="row"><span class="line solid"></span>' + t('leg.kab') + '</div>');
  legendLines().forEach((x) => rows.push('<p class="jv-cutwhy">' + esc(x) + '</p>'));
  $('legend').innerHTML = rows.join('');
  const detail = S.map && S.map.getZoom() >= DETAIL_ZOOM;
  $('legend-note').textContent = t(detail ? 'leg.note.detail' : S.phone ? 'leg.note.light' : 'leg.note.wide');
}

/* What the classes were worth, under the legend. Read from the district table
   and the chance table of the version shown. */
function legendLines() {
  if (S.mode === 'outcome' || !S.dist || !S.index) return [];
  const out = [], mean = (chanceOf() || {}).mean, h = topHeld(S.year);
  if (S.mode === 'rank') { if (h && !distFb()) out.push(t('leg.top').replace('{p}', h).replace('{y}', S.year)); }
  else {
    out.push(t('leg.avg').replace('{x}', in100(javaRate())));
    if (mean) out.push(t('leg.mid').replace('{x}', Math.round(100 * mean[2])));
  }
  return out.concat(t('leg.fit'));
}
/* Share of a season's shortfall cells that sit in the highest fifth, all of Java. */
function topHeld(y) {
  const Y = D().years[String(y)]; let sh = 0, both = 0;
  if (!Y) return '';
  Object.keys(Y.kab).forEach((k) => { sh += Y.kab[k][2]; both += Y.kab[k][3]; });
  return sh ? pct(both, sh) : '';
}

const pair = (c) => (c ? num(c.m) + ' <span class="rule">' + num(c.r) + '</span>' : '\u2013');

function regionRows(regions) {
  return regions.map((r) => {
    const f = (r.folds || []).find((x) => x.year === S.year && x.ok);
    return '<tr data-tile="' + r.tile + '"><td>' + r.name.replace(' (outside home area)', '') + '</td><td class="num">' + pair(r.cut['0601'])
      + '</td><td class="num">' + pair(r.cut['0630']) + '</td><td class="num">' + (f ? num(f.m) : '\u2013') + '</td></tr>';
  });
}

function wireRegionRows(table) {
  table.querySelectorAll('tr[data-tile]').forEach((tr) => {
    tr.addEventListener('click', () => { host.showMap(); flyTo(tr.getAttribute('data-tile')); });
  });
}

function drawTable() {
  const body = regionRows(S.data.regions.filter((r) => r.tested));
  const m1 = S.data.lead.find((p) => p.cut === '0601');
  const m2 = S.data.lead.find((p) => p.cut === '0630');
  body.push('<tr class="mean"><td>' + t('tbl.mean') + '</td><td class="num">' + pair(m1) + '</td><td class="num">' + pair(m2) + '</td><td></td></tr>');
  body.push('<tr class="mean"><td>' + t('tbl.won') + '</td><td class="num">' + m1.won + ' / ' + m1.T + '</td><td class="num">' + m2.won + ' / ' + m2.T + '</td><td></td></tr>');
  $('region-table').querySelector('tbody').innerHTML = body.join('');
  const sg = (v) => (v > 0 ? '+' : v < 0 ? '\u2212' : '') + num(Math.abs(v), 3);
  const row = (when, set, c, T) => '<tr><td>' + t(when) + '</td><td>' + t(set) + '</td><td class="num">' + num(c.m, 2) + '</td><td class="num">' + num(c.r, 2)
    + '</td><td class="num">' + sg(c.d) + ' (' + sg(c.dlb) + ' ' + t('lim.to') + ' ' + sg(c.dub) + ')</td><td class="num">' + c.won + ' / ' + (c.T || T) + '</td></tr>';
  const L = hasLater() ? S.data.later.cut : null;
  $('adds').querySelector('tbody').innerHTML = [row('adds.jun1', 'adds.test', m1), L ? row('adds.jun1', 'adds.later', L['0601']) : '',
    row('adds.jun30', 'adds.test', m2), L ? row('adds.jun30', 'adds.later', L['0630']) : ''].join('');
  $('adds-kv').innerHTML = '<dt>' + t('adds.yes') + '</dt><dd>' + t('adds.yesv') + '</dd><dt>' + t('adds.no') + '</dt><dd>' + t('adds.nov') + '</dd>';
  /* Both versions, with the one on the map marked. */
  const on = (c) => (cutShown() === c ? ' class="on"' : ''), onTag = (c) => (cutShown() === c ? '<span class="ontag">' + t('head.on') + '</span>' : '');
  if ($('headline')) $('headline').innerHTML = '<table class="t flat jv-head"><thead><tr><th>' + t('head.cut') + '</th><th class="num">' + t('head.m') + '</th><th class="num">' + t('head.r') + '</th><th class="num">' + t('head.w') + '</th></tr></thead><tbody>'
    + '<tr' + on('0601') + '><td>' + t('head.1') + onTag('0601') + '</td><td class="num">' + num(m1.m, 2) + '</td><td class="num">' + num(m1.r, 2) + '</td><td class="num">' + m1.won + ' ' + t('head.of') + ' ' + m1.T
    + (L ? '<span class="sub">' + L['0601'].won + ' ' + t('head.of') + ' ' + L['0601'].T + ' ' + t('head.l') + '</span>' : '') + '</td></tr>'
    + '<tr' + on('0630') + '><td>' + t('head.2') + onTag('0630') + '</td><td class="num">' + num(m2.m, 2) + '</td><td class="num">' + num(m2.r, 2) + '</td><td class="num">' + m2.won + ' ' + t('head.of') + ' ' + m2.T
    + (L ? '<span class="sub">' + L['0630'].won + ' ' + t('head.of') + ' ' + L['0630'].T + ' ' + t('head.l') + '</span>' : '') + '</td></tr></tbody></table>'
    + '<p class="jv-cutwhy">' + t('cut.why') + '</p>';
  wireRegionRows($('region-table'));
  document.querySelectorAll('.jv-th-year').forEach((el) => { el.textContent = S.year; });
}

/* The rest of Java is added by a later build. Until then its table stays hidden. */
const hasLater = () => !!(S.data && S.data.later && S.data.later.tiles > 0);

function drawLater() {
  document.querySelectorAll('.jv-later').forEach((el) => { el.hidden = !hasLater(); });
  const L = S.data.later, a = L.cut['0601'], b = L.cut['0630'];
  /* Tiles with too few shortfall cells to score are counted in the Limits table, not listed here. */
  const body = regionRows(S.data.regions.filter((r) => !r.tested && r.cut && r.cut['0601']));
  if (a && b) {
    body.push('<tr class="mean"><td>' + t('tbl.meanl') + '</td><td class="num">' + pair(a) + '</td><td class="num">' + pair(b) + '</td><td></td></tr>');
    body.push('<tr class="mean"><td>' + t('tbl.won') + '</td><td class="num">' + a.won + ' / ' + a.T + '</td><td class="num">' + b.won + ' / ' + b.T + '</td><td></td></tr>');
  }
  $('later-table').querySelector('tbody').innerHTML = body.join('');
  wireRegionRows($('later-table'));
}

function drawImportance() {
  const imp = S.data.importance || [];
  const max = imp.length ? imp[0][1] : 1;
  $('imp').innerHTML = imp.map(([k, v]) => '<div class="bar-row"><span class="bar-name">' + (t('imp')[k] || k)
    + '</span><span class="bar"><span style="width:' + Math.max(2, (100 * v) / max) + '%"></span></span><span class="bar-val">'
    + Math.round(100 * v) + '%</span></div>').join('');
}

function drawImpact() {
  if (!$('impact') || !S.dist) return;
  const K = D().years[String(S.year)].kab; let n = 0, e = 0, sh = 0;
  Object.keys(K).forEach((k) => { n += K[k][0]; e += K[k][4]; sh += K[k][2]; });
  const f = (x) => big(x), test = S.data.lead.find((p) => p.cut === (distFb() ? '0630' : cutShown()));
  const held = Object.keys(D().years).sort().reverse().map((y) => y + ' ' + topHeld(y)).join(', ');
  const rows = [['imp.n', f(n * HA()) + ' ha'], ['imp.exp', f(e * HA()) + ' ha'], ['imp.seen', f(sh * HA()) + ' ha'],
    ['imp.visit', t('imp.visitv').replace('{p}', held).replace('{t}', pctOf(test.rec_m))], ['imp.time', t('imp.timev')], ['imp.water', t('imp.waterv')], ['imp.t', t('imp.tv')]];
  const vt = ', ' + lower1(t('cut.s.' + (distFb() ? '0630' : cutShown())));
  $('impact').innerHTML = rows.map((r) => '<tr><td>' + t(r[0]) + (r[0] === 'imp.exp' || r[0] === 'imp.visit' ? vt : '') + '</td><td>' + r[1] + '</td></tr>').join('');
  /* Paper Section 7. The figure lives in one place, TGLevel.COST (js/level.js).
     Without that file the two rows that depend on it are left out. */
  const C = window.TGLevel && TGLevel.COST;
  const rpHi = C ? C.usdPerSeason * C.rpPerUsd : 0, per1000 = n && C ? Math.ceil(rpHi / (n * HA() / 1000)) : 0;
  $('cost').innerHTML = t('cost').filter((r) => C || !/\{cost\}|\{per1000\}/.test(r[1]))
    .map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1].replace('{area}', f(n * HA())).replace('{per1000}', big(per1000))
      .replace('{cost}', C ? TGLevel.costText(lang()) : '') + '</td></tr>').join('');
}

function drawSince() {
  /* The rice mask is redrawn each season, so the count differs by season: show both. */
  const cells = big(S.data.n_map['2026']) + ' (2026), ' + big(S.data.n_map['2023']) + ' (2023)';
  $('since').querySelector('tbody').innerHTML = t('since').map((r) => '<tr><td>' + r[0] + '</td><td>' + r[1]
    + '</td><td>' + (r[3] && !hasLater() ? r[3] : r[2]).replace('{cells}', cells) + '</td></tr>').join('');
}

/* ------------------------------------------------------------ districts */
const HA = () => (S.dist ? S.dist.cell_ha : 0.64);
const kabOf = (kec) => kec.slice(0, 5);
/* Name of a district or subdistrict code, from either version's table. */
const nameOf = (k) => { const L = k.length > 5 ? 'kec' : 'kab'; return ((S.dist[L] && S.dist[L][k]) || (D()[L] && D()[L][k]) || [k])[0]; };

function drawSel() {
  const el = $('sel');
  if (!S.sel) { el.innerHTML = '<p class="quiet">' + t('sel.none') + '</p>'; return; }
  const isKec = S.sel.k.length > 5, level = isKec ? 'kec' : 'kab';
  const kab = S.dist && S.dist.kab[kabOf(S.sel.k)];
  const v = S.dist && D().years[String(S.year)][level][S.sel.k];
  let h = '<p class="path"><span>' + t('prov.' + S.sel.k.slice(0, 2)) + '</span>'
    + (isKec && kab ? '<button data-go="' + kabOf(S.sel.k) + '">' + kab[0] + '</button>' : '') + '<span class="here">' + S.sel.n + '</span></p>';
  const c = S.sel.cell;
  const d = c && cellLevel(c);
  if (d) {
    /* Level, chance, rank and reasons come from TGLevel (js/level.js), the
       same function My field uses, so both say the same about one spot. */
    h += '<h4>' + t('cell.h') + '</h4><dl class="kv">'
      + '<dt>' + t('cell.at') + '</dt><dd>' + c.lat.toFixed(4) + ', ' + c.lon.toFixed(4) + '</dd>'
      + cellVer(c)
      + '<dt>' + levelHead(c.cut) + '</dt><dd class="lvl ' + d.key + '">' + d.level + '</dd>'
      + '<dt>' + t('cell.chance') + ' ' + S.year + '</dt><dd>' + d.chance + '</dd>'
      + '<dt>' + t('cell.rank') + '</dt><dd>' + d.rank + '</dd>'
      + '<dt>' + t('cell.out') + ' ' + S.year + '</dt><dd>' + (c.s ? t('leg.short').split(' (')[0] : t('leg.normal')) + '</dd>'
      + '</dl>' + (c.key ? whyHtml(c.why, d) : '<h4>' + t('why.h') + '</h4><p class="quiet">' + t('cell.whyv') + '</p>')
      + (S.mode === 'rank' ? '<p class="src">' + t('why.rel') + '</p>' : '');
  } else if (c) {
    h += '<h4>' + t('cell.h') + '</h4><dl class="kv">'
      + '<dt>' + t('cell.at') + '</dt><dd>' + c.lat.toFixed(4) + ', ' + c.lon.toFixed(4) + '</dd>'
      + cellVer(c)
      + '<dt>' + t('cell.chance') + ' ' + S.year + '</dt><dd>' + (c.p <= 4 ? t('leg.p')[c.p] : t('cell.nochance')) + '</dd>'
      + '<dt>' + t('cell.rank') + '</dt><dd>' + t('leg.q')[c.q] + '</dd>'
      + '<dt>' + t('cell.out') + ' ' + S.year + '</dt><dd>' + (c.s ? t('leg.short').split(' (')[0] : t('leg.normal')) + '</dd>'
      + '</dl>' + (c.key ? whyHtml(c.why, null, c.cut) : '<h4>' + t('why.h') + '</h4><p class="quiet">' + t('cell.whyv') + '</p>')
      + (S.mode === 'rank' ? '<p class="src">' + t('why.rel') + '</p>' : '');
  }
  if (!v) {
    h += '<p class="quiet">' + t('sel.nodata') + '</p>';
  } else {
    h += (c ? '<h4>' + S.sel.n + '</h4>' : '') + '<dl class="kv">'
      + '<dt>' + t('cut.label') + '</dt><dd>' + (distFb() ? t('cut.fbdist') : cutLong()) + '</dd>'
      + '<dt>' + t('sel.cells') + '</dt><dd>' + big(v[0] * HA()) + ' ' + t('unit.ha') + '</dd>'
      + '<dt>' + t('sel.chance') + '</dt><dd>' + t('f.about') + ' ' + in100(v[4] / v[0]) + '</dd>'
      + '<dt>' + javaAvgLabel() + '</dt><dd>' + in100(javaRate()) + '</dd>'
      + '<dt>' + t('sel.exp') + '</dt><dd>' + big(v[4] * HA()) + ' ' + t('unit.ha') + '</dd>'
      + seenRows(S.sel.k, level) + '</dl>';
  }
  if (!c && v) h += '<h4>' + t('why.h') + '</h4><p class="quiet">' + t('why.pick') + '</p>';
  const band = advBand(c, v);
  if (band !== null) {
    const a = t('adv')[band];
    h += '<div class="advice b' + band + '"><h4>' + t(seasonOver() ? 'adv.past' : 'adv.h') + '</h4><p>' + a[0] + ' ' + a[1] + '</p><p class="src">' + t('adv.src') + '</p></div>';
  }
  h += '<div class="btnrow">' + (c && window.TGReport ? '<button class="btn" id="jv-sel-report">' + t('box.report') + '</button>' : '')
    + (v ? '<button class="btn" id="jv-sel-open">' + t('sel.open') + '</button>' : '')
    + '<button class="btn" id="jv-share-wa">' + t('share.wa') + '</button><button class="btn" id="jv-share-print">' + t('share.print') + '</button></div>';
  el.innerHTML = h;
  const rb = $('sel-report');
  if (rb) rb.addEventListener('click', () => openReport(cellReportCtx(c)));
  el.querySelectorAll('.path button').forEach((x) => x.addEventListener('click', () => goDistrict(x.dataset.go)));
  const b = $('sel-open');
  if (b) b.addEventListener('click', () => { S.open.add(kabOf(S.sel.k)); S.prov = 'all'; host.showDistricts(); drawDistricts(kabOf(S.sel.k)); });
  $('share-wa').addEventListener('click', () => window.open('https://wa.me/?text=' + encodeURIComponent(shareText(v, c)), '_blank', 'noopener'));
  $('share-print').addEventListener('click', () => printCard(el));
}
/* A finished season's level is named with its date, so it does not read as advice for today. */
const levelHead = (cut) => (seasonOver() ? t('lvl.past').replace('{c}', cutWord(cut)).replace('{y}', S.year) : lt('levelHead', cut));
/* Which advice to show. A cell follows its level from TGLevel, so a cell called
   "Worth watching" (low chance but in the highest fifth of its region) gets the
   "ask about the plan" advice, the same as My field, not "normal routine". */
function advBand(c, v) {
  if (c && c.p <= 4) {
    const d = cellLevel(c);
    return d && d.key === 'watch' ? Math.max(c.p, 2) : c.p;
  }
  return v && v[0] ? bandOf(v[4] / v[0]) : null;
}
const bandOf = (x, cut) => { const e = chanceOf(cut).edges; let b = 0; while (b < e.length && x >= e[b]) b++; return b; };
/* The version row of a cell card: the cell's own version, which is 30 June
   where the 1 June file of its region is missing. */
function cellVer(c) {
  const cut = c.cut || cutShown(), fb = cut === '0630' && cutShown() === '0601';
  return '<dt>' + t('cut.label') + '</dt><dd>' + (fb ? t('cut.fbcell') : cutLong(cut)) + '</dd>';
}
/* About 3 km around a cell, for the full report. */
function cellReportCtx(c) {
  const dLat = 1.5 / 111.32, dLon = 1.5 / (111.32 * Math.cos(c.lat * Math.PI / 180));
  return { kind: 'area', bbox: [c.lon - dLon, c.lat - dLat, c.lon + dLon, c.lat + dLat], center: [c.lat, c.lon],
    name: t('rep.cell').replace('{ll}', c.lat.toFixed(4) + ', ' + c.lon.toFixed(4)) + (S.sel && S.sel.n ? ', ' + S.sel.n : ''),
    lang: lang(), cutoff: c.cut || cutShown(), year: S.year };
}
function shareText(v, c) {
  const kab = S.dist.kab[kabOf(S.sel.k)];
  const L = ['TailGuard, ' + S.sel.n + (S.sel.k.length > 5 && kab ? ', ' + kab[0] : ''), (c && c.cut ? cutLong(c.cut) : cutLong())];
  if (seasonOver()) L.push(seasonLine(c && c.cut));
  if (v) L.push(t('sel.chance') + ' ' + S.year + ', ' + t('f.about') + ' ' + in100(v[4] / v[0]) + ' (' + t('share.avg') + ' ' + in100(javaRate()) + ')',
    t('sel.exp') + ' ' + big(v[4] * HA()) + ' ' + t('unit.ha'));
  const d = c && cellLevel(c);
  if (c) L.push(t('cell.h') + ' ' + c.lat.toFixed(4) + ', ' + c.lon.toFixed(4) + ', ' + (d ? d.level + '. ' + d.summary : (c.p <= 4 ? t('leg.p')[c.p] : t('cell.nochance'))));
  const band = advBand(c, v);
  if (band !== null) L.push(t('adv')[band].join(' '));
  L.push(tc('share.src', c && c.cut) + ' ' + S.year + '. ' + shareUrl());
  return L.join('\n');
}
function printCard(el) {
  const w = window.open('', '_blank'); if (!w) return;
  w.document.write('<!doctype html><meta charset="utf-8"><title>TailGuard</title><style>body{font:14px/1.5 system-ui,sans-serif;max-width:640px;margin:24px auto;color:#111}'
    + 'dl{display:grid;grid-template-columns:45% 55%;gap:4px 12px}dt{color:#555}dd{margin:0}button{display:none}h4{margin:16px 0 6px}.src{color:#666;font-size:12px}</style>'
    + '<h2>TailGuard</h2><p>' + seasonLine(S.sel && S.sel.cell && S.sel.cell.cut) + '</p>' + el.innerHTML + '<p class="src">' + tc('share.src') + ' ' + S.year + '. ' + shareUrl() + '</p>');
  w.document.close(); w.focus(); w.print();
}

/* "Java average", with the version named when it is the 30 June figure
   standing in for a 1 June one. */
const javaAvgLabel = () => t('sel.java') + (distFb() ? ', ' + lower1(cutLong('0630')) : '');

/* The page address with the version shown, so a shared link opens the same map. */
function shareUrl() {
  const u = new URL(location.href.split('#')[0]);
  u.searchParams.set('cut', cutShown());
  return u.toString();
}

/* Stated chance over all scored cells of Java, for the season shown. */
function javaRate() {
  const Y = D().years[String(S.year)].kab; let n = 0, e = 0;
  Object.keys(Y).forEach((k) => { n += Y[k][0]; e += Y[k][4]; });
  return n ? e / n : null;
}
/* Shortfall seen in each season we have, as rows of a label and value list. */
function seenRows(code, level) {
  const DD = D();
  return Object.keys(DD.years).sort().map((y) => {
    const v = DD.years[y][level][code];
    return v ? '<dt>' + t('sel.seen') + ' ' + y + '</dt><dd>' + in100(v[2] / v[0]) + ' (' + big(v[2] * HA()) + ' ' + t('unit.ha') + ')</dd>' : '';
  }).join('');
}

/* Districts with the largest expected shortfall, for the season shown. */
function drawTop() {
  if (!S.dist || !$('top')) return;
  const Y = D().years[String(S.year)].kab;
  const rows = Object.keys(Y).sort((a, b) => Y[b][4] - Y[a][4]).slice(0, 8).map((k) => '<tr data-go="' + k + '"><td>'
    + nameOf(k) + '</td><td class="num">' + big(Y[k][4] * HA()) + '</td><td class="num">' + n100(Y[k][4] / Y[k][0]) + '</td></tr>');
  $('top').querySelector('tbody').innerHTML = rows.join('');
  $('top').querySelectorAll('tr[data-go]').forEach((tr) => tr.addEventListener('click', () => goDistrict(tr.dataset.go)));
}

/* The check behind the chance view: what was stated, and what was then seen. */
function drawHit() {
  if (!S.data || !S.data.chance || !$('hit')) return;
  const rel = relOf(), R = rel.chance.reliability[String(S.year)] || rel.chance.reliability.pooled;
  const fb = $('hit-fb');
  if (fb) { fb.hidden = !rel.fb; fb.textContent = t('cut.fbhit'); }
  const hn = $('hit-note');
  if (hn) { hn.hidden = rel.fb || cutShown() !== '0601'; hn.textContent = t('hit.0601'); }
  $('hit').querySelector('tbody').innerHTML = R.table.slice().reverse().map((r, i) => '<tr><td>' + t('leg.p')[4 - i] + '</td><td class="num">'
    + (r.observed === null ? '\u2013' : n100(r.observed) + ' ' + t('f.in100')) + '</td><td class="num">' + pct(r.n, R.n) + '</td></tr>').join('');
}

function drawCover() {
  if (!$('cover')) return;
  const kv = [
    ['sb.cells', big(S.data.n_map[String(S.year)]) + ' (' + S.year + ')'],
    ['sb.kab', S.dist ? Object.keys(D().years[String(S.year)].kab).length : '\u2013'],
    ['sb.tested', S.index.tested ? S.index.tested.length : 10],
    ...(hasLater() ? [['sb.later', S.data.later.cut['0601'].T + ' ' + t('sb.scoredof') + ' ' + S.data.later.tiles]] : []),
    ['sb.cellsize', '80 m'],
    ['sb.cut', cutWord()],
  ];
  $('cover').innerHTML = kv.map(([k, v]) => '<dt>' + t(k) + '</dt><dd>' + v + '</dd>').join('');
}

/* ----------------------------------------------------------------- find */
const fold = (x) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function initFind(input, list) {
  S.find = { input, list, hits: [], at: 0 };
  const F = S.find;
  const close = () => { list.hidden = true; F.hits = []; F.places = []; };
  /* On My field a result places the farmer's field there (desa/sawah.js)
     and stays on My field. Elsewhere a pilot village opens its Desa page,
     a place flies the map there and a district opens on the map. */
  const pick = (code) => {
    const h = F.hits.concat(F.places).find((x) => x.code === code);
    close(); input.value = ''; input.blur();
    if (!h) return;
    const v = h.village, link = v ? { href: desaUrl(v.kode), village: v.nama } : null;
    if (fieldActive()) {
      if (v) villagePoint(v).then((at) => { if (at && fieldActive()) Sawah.placeAt(at[0], at[1], { name: v.nama, link }); });
      else if (h.place) Sawah.placeAt(h.place.lat, h.place.lon, { name: h.place.name });
      else { const d = (code.length > 5 ? S.dist.kec : S.dist.kab)[code]; if (d) Sawah.placeAt(d[1], d[2], { name: d[0], area: code.length > 5 ? 'kec' : 'kab' }); }
      return;
    }
    if (v) { location.href = link.href; return; }
    if (h.place) goPlace(h.place); else goDistrict(code);
  };
  const draw = () => {
    const all = F.hits.concat(F.places);
    list.innerHTML = all.length
      ? all.map((h, i) => (h.place && (i === 0 || !all[i - 1].place) ? '<li class="sect">' + t('find.places') + '</li>' : '')
        + '<li role="option" data-go="' + h.code + '" aria-selected="' + (i === F.at) + '"><span>' + esc(h.name)
        + '</span><span class="kind">' + esc(h.parent || t('find.kab')) + '</span></li>').join('')
        + (F.busy ? '<li class="none">' + t('find.busy') + '</li>' : '')
      : '<li class="none">' + t(S.villagesBusy ? 'find.vbusy' : F.busy ? 'find.busy' : 'find.none') + '</li>';
    list.hidden = false;
  };
  F.places = [];
  /* Streets, villages and addresses come from OpenStreetMap through Photon
     (komoot), limited to Java. Asked only after a short pause in typing. */
  const geocode = (q) => {
    clearTimeout(F.timer);
    if (F.ctrl) F.ctrl.abort();
    F.places = []; F.busy = false;
    if (q.length < 3) return;
    F.busy = true;
    F.timer = setTimeout(async () => {
      F.ctrl = new AbortController();
      try {
        const r = await fetch('https://photon.komoot.io/api/?limit=6&bbox=105.0,-8.9,114.7,-5.8&q=' + encodeURIComponent(q), { signal: F.ctrl.signal });
        const j = await r.json();
        F.places = placeHits(j.features || []).map(withVillage);
      } catch (err) { if (err.name === 'AbortError') return; F.places = []; }
      F.busy = false;
      if (fold(input.value.trim()) === fold(q) && document.activeElement === input) draw();
    }, 350);
  };
  const search = () => {
    const q = fold(input.value.trim());
    if (!q || !S.dist) { close(); return; }
    const out = [];
    const scan = (table, parentOf) => Object.keys(table).forEach((code) => {
      const name = table[code][0], at = fold(name).indexOf(q);
      if (at >= 0) out.push({ code, name, parent: parentOf(code), rank: (at === 0 ? 0 : 2) + (parentOf(code) ? 1 : 0) });
    });
    scan(S.dist.kab, () => '');
    scan(S.dist.kec, (c) => (S.dist.kab[kabOf(c)] || [''])[0]);
    /* Villages: the pilot villages first (their Desa page has the most), then
       every other Java village (desa/data/villages). A match at the start of
       the name ranks with the districts, one inside the name after them. */
    const vs = [], words = q.split(/\s+/).filter(Boolean);
    (S.villages || []).forEach((v) => {
      /* Many villages share a name, so "Sukamaju Jonggol" also finds the
         one in kecamatan Jonggol (name, kecamatan and kabupaten words). */
      const at = v.f.indexOf(q);
      let rank = at < 0 ? -1 : (at === 0 ? 0 : 2) + (v.pilot ? 0 : 1);
      if (rank < 0 && words.length > 1) {
        v.g = v.g || fold(v.nama + ' ' + v.kec + ' ' + v.kab);
        if (words.every((w) => v.g.indexOf(w) >= 0)) rank = 4;
      }
      if (rank >= 0) vs.push({ code: 'desa' + v.kode, name: v.nama, parent: villageParent(v), rank, village: v, pilot: v.pilot });
    });
    vs.sort((a, b) => a.rank - b.rank || (a.name.length - b.name.length) || a.name.localeCompare(b.name));
    const ds = out.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    /* Up to 8 rows: districts and pilot villages by rank, then other villages,
       keeping room for at least three villages when there are that many. */
    const all = ds.concat(vs.slice(0, 8)).sort((a, b) => a.rank - b.rank || (b.pilot ? 1 : 0) - (a.pilot ? 1 : 0) || a.name.localeCompare(b.name));
    const room = Math.min(3, vs.length), keepD = Math.max(0, 8 - room);
    const pickD = all.filter((h) => !h.village).slice(0, keepD), pickV = all.filter((h) => h.village).slice(0, 8 - pickD.length);
    F.hits = pickD.concat(pickV).sort((a, b) => a.rank - b.rank || (b.pilot ? 1 : 0) - (a.pilot ? 1 : 0) || a.name.localeCompare(b.name));
    F.at = 0;
    geocode(input.value.trim());
    draw();
  };
  input.addEventListener('input', search);
  /* The village list arrives a moment after the first focus. A search typed
     before it arrived is run again so villages are not missed. */
  S.villagesRedo = () => { if (input.value.trim() && document.activeElement === input) search(); };
  input.addEventListener('focus', () => { loadVillages(() => { if (input.value.trim()) search(); }); search(); });
  input.addEventListener('blur', () => setTimeout(close, 150));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { input.value = ''; close(); input.blur(); return; }
    const all = F.hits.concat(F.places);
    if (!all.length) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      F.at = (F.at + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length;
      draw();
    } else if (e.key === 'Enter') {
      pick(all[F.at].code);
    }
  });
  list.addEventListener('mousedown', (e) => {
    const li = e.target.closest('li[data-go]');
    if (li) { e.preventDefault(); pick(li.dataset.go); }
  });
}

/* Villages for the search. The 32 pilot villages with a full Desa page
   (desa/data/wilayah.json, n > 0) are always there. Every other village of
   Java comes from desa/data/villages/index.json when it is published (built
   by tools/build_villages.py, contract D); each opens desa/#desa/<kode>.
   That index holds rows "d": [kode, nama, flags] (flags 2 = pilot village)
   with name tables "kec" (kode[:8]) and "kab" (kode[:5]); the position of a
   village is in its kabupaten file desa/data/villages/<kode[:5]>.json and is
   read only when My field needs it. Other shapes are read too: rows under
   "villages", "rows", "names" or "list" as objects or as arrays in the order
   of "fields", or one file per kabupaten named in "files". */
function loadVillages(done) {
  if (S.villages && !S.villagesBusy) { if (done) done(); return; }
  if (done) (S.villagesWait = S.villagesWait || []).push(done);
  if (S.villagesAsked) return;
  S.villagesAsked = true;
  const finish = () => { (S.villagesWait || []).forEach((f) => f()); S.villagesWait = []; };
  const pilot = fetch(ROOT() + 'desa/data/wilayah.json').then((r) => r.json())
    .then((w) => w.filter((v) => v.n > 0 && typeof v.lat === 'number').map((v) => normVillage(v, true)).filter(Boolean))
    .catch(() => []);
  pilot.then((list) => { addVillages(list); finish(); });
  javaVillages(pilot);
}
function addVillages(list) {
  const have = S.villageKodes || (S.villageKodes = new Set());
  S.villages = S.villages || [];
  list.forEach((v) => { if (!have.has(v.kode)) { have.add(v.kode); S.villages.push(v); } });
}
/* One village row in the shape the search uses: kode, nama, kec, kab, lat, lng. */
function normVillage(r, isPilot, fields, names) {
  if (Array.isArray(r)) {
    const f = fields || (r.length === 3 && typeof r[2] === 'number' ? ['kode', 'nama', 'flags'] : ['kode', 'nama', 'kec', 'kab', 'lat', 'lon']), o = {};
    f.forEach((k, i) => { o[k] = r[i]; });
    r = o;
  }
  if (!r || typeof r !== 'object') return null;
  const kode = String(r.kode || r.code || r.id || ''), nama = r.nama || r.name || r.desa;
  if (!/^\d{2}\.\d{2}\.\d{2}\.\d{4}$/.test(kode) || !nama) return null;
  /* Names as the rest of the map spells them (districts.json), else the index's own tables. */
  const nameOfCode = (x, L) => (S.dist && S.dist[L] && S.dist[L][x] ? S.dist[L][x][0] : names && names[L] && typeof names[L][x] === 'string' ? names[L][x] : '');
  let kec = r.kec || r.kecamatan || r.kec_nama || '', kab = r.kab || r.kabupaten || r.kab_nama || '';
  if (!kec || /^\d{2}\.\d{2}\.\d{2}$/.test(kec)) kec = nameOfCode(kode.slice(0, 8), 'kec') || kec;
  if (!kab || /^\d{2}\.\d{2}$/.test(kab)) kab = nameOfCode(kode.slice(0, 5), 'kab') || kab;
  const lat = typeof r.lat === 'number' ? r.lat : null, lng = typeof r.lon === 'number' ? r.lon : typeof r.lng === 'number' ? r.lng : null;
  const pilot = !!isPilot || r.pilot === true || (typeof r.flags === 'number' && (r.flags & 2) > 0);
  return { kode, nama: String(nama), kec: String(kec), kab: String(kab), lat, lng, bbox: Array.isArray(r.bbox) ? r.bbox : null, pilot, f: fold(String(nama)) };
}
/* Where a village is, for My field: its own point, read from its kabupaten
   file when the index has none, else the centre of its kecamatan. */
async function villagePoint(v) {
  if (typeof v.lat === 'number' && typeof v.lng === 'number') return [v.lat, v.lng];
  const kab = v.kode.slice(0, 5);
  S.villageKab = S.villageKab || {};
  try {
    if (!S.villageKab[kab]) S.villageKab[kab] = fetch(ROOT() + 'desa/data/villages/' + kab + '.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const j = await S.villageKab[kab];
    const rows = (j && (j.d || j.villages || j.rows)) || [];
    const hit = rows.map((r) => normVillage(r, false, j.fields)).find((x) => x && x.kode === v.kode);
    if (hit && typeof hit.lat === 'number' && typeof hit.lng === 'number') { v.lat = hit.lat; v.lng = hit.lng; v.bbox = v.bbox || hit.bbox; return [v.lat, v.lng]; }
  } catch (e) { /* the kecamatan centre below */ }
  const d = S.dist && S.dist.kec[v.kode.slice(0, 8)];
  return d ? [d[1], d[2]] : null;
}
const villageParent = (v) => [t('find.desa'), v.kec, v.kab.replace(/^Kabupaten /, '')].filter(Boolean).join(', ');
async function javaVillages(pilotReady) {
  /* Without the index (not built yet, or offline) the pilot villages stay the only ones. */
  let idx = null;
  S.villagesBusy = true;
  try {
    idx = await fetch(ROOT() + 'desa/data/villages/index.json').then((r) => (r.ok ? r.json() : null));
  } catch (e) { idx = null; }
  await pilotReady;
  if (!idx) { S.villagesBusy = false; if (S.villagesRedo) S.villagesRedo(); return; }
  const rowsOf = (j) => (Array.isArray(j) ? j : j && (j.d || j.villages || j.rows || j.names || j.list || j.desa)) || null;
  const flat = rowsOf(idx);
  if (flat) {
    const names = { kec: idx.kec, kab: idx.kab };
    addVillages(flat.map((r) => normVillage(r, false, idx.fields || idx.columns || idx.cols, names)).filter(Boolean));
  } else {
    const F = idx && idx.files;
    const files = !F ? [] : Array.isArray(F) ? F.map((x) => (typeof x === 'string' ? x : x.file || (x.kab || x.code) + '.json'))
      : Object.keys(F).map((k) => (typeof F[k] === 'string' ? F[k] : (F[k] && F[k].file) || k + '.json'));
    let at = 0;
    const one = async () => {
      while (at < files.length) {
        const f = files[at++];
        try {
          const j = await fetch(ROOT() + 'desa/data/villages/' + f).then((r) => r.json());
          addVillages((rowsOf(j) || []).map((r) => normVillage(r, false, j.fields || idx.fields)).filter(Boolean));
          if (S.villagesRedo) S.villagesRedo();
        } catch (e) { /* one kabupaten less in the search */ }
      }
    };
    await Promise.all([one(), one(), one(), one()]);
  }
  S.villagesBusy = false;
  if (S.villagesRedo) S.villagesRedo();
}
const ROOT = () => BASE.replace(/java\/$/, '');
const desaUrl = (kode) => ROOT() + 'desa/#desa/' + kode;
/* A street search result named like a village and inside its outline is
   that village. */
function withVillage(h) {
  const p = h.place, n = fold(h.name);
  const v = (S.villages || []).find((x) => x.f === n && x.bbox && p.lon >= x.bbox[0] - 0.01 && p.lon <= x.bbox[2] + 0.01 && p.lat >= x.bbox[1] - 0.01 && p.lat <= x.bbox[3] + 0.01);
  if (v) { h.village = v; h.parent = villageParent(v); }
  return h;
}
function fieldActive() {
  const p = document.getElementById('panel-jfield');
  return !!(p && p.getAttribute('data-active') === 'true' && window.Sawah && window.Sawah.placeAt);
}

const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/* Photon features to search rows. The second line is the street's town and
   district, so two streets with one name can be told apart. */
function placeHits(fs) {
  const seen = new Set();
  return fs.map((f, i) => {
    const p = f.properties || {}, c = f.geometry && f.geometry.coordinates;
    if (!c) return null;
    const name = [p.name || p.street, p.housenumber].filter(Boolean).join(' ') || p.city || '';
    const parent = [p.name && p.street && p.street !== p.name ? p.street : '', p.district || p.locality, p.city || p.county, p.state].filter(Boolean)
      .filter((x, j, a) => a.indexOf(x) === j && x !== name).slice(0, 3).join(', ');
    const key = name + '|' + parent;
    if (!name || seen.has(key)) return null;
    seen.add(key);
    const zoom = /^(house|street)$/.test(p.type) || p.osm_key === 'highway' || p.housenumber ? 16 : /^(city|county|state|district)$/.test(p.type) ? 12 : 14.5;
    return { code: 'place' + i, name, parent, place: { lon: c[0], lat: c[1], zoom, name, extent: p.extent } };
  }).filter(Boolean);
}

/* Fly to a searched place, pin it, then select the nearest scored cell. */
function goPlace(pl) {
  host.showMap();
  if (!S.map) return;
  if (!S.pin) {
    const el = document.createElement('div'); el.className = 'jv-pin'; el.setAttribute('aria-hidden', 'true');
    S.pin = new maplibregl.Marker({ element: el, anchor: 'bottom' });
  }
  S.pin.setLngLat([pl.lon, pl.lat]).addTo(S.map);
  const e = pl.extent;
  if (e && pl.zoom < 16 && Math.abs(e[2] - e[0]) < 0.6) S.map.fitBounds([[e[0], e[3]], [e[2], e[1]]], { padding: 40, maxZoom: 15, duration: 900 });
  else S.map.flyTo({ center: [pl.lon, pl.lat], zoom: pl.zoom, duration: 900 });
  /* The dots for the new view load after the move, so try a few times. */
  const tryPick = (n) => {
    const ok = selectAt(S.map.project([pl.lon, pl.lat]), 40);
    if (ok && !(S.sel && S.sel.cell) && n < 4) setTimeout(() => tryPick(n + 1), 700);
    else if (!ok) mapHint(t('find.outside'), false, 4000);
  };
  S.map.once('moveend', () => setTimeout(() => tryPick(0), 400));
}

const SORTS = {
  cells: (v) => v[0], chance: (v) => (v[0] ? v[4] / v[0] : 0), exp: (v) => v[4], short: (v) => v[2], seen: (v) => (v[0] ? v[2] / v[0] : 0),
};

function drawDistricts(scrollTo) {
  if (!S.dist) return;
  const Y = D().years[String(S.year)];
  const key = SORTS[S.sort];
  const cellsOf = (v, cls, code, name, sub) => '<tr class="' + cls + '" data-k="' + code + '"><td>' + name + '</td>'
    + '<td class="num">' + big(v[0] * HA()) + '</td><td class="num">' + n100(v[4] / v[0]) + '</td><td class="num">' + big(v[4] * HA()) + '</td>'
    + '<td class="num">' + big(v[2] * HA()) + '</td><td class="num">' + n100(v[2] / v[0]) + '</td>'
    + '<td class="num"><button class="btn go" data-go="' + code + '">' + t('dist.map') + '</button></td></tr>' + (sub || '');
  const kabs = Object.keys(Y.kab).filter((k) => S.prov === 'all' || k.startsWith(S.prov)).sort((a, b) => key(Y.kab[b]) - key(Y.kab[a]));
  const tot = [0, 0, 0, 0, 0];
  const rows = kabs.map((k) => {
    Y.kab[k].forEach((x, i) => { tot[i] += x; });
    let sub = '';
    const kecs = Object.keys(Y.kec).filter((c) => c.startsWith(k + '.'));
    if (S.open.has(k)) {
      sub = kecs.sort((a, b) => key(Y.kec[b]) - key(Y.kec[a])).map((c) => cellsOf(Y.kec[c], 'kec', c, nameOf(c))).join('');
    }
    const name = '<span class="tw">' + (S.open.has(k) ? '\u2212' : '+') + '</span>' + nameOf(k)
      + '<span class="sub">' + (kecs.length ? kecs.length + ' ' + t(kecs.length === 1 ? 'dist.sub1' : 'dist.sub') : t('dist.sub0')) + '</span>';
    return cellsOf(Y.kab[k], 'kab', k, name, sub);
  });
  rows.push('<tr class="mean"><td>' + t('prov.' + S.prov) + '</td><td class="num">' + big(tot[0] * HA()) + '</td><td class="num">'
    + (tot[0] ? n100(tot[4] / tot[0]) : '\u2013') + '</td><td class="num">' + big(tot[4] * HA()) + '</td><td class="num">' + big(tot[2] * HA())
    + '</td><td class="num">' + (tot[0] ? n100(tot[2] / tot[0]) : '\u2013') + '</td><td></td></tr>');
  $('dist-acc').textContent = distAccText();
  const table = $('dist-table');
  table.querySelector('tbody').innerHTML = rows.join('');
  table.querySelectorAll('th[data-sort]').forEach((th) => th.setAttribute('aria-sort', th.dataset.sort === S.sort ? 'descending' : 'none'));
  table.querySelectorAll('tr.kab').forEach((tr) => tr.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    const k = tr.dataset.k;
    if (S.open.has(k)) S.open.delete(k); else S.open.add(k);
    drawDistricts();
  }));
  table.querySelectorAll('button.go').forEach((b) => b.addEventListener('click', () => goDistrict(b.dataset.go)));
  ['2023', '2026'].forEach((y) => $('dyear-' + y).setAttribute('aria-pressed', String(String(S.year) === y)));
  document.querySelectorAll('#jv-prov button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.prov === S.prov)));
  if (scrollTo) {
    const tr = table.querySelector('tr.kab[data-k="' + scrollTo + '"]');
    if (tr) tr.scrollIntoView({ block: 'start' });
  }
}

/* How far the expected shortfall of a district was from the shortfall seen,
   counted over all districts of Java with at least 1,000 ha scored. */
function distAccText() {
  const K = D().years[String(S.year)].kab;
  const v = Object.keys(K).map((k) => K[k]).filter((x) => x[0] * HA() >= 1000);
  const off = (x, f) => x[4] > f * x[2] || x[2] > f * x[4];
  return t('dist.acc').replace('{v}', t('cut.s.' + (distFb() ? '0630' : cutShown()))).replace('{y}', S.year).replace('{n}', v.length)
    .replace('{a}', v.filter((x) => off(x, 2)).length).replace('{b}', v.filter((x) => off(x, 5)).length);
}

function goDistrict(code) {
  const isKec = code.length > 5;
  const d = (isKec ? S.dist.kec : S.dist.kab)[code];
  host.showMap();
  S.sel = { k: code, n: d[0] }; drawSel(); markSel();
  if (S.map) S.map.flyTo({ center: [d[2], d[1]], zoom: isKec ? 11.2 : 9.6, duration: 900 });
}

function markSel() {
  const k = S.sel ? S.sel.k : '';
  if (S.map && S.map.getLayer('kec-sel')) S.map.setFilter('kec-sel', ['==', ['get', 'k'], k.length > 5 ? k : '']);
  if (S.map && S.map.getLayer('kab-sel')) S.map.setFilter('kab-sel', ['==', ['get', 'k'], k.length === 5 ? k : '']);
}

async function loadAdmin() {
  const [kab, kec] = await Promise.all(['kab', 'kec'].map((l) => fetch(BASE + 'data/admin/' + l + '.geojson').then((r) => r.json())));
  if (!S.map.style || !S.map.style._loaded) await new Promise((r) => S.map.once('style.load', r));
  S.map.addSource('kab', { type: 'geojson', data: kab });
  S.map.addSource('kec', { type: 'geojson', data: kec });
  S.map.addLayer({ id: 'kec-fill', type: 'fill', source: 'kec', paint: { 'fill-color': '#000', 'fill-opacity': 0.001 } }, 'dots-overview');
  S.map.addLayer({ id: 'kec-line', type: 'line', source: 'kec', minzoom: 9.5, paint: { 'line-color': 'rgba(255,255,255,0.28)', 'line-width': 0.6 } }, 'home-line');
  S.map.addLayer({ id: 'kab-line', type: 'line', source: 'kab', paint: { 'line-color': 'rgba(255,255,255,0.55)', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 10, 1.2] } }, 'home-line');
  S.map.addLayer({ id: 'kec-sel', type: 'line', source: 'kec', filter: ['==', ['get', 'k'], ''], paint: { 'line-color': '#ffffff', 'line-width': 2 } });
  S.map.addLayer({ id: 'kab-sel', type: 'line', source: 'kab', filter: ['==', ['get', 'k'], ''], paint: { 'line-color': '#ffffff', 'line-width': 2.2 } });
  S.map.on('click', (e) => {
    if (S.tool || (S.skipClick && Date.now() - S.skipClick < 400)) return;
    selectAt(e.point, 7);
  });
  markSel();
}

/* Select the subdistrict under a screen point and the nearest dot within pad
   pixels. Used by a click and after a street search lands. */
function selectAt(point, pad) {
  const e = { point };
  {
    const f = S.map.queryRenderedFeatures(e.point, { layers: ['kec-fill'] })[0];
    if (!f) return false;
    const box = [[e.point.x - pad, e.point.y - pad], [e.point.x + pad, e.point.y + pad]];
    const layers = S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-')).map((l) => l.id);
    let cell = null, best = 1e9;
    S.map.queryRenderedFeatures(box, { layers }).forEach((d) => {
      const pt = S.map.project(d.geometry.coordinates), dd = (pt.x - e.point.x) ** 2 + (pt.y - e.point.y) ** 2;
      if (dd < best) { best = dd; cell = d; }
    });
    S.sel = { k: f.properties.k, n: f.properties.n,
      cell: cell ? { lon: cell.geometry.coordinates[0], lat: cell.geometry.coordinates[1], p: cell.properties.p, q: cell.properties.q, s: cell.properties.s,
        key: S.index.files[cell.layer.id.slice(5)] ? cell.layer.id.slice(5) : null } : null };
    if (S.sel.cell) S.sel.cell.cut = S.sel.cell.key ? cutOfKey(S.sel.cell.key) : (S.fbWide ? '0630' : cutShown());
    if (S.sel.cell && S.sel.cell.key) cellWhy(S.sel.cell);
    drawSel(); markSel();
    /* On phones the first view shows 2 km squares, not cells. A tap on a square
       zooms in there and, once the 80 m cells have arrived, opens the card of
       the cell nearest the tap. */
    if (!cell && S.map.getLayer('light-dots') && S.map.queryRenderedFeatures(box, { layers: ['light-dots'] }).length) zoomToCells(S.map.unproject(e.point));
    if (window.innerWidth < 900) $('sel').previousElementSibling.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  return true;
}

function zoomToCells(ll) {
  const token = (S.zoomTok = (S.zoomTok || 0) + 1);
  mapHint(t('light.zoom'), false, 2500);
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  S.map.easeTo({ center: ll, zoom: Math.max(S.map.getZoom(), 11.5), duration: still ? 0 : 600 });
  const t0 = Date.now();
  const look = () => {
    if (token !== S.zoomTok) return;               // a newer tap took over
    const p = S.map.project(ll);
    const layers = S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-') && l.id !== 'dots-overview').map((l) => l.id);
    /* About 40 px is one 2 km square at this zoom: the nearest cell inside the tapped square. */
    const near = layers.length && S.map.queryRenderedFeatures([[p.x - 40, p.y - 40], [p.x + 40, p.y + 40]], { layers }).length;
    if (near && !S.map.isMoving()) { selectAt(p, 40); return; }
    if (Date.now() - t0 < 15000) setTimeout(look, 300);
  };
  setTimeout(look, still ? 300 : 700);
}

/* ---------------------------------------------------------- place names
   Province names when zoomed out, kabupaten names from zoom 7.3, kecamatan
   names from zoom 10.2. A name is skipped where it would overlap one already
   placed; districts with more scored rice land are placed first. */
const PROV_AT = { 36: [106.12, -6.52], 31: [106.83, -6.18], 32: [107.55, -7.05], 33: [110.1, -7.3], 34: [110.43, -7.93], 35: [112.55, -7.8] };

function placeNames() {
  if (!S.map || !S.dist) return;
  const z = S.map.getZoom(), b = S.map.getBounds(), Y = S.dist.years[String(S.year)];
  const inView = (d) => d[2] >= b.getWest() && d[2] <= b.getEast() && d[1] >= b.getSouth() && d[1] <= b.getNorth();
  const want = [];
  if (z < 7.3) {
    Object.keys(PROV_AT).forEach((p) => want.push({ id: 'p' + p, cls: 'prov', name: t('prov.' + p), at: PROV_AT[p], w: 1e9 }));
  } else {
    Object.keys(S.dist.kab).forEach((k) => {
      const d = S.dist.kab[k];
      if (inView(d)) want.push({ id: k, cls: 'kab', name: d[0], at: [d[2], d[1]], w: 1e7 + (Y.kab[k] ? Y.kab[k][0] : 0), go: k });
    });
    if (z >= 10.2) {
      Object.keys(S.dist.kec).forEach((k) => {
        const d = S.dist.kec[k];
        if (inView(d)) want.push({ id: k, cls: 'kec', name: d[0], at: [d[2], d[1]], w: Y.kec[k] ? Y.kec[k][0] : 0, go: k });
      });
    }
  }
  want.sort((a, c) => c.w - a.w);
  const boxes = [], keep = new Map();
  want.forEach((n) => {
    if (keep.size >= 140) return;
    const p = S.map.project(n.at), wpx = n.name.length * (n.cls === 'kec' ? 6.4 : n.cls === 'kab' ? 7.4 : 9) + 10, h = 18;
    const box = [p.x - wpx / 2, p.y - h / 2, p.x + wpx / 2, p.y + h / 2];
    if (boxes.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) return;
    boxes.push(box); keep.set(n.id, n);
  });
  S.names = S.names || new Map();
  S.names.forEach((m, id) => { if (!keep.has(id)) { m.remove(); S.names.delete(id); } });
  keep.forEach((n, id) => {
    const had = S.names.get(id);
    if (had) { had.getElement().textContent = n.name; return; }
    const el = document.createElement('div');
    el.className = 'place ' + n.cls; el.textContent = n.name;
    if (n.go) el.addEventListener('click', (e) => { e.stopPropagation(); goDistrict(n.go); });
    S.names.set(id, new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat(n.at).addTo(S.map));
  });
}

function drawLead() {
  const d = S.data.lead, W = 392, H = 210, m = { l: 30, r: 24, t: 22, b: 26 };
  const x = (i) => m.l + (i * (W - m.l - m.r)) / (d.length - 1);
  const y = (v) => m.t + ((1.0 - v) * (H - m.t - m.b)) / 0.5;
  const cm = isLight() ? '#257de0' : '#338ced';
  const cr = css('--faint'), grid = css('--line');
  const lab = lang() === 'id' ? CUT_LABEL_ID : CUT_LABEL;
  const first = d.findIndex((p) => p.nowcast);
  const xs = (x(first - 1) + x(first)) / 2;
  let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + t('side.lead') + '">';
  s += '<rect x="' + xs + '" y="' + m.t + '" width="' + (W - m.r - xs) + '" height="' + (H - m.t - m.b) + '" fill="' + css('--sunk') + '"/>';
  [0.5, 0.6, 0.7, 0.8, 0.9, 1.0].forEach((v) => {
    s += '<line x1="' + m.l + '" x2="' + (W - m.r) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + grid + '"/>';
    s += '<text x="' + (m.l - 5) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + num(v, 1) + '</text>';
  });
  d.forEach((p, i) => {
    if (i % 2 === 0) s += '<text x="' + x(i) + '" y="' + (H - m.b + 15) + '" text-anchor="middle">' + lab[p.cut] + '</text>';
  });
  const band = d.map((p, i) => x(i) + ',' + y(p.ub)).concat(d.map((p, i) => x(i) + ',' + y(p.lb)).reverse()).join(' ');
  s += '<polygon points="' + band + '" fill="' + cm + '" opacity="0.14"/>';
  s += '<polyline points="' + d.map((p, i) => x(i) + ',' + y(p.r)).join(' ') + '" fill="none" stroke="' + cr + '" stroke-width="1.5" stroke-dasharray="5 4"/>';
  s += '<polyline points="' + d.map((p, i) => x(i) + ',' + y(p.m)).join(' ') + '" fill="none" stroke="' + cm + '" stroke-width="2"/>';
  d.forEach((p, i) => {
    s += '<circle cx="' + x(i) + '" cy="' + y(p.r) + '" r="2.5" fill="' + css('--panel') + '" stroke="' + cr + '" stroke-width="1.5"/>';
    s += '<circle cx="' + x(i) + '" cy="' + y(p.m) + '" r="3.5" fill="' + cm + '"><title>' + lab[p.cut] + ', ' + num(p.m, 3) + ' / ' + num(p.r, 3) + '</title></circle>';
  });
  s += '<text class="val" x="' + (x(0) + 7) + '" y="' + (y(d[0].m) - 8) + '">' + num(d[0].m) + '</text>';
  s += '<text x="' + (x(0) + 7) + '" y="' + (y(d[0].r) + 16) + '">' + num(d[0].r) + '</text>';
  s += '<text x="' + (m.l + xs) / 2 + '" y="' + (H - m.b - 7) + '" text-anchor="middle">' + t('lead.fc') + '</text>';
  s += '<text x="' + (xs + W - m.r) / 2 + '" y="' + (H - m.b - 7) + '" text-anchor="middle">' + t('lead.nc') + '</text>';
  s += '<circle cx="' + (m.l + 5) + '" cy="9" r="3.5" fill="' + cm + '"/><text x="' + (m.l + 14) + '" y="13">' + t('lead.model') + '</text>';
  s += '<line x1="' + (m.l + 66) + '" x2="' + (m.l + 84) + '" y1="9" y2="9" stroke="' + cr + '" stroke-width="1.5" stroke-dasharray="5 4"/><text x="' + (m.l + 90) + '" y="13">' + t('lead.rule') + '</text>';
  s += '</svg>';
  $('lead-chart').innerHTML = s;
}

/* ------------------------------------------------------------------ map */
const ROADS = { type: 'raster', tileSize: 256, maxzoom: 18, attribution: 'Esri, HERE, Garmin, OpenStreetMap contributors',
  tiles: [ESRI + 'Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}'] };

function baseSource(key) {
  const b = BASEMAPS[key];
  return b.tiles ? { type: 'raster', tileSize: 256, tiles: b.tiles, maxzoom: b.maxzoom, attribution: b.attribution } : null;
}

function dotPaint() {
  const key = S.mode === 'chance' ? 'p' : 'q';
  const f = S.mode === 'outcome'
    ? ['case', ['==', ['get', 's'], 1], 1.4, 0.8]
    : ['match', ['get', key], 0, SIZE[0], 1, SIZE[1], 2, SIZE[2], 3, SIZE[3], 4, SIZE[4], SIZE[0]];
  const color = S.mode === 'outcome'
    ? ['case', ['==', ['get', 's'], 1], RISK[4], RISK[1]]
    : ['match', ['get', key], 0, RISK[0], 1, RISK[1], 2, RISK[2], 3, RISK[3], 4, RISK[4], GREY];
  return {
    'circle-radius': ['interpolate', ['exponential', 1.6], ['zoom'],
      6, 1.1, 8.5, 1.5, 10.5, 2.0, 12, ['*', 3.4, f], 15, ['*', 9, f]],
    'circle-color': color,
    'circle-opacity': S.mode !== 'outcome' ? 0.92 : ['case', ['==', ['get', 's'], 1], 0.95, 0.6],
    'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 10, 0, 12, 0.6],
    'circle-stroke-color': '#0b0d10',
  };
}
/* Shortfall cells are drawn last in the outcome view so the rare class stays
   visible. The chance and rank views keep file order, so that no class looks
   more common on the map than it is. */
const sortKey = () => (S.mode === 'outcome' ? ['get', 's'] : 0);

function addDotLayer(id, source) {
  S.map.addLayer({ id, type: 'circle', source, layout: { 'circle-sort-key': sortKey() }, paint: dotPaint() }, 'home-line');
}

function restyleDots() {
  const p = dotPaint();
  S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-')).forEach((l) => {
    Object.keys(p).forEach((k) => S.map.setPaintProperty(l.id, k, p[k]));
    S.map.setLayoutProperty(l.id, 'circle-sort-key', sortKey());
  });
  if (S.map.getLayer('light-dots')) {
    const q = lightPaint();
    Object.keys(q).forEach((k) => S.map.setPaintProperty('light-dots', k, q[k]));
  }
}

/* The light overview on phones: one dot per square of about 2 km, coloured
   like a cell (tools/build_overview.py). The squares are not cells, so they
   are not clickable as cells and the card never describes one. */
function lightPaint() {
  const p = dotPaint(), key = S.mode === 'chance' ? 'p' : 'q';
  const f = S.mode === 'outcome' ? ['case', ['==', ['get', 's'], 1], 1.3, 0.8]
    : ['match', ['get', key], 0, SIZE[0], 1, SIZE[1], 2, SIZE[2], 3, SIZE[3], 4, SIZE[4], SIZE[0]];
  p['circle-radius'] = ['interpolate', ['exponential', 2], ['zoom'], 5, ['*', 1.1, f], 8, ['*', 3.2, f], 11, ['*', 14, f]];
  p['circle-stroke-width'] = 0;
  return p;
}

/* Fetch a file as bytes and report progress in whole percent, where the
   server sends its length. */
async function fetchBuf(url, onPct) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url);
  const len = Number(r.headers.get('content-length')) || 0;
  if (!len || !r.body || !onPct) return r.arrayBuffer();
  const reader = r.body.getReader(), parts = [];
  let got = 0, last = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    const pc = Math.min(99, Math.floor((100 * got) / len));
    if (pc !== last) { last = pc; onPct(pc); }
  }
  const out = new Uint8Array(got); let o = 0;
  parts.forEach((p) => { out.set(p, o); o += p.length; });
  return out.buffer;
}
const pctNote = (pc) => showNote(t('note.loading') + (pc < 99 ? ' ' + pc + '%' : ''), pc);

/* Progress line while full cell files load, e.g. "Loading cells 2 of 3". */
function progStart() { S.prog.n += 1; progShow(); return S.prog; }
function progDone(p) {
  if (p !== S.prog) return;     // a count from before a season change
  S.prog.d += 1;
  if (S.prog.d >= S.prog.n) { S.prog = { n: 0, d: 0 }; showNote(null); } else progShow();
}
function progShow() {
  showNote(t('note.loading') + ' ' + Math.min(S.prog.d + 1, S.prog.n) + ' ' + t('note.of') + ' ' + S.prog.n,
    Math.round((100 * S.prog.d) / Math.max(1, S.prog.n)));
}

/* The phone squares of one season in a version. The 1 June squares are read
   from overview.json as years["2026_0601"] (or years_0601["2026"]). */
function lightEntry(M, year, cut) {
  if (cut !== '0601') return M.years[String(year)] || null;
  return (M.years && M.years[year + '_0601']) || (M.years_0601 && M.years_0601[year]) || (M.cutoffs && M.cutoffs['0601'] && M.cutoffs['0601'][year]) || null;
}
/* Phones: the squares of about 2 km for the version shown. Without 1 June
   squares the 30 June squares are drawn and the note over the map says so. */
async function loadLight(year) {
  if (!S.lightMeta) S.lightMeta = await (await fetch(BASE + 'data/overview.json')).json();
  /* The 1 June squares are listed in their own file, overview_0601.json. */
  if (cutShown() === '0601' && !S.lightMeta.years_0601 && !S.lightMeta.asked0601) {
    S.lightMeta.asked0601 = true;
    try {
      const m1 = await (await fetch(BASE + 'data/overview_0601.json')).json();
      if (m1 && m1.years) S.lightMeta.years_0601 = m1.years;
    } catch (e) { /* the 30 June squares are drawn, with the note */ }
  }
  const M = S.lightMeta, want = cutShown();
  let y = lightEntry(M, year, want), cut = want;
  if (!y && want === '0601') { y = lightEntry(M, year, '0630'); cut = '0630'; }
  S.fbWide = want !== cut;
  const ck = year + '_' + cut;
  if (S.light[ck]) return S.light[ck];
  if (!y) return { type: 'FeatureCollection', features: [] };
  const buf = await fetchBuf(BASE + 'data/' + y.file, pctNote), n = y.n;
  const la = new Uint16Array(buf, 0, n), lo = new Uint16Array(buf, 2 * n, n);
  const co = new Uint8Array(buf, 4 * n, n), rg = new Uint8Array(buf, 5 * n, n);
  const lat = new Float64Array(n), lon = new Float64Array(n), half = M.step / 2;
  for (let i = 0; i < n; i++) { lat[i] = M.lat0 + la[i] * M.step + half; lon[i] = M.lon0 + lo[i] * M.step + half; }
  S.light[ck] = featuresFrom(lat, lon, co, rg);
  return S.light[ck];
}

function featuresFrom(lat, lon, code, region) {
  const out = new Array(code.length);
  for (let i = 0; i < code.length; i++) {
    out[i] = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [lon[i], lat[i]] },
      properties: { q: code[i] & 7, s: (code[i] >> 3) & 1, p: (code[i] >> 4) & 7, r: region ? region[i] : 0 },
    };
  }
  return { type: 'FeatureCollection', features: out };
}

/* The wide-view sample of one season in a version. The 1 June sample is
   cells/overview_<YEAR>_0601.bin, its size in index.json as overview["2026_0601"]
   (or overview_0601["2026"]). Without it the 30 June sample is drawn and the
   note over the map says so. */
function overviewN(year, cut) {
  const O = S.index.overview || {};
  if (cut !== '0601') return O[String(year)] || 0;
  return O[year + '_0601'] || (S.index.overview_0601 && S.index.overview_0601[year]) || 0;
}
async function loadOverview(year) {
  const want = cutShown();
  let cut = want, n = overviewN(year, want);
  if (!n && want === '0601') { cut = '0630'; n = overviewN(year, '0630'); }
  S.fbWide = want !== cut;
  const ck = year + '_' + cut;
  if (S.overview[ck]) return S.overview[ck];
  const buf = await fetchBuf(BASE + 'data/cells/overview_' + year + (cut === '0601' ? '_0601' : '') + '.bin', pctNote);
  const la = new Int32Array(buf, 0, n), lo = new Int32Array(buf, 4 * n, n);
  const co = new Uint8Array(buf, 8 * n, n), rg = new Uint8Array(buf, 9 * n, n);
  const lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0; i < n; i++) { lat[i] = la[i] / 1e5; lon[i] = lo[i] / 1e5; }
  S.overview[ck] = featuresFrom(lat, lon, co, rg);
  return S.overview[ck];
}

/* Every cell of one region and season, in the version shown. Where the 1 June
   file of the region is missing its 30 June file is drawn (S.fbTiles). */
async function loadDetail(tile, year) {
  const fk = fileKey(tile, year);
  if (!fk) { S.detail[tile + '_' + year] = 'none'; return; }
  const key = fk.key, gen = S.gen;
  if (fk.fb) S.fbTiles.add(tile);
  if (S.detail[key]) return;
  const meta = S.index.files[key];
  S.detail[key] = 'loading';
  const prog = progStart();
  let buf;
  try { buf = await (await fetch(BASE + 'data/cells/' + key + '.bin')).arrayBuffer(); } catch (e) { progDone(prog); throw e; }
  const n = meta.n, step = S.index.step;
  const la = new Uint16Array(buf, 0, n), lo = new Uint16Array(buf, 2 * n, n), co = new Uint8Array(buf, 4 * n, n);
  const lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0; i < n; i++) { lat[i] = meta.lat0 + la[i] * step; lon[i] = meta.lon0 + lo[i] * step; }
  if (gen !== S.gen || year !== S.year || S.detail[key] !== 'loading') { if (gen === S.gen && S.detail[key] === 'loading') delete S.detail[key]; progDone(prog); return; }
  S.map.addSource('cells-' + key, { type: 'geojson', data: featuresFrom(lat, lon, co, null) });
  addDotLayer('dots-' + key, 'cells-' + key);
  /* Keep the sample on screen until the full set has been drawn. */
  const done = () => {
    if (S.detail[key] !== 'loading' || !S.map.getSource('cells-' + key) || !S.map.isSourceLoaded('cells-' + key)) return;
    S.map.off('sourcedata', done); S.map.off('idle', done);
    S.detail[key] = 'ready';
    hideLoaded();
    progDone(prog);
  };
  S.map.on('sourcedata', done);
  S.map.on('idle', done);
}

/* ------------------------------------------------------------ select area
   Drag a box on the map and count the scored rice cells inside it. The cell
   files of the tiles the box touches are read for every season, so the card
   can show the stated chance next to what was seen. */
const AREA_MAX_FILES = 10;

async function rawCells(key) {
  if (S.raw[key]) return S.raw[key];
  const meta = S.index.files[key];
  const buf = await (await fetch(BASE + 'data/cells/' + key + '.bin')).arrayBuffer();
  const n = meta.n;
  S.raw[key] = { meta, la: new Uint16Array(buf, 0, n), lo: new Uint16Array(buf, 2 * n, n), co: new Uint8Array(buf, 4 * n, n) };
  return S.raw[key];
}

/* The "why" file of one region and season: three bytes per cell, in the
   order of the cell file (tools/build_why.py). */
async function rawWhy(key) {
  if (S.why[key]) return S.why[key];
  if (!S.whyMeta) S.whyMeta = await (await fetch(BASE + 'data/cells/why.json')).json();
  /* The 1 June reasons are listed in their own file, cells/why_0601.json. */
  if (/_0601$/.test(key) && !S.whyMeta.files[key] && !S.whyMeta.has0601) {
    S.whyMeta.has0601 = true;
    try {
      const w1 = await (await fetch(BASE + 'data/cells/why_0601.json')).json();
      Object.assign(S.whyMeta.files, w1.files || {});
    } catch (e) { /* no 1 June reasons, the card says so */ }
  }
  const n = S.index.files[key].n;
  if (!S.whyMeta.files[key]) throw new Error('no why file');
  const buf = await (await fetch(BASE + 'data/cells/' + key + '.why')).arrayBuffer();
  S.why[key] = { g: new Uint8Array(buf, 0, n), nd: new Uint8Array(buf, n, n), lw: new Uint8Array(buf, 2 * n, n), typ: S.whyMeta.files[key] };
  return S.why[key];
}

async function cellWhy(c) {
  try {
    const raw = await rawCells(c.key), w = await rawWhy(c.key), m = raw.meta, step = S.index.step;
    const i0 = Math.round((c.lat - m.lat0) / step), j0 = Math.round((c.lon - m.lon0) / step);
    let at = -1;
    for (let i = 0; i < m.n; i++) if (raw.la[i] === i0 && raw.lo[i] === j0) { at = i; break; }
    if (at < 0) c.why = 'none';
    else if (window.TGLevel) c.why = TGLevel.decodeWhy(w.g[at], w.nd[at], w.lw[at], w.typ);
    else c.why = w.g[at] === 63 ? 'none' : { up: w.g[at] & 7, dn: (w.g[at] >> 3) & 7, nd: w.nd[at], lw: w.lw[at], typ: w.typ };
  } catch (e) { c.why = 'none'; }
  if (S.sel && S.sel.cell === c) drawSel();
}

/* The shared description of a selected cell, or null without js/level.js. */
function cellLevel(c) {
  if (!window.TGLevel || !c) return null;
  const cut = c.cut || cutShown(), ch = S.index && chanceOf(cut);
  const d = TGLevel.describe({ band: c.p, q: c.q, why: c.why }, lang(), { mean: ch && ch.mean, cutoff: cut });
  d.cutoff = cut;
  return d;
}

function whyHtml(w, d, cut) {
  if (!w) return '<p class="quiet">' + t('why.wait') + '</p>';
  if (d) {
    const L = lang(), R = d.reasons, tt = (k) => TGLevel.t(k, L, d.cutoff);
    if (!R.has) return '<h4>' + tt('whyHead') + '</h4><p class="quiet">' + tt('whyNone') + '</p>';
    const one = (r) => (r ? r.label + '<br><span class="hint">' + r.hint + '</span>' : tt('nothing'));
    const val = (v, typ) => (v == null ? tt('noimg') : TGLevel.two(v, L) + ' (' + tt('typical') + ' ' + TGLevel.two(typ, L) + ')');
    return '<h4>' + tt('whyHead') + '</h4><dl class="kv">'
      + '<dt>' + tt('raised') + '</dt><dd>' + one(R.up) + '</dd>'
      + '<dt>' + tt('lowered') + '</dt><dd>' + one(R.dn) + '</dd>'
      + '<dt>' + tt('green') + '</dt><dd>' + val(R.ndvi, R.typNdvi) + '</dd>'
      + '<dt>' + tt('wet') + '</dt><dd>' + val(R.lswi, R.typLswi) + '</dd></dl>'
      + '<p class="src">' + tt('src') + '</p>';
  }
  if (w === 'none') return '';
  const g = t('why.g'), v2 = (x) => num(x, 2);
  return '<h4>' + t('why.h') + '</h4><dl class="kv">'
    + '<dt>' + t('why.up') + '</dt><dd>' + (w.up < 7 ? g[w.up] + '<br><span class="hint">' + t('why.hint')[w.up] + '</span>' : t('why.nothing')) + '</dd>'
    + '<dt>' + t('why.dn') + '</dt><dd>' + (w.dn < 7 ? g[w.dn] : t('why.nothing')) + '</dd>'
    + '<dt>' + t('why.green') + '</dt><dd>' + (w.nd === 255 ? t('why.noimg') : v2(w.nd / 250) + ' (' + t('why.typ') + ' ' + v2(w.typ.ndvi) + ')') + '</dd>'
    + '<dt>' + t('why.wet') + '</dt><dd>' + (w.lw === 255 ? t('why.noimg') : v2(w.lw / 250 - 0.5) + ' (' + t('why.typ') + ' ' + v2(w.typ.lswi) + ')') + '</dd></dl>'
    + '<p class="src">' + tc('why.src', cut) + '</p>';
}

function setTool(on) {
  if (!S.map) return;
  S.tool = on;
  $('tool-area').setAttribute('aria-pressed', String(on));
  $('map').classList.toggle('boxing', on);
  mapHint(on ? t('area.hint') : null, on);
  if (on) { S.map.dragPan.disable(); S.map.touchZoomRotate.disable(); } else { S.map.dragPan.enable(); S.map.touchZoomRotate.enable(); }
}

function showAreaBox() {
  const a = S.area, src = S.map.getSource('area');
  const data = { type: 'FeatureCollection', features: a ? [{ type: 'Feature', properties: {},
    geometry: { type: 'LineString', coordinates: [[a.w, a.s], [a.e, a.s], [a.e, a.n], [a.w, a.n], [a.w, a.s]] } }] : [] };
  if (src) { src.setData(data); return; }
  S.map.addSource('area', { type: 'geojson', data });
  /* A dark casing under the dashed white line keeps the box visible over dense dots. */
  S.map.addLayer({ id: 'area-case', type: 'line', source: 'area', paint: { 'line-color': '#0b0d10', 'line-width': 4.5, 'line-opacity': 0.75 } });
  S.map.addLayer({ id: 'area-line', type: 'line', source: 'area', paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [3, 2] } });
}

/* The cell files a box touches, one per region and season, in the version
   shown (the 30 June file where the 1 June one is missing). */
function areaKeys(a) {
  const seen = new Set(), out = [];
  Object.keys(S.index.files).forEach((k) => {
    const [tile, year] = k.split('_');
    if (seen.has(tile + '_' + year)) return;
    seen.add(tile + '_' + year);
    const fk = fileKey(tile, year);
    if (!fk) return;
    const b = S.index.files[fk.key].bbox;
    if (b[0] <= a.e && b[2] >= a.w && b[1] <= a.n && b[3] >= a.s) out.push(fk);
  });
  return out;
}

async function countArea() {
  const a = S.area; if (!a) return;
  const fks = areaKeys(a);
  if (fks.length > AREA_MAX_FILES) { a.state = 'big'; drawArea(); closeBoxPop(); mapHint(t('area.big'), false, 5000); return; }
  const tok = a.tok = (a.tok || 0) + 1;
  a.state = 'wait'; a.cut = cutShown(); drawArea();
  const step = S.index.step, res = {}, cand = [], near = nearGrid();
  for (const fk of fks) {
    const key = fk.key, mean = chanceOf(fk.cut).mean;
    const c = await rawCells(key), m = c.meta, y = key.split('_')[1];
    const r = res[y] || (res[y] = { n: 0, np: 0, exp: 0, short: 0, ntop: 0, stop: 0, bands: [0, 0, 0, 0, 0], up: [0, 0, 0, 0, 0, 0, 0, 0], dn: [0, 0, 0, 0, 0, 0, 0, 0], nw: 0,
      nd: 0, nn: 0, typ: 0, lw: 0, ln: 0, typl: 0, fb: 0, cuts: {} });
    let w = null;
    if (Number(y) === S.year) { try { w = await rawWhy(key); } catch (e) { w = null; } }
    let inBox = 0;
    const i0 = Math.ceil((a.s - m.lat0) / step), i1 = Math.floor((a.n - m.lat0) / step);
    const j0 = Math.ceil((a.w - m.lon0) / step), j1 = Math.floor((a.e - m.lon0) / step);
    /* Cells up to 500 m outside the box count as neighbours of the places in it. */
    const gi = Number(y) === S.year ? Math.ceil(NEAR_M / 111320 / step) : 0, gj = Math.ceil(gi / Math.cos(a.s * Math.PI / 180));
    for (let i = 0; i < m.n; i++) {
      if (gi && c.la[i] >= i0 - gi && c.la[i] <= i1 + gi && c.lo[i] >= j0 - gj && c.lo[i] <= j1 + gj) near.add(m.lat0 + c.la[i] * step, m.lon0 + c.lo[i] * step, c.co[i] & 7);
      if (c.la[i] < i0 || c.la[i] > i1 || c.lo[i] < j0 || c.lo[i] > j1) continue;
      const code = c.co[i], band = (code >> 4) & 7;
      r.n++; r.short += (code >> 3) & 1; inBox++;
      if ((code & 7) === 4) { r.ntop++; r.stop += (code >> 3) & 1; }
      if (band <= 4) { r.np++; r.exp += mean[band]; r.bands[band]++; }
      /* Candidate scouting points: this season's cells, highest rank fifth
         first, then highest chance band. */
      if (Number(y) === S.year && band >= 2 && band <= 4) cand.push([(code & 7) * 8 + band, m.lat0 + c.la[i] * step, m.lon0 + c.lo[i] * step, band, code & 7, key]);
      /* Reasons, counted over the cells that have them (the .why file). */
      if (w && w.g[i] !== 63) {
        r.nw++; r.up[w.g[i] & 7]++; r.dn[(w.g[i] >> 3) & 7]++;
        if (w.nd[i] !== 255) { r.nd += w.nd[i] / 250; r.nn++; r.typ += w.typ.ndvi; }
        if (w.lw[i] !== 255) { r.lw += w.lw[i] / 250 - 0.5; r.ln++; r.typl += w.typ.lswi; }
      }
    }
    if (inBox) { r.cuts[fk.cut] = (r.cuts[fk.cut] || 0) + inBox; if (fk.fb) r.fb += inBox; }
  }
  if (S.area !== a || a.tok !== tok) return;
  a.res = res; a.pts = scoutPoints(cand, near); a.state = 'done'; drawArea(); drawBoxPop(); revealArea();
}

/* The results sit in the side panel, which is easy to miss after drawing a
   box. Scroll them into view, mark them briefly and say where they are. */
function revealArea() {
  const el = $('area'); if (!el) return;
  /* On a phone the map and its sheet stay in view; the side card is reached
     with Places to check. On a wide screen the side panel scrolls on its own. */
  if (!boxSheet()) el.previousElementSibling.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  if (!(S.area && S.area.popOpen)) mapHint(t('area.done'), false, 4000);
}
/* Rank fifths of the cells around a place, kept in 500 m squares so only the
   nine squares around it are read. mean() is their average within 500 m. */
const NEAR_M = 500;
function nearGrid() {
  const g = new Map(), H = NEAR_M / 111320;
  return {
    add(lat, lon, q) { const k = Math.floor(lat / H) * 1e5 + Math.floor(lon / H), v = g.get(k); if (v) v.push(lat, lon, q); else g.set(k, [lat, lon, q]); },
    mean(lat, lon) {
      const cos = Math.cos(lat * Math.PI / 180), i = Math.floor(lat / H), j = Math.floor(lon / H); let n = 0, s = 0;
      for (let di = -1; di <= 1; di++) for (let dj = -2; dj <= 2; dj++) {
        const v = g.get((i + di) * 1e5 + j + dj); if (!v) continue;
        for (let k = 0; k < v.length; k += 3) {
          const dy = (v[k] - lat) * 111320, dx = (v[k + 1] - lon) * 111320 * cos;
          if (dx * dx + dy * dy <= NEAR_M * NEAR_M) { n++; s += v[k + 2]; }
        }
      }
      return n ? s / n : 0;
    },
  };
}
/* Up to 10 places to visit: the highest-scored cells in the box, at least
   300 m apart so the list is not ten neighbours of one hot spot. The scores
   come in coarse steps, so cells of the same rank fifth and chance band are
   ordered by the average rank of the rice land within 500 m. */
const SCOUT_N = 10, SCOUT_GAP_M = 300;
function scoutPoints(cand, near) {
  const steps = new Map(), out = [];
  cand.forEach((c) => { const v = steps.get(c[0]); if (v) v.push(c); else steps.set(c[0], [c]); });
  for (const k of [...steps.keys()].sort((x, y) => y - x)) {
    if (out.length >= SCOUT_N) break;
    const tied = steps.get(k);
    tied.forEach((c) => { c.near = near.mean(c[1], c[2]); });
    tied.sort((x, y) => y.near - x.near);
    pickApart(tied, out);
  }
  return out;
}
function pickApart(cand, out) {
  for (const c of cand) {
    if (out.length >= SCOUT_N) break;
    const far = out.every((o) => {
      const dx = (c[2] - o.lon) * 111320 * Math.cos(c[1] * Math.PI / 180), dy = (c[1] - o.lat) * 111320;
      return dx * dx + dy * dy >= SCOUT_GAP_M * SCOUT_GAP_M;
    });
    if (far) out.push({ lat: c[1], lon: c[2], band: c[3], q: c[4], region: c[5].split('_')[0], cut: cutOfKey(c[5]) });
  }
}

function scoutHtml(pts) {
  if (!pts) return '';
  if (!pts.length) return '<h4 id="jv-scout-h" tabindex="-1">' + t('scout.h') + '</h4><p class="quiet">' + t('scout.none') + '</p>';
  const rows = pts.map((p, i) => '<tr><td class="num">' + (i + 1) + '</td><td>' + t('leg.p')[p.band] + '</td><td>'
    + '<a href="https://maps.google.com/?q=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5) + '" target="_blank" rel="noopener">'
    + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + '</a></td></tr>').join('');
  return '<h4 id="jv-scout-h" tabindex="-1">' + t('scout.h') + '</h4><table class="t"><thead><tr><th class="num">#</th><th>' + t('mode.chance') + '</th><th>' + t('scout.where') + '</th></tr></thead><tbody>'
    + rows + '</tbody></table><p class="src">' + t('scout.note') + '</p>'
    + '<div class="jv-exp"><button class="btn" data-exp="wa">' + t('scout.wa') + '</button><button class="btn" data-exp="csv">CSV</button>'
    + '<button class="btn" data-exp="geojson">GeoJSON</button><button class="btn" data-exp="gpx">GPX</button><button class="btn" data-exp="print">' + t('scout.print') + '</button></div>';
}

function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* Exports of the selected box: the scouting list as WhatsApp text, CSV,
   GeoJSON and GPX (for phone GPS apps), or a printed page. */
function exportArea(kind) {
  const a = S.area; if (!a || !a.pts) return;
  const pts = a.pts, y = S.year, name = 'tailguard_points_' + y + '_' + (a.cut || cutShown());
  const label = (p) => t('leg.p')[p.band];
  const model = (c) => 'Java-wide LightGBM, data to ' + (c === '0601' ? '1 June' : '30 June');
  if (kind === 'csv') {
    const lines = ['rank,lat,lon,chance_band,rank_fifth,region,season,model'].concat(pts.map((p, i) =>
      [i + 1, p.lat.toFixed(5), p.lon.toFixed(5), '"' + label(p) + '"', p.q + 1, p.region, y, '"' + model(p.cut) + '"'].join(',')));
    download(name + '.csv', lines.join('\n'), 'text/csv');
  } else if (kind === 'geojson') {
    const fc = { type: 'FeatureCollection', properties: { season: y, model: 'TailGuard ' + model(a.cut), cutoff: a.cut, box: [a.w, a.s, a.e, a.n] },
      features: pts.map((p, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [+p.lon.toFixed(5), +p.lat.toFixed(5)] },
        properties: { rank: i + 1, chance_band: label(p), rank_fifth: p.q + 1, region: p.region, cutoff: p.cut } })) };
    download(name + '.geojson', JSON.stringify(fc, null, 1), 'application/geo+json');
  } else if (kind === 'gpx') {
    const x = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const gpx = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="TailGuard" xmlns="http://www.topografix.com/GPX/1/1">\n'
      + pts.map((p, i) => '<wpt lat="' + p.lat.toFixed(5) + '" lon="' + p.lon.toFixed(5) + '"><name>TG ' + (i + 1) + '</name><desc>' + x(label(p)) + '</desc></wpt>').join('\n')
      + '\n</gpx>\n';
    download(name + '.gpx', gpx, 'application/gpx+xml');
  } else if (kind === 'wa') {
    const msg = t('scout.msg') + ' ' + y + ', ' + cutLong(a.cut) + ':\n' + pts.map((p, i) => (i + 1) + '. ' + label(p) + ' https://maps.google.com/?q=' + p.lat.toFixed(5) + ',' + p.lon.toFixed(5)).join('\n')
      + '\n' + [seasonLine(a.cut), tc('scout.honest', a.cut)].filter(Boolean).join('\n');
    window.open('https://wa.me/?text=' + encodeURIComponent(msg), '_blank', 'noopener');
  } else if (kind === 'print') {
    const w = window.open('', '_blank'); if (!w) return;
    w.document.write('<!DOCTYPE html><meta charset="utf-8"><title>TailGuard</title><style>body{font:14px sans-serif;margin:24px}td,th{border:1px solid #999;padding:4px 8px}table{border-collapse:collapse}</style>'
      + '<h2>' + t('scout.h') + ', ' + y + ', ' + cutLong(a.cut) + '</h2><p>' + seasonLine(a.cut) + '</p><table><tr><th>#</th><th>' + t('leg.chance') + '</th><th>lat, lon</th><th>' + t('scout.done') + '</th></tr>'
      + pts.map((p, i) => '<tr><td>' + (i + 1) + '</td><td>' + label(p) + '</td><td>' + p.lat.toFixed(5) + ', ' + p.lon.toFixed(5) + '</td><td></td></tr>').join('')
      + '</table><p>' + tc('scout.honest', a.cut) + '</p>');
    w.document.close(); w.print();
  }
}

function clearArea() { closeBoxPop(); S.area = null; if (S.map) showAreaBox(); drawArea(); }
const still = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* Labels shared with the cell card (TGLevel), with this file's own words as
   a fallback when js/level.js is missing. */
const LT = { whyHead: 'why.h', raised: 'why.up', lowered: 'why.dn', green: 'why.green', wet: 'why.wet', typical: 'why.typ', noimg: 'why.noimg', nothing: 'why.nothing', src: 'why.src', levelHead: 'cut.label' };
const lt = (k, cut) => (window.TGLevel ? TGLevel.t(k, lang(), cut) : tc(LT[k], cut));
const groupName = (g, cut) => (window.TGLevel && TGLevel.groupLabel ? TGLevel.groupLabel(g, lang(), cut) : t('why.g')[g]);
const lower1 = (x) => x.charAt(0).toLowerCase() + x.slice(1);
const pctOf = (x) => Math.round(100 * x) + '%';

/* The reasons of a box, from the same .why files as the cell card. For each
   reason group, the share of the box's cells (those with a reasons record)
   where it raised, or lowered, the score most. Groups under one cell in ten
   are left out. Greenness and wetness are the box means of the last clear
   image, against the mean of the region typical values of the same cells. */
function areaReasons(r, cut, n) {
  if (!r || !r.nw) return null;
  const top = (arr) => arr.slice(0, 6).map((k, g) => ({ g, k, share: k / r.nw, label: groupName(g, cut) }))
    .filter((x) => x.share >= 0.1).sort((x, y) => y.k - x.k).slice(0, n || 3);
  return { up: top(r.up), dn: top(r.dn), cover: r.n ? r.nw / r.n : 0,
    ndvi: r.nn ? r.nd / r.nn : null, typNdvi: r.nn ? r.typ / r.nn : null,
    lswi: r.ln ? r.lw / r.ln : null, typLswi: r.ln ? r.typl / r.ln : null };
}
const vsTyp = (v, typ, cut) => (v == null ? lt('noimg', cut) : num(v, 2) + ' (' + lt('typical', cut) + ' ' + num(typ, 2) + ')');

/* "What drives this chance" in the side card of a box. */
function areaWhy(r, cut) {
  if (!r || !r.n) return '';
  const R = areaReasons(r, cut, 3);
  if (!R) return '<h4>' + lt('whyHead', cut) + '</h4><p class="quiet">' + t('box.noreason') + '</p>';
  const list = (xs) => (xs.length ? xs.map((x) => x.label + ', ' + t('box.ofcells').replace('{p}', pctOf(x.share))).join('<br>') : lt('nothing', cut));
  return '<h4>' + lt('whyHead', cut) + '</h4><dl class="kv">'
    + '<dt>' + lt('raised', cut) + '</dt><dd>' + list(R.up) + '</dd>'
    + '<dt>' + lt('lowered', cut) + '</dt><dd>' + list(R.dn) + '</dd>'
    + '<dt>' + lt('green', cut) + '</dt><dd>' + vsTyp(R.ndvi, R.typNdvi, cut) + '</dd>'
    + '<dt>' + lt('wet', cut) + '</dt><dd>' + vsTyp(R.lswi, R.typLswi, cut) + '</dd></dl>'
    + (R.cover < 0.95 ? '<p class="src">' + t('box.cover').replace('{p}', pctOf(R.cover)) + '</p>' : '')
    + '<p class="src">' + lt('src', cut) + '</p>';
}

/* ---------------------------------------------------- box "why" popup
   When a box has been counted, a popup on its top-right corner says the
   box's chance, its level word (TGLevel) and the reasons that raised and
   lowered the chance most, with the full report and the places to check.
   On a narrow map it is a sheet along the bottom of the map. It closes with
   its button, with Esc, and when the box is cleared or redrawn. The side
   card under Selected area stays as it was. */
const boxSheet = () => { const m = $('map'); return !!m && m.clientWidth > 0 && m.clientWidth < 560; };

function boxPopHtml(a) {
  const r = a.res && a.res[String(S.year)], cut = a.cut || cutShown();
  let h = '<div class="bp-head"><h3 class="bp-h" id="jv-bp-h">' + t('box.h') + '</h3>'
    + '<button type="button" class="bp-x" data-bp="close" aria-label="' + t('box.close') + '">\u00d7</button></div>'
    + '<p class="bp-ver">' + esc(cutLong(cut)) + '</p>';
  if (!r || !r.n) return h + '<p class="bp-line">' + t('area.empty') + '</p>';
  const x = r.np ? r.exp / r.np : null;
  let lvl = null;
  if (x !== null && window.TGLevel) { const ch = chanceOf(cut); lvl = TGLevel.describe({ band: bandOf(x, cut), q: null, why: null }, lang(), { mean: ch && ch.mean, cutoff: cut }); }
  h += '<dl class="kv bp-kv"><dt>' + t('box.chance') + ' ' + S.year + '</dt><dd>' + (x !== null ? t('f.about') + ' ' + in100(x) : t('leg.nop')) + '</dd>'
    + (lvl ? '<dt>' + levelHead(cut) + '</dt><dd class="lvl ' + lvl.key + '">' + esc(lvl.level) + '</dd>' : '')
    + '<dt>' + t('sel.cells') + '</dt><dd>' + big(r.n * HA()) + ' ' + t('unit.ha') + '</dd></dl>';
  const R = areaReasons(r, cut, 2);
  if (R) {
    const line = (k, it) => '<li>' + t(k).replace('{g}', lower1(it.label)).replace('{p}', pctOf(it.share)) + '</li>';
    const why = R.up.map((it) => line('box.raised', it)).concat(R.dn.slice(0, 1).map((it) => line('box.lowered', it)));
    h += '<h4 class="bp-sub">' + lt('whyHead', cut) + '</h4>'
      + (why.length ? '<ul class="bp-why">' + why.join('') + '</ul>' : '<p class="bp-line">' + lt('nothing', cut) + '</p>')
      + '<dl class="kv bp-kv"><dt>' + lt('green', cut) + '</dt><dd>' + vsTyp(R.ndvi, R.typNdvi, cut) + '</dd>'
      + '<dt>' + lt('wet', cut) + '</dt><dd>' + vsTyp(R.lswi, R.typLswi, cut) + '</dd></dl>'
      + (R.cover < 0.95 ? '<p class="bp-note">' + t('box.cover').replace('{p}', pctOf(R.cover)) + '</p>' : '');
  } else h += '<p class="bp-line">' + t('box.noreason') + '</p>';
  if (r.fb) h += '<p class="bp-note warn">' + t('cut.fbarea') + '</p>';
  h += '<div class="bp-btns">' + (window.TGReport ? '<button type="button" class="btn" data-bp="report">' + t('box.report') + '</button>' : '')
    + '<button type="button" class="btn" data-bp="places">' + t('box.places') + '</button></div>'
    + '<p class="bp-src">' + t('box.src') + '</p>';
  return h;
}

function drawBoxPop() {
  const a = S.area;
  if (!S.map || !a || !a.popOpen || a.state !== 'done') { removeBoxPop(); return; }
  const el = document.createElement('div');
  el.className = 'jv-bp'; el.id = 'jv-boxpop';
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-labelledby', 'jv-bp-h');
  el.innerHTML = boxPopHtml(a);
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-bp]'); if (!b) return;
    const k = b.dataset.bp;
    if (k === 'close') closeBoxPop();
    else if (k === 'report') openReport(boxReportCtx(a));
    else if (k === 'places') toPlaces();
  });
  const sheet = boxSheet();
  S.boxMode = sheet ? 'sheet' : 'popup';
  if (sheet) {
    if (S.boxPop) S.boxPop.remove();
    let sh = $('boxsheet');
    if (!sh) { sh = document.createElement('div'); sh.id = 'jv-boxsheet'; sh.className = 'jv-boxsheet'; $('map').appendChild(sh); }
    sh.replaceChildren(el); sh.hidden = false;
  } else {
    const sh = $('boxsheet'); if (sh) sh.hidden = true;
    if (!S.boxPop) {
      S.boxPop = new maplibregl.Popup({ anchor: 'top-left', closeButton: false, closeOnClick: false, focusAfterOpen: false, maxWidth: 'none', className: 'jv-boxpop' });
      S.map.on('moveend', placeBoxPop);
    }
    S.boxPop.setLngLat([a.e, a.n]).setDOMContent(el);
    if (!S.boxPop.isOpen()) S.boxPop.addTo(S.map);
    placeBoxPop();
  }
}
/* Put the popup beside the box: right of its top-right corner when there is
   room, else left of the box, else inside it, and always inside the map. */
function placeBoxPop() {
  const a = S.area, pop = S.boxPop;
  if (!a || !pop || !pop.isOpen() || S.boxMode !== 'popup') return;
  const box = pop.getElement(), content = box.querySelector('.maplibregl-popup-content');
  const W = S.map.getContainer().clientWidth, H = S.map.getContainer().clientHeight, pad = 8, gap = 10;
  content.style.maxHeight = Math.max(160, H - 2 * pad) + 'px';
  const w = box.offsetWidth, h = box.offsetHeight;
  const ne = S.map.project([a.e, a.n]), nw = S.map.project([a.w, a.n]);
  let x = ne.x + gap;
  if (x + w > W - pad) x = nw.x - gap - w >= pad ? nw.x - gap - w : W - pad - w;
  x = Math.max(pad, x);
  const y = Math.min(Math.max(pad, ne.y), Math.max(pad, H - pad - h));
  pop.setOffset([x - ne.x, y - ne.y]);
}
function removeBoxPop() {
  if (S.boxPop) S.boxPop.remove();
  const sh = $('boxsheet'); if (sh) sh.hidden = true;
}
function closeBoxPop() {
  const had = !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#jv-boxpop'));
  if (S.area) S.area.popOpen = false;
  removeBoxPop();
  if (had && $('tool-area')) $('tool-area').focus();
}
const boxPopOpen = () => !!(S.area && S.area.popOpen && S.area.state === 'done');

/* Places to check: the list in the side card. */
function toPlaces() {
  const h = document.getElementById('jv-scout-h') || $('area');
  if (!h) return;
  h.scrollIntoView({ behavior: still() ? 'auto' : 'smooth', block: 'start' });
  if (h.focus) h.focus({ preventScroll: true });
}

/* The subdistrict under the middle of the box, for the report's title. */
function boxReportCtx(a) {
  let name = t('rep.box');
  try {
    const p = S.map.project([(a.w + a.e) / 2, (a.s + a.n) / 2]);
    const f = S.map.getLayer('kec-fill') && S.map.queryRenderedFeatures(p, { layers: ['kec-fill'] })[0];
    if (f) { const kb = S.dist && S.dist.kab[kabOf(f.properties.k)]; name = t('rep.near').replace('{name}', f.properties.n + (kb ? ', ' + kb[0] : '')); }
  } catch (e) { /* the default name */ }
  return { kind: 'area', bbox: [a.w, a.s, a.e, a.n], center: [(a.s + a.n) / 2, (a.w + a.e) / 2], name, lang: lang(), cutoff: a.cut || cutShown(), year: S.year };
}

/* --------------------------------------------------------- full report
   The shared report (js/report.js, window.TGReport) opens in a panel over
   the page. TGReport.open(container, ctx) fills the container; the bar
   above it and its Close button belong to this file. */
function openReport(ctx) {
  if (!window.TGReport || typeof TGReport.open !== 'function') return;
  let wrap = document.getElementById('jv-report');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'jv-report'; wrap.className = 'jv-report'; wrap.hidden = true;
    wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-labelledby', 'jv-report-h');
    wrap.innerHTML = '<div class="jv-report-bar"><h2 id="jv-report-h"></h2><button type="button" class="btn" id="jv-report-close"></button></div>'
      + '<div class="jv-report-body" id="jv-report-body"></div>';
    document.body.appendChild(wrap);
    $('report-close').addEventListener('click', closeReport);
    /* Keep Tab inside the open report. */
    wrap.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab') return;
      const f = Array.from(wrap.querySelectorAll('a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    });
  }
  S.reportBack = document.activeElement;
  S.reportCtx = ctx;
  reportText();
  const body = $('report-body');
  body.replaceChildren();
  wrap.hidden = false;
  document.body.classList.add('jv-report-open');
  try { TGReport.open(body, ctx); } catch (e) { body.innerHTML = '<p class="quiet">' + t('rep.fail') + '</p>'; }
  $('report-close').focus();
}
function reportText() {
  if (!$('report-h')) return;
  $('report-h').textContent = t('rep.h');
  $('report-close').textContent = t('rep.close');
}
const reportOpen = () => { const w = document.getElementById('jv-report'); return !!(w && !w.hidden); };
function closeReport() {
  if (!reportOpen()) return;
  try { if (window.TGReport && typeof TGReport.close === 'function') TGReport.close(); } catch (e) { /* closed anyway */ }
  $('report').hidden = true;
  document.body.classList.remove('jv-report-open');
  const back = S.reportBack; S.reportBack = null;
  if (back && back.isConnected && back.focus) back.focus();
}
/* Esc closes the report first, then the box popup. Not while typing. */
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || (e.target && e.target.closest && e.target.closest('input, textarea, select'))) return;
  if (reportOpen()) { closeReport(); e.preventDefault(); }
  else if (boxPopOpen()) { closeBoxPop(); e.preventDefault(); }
});

const MIN_SHORT = 20;
function drawArea() {
  const el = $('area'); if (!el) return;
  const a = S.area;
  if (!a || a.state !== 'done') {
    el.innerHTML = '<p class="quiet">' + t(!a ? 'area.none' : a.state === 'big' ? 'area.big' : 'area.wait') + '</p>';
    return;
  }
  const r = a.res[String(S.year)];
  const btns = '<div class="btnrow">' + (window.TGReport && r && r.n ? '<button class="btn" id="jv-area-report">' + t('box.report') + '</button>' : '')
    + '<button class="btn" id="jv-area-clear">' + t('tool.clear') + '</button></div>';
  if (!r || !r.n) { el.innerHTML = '<p class="quiet">' + t('area.empty') + '</p>' + btns; }
  else {
    const seen = Object.keys(a.res).sort().map((y) => (a.res[y].n ? '<dt>' + t('sel.seen') + ' ' + y + '</dt><dd>' + in100(a.res[y].short / a.res[y].n)
      + ' (' + big(a.res[y].short * HA()) + ' ' + t('unit.ha') + ')</dd>' : '')).join('');
    /* Of the box's shortfall cells, how many sat in the highest fifth. Under
       MIN_SHORT cells the share says nothing, so the count is given instead. */
    const few = r.short < MIN_SHORT, all = topHeld(S.year);
    const hit = '<dt>' + t('area.land') + '</dt><dd>' + pct(r.ntop, r.n) + '</dd>'
      + '<dt>' + t('hit.rec') + ' ' + S.year + '</dt><dd>' + (few ? t('area.few').replace('{n}', big(r.short))
        : pct(r.stop, r.short) + ' (' + big(r.stop) + ' ' + t('note.of') + ' ' + big(r.short) + ' ' + t('unit.cells') + ')') + '</dd>'
      + (all && !distFb() ? '<dt>' + t('area.hitall') + ' ' + S.year + '</dt><dd>' + all + '</dd>' : '');
    const bands = r.np ? '<div class="bandbar" title="' + t('leg.chance') + '">' + r.bands.map((n, q) => (n ? '<i style="flex:' + n + ';background:' + RISK[q] + '" title="'
      + t('leg.p')[q] + ', ' + big(n * HA()) + ' ' + t('unit.ha') + '"></i>' : '')).join('') + '</div>' : '';
    el.innerHTML = '<dl class="kv"><dt>' + t('cut.label') + '</dt><dd>' + esc(cutLong(a.cut)) + '</dd>'
      + '<dt>' + t('sel.cells') + '</dt><dd>' + big(r.n * HA()) + ' ' + t('unit.ha') + '</dd>'
      + '<dt>' + t('sel.chance') + ' ' + S.year + '</dt><dd>' + (r.np ? t('f.about') + ' ' + in100(r.exp / r.np) : t('leg.nop')) + '</dd>'
      + '<dt>' + javaAvgLabel() + '</dt><dd>' + in100(javaRate()) + '</dd>'
      + '<dt>' + t('sel.exp') + '</dt><dd>' + (r.np ? big(r.exp * HA()) + ' ' + t('unit.ha') : t('leg.nop')) + '</dd>' + seen + hit + '</dl>'
      + (r.fb ? '<p class="fbnote">' + t('cut.fbarea') + '</p>' : '')
      + bands + areaWhy(r, a.cut) + scoutHtml(a.pts) + btns;
  }
  $('area-clear').addEventListener('click', clearArea);
  const rb = $('area-report');
  if (rb) rb.addEventListener('click', () => openReport(boxReportCtx(a)));
  el.querySelectorAll('[data-exp]').forEach((b) => b.addEventListener('click', () => exportArea(b.dataset.exp)));
}

/* A short line over the map while the box tool is on, with a Cancel button,
   so pressing Select area visibly does something. Also used for "box too
   large", which used to show only in the side panel. */
function mapHint(text, cancel, ms) {
  let el = $('maphint');
  if (!el) {
    el = document.createElement('div'); el.id = 'jv-maphint'; el.className = 'maphint'; el.setAttribute('role', 'status');
    $('map').appendChild(el);
  }
  clearTimeout(mapHint.timer);
  el.hidden = !text;
  if (!text) return;
  el.innerHTML = '<span></span>' + (cancel ? ' <button type="button" class="btn">' + t('area.cancel') + '</button>' : '');
  el.firstChild.textContent = text;
  if (cancel) el.querySelector('button').addEventListener('click', () => setTool(false));
  if (ms) mapHint.timer = setTimeout(() => { el.hidden = true; }, ms);
}

/* Pointer events cover mouse and touch. The box is a plain element while it is
   being dragged and becomes a map line once released. */
function wireAreaTool() {
  const host = S.map.getCanvasContainer(), wrap = $('map');
  const box = document.createElement('div'); box.className = 'dragbox'; box.hidden = true; wrap.appendChild(box);
  let start = null;
  const at = (e) => { const r = wrap.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const place = (p) => {
    box.style.left = Math.min(start[0], p[0]) + 'px'; box.style.top = Math.min(start[1], p[1]) + 'px';
    box.style.width = Math.abs(p[0] - start[0]) + 'px'; box.style.height = Math.abs(p[1] - start[1]) + 'px';
  };
  host.addEventListener('pointerdown', (e) => {
    if (!S.tool) return;
    e.preventDefault(); start = at(e); place(start); box.hidden = false;
    host.setPointerCapture(e.pointerId);
  });
  host.addEventListener('pointermove', (e) => { if (start) place(at(e)); });
  const end = (e) => {
    if (!start) return;
    const p = at(e), s0 = start; start = null; box.hidden = true; setTool(false);
    if (Math.abs(p[0] - s0[0]) < 6 || Math.abs(p[1] - s0[1]) < 6) return;
    const A = S.map.unproject(s0), B = S.map.unproject(p);
    closeBoxPop();
    S.area = { w: Math.min(A.lng, B.lng), e: Math.max(A.lng, B.lng), s: Math.min(A.lat, B.lat), n: Math.max(A.lat, B.lat), state: 'wait', popOpen: true };
    S.skipClick = Date.now();
    showAreaBox(); countArea();
  };
  host.addEventListener('pointerup', end);
  host.addEventListener('pointercancel', () => { start = null; box.hidden = true; });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.tool) { start = null; box.hidden = true; setTool(false); } });
}

/* The wide-view sample is hidden for regions whose full set is on the map. */
function hideLoaded() {
  const loaded = S.index.regions.map((tile, i) => { const fk = fileKey(tile, S.year); return fk && S.detail[fk.key] === 'ready' ? i : -1; }).filter((i) => i >= 0);
  const f = loaded.length ? ['!', ['in', ['get', 'r'], ['literal', loaded]]] : null;
  S.map.setFilter('dots-overview', f);
  if (S.map.getLayer('light-dots')) S.map.setFilter('light-dots', f);
}

/* The note under the map. While cells load it also carries a thin progress bar
   (role progressbar), so a phone user sees that something is happening. */
function showNote(text, pc) {
  const el = $('map-note');
  el.hidden = !text;
  if (!text) return;
  el.textContent = text;
  const loading = typeof pc === 'number' || text.indexOf(t('note.loading')) === 0;
  if (loading) {
    const bar = document.createElement('span');
    bar.className = 'jv-prog';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-label', t('note.loading'));
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    const v = typeof pc === 'number' ? Math.max(0, Math.min(100, pc)) : null;
    if (v === null) bar.dataset.indeterminate = 'true'; else bar.setAttribute('aria-valuenow', String(v));
    const fill = document.createElement('span');
    fill.style.width = (v === null ? 30 : Math.max(4, v)) + '%';
    bar.appendChild(fill);
    el.appendChild(bar);
  }
}

/* At most a few regions keep their full cell set in memory: the ones out of view are dropped. */
function dropFar(b) {
  const keys = Object.keys(S.detail).filter((k) => S.detail[k] === 'ready');
  if (keys.length <= 4) return;
  keys.forEach((k) => {
    const bb = S.index.files[k].bbox;
    const out = bb[2] < b.getWest() || bb[0] > b.getEast() || bb[3] < b.getSouth() || bb[1] > b.getNorth();
    if (out && S.map.getLayer('dots-' + k)) {
      S.map.removeLayer('dots-' + k); S.map.removeSource('cells-' + k); delete S.detail[k];
    }
  });
  hideLoaded();
}

function loadVisible() {
  drawLegend();
  if (S.map.getZoom() < DETAIL_ZOOM) { cutNote(); return; }
  const b = S.map.getBounds();
  dropFar(b);
  S.data.regions.forEach((r) => {
    const [w, s, e, n] = r.bbox;
    const ox = Math.min(e, b.getEast()) - Math.max(w, b.getWest());
    const oy = Math.min(n, b.getNorth()) - Math.max(s, b.getSouth());
    if (ox <= 0 || oy <= 0) return;
    /* Skip a region that only clips the edge of the view. */
    const view = (b.getEast() - b.getWest()) * (b.getNorth() - b.getSouth());
    if ((ox * oy) / view < 0.1) return;
    loadDetail(r.tile, S.year).catch(() => { const fk = fileKey(r.tile, S.year); if (fk) delete S.detail[fk.key]; });
  });
  cutNote();
}

function flyTo(tile) {
  const r = S.data.regions.find((x) => x.tile === tile);
  const meta = S.index.files[tile + '_' + S.year];
  const bb = meta ? meta.bbox : r.bbox;
  S.map.fitBounds([[bb[0], bb[1]], [bb[2], bb[3]]], { padding: 40, duration: 900 });
  if (!meta) { showNote(t('note.none') + ' ' + S.year + '.'); setTimeout(() => showNote(null), 3500); }
}

async function setYear(year) {
  S.year = year;
  if (!S.map) { applyText(); return; }
  $('year-2023').setAttribute('aria-pressed', String(year === 2023));
  $('year-2026').setAttribute('aria-pressed', String(year === 2026));
  if (S.sel) { S.sel.cell = null; drawSel(); }
  await reloadView();
}

/* Season or version changed: drop the cells on the map and draw them again. */
async function reloadView() {
  S.gen += 1;
  S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-') && l.id !== 'dots-overview').forEach((l) => {
    S.map.removeLayer(l.id); S.map.removeSource(l.source);
  });
  S.detail = {}; S.prog = { n: 0, d: 0 }; S.fbTiles = new Set(); showNote(null);
  if (S.area) countArea();
  const gen = S.gen;
  const data = S.phone ? await loadLight(S.year) : await loadOverview(S.year);
  if (gen !== S.gen) return;
  S.map.getSource(S.phone ? 'light' : 'overview').setData(data);
  hideLoaded();
  applyText(); loadVisible();
}

/* ------------------------------------------------------------ versions
   Switch between the 1 June and the 30 June version. The choice made with a
   button is kept for the next visit (localStorage 'tg-cutoff') and put in the
   address (?cut=), so a copied link opens the same version. */
function cutDetail() {
  return { cutoff: S.cutoff, shown: cutShown(), available: has0601() ? ['0601', '0630'] : ['0630'] };
}
async function setCutoff(c, byUser) {
  if (!CUTS.includes(c)) return;
  if (byUser && c === '0601' && S.index && !has0601()) { mapHint(t('cut.none'), false, 5000); return; }
  const before = S.index ? cutShown() : null;
  S.cutoff = c;
  if (byUser) {
    try { localStorage.setItem(CUT_STORE, c); } catch (e) { /* storage blocked */ }
    try { const u = new URL(location.href); u.searchParams.set('cut', c); history.replaceState(history.state, '', u.toString()); } catch (e) { /* file:// or sandbox */ }
  }
  if (!S.index) return;
  if (cutShown() !== before) {
    if (cutShown() === '0601') await loadDist0601();
    if (S.sel && S.sel.cell) recell(S.sel.cell);
    if (S.map) await reloadView(); else applyText();
  } else drawCutUI();
  window.dispatchEvent(new CustomEvent('tg-cutoff', { detail: cutDetail() }));
}
/* The selected cell, read again from the file of the version now shown. A
   cell that the other version does not score closes the cell card. */
async function recell(c) {
  /* A cell picked from the wide-view sample has no file yet: try the regions around it. */
  const tiles = c.key ? [c.key.split('_')[0]] : S.index.regions.filter((tile) => {
    const m = S.index.files[tile + '_' + S.year], b = m && m.bbox;
    return b && c.lon >= b[0] && c.lon <= b[2] && c.lat >= b[1] && c.lat <= b[3];
  });
  try {
    let fk = null, raw = null, at = -1;
    for (const tile of tiles) {
      fk = fileKey(tile, S.year); if (!fk) continue;
      raw = await rawCells(fk.key);
      const m = raw.meta, step = S.index.step;
      const i0 = Math.round((c.lat - m.lat0) / step), j0 = Math.round((c.lon - m.lon0) / step);
      for (let i = 0; i < m.n; i++) if (raw.la[i] === i0 && raw.lo[i] === j0) { at = i; break; }
      if (at >= 0) break;
    }
    if (!S.sel || S.sel.cell !== c) return;
    if (at < 0) { S.sel.cell = null; drawSel(); return; }
    const code = raw.co[at];
    Object.assign(c, { key: fk.key, cut: fk.cut, p: (code >> 4) & 7, q: code & 7, s: (code >> 3) & 1, why: null });
    drawSel(); cellWhy(c);
  } catch (e) { if (S.sel && S.sel.cell === c) { S.sel.cell = null; drawSel(); } }
}
/* The district table of the 1 June version, when the data names it:
   districts.json "years_0601", or a file listed in cells/index.json as
   "districts_0601" (default name districts_0601.json). No file is asked for
   that the data does not list, so there is never a failed request. */
async function loadDist0601() {
  if (S.distCut['0601'] || S.distAsked) return;
  if (S.dist && S.dist.years_0601) { S.distCut['0601'] = Object.assign({}, S.dist, { years: S.dist.years_0601 }); return; }
  const f = S.index.districts_0601 || (S.index.cutoffs && S.index.cutoffs.indexOf('0601') >= 0 ? 'districts_0601.json' : null);
  if (!f) return;
  S.distAsked = true;
  try {
    const d = await (await fetch(BASE + 'data/' + (typeof f === 'string' ? f : 'districts_0601.json'))).json();
    if (d && d.years) S.distCut['0601'] = d;
  } catch (e) { /* the 30 June table stays, with its note */ }
}

function setMode(mode) {
  S.mode = mode;
  ['chance', 'rank', 'outcome'].forEach((m) => $('mode-' + m).setAttribute('aria-pressed', String(m === mode)));
  restyleDots(); drawLegend(); drawSeason();
}

function setBase(key) {
  S.base = key;
  ['sat', 'street', 'dark', 'none'].forEach((k) => $('base-' + k).setAttribute('aria-pressed', String(k === key)));
  if (S.map.getLayer('base')) S.map.removeLayer('base');
  if (S.map.getSource('base')) S.map.removeSource('base');
  const src = baseSource(key);
  if (src) {
    S.map.addSource('base', src);
    S.map.addLayer({ id: 'base', type: 'raster', source: 'base' }, S.map.getLayer('roads') ? 'roads' : 'dots-overview');
  }
  if (S.map.getLayer('roads')) S.map.setLayoutProperty('roads', 'visibility', key === 'sat' ? 'visible' : 'none');
}

async function buildMap() {
  const home = S.data.home_box;   // [west, south, east, north]
  const ring = [[home[0], home[1]], [home[2], home[1]], [home[2], home[3]], [home[0], home[3]], [home[0], home[1]]];
  const src = baseSource(S.base);
  /* Phones draw the light overview (about 130 KB) instead of the wide-view
     sample (about 1.1 MB), and load full cells for the view on zoom-in. */
  const empty = { type: 'FeatureCollection', features: [] };
  const style = {
    version: 8,
    sources: {
      overview: { type: 'geojson', data: S.phone ? empty : await loadOverview(S.year) },
      home: { type: 'geojson', data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: ring } } },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#0d0f12' } },
      { id: 'dots-overview', type: 'circle', source: 'overview', paint: dotPaint() },
      { id: 'home-line', type: 'line', source: 'home', paint: { 'line-opacity': 0 } },   // not drawn; kept as the layer the dots sit under
    ],
  };
  if (S.phone) {
    style.sources.light = { type: 'geojson', data: await loadLight(S.year) };
    style.layers.splice(1, 0, { id: 'light-dots', type: 'circle', source: 'light', paint: lightPaint() });
  }
  if (src) {
    style.sources.base = src;
    style.layers.splice(1, 0, { id: 'base', type: 'raster', source: 'base' });
  }
  /* Road and street lines with names over the satellite picture from zoom 11,
     so a place can be found the way it is on Google Maps. */
  style.sources.roads = ROADS;
  style.layers.splice(src ? 2 : 1, 0, { id: 'roads', type: 'raster', source: 'roads', minzoom: 11,
    layout: { visibility: S.base === 'sat' ? 'visible' : 'none' } });
  S.map = new maplibregl.Map({
    container: 'jv-map', style, bounds: JAVA_BOUNDS, fitBoundsOptions: { padding: 20 },
    attributionControl: { compact: true }, dragRotate: false, pitchWithRotate: false, maxZoom: 16, minZoom: 5,
  });
  S.map.touchZoomRotate.disableRotation();
  /* Basemap tiles that keep failing (blocked network, ad blocker) switch the
     map to Plain once, with a note, instead of logging every tile. */
  let tileFails = 0;
  S.map.on('error', (ev) => {
    if (!ev || ev.sourceId !== 'base' || S.base === 'none') return;
    tileFails += 1;
    if (tileFails === 12) { setBase('none'); tileFails = 0; if (!S.tool) mapHint(t('map.tilefail'), false, 6000); }
  });
  S.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  S.map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-right');


  const pop = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
  S.map.on('mousemove', (e) => {
    const layers = S.map.getStyle().layers.filter((l) => l.id.startsWith('dots-')).map((l) => l.id);
    const hit = S.map.getZoom() >= 10 ? S.map.queryRenderedFeatures(e.point, { layers })[0] : null;
    S.map.getCanvas().style.cursor = hit ? 'pointer' : '';
    if (!hit) { pop.remove(); return; }
    const p = hit.properties;
    const row = (k, v) => '<tr><td>' + k + '</td><td>' + v + '</td></tr>';
    pop.setLngLat(hit.geometry.coordinates).setHTML('<table class="jv-pop">'
      + (p.p <= 4 ? row(t('pop.chance'), t('leg.p')[p.p].toLowerCase()) : '')
      + row(t('pop.rank'), t('leg.q')[p.q].toLowerCase())
      + row(t('pop.out') + ' ' + S.year, (p.s ? t('leg.short').split(' (')[0] : t('leg.normal')).toLowerCase()) + '</table>').addTo(S.map);
  });
  S.map.on('moveend', loadVisible);
  S.map.on('moveend', placeNames);
  /* Not tied to the map's load event: that event waits for the basemap tiles.
     Phones ask for the outlines (1.4 MB) only after the first dots are drawn. */
  if (!S.phone) loadAdmin().catch(() => {});
  wireAreaTool();
  new ResizeObserver(() => resize()).observe($('map'));
}

/* ----------------------------------------------------------------- mount */
const yearBtns = (p) => '<button class="btn" id="jv-' + p + '-2023" aria-pressed="false">2023</button>'
  + '<button class="btn" id="jv-' + p + '-2026" aria-pressed="true">2026</button>';
/* The version switch: data to 1 June (default) or to 30 June. */
const cutBtns = (p) => '<span class="jv-cutgrp" role="group">'
  + '<button class="btn" id="jv-' + p + '-0601" data-cut="0601" aria-pressed="true">1 June</button>'
  + '<button class="btn" id="jv-' + p + '-0630" data-cut="0630" aria-pressed="false">30 June</button></span>';
const regionHead = '<thead><tr><th data-t="tbl.region"></th><th class="num" data-t="tbl.c1"></th>'
  + '<th class="num" data-t="tbl.c2"></th><th class="num jv-th-year">2026</th></tr></thead><tbody></tbody>';

const HTML = {
  map: `
  <div class="box">
    <div class="ph">
      <h2 data-t="map.title"></h2>
      <span class="src" id="jv-map-src" data-t="map.src"></span>
      ${cutBtns('cut')}
      <span class="right">
        <button class="btn" id="jv-mode-rank" aria-pressed="true" data-t="mode.rank"></button>
        <button class="btn" id="jv-mode-chance" aria-pressed="false" data-t="mode.chance"></button>
        <button class="btn" id="jv-mode-outcome" aria-pressed="false" data-t="mode.outcome"></button>
        <span class="gap"></span>${yearBtns('year')}<span class="gap"></span>
        <button class="btn" id="jv-base-sat" aria-pressed="true" data-t="base.sat"></button>
        <button class="btn" id="jv-base-street" aria-pressed="false" data-t="base.street"></button>
        <button class="btn" id="jv-base-dark" aria-pressed="false" data-t="base.dark"></button>
        <button class="btn" id="jv-base-none" aria-pressed="false" data-t="base.none"></button>
        <span class="gap"></span>
        <button class="btn" id="jv-zoom-all" data-t="map.all"></button>
        <span class="gap"></span>
        <button class="btn" id="jv-tool-area" aria-pressed="false" data-t="tool.area"></button>
      </span>
      <p class="jv-season" id="jv-season" hidden></p>
    </div>
    <div class="body nopad"><div id="jv-map"></div><div class="jv-mapnotes"><div id="jv-map-note" hidden></div><div id="jv-cut-note" role="status"></div></div></div>
  </div>
  <div class="box">
    <div class="ph"><h2 data-t="side.legend"></h2></div>
    <div class="body jv-body">
      <div class="headline" id="jv-headline"></div>
      <div class="legend" id="jv-legend"></div>
      <span class="chip" id="jv-legend-note"></span>
      <p class="note" data-t="map.note"></p>
      <h3 data-t="side.sel"></h3>
      <div id="jv-sel"></div>
      <h3 data-t="side.area"></h3>
      <div id="jv-area"></div>
      <h3><span data-t="side.check"></span>, <span class="jv-th-year"></span>, <span class="jv-ver jv-lc" data-of="hit"></span></h3>
      <p class="fbnote" id="jv-hit-fb" hidden></p>
      <table class="t pick flat" id="jv-hit">
        <thead><tr><th data-t="chk.band"></th><th class="num" data-t="chk.seen"></th><th class="num" data-t="chk.share"></th></tr></thead>
        <tbody></tbody>
      </table>
      <p class="jv-cutwhy" id="jv-hit-note" hidden></p>
      <h3><span data-t="side.top"></span>, <span class="jv-ver jv-lc" data-of="dist"></span></h3>
      <p class="jv-cutwhy" data-t="top.note"></p>
      <table class="t pick" id="jv-top">
        <thead><tr><th data-t="dist.name"></th><th class="num" data-t="top.ha"></th><th class="num" data-t="top.share"></th></tr></thead>
        <tbody></tbody>
      </table>
      <h3 data-t="side.cover"></h3>
      <dl class="kv" id="jv-cover"></dl>
    </div>
  </div>`,
  districts: `
  <div class="box">
    <div class="ph">
      <h2 data-t="dist.title"></h2>
      <span class="src" data-t="dist.src"></span>
      <span class="src jv-ver" data-of="dist" data-long="1"></span>
      <span class="right">${yearBtns('dyear')}<span class="gap"></span>${cutBtns('dcut')}<span class="gap"></span>
        <span id="jv-prov">${['all', '36', '31', '32', '33', '34', '35'].map((p) => '<button class="btn" data-prov="' + p + '" data-t="prov.' + p + '"></button>').join('')}</span>
      </span>
    </div>
    <div class="body jv-body">
      <p class="fbnote" id="jv-dist-fb" hidden></p>
      <p class="jv-cutwhy" id="jv-dist-acc"></p>
      <table class="t" id="jv-dist-table">
        <thead><tr>
          <th data-t="dist.name"></th>
          <th class="num" data-sort="cells" data-t="dist.cells"></th>
          <th class="num" data-sort="chance" data-t="dist.chance"></th>
          <th class="num" data-sort="exp" data-t="dist.exp"></th>
          <th class="num" data-sort="short" data-t="dist.short"></th>
          <th class="num" data-sort="seen" data-t="dist.seen"></th>
          <th></th>
        </tr></thead>
        <tbody></tbody>
      </table>
      <p class="note" data-t="dist.note"></p>
    </div>
  </div>`,
  model: `
  <div class="box">
    <div class="ph"><h2 data-t="model.title"></h2><span class="src" data-t="model.src"></span></div>
    <div class="body jv-body">
      <h3 class="first" data-t="adds.title"></h3>
      <table class="t" id="jv-adds"><thead><tr><th data-t="adds.when"></th><th data-t="adds.set"></th><th class="num" data-t="adds.m"></th><th class="num" data-t="adds.r"></th><th class="num" data-t="adds.d"></th><th class="num" data-t="adds.won"></th></tr></thead><tbody></tbody></table>
      <dl class="kv" id="jv-adds-kv"></dl>
      <div class="keyline"><span>AUC</span><b data-t="lead.model"></b><span class="rule" data-t="lead.rule"></span></div>
      <h3 data-t="side.tested"></h3>
      <table class="t jv-regions" id="jv-region-table">${regionHead}</table>
      <p class="note" data-t="tbl.note"></p>
      <h3 class="jv-later" data-t="later.title"></h3>
      <table class="t jv-regions jv-later" id="jv-later-table">${regionHead}</table>
      <p class="note jv-later" data-t="later.note"></p>
    </div>
  </div>
  <div class="box">
    <div class="ph"><h2 data-t="side.lead"></h2></div>
    <div class="body jv-body">
      <div id="jv-lead-chart"></div>
      <p class="note" data-t="lead.note"></p>
      <h3 data-t="imp.title"></h3>
      <div id="jv-imp"></div>
      <p class="note" data-t="imp.note"></p>
    </div>
  </div>`,
  evidence: `
  <div class="box">
    <div class="ph"><h2 data-t="ev.title"></h2></div>
    <div class="body jv-body">
      <h3 class="first" data-t="side.method"></h3>
      <table class="t kvt"><tbody id="jv-method"></tbody></table>
      <h3 data-t="ev.checks"></h3>
      <table class="t kvt"><tbody id="jv-checks"></tbody></table>
      <h3 data-t="side.limits"></h3>
      <table class="t kvt"><tbody id="jv-limits"></tbody></table>
      <h3><span data-t="envi.title"></span>, <span class="jv-th-year"></span></h3>
      <table class="t kvt"><tbody id="jv-impact"></tbody></table>
      <h3 data-t="cost.title"></h3>
      <table class="t kvt"><tbody id="jv-cost"></tbody></table>
    </div>
  </div>
  <div class="box">
    <div class="ph"><h2 data-t="ev.since"></h2></div>
    <div class="body jv-body">
      <table class="t" id="jv-since">
        <thead><tr><th></th><th data-t="ev.first"></th><th data-t="ev.now"></th></tr></thead>
        <tbody></tbody>
      </table>
      <p class="more"><a class="btn" id="jv-before" href="before/" data-t="ev.open"></a> <button class="btn" id="jv-pilot" type="button" data-t="ev.pilot"></button>
      <p class="more"><a class="btn" id="jv-repro" href="reproduce.html" data-t="ev.repro"></a> <a class="btn" id="jv-gt" href="groundtruth.html" data-t="ev.gt"></a> <a class="btn" id="jv-start" href="start.html" data-t="ev.start"></a></p>
      <h3 data-t="side.sources"></h3>
      <table class="t kvt"><tbody id="jv-sources"></tbody></table>
    </div>
  </div>`,
};

/* opts: panels {map, districts, model, evidence}, find {input, list}, base, lang(), showMap(), showDistricts(), openStudy() */
async function mount(opts) {
  BASE = opts.base || '';
  if (opts.lang) getLang = opts.lang;
  if (opts.openStudy) openStudy = opts.openStudy;
  host.showMap = opts.showMap || host.showMap;
  host.showDistricts = opts.showDistricts || host.showDistricts;
  if (opts.find && opts.find.input) initFind(opts.find.input, opts.find.list);
  Object.keys(HTML).forEach((k) => { opts.panels[k].innerHTML = HTML[k]; });
  const pilot = document.getElementById('jv-pilot');
  if (pilot) pilot.addEventListener('click', () => { if (openStudy) openStudy(); });
  S.cutoff = initialCut();
  applyText();
  const get = (f) => fetch(BASE + 'data/' + f).then((r) => r.json());
  [S.data, S.index, S.dist] = await Promise.all([get('java.json'), get('cells/index.json'), get('districts.json')]);
  /* The check of stated against seen chance for the 1 June version is kept in
     cells/chance_0601.json (same shape as java.json "chance"). */
  if (has0601() && !S.data.chance_0601) {
    try { S.data.chance_0601 = await get('cells/chance_0601.json'); } catch (e) { /* the 30 June check stays, with its note */ }
  }
  if (cutShown() === '0601') await loadDist0601();
  applyText();
  document.querySelectorAll('[data-cut]').forEach((b) => b.addEventListener('click', () => setCutoff(b.dataset.cut, true)));
  /* My field and other parts of the page follow the version through this event. */
  window.dispatchEvent(new CustomEvent('tg-cutoff', { detail: Object.assign(cutDetail(), { initial: true }) }));

  ['2023', '2026'].forEach((y) => $('dyear-' + y).addEventListener('click', () => setYear(Number(y))));
  document.querySelectorAll('#jv-prov button').forEach((b) => b.addEventListener('click', () => { S.prov = b.dataset.prov; drawDistricts(); }));
  $('dist-table').querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => { S.sort = th.dataset.sort; drawDistricts(); }));

  S.phone = window.matchMedia('(max-width: 768px), (pointer: coarse)').matches;
  showNote(t('note.loading'));
  try {
    await buildMap();
    const first = S.phone ? 'light' : 'overview';
    /* The first dots are drawn when their source is loaded. Checked on every
       source event and on a short timer, because the map's idle event waits
       for basemap tiles that may never arrive. */
    let done = false;
    const ready = () => {
      if (done || !S.map.getSource(first) || !S.map.isSourceLoaded(first)) return;
      done = true;
      S.map.off('sourcedata', ready); clearInterval(timer);
      if (!S.prog.n) showNote(null);
      if (S.phone && !S.adminAsked) { S.adminAsked = true; loadAdmin().catch(() => {}); }
    };
    const timer = setInterval(ready, 300);
    setTimeout(() => clearInterval(timer), 60000);
    S.map.on('sourcedata', ready); ready();
  } catch (err) {
    const gl = (() => { try { return !!document.createElement('canvas').getContext('webgl'); } catch (e) { return false; } })();
    $('map').innerHTML = '<div class="empty"><span class="tag">Map unavailable</span><p>' + (gl
      ? 'The map data could not be loaded. Check the connection and reload the page. The tables still work.'
      : 'This browser has WebGL turned off, so the map cannot be drawn. The tables and charts still work.') + '</p></div>';
    showNote(null);
    return;
  }
  $('mode-chance').addEventListener('click', () => setMode('chance'));
  $('tool-area').addEventListener('click', () => setTool(!S.tool));
  $('mode-rank').addEventListener('click', () => setMode('rank'));
  $('mode-outcome').addEventListener('click', () => setMode('outcome'));
  $('year-2023').addEventListener('click', () => setYear(2023));
  $('year-2026').addEventListener('click', () => setYear(2026));
  ['sat', 'street', 'dark', 'none'].forEach((k) => $('base-' + k).addEventListener('click', () => setBase(k)));
  $('zoom-all').addEventListener('click', () => S.map.fitBounds(JAVA_BOUNDS, { padding: 20, duration: 900 }));
  resize();
}

/* The map can be created while its tab is hidden. The first time it has a
   real size it is fitted to Java again. */
function resize() {
  if (!S.map) return;
  S.map.resize();
  /* A phone turned sideways: the box popup moves between sheet and popup. */
  if (boxPopOpen() && S.boxMode !== (boxSheet() ? 'sheet' : 'popup')) drawBoxPop();
  const el = $('map');
  if (!S.fitted && el && el.clientWidth > 0) {
    S.fitted = true;
    S.map.fitBounds(JAVA_BOUNDS, { padding: 20, duration: 0 });
  }
}

window.JavaMap = { mount, refresh: applyText, resize, state: S, cutoff: () => cutDetail(), setCutoff: (c) => setCutoff(c, true), openReport };
})();
