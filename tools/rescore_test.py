#!/usr/bin/env python3
"""Rebuild the per-cell scores of the pre-specified ten-region test, at 30 June and at 1 June.

Why this exists. The web map showed the 30 June version. The 1 June version is the one that was
clearly ahead of the best single rule in the pre-specified test, but its per-cell scores were never
exported (run_java.py only saved the per-cell predictions of the primary cutoff, 30 June). The
original feature cache is gone, so everything is rebuilt from the public Sentinel-2 archive with
the frozen code.

What it runs. Only functions of the frozen run_java.py (sha256 51f9cff9..., checked below), with no
change to features, labels, folds, buffer, samples, comparator or model settings:
  for cutoff in (0630, 0601), for every test tile A and target season Y (2019, 2023, 2026):
    Ctx.run_fold('primary', A, Y, cutoff, Ctx.pairs_primary(A, Y))
  which is the primary fold of PRESPEC section 8.3 (train on the other nine tiles and the other
  seasons, minus a 20 km buffer around A's evaluated cells; B* chosen on the training tile-years).
Only the parts that change no number are left out: logistic regression and the named rules
(do_lr=False, do_rules=False). LightGBM threads can be set (PRESPEC used 4); see --threads.

Per-cell scores. At 30 June the fold writes its own predictions for every candidate cell
(pred/primary_<A>_<Y>_0630.npz, exactly what run_java.py post exports). At 1 June the frozen feature
cache holds only the sampled cells, so the features of every candidate cell are computed with
run_java.features_at_cutoff (the same function), checked equal to the cached sample rows, and scored
with the saved fold model; the predictions on the sampled rows are checked equal to the fold's own.

Output in --out
  0630/<A>_cells.csv, 0601/<A>_cells.csv  the cell table of run_java.py post (same columns, same rule
                                          for percentiles), one per cutoff (48MZS keeps the name
                                          tasik_cells.csv in 0630/ as in the original export)
  why/<cut>/<A>_<Y>.npz                  LightGBM pred_contrib of the fold model for every judged
                                          cell: lat, lon, X, con, names, score (for build_why.py)
  folds.json                             every fold: counts, B*, AUCs, against the published
                                          results.json

  python3 tools/rescore_test.py --code /home/user/tg/java/analysis --published results.json --out DIR
"""
import argparse
import hashlib
import json
import os
import sys
import time

import numpy as np

FROZEN_SHA = '51f9cff905194497f58090ae29b9f68261319c25d97802f4122ad2c9537501e8'
CL = {0: 'none', 1: 'P', 2: 'N', 3: 'N-E', 4: 'N-C'}


def write_table(fn, R, ctx, A, scores_by_year, cut):
    """The cell export of run_java.stage_post, for one tile: every candidate cell of 2023 and 2026."""
    from scipy import stats
    c = ctx.cells[A]
    with open(fn, 'w') as fh:
        fh.write('tile,lat,lon,year,judged,evaluated,in_home_area,label_L0,class,model_score,pct_among_all,pct_among_judged,elev_m\n')
        for Y in (2023, 2026):
            L = ctx.labels[(A, Y)]
            rows, sc = scores_by_year.get(Y, (None, None))
            if rows is None:
                rows = np.where(c['ok_static'] & c['owned'])[0]
                sc = np.full(len(rows), np.nan); pa = sc.copy(); pj = sc.copy()
                j = L['j0'][rows]
            else:
                sc = sc.astype(np.float64)
                pa = 100.0 * (stats.rankdata(sc) - 0.5) / len(sc)
                j = L['j0'][rows]
                pj = np.full(len(sc), np.nan)
                if j.any():
                    pj[j] = 100.0 * (stats.rankdata(sc[j]) - 0.5) / int(j.sum())
            isev = np.isin(rows, c[f'eval_{Y}'])
            y0 = L['y0'][rows]; cls = L['cls'][rows]
            for q in range(len(rows)):
                r = rows[q]
                fh.write('%s,%.5f,%.5f,%d,%d,%d,%d,%s,%s,%s,%s,%s,%.1f\n' % (
                    A, c['lat'][r], c['lon'][r], Y, j[q], isev[q], c['in_home'][r],
                    (int(y0[q]) if j[q] else ''), (CL[int(cls[q])] if j[q] else ''),
                    ('%.5f' % sc[q] if np.isfinite(sc[q]) else ''), ('%.2f' % pa[q] if np.isfinite(pa[q]) else ''),
                    ('%.2f' % pj[q] if np.isfinite(pj[q]) else ''), c['S'][r, 0]))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--code', required=True, help='folder holding the frozen run_java.py')
    ap.add_argument('--published', required=True, help='published results.json of the test')
    ap.add_argument('--out', required=True)
    ap.add_argument('--cuts', default='0630,0601')
    ap.add_argument('--threads', type=int, default=3)
    ap.add_argument('--mode', default='rebuild', help='result sub-folder of the cache (labels are real)')
    a = ap.parse_args()
    src = os.path.join(a.code, 'run_java.py')
    sha = hashlib.sha256(open(src, 'rb').read()).hexdigest()
    assert sha == FROZEN_SHA, 'run_java.py is not the frozen file: ' + sha
    sys.path.insert(0, a.code)
    import run_java as R
    import lightgbm as lgb
    R.GBM_PARAMS['n_jobs'] = a.threads
    PUB = json.load(open(a.published))
    pub = {(c, f['tile'], f['year']): f for c, fl in PUB['primary_folds'].items() for f in fl}
    os.makedirs(a.out, exist_ok=True)
    t0 = time.time()
    ctx = R.Ctx(a.mode)
    assert not ctx.dry
    R.log('cells loaded, buffers built', round(time.time() - t0))
    tiles = ctx.tiles
    report = {'run_java_sha256': sha, 'lightgbm_threads': a.threads, 'lightgbm_version': lgb.__version__,
              'published': a.published, 'folds': []}
    cuts = a.cuts.split(',')
    for cut in cuts:
        ctx.set_cut(cut)
        odir = os.path.join(a.out, cut)
        wdir = os.path.join(a.out, 'why', cut)
        os.makedirs(odir, exist_ok=True); os.makedirs(wdir, exist_ok=True)
        names = R.feature_names(False)
        for A in tiles:
            c = ctx.cells[A]
            ci = c['ci']
            cand = np.where(c['ok_static'] & c['owned'])[0]
            per_year = {}
            for Y in R.TARGET_YEARS:
                key = f'primary_{cut}_{A}_{Y}'
                res = ctx.cached(key, lambda: ctx.run_fold('primary', A, Y, cut, ctx.pairs_primary(A, Y),
                                                           do_lr=False, save_primary=True, do_rules=False))
                p = pub[(cut, A, Y)]
                row = dict(cutoff=cut, tile=A, year=Y, eligible=res['eligible'], eligible_pub=p['eligible'],
                           n_eval=res['n_eval'], n_eval_pub=p['n_eval'], n_fail=res['n_fail'], n_fail_pub=p['n_fail'],
                           n_train=res['n_train'], n_train_pub=p['n_train'],
                           n_train_fail=res['n_train_fail'], n_train_fail_pub=p['n_train_fail'])
                if res['eligible'] and p['eligible']:
                    row.update(auc_gbm=res['m']['gbm']['auc'], auc_gbm_pub=p['m']['gbm']['auc'],
                               auc_bstar=res['m']['bstar']['auc'], auc_bstar_pub=p['m']['bstar']['auc'],
                               bstar=res['bstar']['name'], bstar_pub=p['bstar']['name'])
                report['folds'].append(row)
                if Y not in (2023, 2026) or not res['eligible']:
                    continue
                pz = np.load(f'{ctx.rdir}/pred/primary_{A}_{Y}_{cut}.npz')
                bst = lgb.Booster(model_file=f'{ctx.rdir}/models/primary_{A}_{Y}_{cut}.txt')
                if cut == R.PRIMARY:
                    # the frozen path: the fold's own predictions for every candidate cell
                    rows = pz['rows']; sc = pz['gbm']
                    assert np.array_equal(rows, cand)
                    Xc = ctx.fetch(A, Y, cut, rows)
                    chk = np.abs(bst.predict(Xc[:5000]) - sc[:5000]).max()
                    assert chk < 1e-6, (A, Y, cut, 'saved model does not give the fold scores', float(chk))
                else:
                    # features of every candidate cell with the same function, then the saved fold model
                    ndvi, lswi, doys = R.load_year(A, Y)
                    F, fn = R.features_at_cutoff(ndvi, lswi, doys, Y, cut, ci)
                    del ndvi, lswi
                    Xc = np.hstack([F[cand], c['S'][cand]]).astype(np.float32)
                    f = ctx._file(A, Y, cut)
                    pos = np.searchsorted(cand, f['rows'])
                    assert np.array_equal(cand[pos], f['rows'])
                    Xs = ctx.fetch(A, Y, cut, f['rows'])
                    same = (Xc[pos] == Xs) | (np.isnan(Xc[pos]) & np.isnan(Xs))
                    assert same.all(), (A, Y, cut, 'features differ from the cache', int((~same).sum()))
                    sc = bst.predict(Xc).astype(np.float32)
                    assert np.abs(sc[pos] - pz['gbm']).max() < 1e-6, (A, Y, cut, float(np.abs(sc[pos] - pz['gbm']).max()))
                    rows = cand
                per_year[Y] = (rows, sc)
                # contributions for the "why" bytes, judged cells only
                j = ctx.labels[(A, Y)]['j0'][rows]
                con = bst.predict(Xc[j], pred_contrib=True)
                np.savez_compressed(f'{wdir}/{A}_{Y}.npz', lat=c['lat'][rows[j]], lon=c['lon'][rows[j]], X=Xc[j],
                                    con=con[:, :len(names)].astype(np.float32), bias=con[:, len(names)].astype(np.float32),
                                    names=np.array(names), score=sc[j].astype(np.float32))
                R.log(A, Y, cut, 'cells', len(rows), 'judged', int(j.sum()))
            fname = 'tasik_cells.csv' if (A == '48MZS' and cut == R.PRIMARY) else f'{A}_cells.csv'
            write_table(os.path.join(odir, fname), R, ctx, A, per_year, cut)
        el = [f for f in (ctx.cached(f'primary_{cut}_{A}_{Y}', None) for A in tiles for Y in R.TARGET_YEARS) if f['eligible']]
        s = R.summarise(el, tiles, 'gbm', 'bstar')
        sp = PUB['lead'][cut]['gbm_vs_bstar']
        report.setdefault('summary', {})[cut] = dict(
            T=s['T'], M=s['M'], C=s['C'], D=s['D'], tiles_won=s['tiles_won'], verdict=R.verdicts(s),
            T_pub=sp['T'], M_pub=sp['M'], C_pub=sp['C'], D_pub=sp['D'], tiles_won_pub=sp['tiles_won'])
        R.log('cutoff', cut, 'model %.4f (pub %.4f) rule %.4f (pub %.4f) won %d (pub %d)' % (
            s['M']['mean'], sp['M']['mean'], s['C']['mean'], sp['C']['mean'], s['tiles_won'], sp['tiles_won']))
    d = [abs(f['auc_gbm'] - f['auc_gbm_pub']) for f in report['folds'] if 'auc_gbm' in f]
    report['max_abs_auc_diff_gbm'] = max(d) if d else None
    d = [abs(f['auc_bstar'] - f['auc_bstar_pub']) for f in report['folds'] if 'auc_bstar' in f]
    report['max_abs_auc_diff_bstar'] = max(d) if d else None
    report['seconds'] = round(time.time() - t0)
    json.dump(report, open(os.path.join(a.out, 'folds.json'), 'w'), indent=1)
    R.log('written', os.path.join(a.out, 'folds.json'), 'max |dAUC| gbm', report['max_abs_auc_diff_gbm'])


if __name__ == '__main__':
    main()
