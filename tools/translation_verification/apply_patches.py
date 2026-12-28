"""Materialize independently approved edits for one tractate into a staging tree."""
import argparse
from collections import defaultdict
import gzip
import hashlib
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
from verify import hash_text

def materialize(root, db, tractate, output, extra_dbs=(), selected=None):
    if output.exists(): raise ValueError('staging destination already exists')
    selected=selected or {}
    with tempfile.TemporaryDirectory(dir=output.parent) as work:
        tree=Path(work)/'tree';tree.mkdir()
        approved=Path(work)/'approved'
        choices=defaultdict(dict)
        for database in (db,*extra_dbs):
            subprocess.run([sys.executable,str(Path(__file__).with_name('verify.py')),'--root',str(root),
                            '--db',str(database),'patches','--approved-only','--tractate',tractate,'--output',str(approved)],check=True)
            for line in approved.read_text().splitlines():
                patch=json.loads(line)
                choices[patch['id']][patch['proposal_id']]=patch
        pages=defaultdict(list)
        for sid,options in choices.items():
            if len(options)>1 and sid not in selected:raise ValueError('choose one audited proposal for '+sid)
            key=selected.get(sid,next(iter(options)))
            if key not in options:raise ValueError('unknown approved proposal for '+sid)
            patch=options[key]
            pages[patch['provenance']['file']].append(patch)
        ledger=[]
        for name,patches in pages.items():
            src=(root/name).resolve()
            if not (root/'data/offline').resolve() in src.parents: raise ValueError(name)
            raw=src.read_bytes();page=json.loads(gzip.decompress(raw))
            for patch in patches:
                loc=patch['path'];i=loc['index'];lang=loc['language'];target=page['langs'][lang]['gemara']
                if hash_text(page['langs']['he']['gemara'][i])!=patch['source_sha256'] or hash_text(target[i])!=patch['target_sha256']:
                    raise ValueError('stale edit '+patch['id'])
                target[i]=patch['replacement_html']
            file=tree/name;file.parent.mkdir(parents=True,exist_ok=True)
            with file.open('wb') as out, gzip.GzipFile(filename='',fileobj=out,mode='wb',mtime=0) as zipped:
                zipped.write((json.dumps(page,ensure_ascii=False,separators=(',',':'))+'\n').encode())
            ledger.append(dict(file=name,base_sha256=hashlib.sha256(raw).hexdigest(),
                               staged_sha256=hashlib.sha256(file.read_bytes()).hexdigest(),
                               proposals=[p['proposal_id'] for p in patches]))
        (tree/'ledger.json').write_text(json.dumps(ledger,indent=2)+'\n')
        tree.rename(output)
        return len(ledger)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=Path.cwd())
    p.add_argument('--db',type=Path,default=Path('data/offline-work/translation-verifier/reviews.sqlite3'))
    p.add_argument('--tractate',required=True)
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--also-db',type=Path,action='append',default=[])
    p.add_argument('--select',type=Path,help='JSON map of conflicting segment IDs to approved proposal IDs')
    a=p.parse_args()
    if a.root.resolve()==a.out.resolve() or (a.root/'data/offline').resolve() in a.out.resolve().parents:
        p.error('choose a staging directory outside the published corpus')
    print(materialize(a.root,a.db,a.tractate,a.out,a.also_db,json.loads(a.select.read_text()) if a.select else {}))
