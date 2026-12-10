"""Price an explicit zero-cache, zero-finding API scenario using actual job contents."""
from collections import Counter,defaultdict
import argparse,json
from pathlib import Path
from types import SimpleNamespace
from verify import catalog_records, partition
from batch import compact,RESULT

def projection(root,count):
    root=Path(root)
    d=Path(__file__).parent
    prompt=(d/'prompt.txt').read_text(); glossary=(d/'glossary.txt').read_text()
    guide={'prompt':prompt,'glossary':glossary}
    a=SimpleNamespace(root=root,tractate=[],daf=[],language=[],overlap=1)
    by_language=defaultdict(Counter)
    prefix=count(prompt+'\n'+glossary)+count(compact(RESULT))
    for group in catalog_records(a,guide):
        pending=[r for r in group if r['eligibility']=='eligible']
        for job in partition(group,pending,guide,12,160000):
            payload={k:job[k] for k in ('job_id','masechet','daf','amud','language')}
            result=dict(payload,checked_segment_ids=[r['id'] for r in job['segments']],errors=[])
            for k in ('segments','context'):
                payload[k]=[{n:r[n] for n in ('id','source','target','context_ids') if n in r} for r in job[k]]
            row=by_language[job['language']]
            row.update(requests=1,segments=len(job['segments']),input_tokens=prefix+count(compact(payload)),
                       empty_response_tokens=count(compact(result)),prefix_tokens=prefix)
    return by_language

if __name__=='__main__':
    import tiktoken
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=Path.cwd())
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();enc=tiktoken.get_encoding('o200k_base')
    report=projection(a.root,lambda s:len(enc.encode_ordinary(s)))
    a.out.write_text(json.dumps(report,indent=2,sort_keys=True)+'\n')
