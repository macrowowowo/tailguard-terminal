#!/usr/bin/env python3
"""Compare a rebuilt later check (tools/score_later.py) with the published one (javawide/out/<TILE>.json).

  python3 tools/compare_later.py --published DIR --rebuilt DIR [--json out.json]

Per tile, season and cutoff: counts (cropland, candidates, judged, evaluated, shortfall, training
cells), eligibility, the comparator chosen and both AUCs. Then the summary over tiles that the site
shows (mean over eligible seasons per tile, then over tiles; t interval of the difference; tiles
ahead), computed as tools/build_java_map.py computes it, for both sets.
"""
import argparse
import glob
import json
import os

import numpy as np
from scipy import stats


def summary(tiles):
    out = {}
    for c in ('0601', '0630'):
        rows = []
        for j in tiles.values():
            ok = [f for f in j['folds'] if f['cutoff'] == c and f.get('eligible')]
            if ok:
                rows.append([round(float(np.mean([f['auc_model'] for f in ok])), 3), round(float(np.mean([f['auc_rule'] for f in ok])), 3)])
        d = np.array(rows)
        diff = d[:, 0] - d[:, 1]
        h = stats.t.ppf(0.975, len(diff) - 1) * diff.std(ddof=1) / np.sqrt(len(diff))
        out[c] = {'T': int(len(d)), 'm': round(float(d[:, 0].mean()), 3), 'r': round(float(d[:, 1].mean()), 3),
                  'd': round(float(diff.mean()), 3), 'dlb': round(float(diff.mean() - h), 3), 'dub': round(float(diff.mean() + h), 3),
                  'won': int((diff > 0).sum())}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--published', required=True)
    ap.add_argument('--rebuilt', required=True)
    ap.add_argument('--json')
    a = ap.parse_args()
    P = {os.path.basename(p)[:-5]: json.load(open(p)) for p in glob.glob(a.published + '/*.json')}
    Q = {os.path.basename(p)[:-5]: json.load(open(p)) for p in glob.glob(a.rebuilt + '/*.json')}
    keys = ['n_scored', 'n_judged', 'n_eval', 'n_fail', 'n_train', 'n_train_fail', 'eligible', 'bstar']
    rows, maxd, n_same = [], 0.0, 0
    for t in sorted(P):
        p, q = P[t], Q.get(t)
        if q is None:
            rows.append({'tile': t, 'missing': True}); continue
        head = all(p[k] == q[k] for k in ('n_cropland', 'n_candidates'))
        fq = {(f['year'], f['cutoff']): f for f in q['folds']}
        for f in p['folds']:
            g = fq.get((f['year'], f['cutoff']))
            r = {'tile': t, 'year': f['year'], 'cutoff': f['cutoff'], 'counts_same': head and g is not None and all(f.get(k) == g.get(k) for k in keys)}
            if g is not None and f.get('eligible') and g.get('eligible'):
                r.update(auc_model=g['auc_model'], auc_model_pub=f['auc_model'], auc_rule=g['auc_rule'], auc_rule_pub=f['auc_rule'])
                maxd = max(maxd, abs(g['auc_model'] - f['auc_model']), abs(g['auc_rule'] - f['auc_rule']))
            n_same += r['counts_same']
            rows.append(r)
    out = {'folds': rows, 'n_folds': len([r for r in rows if 'cutoff' in r]), 'n_counts_same': n_same,
           'max_abs_auc_diff': maxd, 'summary_pub': summary(P), 'summary_rebuilt': summary(Q)}
    print('folds with identical counts, comparator and eligibility:', n_same, 'of', out['n_folds'])
    print('largest AUC difference:', maxd)
    print('published:', json.dumps(out['summary_pub']))
    print('rebuilt:  ', json.dumps(out['summary_rebuilt']))
    if a.json:
        json.dump(out, open(a.json, 'w'), indent=1)


if __name__ == '__main__':
    main()
