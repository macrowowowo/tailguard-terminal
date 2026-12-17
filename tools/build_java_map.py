"""Pack the Java-wide test cells for the web map.

Input: the per-region cell tables written by the analysis
(<TILE>_cells.csv: tile, lat, lon, year, judged, evaluated, label_L0,
pct_among_judged, ...). Only cells the test actually scored are kept.

Output, in java/data/cells/:
  <TILE>_<YEAR>.bin  every scored cell of one region and season
                     uint16 lat offsets, then uint16 lon offsets, then one
                     byte per cell (bits 0-2 rank fifth 0..4, bit 3 shortfall)
  overview_<YEAR>.bin  a random sample of every region for the zoomed-out view
                     int32 lat*1e5, int32 lon*1e5, byte as above, byte region
  index.json         origin, step and cell counts for each file

Usage: python tools/build_java_map.py <dir with *_cells.csv> java/data/cells
"""
import glob
import json
import os
import sys

import numpy as np
import pandas as pd

STEP = 2e-5          # degrees per offset unit, about 2 m
OVERVIEW_N = 3500    # sampled cells per region and season
ORDER = ['48MXU', '48MYU', '48MZT', '48MZS', '49MBN', '49MCM', '49MDN', '49MEM', '49MFN', '49LGL']


def main(src, dst):
    os.makedirs(dst, exist_ok=True)
    rng = np.random.default_rng(20261217)
    index = {'step': STEP, 'regions': ORDER, 'files': {}, 'overview': {}}
    over = {}
    cols = ['tile', 'lat', 'lon', 'year', 'evaluated', 'label_L0', 'pct_among_judged']
    for path in sorted(glob.glob(os.path.join(src, '*_cells.csv'))):
        d = pd.read_csv(path, usecols=cols)
        d = d[(d.evaluated == 1) & d.pct_among_judged.notna()]
        tile = d.tile.iloc[0]
        for year, g in d.groupby('year'):
            if g.label_L0.sum() < 50:      # season not scored for this region
                continue
            fifth = np.clip((g.pct_among_judged.values // 20).astype(int), 0, 4)
            code = (fifth | (g.label_L0.values.astype(int) << 3)).astype(np.uint8)
            lat0, lon0 = float(g.lat.min()), float(g.lon.min())
            la = np.round((g.lat.values - lat0) / STEP).astype(np.uint16)
            lo = np.round((g.lon.values - lon0) / STEP).astype(np.uint16)
            name = f'{tile}_{year}.bin'
            with open(os.path.join(dst, name), 'wb') as f:
                f.write(la.tobytes()); f.write(lo.tobytes()); f.write(code.tobytes())
            index['files'][f'{tile}_{year}'] = {
                'n': int(len(g)), 'lat0': lat0, 'lon0': lon0,
                'shortfall': int(g.label_L0.sum()),
                'bbox': [float(g.lon.min()), float(g.lat.min()), float(g.lon.max()), float(g.lat.max())],
            }
            pick = rng.choice(len(g), size=min(OVERVIEW_N, len(g)), replace=False)
            over.setdefault(int(year), []).append((
                np.round(g.lat.values[pick] * 1e5).astype(np.int32),
                np.round(g.lon.values[pick] * 1e5).astype(np.int32),
                code[pick], np.full(len(pick), ORDER.index(tile), np.uint8)))
    for year, parts in over.items():
        la = np.concatenate([p[0] for p in parts]); lo = np.concatenate([p[1] for p in parts])
        co = np.concatenate([p[2] for p in parts]); rg = np.concatenate([p[3] for p in parts])
        with open(os.path.join(dst, f'overview_{year}.bin'), 'wb') as f:
            f.write(la.tobytes()); f.write(lo.tobytes()); f.write(co.tobytes()); f.write(rg.tobytes())
        index['overview'][str(year)] = int(len(la))
    with open(os.path.join(dst, 'index.json'), 'w') as f:
        json.dump(index, f, separators=(',', ':'))
    print(json.dumps({k: v['n'] for k, v in index['files'].items()}), index['overview'])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
