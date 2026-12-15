"""Plan B: blinded Sentinel-2 chips for the 3-rater check (TailGuard Desa).

Makes about 300 anonymous true-colour chips that three people rate by eye in
desa/nilai/ (gagal / bera / sehat / tidak bisa dinilai). Their agreement with
each other (Cohen's / Fleiss' kappa) and with our automatic 2023 labels is
computed later by analysis/validate.py.

Which fields
------------
* ALL fields our labels call `failed` or `never_planted` in 2023 (81 today).
* The rest healthy fields, balanced across head/middle/tail position on the
  canal and low/middle/high height above the canal, with a fixed seed, so the
  healthy sample is not dominated by whatever part of the scheme is biggest.

What a chip looks like
----------------------
Three panels side by side, same 400 m square, true colour (B04/B03/B02):
  1. gadu 2022 at its peak (Aug-Oct 2022)     - what a normal crop looks like here
  2. July 2023                                 - land prep / transplanting
  3. September-October 2023                    - where the 2023 crop should peak
A crosshair marks the field. NOTHING else is drawn: no id, no label, no risk,
no date (the page shows dates from index.json). Within each window the date is
chosen per field as the candidate with the least cloud/shadow in the chip
according to the SCL band, and the Sentinel-2 L2A -1000 DN offset
(processing baseline >= 04.00) is applied exactly as in fetch_optical.py.
All panels of all chips share one colour stretch so brown vs green means the
same thing on every chip.

Outputs (in --out, normally <repo>/desa/nilai/chips/)
  C001.png ...   chips with shuffled anonymous ids
  index.json     chip ids + panel dates only (what the rating page loads)
  key.json       chip_id -> point_id. RATERS MUST NOT OPEN IT.
And, outside the web folder, in the original project:
  data/rater_chips_selection.csv   stratum, label, cloud fraction per chip

How to run (on the Mac, inside the original project folder, so `src/` imports
work the same way labelcheck_chips.py does):

  cd ~/Desktop/claudeproject
  .venv/bin/python ~/path/to/tailguard-terminal/tools/mac/make_rater_chips.py --dry-run
  .venv/bin/python ~/path/to/tailguard-terminal/tools/mac/make_rater_chips.py \
      --n 300 --out ~/path/to/tailguard-terminal/desa/nilai/chips

--dry-run only prints the selection; it needs nothing but the standard library
and desa/data/fields.json, so it can be checked anywhere.

Needs (already in the project .venv): numpy, pystac-client, planetary-computer,
odc-stac, pyproj, Pillow. Imagery: Copernicus Sentinel-2 L2A via Microsoft
Planetary Computer (anonymous, signed URLs).
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import random
import sys
from pathlib import Path

# Same GDAL guards as fetch_optical.py: reading COGs over HTTP can otherwise
# stall forever on a silently dropped connection.
os.environ.setdefault("GDAL_HTTP_TIMEOUT", "30")
os.environ.setdefault("GDAL_HTTP_CONNECTTIMEOUT", "15")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "5")
os.environ.setdefault("GDAL_HTTP_RETRY_DELAY", "2")
os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("VSI_CACHE", "TRUE")

REPO = Path(__file__).resolve().parents[2]          # tailguard-terminal/
DEFAULT_FIELDS = REPO / "desa" / "data" / "fields.json"
DEFAULT_OUT = REPO / "desa" / "nilai" / "chips"

SEED = 20261129             # = config.RANDOM_SEED in the original project
CHIP_M = 400                # chip side in metres (same as labelcheck)
RES_M = 10                  # Sentinel-2 visible bands, native
PANEL_PX = 200              # each panel is upscaled to this many pixels
GAP_PX = 6
MARK_BOX_M = 60             # the crosshair leaves this square clear, so the field shows
S2_COLLECTION = "sentinel-2-l2a"
STAC_URL = "https://planetarycomputer.microsoft.com/api/stac/v1"
METRIC_CRS = "EPSG:32749"   # = config.METRIC_CRS
# SCL classes that hide the ground: 0 no data, 1 saturated, 3 cloud shadow,
# 8/9 cloud medium/high probability, 10 thin cirrus.
SCL_BAD = (0, 1, 3, 8, 9, 10)
# SCL classes that are clear ground (= config.SCL_VALID): used for the stretch.
SCL_CLEAR = (4, 5, 6, 7)

# (key, label shown by the page, start, end). Dates are inclusive.
WINDOWS = [
    ("p22", "Gadu 2022 (puncak)", "2022-08-01", "2022-10-31"),
    ("jul23", "Juli 2023", "2023-07-01", "2023-07-31"),
    ("so23", "Sep-Okt 2023", "2023-09-01", "2023-10-31"),
]
N_CANDIDATES = 5            # clearest acquisition days kept per window
MAX_SCENE_CLOUD = 80        # scene-level eo:cloud_cover filter, percent

LABELS_ALWAYS = ("failed", "never_planted")


# --------------------------------------------------------------------------
# Selection (standard library only, so --dry-run works anywhere)
# --------------------------------------------------------------------------
def pos_bin(p):
    if p is None:
        return "pos_unknown"
    return "head" if p < 1 / 3 else ("middle" if p < 2 / 3 else "tail")


def tercile_edges(values):
    v = sorted(values)
    return v[len(v) // 3], v[(2 * len(v)) // 3]


def hac_bin(h, edges):
    if h is None:
        return "hac_unknown"
    lo, hi = edges
    return "hac_low" if h < lo else ("hac_mid" if h < hi else "hac_high")


def select(fields, n, seed):
    """Return (rows, strata_counts). Every row gets a 'stratum' string."""
    rng = random.Random(seed)
    always = [f for f in fields if f.get("out23") in LABELS_ALWAYS]
    healthy = [f for f in fields if f.get("out23") == "healthy"]
    n_healthy = max(0, n - len(always))
    if n < len(always):
        print(f"note: --n {n} is below the {len(always)} failed + never_planted fields; "
              f"all of them are kept anyway, so the total is {len(always)}")

    edges = tercile_edges([f["hac"] for f in healthy if f.get("hac") is not None])
    strata: dict[str, list] = {}
    for f in sorted(healthy, key=lambda r: r["id"]):
        key = f"{pos_bin(f.get('pos'))}/{hac_bin(f.get('hac'), edges)}"
        strata.setdefault(key, []).append(f)

    # Equal allocation across cells; a cell that runs out hands its unused
    # share to the others (round-robin), so the total is exactly n_healthy.
    keys = sorted(strata)
    for k in keys:
        rng.shuffle(strata[k])
    take = {k: 0 for k in keys}
    left = min(n_healthy, len(healthy))
    while left > 0:
        progressed = False
        for k in keys:
            if left == 0:
                break
            if take[k] < len(strata[k]):
                take[k] += 1
                left -= 1
                progressed = True
        if not progressed:
            break

    rows = []
    for f in sorted(always, key=lambda r: r["id"]):
        rows.append(dict(f, stratum=f"all_{f['out23']}"))
    for k in keys:
        for f in strata[k][:take[k]]:
            rows.append(dict(f, stratum=f"healthy/{k}"))
    counts = {}
    for r in rows:
        counts[r["stratum"]] = counts.get(r["stratum"], 0) + 1
    avail = {f"healthy/{k}": len(strata[k]) for k in keys}
    return rows, counts, avail, edges


def assign_chip_ids(rows, seed):
    """Shuffle so chip number says nothing about label, desa or position."""
    rng = random.Random(seed + 1)
    order = list(range(len(rows)))
    rng.shuffle(order)
    width = max(3, len(str(len(rows))))
    out = []
    for i, idx in enumerate(order, start=1):
        out.append((f"C{i:0{width}d}", rows[idx]))
    return out


# --------------------------------------------------------------------------
# Imagery (needs the project .venv)
# --------------------------------------------------------------------------
def stac_client():
    """Planetary Computer client; prefer the project's own helper if present."""
    try:
        from geo_utils import stac_client as project_client   # original src/
        return project_client()
    except Exception:
        import planetary_computer as pc
        import pystac_client
        return pystac_client.Client.open(STAC_URL, modifier=pc.sign_inplace)


def boa_offset(items):
    """-1000 DN for processing baseline >= 04.00 (see fetch_optical.py)."""
    best = 0.0
    for it in items:
        try:
            best = max(best, float(it.properties.get("s2:processing_baseline", 0)))
        except (TypeError, ValueError):
            pass
    return -1000.0 if best >= 4.0 else 0.0


def candidate_days(cat, bbox, start, end, n=N_CANDIDATES):
    """The n clearest acquisition DATES in a window, each with all its scenes.

    A date, not a scene: the study box can straddle tiles, and labelcheck
    showed that one scene leaves part of the box black. odc-stac mosaics all
    scenes of one solar day.
    """
    items = list(cat.search(collections=[S2_COLLECTION], bbox=bbox,
                            datetime=f"{start}/{end}",
                            query={"eo:cloud_cover": {"lt": MAX_SCENE_CLOUD}}).items())
    if not items:
        items = list(cat.search(collections=[S2_COLLECTION], bbox=bbox,
                                datetime=f"{start}/{end}").items())
    if not items:
        raise RuntimeError(f"no Sentinel-2 scene between {start} and {end}")
    by_day: dict[str, list] = {}
    for i in items:
        by_day.setdefault(i.properties["datetime"][:10], []).append(i)

    def key(day):
        g = by_day[day]
        cloud = sum(x.properties.get("eo:cloud_cover", 100) for x in g) / len(g)
        return (cloud, -len(g))

    ranked = sorted(by_day, key=key)[:n]
    return [(d, by_day[d]) for d in sorted(ranked)]


def load_day(items, bbox, cache_file):
    """Reflectance (float32, H x W x 3, NaN = no data), SCL (uint8), x, y."""
    import numpy as np

    if cache_file.exists():
        z = np.load(cache_file)
        return z["rgb"], z["scl"], z["x"], z["y"]
    import odc.stac

    ds = odc.stac.load(items, bands=["B04", "B03", "B02", "SCL"], bbox=bbox,
                       crs=METRIC_CRS, resolution=RES_M, chunks={},
                       groupby="solar_day")
    snap = ds.isel(time=0).compute()
    off = boa_offset(items)
    bands = []
    for b in ("B04", "B03", "B02"):
        raw = snap[b].values.astype("float32")
        a = (raw + off) / 10000.0
        a[raw <= 0] = np.nan                  # nodata stays out of the stretch
        bands.append(a)
    rgb = np.stack(bands, axis=-1).astype("float32")
    scl = snap["SCL"].values.astype("uint8")
    x, y = snap["x"].values, snap["y"].values
    np.savez_compressed(cache_file, rgb=rgb, scl=scl, x=x, y=y)
    return rgb, scl, x, y


def window_px(x, y, e, n, half_px):
    """Slice of the grid around (e, n), or None if the point is off the grid."""
    import numpy as np

    cx = int(np.abs(x - e).argmin())
    cy = int(np.abs(y - n).argmin())
    if abs(x[cx] - e) > RES_M or abs(y[cy] - n) > RES_M:
        return None
    return (slice(cy - half_px, cy + half_px), slice(cx - half_px, cx + half_px))


def crop(arr, sl, half_px, fill):
    """Crop with padding at the grid edge, so every chip is the same size."""
    import numpy as np

    rs, cs = sl
    h, w = arr.shape[:2]
    out_shape = (2 * half_px, 2 * half_px) + arr.shape[2:]
    out = np.full(out_shape, fill, dtype=arr.dtype)
    r0, r1 = max(0, rs.start), min(h, rs.stop)
    c0, c1 = max(0, cs.start), min(w, cs.stop)
    if r1 > r0 and c1 > c0:
        out[r0 - rs.start:r1 - rs.start, c0 - cs.start:c1 - cs.start] = arr[r0:r1, c0:c1]
    return out


def bad_fraction(scl_chip, centre_px):
    """Cloud/shadow/nodata share in the chip, with the field centre weighted 3x."""
    import numpy as np

    bad = np.isin(scl_chip, SCL_BAD)
    c = scl_chip.shape[0] // 2
    core = bad[c - centre_px:c + centre_px, c - centre_px:c + centre_px]
    return float((bad.mean() + 3 * core.mean()) / 4)


def draw_crosshair(img):
    """Crosshair arms with a clear square in the middle, so the field shows."""
    from PIL import ImageDraw

    d = ImageDraw.Draw(img)
    c = PANEL_PX // 2
    gap = int(PANEL_PX * (MARK_BOX_M / CHIP_M) / 2) + 3
    arm = gap + 16
    for dx, dy in ((0, -1), (0, 1), (-1, 0), (1, 0)):
        p0 = (c + dx * gap, c + dy * gap)
        p1 = (c + dx * arm, c + dy * arm)
        d.line([p0, p1], fill=(0, 0, 0), width=5)          # dark halo
        d.line([p0, p1], fill=(255, 214, 0), width=2)      # yellow arm
    return img


def to_rgb8(refl, lo, hi):
    import numpy as np

    a = (refl - lo) / max(1e-6, hi - lo)
    a = np.nan_to_num(a, nan=0.0)
    return (np.clip(a, 0, 1) * 255).astype("uint8")


def make_chips(chips, out_dir, project_data):
    import numpy as np
    from PIL import Image
    from pyproj import Transformer

    tr = Transformer.from_crs("EPSG:4326", METRIC_CRS, always_xy=True)
    for _, r in chips:
        r["e"], r["n"] = tr.transform(r["lon"], r["lat"])

    pad = 0.01
    bbox = (min(r["lon"] for _, r in chips) - pad, min(r["lat"] for _, r in chips) - pad,
            max(r["lon"] for _, r in chips) + pad, max(r["lat"] for _, r in chips) + pad)
    print(f"bbox {tuple(round(b, 4) for b in bbox)}")

    cache = (project_data / "cache" / "rater_chips") if project_data \
        else (Path.cwd() / ".rater_chips_cache")
    cache.mkdir(parents=True, exist_ok=True)
    cat = stac_client()

    half_px = CHIP_M // 2 // RES_M                       # 20 px = 200 m
    centre_px = max(1, MARK_BOX_M // 2 // RES_M)         # 3 px = 30 m
    mosaics = {}                                         # (win, day) -> arrays
    for wkey, _, start, end in WINDOWS:
        days = candidate_days(cat, bbox, start, end)
        print(f"{wkey}: candidate dates {[d for d, _ in days]}")
        for day, items in days:
            f = cache / f"{day}_{bbox[0]:.3f}_{bbox[1]:.3f}_{bbox[2]:.3f}_{bbox[3]:.3f}.npz"
            print(f"  loading {day} ({len(items)} scene(s), offset {boa_offset(items):+.0f} DN)",
                  flush=True)
            mosaics[(wkey, day)] = load_day(items, bbox, f)

    # Per field and window: the candidate date with least cloud in the chip.
    picks = {}
    for cid, r in chips:
        for wkey, _, _, _ in WINDOWS:
            best = None
            for (wk, day), (rgb, scl, x, y) in mosaics.items():
                if wk != wkey:
                    continue
                sl = window_px(x, y, r["e"], r["n"], half_px)
                if sl is None:
                    continue
                frac = bad_fraction(crop(scl, sl, half_px, 0), centre_px)
                if best is None or frac < best[1] - 1e-9:
                    best = (day, frac, sl)
            picks[(cid, wkey)] = best

    # One shared stretch for every panel of every chip: 2nd-98th percentile of
    # clear-ground reflectance in the chips actually used.
    sample = []
    for (cid, wkey), best in picks.items():
        if best is None:
            continue
        rgb, scl, _, _ = mosaics[(wkey, best[0])]
        sl = best[2]
        c_rgb = crop(rgb, sl, half_px, np.nan)
        c_scl = crop(scl, sl, half_px, 0)
        sample.append(c_rgb[np.isin(c_scl, SCL_CLEAR)])
    pool = np.concatenate(sample) if sample else np.empty((0, 3), "float32")
    pool = pool[np.isfinite(pool).all(axis=1)]
    lo, hi = (np.percentile(pool, 2), np.percentile(pool, 98)) if len(pool) else (0.0, 0.25)
    print(f"shared stretch: reflectance {lo:.3f} to {hi:.3f}")

    width = PANEL_PX * len(WINDOWS) + GAP_PX * (len(WINDOWS) - 1)
    index, key, log = [], {}, []
    for cid, r in chips:
        canvas = Image.new("RGB", (width, PANEL_PX), (12, 14, 17))
        dates, fracs = [], []
        for k, (wkey, _, _, _) in enumerate(WINDOWS):
            best = picks[(cid, wkey)]
            if best is None:
                panel = Image.new("RGB", (PANEL_PX, PANEL_PX), (0, 0, 0))
                dates.append(None)
                fracs.append(None)
            else:
                day, frac, sl = best
                rgb, _, _, _ = mosaics[(wkey, day)]
                tile = to_rgb8(crop(rgb, sl, half_px, np.nan), lo, hi)
                panel = Image.fromarray(tile).resize((PANEL_PX, PANEL_PX), Image.NEAREST)
                dates.append(day)
                fracs.append(round(frac, 3))
            canvas.paste(draw_crosshair(panel.convert("RGB")), (k * (PANEL_PX + GAP_PX), 0))
        canvas.save(out_dir / f"{cid}.png", optimize=True)
        index.append({"chip_id": cid, "file": f"{cid}.png", "dates": dates})
        key[cid] = r["id"]
        log.append((cid, r["id"], r["stratum"], r.get("out23"), r.get("pos"), r.get("hac"),
                    *dates, *fracs))
    return index, key, log, (float(lo), float(hi))


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--n", type=int, default=300, help="total chips (default 300)")
    ap.add_argument("--out", type=Path, default=DEFAULT_OUT, help="output folder for chips")
    ap.add_argument("--fields", type=Path, default=DEFAULT_FIELDS,
                    help="desa/data/fields.json (study fields with out23, pos, hac)")
    ap.add_argument("--seed", type=int, default=SEED)
    ap.add_argument("--project", type=Path, default=Path.cwd(),
                    help="original project folder (default: current folder); its src/ is imported")
    ap.add_argument("--dry-run", action="store_true", help="print the selection and stop")
    ap.add_argument("--force", action="store_true", help="overwrite an existing chips folder")
    a = ap.parse_args()

    fields = json.loads(a.fields.read_text())
    rows, counts, avail, edges = select(fields, a.n, a.seed)
    chips = assign_chip_ids(rows, a.seed)
    print(f"{len(fields)} study fields in {a.fields}")
    print(f"height-above-canal terciles among healthy fields: <{edges[0]:.2f} m, "
          f"{edges[0]:.2f}-{edges[1]:.2f} m, >={edges[1]:.2f} m")
    print(f"selected {len(rows)} fields (seed {a.seed}):")
    for k in sorted(counts):
        extra = f"  of {avail[k]}" if k in avail else ""
        print(f"  {k:32s} {counts[k]:4d}{extra}")
    if a.dry_run:
        print("\nfirst 10 chips (chip_id -> point_id, stratum):")
        for cid, r in chips[:10]:
            print(f"  {cid}  {r['id']}  {r['stratum']}")
        print("\n--dry-run: nothing downloaded or written")
        return

    src = a.project / "src"
    if src.is_dir():
        sys.path.insert(0, str(src))
    else:
        print(f"warning: {src} not found; using built-in Planetary Computer client")
    project_data = (a.project / "data") if (a.project / "data").is_dir() else None

    a.out.mkdir(parents=True, exist_ok=True)
    if any(a.out.glob("C*.png")) and not a.force:
        sys.exit(f"{a.out} already has chips. Re-making them changes the images raters "
                 f"saw; pass --force only if no rating has started.")
    for old in a.out.glob("C*.png"):
        old.unlink()

    index, key, log, stretch = make_chips(chips, a.out, project_data)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    (a.out / "index.json").write_text(json.dumps({
        "generated_utc": now,
        "n": len(index),
        "chip_metres": CHIP_M,
        "panels": [{"key": k, "label": lab, "start": s, "end": e} for k, lab, s, e in WINDOWS],
        "source": "Copernicus Sentinel-2 L2A (ESA), Microsoft Planetary Computer",
        "chips": sorted(index, key=lambda c: c["chip_id"]),
    }, indent=1))
    # Flat {chip_id: point_id}, as docs/DATA-CONTRACTS.md says. Raters must
    # not open it; the warning lives in desa/nilai/README.md.
    (a.out / "key.json").write_text(json.dumps(dict(sorted(key.items())), indent=1))
    # The log holds our labels, so it never goes into the web folder.
    sel = (project_data or Path.cwd()) / "rater_chips_selection.csv"
    with open(sel, "w") as fh:
        fh.write("chip_id,point_id,stratum,out23,pos,hac,"
                 + ",".join(f"date_{w[0]}" for w in WINDOWS) + ","
                 + ",".join(f"cloud_{w[0]}" for w in WINDOWS) + "\n")
        for row in sorted(log):
            fh.write(",".join("" if v is None else str(v) for v in row) + "\n")
    print(f"\nwrote {len(index)} chips, index.json and key.json to {a.out}")
    print(f"selection log (with labels, keep away from raters): {sel}")
    print(f"stretch {stretch[0]:.3f}-{stretch[1]:.3f}. Open desa/nilai/ to rate.")
    try:
        import prov                                       # original src/prov.py
        prov.log("rater_chips", n_chips=len(index), seed=a.seed, chip_metres=CHIP_M,
                 windows=[list(w) for w in WINDOWS], stretch=list(stretch),
                 note="Plan B blinded rater chips; labels entered by raters")
    except Exception:
        pass


if __name__ == "__main__":
    main()
