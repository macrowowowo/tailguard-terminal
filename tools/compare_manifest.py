#!/usr/bin/env python3
"""Compare a re-fetched Sentinel-2 data set with the one the published results came from.

  python3 tools/compare_manifest.py --published MANIFEST.json --rebuilt data/MANIFEST.json [--json out.json]

The published MANIFEST.json (swarm/java/MANIFEST.json, 16 Dec 2026) lists per tile the cropland
cell count and per year the dates kept and the median looks per cell. A rebuild from the live
bucket can differ if scenes were added or reprocessed since; this lists every difference.
"""
import argparse
import json


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--published', required=True)
    ap.add_argument('--rebuilt', required=True)
    ap.add_argument('--json')
    a = ap.parse_args()
    P = json.load(open(a.published))['tiles']
    Q = json.load(open(a.rebuilt))['tiles']
    out = {'tiles': {}, 'n_tile_years': 0, 'n_tile_years_same_dates': 0}
    for t, p in P.items():
        q = Q.get(t)
        r = {'n_cells_pub': p['n_cells'], 'n_cells': q['n_cells'] if q else None, 'years': {}}
        for y, py in p['years'].items():
            qy = (q or {}).get('years', {}).get(y)
            out['n_tile_years'] += 1
            if not qy:
                r['years'][y] = 'missing'
                continue
            dp, dq = set(py['dates']), set(qy['dates'])
            same = dp == dq
            out['n_tile_years_same_dates'] += same
            r['years'][y] = {'same_dates': same, 'only_pub': sorted(dp - dq), 'only_rebuilt': sorted(dq - dp),
                             'looks_mar_jun': [py['median_valid_looks_per_cell_mar_jun'], qy['median_valid_looks_per_cell_mar_jun']],
                             'looks_jul_nov': [py['median_valid_looks_per_cell_jul_nov'], qy['median_valid_looks_per_cell_jul_nov']],
                             'overridden': [py.get('n_scenes_boa_rule_overridden'), qy.get('n_scenes_boa_rule_overridden')]}
        out['tiles'][t] = r
        print(t, 'cells', p['n_cells'], r['n_cells'], {y: (v if isinstance(v, str) else ('same dates' if v['same_dates'] else
              'dates differ -%s +%s' % (v['only_pub'], v['only_rebuilt']))) for y, v in r['years'].items()})
    print('tile-years with the same dates:', out['n_tile_years_same_dates'], 'of', out['n_tile_years'])
    if a.json:
        json.dump(out, open(a.json, 'w'), indent=1)


if __name__ == '__main__':
    main()
