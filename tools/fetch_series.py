#!/usr/bin/env python3
"""Fetch the Sentinel-2 months that the model's data job leaves out, for the greenness series.

The data job (fetch_s2.py, frozen) keeps 1 March to 30 November of each year. The report's monthly
series (contract B) wants January to December of 2025 and 2026, so this fetches January, February
and December of those years, up to the newest scene in the bucket. Each date is processed by the
data job's own process_date (same grid, same cropland cells, same cloud limit of 85, one scene per
date with the most SCL-valid pixels, same validity and BOA rules), imported from the fetch_s2.py
given with --fetch. Nothing here touches the model's inputs: the result goes to
<data>/<TILE>/extra_<YEAR>.npz, which run_java.py never reads.

  python3 tools/fetch_series.py --fetch /home/user/tg/javawide/fetch_s2.py \
      --data /home/user/tg/java/data --tiles 48MZT 48MZS ... --years 2025 2026 --months 1 2 12

Output  <data>/<TILE>/extra_<YEAR>.npz: dates (int32 YYYYMMDD), ndvi, lswi (int16 (n, N), -32768 =
        not valid), scene_ids, meta (JSON: per-scene records of process_date, dates without a usable scene)
"""
import argparse
import datetime as dt
import importlib.util
import json
import os
import re
import shutil
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import numpy as np


def load_fetch(path):
    spec = importlib.util.spec_from_file_location('fetch_s2_frozen', path)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fetch', required=True, help='path of the frozen fetch_s2.py')
    ap.add_argument('--data', required=True, help='folder holding <TILE>/static.npz')
    ap.add_argument('--tiles', nargs='+', required=True)
    ap.add_argument('--years', nargs='+', type=int, default=[2025, 2026])
    ap.add_argument('--months', nargs='+', type=int, default=[1, 2, 12])
    ap.add_argument('--workers', type=int, default=6)
    a = ap.parse_args()
    F = load_fetch(a.fetch)
    F.DATA = a.data
    for tile in a.tiles:
        st = F.load_static(tile)
        grid, ci = st['grid'], st['cell_index']
        for year in a.years:
            out = os.path.join(a.data, tile, f'extra_{year}.npz')
            if os.path.exists(out):
                F.log(tile, year, 'extra months already on disk, skipped')
                continue
            t0 = time.time()
            cache = os.path.join(a.data, tile, 'cache', f'extra_{year}')
            os.makedirs(cache, exist_ok=True)
            ids = []
            for mth in a.months:
                for sid in F.list_prefixes('%s/%d/%d/' % (F.tile_path(tile), year, mth)):
                    if re.fullmatch(r'S2[A-D]_%s_%d\d{4}_\d+_L2A' % (tile, year), sid):
                        ids.append((mth, sid))

            def one(x):
                try:
                    return F.scene_json(tile, year, x[0], x[1])
                except Exception as e:          # a scene folder without its JSON is an incomplete upload
                    F.log(tile, year, 'scene skipped, no JSON:', x[1], str(e)[:60])
                    return None
            with ThreadPoolExecutor(a.workers) as ex:
                scenes = [s for s in ex.map(one, ids) if s is not None]
            by_date, rej = {}, []
            for sc in scenes:
                d = int(sc['datetime'][:10].replace('-', ''))
                if d // 10000 != year or (d // 100) % 100 not in a.months:
                    continue
                if sc.get('cloud_cover_valid', True) and (sc['cloud_cover'] is None or sc['cloud_cover'] > F.CLOUD_MAX):
                    rej.append(sc['id'])
                    continue
                by_date.setdefault(d, []).append(sc)
            todo = [d for d in sorted(by_date) if not os.path.exists(os.path.join(cache, '%d.npz' % d))]
            failed = []
            with ThreadPoolExecutor(a.workers) as ex:
                futs = {ex.submit(F.process_date, tile, year, d, by_date[d], grid, ci, cache): d for d in todo}
                for f in as_completed(futs):
                    try:
                        f.result()
                    except Exception as e:
                        failed.append({'date': futs[f], 'error': repr(e)[:200]})
            if failed:      # keep the cache; running the same command again retries only these dates
                F.log(tile, year, 'FAILED dates, run again:', [x['date'] for x in failed])
                continue
            rows, none = [], []
            for d in sorted(by_date):
                p = os.path.join(cache, '%d.npz' % d)
                if not os.path.exists(p):
                    continue
                z = np.load(p)
                s = json.loads(str(z['meta']))
                if s.get('no_scene') or s['n_valid_crop'] == 0:
                    none.append(d)
                    continue
                rows.append((d, z['ndvi'], z['lswi'], s))
            N = ci.size
            nd = np.full((len(rows), N), F.NODATA_I16, np.int16)
            lw = np.full((len(rows), N), F.NODATA_I16, np.int16)
            for i, r in enumerate(rows):
                nd[i] = r[1]; lw[i] = r[2]
            meta = {'tile': tile, 'year': year, 'months': a.months, 'n_scenes_listed': len(scenes),
                    'n_rejected_cloud': len(rej), 'dates_no_valid_cell': none, 'failed': failed,
                    'scenes': [r[3] for r in rows], 'fetch_code': os.path.basename(a.fetch),
                    'note': 'months outside the model window, for the report series only; same per-date rules as fetch_s2.py',
                    'created_utc': dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')}
            np.savez_compressed(out, dates=np.array([r[0] for r in rows], np.int32), ndvi=nd, lswi=lw,
                                scene_ids=np.array([r[3]['scene_id'] for r in rows], dtype=str), meta=json.dumps(meta))
            shutil.rmtree(cache, ignore_errors=True)
            F.log(tile, year, 'extra months: dates kept %d, no valid cell %d, cloud rejected %d, failed %d, %.0fs'
                  % (len(rows), len(none), len(rej), len(failed), time.time() - t0))


if __name__ == '__main__':
    main()
