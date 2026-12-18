#!/usr/bin/env python3
"""Monthly greenness and wetness of every mapped cell, 2025 and 2026 (contract B of the report).

For each tile with a 2026 cell file (java/data/cells/<TILE>_2026.bin, the 30 June version) and for
2025 and 2026, the median NDVI and the median LSWI of the cell's clear looks in each month,
January to December. A clear look is a valid cell-date of the data job (SCL vegetation, bare soil,
water or unclassified, scene cloud cover 85 or less, one scene per date). March to November come
from the data job's own year files (<TILE>/<YEAR>.npz, the model's inputs); January, February and
December from tools/fetch_series.py (<TILE>/extra_<YEAR>.npz), made with the same per-date rules.

  python3 tools/build_series.py --data /home/user/tg/java/data /home/user/tg/javawide/data --site java/data

Output  <site>/series/<TILE>_<YEAR>.bin  n cells x 24 bytes, cell order of cells/<TILE>_2026.bin
          bytes 0-11   NDVI, January..December, round(v * 250) clipped 0..250
          bytes 12-23  LSWI, January..December, round((v + 0.5) * 250) clipped 0..250
          255          no clear look in that month (or the month is not over yet / not fetched)
        (with --planar: 24 planes of n bytes, same order of months; index.json says "layout": "planar")
        <site>/series/index.json  per file: tile, year, n, last (last date with a clear look anywhere
                                  in the tile), months (1..12 that have at least one scene), dates per month
"""
import argparse
import json
import os

import numpy as np

NODATA = -32768
STEP = 2e-5


def cell_keys_from_bin(path, meta):
    n = meta['n']
    buf = open(path, 'rb').read()
    la = np.frombuffer(buf, np.uint16, n, 0).astype(np.int64)
    lo = np.frombuffer(buf, np.uint16, n, 2 * n).astype(np.int64)
    return la * 70000 + lo


def month_median(nd, lw, dates, year, m):
    """Median NDVI and LSWI per cell of the valid looks dated in month m (NaN where none)."""
    sel = (dates // 100) == year * 100 + m
    N = nd.shape[1]
    if not sel.any():
        return np.full(N, np.nan, np.float32), np.full(N, np.nan, np.float32), 0
    a = nd[sel].astype(np.float32); b = lw[sel].astype(np.float32)
    bad = a == NODATA
    a[bad] = np.nan; b[bad] = np.nan
    with np.errstate(all='ignore'):
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            return np.nanmedian(a, 0) / 10000.0, np.nanmedian(b, 0) / 10000.0, int(sel.sum())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', nargs='+', required=True, help='folders holding <TILE>/static.npz and year files')
    ap.add_argument('--site', default=os.path.join(os.path.dirname(__file__), '..', 'java', 'data'))
    ap.add_argument('--years', nargs='+', type=int, default=[2025, 2026])
    ap.add_argument('--planar', action='store_true')
    ap.add_argument('--tiles', nargs='*', help='only these tiles (default all regions of the index)')
    a = ap.parse_args()
    idx = json.load(open(os.path.join(a.site, 'cells', 'index.json')))
    odir = os.path.join(a.site, 'series')
    os.makedirs(odir, exist_ok=True)
    meta = {'made_from': 'Sentinel-2 L2A (AWS sentinel-cogs), data job fetch_s2.py and tools/fetch_series.py, tools/build_series.py',
            'cells': 'cells/<TILE>_2026.bin (30 June version), same order',
            'layout': 'planar' if a.planar else 'cell',
            'bytes': 'NDVI Jan..Dec = round(v*250) clipped 0..250, then LSWI Jan..Dec = round((v+0.5)*250) clipped 0..250; 255 = no clear look',
            'value': 'median of the clear looks of the cell in the month',
            'files': {}}
    for tile in idx['regions']:
        if a.tiles and tile not in a.tiles:
            continue
        key = f'{tile}_2026'
        if key not in idx['files']:
            print(tile, 'no 2026 cell file, no series')
            continue
        fm = idx['files'][key]
        want = cell_keys_from_bin(os.path.join(a.site, 'cells', key + '.bin'), fm)
        ddir = next(d for d in a.data if os.path.exists(os.path.join(d, tile, 'static.npz')))
        st = np.load(os.path.join(ddir, tile, 'static.npz'))
        ci = st['cell_index']
        # cell centres exactly as the cell tables wrote them (%.5f) and build_java_map packed them
        lat = np.array(['%.5f' % v for v in st['lat'].ravel()[ci].astype(np.float64)], dtype=np.float64)
        lon = np.array(['%.5f' % v for v in st['lon'].ravel()[ci].astype(np.float64)], dtype=np.float64)
        la = np.round((lat - fm['lat0']) / idx['step'])
        lo = np.round((lon - fm['lon0']) / idx['step'])
        ok = (la >= 0) & (la < 65536) & (lo >= 0) & (lo < 65536)
        have = np.full(len(ci), -1, np.int64)
        have[ok] = la[ok].astype(np.int64) * 70000 + lo[ok].astype(np.int64)
        o = np.argsort(have)
        pos = np.searchsorted(have[o], want)
        pos = np.clip(pos, 0, len(o) - 1)
        assert (have[o][pos] == want).all(), (tile, 'cells of the 2026 file not found in the tile grid', int((have[o][pos] != want).sum()))
        col = o[pos]                      # column of the year files for each mapped cell, in file order
        for year in a.years:
            z = np.load(os.path.join(ddir, tile, f'{year}.npz'))
            parts = [(z['dates'], z['ndvi'][:, col], z['lswi'][:, col])]
            ep = os.path.join(ddir, tile, f'extra_{year}.npz')
            if os.path.exists(ep):
                e = np.load(ep)
                if len(e['dates']):
                    parts.append((e['dates'], e['ndvi'][:, col], e['lswi'][:, col]))
            dates = np.concatenate([p[0] for p in parts])
            nd = np.concatenate([p[1] for p in parts])
            lw = np.concatenate([p[2] for p in parts])
            n = len(col)
            out = np.full((24, n), 255, np.uint8)
            months, per_month, last = [], {}, None
            for m in range(1, 13):
                vn, vl, k = month_median(nd, lw, dates, year, m)
                per_month[m] = k
                if k:
                    months.append(m)
                g = np.isfinite(vn)
                out[m - 1, g] = np.clip(np.round(vn[g] * 250), 0, 250).astype(np.uint8)
                out[12 + m - 1, g] = np.clip(np.round((vl[g] + 0.5) * 250), 0, 250).astype(np.uint8)
            anyv = (nd != NODATA).any(1)
            if anyv.any():
                d = int(dates[anyv].max()); last = '%04d-%02d-%02d' % (d // 10000, d // 100 % 100, d % 100)
            fk = f'{tile}_{year}'
            data = out if a.planar else out.T.copy()
            with open(os.path.join(odir, fk + '.bin'), 'wb') as f:
                f.write(data.tobytes())
            meta['files'][fk] = {'tile': tile, 'year': year, 'n': int(n), 'last': last, 'months': months,
                                 'scenes_per_month': [per_month[m] for m in range(1, 13)],
                                 'clear_share_per_month': [round(float((out[m] != 255).mean()), 3) for m in range(12)]}
            print(fk, n, 'last', last, 'months', months, 'bytes', data.nbytes, flush=True)
    with open(os.path.join(odir, 'index.json'), 'w') as f:
        json.dump(meta, f, separators=(',', ':'))


if __name__ == '__main__':
    main()
