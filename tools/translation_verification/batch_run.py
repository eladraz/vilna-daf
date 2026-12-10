"""Submit prebuilt OpenAI Batch files only with a deliberate opt-in. Default is offline."""
import argparse
import fcntl
import hashlib
import json
from pathlib import Path
import sqlite3

def run(args):
    files=sorted(p for p in args.directory.glob('batch-*.jsonl') if p.stem[6:].isdigit())
    if not files: raise ValueError('empty batch directory')
    if not args.authorize_paid:
        print(json.dumps({'dry_run':True,'files':len(files),'bytes':sum(p.stat().st_size for p in files)}))
        return
    from openai import OpenAI
    client=OpenAI(max_retries=4,timeout=90)
    with (args.directory/'.submit.lock').open('a') as lock, sqlite3.connect(args.directory/'submissions.sqlite3') as db:
        fcntl.flock(lock,fcntl.LOCK_EX)
        db.execute('CREATE TABLE IF NOT EXISTS submissions (sha TEXT PRIMARY KEY,file_id TEXT,batch_id TEXT,state TEXT)')
        active=0
        for batch_id, in db.execute('SELECT batch_id FROM submissions WHERE batch_id IS NOT NULL'):
            if client.batches.retrieve(batch_id).status in ('in_progress','validating','finalizing','cancelling'):
                active+=1
        for path in files:
            digest=hashlib.sha256(path.read_bytes()).hexdigest()
            row=db.execute('SELECT file_id,batch_id,state FROM submissions WHERE sha=?',(digest,)).fetchone()
            if row and row[1]:
                batch=client.batches.retrieve(row[1])
                for kind in ('output','error'):
                    dest=path.with_suffix('.'+kind+'.jsonl')
                    fid=getattr(batch,kind+'_file_id',None)
                    if fid and not dest.exists():
                        tmp=dest.with_suffix('.tmp')
                        client.files.content(fid).write_to_file(tmp);tmp.replace(dest)
                continue
            if row and row[2]=='creating':
                # A disconnected create may already have succeeded. Reconcile before any retry.
                matched=next((b for b in client.batches.list(limit=100) if (b.metadata or {}).get('verification_sha')==digest),None)
                if not matched: raise RuntimeError('Ambiguous remote creation. Inspect the provider dashboard for '+digest)
                db.execute('UPDATE submissions SET batch_id=?,state=? WHERE sha=?',(matched.id,'submitted',digest));db.commit()
                active+=1
                continue
            if active>=args.max_concurrency: continue
            if not row:
                with path.open('rb') as source: fid=client.files.create(file=source,purpose='batch').id
                db.execute('INSERT INTO submissions VALUES (?,?,NULL,?)',(digest,fid,'uploaded'));db.commit()
            else: fid=row[0]
            db.execute("UPDATE submissions SET state='creating' WHERE sha=?",(digest,));db.commit()
            batch=client.with_options(max_retries=0).batches.create(input_file_id=fid,endpoint='/v1/responses',
                 completion_window='24h',metadata={'verification_sha':digest})
            db.execute('UPDATE submissions SET batch_id=?,state=? WHERE sha=?',(batch.id,'submitted',digest));db.commit()
            active+=1

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('directory',type=Path)
    p.add_argument('--authorize-paid',action='store_true')
    p.add_argument('--max-concurrency',type=int,default=1)
    run(p.parse_args())
