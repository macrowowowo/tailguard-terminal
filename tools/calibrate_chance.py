#!/usr/bin/env python3
"""Score-to-chance curves and their reliability check, for one cutoff.

The method is farm-platform/chance/calibrate.py and export_curves.py of 17 Dec 2026 (rules in
chance/RULES.md, sealed as round3/seal/CHANCE_RULES.md), unchanged; only the input folders and the
output folder are arguments, so the same code serves the 30 June and the 1 June scores.

  For tile A and season Y the curve is an isotonic regression of label_L0 on model_score, fitted on
  the judged cells of every other tile in the other season only (not A, not Y). Each cell once.
  Check: on evaluated cells outside the home area, group by stated chance (under 1%, 1 to 3%,
  3 to 10%, 10 to 25%, over 25%), compare stated and seen per season and pooled, with the spread
  across tiles (10th to 90th percentile of the tiles with at least 300 cells in the group), and the
  Brier score against always stating the other season's overall rate.
  Factor of two: a group whose stated and seen chance differ by more than a factor of two is shown
  as a word band only (listed under "words_only").

  python3 tools/calibrate_chance.py --tables DIR [DIR ...] --out DIR

Input   <DIR>/*_cells.csv (the cell tables of rescore_test.py and score_later.py)
Output  <out>/reliability.json   same shape as chance/reliability.json, plus words_only
        <out>/curves.json        edges, curves per <TILE>_<YEAR>, class_mean, class_observed, reliability
"""
import argparse
import glob
import json
import os

import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression

EDGES = [0, .01, .03, .10, .25, 1.0001]
NAMES = ['<1%', '1-3%', '3-10%', '10-25%', '>25%']


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--tables', nargs='+', required=True)
    ap.add_argument('--out', required=True)
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    fs = []
    for d in a.tables:
        fs += sorted(glob.glob(os.path.join(d, '*_cells.csv')))
    D = []
    for f in fs:
        d = pd.read_csv(f, usecols=['tile', 'lat', 'lon', 'year', 'judged', 'evaluated', 'in_home_area', 'label_L0', 'model_score'])
        D.append(d[(d.judged == 1) & d.model_score.notna()])
    D = pd.concat(D, ignore_index=True)
    D['y'] = D.label_L0.astype(int)
    D['chance'] = np.nan
    curves = {}
    for (A, Y), idx in D.groupby(['tile', 'year']).groups.items():
        cal = D[(D.tile != A) & (D.year != Y)]
        iso = IsotonicRegression(y_min=0, y_max=1, out_of_bounds='clip').fit(cal.model_score.values, cal.y.values)
        D.loc[idx, 'chance'] = iso.predict(D.loc[idx, 'model_score'].values)
        D.loc[idx, 'base'] = cal.y.mean()
        curves[f'{A}_{Y}'] = [[round(float(x), 6) for x in iso.X_thresholds_], [round(float(y), 6) for y in iso.y_thresholds_]]
    E = D[(D.evaluated == 1) & (D.in_home_area == 0)]
    out = {'bins': NAMES, 'rows': {}, 'words_only': {}}
    for key, G in [('pooled', E), ('2023', E[E.year == 2023]), ('2026', E[E.year == 2026])]:
        b = np.digitize(G.chance.values, EDGES) - 1
        rows = []
        for i, nm in enumerate(NAMES):
            g = G[b == i]
            per = g.groupby('tile').agg(n=('y', 'size'), o=('y', 'mean'))
            per = per[per.n >= 300]
            rows.append(dict(bin=nm, n=int(len(g)), share=round(len(g) / len(G), 4), stated=round(float(g.chance.mean()), 4) if len(g) else None,
                             observed=round(float(g.y.mean()), 4) if len(g) else None,
                             tile_lo=round(float(per.o.quantile(.1)), 4) if len(per) else None, tile_hi=round(float(per.o.quantile(.9)), 4) if len(per) else None, tiles=int(len(per))))
        bs = float(((G.chance - G.y) ** 2).mean()); bs0 = float(((G.base - G.y) ** 2).mean())
        out['rows'][key] = dict(n=int(len(G)), rate=round(float(G.y.mean()), 4), brier=round(bs, 5), brier_base=round(bs0, 5), skill=round(1 - bs / bs0, 3), table=rows)
        # factor of two (RULES.md): stated and seen more than a factor of two apart -> word band only
        wo = []
        for r in rows:
            if r['n'] == 0:
                continue
            s, o = r['stated'], r['observed']
            if o == 0 or s == 0 or max(s, o) / min(s, o) > 2:
                wo.append(r['bin'])
        out['words_only'][key] = wo
        print(key, 'n', len(G), 'rate %.4f' % G.y.mean(), 'brier %.5f base %.5f skill %.3f' % (bs, bs0, 1 - bs / bs0), 'words only', wo)
        for r in rows:
            print('   %-7s n=%8d share=%.4f stated=%s observed=%s tiles[%s..%s] (%d)' % (r['bin'], r['n'], r['share'], r['stated'], r['observed'], r['tile_lo'], r['tile_hi'], r['tiles']))
    json.dump(out, open(os.path.join(a.out, 'reliability.json'), 'w'), indent=1)
    # export_curves.py
    cv = {'edges': [0.01, 0.03, 0.10, 0.25], 'curves': curves}
    for k, (xs, ys) in curves.items():          # the rounded curve reproduces the fitted chance
        A, Y = k.split('_')
        g = D[(D.tile == A) & (D.year == int(Y))]
        assert np.abs(np.interp(g.model_score.values, xs, ys) - g.chance.values).max() < 2e-6, k
    b = np.digitize(E.chance.values, [0] + cv['edges'] + [1.0001]) - 1
    cv['class_mean'] = [round(float(E.chance.values[b == i].mean()), 4) for i in range(5)]
    cv['class_observed'] = [round(float(E.y.values[b == i].mean()), 4) for i in range(5)]
    cv['reliability'] = out['rows']
    cv['words_only'] = out['words_only']
    json.dump(cv, open(os.path.join(a.out, 'curves.json'), 'w'), separators=(',', ':'))
    print(len(curves), 'curves; class mean', cv['class_mean'], 'observed', cv['class_observed'])


if __name__ == '__main__':
    main()
