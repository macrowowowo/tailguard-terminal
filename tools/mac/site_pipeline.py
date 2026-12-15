#!/usr/bin/env python3
"""Run the ORIGINAL field-level pipeline on a second study box (e.g. Tasikmalaya).

Why a wrapper: src/config.py hard-codes the study area (AOI_NAME =
"sindupraja_se") and every output path (data/, results/, web/data ...). Editing
it would overwrite the Indramayu results. This wrapper instead imports config,
changes the box and redirects every path to <project>/sites/<site>/ BEFORE any
other project module is imported, then runs the unchanged pipeline scripts one
after another exactly as `make` would (runpy, as __main__). Indramayu's files
are never touched.

What is patched in config (nothing else):
  AOI_CANDIDATES[site] = box, AOI_NAME = site
  DATA, CACHE, PROV, RESULTS, FIGURES, WEB, WEB_DATA, LABELCHECK -> sites/<site>/...
  METRIC_CRS        UTM zone of the box centre (Tasikmalaya: EPSG:32749, same as Indramayu)
  IRRIGATION_NAME_PATTERN  broader canal-name regex for the Priangan highlands
  N_POINTS          only if --n-points is given
Every threshold (failure ratio 0.60, abs peak 0.40, VH rebound 2 dB, windows,
dates 2022-2023) stays exactly as in config.py, so the second site is judged
by the same rule.

Usage (on the Mac):
  cd ~/Desktop/claudeproject
  # box from tasik_scan.py's ranked list (rank 1 = best):
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/site_pipeline.py \
      --site tasik --from-candidates 1 --dry-run
  .venv/bin/python ~/Desktop/tailguard-terminal-site/tools/mac/site_pipeline.py \
      --site tasik --from-candidates 1
  # or an explicit box:
  .venv/bin/python .../site_pipeline.py --site tasik --bbox 108.12,-7.44,108.21,-7.35
  # only some steps (e.g. after an interruption):
  .venv/bin/python .../site_pipeline.py --site tasik --from-candidates 1 --steps fetch_optical make_labels

Default steps (labels first, which is what the field visit needs):
  make_aoi  sample_points  fetch_optical  fetch_radar  make_labels
Optional, add with --steps ... (they need a mapped canal network):
  canal_features  train_model
Run time, same order as Indramayu: fetch_optical 2022-2023 ~45-90 min,
fetch_radar ~20-40 min, the rest a few minutes. fetch_optical resumes from its
per-date cache if interrupted; just run the same command again.

Point ids: sample_points writes P0001...; with --id-prefix (default "T" for
tasik) they are rewritten to T0001... straight after sampling, so they can
never collide with the Indramayu P-ids when both sites are in the app.

Outputs: <project>/sites/<site>/data/labels.csv and results/labels_summary.json
(failure_rate, outcome_counts, planting dates) are the first things to read.
"""
from __future__ import annotations

import argparse
import json
import runpy
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import tg_project as tg  # noqa: E402

DEFAULT_STEPS = ["make_aoi", "sample_points", "fetch_optical", "fetch_radar", "make_labels"]
KNOWN_STEPS = DEFAULT_STEPS + ["canal_features", "train_model"]
HIGHLAND_PATTERN = r"saluran|irigasi|selokan|bendung|\bSS\b|\bSI\b"


def patch_config(root: Path, site: str, bbox, pattern: str | None, n_points: int | None):
    import config

    base = root / "sites" / site
    paths = {
        "DATA": base / "data", "CACHE": base / "data" / "cache", "PROV": base / "data" / "provenance",
        "RESULTS": base / "results", "FIGURES": base / "figures", "WEB": base / "web",
        "WEB_DATA": base / "web" / "data", "LABELCHECK": base / "web" / "labelcheck",
    }
    for k, p in paths.items():
        p.mkdir(parents=True, exist_ok=True)
        setattr(config, k, p)
    config.AOI_CANDIDATES[site] = tuple(bbox)
    config.AOI_NAME = site
    config.METRIC_CRS = tg.utm_epsg((bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2)
    if pattern:
        config.IRRIGATION_NAME_PATTERN = pattern
    if n_points:
        config.N_POINTS = n_points
    already = [m for m in ("geo_utils", "prov", "make_labels", "fetch_optical", "fetch_radar")
               if m in sys.modules]
    if already:
        raise RuntimeError(f"modules imported before config was patched: {already}")
    return base, config


def reprefix_points(data_dir: Path, prefix: str) -> None:
    import pandas as pd

    p = data_dir / "points.csv"
    df = pd.read_csv(p)
    if df["point_id"].astype(str).str.startswith(prefix).all():
        return
    df["point_id"] = prefix + df["point_id"].astype(str).str.lstrip("P")
    p.write_text(df.to_csv(index=False))
    print(f"  point ids rewritten to {df['point_id'].iloc[0]}..{df['point_id'].iloc[-1]}")


def bbox_from_candidates(repo: Path, rank: int):
    f = repo / "tools" / "mac" / "out" / "tasik_candidates.json"
    if not f.exists():
        raise SystemExit(f"{f} not found - run tools/mac/tasik_scan.py first, or pass --bbox")
    top = json.loads(f.read_text())["top"]
    r = top[rank - 1]
    print(f"candidate {rank}: {r['w']},{r['s']},{r['e']},{r['n']}  cropland {r['cropland_fraction']:.0%}, "
          f"canal {r['canal_km']} km, kecamatan {', '.join(r.get('kecamatan', [])[:4])}")
    if "signal_2023" in r:
        print(f"  2023 signal: {r['signal_2023'].get('verdict')} "
              f"(rate {r['signal_2023'].get('failure_rate_2023')})")
    return (r["w"], r["s"], r["e"], r["n"])


def main() -> int:
    ap = argparse.ArgumentParser(description="Run the original pipeline for a second study box.")
    ap.add_argument("--site", required=True, help="short name, e.g. tasik")
    ap.add_argument("--bbox", help="w,s,e,n in degrees")
    ap.add_argument("--from-candidates", type=int, help="take the box with this rank from tasik_candidates.json")
    ap.add_argument("--repo", default=str(tg.SITE_REPO_DEFAULT))
    ap.add_argument("--project", default=None, help="original project root (default: current dir)")
    ap.add_argument("--steps", nargs="+", default=DEFAULT_STEPS, choices=KNOWN_STEPS)
    ap.add_argument("--pattern", default=HIGHLAND_PATTERN, help="IRRIGATION_NAME_PATTERN for this site")
    ap.add_argument("--n-points", type=int, help="override N_POINTS (default 1600 as in config)")
    ap.add_argument("--id-prefix", default=None, help="point id prefix (default: first letter of --site, upper case)")
    ap.add_argument("--dry-run", action="store_true", help="print the plan, patch nothing, run nothing")
    a = ap.parse_args()

    repo = Path(a.repo).expanduser().resolve()
    if a.bbox:
        bbox = tuple(float(v) for v in a.bbox.split(","))
    elif a.from_candidates:
        bbox = bbox_from_candidates(repo, a.from_candidates)
    else:
        raise SystemExit("give --bbox or --from-candidates")
    if len(bbox) != 4 or not (bbox[0] < bbox[2] and bbox[1] < bbox[3]):
        raise SystemExit(f"bad bbox {bbox}")
    prefix = (a.id_prefix or a.site[0]).upper()
    if prefix == "P":
        raise SystemExit("id prefix P would collide with the Indramayu ids; pass --id-prefix")

    root = tg.use_project(a.project)
    tg.need_modules(root, ["config", "geo_utils", "prov"] + a.steps)
    print(f"site {a.site}  bbox {bbox}  UTM {tg.utm_epsg((bbox[0]+bbox[2])/2, (bbox[1]+bbox[3])/2)}  "
          f"steps {' '.join(a.steps)}\noutputs -> {root/'sites'/a.site}")
    if a.dry_run:
        print("(dry-run: nothing run)")
        return 0

    base, config = patch_config(root, a.site, bbox, a.pattern, a.n_points)
    tg.write_json(base / "site.json", {"site": a.site, "bbox": list(bbox), "metric_crs": config.METRIC_CRS,
                                       "irrigation_pattern": config.IRRIGATION_NAME_PATTERN,
                                       "n_points": config.N_POINTS, "id_prefix": prefix,
                                       "steps": a.steps, "written_utc": tg.now_iso()})
    for step in a.steps:
        print(f"\n===== {step} =====", flush=True)
        sys.argv = [str(root / "src" / f"{step}.py")]
        runpy.run_path(str(root / "src" / f"{step}.py"), run_name="__main__")
        if step == "sample_points":
            reprefix_points(config.DATA, prefix)
    summ = config.RESULTS / "labels_summary.json"
    if summ.exists():
        s = json.loads(summ.read_text())
        print(f"\nLABELS {a.site}: labelled {s.get('labelled')}, failed {s.get('failed')} "
              f"(rate {s.get('failure_rate')}), outcomes {s.get('outcome_counts')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
