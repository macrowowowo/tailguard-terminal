#!/usr/bin/env python3
"""Kemajuan Tanam Jawa Barat: rendeng 2026/27 transplanting map at 100 m (UNVALIDATED).

Re-uses the wide-area pipeline (src/region_config.py, src/fetch_region.py,
src/region_features.py, src/export_region.py) with region_config patched to
West Java tiles, and produces ONLY what the "Kemajuan Tanam Jawa Barat" map
needs:
  tanam_status   per 100 m pixel: bukan sawah / belum tanam / sudah tanam / tidak jelas
  tanam_hari     days after --window-start (1 Oct 2026) that transplanting was detected
  cropland_frac  ESA WorldCover cropland share (region_features.worldcover, unchanged)

The transplanting rule is the project's field detector (make_labels.detect_planting)
applied per pixel, vectorised: VH (dB) centred on the pixel's own median per
relative orbit, rolling median over 3 looks, deepest dip on/after the window
start, accepted only if VH rebounds >= VH_MIN_REBOUND_DB (2 dB) within 60 days.
`--selftest` checks the vectorised version against make_labels.detect_planting
on random curves, so the two cannot silently differ.
fetch_region.py itself only keeps dry-season min/max/mean summaries, which
cannot date a transplanting, so this script keeps one float16 VH image per
acquisition on disk (about 3 MB per acquisition per tile) and runs the detector
over that stack. The download loop re-uses fetch_region's _load_day, its 16
read threads, its signature-refresh rule and its empty-read retry.

It is NOT validated outside the two field sites. Every output says so
("belum divalidasi"); the app must mark only the Indramayu box (and Tasikmalaya,
once checked) as "diuji di lapangan". Until field checks exist it is labelled "situs kajian (label satelit, belum dicek lapangan)".

RUN TIME (from REGION_TIMING in src/region_config.py: Sentinel-1 over
rentang_wide, 865,136 px, took 1,884 s for 35 acquisition days = ~54 s/day).
West Java here is 2,167 x 2,778 = 6.0 M px (7x rentang_wide) in 4 tiles of
~1.5 M px. One acquisition covers part of a tile, so expect ~40-90 s per
(acquisition, tile) and ~40-70 acquisitions per tile for 1 Jun - mid Dec:
roughly 45-100 minutes per tile, 3-6 hours for all four in sequence. Run the
tiles in separate Terminal windows (`--tile r0c0`, `--tile r0c1` ...) to finish
in ~1.5-2 hours; four parallel streams is what REGION_TIMING measured as safe.
WorldCover per tile ~1.5-3 min, cached. Disk: ~0.2 GB cache per tile.
`--dry-run` searches STAC and prints the real acquisition count and estimate.

Usage (on the Mac):
  cd ~/Desktop/claudeproject
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/westjava_region.py --plan       # offline
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/westjava_region.py --dry-run    # STAC counts
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/westjava_region.py --tile r0c0  # one tile
  ...  --tile r0c1 / r1c0 / r1c1   (or --tile all)
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/westjava_region.py --export-only
      --repo ~/Desktop/tailguard-terminal-site      # (re)write PNGs + index.json from finished tiles
  .venv/bin/python .../westjava_region.py --selftest   # offline, checks the detector

Writes <repo>/desa/data/region_jabar/index.json + <layer>_<tile>.png in the
tailguard-region-png-v1 format of web/data/region (one tile entry per PNG,
with col_offset/row_offset), plus "validated": false and "status_note".
Work files: <project>/data/region/jabar/ (per-tile results, VH cache).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import sys
import time
import warnings
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tg_project as tg  # noqa: E402

# Jawa Barat mainland, Kepulauan Seribu excluded (it is DKI). (west, south, east, north)
JABAR_BBOX = (106.35, -7.85, 108.85, -5.90)
RES_DEG = 0.0009                       # same 100 m grid as rentang_wide
RECENT_DIP_DAYS = 30                   # same "tidak jelas" rule as fetch_rendeng.py
TANAM_HARI_MAX = 120                   # fixed legend: 0..120 days after the window start
SEC_PER_MPX_ACQ = 54.0 / 0.865         # REGION_TIMING: ~54 s per acquisition per 0.865 M px

ST_NODATA, ST_NOTCROP, ST_BELUM, ST_TANAM, ST_UNCLEAR = 0, 1, 2, 3, 4
STATUS = {
    0: ({"en": "no radar data", "id": "tidak ada data"}, "#2a3340"),
    1: ({"en": "not farmland", "id": "bukan lahan pertanian"}, "#3d4a57"),
    2: ({"en": "not transplanted yet", "id": "belum tanam"}, "#e0a43a"),
    3: ({"en": "transplanted", "id": "sudah tanam"}, "#49c17a"),
    4: ({"en": "unclear", "id": "tidak jelas"}, "#8a7fd0"),
}
UNVALIDATED = {"en": "Not validated in the field outside the Indramayu study box. "
                     "Radar estimate only.",
               "id": "Belum divalidasi di lapangan di luar kotak studi Indramayu. "
                     "Perkiraan radar saja."}


# --------------------------------------------------------------------------
# Grid and tiles
# --------------------------------------------------------------------------
def full_shape():
    w, s, e, n = JABAR_BBOX
    return (int(math.ceil(round((n - s) / RES_DEG, 6))), int(math.ceil(round((e - w) / RES_DEG, 6))))


def tiles(grid: str) -> dict:
    """{name: (row0, row1, col0, col1, bbox)} for an RxC split, aligned to the pixel grid."""
    R, C = (int(v) for v in grid.lower().split("x"))
    rows, cols = full_shape()
    w, s, e, n = JABAR_BBOX
    out = {}
    for r in range(R):
        for c in range(C):
            r0, r1 = rows * r // R, rows * (r + 1) // R
            c0, c1 = cols * c // C, cols * (c + 1) // C
            bb = (w + c0 * RES_DEG, n - r1 * RES_DEG, w + c1 * RES_DEG, n - r0 * RES_DEG)
            out[f"r{r}c{c}"] = (r0, r1, c0, c1, tuple(round(v, 7) for v in bb))
    return out


def tile_geobox(t):
    from affine import Affine
    from odc.geo.geobox import GeoBox

    r0, r1, c0, c1, bb = t
    return GeoBox((r1 - r0, c1 - c0), Affine(RES_DEG, 0.0, bb[0], 0.0, -RES_DEG, bb[3]), "EPSG:4326")


def patch_region(name: str, bbox):
    import region_config as rc

    rc.REGION_CANDIDATES[name] = tuple(bbox)
    rc.REGION_NAME = name
    rc.REGION_RES_DEG = RES_DEG
    return rc


# --------------------------------------------------------------------------
# The detector, vectorised (equivalent to make_labels.detect_planting)
# --------------------------------------------------------------------------
def detect_stack(db, doy, orbit, lo, hi, smooth=3, rebound_min=2.0, rebound_days=60):
    """db: (T, ...) VH dB with NaN; doy/orbit: (T,) sorted by doy.
    Returns plant_doy (NaN if none), status code array for cropland pixels
    (ST_TANAM / ST_BELUM / ST_UNCLEAR), and an any-data mask."""
    import numpy as np

    assert smooth == 3, "vectorised rolling median written for a 3-look window"
    T = db.shape[0]
    shp = db.shape[1:]
    db = db.reshape(T, -1).astype("float32")
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        anom = np.full_like(db, np.nan)
        for o in np.unique(orbit):              # centre_vh_by_orbit
            k = orbit == o
            anom[k] = db[k] - np.nanmedian(db[k], axis=0)
        valid = np.isfinite(anom)
        n = valid.sum(0)
        order = np.argsort(~valid, axis=0, kind="stable")      # valid looks first, in time order
        comp = np.take_along_axis(anom, order, 0)
        cdoy = np.take_along_axis(np.broadcast_to(doy[:, None], anom.shape), order, 0).astype("float32")
        pos = np.arange(T)[:, None]
        inside = pos < n[None, :]
        comp = np.where(inside, comp, np.nan)
        cdoy = np.where(inside, cdoy, np.nan)
        prev = np.vstack([np.full((1, comp.shape[1]), np.nan, "float32"), comp[:-1]])
        nxt = np.vstack([comp[1:], np.full((1, comp.shape[1]), np.nan, "float32")])
        sm = np.nanmedian(np.stack([prev, comp, nxt]), axis=0)  # pandas rolling(3, center, min_periods=1)
        sm = np.where(inside, sm, np.nan)

        win = inside & (cdoy >= lo) & (cdoy <= hi)
        nwin = win.sum(0)
        i_min = np.argmin(np.where(win, sm, np.inf), axis=0)
        cols = np.arange(comp.shape[1])
        sm_min = sm[i_min, cols]
        d_min = cdoy[i_min, cols]
        after = inside & (cdoy > d_min[None, :]) & (cdoy <= d_min[None, :] + rebound_days)
        mx = np.max(np.where(after, sm, -np.inf), axis=0)
        rebound = mx - sm_min
        ok = (n >= 6) & (nwin >= 3) & np.isfinite(rebound) & (rebound >= rebound_min)
        plant = np.where(ok, d_min, np.nan)
        last = np.nanmax(cdoy, axis=0)

    status = np.full(n.shape, ST_UNCLEAR, "uint8")
    enough = (n >= 6) & (nwin >= 3)
    recent = (last - d_min <= RECENT_DIP_DAYS) & (sm_min <= -rebound_min)
    status[enough & ~ok & ~recent] = ST_BELUM
    status[ok] = ST_TANAM
    return plant.reshape(shp), status.reshape(shp), (n > 0).reshape(shp)


def selftest() -> int:
    """Compare detect_stack with make_labels.detect_planting on random curves."""
    import numpy as np
    import pandas as pd
    from make_labels import centre_vh_by_orbit, detect_planting

    rng = np.random.default_rng(7)
    T, P = 40, 400
    doy = np.sort(rng.choice(np.arange(152, 350), T, replace=False)).astype("float32")
    orbit = rng.choice([98, 171], T)
    db = rng.normal(-16, 1.5, (T, P)).astype("float32")
    for p in range(P):                                       # some fields get a flood + growth
        if p % 3 == 0:
            t0 = rng.integers(274, 340)
            dd = doy - t0
            db[:, p] += np.where((dd >= 0) & (dd < 15), -7, np.where(dd >= 15, np.minimum(dd - 15, 50) * 0.15, 0))
    db[rng.random((T, P)) < 0.25] = np.nan                    # gaps
    db[:, :10][rng.random((T, 10)) < 0.9] = np.nan            # very sparse pixels
    lo, hi = 274, 349
    plant, _st, _ = detect_stack(db, doy, orbit, lo, hi)
    rows = [{"point_id": p, "vh_db": float(db[t, p]), "relative_orbit": int(orbit[t]), "doy": int(doy[t]),
             "year": 2026} for p in range(P) for t in range(T) if np.isfinite(db[t, p])]
    vh = centre_vh_by_orbit(pd.DataFrame(rows))
    ref = np.full(P, np.nan)
    for p, g in vh.groupby("point_id"):
        ref[p] = detect_planting(g, 2026, lo, hi)[0]
    same = (np.isnan(ref) & np.isnan(plant)) | (ref == plant)
    print(f"selftest: {int(same.sum())}/{P} pixels agree with make_labels.detect_planting "
          f"({int(np.isfinite(ref).sum())} plantings found)")
    if not same.all():
        bad = np.nonzero(~same)[0][:5]
        print("  mismatches (pixel, ref, vectorised):", [(int(b), ref[b], plant[b]) for b in bad])
    print("SELFTEST", "OK" if same.all() else "FAILED")
    return 0 if same.all() else 1


# --------------------------------------------------------------------------
# Download (fetch_region machinery)
# --------------------------------------------------------------------------
def s1_groups(cat, bbox, start, end):
    import region_config as rc

    for coll in rc.S1_COLLECTION_ORDER:
        try:
            items = tg.stac_items(cat, coll, collections=[coll], bbox=bbox, datetime=f"{start}/{end}")
        except Exception as exc:  # noqa: BLE001
            print(f"  collection {coll} failed - {repr(exc)[:100]}")
            continue
        if items:
            g = defaultdict(list)
            for it in items:
                g[f"{tg.solar_date(it)}_{it.properties.get('sat:relative_orbit')}"].append(it)
            return coll, dict(sorted(g.items()))
    raise RuntimeError("no Sentinel-1 items")


def fetch_tile(name, t, start, end, work: Path, max_acq=None):
    import numpy as np
    from concurrent.futures import ThreadPoolExecutor
    from geo_utils import stac_client

    rc = patch_region(f"jabar_{name}", t[4])
    import fetch_region as fr

    gbox = tile_geobox(t)
    cache = work / f"s1_{name}"
    cache.mkdir(parents=True, exist_ok=True)
    cat = stac_client()
    coll, groups = s1_groups(cat, t[4], start, end)
    todo = [k for k in groups if not (cache / f"{k}.npy").exists() and not (cache / f"{k}.empty").exists()]
    if max_acq:
        todo = todo[:max_acq]
    print(f"tile {name} {t[4]} {gbox.shape}: '{coll}' {len(groups)} acquisitions, {len(todo)} to fetch",
          flush=True)
    stac_cfg = {coll: {"assets": {"vh": {"data_type": "float32", "nodata": 0},
                                  "vv": {"data_type": "float32", "nodata": 0}}},
                "*": {"warnings": "ignore"}}

    def refresh(key):
        day = key.split("_")[0]
        d0 = (dt.date.fromisoformat(day) - dt.timedelta(days=1)).isoformat()
        got = tg.stac_items(cat, f"S1 {key}", collections=[coll], bbox=t[4],
                            datetime=f"{d0}T00:00:00Z/{day}T23:59:59Z")
        return [i for i in got if f"{tg.solar_date(i)}_{i.properties.get('sat:relative_orbit')}" == key]

    pool = ThreadPoolExecutor(rc.STAC_READ_THREADS)
    t_start = time.time()
    failed = []
    for k, key in enumerate(todo, 1):
        items = groups[key]
        t0 = time.time()
        result = None
        for attempt in range(rc.DAY_RETRIES + 1):
            left = tg.signature_seconds_left(items)
            if attempt or (left is not None and left < tg.TOKEN_SAFETY_SECONDS):
                items = refresh(key) or items
            try:
                snap = fr._load_day(items, gbox, ["vh"], {"*": "average"}, stac_cfg, pool)
                lin = snap["vh"].values.astype("float32")
                ok = np.isfinite(lin) & (lin > 0)
                db = np.where(ok, 10.0 * np.log10(np.where(ok, lin, 1.0)), np.nan)
                db = np.where((db > -60) & (db < 20), db, np.nan).astype("float16")
                result = db
                if np.isfinite(db).any():
                    break
                result = "empty"                     # may be a dead signature: retry once refreshed
            except (NameError, TypeError, AttributeError):
                raise
            except Exception as exc:  # noqa: BLE001
                wait = 60 * (attempt + 1) if tg.is_rate_limited(exc) else 3
                print(f"    {key} read error ({repr(exc)[:100]}), retry in {wait} s", flush=True)
                time.sleep(wait)
        if isinstance(result, str) or result is None:
            if result == "empty":
                (cache / f"{key}.empty").write_text("no valid pixel in this tile")
            else:
                failed.append(key)
            note = result or "FAILED"
        else:
            np.save(cache / f"{key}.npy", result)
            note = f"valid {100.0 * float(np.isfinite(result).mean()):.0f}%"
        rate = (time.time() - t_start) / k
        print(f"  [{k}/{len(todo)}] {name} {key} {time.time() - t0:5.1f}s {note}  "
              f"(~{rate * (len(todo) - k) / 60:.0f} min left)", flush=True)
    pool.shutdown(wait=False)
    return coll, failed


def classify_tile(name, t, s1_start, window_start, window_end, work: Path, chunk_rows=64):
    import numpy as np
    import config
    import region_features as rf

    patch_region(f"jabar_{name}", t[4])
    gbox = tile_geobox(t)
    rows, cols = gbox.shape
    frac, _dom, _elev, wc_meta = rf.static_layers(gbox)          # WorldCover, cached per tile
    files = sorted((work / f"s1_{name}").glob("*.npy"))
    base = dt.date(dt.date.fromisoformat(s1_start).year, 1, 1)
    keys = [(f.stem.split("_")[0], f.stem.split("_")[1], f) for f in files]
    keys = [k for k in keys if s1_start <= k[0] <= window_end]
    keys.sort(key=lambda k: k[0])
    if len(keys) < 6:
        raise SystemExit(f"tile {name}: only {len(keys)} acquisitions cached - run the download first")
    doy = np.array([(dt.date.fromisoformat(d) - base).days + 1 for d, _, _ in keys], "float32")
    orbit = np.array([o for _, o, _ in keys])
    mm = [np.load(f, mmap_mode="r") for _, _, f in keys]
    lo = (dt.date.fromisoformat(window_start) - base).days + 1
    hi = (dt.date.fromisoformat(window_end) - base).days + 1

    plant = np.full((rows, cols), np.nan, "float32")
    status = np.zeros((rows, cols), "uint8")
    t0 = time.time()
    for r0 in range(0, rows, chunk_rows):
        r1 = min(rows, r0 + chunk_rows)
        stack = np.stack([m[r0:r1] for m in mm]).astype("float32")
        p, st, has = detect_stack(stack, doy, orbit, lo, hi, config.VH_SMOOTH_WINDOW,
                                  config.VH_MIN_REBOUND_DB)
        plant[r0:r1] = p
        status[r0:r1] = np.where(has, st, ST_NODATA)
    crop = frac >= rf.CROPLAND_FRACTION_MIN
    status = np.where((status != ST_NODATA) & ~crop, ST_NOTCROP, status).astype("uint8")
    plant = np.where(status == ST_TANAM, plant - lo, np.nan).astype("float32")   # days after window start
    counts = {int(c): int((status == c).sum()) for c in STATUS}
    meta = {"tile": name, "bbox": list(t[4]), "rows": rows, "cols": cols,
            "row_offset": t[0], "col_offset": t[2], "s1_start": s1_start,
            "window": [window_start, window_end], "n_acquisitions": len(keys),
            "last_s1": keys[-1][0], "orbits": sorted({str(o) for o in orbit}),
            "status_counts": counts, "worldcover_version": wc_meta.get("worldcover_version"),
            "classified_utc": tg.now_iso(), "seconds": round(time.time() - t0, 1)}
    np.savez_compressed(work / f"result_{name}.npz", tanam_status=status, tanam_hari=plant,
                        cropland_frac=frac.astype("float32"), meta=json.dumps(meta))
    judged = counts[ST_TANAM] + counts[ST_BELUM]
    print(f"tile {name}: tanam {counts[ST_TANAM]:,}  belum {counts[ST_BELUM]:,}  "
          f"tidak jelas {counts[ST_UNCLEAR]:,}  bukan sawah {counts[ST_NOTCROP]:,}  "
          f"-> {100.0 * counts[ST_TANAM] / judged if judged else 0:.1f}% of judged sawah planted")
    return meta


# --------------------------------------------------------------------------
# Export (tailguard-region-png-v1)
# --------------------------------------------------------------------------
def mode_downscale(a, k):
    import numpy as np

    if k <= 1:
        return a
    r, c = (a.shape[0] // k) * k, (a.shape[1] // k) * k
    b = a[:r, :c].reshape(r // k, k, c // k, k).transpose(0, 2, 1, 3).reshape(r // k, c // k, k * k)
    counts = np.stack([(b == code).sum(-1) for code in sorted(STATUS)], -1)
    return np.array(sorted(STATUS), "uint8")[counts.argmax(-1)]


def mean_downscale(a, k):
    import numpy as np

    if k <= 1:
        return a
    r, c = (a.shape[0] // k) * k, (a.shape[1] // k) * k
    b = a[:r, :c].reshape(r // k, k, c // k, k)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", RuntimeWarning)
        return np.nanmean(b, axis=(1, 3))


def export(repo: Path, work: Path, grid: str, downscale: int):
    import numpy as np
    from export_region import FORMAT_ID, _encode_continuous, _stats, _write_png

    out = repo / "desa" / "data" / "region_jabar"
    out.mkdir(parents=True, exist_ok=True)
    tl = tiles(grid)
    done = {n: work / f"result_{n}.npz" for n in tl if (work / f"result_{n}.npz").exists()}
    if not done:
        raise SystemExit("no finished tiles to export")
    rows, cols = full_shape()
    k = max(1, downscale)
    w, s, e, n = JABAR_BBOX
    specs = [
        {"id": "tanam_status", "kind": "class", "units": "",
         "label": {"en": "Rendeng 2026/27 transplanting", "id": "Kemajuan tanam rendeng 2026/27"},
         "about": {"en": "Whether Sentinel-1 radar shows the paddy was flooded and transplanted since "
                         "1 October 2026. " + UNVALIDATED["en"],
                   "id": "Apakah radar Sentinel-1 menunjukkan sawah sudah digenangi dan ditanami sejak "
                         "1 Oktober 2026. " + UNVALIDATED["id"]}},
        {"id": "tanam_hari", "kind": "continuous", "units": "days", "vmin": 0.0, "vmax": float(TANAM_HARI_MAX),
         "label": {"en": "Transplanting date", "id": "Tanggal tanam"},
         "about": {"en": "Days after 1 October 2026 that the flooding dip was seen.",
                   "id": "Hari setelah 1 Oktober 2026 saat genangan tanam terlihat."}},
        {"id": "cropland_frac", "kind": "continuous", "units": "share", "vmin": 0.0, "vmax": 1.0,
         "label": {"en": "Share that is farmland", "id": "Bagian lahan pertanian"},
         "about": {"en": "ESA WorldCover cropland share of the pixel; half or more counts as farmland.",
                   "id": "Bagian lahan pertanian menurut ESA WorldCover; setengah atau lebih dihitung."}},
    ]
    layers = {sp["id"]: {**{x: sp[x] for x in ("id", "label", "about", "kind", "units")}, "nodata": 0,
                         "tiles": [], "bytes": 0} for sp in specs}
    totals = defaultdict(int)
    tile_meta, window, last_s1 = [], None, []
    for name, path in done.items():
        z = np.load(path, allow_pickle=False)
        m = json.loads(str(z["meta"]))
        tile_meta.append(m)
        window = m["window"]
        last_s1.append(m["last_s1"])
        for c, v in m["status_counts"].items():
            totals[int(c)] += v
        for sp in specs:
            a = z[sp["id"]]
            if sp["kind"] == "class":
                px = mode_downscale(a.astype("uint8"), k)
            else:
                px = _encode_continuous(mean_downscale(a.astype("float64"), k), sp["vmin"], sp["vmax"])
            fname = f"{sp['id']}_{name}.png"
            size = _write_png(out / fname, px)
            r0, c0 = m["row_offset"] // k, m["col_offset"] // k
            tr, tc = px.shape
            layers[sp["id"]]["bytes"] += size
            layers[sp["id"]]["tiles"].append({
                "file": fname, "west": round(w + c0 * k * RES_DEG, 7), "north": round(n - r0 * k * RES_DEG, 7),
                "east": round(w + (c0 + tc) * k * RES_DEG, 7), "south": round(n - (r0 + tr) * k * RES_DEG, 7),
                "cols": int(tc), "rows": int(tr), "col_offset": int(c0), "row_offset": int(r0)})
            if sp["kind"] == "continuous":
                layers[sp["id"]].setdefault("_stats", []).append(_stats(mean_downscale(a.astype("float64"), k)))
    for sp in specs:
        L = layers[sp["id"]]
        if sp["kind"] == "class":
            L["classes"] = [{"code": c, "label": lab, "colour": col} for c, (lab, col) in sorted(STATUS.items())]
            L["note"] = "the pixel value IS the class code; colour it from 'classes', do not display it raw"
            L["stats"] = {"class_pixel_counts": {str(c): totals[c] for c in sorted(STATUS)}}
        else:
            L["scale"] = {"vmin": sp["vmin"], "vmax": sp["vmax"],
                          "step": round((sp["vmax"] - sp["vmin"]) / 254.0, 6),
                          "formula": "value = vmin + (pixel - 1) * (vmax - vmin) / 254", "clipped": True}
            st = [x for x in L.pop("_stats", []) if x]
            L["stats"] = {"min": min(x["min"] for x in st), "max": max(x["max"] for x in st),
                          "n_values": sum(x["n_values"] for x in st)} if st else None
            if sp["id"] == "tanam_hari":
                L["date_origin"] = window[0] if window else "2026-10-01"
    px_w = RES_DEG * k * 111_320.0 * math.cos(math.radians((s + n) / 2))
    px_h = RES_DEG * k * 111_132.0
    judged = totals[ST_TANAM] + totals[ST_BELUM]
    header = {
        "format": FORMAT_ID, "generated_utc": tg.now_iso(),
        "validated": False, "status_note": UNVALIDATED,
        "region": {"name": "jabar", "crs": "EPSG:4326", "west": w, "south": round(n - (rows // k) * k * RES_DEG, 7),
                   "east": round(w + (cols // k) * k * RES_DEG, 7), "north": n,
                   "rows": rows // k, "cols": cols // k, "n_pixels": (rows // k) * (cols // k),
                   "resolution_deg": RES_DEG * k, "pixel_width_m": round(px_w, 1), "pixel_height_m": round(px_h, 1),
                   "downscaled_from": None if k == 1 else {"rows": rows, "cols": cols, "factor": k},
                   "tiles_done": sorted(done), "tiles_planned": sorted(tl),
                   "about": {"en": "Each pixel is one measured value, not an interpolation.",
                             "id": "Setiap piksel adalah satu nilai terukur, bukan hasil interpolasi."}},
        "summary": {"season": "rendeng 2026/27", "window": window, "last_s1": max(last_s1) if last_s1 else None,
                    "sawah_pixels_judged": judged, "pixels_tanam": totals[ST_TANAM],
                    "pixels_belum": totals[ST_BELUM], "pixels_tidak_jelas": totals[ST_UNCLEAR],
                    "share_tanam": round(totals[ST_TANAM] / judged, 4) if judged else None,
                    "area_tanam_km2": round(totals[ST_TANAM] * (RES_DEG * 111_320.0 * math.cos(math.radians(-6.9)))
                                            * (RES_DEG * 111_132.0) / 1e6, 1),
                    "validated_sites": [{"name": "Indramayu (Rentang), kotak studi",
                                         "bbox": [108.22, -6.60, 108.32, -6.50], "status": "situs kajian (label satelit, belum dicek lapangan)"}]},
        "layers": [layers[sp["id"]] for sp in specs],
        "provenance": {
            "detector": ("make_labels.detect_planting applied per 100 m pixel: VH dB centred per relative "
                         "orbit on the pixel's own median, 3-look rolling median, deepest dip on/after the "
                         f"window start, rebound >= 2.0 dB within 60 days. 'tidak jelas' = < 6 looks, < 3 "
                         f"looks in the window, or a dip in the last {RECENT_DIP_DAYS} days with no rebound "
                         "yet. Cropland = ESA WorldCover share >= 0.5 (region_features.py)."),
            "tiles": tile_meta,
            "licences": ["Copernicus Sentinel data, free and open (ESA)", "ESA WorldCover, CC BY 4.0"],
            "precision_note": "PNG values carry 254 steps between vmin and vmax.",
        },
    }
    tg.write_json(out / "index.json", header)
    total = sum(L["bytes"] for L in layers.values())
    print(f"wrote {out}: {len(done)}/{len(tl)} tiles, {total / 1e6:.2f} MB of PNG"
          + ("  (over 8 MB: re-export with --downscale 2)" if total > 8e6 else ""))
    if judged:
        print(f"sawah judged {judged:,} px; {100.0 * totals[ST_TANAM] / judged:.1f}% transplanted")


def main() -> int:
    today = dt.date.today().isoformat()
    ap = argparse.ArgumentParser(description="Kemajuan Tanam Jawa Barat (100 m, unvalidated).")
    ap.add_argument("--repo", default=str(tg.SITE_REPO_DEFAULT))
    ap.add_argument("--project", default=None, help="original project root (default: current dir)")
    ap.add_argument("--grid", default="2x2", help="tile split RxC (default 2x2)")
    ap.add_argument("--tile", default="all", help="r0c0 ... or 'all' (comma list allowed)")
    ap.add_argument("--s1-start", default="2026-06-01", help="radar looks used for centring")
    ap.add_argument("--window-start", default="2026-10-01")
    ap.add_argument("--end", default=today)
    ap.add_argument("--downscale", type=int, default=1, help="export only: shrink PNGs by this factor")
    ap.add_argument("--max-acq", type=int, help="fetch at most this many acquisitions per tile (timing probe)")
    ap.add_argument("--plan", action="store_true", help="offline: print tiles and sizes")
    ap.add_argument("--dry-run", action="store_true", help="STAC search per tile, print counts and estimate")
    ap.add_argument("--export-only", action="store_true", help="only (re)write PNGs + index.json")
    ap.add_argument("--no-export", action="store_true", help="do not write into the repo after the tiles")
    ap.add_argument("--selftest", action="store_true", help="offline equivalence test of the detector")
    a = ap.parse_args()

    tl = tiles(a.grid)
    rows, cols = full_shape()
    print(f"Jawa Barat {JABAR_BBOX} at {RES_DEG} deg: {rows} x {cols} = {rows * cols / 1e6:.1f} M px, "
          f"grid {a.grid}")
    for nme, t in tl.items():
        px = (t[1] - t[0]) * (t[3] - t[2])
        print(f"  {nme}: bbox {t[4]}  {t[1]-t[0]} x {t[3]-t[2]} = {px / 1e6:.2f} M px  "
              f"(~{SEC_PER_MPX_ACQ * px / 1e6:.0f} s per full-coverage acquisition)")
    if a.plan:
        return 0

    root = tg.use_project(a.project)
    tg.need_modules(root, ["config", "make_labels", "geo_utils", "prov", "region_config", "fetch_region",
                           "region_features", "export_region"])
    if a.selftest:
        return selftest()
    import region_config as rc

    work = rc.REGION_DATA / "jabar"
    work.mkdir(parents=True, exist_ok=True)
    repo = Path(a.repo).expanduser().resolve()
    names = list(tl) if a.tile == "all" else [x.strip() for x in a.tile.split(",")]
    for nm in names:
        if nm not in tl:
            raise SystemExit(f"unknown tile {nm}; choose from {', '.join(tl)}")

    if a.dry_run:
        from geo_utils import stac_client

        cat = stac_client()
        tot = 0.0
        for nm in names:
            coll, g = s1_groups(cat, tl[nm][4], a.s1_start, a.end)
            px = (tl[nm][1] - tl[nm][0]) * (tl[nm][3] - tl[nm][2]) / 1e6
            cached = sum(1 for k in g if (work / f"s1_{nm}" / f"{k}.npy").exists())
            est = (len(g) - cached) * SEC_PER_MPX_ACQ * px * 0.6       # ~60% average tile coverage
            tot += est
            print(f"  {nm}: {coll} {len(g)} acquisitions ({cached} cached), estimate ~{est / 60:.0f} min")
        print(f"total ~{tot / 3600:.1f} h in sequence; run tiles in parallel windows to divide it")
        return 0

    if not a.export_only:
        for nm in names:
            print(f"\n===== tile {nm} =====")
            coll, failed = fetch_tile(nm, tl[nm], a.s1_start, a.end, work, a.max_acq)
            if failed:
                print(f"  {len(failed)} acquisitions failed ({failed[:5]}...). Re-run the same command to retry.")
            classify_tile(nm, tl[nm], a.s1_start, a.window_start, a.end, work)
    if not a.no_export:
        export(repo, work, a.grid, a.downscale)
    return 0


if __name__ == "__main__":
    sys.exit(main())
