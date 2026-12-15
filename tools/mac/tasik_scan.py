#!/usr/bin/env python3
"""Find an irrigated-sawah study box in Kabupaten Tasikmalaya (32.06), second site.

Same method that chose the Indramayu box (src/scan_aoi.py): slide a window
across the kabupaten and score every position on
    ESA WorldCover cropland fraction  x  km of mapped OSM irrigation canal.
The scan_aoi.py functions are imported and re-used (irrigation_lines,
worldcover_array); only the extent, the window size and the canal-name
pattern change.

Then, as a FIRST OUTPUT, it checks that the 2023 El Nino dry season actually
shows a failure signal in the best boxes before anyone spends a field day
there: for the top --signal-top boxes it runs the wide-area Sentinel-2 code
(src/fetch_region.py, region_config patched to the box, 100 m) for the 2022
and 2023 dry seasons (1 Jul - 30 Nov) and applies the project's failure rule
per cropland pixel: 2023 peak NDVI < 0.60 x 2022 peak, or 2023 peak < 0.40,
judged only where the 2022 peak >= 0.40 (constants imported from config.py).

Usage (on the Mac):
  cd ~/Desktop/claudeproject
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/tasik_scan.py --dry-run
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/tasik_scan.py
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/tasik_scan.py --skip-signal   # scan only

Writes <repo>/tools/mac/out/tasik_candidates.json and prints a ranked table.
Run time: OSM + WorldCover for the whole kabupaten 3-8 min; the 2023 signal
check about 10-20 min per box (two dry seasons of Sentinel-2 at 100 m over a
10 km box), so ~30-60 min for the default 3 boxes. Re-running resumes.

Next step (the full pipeline on the chosen box): see tools/mac/site_pipeline.py
and tools/mac/README.md.

ASSUMPTIONS, stated
  * Kabupaten extent from the cahyadsn/wilayah boundaries in tools/ref/
    kel_32.06.sql (MIT); Kota Tasikmalaya (32.78) is included with --with-kota.
  * WorldCover class 40 "cropland" includes dry fields as well as terraced
    sawah; the canal term is what favours irrigated sawah.
  * OSM names irrigation canals differently in the Priangan highlands, so the
    river-named-as-canal rule uses a broader pattern (saluran|irigasi|selokan|
    bendung|SS |SI ); --pattern overrides it.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tg_project as tg  # noqa: E402

KAB = "32.06"
KOTA = "32.78"
DEFAULT_PATTERN = r"saluran|irigasi|selokan|bendung|\bSS\b|\bSI\b"
FALLBACK_BBOX = (107.90, -7.83, 108.45, -7.03)   # from kel_32.06.sql, rounded outwards


# --------------------------------------------------------------------------
# Boundaries (standard library)
# --------------------------------------------------------------------------
ROW = re.compile(r"\('(\d{2}\.\d{2}\.\d{2}\.\d{4})','((?:[^'\\]|\\.|'')*)',(-?[\d.]+),(-?[\d.]+),'(\[.*?\])'\)",
                 re.S)


def load_desa(repo: Path, kab: str) -> list[dict]:
    """Desa polygons of one kabupaten/kota as [lng, lat] rings."""
    f = repo / "tools" / "ref" / f"kel_{kab}.sql"
    if not f.exists():
        return []
    out = []
    for kode, nama, lat, lng, path in ROW.findall(f.read_text(encoding="utf-8")):
        rings = json.loads(path)
        polys = [rings] if rings and isinstance(rings[0][0][0], (int, float)) else rings
        out.append({"kode": kode, "nama": nama.replace("''", "'"), "lat": float(lat), "lng": float(lng),
                    "polys": [[[[p[1], p[0]] for p in ring] for ring in poly] for poly in polys]})
    return out


def kec_names(repo: Path) -> dict:
    f = repo / "tools" / "ref" / "wilayah_32_names.tsv"
    if not f.exists():
        return {}
    return dict(line.split("\t", 1) for line in f.read_text(encoding="utf-8").splitlines()[1:] if "\t" in line)


def in_ring(x, y, ring) -> bool:
    inside, j = False, len(ring) - 1
    for i in range(len(ring)):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi:
            inside = not inside
        j = i
    return inside


def in_desa(x, y, d) -> bool:
    return any(p and in_ring(x, y, p[0]) and not any(in_ring(x, y, h) for h in p[1:]) for p in d["polys"])


def extent(desa: list[dict]) -> tuple[float, float, float, float]:
    xs = [p[0] for d in desa for poly in d["polys"] for ring in poly for p in ring]
    ys = [p[1] for d in desa for poly in d["polys"] for ring in poly for p in ring]
    return (math.floor(min(xs) * 100) / 100, math.floor(min(ys) * 100) / 100,
            math.ceil(max(xs) * 100) / 100, math.ceil(max(ys) * 100) / 100)


def windows(bbox, win, step):
    w0, s0, e0, n0 = bbox
    nx = int(math.floor((e0 - w0 - win) / step + 1e-9)) + 1
    ny = int(math.floor((n0 - s0 - win) / step + 1e-9)) + 1
    for i in range(nx):
        for j in range(ny):
            w, s = round(w0 + i * step, 4), round(s0 + j * step, 4)
            yield (w, s, round(w + win, 4), round(s + win, 4))


def inside_share(win, desa, n=5) -> float:
    """Share of an n x n probe grid in the window that falls in the kabupaten."""
    w, s, e, nn = win
    hit = 0
    for i in range(n):
        for j in range(n):
            x, y = w + (i + 0.5) * (e - w) / n, s + (j + 0.5) * (nn - s) / n
            if any(in_desa(x, y, d) for d in desa
                   if d["_bb"][0] <= x <= d["_bb"][2] and d["_bb"][1] <= y <= d["_bb"][3]):
                hit += 1
    return hit / (n * n)


# --------------------------------------------------------------------------
# Scan (project code)
# --------------------------------------------------------------------------
def scan(bbox, win, step, pattern, desa):
    import geopandas as gpd
    import numpy as np
    import config

    config.IRRIGATION_NAME_PATTERN = pattern               # before scan_aoi is imported
    config.METRIC_CRS = tg.utm_epsg((bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2)
    import scan_aoi

    lines = tg.with_backoff(lambda: scan_aoi.irrigation_lines(bbox), "OSM canals", tries=3, base=30)
    lines_m = lines.to_crs(config.METRIC_CRS)
    print(f"OSM irrigation lines: {len(lines)} "
          f"({lines['canal_class'].value_counts().to_dict() if len(lines) else {}}), "
          f"{lines_m.length.sum() / 1000:.1f} km")
    da, wc_items, wc_version = tg.with_backoff(lambda: scan_aoi.worldcover_array(bbox), "WorldCover")
    xdim = "longitude" if "longitude" in da.dims else "x"
    ydim = "latitude" if "latitude" in da.dims else "y"
    print(f"WorldCover {wc_version}: {dict(da.sizes)}")

    from shapely.geometry import box
    sidx = lines.sindex if len(lines) else None
    rows = []
    for w, s, e, n in windows(bbox, win, step):
        share = inside_share((w, s, e, n), desa)
        if share < 0.6:                       # mostly outside the kabupaten
            continue
        sub = da.sel({xdim: slice(w, e), ydim: slice(n, s)})
        if sub.size == 0:
            sub = da.sel({xdim: slice(w, e), ydim: slice(s, n)})
        if sub.size == 0:
            continue
        vals = sub.values
        crop = float((vals == config.WORLDCOVER_CROPLAND_CLASS).sum()) / vals.size
        km, feats, names = 0.0, 0, []
        if sidx is not None:
            poly = box(w, s, e, n)
            cand = lines.iloc[list(sidx.intersection(poly.bounds))]
            if len(cand):
                inside = gpd.clip(cand, poly)
                km = float(inside.to_crs(config.METRIC_CRS).length.sum() / 1000) if len(inside) else 0.0
                feats = int(len(inside))
                names = sorted({str(v) for v in inside.get("name", []) if v and str(v) != "nan"})
        rows.append({"w": w, "s": s, "e": e, "n": n, "in_kabupaten_share": round(share, 2),
                     "cropland_fraction": round(crop, 4), "canal_km": round(km, 2),
                     "canal_features": feats, "named_canals": names[:8],
                     "score": round(crop * km, 4)})
    rows.sort(key=lambda r: (-r["score"], -r["cropland_fraction"]))
    meta = {"worldcover_version": wc_version, "worldcover_items": wc_items,
            "osm_irrigation_lines_total": int(len(lines)),
            "osm_irrigation_km_total": round(float(lines_m.length.sum() / 1000), 1),
            "metric_crs": config.METRIC_CRS}
    return rows, meta


def pick_distinct(rows, top, min_sep):
    """Best windows that do not overlap each other much (centres >= min_sep deg apart)."""
    out = []
    for r in rows:
        cx, cy = (r["w"] + r["e"]) / 2, (r["s"] + r["n"]) / 2
        if all(abs(cx - (o["w"] + o["e"]) / 2) >= min_sep or abs(cy - (o["s"] + o["n"]) / 2) >= min_sep
               for o in out):
            out.append(r)
        if len(out) >= top:
            break
    return out


def annotate(r, desa, names):
    inside = [d for d in desa if r["w"] <= d["lng"] <= r["e"] and r["s"] <= d["lat"] <= r["n"]]
    kec = sorted({names.get(d["kode"][:8], d["kode"][:8]) for d in inside})
    r["desa_count"] = len(inside)
    r["kecamatan"] = kec
    r["desa_sample"] = [f"{d['kode']} {d['nama']}" for d in inside[:12]]


# --------------------------------------------------------------------------
# 2023 failure signal (wide-area Sentinel-2 code, region_config patched)
# --------------------------------------------------------------------------
def failure_signal(name, bbox):
    import numpy as np
    import region_config as rc

    rc.REGION_CANDIDATES[name] = tuple(bbox)
    rc.REGION_NAME = name
    rc.REGION_RES_DEG = 0.0009
    import fetch_region as fr
    import region_features as rf

    out = {}
    for yr in (2022, 2023):
        p = rc.s2_path(yr)
        if not p.exists():
            fr.fetch_s2(yr)
        else:
            print(f"  re-using {p.name}")
    z22, z23 = np.load(rc.s2_path(2022)), np.load(rc.s2_path(2023))
    frac, _dom, elev, _m = rf.static_layers(fr.region_geobox())
    p22, p23 = z22["peak_ndvi"], z23["peak_ndvi"]
    crop = frac >= rf.CROPLAND_FRACTION_MIN
    with np.errstate(invalid="ignore", divide="ignore"):
        ratio = p23 / p22
        has_ref = np.isfinite(p22) & (p22 >= rc.REGION_MIN_REFERENCE_PEAK)
        crop_signal = ~((p22 < rc.REGION_NOT_RICE_PEAK) & (p23 < rc.REGION_NOT_RICE_PEAK))
        judged = crop & has_ref & np.isfinite(p23) & crop_signal
        failed = judged & ((ratio < rc.REGION_FAILURE_RATIO) | (p23 < rc.REGION_FAILURE_ABS_PEAK))
    nj = int(judged.sum())
    out.update({
        "cropland_pixels_100m": int(crop.sum()),
        "pixels_judged": nj,
        "pixels_failed_2023": int(failed.sum()),
        "failure_rate_2023": round(float(failed.sum()) / nj, 4) if nj else None,
        "median_ndvi_ratio_2023_vs_2022": round(float(np.nanmedian(ratio[judged])), 3) if nj else None,
        "median_peak_2022": round(float(np.nanmedian(p22[judged])), 3) if nj else None,
        "median_peak_2023": round(float(np.nanmedian(p23[judged])), 3) if nj else None,
        "median_elevation_m": round(float(np.nanmedian(elev[crop])), 0) if crop.any() else None,
        "rule": "failed if peak23/peak22 < 0.60 or peak23 < 0.40; judged where WorldCover cropland "
                ">= 50%, peak22 >= 0.40, >= 3 clear looks, and not (both peaks < 0.60). "
                "Dry season 1 Jul - 30 Nov, 100 m (src/region_config.py rule).",
    })
    rate = out["failure_rate_2023"]
    out["verdict"] = ("no data" if rate is None else
                      "clear 2023 failure signal" if rate >= 0.10 else
                      "some 2023 failure" if rate >= 0.03 else "little 2023 failure visible")
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description="Score 10 km windows in Kabupaten Tasikmalaya for a second site.")
    ap.add_argument("--repo", default=str(tg.SITE_REPO_DEFAULT))
    ap.add_argument("--project", default=None, help="original project root (default: current dir)")
    ap.add_argument("--bbox", help="override scan extent w,s,e,n")
    ap.add_argument("--with-kota", action="store_true", help="also allow Kota Tasikmalaya (32.78)")
    ap.add_argument("--win", type=float, default=0.09, help="window side in degrees (0.09 = ~10 km)")
    ap.add_argument("--step", type=float, default=0.02, help="stride in degrees (~2.2 km)")
    ap.add_argument("--top", type=int, default=15)
    ap.add_argument("--signal-top", type=int, default=3, help="check 2023 failure in this many best boxes")
    ap.add_argument("--skip-signal", action="store_true")
    ap.add_argument("--pattern", default=DEFAULT_PATTERN, help="regex for OSM rivers that are really canals")
    ap.add_argument("--dry-run", action="store_true", help="extent and window count only; no network")
    a = ap.parse_args()

    repo = Path(a.repo).expanduser().resolve()
    desa = load_desa(repo, KAB) + (load_desa(repo, KOTA) if a.with_kota else [])
    for d in desa:
        xs = [p[0] for poly in d["polys"] for ring in poly for p in ring]
        ys = [p[1] for poly in d["polys"] for ring in poly for p in ring]
        d["_bb"] = (min(xs), min(ys), max(xs), max(ys))
    if a.bbox:
        bbox = tuple(float(v) for v in a.bbox.split(","))
    elif desa:
        bbox = extent(desa)
    else:
        bbox = FALLBACK_BBOX
    names = kec_names(repo)
    allw = list(windows(bbox, a.win, a.step))
    print(f"Kabupaten Tasikmalaya: {len(desa)} desa polygons, scan extent {bbox}")
    print(f"{len(allw)} windows of {a.win} deg at {a.step} deg stride (those <60% inside are skipped)")
    if a.dry_run:
        inside = sum(1 for w in allw if inside_share(w, desa) >= 0.6) if desa else len(allw)
        print(f"dry-run: {inside} windows would be scored; UTM {tg.utm_epsg((bbox[0]+bbox[2])/2, (bbox[1]+bbox[3])/2)}")
        return 0

    root = tg.use_project(a.project)
    tg.need_modules(root, ["config", "scan_aoi", "geo_utils", "region_config", "fetch_region", "region_features"])
    rows, meta = scan(bbox, a.win, a.step, a.pattern, desa)
    best = pick_distinct(rows, a.top, a.win * 0.75)
    for r in best:
        annotate(r, desa, names)

    out = {"generated_utc": tg.now_iso(), "kabupaten": KAB, "scan_bbox": list(bbox),
           "window_deg": a.win, "step_deg": a.step, "irrigation_pattern": a.pattern,
           "windows_evaluated": len(rows), "score": "cropland_fraction x canal_km (as src/scan_aoi.py)",
           **meta, "top": best}
    out_path = repo / "tools" / "mac" / "out" / "tasik_candidates.json"
    tg.write_json(out_path, out)

    print(f"\n{'#':>2} {'bbox (w,s,e,n)':<32} {'crop%':>6} {'canal_km':>8}  kecamatan")
    for i, r in enumerate(best, 1):
        print(f"{i:>2} {r['w']},{r['s']},{r['e']},{r['n']:<10} {r['cropland_fraction']*100:6.1f} "
              f"{r['canal_km']:8.2f}  {', '.join(r['kecamatan'][:3])}")

    if not a.skip_signal:
        for i, r in enumerate(best[:a.signal_top], 1):
            print(f"\n2023 failure check, box {i} {r['w']},{r['s']},{r['e']},{r['n']}")
            try:
                r["signal_2023"] = failure_signal(f"tasik_c{i}_{r['w']}_{r['s']}".replace(".", "p").replace("-", "m"),
                                                  (r["w"], r["s"], r["e"], r["n"]))
                sg = r["signal_2023"]
                print(f"  -> {sg['verdict']}: {sg['pixels_failed_2023']}/{sg['pixels_judged']} judged pixels "
                      f"failed (rate {sg['failure_rate_2023']}), median ratio {sg['median_ndvi_ratio_2023_vs_2022']}")
            except Exception as exc:  # noqa: BLE001
                r["signal_2023"] = {"error": repr(exc)[:200]}
                print(f"  FAILED {repr(exc)[:150]} (re-run to resume)")
            tg.write_json(out_path, out)
    print(f"\nwrote {out_path}")
    print("Pick a box (canal_km high AND a 2023 failure signal), then run tools/mac/site_pipeline.py "
          "--site tasik --from-candidates <rank>; see tools/mac/README.md.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
