"""Summarize comparable intersections, synthetic detection and two-reader escalation."""
from collections import defaultdict
import json
from pathlib import Path
from benchmark import BASELINE,DIR,materialize,score
from summarize import frozen

def run(root,out):
    _,gold=materialize(root,DIR/'benchmark_dataset.jsonl',BASELINE)
    pred={p.name.split('.')[0]:{r['id']:r for r in frozen(p)} for p in (out/'benchmark').glob('*.gz')}
    baseline={m:v for m,v in pred.items() if 'retry' not in m}
    ids=set.intersection(*(set(v) for v in baseline.values()))
    output={'common_ids':len(ids),'common':{},'paired':{}}
    for name,ps in baseline.items():
        m=score([ps[i] for i in sorted(ids)],gold)
        output['common'][name]={k:m.get(k,0) for k in ('injected','located','exact_restorations','critical','critical_located','untouched','untouched_flagged')}
    # Retrospective union on identical cases. A production cascade may have less information.
    for a,b in [('luna-medium','terra-medium'),('terra-medium','sol-high'),('sol-medium','sol-high')]:
        if not all(x in baseline for x in (a,b)):continue
        pairs=[]
        for i in sorted(ids):
            errs=baseline[a][i]['errors']+baseline[b][i]['errors']
            pairs.append(dict(id=i,verdict='error' if errs else 'ok',errors=errs))
        m=score(pairs,gold)
        output['paired'][a+' + '+b]={k:m.get(k,0) for k in ('injected','located','critical','critical_located','untouched_flagged')}
    if 'terra-medium-retry' in pred and 'terra-medium' in pred:
        same=sorted(pred['terra-medium-retry'].keys() & pred['terra-medium'].keys())
        output['prompt_retry']={'paired_cases':len(same)}
        for name in ('terra-medium','terra-medium-retry'):
            output['prompt_retry'][name]=score([pred[name][i] for i in same],gold)
    (out/'paired.json').write_text(json.dumps(output,indent=2,sort_keys=True)+'\n')

if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser();p.add_argument('--root',type=Path,default=DIR.parents[1]);p.add_argument('--results',type=Path,default=DIR/'results')
    a=p.parse_args();run(a.root,a.results)
