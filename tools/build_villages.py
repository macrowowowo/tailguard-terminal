#!/usr/bin/env python3
"""Build the all-Java village files for TailGuard Desa (desa/data/villages/).

For every desa and kelurahan in the six Java provinces (Banten 36, DKI Jakarta
31, Jawa Barat 32, Jawa Tengah 33, DI Yogyakarta 34, Jawa Timur 35) this
counts the scored 80 m rice cells of the Java-wide model that fall inside the
village boundary, and writes:

  desa/data/villages/index.json        search index, every village of Java
                                       (kode, nama, and code tables for the
                                       kecamatan and kabupaten names)
  desa/data/villages/<KAB>.json        one file per kabupaten/kota, e.g. 32.12.json,
                                       so a page loads only one small file

Per village (contract D in the batch-2 rules):
  kode, nama, kec, kab           Kemendagri code and names (cahyadsn/wilayah)
  lat, lon                       label point from the boundary source
  bbox [w, s, e, n], poly        simplified boundary (cahyadsn/wilayah_boundaries):
                                 a list of polygons, each a list of rings, each ring
                                 a flat list of integers in 1e-5 degrees, the first
                                 pair absolute (lon, lat), then differences from the
                                 previous point (about 3 times smaller than plain
                                 coordinates). Decode: x += r[2i], y += r[2i+1],
                                 lon = x / 1e5, lat = y / 1e5. Rings are closed.
  rice                           rice cells scored in 2026 inside the boundary
  rice23                         rice cells scored in 2023
  n      {cutoff: cells}         2026 cells with a stated chance, per cutoff
  chance {cutoff: mean}          mean stated chance, the same formula as the main
                                 map: mean over cells of index.json chance.mean[band]
                                 (chance_0601.mean for the 1 June cutoff)
  top    {cutoff: share}         share of those cells in the highest fifth of their
                                 region (rank fifth 4)
  seen   {"2023": a, "2026": b}  cells where a shortfall was seen July to November
                                 (from the 30 June files, bit 3 of the cell code)
  pts    {cutoff: [[lat, lon, band, q], ...]}
                                 up to 5 places to check first: cells with a chance
                                 band of 2 or more (3 in 100 or more), highest band
                                 then highest rank fifth, at least 300 m apart, the
                                 same rule as the main map's Select area
  pilot  true                    one of the 32 pilot villages (desa/data/wilayah.json,
                                 n > 0), where the detailed Indramayu canal model and
                                 the 2023 replay exist
  nobnd  true                    no boundary in the source, so nothing is counted

Cell files (java/data/cells, see java/java.js): for n cells, n uint16 lat
steps, n uint16 lon steps, n uint8 codes. lat = lat0 + la * step. Code bits
0-2 rank fifth, bit 3 shortfall seen, bits 4-6 chance band (0..4, 7 none).
The 30 June version is <TILE>_<YEAR>.bin. The 1 June version, when it exists,
is <TILE>_<YEAR>_0601.bin with its own entry in index.json and its own
chance_0601 block (contract A). Both cutoffs are picked up automatically, so
re-running this script after the 1 June files arrive adds the 1 June numbers.
A cutoff is left out for a village when a tile that holds its 30 June cells
has no file for that cutoff.

Points inside a boundary use the even-odd rule over every ring, the same test
the Desa app uses in the browser. The simplified boundary that is written out
is the one used for counting, so the published numbers can be checked against
the published boundaries.

Sources (MIT licence, (c) cahya dsn):
  https://github.com/cahyadsn/wilayah             db/wilayah.sql (codes and names)
  https://github.com/cahyadsn/wilayah_boundaries  db/kel/<prov>/wilayah_boundaries_kel_<kab>.sql
They are downloaded once into the cache folder (about 100 MB) and read from
there afterwards, so a re-run needs no network.

Run from anywhere:
  python3 tools/build_villages.py [--cache DIR] [--offline] [--tolerance DEG]
Needs Python 3.9+ and numpy.
"""
from __future__ import annotations

import argparse
import datetime as dt
import gzip
import json
import math
import os
import re
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
CELLS = ROOT / "java" / "data" / "cells"
OUT = ROOT / "desa" / "data" / "villages"
PILOT_FILE = ROOT / "desa" / "data" / "wilayah.json"

PROVS = ["31", "32", "33", "34", "35", "36"]
URL_NAMES = "https://raw.githubusercontent.com/cahyadsn/wilayah/master/db/wilayah.sql"
URL_BND = "https://raw.githubusercontent.com/cahyadsn/wilayah_boundaries/main/db/kel/{p}/wilayah_boundaries_kel_{k}.sql"

YEAR = 2026
CELL_HA = 0.64          # one 80 m cell
SCOUT_N = 5
SCOUT_GAP_M = 300.0
DEFAULT_CUTOFF = "0630"


# ---------------------------------------------------------------- sources
def fetch(url: str, dest: Path, offline: bool) -> Path:
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    if offline:
        sys.exit(f"missing {dest} and --offline is set")
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".part")
    try:
        with urllib.request.urlopen(url, timeout=120) as r, open(tmp, "wb") as f:
            shutil.copyfileobj(r, f)
    except Exception as e:  # noqa: BLE001  fall back to curl, which some proxies prefer
        if not shutil.which("curl"):
            raise
        print(f"  urllib failed ({e}), trying curl", file=sys.stderr)
        subprocess.run(["curl", "-sSfL", "-o", str(tmp), url], check=True)
    tmp.replace(dest)
    return dest


NAME_ROW = re.compile(r"\('((?:3[1-6])(?:\.\d+){0,3})','((?:[^'\\]|\\.|'')*)'\)")


def load_names(path: Path) -> dict[str, str]:
    text = path.read_text(encoding="utf-8")
    return {k: v.replace("''", "'") for k, v in NAME_ROW.findall(text)}


def header_field(path: Path, key: str) -> str | None:
    with open(path, encoding="utf-8") as f:
        head = f.read(3000)
    m = re.search(key + r"\s*:\s*(.+)", head)
    return m.group(1).strip() if m else None


BND_ROW = re.compile(r"\('(\d{2}\.\d{2}\.\d{2}\.\d{4})','((?:[^'\\]|\\.|'')*)',(-?[\d.]+),(-?[\d.]+),'(\[.*?\])'\)", re.S)


def load_boundaries(path: Path) -> dict[str, dict]:
    """One cahyadsn boundary SQL file. Paths are stored as [lat, lng]."""
    out = {}
    for kode, nama, lat, lng, raw in BND_ROW.findall(path.read_text(encoding="utf-8")):
        try:
            rings = json.loads(raw)
        except ValueError:
            continue
        if not rings:
            continue
        # Either a list of rings or a list of polygons of rings.
        polys = [rings] if isinstance(rings[0][0][0], (int, float)) else rings
        polys = [[np.array([[p[1], p[0]] for p in ring], dtype=float) for ring in poly if len(ring) >= 3] for poly in polys]
        polys = [p for p in polys if p]
        if polys:
            out[kode] = {"nama": nama.replace("''", "'"), "lat": float(lat), "lon": float(lng), "polys": polys}
    return out


# ------------------------------------------------------------- geometry
def _dp(pts: np.ndarray, tol: float) -> np.ndarray:
    """Douglas-Peucker on an open polyline, returns a keep mask."""
    n = len(pts)
    keep = np.zeros(n, bool)
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        a, b = stack.pop()
        if b <= a + 1:
            continue
        seg = pts[a + 1:b]
        p, q = pts[a], pts[b]
        d = q - p
        L = math.hypot(d[0], d[1])
        if L == 0:
            dist = np.hypot(seg[:, 0] - p[0], seg[:, 1] - p[1])
        else:
            dist = np.abs(d[0] * (seg[:, 1] - p[1]) - d[1] * (seg[:, 0] - p[0])) / L
        i = int(np.argmax(dist))
        if dist[i] > tol:
            k = a + 1 + i
            keep[k] = True
            stack.append((a, k))
            stack.append((k, b))
    return keep


def simplify_ring(ring: np.ndarray, tol: float) -> np.ndarray | None:
    if np.allclose(ring[0], ring[-1]):
        ring = ring[:-1]
    if len(ring) < 3:
        return None
    # Split the closed ring at the point farthest from its first point.
    far = int(np.argmax(np.hypot(ring[:, 0] - ring[0, 0], ring[:, 1] - ring[0, 1])))
    if far == 0:
        return None
    a = ring[: far + 1]
    b = np.vstack([ring[far:], ring[:1]])
    ka, kb = _dp(a, tol), _dp(b, tol)
    out = np.vstack([a[ka], b[kb][1:]])          # closed: last point = first point
    out = np.round(out, 5)
    # Drop repeats made by rounding.
    keep = np.ones(len(out), bool)
    keep[1:] = np.any(out[1:] != out[:-1], axis=1)
    out = out[keep]
    if len(out) < 4:
        # Too small to keep its shape at this tolerance: keep a triangle.
        if len(ring) < 3:
            return None
        idx = [0, len(ring) // 3, 2 * len(ring) // 3, 0]
        out = np.round(ring[idx], 5)
    return out


def encode_ring(r: np.ndarray) -> list[int]:
    """[lon, lat] ring to flat integers in 1e-5 degrees, first pair absolute, then differences."""
    ints = np.round(r * 1e5).astype(np.int64)
    return np.vstack([ints[:1], np.diff(ints, axis=0)]).ravel().tolist()


def ring_area(r: np.ndarray) -> float:
    x, y = r[:, 0], r[:, 1]
    return 0.5 * abs(float(np.dot(x[:-1], y[1:]) - np.dot(x[1:], y[:-1])))


def simplify(polys: list[list[np.ndarray]], tol: float) -> list[list[np.ndarray]]:
    out = []
    for poly in polys:
        outer = simplify_ring(poly[0], tol)
        if outer is None:
            continue
        rings = [outer]
        for h in poly[1:]:
            s = simplify_ring(h, tol)
            # Holes smaller than one 80 m cell change nothing that is counted.
            if s is not None and ring_area(s) > (0.0007 ** 2):
                rings.append(s)
        out.append(rings)
    return out


def inside(xs: np.ndarray, ys: np.ndarray, rings: list[np.ndarray]) -> np.ndarray:
    """Even-odd rule over every ring (desa/app.js inRings)."""
    res = np.zeros(len(xs), bool)
    if not len(xs):
        return res
    for r in rings:
        xi, yi = r[:-1, 0], r[:-1, 1]
        xj, yj = r[1:, 0], r[1:, 1]
        for c0 in range(0, len(xs), 4096):
            x = xs[c0:c0 + 4096, None]
            y = ys[c0:c0 + 4096, None]
            cross = (yi > y) != (yj > y)
            with np.errstate(divide="ignore", invalid="ignore"):
                xint = (xj - xi) * (y - yi) / (yj - yi) + xi
            hit = cross & (x < xint)
            res[c0:c0 + 4096] ^= (np.count_nonzero(hit, axis=1) % 2).astype(bool)
    return res


def scout(cand: list[tuple], n: int = SCOUT_N) -> list[list]:
    """Highest band first, then highest rank fifth, at least 300 m apart."""
    if not cand:
        return []
    cand = sorted(cand, key=lambda c: -c[0])          # stable, like Array.sort
    out = []
    for score, lat, lon, band, q in cand:
        if len(out) >= n:
            break
        ok = True
        for o in out:
            dx = (lon - o[1]) * 111320 * math.cos(lat * math.pi / 180)
            dy = (lat - o[0]) * 111320
            if dx * dx + dy * dy < SCOUT_GAP_M * SCOUT_GAP_M:
                ok = False
                break
        if ok:
            out.append([round(lat, 5), round(lon, 5), int(band), int(q)])
    return out


# ----------------------------------------------------------------- cells
def cell_files(index: dict) -> list[tuple[str, str, int, str]]:
    """(key, tile, year, cutoff) for every cell file in index.json."""
    out = []
    for key in index["files"]:
        parts = key.split("_")
        if len(parts) == 2:
            out.append((key, parts[0], int(parts[1]), DEFAULT_CUTOFF))
        elif len(parts) == 3 and re.fullmatch(r"\d{4}", parts[2]):
            out.append((key, parts[0], int(parts[1]), parts[2]))
    return out


def chance_means(index: dict, cutoff: str) -> list[float] | None:
    blk = index.get("chance") if cutoff == DEFAULT_CUTOFF else index.get("chance_" + cutoff)
    if not blk or "mean" not in blk:
        return None
    return [float(v) for v in blk["mean"]]


def read_cells(key: str, meta: dict, step: float):
    n = meta["n"]
    buf = np.fromfile(CELLS / (key + ".bin"), dtype=np.uint8)
    if len(buf) < 5 * n:
        raise ValueError(f"{key}.bin has {len(buf)} bytes, expected {5 * n}")
    la = buf[: 2 * n].view(np.uint16).astype(np.float64)
    lo = buf[2 * n: 4 * n].view(np.uint16).astype(np.float64)
    co = buf[4 * n: 5 * n]
    return meta["lat0"] + la * step, meta["lon0"] + lo * step, co


# ------------------------------------------------------------------ main
def main() -> None:
    global CELLS
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--cache", default=os.environ.get("TG_WILAYAH_CACHE", str(Path.home() / ".cache" / "tailguard" / "wilayah")),
                    help="folder for the downloaded source files (default ~/.cache/tailguard/wilayah or $TG_WILAYAH_CACHE)")
    ap.add_argument("--offline", action="store_true", help="never download, fail when a source file is missing")
    ap.add_argument("--tolerance", type=float, default=0.00015,
                    help="boundary simplification in degrees (default 0.00015, about 17 m, a fifth of one 80 m cell)")
    ap.add_argument("--out", default=str(OUT))
    ap.add_argument("--cells", default=str(CELLS),
                    help="cell folder with index.json (default java/data/cells; another folder is for testing only)")
    args = ap.parse_args()
    CELLS = Path(args.cells)

    cache = Path(args.cache)
    out_dir = Path(args.out)
    t0 = dt.datetime.now(dt.timezone.utc)

    # Names and codes.
    names_path = fetch(URL_NAMES, cache / "wilayah.sql", args.offline)
    names = load_names(names_path)
    kabs = sorted(k for k in names if k.count(".") == 1)
    desa_codes = sorted(k for k in names if k.count(".") == 3)
    print(f"{len(kabs)} kabupaten/kota, {len(desa_codes)} desa/kelurahan in Java (cahyadsn/wilayah)")

    # Boundaries, one file per kabupaten.
    bnd: dict[str, dict] = {}
    bnd_dates = set()
    for k in kabs:
        p = fetch(URL_BND.format(p=k[:2], k=k), cache / "bnd" / f"kel_{k}.sql", args.offline)
        d = header_field(p, "updated_at")
        if d:
            bnd_dates.add(d[:10])
        bnd.update(load_boundaries(p))
    print(f"{len(bnd)} boundaries read")

    pilots = set()
    if PILOT_FILE.exists():
        pilots = {w["kode"] for w in json.loads(PILOT_FILE.read_text()) if (w.get("n") or 0) > 0}
    print(f"{len(pilots)} pilot villages")

    # Village records with simplified boundaries.
    V = []
    for kode in desa_codes:
        b = bnd.get(kode)
        rec = {"kode": kode, "nama": names[kode], "kec": names.get(kode[:8], ""), "kab": names.get(kode[:5], "")}
        if b:
            polys = simplify(b["polys"], args.tolerance)
            if polys:
                xs = np.concatenate([r[:, 0] for poly in polys for r in poly])
                ys = np.concatenate([r[:, 1] for poly in polys for r in poly])
                rec["_rings"] = [r for poly in polys for r in poly]
                rec["_polys"] = polys
                rec["bbox"] = [round(float(xs.min()), 5), round(float(ys.min()), 5), round(float(xs.max()), 5), round(float(ys.max()), 5)]
                rec["lat"], rec["lon"] = round(b["lat"], 5), round(b["lon"], 5)
        V.append(rec)

    # Cells.
    index = json.loads((CELLS / "index.json").read_text())
    step = float(index["step"])
    files = cell_files(index)
    cutoffs = sorted({c for _, _, y, c in files if y == YEAR and chance_means(index, c)})
    print("cutoffs found for", YEAR, cutoffs, "from", len(files), "cell files")
    means = {c: chance_means(index, c) for c in cutoffs}
    edges = {}
    for c in cutoffs:
        blk = index.get("chance") if c == DEFAULT_CUTOFF else index.get("chance_" + c)
        edges[c] = [float(x) for x in blk.get("edges", [])]
    java = {c: [0, 0.0] for c in cutoffs}       # all scored 2026 cells of Java: n, sum of stated chance

    # Accumulators: per village, per (year, cutoff).
    acc = [dict() for _ in V]
    cand = [dict() for _ in V]
    tiles_of = [dict() for _ in V]      # cutoff -> set of tiles that gave cells
    with_bbox = [(i, v["bbox"]) for i, v in enumerate(V) if "bbox" in v]

    for key, tile, year, cutoff in files:
        if year == YEAR and cutoff not in cutoffs:
            continue
        if year != YEAR and cutoff != DEFAULT_CUTOFF:
            continue                      # other seasons: the outcome only, from 30 June files
        meta = index["files"][key]
        tb = meta["bbox"]
        hits = [(i, b) for i, b in with_bbox if b[0] <= tb[2] and b[2] >= tb[0] and b[1] <= tb[3] and b[3] >= tb[1]]
        if not hits:
            continue
        lat, lon, co = read_cells(key, meta, step)
        order = np.argsort(lat, kind="stable")
        slat = lat[order]
        band_all = (co >> 4) & 7
        q_all = co & 7
        seen_all = (co >> 3) & 1
        m = means.get(cutoff) if year == YEAR else None
        if m is not None:
            st = band_all <= 4
            java[cutoff][0] += int(st.sum())
            java[cutoff][1] += float(np.take(np.array(m + [0, 0, 0]), band_all[st]).sum())
        for i, b in hits:
            a0 = np.searchsorted(slat, b[1], "left")
            a1 = np.searchsorted(slat, b[3], "right")
            if a1 <= a0:
                continue
            ids = np.sort(order[a0:a1])           # file order, like the browser
            ids = ids[(lon[ids] >= b[0]) & (lon[ids] <= b[2])]
            if not len(ids):
                continue
            ids = ids[inside(lon[ids], lat[ids], V[i]["_rings"])]
            if not len(ids):
                continue
            band, q = band_all[ids], q_all[ids]
            a = acc[i].setdefault((year, cutoff), {"all": 0, "n": 0, "sum": 0.0, "top": 0, "seen": 0})
            a["all"] += len(ids)
            a["seen"] += int(seen_all[ids].sum())
            stated = band <= 4
            a["n"] += int(stated.sum())
            a["top"] += int(((q == 4) & stated).sum())
            if m is not None:
                a["sum"] += float(np.take(np.array(m + [0, 0, 0]), band[stated]).sum())
                tiles_of[i].setdefault(cutoff, set()).add(tile)
                hi = ids[(band >= 2) & (band <= 4)]
                if len(hi):
                    lst = cand[i].setdefault(cutoff, [])
                    for j in hi:
                        bj, qj = int(band_all[j]), int(q_all[j])
                        lst.append((bj * 8 + qj, float(lat[j]), float(lon[j]), bj, qj))
        print(f"  {key}: {meta['n']} cells, {len(hits)} villages to test")

    # A cutoff counts for a village only if every tile that holds its 30 June
    # cells also has a file for that cutoff.
    base_tiles = [t.get(DEFAULT_CUTOFF, set()) for t in tiles_of]
    tiles_with = {c: {t for _, t, y, cc in files if y == YEAR and cc == c} for c in cutoffs}

    pilot_seen = set()
    by_kab: dict[str, list] = {}
    idx_rows = []
    n_scored = 0
    for i, v in enumerate(V):
        rec = {k: v[k] for k in ("kode", "nama", "kec", "kab")}
        flags = 0
        if "bbox" in v:
            rec["lat"], rec["lon"] = v["lat"], v["lon"]
            rec["bbox"] = v["bbox"]
            rec["poly"] = [[encode_ring(r) for r in poly] for poly in v["_polys"]]
            a26 = acc[i].get((YEAR, DEFAULT_CUTOFF))
            a23 = acc[i].get((2023, DEFAULT_CUTOFF))
            rec["rice"] = a26["all"] if a26 else 0
            rec["rice23"] = a23["all"] if a23 else 0
            rec["n"], rec["chance"], rec["top"], rec["pts"] = {}, {}, {}, {}
            for c in cutoffs:
                a = acc[i].get((YEAR, c))
                if c != DEFAULT_CUTOFF and not base_tiles[i] <= tiles_with[c]:
                    continue
                if not a or not a["n"]:
                    rec["n"][c] = 0
                    continue
                rec["n"][c] = a["n"]
                rec["chance"][c] = round(a["sum"] / a["n"], 5)
                rec["top"][c] = round(a["top"] / a["n"], 3)
                rec["pts"][c] = scout(cand[i].get(c, []))
            rec["seen"] = {"2023": a23["seen"] if a23 else 0, "2026": a26["seen"] if a26 else 0}
            if rec["n"].get(DEFAULT_CUTOFF):
                flags |= 1
                n_scored += 1
        else:
            rec["nobnd"] = True
            flags |= 4
        if v["kode"] in pilots:
            rec["pilot"] = True
            flags |= 2
            pilot_seen.add(v["kode"])
        by_kab.setdefault(v["kode"][:5], []).append(rec)
        idx_rows.append([v["kode"], v["nama"], flags])

    missing_pilots = pilots - pilot_seen
    if missing_pilots:
        print("WARNING pilot villages not in the source codes:", sorted(missing_pilots))

    built = t0.replace(microsecond=0).isoformat()
    src = {
        "codes": "cahyadsn/wilayah (MIT), db/wilayah.sql, " + (header_field(names_path, "note") or ""),
        "codes_edit": header_field(names_path, "last edit"),
        "boundaries": "cahyadsn/wilayah_boundaries (MIT), db/kel/<prov>/wilayah_boundaries_kel_<kab>.sql",
        "boundaries_updated": sorted(bnd_dates)[-1] if bnd_dates else None,
        "cells": "java/data/cells (TailGuard Java-wide model), chance = mean over cells of index.json chance.mean[band]",
    }

    java_mean = {c: round(java[c][1] / java[c][0], 5) for c in cutoffs if java[c][0]}
    # The Java average shown on the map (java/java.js javaRate) comes from the
    # district tables, which count each cell once, inside a kabupaten. Use the
    # same figure here, so a village page and the map give one Java average.
    for c in cutoffs:
        dp = CELLS.parent / ('districts.json' if c == '0630' else 'districts_%s.json' % c)
        if dp.exists():
            Y = json.loads(dp.read_text())['years'].get('2026', {}).get('kab', {})
            n = sum(v[0] for v in Y.values()); e = sum(v[4] for v in Y.values())
            if n:
                java_mean[c] = round(e / n, 5)

    out_dir.mkdir(parents=True, exist_ok=True)
    for old in out_dir.glob("*.json"):
        old.unlink()
    sizes = []
    for k, rows in sorted(by_kab.items()):
        doc = {"v": 1, "kab": k, "nama": names.get(k, ""), "prov": names.get(k[:2], ""), "built_utc": built,
               "year": YEAR, "cutoffs": cutoffs, "cell_ha": CELL_HA,
               "chance_mean": {c: means[c] for c in cutoffs}, "chance_edges": edges, "java_mean": java_mean, "d": rows}
        txt = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
        (out_dir / f"{k}.json").write_text(txt, encoding="utf-8")
        sizes.append((k, len(txt.encode()), len(gzip.compress(txt.encode(), 9))))

    idx = {
        "v": 1, "built_utc": built, "year": YEAR, "cutoffs": cutoffs, "n": len(idx_rows), "scored": n_scored,
        "pilot": sorted(pilot_seen), "source": src, "java_mean": java_mean, "chance_edges": edges,
        "format": "d rows are [kode, nama, flags]. flags 1 = rice cells scored inside the boundary, "
                  "2 = pilot village (Indramayu detailed canal model and 2023 replay), 4 = no boundary in the source. "
                  "Kecamatan name kec[kode[:8]], kabupaten name kab[kode[:5]], province prov[kode[:2]]. "
                  "Details of a village in <kode[:5]>.json, see tools/build_villages.py for the fields. "
                  "poly rings there are flat integer lists in 1e-5 degrees, first pair absolute (lon, lat), then differences.",
        "tolerance_deg": args.tolerance,
        "prov": {p: names.get(p, "") for p in PROVS},
        "kab": {k: names[k] for k in kabs},
        "kec": {k: names[k] for k in sorted(names) if k.count(".") == 2},
        "d": idx_rows,
    }
    itxt = json.dumps(idx, ensure_ascii=False, separators=(",", ":"))
    (out_dir / "index.json").write_text(itxt, encoding="utf-8")

    raw = sum(s[1] for s in sizes)
    gz = sum(s[2] for s in sizes)
    big = max(sizes, key=lambda s: s[1])
    print(f"\n{len(idx_rows)} villages, {n_scored} with scored rice cells, {sum(1 for r in idx_rows if r[2] & 4)} without a boundary")
    print(f"index.json {len(itxt.encode()) / 1e3:.0f} kB, gzip {len(gzip.compress(itxt.encode(), 9)) / 1e3:.0f} kB")
    print(f"{len(sizes)} kabupaten files, {raw / 1e6:.1f} MB in all (gzip {gz / 1e6:.1f} MB), "
          f"largest {big[0]} {big[1] / 1e3:.0f} kB (gzip {big[2] / 1e3:.0f} kB), "
          f"median {sorted(s[1] for s in sizes)[len(sizes) // 2] / 1e3:.0f} kB")
    print("cutoffs:", cutoffs, "Java mean chance:", java_mean)


if __name__ == "__main__":
    main()
