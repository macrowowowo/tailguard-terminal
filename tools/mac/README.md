# tools/mac: data refresh jobs for TailGuard Desa (run on the Mac)

These scripts download the live and satellite data that the static site shows.
They run on the Mac because they need BMKG, NOAA and Microsoft Planetary Computer,
which the build container cannot reach. The site itself never calls these
services. It only reads the JSON and PNG files that the scripts write into
`desa/data/`, and those files go to GitHub Pages with a normal `git push`.

Two folders on the Mac:

| What | Where |
|---|---|
| Site repo (this repo, github.com/macrowowowo/tailguard-terminal) | `~/Desktop/tailguard-terminal-site` |
| Original pipeline with its `.venv` and `src/*.py` | `~/Desktop/claudeproject` |

`fetch_live.py` uses only the Python standard library. Every other script runs
**inside the original project with its venv**, because it imports the project's
own code (`config.py`, `make_labels.py`, `fetch_region.py` ...). It does not copy
any thresholds.

The formats are fixed in `docs/DATA-CONTRACTS.md`.

---

## 0. Before anything: update the site clone

```bash
cd ~/Desktop/tailguard-terminal-site
git pull
SITE=~/Desktop/tailguard-terminal-site      # used in every command below
```

Each script has an offline check (`--dry-run`, `--plan` or `--selftest`). Run it
first. It costs nothing and catches a wrong folder at once.

---

## 1. BMKG forecast + El Niño status (about 1 minute, run every day)

```bash
cd $SITE
python3 tools/mac/fetch_live.py --dry-run     # lists the 32 desa URLs, no network
python3 tools/mac/fetch_live.py               # fetch
```

What it writes:
- `desa/data/live/bmkg/<kode>.json`: `{fetched_utc, kode, source:"BMKG", response:<raw BMKG JSON>}` for each desa with study fields (n > 0 in `wilayah.json`).
- `desa/data/live/oni.json`: the last 36 NOAA CPC ONI values.
- `desa/data/live/status.json`: which desa were fetched, skipped (cache < 6 h old) or failed, plus `last_success_utc`.

Rate limits: BMKG allows 60 requests/min per IP, and the script stays at 50/min.
A desa whose file is under 6 hours old is skipped, and `--force` overrides that.
If one desa fails, the run carries on and that desa's old file is kept.

Options: `--kode 32.12.30.2007 ...` fetches only those desa. `--kab 32.06`
fetches every desa in Kabupaten Tasikmalaya (about 350 requests, about 7 minutes).
`--skip-oni` and `--skip-bmkg` skip one source.

**Attribution is required.** Any screen that shows BMKG numbers must say
**"Sumber: BMKG"**. The ONI line should say "Sumber: NOAA CPC".

Optional automatic refresh every 6 hours (`crontab -e`):
```
0 */6 * * * cd ~/Desktop/tailguard-terminal-site && /usr/bin/python3 tools/mac/fetch_live.py >> /tmp/tg_live.log 2>&1
```
The cron job only writes the files. You still have to push them (step 6).

---

## 2. Kemajuan Tanam rendeng 2026/27 + fresh curves (5-15 min, 30-50 min the first time without seeding)

```bash
cd ~/Desktop/claudeproject
.venv/bin/python $SITE/tools/mac/fetch_rendeng.py --selftest                 # offline, must print SELFTEST OK
.venv/bin/python $SITE/tools/mac/fetch_rendeng.py --repo $SITE --dry-run     # STAC search only
.venv/bin/python $SITE/tools/mac/fetch_rendeng.py --repo $SITE               # real run
```

What it writes:
- `desa/data/rendeng_2026.json`: for each of the 1,600 fields, `status` (`tanam` / `belum` / `tidak_jelas`), `plant_date` and `vh_min_db`, plus `window`, `last_s1` and a `method` text.
- `desa/data/series26/<kode>.json`: VH and NDVI from 2025-06-01 to today, one file per desa, in the same shape as `series/`.
- `~/Desktop/claudeproject/data/provenance/tgdesa_rendeng_2026.json`: counts and settings.

How it works:
- The detector is `make_labels.detect_planting`, unchanged: VH is centred per orbit, smoothed with a 3-look rolling median, and the deepest dip counts only if VH rebounds by 2 dB or more within 60 days.
- Only the window changes. It opens on `--window-start 2026-10-01` and closes today.
- Sentinel-2 NDVI follows `fetch_optical.py`'s rules: SCL mask, cloud below 60% and the −1000 DN offset.
- Every acquisition is cached in `data/cache/tgdesa_*`, so an interrupted run carries on where it stopped. Just run it again.
- The caches are first seeded from `data/vh_timeseries_2026.csv` and `data/ndvi_timeseries_2026.csv`, so only newer images are downloaded. `--no-seed` turns this off.

Options:
- `--skip-series` does the radar part only.
- `--max-days 3` gives a quick timing probe.
- `--s1-start` and `--series-start` change the date ranges.

Re-run this once a week during rendeng. Each re-run only downloads the new
acquisitions.

---

## 3. Second site in Tasikmalaya

### 3a. Find the box and check for a 2023 failure signal (30-60 min)

```bash
cd ~/Desktop/claudeproject
.venv/bin/python $SITE/tools/mac/tasik_scan.py --repo $SITE --dry-run        # offline: extent, window count
.venv/bin/python $SITE/tools/mac/tasik_scan.py --repo $SITE                  # scan + 2023 check for the top 3
```

The scan slides a 0.09° window (about 10 km) at a 0.02° stride over Kabupaten
Tasikmalaya. The extent comes from `tools/ref/kel_32.06.sql`, and windows that
are less than 60% inside the kabupaten are skipped. Each window is scored like
`src/scan_aoi.py`: WorldCover cropland fraction × km of OSM irrigation canal.

For the top 3 distinct boxes, the script then fetches Sentinel-2 at 100 m for the
2022 and 2023 dry seasons with `fetch_region.fetch_s2` and applies the project's
failure rule per cropland pixel.

Output: `tools/mac/out/tasik_candidates.json` and a ranked table. Each box gets
`signal_2023.verdict` and `failure_rate_2023`. **Pick a box with mapped canals
AND a 2023 failure signal.**

Options:
- `--skip-signal` runs the scan only.
- `--with-kota` also includes Kota Tasikmalaya.
- `--pattern` sets the canal-name regex.

### 3b. Run the full original pipeline on the chosen box

`config.py` hard-codes the AOI and the output paths. `site_pipeline.py`
patches them in memory, so nothing in Indramayu's `data/` or `results/` is
touched, and then runs the unchanged scripts:

```bash
cd ~/Desktop/claudeproject
.venv/bin/python $SITE/tools/mac/site_pipeline.py --repo $SITE --site tasik --from-candidates 1 --dry-run
.venv/bin/python $SITE/tools/mac/site_pipeline.py --repo $SITE --site tasik --from-candidates 1
# or: --bbox 108.12,-7.44,108.21,-7.35
# later, if the canal network is mapped:   --steps canal_features train_model
```

- Default steps: `make_aoi sample_points fetch_optical fetch_radar make_labels`. Expect about 1.5-2.5 hours, mostly `fetch_optical`, which resumes if interrupted.
- Outputs go to `~/Desktop/claudeproject/sites/tasik/`. Read `results/labels_summary.json` first: it has `failure_rate` and `outcome_counts`. The 1,600 fields are in `data/labels.csv`.
- Point ids become `T0001...`, so they can never collide with Indramayu's `P0001...`.
- Every threshold and date window is the same as Indramayu's.

---

## 4. Kemajuan Tanam Jawa Barat at 100 m (unvalidated): about 1.5-2 h in 4 parallel windows, 3-6 h in sequence

```bash
cd ~/Desktop/claudeproject
.venv/bin/python $SITE/tools/mac/westjava_region.py --plan                    # offline: the 2x2 tiles
.venv/bin/python $SITE/tools/mac/westjava_region.py --selftest                # vectorised detector == make_labels
.venv/bin/python $SITE/tools/mac/westjava_region.py --dry-run                 # STAC counts + time estimate
# then one tile per Terminal window (all four at once is fine):
.venv/bin/python $SITE/tools/mac/westjava_region.py --repo $SITE --tile r0c0
.venv/bin/python $SITE/tools/mac/westjava_region.py --repo $SITE --tile r0c1
.venv/bin/python $SITE/tools/mac/westjava_region.py --repo $SITE --tile r1c0
.venv/bin/python $SITE/tools/mac/westjava_region.py --repo $SITE --tile r1c1
# when all four have finished (each tile also exports what is done so far):
.venv/bin/python $SITE/tools/mac/westjava_region.py --repo $SITE --export-only   # add --downscale 2 if > 8 MB
```

What it writes: `desa/data/region_jabar/index.json` plus `tanam_status_<tile>.png`,
`tanam_hari_<tile>.png` and `cropland_frac_<tile>.png`. The format is the same
`tailguard-region-png-v1` as `web/data/region`, with one tile entry per PNG
(`col_offset` and `row_offset`).

The header carries `"validated": false` and a `status_note`. The app must show
it as **"belum divalidasi"**, with only the Indramayu box marked **"diuji di
lapangan"**.

Work files are in `~/Desktop/claudeproject/data/region/jabar/`: a VH cache of
about 0.2 GB per tile, which you can delete afterwards, plus the per-tile
results.

`--max-acq 2` gives a timing probe. `--grid 3x3` makes smaller tiles if memory is
tight. Re-running a tile resumes.

---

## 5. Look before you push

```bash
cd $SITE
python3 -m http.server 8000      # open http://localhost:8000/desa/ and check the screens
git status --short desa/data | head
du -sh desa/data/*               # region_jabar should stay under ~8 MB
```

## 6. Publish

```bash
cd ~/Desktop/tailguard-terminal-site
git pull --rebase
git add desa/data tools/mac/out
git commit -m "Data refresh $(date +%Y-%m-%d): BMKG, ONI, rendeng 2026/27"
git push
```

GitHub Pages updates within a minute or two.

## Order and how often

| When | Run |
|---|---|
| Daily (or by cron) | 1 → 6 |
| Weekly in rendeng | 2 → 6 |
| Once, now | 3a → choose → 3b (results stay in the project, nothing to push except `tools/mac/out`) |
| Once, before the final | 4 → 6 (repeat in January for an update) |
