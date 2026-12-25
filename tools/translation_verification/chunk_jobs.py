"""Reproduce a blinded matched-context experiment at specified input budgets."""
import argparse,hashlib,json
from pathlib import Path
from benchmark import BASELINE,DIR,materialize

def make(root,dest,limit,budget,tokenize):
    rows,_=materialize(root,DIR/'benchmark_dataset.jsonl',BASELINE)
    rows=sorted((r for r in rows if r['language']=='fr'),key=lambda r:hashlib.sha256(('chunks-v1'+r['id']).encode()).digest())[:limit]
    prefix=(DIR/'prompt.txt').read_text()+'\n'+(DIR/'glossary.txt').read_text()
    # Always keep the same context per ID. Report any indivisible overflow.
    requests=[];owned=[];n=len(tokenize(prefix))
    for r in rows:
        cost=len(tokenize(json.dumps(r,ensure_ascii=False,separators=(',',':'))+'\n'))
        if owned and n+cost>budget:
            requests.append(dict(rows=owned,input_tokens=n));owned=[];n=len(tokenize(prefix))
        owned.append(r);n+=cost
    if owned:requests.append(dict(rows=owned,input_tokens=n))
    dest.mkdir(exist_ok=True,parents=True)
    for i,request in enumerate(requests):
        (dest/('%03d.json'%i)).write_text(json.dumps(request,ensure_ascii=False))
    return len(requests)

if __name__=='__main__':
    import tiktoken
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=DIR.parents[1]);p.add_argument('--limit',type=int,default=36)
    p.add_argument('--budget',type=int,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();print(make(a.root,a.out,a.limit,a.budget,tiktoken.get_encoding('o200k_base').encode_ordinary))
