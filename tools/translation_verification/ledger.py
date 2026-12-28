"""Record application receipts only after comparing the staged and integrated files."""
from pathlib import Path
import argparse
import hashlib
import json
from verify import open_db

def record(db,root,ledger):
    for f in ledger:
        path=(root/f['file']).resolve()
        if not (root/'data/offline').resolve() in path.parents:raise ValueError(path)
        if hashlib.sha256(path.read_bytes()).hexdigest()!=f['staged_sha256']:raise ValueError('integrated output differs: '+f['file'])
    with open_db(db) as conn, conn:
        conn.execute('''CREATE TABLE IF NOT EXISTS applied_patch (
          proposal_id TEXT PRIMARY KEY, file TEXT NOT NULL, before_sha256 TEXT NOT NULL,
          after_sha256 TEXT NOT NULL, recorded_utc TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)''')
        for f in ledger:
            for pid in f['proposals']:
                values=(pid,f['file'],f['base_sha256'],f['staged_sha256'])
                conn.execute('INSERT OR IGNORE INTO applied_patch(proposal_id,file,before_sha256,after_sha256) VALUES(?,?,?,?)',values)
                row=conn.execute('SELECT proposal_id,file,before_sha256,after_sha256 FROM applied_patch WHERE proposal_id=?',(pid,)).fetchone()
                if row!=values:raise ValueError('conflicting application receipt '+pid)
    return sum(len(f['proposals']) for f in ledger)

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('ledger',type=Path);p.add_argument('--root',type=Path,default=Path.cwd())
    p.add_argument('--db',type=Path,default=Path('data/offline-work/translation-verifier/reviews.sqlite3'))
    a=p.parse_args(); print(record(a.db,a.root,json.loads(a.ledger.read_text())))
