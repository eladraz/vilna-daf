#!/usr/bin/env python3
"""Losslessly pack or unpack amud JSON files in the two data trees.

Examples:
  python3 server/compress-amud-data.py
  python3 server/compress-amud-data.py --unpack --tractate Berachot

Packing writes deterministic gzip (level 9, mtime 0, OS byte 255) beside each
JSON file, verifies the decompressed bytes, then removes the JSON. Unpacking
does the inverse. Existing outputs are checked before they are reused, making
both directions safe to resume after interruption.
"""
import argparse
import gzip
import os
from pathlib import Path
import re
import tempfile
from concurrent.futures import ThreadPoolExecutor


ROOT = Path(__file__).resolve().parent.parent
DATA_ROOTS = (
    ROOT / 'data/offline',
    ROOT / 'data/vilna-layout/vilna-ref1',
)
AMUD = re.compile(r'^[0-9]+[ab]\.json$')


def atomic_create(path, content):
    """Create path atomically without replacing an existing destination."""
    tmp_name = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix='.' + path.name + '.',
                                         delete=False) as tmp:
            tmp_name = tmp.name
            tmp.write(content)
            tmp.flush()
            os.fsync(tmp.fileno())
        os.chmod(tmp_name, 0o644)
        try:
            os.link(tmp_name, path)
        except FileExistsError:
            pass
        dir_fd = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(dir_fd)
        finally:
            os.close(dir_fd)
    finally:
        if tmp_name is not None:
            try:
                os.unlink(tmp_name)
            except FileNotFoundError:
                pass


def gzip_bytes(data):
    # GzipFile supplies a stable OS byte of 255 and omits the source filename.
    import io
    out = io.BytesIO()
    with gzip.GzipFile(fileobj=out, mode='wb', filename='', compresslevel=9,
                       mtime=0) as stream:
        stream.write(data)
    return out.getvalue()


def process(path, unpack):
    target = path.with_suffix('') if unpack else Path(str(path) + '.gz')
    source_exists = path.exists()
    target_exists = target.exists()
    if path.is_symlink() or target.is_symlink():
        raise ValueError(f'symlink encountered: {path}')
    if not source_exists and not target_exists:
        raise FileNotFoundError(path)

    if unpack:
        packed = path.read_bytes() if source_exists else None
        if packed is not None:
            raw = gzip.decompress(packed)
        else:
            raw = target.read_bytes()
        if target_exists:
            if target.read_bytes() != raw:
                raise ValueError(f'output differs from gzip payload: {target}')
        else:
            atomic_create(target, raw)
        if target.read_bytes() != raw:
            raise ValueError(f'published output differs from gzip payload: {target}')
        if source_exists:
            if gzip.decompress(path.read_bytes()) != raw:
                raise ValueError(f'source changed while unpacking: {path}')
            path.unlink()
    else:
        raw = path.read_bytes() if source_exists else gzip.decompress(target.read_bytes())
        if target_exists:
            if gzip.decompress(target.read_bytes()) != raw:
                raise ValueError(f'existing gzip differs from source: {target}')
        else:
            blob = gzip_bytes(raw)
            if gzip.decompress(blob) != raw:
                raise ValueError(f'gzip verification failed: {path}')
            atomic_create(target, blob)
        if gzip.decompress(target.read_bytes()) != raw:
            raise ValueError(f'published gzip differs from source: {target}')
        if source_exists:
            if path.read_bytes() != raw:
                raise ValueError(f'source changed while packing: {path}')
            path.unlink()


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--unpack', action='store_true', help='restore JSON from adjacent .json.gz files')
    ap.add_argument('--tractate', help='process only this tractate directory (spaces and underscores are equivalent)')
    ap.add_argument('--workers', type=int, default=min(16, os.cpu_count() or 1),
                    help='number of files to process concurrently')
    args = ap.parse_args()
    if args.workers < 1:
        ap.error('--workers must be at least 1')
    paths = []
    normalized_filter = re.sub(r'[ _]+', '', args.tractate).casefold() if args.tractate else None
    known_tractates = {
        re.sub(r'[ _]+', '', child.name).casefold()
        for root in DATA_ROOTS for child in root.iterdir() if child.is_dir()
    }
    for root in DATA_ROOTS:
        suffix = '.json.gz' if args.unpack else '.json'
        for path in root.rglob('*' + suffix):
            if normalized_filter and re.sub(r'[ _]+', '', path.parent.name).casefold() != normalized_filter:
                continue
            stem = path.name[:-3] if args.unpack else path.name
            if AMUD.fullmatch(stem):
                paths.append(path)
    paths.sort()
    if normalized_filter and normalized_filter not in known_tractates:
        ap.error(f'unknown tractate: {args.tractate}')
    def run(path):
        try:
            process(path, args.unpack)
            return None
        except (OSError, EOFError, ValueError, gzip.BadGzipFile) as error:
            return (path, error)
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        errors = [result for result in pool.map(run, paths) if result is not None]
    for path, error in errors:
        print(f'{path}: {error}')
    print(f"{'unpacked' if args.unpack else 'packed'} {len(paths) - len(errors)} of {len(paths)} files")
    if errors:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
