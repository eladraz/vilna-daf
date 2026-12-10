#!/usr/bin/env python3
"""Pack translated Vilna layout pairs into deterministic compact VLP files.

Run from any directory. By default migrates data/vilna-layout/vilna-ref1. To
update a pair, pack its two JSON files in a temporary layout tree with no old
.vlp, then replace the target after reviewing the result.
"""
import argparse
import concurrent.futures
import copy
import gzip
import io
import json
import os
from pathlib import Path
import re
import sys
import zlib
import tempfile


ROOT = Path(__file__).resolve().parent.parent


def compact(layer):
    """Return a copy of a layer with line geometry and runs column encoded."""
    layer = copy.deepcopy(layer)
    for sheet in layer.get('sheets', []):
        for region in sheet.get('regions', []):
            if region is None:
                continue
            if '$LC' in region:
                raise ValueError('source already contains reserved $LC field')
            if 'lines' not in region:
                continue
            previous = {}
            ys, lefts, rights, ops = [], [], [], []
            for y, left, right, runs in region['lines']:
                ys.append(y)
                lefts.append(left)
                rights.append(right)
                if (len(runs) == 1 and len(runs[0]) == 2 and
                    isinstance(runs[0][1], dict) and set(runs[0][1]) == {'r'} and
                    len(runs[0][1]['r']) == 1 and len(runs[0][1]['r'][0]) == 3):
                    face, payload = runs[0]
                    stream, start, end = payload['r'][0]
                    if (isinstance(stream, str) and stream and isinstance(face, int)
                            and not isinstance(face, bool) and 0 <= face <= 9007199254740991
                            and isinstance(start, int) and isinstance(end, int)
                            and not isinstance(start, bool) and not isinstance(end, bool)
                            and 0 <= start <= end <= 9007199254740991):
                        prior_end = previous.get(stream, 0)
                        ops.append([face, stream, start - prior_end, end - start])
                        previous[stream] = end
                        continue
                ops.append([runs])
            region['$LC'] = [ys, lefts, rights, ops]
            del region['lines']
    return layer


def expanded(layer):
    """Inverse compact(); used as a mandatory pre-delete round-trip check."""
    layer = copy.deepcopy(layer)
    for sheet in layer.get('sheets', []):
        for region in sheet.get('regions', []):
            if not region or '$LC' not in region:
                continue
            ys, lefts, rights, ops = region.pop('$LC')
            if not (len(ys) == len(lefts) == len(rights) == len(ops)):
                raise ValueError('unequal packed line columns')
            lines, previous = [], {}
            for y, left, right, op in zip(ys, lefts, rights, ops):
                if len(op) == 4 and isinstance(op[1], str):
                    face, stream, delta, length = op
                    start = previous.get(stream, 0) + delta
                    end = start + length
                    previous[stream] = end
                    runs = [[face, {'r': [[stream, start, end]]}]]
                elif len(op) == 1 and isinstance(op[0], list):
                    runs = op[0]
                else:
                    raise ValueError('invalid packed line operation')
                lines.append([y, left, right, runs])
            region['lines'] = lines
    return layer


def encode(pair):
    payload = json.dumps(pair, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    output = io.BytesIO()
    with gzip.GzipFile(fileobj=output, mode='wb', filename='', compresslevel=6, mtime=0) as stream:
        stream.write(payload)
    return output.getvalue()


def publish_new(path, blob):
    """Publish complete bytes without replacing an existing pack."""
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.' + path.name + '.') as tmp:
        tmp.write(blob)
        tmp.flush()
        os.fsync(tmp.fileno())
        os.chmod(tmp.name, 0o644)
        os.link(tmp.name, path)


def process(out_path):
    stem = out_path.stem
    sources = [out_path.with_name(stem + suffix) for suffix in ('.json', '.cm.json')]
    try:
        if any(path.is_symlink() for path in [out_path, *sources]):
            raise ValueError('symlink in layout pair')
        snapshots = [path.read_bytes() if path.exists() else None for path in sources]
        if not any(snapshot is not None for snapshot in snapshots):
            return 'absent'
        existing = out_path.exists()
        if not existing:
            if None in snapshots:
                raise ValueError('missing source and no published pack to resume from')
            pair = [compact(json.loads(snapshot)) for snapshot in snapshots]
            blob = encode(pair)
            publish_new(out_path, blob)

        # Read from disk before removing either input. A partial prior migration
        # can resume using the existing pack and whichever sources still exist.
        packed = json.loads(gzip.decompress(out_path.read_bytes()))
        if not isinstance(packed, list) or len(packed) != 2:
            raise ValueError('invalid pair')
        decoded = [expanded(layer) for layer in packed]
        for i, snapshot in enumerate(snapshots):
            if snapshot is not None and decoded[i] != json.loads(snapshot):
                raise ValueError('packed layout differs from ' + sources[i].name)
        for path, snapshot in zip(sources, snapshots):
            if snapshot is not None and path.read_bytes() != snapshot:
                raise ValueError('source changed while packing ' + path.name)
        for path, snapshot in zip(sources, snapshots):
            if snapshot is not None:
                path.unlink()
        return 'resumed' if existing else 'packed'
    except (OSError, ValueError, TypeError, KeyError, EOFError, zlib.error) as error:
        print(f'{out_path}: {error}', file=sys.stderr)
        return 'failed'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('root', nargs='?', type=Path, default=ROOT / 'data/vilna-layout/vilna-ref1')
    ap.add_argument('--workers', type=int, default=min(16, os.cpu_count() or 1))
    ap.add_argument('--limit', type=int)
    args = ap.parse_args()
    pairs = set()
    pattern = re.compile(r'^(\d+[ab]\.[A-Za-z][A-Za-z0-9-]*)(?:\.cm)?\.json$')
    for path in args.root.rglob('*.json'):
        match = pattern.fullmatch(path.name)
        if match:
            pairs.add(path.with_name(match[1] + '.vlp'))
    pairs = sorted(pairs)
    if args.limit is not None:
        pairs = pairs[:args.limit]
    totals = {}
    with concurrent.futures.ProcessPoolExecutor(max_workers=args.workers) as pool:
        for status in pool.map(process, pairs, chunksize=64):
            totals[status] = totals.get(status, 0) + 1
    print(json.dumps({'pairs': len(pairs), 'counts': totals}, sort_keys=True))
    if totals.get('failed'):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
