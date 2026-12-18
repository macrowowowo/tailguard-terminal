#!/usr/bin/env python3
"""Compare a rebuilt set of map cell files with the published one (the reproduction check).

  python3 tools/check_rebuild.py --published java/data --rebuilt /path/to/rebuilt/java/data [--suffix ''] \
      [--json out.json]

For every cell file in the published cells/index.json (30 June keys "<TILE>_<YEAR>" by default) it
reports: cell count, whether the cells and their order are the same (lat/lon offsets byte-equal),
and the share of cells whose code byte, rank fifth, chance band and shortfall bit are equal, plus
the share whose rank fifth is within one. Then the same for the "why" files when both exist, the
overview sample, districts.json and java.json (byte-equal or not).
"""
import argparse
import json
import os

import numpy as np


def load(d, key, n):
    buf = open(os.path.join(d, 'cells', key + '.bin'), 'rb').read()
    assert len(buf) == 5 * n, (key, len(buf), n)
    return buf[:4 * n], np.frombuffer(buf, np.uint8, n, 4 * n)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--published', required=True)
    ap.add_argument('--rebuilt', required=True)
    ap.add_argument('--suffix', default='')
    ap.add_argument('--json')
    a = ap.parse_args()
    P = json.load(open(os.path.join(a.published, 'cells', 'index.json')))
    Q = json.load(open(os.path.join(a.rebuilt, 'cells', 'index.json')))
    rows = []
    tot = dict(n=0, code=0, fifth=0, fifth1=0, band=0, short=0, why=0, why_n=0)
    keys = [k for k in P['files'] if (k.endswith(a.suffix) if a.suffix else not k.endswith('_0601'))]
    for k in keys:
        mp = P['files'][k]; mq = Q['files'].get(k)
        r = dict(key=k, n_pub=mp['n'], n_rebuilt=mq['n'] if mq else None)
        if mq is None:
            r['missing'] = True
            rows.append(r); continue
        if mp['n'] != mq['n']:
            r['same_cells'] = False
            rows.append(r); continue
        bp, cp = load(a.published, k, mp['n'])
        bq, cq = load(a.rebuilt, k, mq['n'])
        r['same_cells'] = bp == bq and mp['lat0'] == mq['lat0'] and mp['lon0'] == mq['lon0']
        if r['same_cells']:
            n = mp['n']
            r['code_equal'] = float((cp == cq).mean())
            r['fifth_equal'] = float(((cp & 7) == (cq & 7)).mean())
            r['fifth_within1'] = float((np.abs((cp & 7).astype(int) - (cq & 7).astype(int)) <= 1).mean())
            r['band_equal'] = float((((cp >> 4) & 7) == ((cq >> 4) & 7)).mean())
            r['shortfall_equal'] = float((((cp >> 3) & 1) == ((cq >> 3) & 1)).mean())
            tot['n'] += n
            tot['code'] += int((cp == cq).sum()); tot['fifth'] += int(((cp & 7) == (cq & 7)).sum())
            tot['fifth1'] += int((np.abs((cp & 7).astype(int) - (cq & 7).astype(int)) <= 1).sum())
            tot['band'] += int((((cp >> 4) & 7) == ((cq >> 4) & 7)).sum())
            tot['short'] += int((((cp >> 3) & 1) == ((cq >> 3) & 1)).sum())
            wp = os.path.join(a.published, 'cells', k + '.why'); wq = os.path.join(a.rebuilt, 'cells', k + '.why')
            if os.path.exists(wp) and os.path.exists(wq):
                x = np.frombuffer(open(wp, 'rb').read(), np.uint8); y = np.frombuffer(open(wq, 'rb').read(), np.uint8)
                if len(x) == len(y) == 3 * n:
                    r['why_bytes_equal'] = float((x == y).mean())
                    tot['why'] += int((x == y).sum()); tot['why_n'] += 3 * n
        rows.append(r)
        print('%-16s n=%7d same cells %-5s code %.4f fifth %.4f (within one %.4f) band %.4f shortfall %.4f why %s' % (
            k, mp['n'], r['same_cells'], r.get('code_equal', np.nan), r.get('fifth_equal', np.nan), r.get('fifth_within1', np.nan),
            r.get('band_equal', np.nan), r.get('shortfall_equal', np.nan), r.get('why_bytes_equal')), flush=True)
    out = dict(files=rows, total={k: v for k, v in tot.items()})
    if tot['n']:
        out['total_share'] = dict(code=tot['code'] / tot['n'], fifth=tot['fifth'] / tot['n'], fifth_within1=tot['fifth1'] / tot['n'],
                                  band=tot['band'] / tot['n'], shortfall=tot['short'] / tot['n'],
                                  why=(tot['why'] / tot['why_n']) if tot['why_n'] else None)
    same = {}
    for f in ['cells/index.json', 'districts.json', 'java.json', 'cells/why.json', 'overview.json'] + \
             [f'cells/overview_{y}.bin' for y in P.get('overview', {})] + [f'overview_{y}.bin' for y in P.get('overview', {})]:
        p, q = os.path.join(a.published, f), os.path.join(a.rebuilt, f)
        if os.path.exists(p) and os.path.exists(q):
            same[f] = open(p, 'rb').read() == open(q, 'rb').read()
    out['byte_equal_files'] = same
    print(json.dumps(out.get('total_share'), indent=1), json.dumps(same, indent=1))
    if a.json:
        json.dump(out, open(a.json, 'w'), indent=1)


if __name__ == '__main__':
    main()
