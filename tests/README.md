# TailGuard tests

End-to-end tests (Playwright, Chromium) and unit tests for the static site.
Nothing is built. The runner starts no server: it tests whatever is served at `--base`.

## Run locally

```bash
# 1. serve the site (any static server works)
python3 -m http.server 8101 &

# 2. all end-to-end tests, desktop 1280x800 and phone 360x740, EN and ID, then the unit tests
node tests/run.js

# one test, or every test whose name starts with a prefix
node tests/run.js --only inv.desa.bmkg
node tests/run.js --only inv.pilot,bug.a-same-level

# one variant only
node tests/run.js --only basemap --variant mobile-id

# list the tests
node tests/run.js --list

# unit tests alone
node --test "tests/unit/*.test.js"
```

`require('playwright')` must resolve (a global install is enough, or `npm install` with the
`package.json` at the repo root, then `npx playwright install chromium`).

Options

| Option | Meaning |
|---|---|
| `--base URL` | Site to test, default `http://localhost:8101/` (or `TG_BASE`). The live site works too |
| `--only a,b` | Run tests whose name is or starts with `a` or `b` |
| `--variant desktop-en,mobile-id` | Limit the four variants |
| `--workers N` | Parallel browser contexts, default 2. Each map page needs about 300 MB. The phone speed test always runs alone at the end |
| `--block-external` | Abort every request to another host. Handy offline, and shows how the site behaves with no network beyond its own |
| `--json file` | Write all results, notes and warnings as JSON |
| `--artifacts dir` | Where failure screenshots go (default the system temp folder) |
| `--no-unit` | Skip the unit tests |

Output: one line per run while it goes, then a table (PASS, WARN = pass with warnings, FAIL,
SKIP, `-` = not run in that variant), the failure reasons, notes and warnings, and the list of
external hosts that failed. Exit code 1 when anything fails, 2 when no site answers at `--base`.

## In CI

`.github/workflows/tests.yml` runs on every pull request and on pushes to main. It installs
Playwright with `npx playwright install --with-deps chromium`, serves the checkout with
`python3 -m http.server 8101`, runs the unit tests and then `node tests/run.js`. The JSON results
and failure screenshots are uploaded as the `test-results` artifact.

## What is tested

| Group | Tests |
|---|---|
| `menu.*`, `routes.*`, `desa.header` | Main menu order and labels from the shared contract, `#map #districts #pilot #pilot/<sub> #field #model #evidence`, legacy `#1`..`#5 #field #sawah`, keys 1-8, Desa header with the same 8 items and EN/ID |
| `inv.*` | One test per row of the feature inventory (STEP0.md): reachable from the main menu in at most 2 clicks from a fresh start page, and visibly rendered. Typing in a search box, pinch-zoom (done with `jumpTo`), dragging a box and a saved field from an earlier visit do not count as clicks |
| `bug.a-same-level` | A band-3 cell (read from the served cell files) gives the same chance, rank and main reason on the map cell card and in My field, never "Low" |
| `bug.a-field-1june` | My field on the default 1 June version gives reasons and quotes the 1 June score of its region from `java.json` |
| `map2.first-view`, `map2.area-panel` | The map opens on Rank with the season line. The Selected area rows match a new count of the cell file, a box with few shortfall cells says so, places are in order, CSV rows fit the header |
| `extras.links`, `extras.pilot-csv` | Every own link on the four standalone pages opens a file. The pilot CSV holds one season only |
| `desa2.import` | A wrong file adds nothing, damaged rows are skipped and counted, a semicolon file works, GeoJSON has no point at 0, 0 |
| `bug.b-search-on-field` | Searching a kecamatan while on My field stays on My field and places the field |
| `bug.c-sw` | `GET /sw.js` is 200 and a service worker registers on the main site (manifest checked as a warning) |
| `bug.d-mobile-speed` | Phone only. CDP throttling 1.6 Mbps down, 150 ms latency, cache off. Cells must draw within 4 s after DOMContentLoaded, and a progress bar (`[role=progressbar]` or `<progress>`) must show before them. Times from navigation start are printed too |
| `bug.e-cost` | Every line in served HTML/JS (entry pages, every script they load, README.md, js/level.js) that states a per-season compute cost says US$7 and Rp 129,000 / Rp 129.000. Evidence shows it in the test language |
| `bug.f-text-rule` | Colons, semicolons and em dashes in visible text of every main tab and pilot sub-tab. Warnings only for now. Times, URLs and ratios are allowed |
| `bug.lang-early` | Pressing EN/ID while the page is still loading throws no error |
| `basemap.*` | `server.arcgisonline.com` blocked: the Java map still draws cells and district borders and is not blank, and the My field map (Pick on the map) is not blank. Blank = one colour over 90% of the map's centre |
| `console.*` | Every tab and page. Fails on page errors, console errors from our own origin, failed own requests and own HTTP 4xx/5xx. External hosts are listed, never failed |
| `unit.level` | `tests/unit/level.test.js`, `js/level.js` loaded in Node with a fake `window`. Skipped while the file does not exist |

## Selector contract

The tests use these ids and routes. Keep them, or change the test in the same pull request.

Main site
- Menu `#tabs`, items in order: buttons with `data-panel` (`panel-java`, `panel-jdist`, `panel-jfield`,
  `panel-jmodel`, `panel-jevid`), the pilot as `data-group="indramayu"` (or a link to `#pilot`),
  Desa as a link to `desa/`, Data as a link to `data.html`. A `data-route="<key>"` attribute on any
  item overrides the guess. A folded phone menu needs a toggle with `aria-controls="tabs"`.
- Panels `.panel[data-active="true"]` for the open one. Pilot sub-tabs `#subtabs [data-panel]`,
  panels `panel-map panel-book panel-field panel-area panel-context panel-model panel-evidence`,
  each with an `h2`.
- `#lang-en`, `#lang-id`, `#notes-toggle`, `#theme-toggle`, `#export-csv` (shown with the pilot open),
  `#find-input`, `#find-list li[data-go]`.
- Java map: `window.JavaMap.state.map` (MapLibre map), cell layers with ids starting `dots-`
  (a light phone overview may use `overview*` or `cells*`), `kab-line` and source `kab` for district
  borders, `kec-fill` for clicks, `.place` for place names. `#jv-sel` cell card with `dt`/`dd`
  pairs whose labels start with Chance / Peluang and Rank / Peringkat, the reason in the `dd` after
  Raised / Menaikkan; `.advice`, `#jv-share-wa`, `#jv-share-print`. `#jv-tool-area`, `#jv-area`
  with `[data-exp=wa|csv|geojson|gpx|print]`. `#jv-dist-table`, `#jv-region-table`, `#jv-adds`,
  `#jv-imp`, `#jv-method #jv-checks #jv-limits #jv-impact #jv-cost`, `#jv-pilot`, `#jv-before`.
- My field: `#sw-body h1`, `#sw-gps`, `#sw-mapbtn`, `#sw-map` (map container), `#sw-card` (card text
  must contain the same chance, rank and reason strings as the map card), `.sw-ask summary` and
  `[data-q]` questions, `.sw-uji summary`, `#sw-uji`. The saved point stays in
  `localStorage['tgd-sawah']` as `{lat, lon}`; a search on My field updates it or puts a
  `.maplibregl-marker` on `#sw-map`.
- Phone loading: a `[role=progressbar]` or `<progress>` element while the cells load.

Desa app (`desa/`)
- Header menu `#tabs` or `header nav` with the same 8 items (links `../#map` ... `../data.html`, Desa
  as `./`), and `#lang-en`/`#lang-id` or the `#lang` toggle. Language kept in `localStorage['tgd-lang']`
  (the tests also set `tailguard-lang`).
- `#boot` hidden when ready. Home `#v-beranda` with a search `input[type=search]`, village list
  `#results [data-kode]`, El Niño `#oni`, and visible links to `#cek`, `#tentang`, `#jawa`.
- Village `#v-desa`, sub-tabs `[data-sub=visit|plant|wx|share]`, `#sub-visit [data-field]`, a map
  canvas in `#v-desa`, `#sub-plant`, `#sub-wx .wx .card` (one per day), `#sub-share a[href^="https://wa.me/"]`,
  `#s-print`. Field page `#v-lahan` / `#f-body`. Check `#v-cek` with `#c-new`. Metode `#v-tentang` / `#about`.
  Java view `#v-jawa` / `#j-body`.
- Header search on the main site: a hit for a pilot village (e.g. Sukamulya) opens
  `desa/#desa/32.12.30.2007`.

Shared function: `js/level.js` defines `window.TGLevel` and must load without a DOM. The unit test
uses the first of `describe forCell cell of level get info` that accepts a cell such as
`({p: band, q: rankFifth, why: {up, dn}}, lang)` or `({band, rank, up, dn}, lang)`.
