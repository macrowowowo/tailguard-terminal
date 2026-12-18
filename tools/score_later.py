#!/usr/bin/env python3
"""The later check on the 18 other Java tiles (javawide/score_all.py), keeping the 1 June scores too.

This is score_all.py of 17 Dec 2026 (sealed, sha256 1773d322...) with only these changes:
  1. score_all.py fitted the 1 June model of every tile and season, used it for the 1 June AUC, and
     then dropped its per-cell scores (score_map kept the 30 June scores only). Here the per-cell
     scores of both cutoffs are kept: <OUT>/<TILE>_cells.csv (30 June, the same table as before) and
     <OUT_0601>/<TILE>_cells.csv (1 June, same columns, same cells, same order).
  2. For the "why" bytes, the LightGBM pred_contrib of each cutoff's model is saved for the judged
     cells: <OUT_WHY>/<cut>/<TILE>_<YEAR>.npz (lat, lon, X, con, bias, names, score).
  3. Paths come from the environment (JW_DATA, JW_OUT, JW_OUT_0601, JW_OUT_WHY, JW_CODE) and
     LightGBM threads from JW_THREADS (score_all.py used n_jobs=4 from run_java.py).
Nothing else changed: ownership, labels, features, training set, 20 km buffer, comparator,
eligibility and model settings are the functions of the frozen run_java.py, called as before.

Usage: JW_DATA=... JW_OUT=... python3 tools/score_later.py TILE [TILE ...]
"""
import json
import os
import sys
import time

import numpy as np
from pyproj import Transformer
from scipy import stats
from scipy.spatial import cKDTree

sys.path.insert(0, os.environ.get('JW_CODE', '/home/user/tg/java/analysis'))
import run_java as R  # noqa: E402

R.GBM_PARAMS['n_jobs'] = int(os.environ.get('JW_THREADS', R.GBM_PARAMS['n_jobs']))
NEW_DATA = os.environ['JW_DATA']
OLD_DATA = R.DATA
OUT = os.environ['JW_OUT']
OUT_0601 = os.environ.get('JW_OUT_0601', OUT + '_0601')
OUT_WHY = os.environ.get('JW_OUT_WHY', OUT + '_why')
YEARS = [2022, 2023, 2025, 2026]
TARGETS = [2023, 2026]
CUTS = ['0601', '0630']
G = R.G


def data_dir(tile):
    return (OLD_DATA if os.path.exists(f'{OLD_DATA}/{tile}/static.npz') else NEW_DATA) + '/' + tile


class Footprint:
    """The 1372 x 1372 grid of one tile, for 'is this point inside the tile' tests."""

    def __init__(self, tile):
        st = np.load(data_dir(tile) + '/static.npz')
        meta = json.loads(str(st['meta']))
        self.tile = tile
        self.tf = Transformer.from_crs('EPSG:4326', meta['crs'], always_xy=True)
        a = meta['transform']
        self.x0, self.dx, self.y0, self.dy = a[2], a[0], a[5], a[4]
        self.centre = (float(st['lat'].astype(np.float64).mean()), float(st['lon'].astype(np.float64).mean()))

    def contains(self, lat, lon):
        x, y = self.tf.transform(lon, lat)
        col = (np.asarray(x) - self.x0) / self.dx
        row = (np.asarray(y) - self.y0) / self.dy
        return (col >= 0) & (col < G) & (row >= 0) & (row < G)


def load_year(tile, year):
    z = np.load(f'{data_dir(tile)}/{year}.npz')
    doys = R.dates_to_doy(z['dates'], year)
    assert np.all(np.diff(doys) > 0)
    return z['ndvi'], z['lswi'], doys


def training_data(geo):
    """Cached training samples of the ten test tiles at each cutoff: X, y, km coordinates, tile-year id."""
    out = {}
    for cut in CUTS:
        parts = []
        for B in geo['order']:
            c = np.load(f'{R.CACHE}/feat/{B}_cells.npz')
            cd = {k: c[k] for k in c.files}
            for Z in R.TARGET_YEARS:
                idx = cd[f'train_{Z}']
                f = np.load(f'{R.CACHE}/feat/{B}_{Z}_{cut}.npz')
                pos = np.searchsorted(f['rows'], idx)
                assert np.array_equal(f['rows'][pos], idx)
                X = np.hstack([f['X'][pos], cd['S'][idx]]).astype(np.float32)
                y = R.compute_labels(cd, Z)['y0'][idx]
                xy = np.column_stack([cd['xkm'][idx], cd['ykm'][idx]])
                parts.append(dict(tile=B, year=Z, X=X, y=y, xy=xy))
        out[cut] = parts
    return out


def write_table(fn, rows_out):
    with open(fn, 'w') as fh:
        fh.write('tile,lat,lon,year,judged,evaluated,in_home_area,label_L0,class,model_score,pct_among_all,pct_among_judged,elev_m\n')
        fh.writelines(rows_out)


def run_tile(tile, geo, train, old_fp, new_fp):
    t0 = time.time()
    st = np.load(f'{NEW_DATA}/{tile}/static.npz')
    ci = st['cell_index'].astype(np.int64)
    N = len(ci)
    lat = st['lat'].ravel()[ci].astype(np.float64)
    lon = st['lon'].ravel()[ci].astype(np.float64)
    xkm, ykm = R.to_km(lat, lon, geo['lat0'])

    # Ownership. A cell already drawn by one of the ten test tiles is left to that tile.
    cxy10 = np.array([R.to_km(geo['centres'][t][0], geo['centres'][t][1], geo['lat0']) for t in geo['order']])
    near10 = R.owner_index(xkm, ykm, cxy10)
    on_old = np.zeros(N, bool)
    for i, t in enumerate(geo['order']):
        m = near10 == i
        if m.any():
            on_old[m] = old_fp[t].contains(lat[m], lon[m])
    # Among the extra tiles: the nearest centre whose grid holds the cell.
    best = np.full(N, np.inf)
    owner = np.full(N, -1)
    names = sorted(new_fp)
    for i, t in enumerate(names):
        cx, cy = R.to_km(new_fp[t].centre[0], new_fp[t].centre[1], geo['lat0'])
        d2 = (xkm - cx) ** 2 + (ykm - cy) ** 2
        inside = new_fp[t].contains(lat, lon)
        take = inside & (d2 < best)
        best[take] = d2[take]
        owner[take] = i
    owned = (owner == names.index(tile)) & ~on_old

    ok_static = (st['builtup_frac'].ravel()[ci] <= 0.2) & (st['water_frac'].ravel()[ci] <= 0.2)
    S = R.static_features(st)
    c = dict(ok_static=ok_static, owned=owned)
    raw = {}
    for y in YEARS:
        raw[y] = load_year(tile, y)
        assert raw[y][0].shape[1] == N
        for k, v in R.year_label_stats(raw[y][0], raw[y][1], raw[y][2], y).items():
            c[f'{k}_{y}'] = v
    c['paddy'] = c['flood_any_2022'] | c['flood_any_2025']
    cand = np.where(ok_static & owned)[0]
    in_home = R.in_home_box(lat, lon)
    res = dict(tile=tile, n_cropland=int(N), n_candidates=int(len(cand)), folds=[])
    if len(cand) < 2000:
        res['skipped'] = 'fewer than 2000 candidate cells'
        return res

    CL = {0: 'none', 1: 'P', 2: 'N', 3: 'N-E', 4: 'N-C'}
    rows_out = {cut: [] for cut in CUTS}
    names_f = R.feature_names(False)
    for Y in TARGETS:
        L = R.compute_labels(c, Y)
        j = L['j0'][cand]
        y0 = L['y0'][cand]
        ev = j & ~in_home[cand]
        score_map = {}
        for cut in CUTS:
            F, _ = R.features_at_cutoff(raw[Y][0], raw[Y][1], raw[Y][2], Y, cut, ci)
            Xc = np.hstack([F[cand], S[cand]]).astype(np.float32)
            assert Xc.shape[1] == len(names_f)
            # training set: other seasons of the ten test tiles, minus the 20 km buffer
            ref = np.column_stack([xkm[cand], ykm[cand]])
            if len(ref) > 150000:
                ref = ref[np.random.default_rng(R.SEED).choice(len(ref), 150000, replace=False)]
            tree = cKDTree(ref)
            Xs, ys, aucs = [], [], []
            for p in train[cut]:
                if p['year'] == Y:
                    continue
                k = R.buffer_keep(p['xy'], tree)
                if k.sum() == 0:
                    continue
                Xs.append(p['X'][k]); ys.append(p['y'][k])
                aucs.append(R.feature_aucs(p['X'][k], p['y'][k]))
            Xtr = np.vstack(Xs); ytr = np.concatenate(ys)
            fold = dict(year=Y, cutoff=cut, n_scored=int(len(cand)), n_judged=int(j.sum()),
                        n_eval=int(ev.sum()), n_fail=int(y0[ev].sum()), n_train=int(len(ytr)),
                        n_train_fail=int(ytr.sum()))
            n, nf = fold['n_eval'], fold['n_fail']
            fold['eligible'] = bool(n >= 2000 and nf >= 100 and n - nf >= 100)
            gbm = R.fit_gbm(Xtr, ytr)
            sc = R.predict_gbm(gbm, Xc)
            if fold['eligible']:
                b = R.choose_bstar(np.array(aucs), names_f)
                sb = R.impute_median(b['sign'] * Xc[ev][:, names_f.index(b['feature'])].astype(np.float64))
                fold['bstar'] = R.bstar_name(b)
                fold['auc_model'] = float(R.auc_fast(sc[ev], y0[ev]))
                fold['auc_rule'] = float(R.auc_fast(sb, y0[ev]))
            res['folds'].append(fold)
            print(tile, json.dumps(fold), flush=True)
            score_map[cut] = sc
            # change 2: contributions of this cutoff's model on the judged cells
            os.makedirs(f'{OUT_WHY}/{cut}', exist_ok=True)
            con = gbm.booster_.predict(Xc[j], pred_contrib=True)
            np.savez_compressed(f'{OUT_WHY}/{cut}/{tile}_{Y}.npz', lat=lat[cand[j]], lon=lon[cand[j]], X=Xc[j],
                                con=con[:, :len(names_f)].astype(np.float32), bias=con[:, len(names_f)].astype(np.float32),
                                names=np.array(names_f), score=sc[j].astype(np.float32))
        cls = L['cls'][cand]
        elev = S[cand, 0]
        for cut in CUTS:            # change 1: one table per cutoff (score_all.py wrote 30 June only)
            sm = score_map[cut]
            pa = 100.0 * (stats.rankdata(sm) - 0.5) / len(sm)
            pj = np.full(len(sm), np.nan)
            if j.any():
                pj[j] = 100.0 * (stats.rankdata(sm[j]) - 0.5) / int(j.sum())
            for q in range(len(cand)):
                i = cand[q]
                jj = bool(j[q])
                rows_out[cut].append('%s,%.5f,%.5f,%d,%d,%d,%d,%s,%s,%.5f,%.2f,%s,%.1f\n' % (
                    tile, lat[i], lon[i], Y, jj, int(ev[q]), int(in_home[i]),
                    (str(int(y0[q])) if jj else ''), (CL[int(cls[q])] if jj else ''), sm[q], pa[q],
                    ('%.2f' % pj[q] if jj else ''), elev[q]))
    write_table(f'{OUT}/{tile}_cells.csv', rows_out[R.PRIMARY])
    write_table(f'{OUT_0601}/{tile}_cells.csv', rows_out['0601'])
    res['seconds'] = round(time.time() - t0)
    return res


def main(tiles):
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(OUT_0601, exist_ok=True)
    geo = json.load(open(R.CACHE + '/geo.json'))
    old_fp = {t: Footprint(t) for t in geo['order']}
    all_new = sorted(t for t in os.listdir(NEW_DATA) if os.path.exists(f'{NEW_DATA}/{t}/static.npz'))
    new_fp = {t: Footprint(t) for t in all_new}
    train = training_data(geo)
    print('training tile-years per cutoff', len(train[CUTS[0]]), 'extra tiles known', all_new, flush=True)
    for t in tiles:
        if os.path.exists(f'{OUT}/{t}.json'):
            continue
        if not all(os.path.exists(f'{NEW_DATA}/{t}/{y}.npz') for y in YEARS):
            print(t, 'not all years on disk, skipped', flush=True)
            continue
        res = run_tile(t, geo, train, old_fp, new_fp)
        json.dump(res, open(f'{OUT}/{t}.json', 'w'), indent=1)
        print(t, 'done', res.get('seconds'), res.get('skipped', ''), flush=True)


if __name__ == '__main__':
    main(sys.argv[1:])
