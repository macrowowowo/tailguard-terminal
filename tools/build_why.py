#!/usr/bin/env python3
"""Write the "why this score" files of the Java map.

For every scored cell the 30 June model is asked how much each input pushed
the score up or down (LightGBM pred_contrib, in log-odds). The 27 inputs are
summed into six plain groups. Per cell the site gets three bytes, in the same
order as cells/<TILE>_<YEAR>.bin:

  byte 0  group that pushed the score up most (bits 0-2) and down most
          (bits 3-5); 7 = none above 0.05 log-odds
  byte 1  greenness (NDVI) of the last clear image before 30 June, x250
  byte 2  wetness (LSWI) of that image, (value + 0.5) x250;  255 = no image

  python3 tools/build_why.py --test <10-tile csv dir> --later <extra-tile dir> \
      --why <dir of TILE_YEAR.npz with lat, lon, X, con, names> --out java/data

1 June version (added 18 Dec 2026, docs/data-0601.md): with --cutoff 0601 the tables, the
contributions and the files are those of the 1 June models (tools/rescore_test.py,
tools/score_later.py); the output is cells/<TILE>_<YEAR>_0601.why, in the cell order of
cells/<TILE>_<YEAR>_0601.bin, and cells/why_0601.json. Bytes 1 and 2 then hold the last clear
image on or before 1 June. The 30 June files are not touched.
"""
import argparse
import glob
import json
import os

import numpy as np
import pandas as pd

GROUPS = [
    ['ndvi_last', 'ndvi_max_30', 'ndvi_max_60', 'ndvi_slope_45', 'days_since_max'],          # 0 greenness now
    ['ndvi_max_season', 'doy_max_season', 'ndvi_min_season', 'ndvi_mean_season'],             # 1 greenness, whole season
    ['lswi_last', 'lswi_mean_45', 'flood_60', 'days_since_flood'],                            # 2 wetness and flooding
    ['nb_ndvi_last', 'nb_ndvi_max_60', 'nb_lswi_last', 'nb_ndvi_max_season', 'nb_flood_share'],  # 3 neighbouring land
    ['elev', 'elev_rel3km', 'slope_deg', 'crop_frac', 'crop_density_1km', 'water_1km', 'builtup_frac'],  # 4 terrain
    ['age_last', 'n_looks'],                                                                  # 5 image supply
]
MIN = 0.05


def key(lat, lon):
    return np.round(np.asarray(lat, np.float64) * 1e5).astype(np.int64) * 100000000 + np.round(np.asarray(lon, np.float64) * 1e5).astype(np.int64)


def main():
    ap = argparse.ArgumentParser()
    for a in ('test', 'later', 'why', 'out'):
        ap.add_argument('--' + a, required=True)
    ap.add_argument('--cutoff', default='0630', choices=['0630', '0601'])
    a = ap.parse_args()
    sfx = '' if a.cutoff == '0630' else '_' + a.cutoff
    index = json.load(open(a.out + '/cells/index.json'))
    paths = {}
    for p in glob.glob(a.test + '/*_cells.csv'):
        paths[pd.read_csv(p, usecols=['tile'], nrows=1).tile.iloc[0]] = p
    for p in glob.glob(a.later + '/*_cells.csv'):
        paths.setdefault(pd.read_csv(p, usecols=['tile'], nrows=1).tile.iloc[0], p)
    meta = {'groups': len(GROUPS), 'files': {}}
    if sfx:
        meta['cutoff'] = a.cutoff
    step = index['step']
    for tile in index['regions']:
        d = pd.read_csv(paths[tile], usecols=['lat', 'lon', 'year', 'model_score', 'pct_among_judged'])
        d = d[d.pct_among_judged.notna() & d.model_score.notna()]
        for year, g in d.groupby('year'):
            k = f'{tile}_{int(year)}'
            kf = k + sfx                      # the cell file these bytes belong to
            if kf not in index['files']:
                print(kf, 'no cell file, skipped', flush=True)
                continue
            assert index['files'][kf]['n'] == len(g), kf
            if not os.path.exists(f'{a.why}/{k}.npz'):
                print(k, 'no contributions file, skipped', flush=True)
                continue
            try:
                z = np.load(f'{a.why}/{k}.npz')
            except Exception:      # still being written
                print(k, 'unreadable, skipped', flush=True)
                continue
            names = [str(x) for x in z['names']]
            zk = key(z['lat'], z['lon'])
            o = np.argsort(zk)
            pos = np.searchsorted(zk[o], key(g.lat.values, g.lon.values))
            pos = np.clip(pos, 0, len(o) - 1)
            hit = zk[o][pos] == key(g.lat.values, g.lon.values)
            assert hit.mean() > 0.999, (k, hit.mean())
            i = o[pos]
            assert np.allclose(z['score'][i][hit], g.model_score.values[hit], atol=2e-4), k
            con = z['con'][i]
            G = np.column_stack([con[:, [names.index(f) for f in grp]].sum(1) for grp in GROUPS])
            up = G.argmax(1); up[G.max(1) < MIN] = 7
            dn = G.argmin(1); dn[G.min(1) > -MIN] = 7
            nd = z['X'][i, names.index('ndvi_last')]
            lw = z['X'][i, names.index('lswi_last')]
            b1 = np.where(np.isnan(nd), 255, np.round(np.clip(nd, 0, 1) * 250)).astype(np.uint8)
            b2 = np.where(np.isnan(lw), 255, np.round(np.clip(lw + 0.5, 0, 1) * 250)).astype(np.uint8)
            b0 = (up | (dn << 3)).astype(np.uint8)
            b0[~hit] = 63; b1[~hit] = 255; b2[~hit] = 255
            if sfx:     # the order of the cell file (the 30 June order when the cells are the same)
                fm = index['files'][kf]
                buf = open(f'{a.out}/cells/{kf}.bin', 'rb').read()
                n = fm['n']
                kb = (np.frombuffer(buf, np.uint16, n, 0).astype(np.int64) * 70000
                      + np.frombuffer(buf, np.uint16, n, 2 * n).astype(np.int64))
                kg = (np.round((g.lat.values - fm['lat0']) / step).astype(np.int64) * 70000
                      + np.round((g.lon.values - fm['lon0']) / step).astype(np.int64))
                og = np.argsort(kg)
                p = og[np.searchsorted(kg[og], kb)]
                assert np.array_equal(kg[p], kb), kf
                b0, b1, b2 = b0[p], b1[p], b2[p]
            with open(f'{a.out}/cells/{kf}.why', 'wb') as f:
                f.write(b0.tobytes()); f.write(b1.tobytes()); f.write(b2.tobytes())
            meta['files'][kf] = {'ndvi': round(float(np.nanmedian(nd)), 3), 'lswi': round(float(np.nanmedian(lw)), 3)}
            print(k, len(g), 'up', np.bincount(up, minlength=8).tolist(), flush=True)
    json.dump(meta, open(a.out + f'/cells/why{sfx}.json', 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
