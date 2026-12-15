#!/usr/bin/env python3
"""Kemajuan Tanam rendeng 2026/27 for the 1,600 study fields, plus fresh curves.

Runs on the Mac INSIDE the original project, with its venv, because it imports
the project's own code (src/config.py, src/make_labels.py) instead of copying
thresholds:

  cd ~/Desktop/claudeproject
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/fetch_rendeng.py \
      --repo ~/Desktop/tailguard-terminal-site --dry-run      # STAC search only
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/fetch_rendeng.py \
      --repo ~/Desktop/tailguard-terminal-site               # the real run
  .venv/bin/python .../fetch_rendeng.py --selftest            # offline detector test

WHAT IT WRITES (formats in docs/DATA-CONTRACTS.md)
  <repo>/desa/data/rendeng_2026.json
      {generated_utc, window: [start, end], last_s1, method,
       fields: {point_id: {status, plant_date, vh_min_db}}}
      status  tanam        transplanting detected inside the window
              belum        enough radar looks in the window, no transplanting signal
              tidak_jelas  too few looks, or a flooding dip so recent that the
                           canopy rebound that confirms it cannot have happened yet
  <repo>/desa/data/series26/<kode>.json
      {point_id: {vh: [[date, dB]...], ndvi: [[date, ndvi]...]}}, 2025-06-01 to today,
      same shape as desa/data/series/.
  <project>/data/provenance/tgdesa_rendeng_2026.json   counts and settings, for the log.

THE DETECTOR IS THE PROJECT'S, UNCHANGED
  * VH is centred on each field's own median within each relative orbit
    (make_labels.centre_vh_by_orbit), over the radar looks from --s1-start
    (default 2026-06-01) to today.
  * make_labels.detect_planting is called as is: rolling median over
    VH_SMOOTH_WINDOW (3) looks, deepest dip inside the search window, accepted
    only if VH rebounds by >= VH_MIN_REBOUND_DB (2.0 dB) within
    REBOUND_WINDOW_DAYS (60). The only change is the window: --window-start
    (default 2026-10-01, start of rendeng) to today, instead of the dry-season
    DOY 150-243. Days are counted from 1 January of the --s1-start year so a
    window that runs into 2027 still works.
  * The one addition is the "tidak_jelas" split, which the retrospective
    detector never needed: a field whose deepest dip is in the last
    RECENT_DIP_DAYS days and is at least VH_MIN_REBOUND_DB deep has probably
    just been flooded, but the confirming rebound cannot be seen yet.

IMAGERY
  Sentinel-1 RTC VH and Sentinel-2 L2A from Microsoft Planetary Computer with
  anonymous signed URLs (no key). Each acquisition is read once for the AOI
  (config.aoi_bbox(), 20 m, config.METRIC_CRS), sampled at the 1,600 points and
  cached to <project>/data/cache/tgdesa_*/ the moment it is read, so an
  interrupted run resumes. STAC searches back off on HTTP 429; signatures are
  refreshed when less than 7 minutes remain (they last 45 minutes).
  Sentinel-2 uses fetch_optical.py's rules exactly: SCL classes SCL_VALID, scene
  cloud < S2_MAX_CLOUD, and the -1000 DN offset when processing baseline >= 04.00.
  By default the caches are first seeded from data/vh_timeseries_2026.csv and
  data/ndvi_timeseries_2026.csv (already fetched for transfer_2026.py), so only
  newer acquisitions are downloaded. --no-seed downloads everything.

RUN TIME (estimate, home broadband): with seeding, 5-15 minutes. Without
seeding, about 150-180 S1 and 150-200 S2 acquisition dates at 3-8 s each,
i.e. 30-50 minutes.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import sys
import time
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tg_project as tg  # noqa: E402

for _k, _v in {"GDAL_HTTP_TIMEOUT": "30", "GDAL_HTTP_CONNECTTIMEOUT": "15",
               "GDAL_HTTP_MAX_RETRY": "5", "GDAL_HTTP_RETRY_DELAY": "2",
               "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "VSI_CACHE": "TRUE"}.items():
    os.environ.setdefault(_k, _v)

RECENT_DIP_DAYS = 30      # see "tidak_jelas" above
MIN_WINDOW_OBS = 3        # same as detect_planting's own minimum inside the window
SEASON_LABEL = "rendeng 2026/27"


# --------------------------------------------------------------------------
# Points
# --------------------------------------------------------------------------
def load_fields(repo: Path) -> list[dict]:
    f = json.loads((repo / "desa" / "data" / "fields.json").read_text(encoding="utf-8"))
    return [{"id": x["id"], "lon": float(x["lon"]), "lat": float(x["lat"]), "desa": x.get("desa")}
            for x in f]


def project_points(fields, crs):
    import numpy as np
    from pyproj import Transformer

    tr = Transformer.from_crs("EPSG:4326", crs, always_xy=True)
    e, n = tr.transform([p["lon"] for p in fields], [p["lat"] for p in fields])
    return np.asarray(e), np.asarray(n)


# --------------------------------------------------------------------------
# Download, one acquisition at a time, cached
# --------------------------------------------------------------------------
class Sampler:
    """Reads one acquisition over the AOI and samples it at the points."""

    def __init__(self, cfg, fields, cache_dir: Path):
        self.cfg = cfg
        self.ids = [p["id"] for p in fields]
        self.east, self.north = project_points(fields, cfg.METRIC_CRS)
        self.bbox = cfg.aoi_bbox()
        self.cache = cache_dir
        cache_dir.mkdir(parents=True, exist_ok=True)

    def _load(self, items, bands, resolution, stac_cfg=None):
        import odc.stac

        kw = dict(bands=bands, bbox=self.bbox, crs=self.cfg.METRIC_CRS, resolution=resolution,
                  groupby="solar_day", chunks={})
        if stac_cfg:
            kw["stac_cfg"] = stac_cfg
        ds = odc.stac.load(items, **kw)
        return ds.isel(time=0).compute()

    def pixels(self, snap):
        from geo_utils import point_pixel_indices

        return point_pixel_indices(snap, self.east, self.north)


def run_days(kind: str, groups: dict, refresh, read_one, cache_dir: Path, done_keys: set,
             max_days: int | None):
    """Walk acquisition groups oldest first; read_one(items, key) -> DataFrame, cached as CSV."""
    todo = [k for k in sorted(groups) if k not in done_keys and not (cache_dir / f"{k}.csv").exists()]
    if max_days:
        todo = todo[:max_days]
    print(f"{kind}: {len(groups)} acquisitions in range, {len(todo)} to download", flush=True)
    t0 = time.time()
    failed = []
    for i, key in enumerate(todo, 1):
        items = groups[key]
        ok = False
        for attempt in range(3):
            left = tg.signature_seconds_left(items)
            if attempt or (left is not None and left < tg.TOKEN_SAFETY_SECONDS):
                fresh = refresh(key)
                if fresh:
                    items = groups[key] = fresh
            try:
                df = read_one(items, key)
                df.to_csv(cache_dir / f"{key}.csv", index=False)
                ok = True
                break
            except (NameError, TypeError, AttributeError):
                raise
            except Exception as exc:  # noqa: BLE001
                wait = 30 * (attempt + 1) if tg.is_rate_limited(exc) else 5
                print(f"    {key} read error ({repr(exc)[:100]}), retry in {wait} s", flush=True)
                time.sleep(wait)
        if not ok:
            failed.append(key)
        rate = (time.time() - t0) / i
        print(f"  [{i}/{len(todo)}] {kind} {key} {'ok' if ok else 'FAILED'}  "
              f"({rate:.1f} s each, ~{rate * (len(todo) - i) / 60:.0f} min left)", flush=True)
    return failed


def fetch_s1(cfg, sampler: Sampler, start: str, end: str, dry: bool, max_days, seeded: set):
    import numpy as np
    import pandas as pd
    from geo_utils import stac_client

    cat = stac_client()
    coll, items = None, []
    for c in cfg.S1_COLLECTIONS:          # same preference as fetch_radar.pick_collection
        try:
            items = tg.stac_items(cat, c, collections=[c], bbox=sampler.bbox, datetime=f"{start}/{end}")
        except Exception as exc:  # noqa: BLE001
            print(f"collection {c} failed - {repr(exc)[:100]}; trying next")
            continue
        if items:
            coll = c
            break
    if not items:
        raise RuntimeError("no Sentinel-1 items for the AOI")
    groups = defaultdict(list)
    for it in items:
        groups[f"{tg.solar_date(it)}_{it.properties.get('sat:relative_orbit')}"].append(it)
    groups = dict(groups)
    done = {k for k in groups if k.split("_")[0] in seeded}
    print(f"Sentinel-1 '{coll}' {start}..{end}: {len(items)} items, {len(groups)} (date, orbit) "
          f"acquisitions, {len(done)} covered by seeded dates")
    if dry:
        n_c = sum(1 for k in groups if k in done or (sampler.cache / f"{k}.csv").exists())
        print(f"  dry-run: {len(groups) - n_c} would be downloaded")
        return coll, []

    stac_cfg = {coll: {"assets": {"vh": {"data_type": "float32", "nodata": 0},
                                  "vv": {"data_type": "float32", "nodata": 0}}},
                "*": {"warnings": "ignore"}}

    def refresh(key):
        day = key.split("_")[0]
        d0 = (dt.date.fromisoformat(day) - dt.timedelta(days=1)).isoformat()
        got = tg.stac_items(cat, f"S1 {key}", collections=[coll], bbox=sampler.bbox,
                            datetime=f"{d0}T00:00:00Z/{day}T23:59:59Z")
        return [i for i in got
                if f"{tg.solar_date(i)}_{i.properties.get('sat:relative_orbit')}" == key]

    def read_one(its, key):
        snap = sampler._load(its, ["vh"], cfg.S1_RESOLUTION_M, stac_cfg)
        row, col = sampler.pixels(snap)
        lin = snap["vh"].values[row, col].astype("float64")
        lin = np.where(lin > 0, lin, np.nan)          # 0 is nodata in RTC (fetch_radar.py)
        vh_db = 10.0 * np.log10(lin)
        return pd.DataFrame({"point_id": sampler.ids, "date": key.split("_")[0],
                             "vh_db": np.round(vh_db, 3),
                             "relative_orbit": its[0].properties.get("sat:relative_orbit"),
                             "orbit_state": its[0].properties.get("sat:orbit_state")})

    failed = run_days("S1", groups, refresh, read_one, sampler.cache, done, max_days)
    return coll, failed


def fetch_s2(cfg, sampler: Sampler, start: str, end: str, dry: bool, max_days, seeded: set):
    import numpy as np
    import pandas as pd
    from geo_utils import stac_client

    cat = stac_client()
    q = {"eo:cloud_cover": {"lt": cfg.S2_MAX_CLOUD}}
    items = tg.stac_items(cat, "S2", collections=[cfg.S2_COLLECTION], bbox=sampler.bbox,
                          datetime=f"{start}/{end}", query=q)
    groups = defaultdict(list)
    for it in items:
        groups[tg.solar_date(it)].append(it)
    groups = dict(groups)
    done = {k for k in groups if k in seeded}
    print(f"Sentinel-2 {start}..{end}: {len(items)} items (cloud < {cfg.S2_MAX_CLOUD}%), "
          f"{len(groups)} dates, {len(done)} seeded")
    if dry:
        n_c = sum(1 for k in groups if k in done or (sampler.cache / f"{k}.csv").exists())
        print(f"  dry-run: {len(groups) - n_c} would be downloaded")
        return []

    def _baseline(v):
        try:
            return float(v)
        except (TypeError, ValueError):
            return 0.0

    def refresh(day):
        d0 = (dt.date.fromisoformat(day) - dt.timedelta(days=1)).isoformat()
        got = tg.stac_items(cat, f"S2 {day}", collections=[cfg.S2_COLLECTION], bbox=sampler.bbox,
                            datetime=f"{d0}T00:00:00Z/{day}T23:59:59Z", query=q)
        return [i for i in got if tg.solar_date(i) == day]

    def read_one(its, day):
        # fetch_optical.py, line for line: -1000 offset for baseline >= 04.00,
        # SCL_VALID mask, reflectance = (DN + offset) / 10000.
        off = -1000.0 if max(_baseline(i.properties.get("s2:processing_baseline")) for i in its) >= 4.0 else 0.0
        snap = sampler._load(its, list(cfg.S2_BANDS), cfg.S2_RESOLUTION_M)
        row, col = sampler.pixels(snap)
        red_dn = snap["B04"].values[row, col].astype("float64")
        nir_dn = snap["B08"].values[row, col].astype("float64")
        scl = snap["SCL"].values[row, col]
        red = (red_dn + off) / 10000.0
        nir = (nir_dn + off) / 10000.0
        valid = np.isin(scl, cfg.SCL_VALID) & (red_dn > 0) & (nir_dn > 0) & (red > 0) & (nir > 0)
        denom = nir + red
        ndvi = np.where(valid & (denom > 0), (nir - red) / np.where(denom == 0, 1, denom), np.nan)
        return pd.DataFrame({"point_id": sampler.ids, "date": day, "ndvi": np.round(ndvi, 4),
                             "scl": scl})

    return run_days("S2", groups, refresh, read_one, sampler.cache, done, max_days)


def seed_cache(csv: Path, cache_dir: Path, start: str, end: str, value_col: str, ids: set) -> set:
    """Copy dates already fetched by the original pipeline into the cache. Returns the dates."""
    import pandas as pd

    marker = cache_dir / "_seeded_dates.json"
    if marker.exists():
        return set(json.loads(marker.read_text()))
    if not csv.exists():
        print(f"  (no {csv.name} to seed from)")
        return set()
    df = pd.read_csv(csv)
    df["date"] = df["date"].astype(str).str[:10]
    df = df[(df["date"] >= start) & (df["date"] <= end) & df["point_id"].isin(ids)]
    if df.empty:
        return set()
    # The last date in an old file may have been published only partly; re-fetch it.
    last = df["date"].max()
    df = df[df["date"] < last]
    dates = sorted(df["date"].unique())
    cache_dir.mkdir(parents=True, exist_ok=True)
    keep = [c for c in ("point_id", "date", value_col, "relative_orbit", "orbit_state", "scl")
            if c in df.columns]
    for d, g in df.groupby("date"):
        g[keep].to_csv(cache_dir / f"seed_{d}.csv", index=False)
    marker.write_text(json.dumps(dates))
    print(f"  seeded {len(dates)} dates from {csv.name} ({dates[0]}..{dates[-1]})")
    return set(dates)


def read_cache(cache_dir: Path, value_col: str):
    import pandas as pd

    files = sorted(cache_dir.glob("*.csv"))
    if not files:
        return pd.DataFrame(columns=["point_id", "date", value_col])
    df = pd.concat([pd.read_csv(f) for f in files], ignore_index=True)
    df["date"] = df["date"].astype(str).str[:10]
    return df.dropna(subset=[value_col])


# --------------------------------------------------------------------------
# Detection
# --------------------------------------------------------------------------
def classify(vh, s1_start: str, window_start: str, window_end: str, ids: list[str]) -> dict:
    """status / plant_date / vh_min_db per point, using make_labels as is."""
    import numpy as np
    import pandas as pd
    from config import VH_MIN_REBOUND_DB, VH_SMOOTH_WINDOW
    from make_labels import centre_vh_by_orbit, detect_planting

    base = dt.date(dt.date.fromisoformat(s1_start).year, 1, 1)
    vh = vh[(vh["date"] >= s1_start) & (vh["date"] <= window_end)].copy()
    vh["relative_orbit"] = vh["relative_orbit"].fillna(-1)
    vh = centre_vh_by_orbit(vh)
    d = pd.to_datetime(vh["date"]).dt.date
    vh["year"] = base.year                      # one "season year" so detect_planting
    vh["doy"] = [(x - base).days + 1 for x in d]  # can look across 31 December
    lo = (dt.date.fromisoformat(window_start) - base).days + 1
    hi = (dt.date.fromisoformat(window_end) - base).days + 1

    out = {}
    by = dict(tuple(vh.groupby("point_id")))
    for pid in ids:
        g = by.get(pid)
        rec = {"status": "tidak_jelas", "plant_date": None, "vh_min_db": None}
        if g is None or len(g) < 6:
            out[pid] = rec
            continue
        doy_p, _reb = detect_planting(g, base.year, lo, hi)
        # Re-derive the dip exactly as detect_planting does, to report its VH.
        s = g.sort_values("doy")
        sm = s["vh_anom"].rolling(VH_SMOOTH_WINDOW, center=True, min_periods=1).median().to_numpy()
        doy = s["doy"].to_numpy()
        win = (doy >= lo) & (doy <= hi)
        if win.sum() < MIN_WINDOW_OBS:
            out[pid] = rec
            continue
        idx = np.nonzero(win)[0]
        i_min = idx[np.argmin(sm[idx])]
        rec["vh_min_db"] = round(float(s["vh_db"].to_numpy()[i_min]), 2)
        if np.isfinite(doy_p):
            rec["status"] = "tanam"
            rec["plant_date"] = (base + dt.timedelta(days=int(doy_p) - 1)).isoformat()
        elif (doy[-1] - doy[i_min]) <= RECENT_DIP_DAYS and sm[i_min] <= -VH_MIN_REBOUND_DB:
            rec["status"] = "tidak_jelas"      # just flooded? rebound not observable yet
        else:
            rec["status"] = "belum"
        out[pid] = rec
    return out


def method_text(cfg, s1_start, window_start, coll) -> str:
    from make_labels import REBOUND_WINDOW_DAYS

    return (f"Sentinel-1 ({coll}) VH, 20 m, sampled at each field. VH is centred on the field's own "
            f"median per relative orbit (looks from {s1_start}). Transplanting = the deepest "
            f"{cfg.VH_SMOOTH_WINDOW}-look rolling-median VH dip on or after {window_start} that is "
            f"followed within {REBOUND_WINDOW_DAYS} days by a rebound of at least "
            f"{cfg.VH_MIN_REBOUND_DB} dB (the project's detector, make_labels.detect_planting, "
            f"unchanged). 'belum' = at least {MIN_WINDOW_OBS} looks in the window and no such dip; "
            f"'tidak_jelas' = too few looks, or a dip in the last {RECENT_DIP_DAYS} days whose "
            f"rebound cannot be seen yet. Validated on the 2023 dry season only; for {SEASON_LABEL} "
            f"it is a live estimate, not yet checked in the field.")


# --------------------------------------------------------------------------
# Outputs
# --------------------------------------------------------------------------
def write_series(repo: Path, fields, vh, ndvi, start, end) -> int:
    out_dir = repo / "desa" / "data" / "series26"
    vh = vh[(vh["date"] >= start) & (vh["date"] <= end)]
    ndvi = ndvi[(ndvi["date"] >= start) & (ndvi["date"] <= end)]
    vh_by = {pid: sorted({(d, round(float(v), 3)) for d, v in zip(g["date"], g["vh_db"])})
             for pid, g in vh.groupby("point_id")}
    nd_by = {pid: sorted({(d, round(float(v), 4)) for d, v in zip(g["date"], g["ndvi"])})
             for pid, g in ndvi.groupby("point_id")}
    by_desa = defaultdict(list)
    for p in fields:
        if p["desa"]:
            by_desa[p["desa"]].append(p["id"])
    for kode, pids in by_desa.items():
        chunk = {}
        for pid in pids:
            rec = {}
            if pid in vh_by:
                rec["vh"] = [[d, v] for d, v in vh_by[pid]]
            if pid in nd_by:
                rec["ndvi"] = [[d, v] for d, v in nd_by[pid]]
            chunk[pid] = rec
        tg.write_json(out_dir / f"{kode}.json", chunk, compact=True)
    return len(by_desa)


def selftest() -> int:
    """Synthetic VH curves through the real make_labels.detect_planting. No network."""
    import numpy as np
    import pandas as pd

    rng = np.random.default_rng(1)
    s1_start, w0, w1 = "2026-06-01", "2026-10-01", "2026-12-15"
    dates = pd.date_range(s1_start, w1, freq="6D").strftime("%Y-%m-%d").tolist()
    rows = []
    for pid, kind in [("A", "planted_oct"), ("B", "never"), ("C", "flooded_now"), ("D", "few")]:
        for i, d in enumerate(dates):
            t = pd.Timestamp(d)
            v = -16.0 + rng.normal(0, 0.4)
            if kind == "planted_oct":
                dd = (t - pd.Timestamp("2026-10-20")).days
                v += -7.0 if 0 <= dd < 18 else (min(dd - 18, 50) * 0.15 if dd >= 18 else 0)
            if kind == "flooded_now" and t >= pd.Timestamp("2026-12-02"):
                v -= 7.0
            if kind == "few" and i % 5:
                continue
            rows.append({"point_id": pid, "date": d, "vh_db": v, "relative_orbit": 98 + (i % 2)})
    out = classify(pd.DataFrame(rows), s1_start, w0, w1, ["A", "B", "C", "D", "E"])
    for k, v in out.items():
        print(k, v)
    exp = {"A": "tanam", "B": "belum", "C": "tidak_jelas", "D": "tidak_jelas", "E": "tidak_jelas"}
    bad = {k: (out[k]["status"], e) for k, e in exp.items() if out[k]["status"] != e}
    pd_a = out["A"]["plant_date"] or ""
    if not ("2026-10-18" <= pd_a <= "2026-11-08"):
        bad["A_date"] = (pd_a, "flooded 2026-10-20..11-06")
    print("SELFTEST", "OK" if not bad else f"FAILED {bad}")
    return 0 if not bad else 1


def main() -> int:
    today = dt.date.today().isoformat()
    ap = argparse.ArgumentParser(description="Rendeng 2026/27 transplanting + series26 for the study fields.")
    ap.add_argument("--repo", default=str(tg.SITE_REPO_DEFAULT), help="site repo root")
    ap.add_argument("--project", default=None, help="original project root (default: current dir)")
    ap.add_argument("--s1-start", default="2026-06-01", help="radar looks used for centring")
    ap.add_argument("--window-start", default="2026-10-01", help="transplanting search opens")
    ap.add_argument("--end", default=today, help="last date (default today)")
    ap.add_argument("--series-start", default="2025-06-01", help="series26 start")
    ap.add_argument("--skip-series", action="store_true", help="no Sentinel-2, no series26")
    ap.add_argument("--no-seed", action="store_true", help="do not seed caches from *_2026.csv")
    ap.add_argument("--max-days", type=int, help="download at most this many acquisitions per sensor (test)")
    ap.add_argument("--dry-run", action="store_true", help="STAC searches only; no pixel reads, no writes")
    ap.add_argument("--selftest", action="store_true", help="offline detector test on synthetic curves")
    a = ap.parse_args()

    root = tg.use_project(a.project)
    tg.need_modules(root, ["config", "make_labels", "geo_utils", "prov"])
    if a.selftest:
        return selftest()

    import config as cfg

    repo = Path(a.repo).expanduser().resolve()
    fields = load_fields(repo)
    ids = [p["id"] for p in fields]
    print(f"project {root}\nrepo    {repo}\n{len(fields)} fields, AOI {cfg.aoi_bbox()}, CRS {cfg.METRIC_CRS}")
    s1_from = min(a.s1_start, a.series_start) if not a.skip_series else a.s1_start
    tag = f"{len(fields)}pts"
    s1_cache = cfg.CACHE / f"tgdesa_s1_{tag}"
    s2_cache = cfg.CACHE / f"tgdesa_s2_{tag}"

    seeded1, seeded2 = set(), set()
    if not a.no_seed and not a.dry_run:
        seeded1 = seed_cache(cfg.DATA / "vh_timeseries_2026.csv", s1_cache, s1_from, a.end, "vh_db", set(ids))
        if not a.skip_series:
            seeded2 = seed_cache(cfg.DATA / "ndvi_timeseries_2026.csv", s2_cache, a.series_start, a.end,
                                 "ndvi", set(ids))
    elif a.dry_run:
        for c in (s1_cache, s2_cache):
            m = c / "_seeded_dates.json"
            if m.exists():
                (seeded1 if c == s1_cache else seeded2).update(json.loads(m.read_text()))

    sampler1 = Sampler(cfg, fields, s1_cache) if not a.dry_run else _DrySampler(cfg, s1_cache)
    coll, f1 = fetch_s1(cfg, sampler1, s1_from, a.end, a.dry_run, a.max_days, seeded1)
    f2 = []
    if not a.skip_series:
        sampler2 = Sampler(cfg, fields, s2_cache) if not a.dry_run else _DrySampler(cfg, s2_cache)
        f2 = fetch_s2(cfg, sampler2, a.series_start, a.end, a.dry_run, a.max_days, seeded2)
    if a.dry_run:
        print("\n(dry-run: nothing downloaded or written)")
        return 0

    vh = read_cache(s1_cache, "vh_db")
    if vh.empty:
        raise SystemExit("no radar data in the cache - nothing to classify")
    last_s1 = str(vh["date"].max())
    w_end = min(a.end, last_s1)
    res = classify(vh, a.s1_start, a.window_start, w_end, ids)
    doc = {"generated_utc": tg.now_iso(), "window": [a.window_start, w_end], "last_s1": last_s1,
           "method": method_text(cfg, a.s1_start, a.window_start, coll), "fields": res}
    tg.write_json(repo / "desa" / "data" / "rendeng_2026.json", doc, compact=True)
    counts = defaultdict(int)
    for r in res.values():
        counts[r["status"]] += 1
    print(f"\nwrote {repo/'desa/data/rendeng_2026.json'}  last S1 {last_s1}  {dict(counts)}")

    n_desa = 0
    if not a.skip_series:
        ndvi = read_cache(s2_cache, "ndvi")
        n_desa = write_series(repo, fields, vh, ndvi, a.series_start, a.end)
        print(f"wrote {n_desa} files in {repo/'desa/data/series26'} "
              f"(S1 {vh['date'].min()}..{last_s1}, S2 {ndvi['date'].min() if len(ndvi) else '-'}"
              f"..{ndvi['date'].max() if len(ndvi) else '-'})")

    tg.write_json(cfg.PROV / "tgdesa_rendeng_2026.json", {
        "accessed_utc": tg.now_iso(), "collection_s1": coll, "s1_range": [s1_from, a.end],
        "window": doc["window"], "last_s1": last_s1, "counts": dict(counts),
        "failed_s1": f1, "failed_s2": f2, "series_files": n_desa,
        "stac": "Microsoft Planetary Computer (anonymous)",
        "licence": "Copernicus Sentinel data, free and open (ESA)"})
    if f1 or f2:
        print(f"WARNING failed acquisitions - S1 {f1}  S2 {f2}. Re-run to retry them.")
    return 0


class _DrySampler:
    """Just enough of Sampler for --dry-run (no pyproj, no pixel reads)."""

    def __init__(self, cfg, cache_dir):
        self.bbox = cfg.aoi_bbox()
        self.cache = cache_dir


if __name__ == "__main__":
    sys.exit(main())
