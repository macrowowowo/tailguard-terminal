#!/usr/bin/env python3
"""Write the light overview of the Java map, drawn first on phones.

The full wide-view sample (cells/overview_<YEAR>.bin) is about 1.1 MB, which
takes several seconds on a phone connection. This file sums the existing cell
files into squares of about 2 km (STEP degrees), one square per region tile,
so phones can draw all of Java from a file of about a tenth of that size and
load the full 80 m cells only when zoomed in.

It reads only the published cell files, so anyone can rebuild it from the site
itself. The cell files are not changed.

  python3 tools/build_overview.py            (defaults to java/data)
  python3 tools/build_overview.py --data java/data

Input   <data>/cells/index.json, <data>/cells/<TILE>_<YEAR>.bin
Output  <data>/overview.json            origin, step, square counts, how it was made
        <data>/overview_<YEAR>.bin      for n squares, in this order
          n uint16  lat index   (lat = lat0 + i * step, the square's centre)
          n uint16  lon index   (lon = lon0 + j * step)
          n uint8   code, same bits as the cell files
                      bits 0-2  rank fifth, the median fifth of the cells in the square
                      bit  3    1 when at least SEEN_SHARE of the square's cells had a shortfall seen
                      bits 4-6  chance band of the square's mean stated chance (same edges as
                                the cells), 7 = no cell with a stated chance
          n uint8   region, index into index.json "regions"
          n uint8   scored cells in the square, capped at 255

A square never mixes two region tiles, so the map can hide the squares of a
region once its full cells are on screen.

1 June version (added 18 Dec 2026, docs/data-0601.md)
  python3 tools/build_overview.py --cutoff 0601
reads cells/<TILE>_<YEAR>_0601.bin and the index's "chance_0601" block and writes
<data>/overview_<YEAR>_0601.bin and <data>/overview_0601.json (same layout, same squares when the
cell files hold the same cells). The 30 June files are not touched.
"""
import argparse
import json
import os

import numpy as np

STEP = 0.02          # degrees, about 2.2 km
SEEN_SHARE = 0.25    # same as the top chance edge, "over 25 in 100"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--data', default=os.path.join(os.path.dirname(__file__), '..', 'java', 'data'))
    ap.add_argument('--cutoff', default='0630', choices=['0630', '0601'])
    a = ap.parse_args()
    sfx = '' if a.cutoff == '0630' else '_' + a.cutoff
    idx = json.load(open(os.path.join(a.data, 'cells', 'index.json')))
    step, regions = idx['step'], idx['regions']
    ch = idx['chance' + sfx]
    edges = np.array(ch['edges'])
    mean = np.array(ch['mean'] + [np.nan, np.nan, np.nan])   # band 5..7 have no chance
    lat0 = lon0 = None
    for k, m in idx['files'].items():
        if k.endswith('_0601'):                 # the grid origin comes from the 30 June files, as before
            continue
        b = m['bbox']
        lat0 = b[1] if lat0 is None else min(lat0, b[1])
        lon0 = b[0] if lon0 is None else min(lon0, b[0])
    lat0 = np.floor(lat0 / STEP) * STEP
    lon0 = np.floor(lon0 / STEP) * STEP
    meta = {'step': STEP, 'lat0': round(lat0, 5), 'lon0': round(lon0, 5), 'seen_share': SEEN_SHARE,
            'years': {}, 'made_from': 'cells/<TILE>_<YEAR>.bin, tools/build_overview.py'}
    if sfx:
        meta['cutoff'] = a.cutoff
        meta['made_from'] = f'cells/<TILE>_<YEAR>{sfx}.bin, tools/build_overview.py --cutoff {a.cutoff}'
    years = sorted({k.split('_')[1] for k in idx['files']})
    for year in years:
        out = []
        for r, tile in enumerate(regions):
            key = tile + '_' + year + sfx
            m = idx['files'].get(key)
            if not m:
                continue
            n = m['n']
            buf = open(os.path.join(a.data, 'cells', key + '.bin'), 'rb').read()
            la = np.frombuffer(buf, np.uint16, n, 0).astype(np.float64)
            lo = np.frombuffer(buf, np.uint16, n, 2 * n).astype(np.float64)
            co = np.frombuffer(buf, np.uint8, n, 4 * n)
            lat = m['lat0'] + la * step
            lon = m['lon0'] + lo * step
            gi = np.floor((lat - lat0) / STEP).astype(np.int64)
            gj = np.floor((lon - lon0) / STEP).astype(np.int64)
            sq = gi * 100000 + gj
            order = np.argsort(sq, kind='stable')
            sq, co = sq[order], co[order]
            starts = np.r_[0, np.nonzero(np.diff(sq))[0] + 1]
            ends = np.r_[starts[1:], len(sq)]
            for s, e in zip(starts, ends):
                c = co[s:e]
                band = (c >> 4) & 7
                stated = band <= 4
                if stated.any():
                    mc = mean[band[stated]].mean()
                    p = int(np.searchsorted(edges, mc, side='right'))
                else:
                    p = 7
                q = int(np.median(c & 7))
                seen = ((c >> 3) & 1).mean() >= SEEN_SHARE
                code = q | (int(seen) << 3) | (p << 4)
                out.append((int(sq[s] // 100000), int(sq[s] % 100000), code, r, min(255, e - s)))
        arr = np.array(out, dtype=np.int64)
        n = len(arr)
        with open(os.path.join(a.data, f'overview_{year}{sfx}.bin'), 'wb') as f:
            f.write(arr[:, 0].astype(np.uint16).tobytes())
            f.write(arr[:, 1].astype(np.uint16).tobytes())
            f.write(arr[:, 2].astype(np.uint8).tobytes())
            f.write(arr[:, 3].astype(np.uint8).tobytes())
            f.write(arr[:, 4].astype(np.uint8).tobytes())
        meta['years'][year] = {'n': n, 'file': f'overview_{year}{sfx}.bin'}
        print(year, n, 'squares', 7 * n, 'bytes')
    with open(os.path.join(a.data, f'overview{sfx}.json'), 'w') as f:
        json.dump(meta, f, indent=1)


if __name__ == '__main__':
    main()
