"""Merge independently audited expert span edits into an existing review staging tree."""
from collections import defaultdict
from pathlib import Path
import argparse,gzip,hashlib,json,os
from tempfile import NamedTemporaryFile
from verify import hash_value,hash_text,PlainText

def apply(root,tree,review,audits):
    ledger=json.loads((tree/'ledger.json').read_text());by_file={r['file']:r for r in ledger}
    grouped=defaultdict(list);rows=[]
    for segment in review['segments']+review['qc_samples']:
        sid=segment['id']
        if sid not in audits:continue
        name=segment['file']; source=(root/name).resolve()
        if not (root/'data/offline').resolve() in source.parents:raise ValueError(name)
        grouped[name].append(segment)
    for name,segs in grouped.items():
        orig=(root/name).read_bytes();src=json.loads(gzip.decompress(orig))
        out=tree/name
        page=json.loads(gzip.decompress(out.read_bytes())) if out.exists() else src
        for segment in segs:
            sid=segment['id'];tract,at,block,i,lang=sid.split('/');i=int(i)
            if name!='data/offline/'+tract+'/'+at+'.json.gz' or block!='gemara' or lang=='he':raise ValueError(sid)
            raw=segment['french'];current=page['langs'][lang][block][i]
            if src['langs'][lang][block][i]!=raw or src['langs']['he'][block][i]!=segment['source']:
                raise ValueError('original text changed '+sid)
            changes=[];patchids=[]
            for j,e in enumerate(segment['issues']):
                audit=audits[sid].get(str(j),{})
                if audit.get('verdict')!='approve':continue
                old=e['exact_french_span'];new=e['localized_replacement']
                if raw.count(old)!=1 or e['source_excerpt'] not in segment['source']:raise ValueError('ambiguous anchor '+sid)
                patch=dict(id=sid,source_sha256=hash_text(segment['source']),target_sha256=hash_text(raw),
                           source_span=e['source_excerpt'],incorrect_span=old,replacement=new,reason=e['textual_reason'],
                           auditor_reason=audit['reason'])
                key=hash_value(patch);patch.update(proposal_id=key,state='staged' if raw==current else 'overlapping_primary_edit')
                rows.append(patch)
                if current==raw:changes.append((raw.index(old),old,new));patchids.append(key)
            if not changes:continue
            newtext=raw;last=len(raw)
            for start,old,new in sorted(changes,reverse=True):
                if start+len(old)>last:raise ValueError('overlapping edits '+sid)
                newtext=newtext[:start]+new+newtext[start+len(old):];last=start
            if PlainText(newtext).markup!=PlainText(raw).markup:raise ValueError('markup changed '+sid)
            page['langs'][lang][block][i]=newtext
            by_file.setdefault(name,dict(file=name,base_sha256=hashlib.sha256(orig).hexdigest(),proposals=[]))['proposals'].extend(patchids)
        if name in by_file:
            out.parent.mkdir(parents=True,exist_ok=True)
            with NamedTemporaryFile(dir=out.parent,delete=False) as temp:
                with gzip.GzipFile(fileobj=temp,mode='wb',filename='',mtime=0) as f:
                    f.write((json.dumps(page,ensure_ascii=False,separators=(',',':'))+'\n').encode())
            os.replace(temp.name,out)
            by_file[name]['staged_sha256']=hashlib.sha256(out.read_bytes()).hexdigest()
    (tree/'ledger.json').write_text(json.dumps(list(by_file.values()),indent=2)+'\n')
    return rows

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for key in ('tree','review','audits','out'):p.add_argument(key,type=Path)
    p.add_argument('--root',type=Path,default=Path.cwd())
    a=p.parse_args()
    if a.tree.resolve()==a.root.resolve() or (a.root/'data/offline').resolve() in a.tree.resolve().parents:
        p.error('use a staging tree')
    rows=apply(a.root,a.tree,json.loads(a.review.read_text()),json.loads(a.audits.read_text()))
    a.out.write_text(''.join(json.dumps(x,ensure_ascii=False)+'\n' for x in rows))
