"""Pack the Java-wide cell scores for the web map.

Inputs
  --test DIR    cell tables of the ten-region test (<TILE>_cells.csv, tasik_cells.csv)
  --later DIR   cell tables and <TILE>.json results of the later run on the other tiles
  --admin DIR   kab.geojson and kec.geojson (cahyadsn/wilayah_boundaries, MIT)
  --json FILE   the existing java/data/java.json (test results); it is extended, not replaced
  --out DIR     java/data
  --chance FILE score-to-chance curves per tile and season (curves.json; optional)

A cell is kept when it was judged (it has a ranking among judged cells of its region and season).

Outputs in --out
  cells/<TILE>_<YEAR>.bin   uint16 lat offsets, uint16 lon offsets, then one byte per cell
                            (bits 0-2 rank fifth 0..4, bit 3 shortfall, bits 4-6 chance band 0..4, 7 = none)
  cells/overview_<YEAR>.bin a sample of every region for the zoomed-out view
                            int32 lat*1e5, int32 lon*1e5, byte as above, byte region
  cells/index.json          origin, step and cell counts for each file
  admin/kab.geojson, admin/kec.geojson
  districts.json            cells per kabupaten and kecamatan: scored, highest fifth, shortfall, both,
                            expected shortfall (sum of the stated chances)
  java.json                 regions of the test plus the later tiles and their check
"""
import argparse
import glob
import json
import os
import shutil

import numpy as np
import pandas as pd
from rasterio import features
from rasterio.transform import from_origin
from scipy import stats

STEP = 2e-5           # degrees per offset unit, about 2 m
SAMPLE = 0.06         # share of cells in the zoomed-out view
SAMPLE_MAX = 12000    # per region and season
TEST = ['48MXU', '48MYU', '48MZT', '48MZS', '49MBN', '49MCM', '49MDN', '49MEM', '49MFN', '49LGL']
CELL_HA = 0.64        # 80 m x 80 m
# admin raster: 0.001 degrees (about 110 m) over Java and Madura
W, N, RES, NX, NY = 105.0, -5.0, 0.001, 9800, 4000


def admin_raster(path):
    gj = json.load(open(path, encoding='utf-8'))
    shapes = [(f['geometry'], i + 1) for i, f in enumerate(gj['features'])]
    r = features.rasterize(shapes, out_shape=(NY, NX), transform=from_origin(W, N, RES, RES), fill=0, dtype='uint16')
    return r, [f['properties'] for f in gj['features']]


def lookup(r, lat, lon):
    col = np.clip(((lon - W) / RES).astype(int), 0, NX - 1)
    row = np.clip(((N - lat) / RES).astype(int), 0, NY - 1)
    return r[row, col]


def short_name(n):
    return n.replace('Kabupaten Administrasi ', '').replace('Kota Administrasi ', 'Kota ').replace('Kabupaten ', '')


def main():
    ap = argparse.ArgumentParser()
    for a in ('test', 'later', 'admin', 'json', 'out'):
        ap.add_argument('--' + a, required=True)
    ap.add_argument('--chance')
    a = ap.parse_args()
    CH = json.load(open(a.chance)) if a.chance else None
    os.makedirs(a.out + '/cells', exist_ok=True)
    os.makedirs(a.out + '/admin', exist_ok=True)
    for f in glob.glob(a.out + '/cells/*.bin'):
        os.remove(f)
    rng = np.random.default_rng(20261217)
    kab_r, kab_p = admin_raster(a.admin + '/kab.geojson')
    kec_r, kec_p = admin_raster(a.admin + '/kec.geojson')

    later = {}
    for p in sorted(glob.glob(a.later + '/*.json')):
        j = json.load(open(p))
        if not j.get('skipped'):
            later[j['tile']] = j
    order = TEST + sorted(later)
    paths = {}
    for p in glob.glob(a.test + '/*_cells.csv'):
        paths[pd.read_csv(p, usecols=['tile'], nrows=1).tile.iloc[0]] = p
    for t in later:
        paths[t] = f'{a.later}/{t}_cells.csv'

    index = {'step': STEP, 'regions': order, 'tested': TEST, 'files': {}, 'overview': {}}
    if CH:
        index['chance'] = {'edges': CH['edges'], 'mean': CH['class_mean']}
    over = {}
    agg = {}        # (year, level) -> array [n_units + 1, 5]: scored, top fifth, shortfall, both, sum of chances
    info = {}       # tile -> bbox, label point, main kabupaten
    cols = ['tile', 'lat', 'lon', 'year', 'label_L0', 'model_score', 'pct_among_judged']
    for tile in order:
        d = pd.read_csv(paths[tile], usecols=cols)
        d = d[d.pct_among_judged.notna() & d.model_score.notna()]
        kab_all = lookup(kab_r, d.lat.values, d.lon.values)
        top = np.bincount(kab_all[kab_all > 0], minlength=len(kab_p) + 1).argsort()[::-1][:3]
        share = np.bincount(kab_all, minlength=len(kab_p) + 1) / max(1, len(kab_all))
        names = [short_name(kab_p[i - 1]['n']) for i in top if i > 0 and share[i] >= 0.12]
        info[tile] = {
            'bbox': [round(float(d.lon.min()), 3), round(float(d.lat.min()), 3), round(float(d.lon.max()), 3), round(float(d.lat.max()), 3)],
            'lat': round(float(d.lat.quantile(0.98)), 4), 'lon': round(float(d.lon.quantile(0.5)), 4),
            'kab': names or [short_name(kab_p[top[0] - 1]['n'])],
        }
        for year, g in d.groupby('year'):
            year = int(year)
            y = g.label_L0.values.astype(int)
            fifth = np.clip((g.pct_among_judged.values // 20).astype(int), 0, 4)
            curve = CH['curves'].get(f'{tile}_{year}') if CH else None
            if curve:
                chance = np.interp(g.model_score.values, curve[0], curve[1])
                band = np.digitize(chance, CH['edges']).astype(int)
            else:
                chance = np.zeros(len(g)); band = np.full(len(g), 7)
            code = (fifth | (y << 3) | (band << 4)).astype(np.uint8)
            lat0, lon0 = float(g.lat.min()), float(g.lon.min())
            la = np.round((g.lat.values - lat0) / STEP).astype(np.uint16)
            lo = np.round((g.lon.values - lon0) / STEP).astype(np.uint16)
            with open(f'{a.out}/cells/{tile}_{year}.bin', 'wb') as f:
                f.write(la.tobytes()); f.write(lo.tobytes()); f.write(code.tobytes())
            index['files'][f'{tile}_{year}'] = {
                'n': int(len(g)), 'lat0': lat0, 'lon0': lon0, 'shortfall': int(y.sum()),
                'bbox': [float(g.lon.min()), float(g.lat.min()), float(g.lon.max()), float(g.lat.max())],
            }
            k = int(min(SAMPLE_MAX, max(1500, round(SAMPLE * len(g))), len(g)))
            pick = rng.choice(len(g), size=k, replace=False)
            over.setdefault(year, []).append((
                np.round(g.lat.values[pick] * 1e5).astype(np.int32), np.round(g.lon.values[pick] * 1e5).astype(np.int32),
                code[pick], np.full(k, order.index(tile), np.uint8)))
            for level, r, props in (('kab', kab_r, kab_p), ('kec', kec_r, kec_p)):
                u = lookup(r, g.lat.values, g.lon.values)
                m = agg.setdefault((year, level), np.zeros((len(props) + 1, 5)))
                hi = fifth == 4
                for j, w in enumerate((np.ones(len(u), bool), hi, y == 1, hi & (y == 1))):
                    m[:, j] += np.bincount(u[w], minlength=len(props) + 1)
                m[:, 4] += np.bincount(u, weights=chance, minlength=len(props) + 1)
        print(tile, info[tile]['kab'], {k: v['n'] for k, v in index['files'].items() if k.startswith(tile)}, flush=True)

    for year, parts in over.items():
        la, lo, co, rg = (np.concatenate([p[i] for p in parts]) for i in range(4))
        with open(f'{a.out}/cells/overview_{year}.bin', 'wb') as f:
            f.write(la.tobytes()); f.write(lo.tobytes()); f.write(co.tobytes()); f.write(rg.tobytes())
        index['overview'][str(year)] = int(len(la))
    json.dump(index, open(a.out + '/cells/index.json', 'w'), separators=(',', ':'))

    # districts
    dj = {'cell_ha': CELL_HA, 'min_cells': 50, 'kab': {}, 'kec': {}, 'years': {}}
    for level, props in (('kab', kab_p), ('kec', kec_p)):
        keep = np.zeros(len(props) + 1, bool)
        for (year, lv), m in agg.items():
            if lv == level:
                keep |= m[:, 0] >= dj['min_cells']
        keep[0] = False
        named = range(1, len(props) + 1) if level == 'kab' else np.where(keep)[0]   # every kabupaten keeps its name
        for i in named:
            p = props[i - 1]
            dj[level][p['k']] = [short_name(p['n']) if level == 'kab' else p['n'], p['lat'], p['lon']]
        for (year, lv), m in agg.items():
            if lv == level:
                dj['years'].setdefault(str(year), {})[level] = {props[i - 1]['k']: [int(round(v)) for v in m[i]] for i in np.where(keep)[0] if m[i, 0] > 0}
                dj['years'][str(year)].setdefault('unassigned', {})[level] = int(m[0, 0])
    json.dump(dj, open(a.out + '/districts.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    for level in ('kab', 'kec'):
        shutil.copy(f'{a.admin}/{level}.geojson', f'{a.out}/admin/{level}.geojson')

    # java.json: the ten test regions stay as they are; the later tiles are added
    J = json.load(open(a.json))
    J['regions'] = [r for r in J['regions'] if r['tile'] in TEST]
    for r in J['regions']:
        r['tested'] = True
        r['bbox'] = info[r['tile']]['bbox']
    rows = []
    for t in sorted(later):
        folds = later[t]['folds']
        cut = {}
        for c in ('0601', '0630'):
            ok = [f for f in folds if f['cutoff'] == c and f.get('eligible')]
            if ok:
                cut[c] = {'m': round(float(np.mean([f['auc_model'] for f in ok])), 3), 'r': round(float(np.mean([f['auc_rule'] for f in ok])), 3)}
        nm = '-'.join(info[t]['kab'])
        J['regions'].append({
            'tile': t, 'name': nm, 'short': info[t]['kab'][0], 'tested': False, 'lat': info[t]['lat'], 'lon': info[t]['lon'],
            'bbox': info[t]['bbox'], 'cut': cut,
            'folds': [{'year': f['year'], 'ok': bool(f.get('eligible')), 'n': f['n_eval'], 'fail': f['n_fail'],
                       'm': round(f['auc_model'], 3) if f.get('eligible') else None,
                       'r': round(f['auc_rule'], 3) if f.get('eligible') else None}
                      for f in folds if f['cutoff'] == '0630'],
        })
        if cut:
            rows.append((t, cut))
    lat = {}
    for c in ('0601', '0630'):
        d = np.array([[x[c]['m'], x[c]['r']] for _, x in rows if c in x])
        if len(d) >= 2:
            diff = d[:, 0] - d[:, 1]
            h = stats.t.ppf(0.975, len(diff) - 1) * diff.std(ddof=1) / np.sqrt(len(diff))
            lat[c] = {'T': int(len(d)), 'm': round(float(d[:, 0].mean()), 3), 'r': round(float(d[:, 1].mean()), 3),
                      'd': round(float(diff.mean()), 3), 'dlb': round(float(diff.mean() - h), 3), 'dub': round(float(diff.mean() + h), 3),
                      'won': int((diff > 0).sum())}
    J['later'] = {'date': '2026-12-17', 'tiles': len(later), 'cut': lat,
                  'n_scored': int(sum(v['n'] for k, v in index['files'].items() if k[:5] not in TEST))}
    J['n_map'] = {y: int(sum(v['n'] for k, v in index['files'].items() if k.endswith(y))) for y in ('2023', '2026')}
    fi = a.test + '/feature_importance.json'
    if os.path.exists(fi):
        F = json.load(open(fi))
        top = sorted(zip(F['names'], F['gain_share_mean']), key=lambda kv: -kv[1])[:6]
        J['importance'] = [[k, round(float(v), 3)] for k, v in top]
    if CH:
        J['chance'] = {'edges': CH['edges'], 'stated': CH['class_mean'], 'observed': CH['class_observed'],
                       'reliability': CH['reliability']}
    json.dump(J, open(a.out + '/java.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print(json.dumps(J['later']), J['n_map'])


if __name__ == '__main__':
    main()
