"""Inventory local reader data, count tokens and rank deterministic candidates."""
import argparse
from collections import Counter, defaultdict
from functools import lru_cache
from pathlib import Path
import gzip
import hashlib
import json
from catalog import iter_records, LANGUAGES
from deterministic import findings
from verify import validated_record

def compact(value):
    return json.dumps(value,ensure_ascii=False,separators=(',',':'),sort_keys=True)

def compressed(path, records):
    with path.open('wb') as file, gzip.GzipFile(filename='', fileobj=file, mode='wb',mtime=0) as stream:
        for row in records:
            stream.write((compact(row)+'\n').encode())

def leaves(value):
    if isinstance(value, str):
        return int(bool(value.strip()))
    if isinstance(value,list):
        return sum(map(leaves,value))
    if isinstance(value,dict):
        return sum(map(leaves,value.values()))
    return 0

def run(root, out, count):
    data=root/'data/offline'
    pages=[]; dapim=set(); source_count=0
    totals=defaultdict(Counter); by_tract=defaultdict(lambda:defaultdict(Counter))
    commentary=defaultdict(Counter); candidates=[]; seen={}; labels=Counter()
    for path in sorted(data.glob('*/*.json.gz')):
        with gzip.open(path,'rt',encoding='utf8') as f: page=json.load(f)
        tract=path.parent.name; at=path.name.split('.')[0]
        langs=page['langs']; shape={}
        for lang, sections in langs.items():
            shape[lang]={sec:leaves(val) for sec,val in sections.items()}
            for sec,n in shape[lang].items():
                if sec!='gemara': commentary[lang][sec]+=n
        dapim.add((tract,int(at[:-1])))
        source_count+=len(langs.get('he',{}).get('gemara',[]))
        pages.append({'path':str(path.relative_to(root)),'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),
                      'counts':shape,'sources':page.get('sources',{}).get('gemara',{})})
    for raw in iter_records(root):
        rec=validated_record(raw); lang=rec['language']; tract=rec['tractate']
        s,t=rec['source'],rec['target']; flags=findings(s,t,lang); status=rec['eligibility']
        increment=Counter(slots=1,present=int(bool(t.strip())),missing=int(not t.strip()))
        increment[status]+=1
        if status=='eligible':
            increment['source_tokens']+=count(s); increment['target_tokens']+=count(t)
        else: flags.append(status)
        if t:
            key=(lang,hashlib.sha256(' '.join(t.casefold().split()).encode()).digest())
            if key in seen:
                increment['duplicate_target_occurrences']+=1
                if seen[key]!=rec['source_sha256']:
                    flags.append('target_reused_for_different_source')
            else: seen[key]=rec['source_sha256']
        if flags:
            weight=10*int(status!='eligible')+4*int('broken_markup' in flags or 'invalid_unicode' in flags)+len(flags)
            candidates.append((weight,raw['id'],flags))
            labels.update(flags)
        totals[lang].update(increment); by_tract[tract][lang].update(increment)
    out.mkdir(parents=True,exist_ok=True)
    compressed(out/'manifest.jsonl.gz',pages)
    compressed(out/'queue.jsonl.gz',({'priority':n,'id':i,'flags':fs} for n,i,fs in sorted(candidates,key=lambda r:(-r[0],r[1]))))
    d=dict(tractates=len(by_tract),dapim=len(dapim),amudim=len(pages),source_segments=source_count,
           per_language=totals,per_tractate=by_tract,comments_nonempty_leaves=commentary,
           candidate_segments=len(candidates),flags=labels)
    (out/'inventory.json').write_text(json.dumps(d,indent=2,sort_keys=True)+'\n')

if __name__=='__main__':
    import tiktoken
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root',type=Path,default=Path.cwd())
    parser.add_argument('--out',type=Path,required=True)
    args=parser.parse_args()
    enc=tiktoken.get_encoding('o200k_base')
    @lru_cache(maxsize=1024)
    def count(s): return len(enc.encode_ordinary(s))
    run(args.root,args.out,count)
