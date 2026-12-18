#!/usr/bin/env python3
"""Split the monthly series files (contract B) into blocks for phones.

java/data/series/<TILE>_<YEAR>.bin holds 24 planes of n bytes (NDVI Jan..Dec,
then LSWI Jan..Dec) for the n cells of cells/<TILE>_2026.bin, in that file's
order. The cell files are sorted by latitude, so the cells of a small box sit
in a short run of the order. A report over one box then needs one or two
blocks of CHUNK cells instead of the whole tile (up to 6.9 MB a year).

Output: java/data/series/<TILE>_<YEAR>/<k>.bin, block k holds cells
k*CHUNK .. k*CHUNK+m-1 (m = CHUNK, or fewer in the last block) as 24 planes
of m bytes, the same planar layout. series/index.json gains "chunk": CHUNK and
"layout": "planar-chunks", and each file entry gains "chunks". The whole-tile
files are removed (use --keep to keep them).

    python3 tools/chunk_series.py [--chunk 8192] [--keep]
"""
import argparse, json, os, sys

ap = argparse.ArgumentParser()
ap.add_argument('--dir', default=os.path.join(os.path.dirname(__file__), '..', 'java', 'data', 'series'))
ap.add_argument('--chunk', type=int, default=8192)
ap.add_argument('--keep', action='store_true')
a = ap.parse_args()

ip = os.path.join(a.dir, 'index.json')
meta = json.load(open(ip))
if meta.get('layout') != 'planar':
    sys.exit('index.json layout is %r, expected planar' % meta.get('layout'))
CH = a.chunk
total = 0
for key, fm in sorted(meta['files'].items()):
    src = os.path.join(a.dir, key + '.bin')
    b = open(src, 'rb').read()
    n = fm['n']
    assert len(b) == 24 * n, (key, len(b), n)
    out = os.path.join(a.dir, key)
    os.makedirs(out, exist_ok=True)
    k = 0
    for s in range(0, n, CH):
        m = min(CH, n - s)
        blk = b''.join(b[p * n + s: p * n + s + m] for p in range(24))
        open(os.path.join(out, '%d.bin' % k), 'wb').write(blk)
        total += len(blk)
        k += 1
    fm['chunks'] = k
    if not a.keep:
        os.remove(src)
    print(key, n, 'cells', k, 'blocks')
meta['layout'] = 'planar-chunks'
meta['chunk'] = CH
meta['chunks'] = ('series/<TILE>_<YEAR>/<k>.bin, block k = cells k*chunk .. k*chunk+m-1 of '
                  'cells/<TILE>_2026.bin, 24 planes of m bytes (m = chunk, fewer in the last block)')
json.dump(meta, open(ip, 'w'), separators=(',', ':'))
print('bytes', total)
