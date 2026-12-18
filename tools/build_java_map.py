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

Second cutoff (added 18 Dec 2026, docs/data-0601.md)
  --cutoff 0601 with --test/--later pointing at the 1 June cell tables and --chance at their curves
  writes the 1 June layer next to the 30 June one and changes no 30 June file:
  cells/<TILE>_<YEAR>_0601.bin  same layout; same cells in the same order as cells/<TILE>_<YEAR>.bin
                                (checked; a file whose cell set differed would carry its own n and origin)
  cells/overview_<YEAR>_0601.bin  the same sample points as overview_<YEAR>.bin, 1 June codes
  cells/index.json          gains "cutoffs", "chance_0601" {edges, mean}, "overview_0601" and the
                            files "<TILE>_<YEAR>_0601"; every other entry is kept as it is
  cells/chance_0601.json    edges, stated, observed, reliability, words_only (the java.json "chance"
                            block for the 1 June curves)
  districts_0601.json       districts.json for the 1 June scores (same districts, same columns)
  In --cutoff 0601 mode --json and --out keep their meaning; java.json is not written.
  A 30 June run (no --cutoff) keeps the 1 June files and index entries it finds.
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


def table_paths(a):
    """tile -> cell table, as main() finds them (test tables by their tile column, later tables by name)."""
    paths = {}
    for p in glob.glob(a.test + '/*_cells.csv'):
        paths[pd.read_csv(p, usecols=['tile'], nrows=1).tile.iloc[0]] = p
    for p in glob.glob(a.later + '/*_cells.csv'):
        paths.setdefault(pd.read_csv(p, usecols=['tile'], nrows=1).tile.iloc[0], p)
    return paths


def second_cutoff(a):
    """The 1 June layer: per-cell files, overview sample, index entries, chance block and districts.
    Reads the 30 June files already in --out for the cell order and the sample points."""
    cut = a.cutoff
    CH = json.load(open(a.chance))
    idx_path = a.out + '/cells/index.json'
    index = json.load(open(idx_path))
    order = index['regions']
    paths = table_paths(a)
    kab_r, kab_p = admin_raster(a.admin + '/kab.geojson')
    kec_r, kec_p = admin_raster(a.admin + '/kec.geojson')
    files = {k: v for k, v in index['files'].items() if not k.endswith('_' + cut)}
    agg = {}
    codes = {}         # (tile, year) -> (keys of the 30 June file order, 1 June code in that order)
    same_all = True
    cols = ['tile', 'lat', 'lon', 'year', 'label_L0', 'model_score', 'pct_among_judged']
    for tile in order:
        d = pd.read_csv(paths[tile], usecols=cols)
        d = d[d.pct_among_judged.notna() & d.model_score.notna()]
        for year, g in d.groupby('year'):
            year = int(year)
            k30 = f'{tile}_{year}'
            if k30 not in files:
                print(k30, 'has no 30 June file; no 1 June file written', flush=True)
                continue
            m30 = files[k30]
            y = g.label_L0.values.astype(int)
            fifth = np.clip((g.pct_among_judged.values // 20).astype(int), 0, 4)
            curve = CH['curves'].get(k30)
            if curve:
                chance = np.interp(g.model_score.values, curve[0], curve[1])
                band = np.digitize(chance, CH['edges']).astype(int)
            else:
                chance = np.zeros(len(g)); band = np.full(len(g), 7)
            code = (fifth | (y << 3) | (band << 4)).astype(np.uint8)
            # the cells of the 30 June file, in its order
            buf = open(f'{a.out}/cells/{k30}.bin', 'rb').read()
            n30 = m30['n']
            la30 = np.frombuffer(buf, np.uint16, n30, 0)
            lo30 = np.frombuffer(buf, np.uint16, n30, 2 * n30)
            co30 = np.frombuffer(buf, np.uint8, n30, 4 * n30)
            la = np.round((g.lat.values - m30['lat0']) / STEP)
            lo = np.round((g.lon.values - m30['lon0']) / STEP)
            key = la.astype(np.int64) * 70000 + lo.astype(np.int64)
            key30 = la30.astype(np.int64) * 70000 + lo30.astype(np.int64)
            same = len(g) == n30 and np.array_equal(np.sort(key), np.sort(key30))
            if same:
                o = np.argsort(key)
                pos = o[np.searchsorted(key[o], key30)]
                assert np.array_equal(key[pos], key30)
                code, chance, fifth, y = code[pos], chance[pos], fifth[pos], y[pos]
                lat, lon = g.lat.values[pos], g.lon.values[pos]
                assert np.array_equal((co30 >> 3) & 1, y.astype(np.uint8)), (k30, 'shortfall bit differs from the 30 June file')
                body = buf[:4 * n30]
                meta = dict(m30)
            else:                                # its own cell set: own origin and count
                same_all = False
                lat0, lon0 = float(g.lat.min()), float(g.lon.min())
                body = (np.round((g.lat.values - lat0) / STEP).astype(np.uint16).tobytes()
                        + np.round((g.lon.values - lon0) / STEP).astype(np.uint16).tobytes())
                lat, lon = g.lat.values, g.lon.values
                meta = {'n': int(len(g)), 'lat0': lat0, 'lon0': lon0, 'shortfall': int(y.sum()),
                        'bbox': [float(g.lon.min()), float(g.lat.min()), float(g.lon.max()), float(g.lat.max())]}
                key30 = None
            with open(f'{a.out}/cells/{k30}_{cut}.bin', 'wb') as f:
                f.write(body); f.write(code.tobytes())
            meta['same_cells_as'] = k30 if same else None
            index['files'][f'{k30}_{cut}'] = meta
            codes[(tile, year)] = (np.round(lat * 1e5).astype(np.int64) * 100000000 + np.round(lon * 1e5).astype(np.int64), code)
            for level, r, props in (('kab', kab_r, kab_p), ('kec', kec_r, kec_p)):
                u = lookup(r, lat, lon)
                m = agg.setdefault((year, level), np.zeros((len(props) + 1, 5)))
                hi = fifth == 4
                for j, w in enumerate((np.ones(len(u), bool), hi, y == 1, hi & (y == 1))):
                    m[:, j] += np.bincount(u[w], minlength=len(props) + 1)
                m[:, 4] += np.bincount(u, weights=chance, minlength=len(props) + 1)
            moved = int((((co30 >> 4) & 7) != ((code >> 4) & 7)).sum()) if same else None
            print(k30, cut, len(g), 'same cells' if same else 'OWN CELL SET', 'band changed', moved, flush=True)

    # overview sample: the points of overview_<YEAR>.bin, each with its 1 June code
    index['overview_' + cut] = {}
    for year, n in index['overview'].items():
        buf = open(f'{a.out}/cells/overview_{year}.bin', 'rb').read()
        la = np.frombuffer(buf, np.int32, n, 0); lo = np.frombuffer(buf, np.int32, n, 4 * n)
        rg = np.frombuffer(buf, np.uint8, n, 9 * n)
        co = np.full(n, 0x70, np.uint8)
        found = np.zeros(n, bool)
        kk = la.astype(np.int64) * 100000000 + lo.astype(np.int64)
        for r, tile in enumerate(order):
            sel = np.where(rg == r)[0]
            if not len(sel) or (tile, int(year)) not in codes:
                continue
            ck, cc = codes[(tile, int(year))]
            o = np.argsort(ck)
            p = np.clip(np.searchsorted(ck[o], kk[sel]), 0, len(o) - 1)
            hit = ck[o][p] == kk[sel]
            co[sel[hit]] = cc[o][p][hit]
            found[sel[hit]] = True
        assert found.all(), (year, 'overview points without a 1 June cell', int((~found).sum()))
        with open(f'{a.out}/cells/overview_{year}_{cut}.bin', 'wb') as f:
            f.write(buf[:8 * n]); f.write(co.tobytes()); f.write(buf[9 * n:])
        index['overview_' + cut][year] = int(n)
    index['cutoffs'] = sorted(set(index.get('cutoffs', ['0630'])) | {cut})
    index['chance_' + cut] = {'edges': CH['edges'], 'mean': CH['class_mean']}
    json.dump(index, open(idx_path, 'w'), separators=(',', ':'))
    json.dump({'cutoff': cut, 'edges': CH['edges'], 'stated': CH['class_mean'], 'observed': CH['class_observed'],
               'reliability': CH['reliability'], 'words_only': CH.get('words_only')},
              open(f'{a.out}/cells/chance_{cut}.json', 'w'), separators=(',', ':'))

    # districts, as in main(), from the 1 June ranks and chances
    old = json.load(open(a.out + '/districts.json'))
    dj = {'cutoff': cut, 'cell_ha': CELL_HA, 'min_cells': old['min_cells'], 'kab': old['kab'], 'kec': {}, 'years': {}}
    for level, props in (('kab', kab_p), ('kec', kec_p)):
        keep = np.zeros(len(props) + 1, bool)
        for (year, lv), m in agg.items():
            if lv == level:
                keep |= m[:, 0] >= dj['min_cells']
        keep[0] = False
        if level == 'kec':
            for i in np.where(keep)[0]:
                p = props[i - 1]
                dj['kec'][p['k']] = [p['n'], p['lat'], p['lon']]
        for (year, lv), m in agg.items():
            if lv == level:
                dj['years'].setdefault(str(year), {})[level] = {props[i - 1]['k']: [int(round(v)) for v in m[i]] for i in np.where(keep)[0] if m[i, 0] > 0}
                dj['years'][str(year)].setdefault('unassigned', {})[level] = int(m[0, 0])
    json.dump(dj, open(a.out + f'/districts_{cut}.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    print('index', cut, 'files', sum(k.endswith('_' + cut) for k in index['files']), 'same cells everywhere', same_all)


def main():
    ap = argparse.ArgumentParser()
    for a in ('test', 'later', 'admin', 'json', 'out'):
        ap.add_argument('--' + a, required=True)
    ap.add_argument('--chance')
    ap.add_argument('--cutoff', default='0630', choices=['0630', '0601'])
    a = ap.parse_args()
    if a.cutoff != '0630':
        return second_cutoff(a)
    CH = json.load(open(a.chance)) if a.chance else None
    os.makedirs(a.out + '/cells', exist_ok=True)
    os.makedirs(a.out + '/admin', exist_ok=True)
    for f in glob.glob(a.out + '/cells/*.bin'):
        if not f.endswith('_0601.bin'):      # the 1 June layer (--cutoff 0601) is kept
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
    old = a.out + '/cells/index.json'
    if os.path.exists(old):                  # keep the 1 June entries of an earlier --cutoff 0601 run
        prev = json.load(open(old))
        for k in ('cutoffs', 'chance_0601', 'overview_0601'):
            if k in prev:
                index[k] = prev[k]
        for k, v in prev.get('files', {}).items():
            if k.endswith('_0601'):
                index['files'][k] = v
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
