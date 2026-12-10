"""Score archived follow-up experiments against the exact Git snapshot."""
import json
from pathlib import Path
from benchmark import BASELINE,DIR,materialize,read,score

def run(folder):
    for dataset,predictions,result in [
        ('holdout_dataset.jsonl','holdout-predictions.jsonl.gz','holdout-score.json'),
        ('supplement.jsonl','supplement-predictions.jsonl.gz','supplement-scores.json'),
        ('benchmark_dataset.jsonl','broad-v2-predictions.jsonl.gz','broad-v2-scores.json')]:
        if not (folder/predictions).exists():continue
        _,gold=materialize(DIR.parents[1],DIR/dataset,BASELINE)
        reply=score(read(folder/predictions),gold)
        (folder/result).write_text(json.dumps(reply,indent=2)+'\n')
    _,gold=materialize(DIR.parents[1],DIR/'benchmark_dataset.jsonl',BASELINE)
    chunks={};owned=None
    for path in sorted(folder.glob('chunk-predictions/*.jsonl.gz')):
        cases=read(path);these={x['id'] for x in cases}
        if owned is not None and these!=owned:raise ValueError('chunk experiments reviewed different IDs')
        owned=these
        chunks[path.name.split('.')[0]]=score(cases,{k:v for k,v in gold.items() if k in these})
    (folder/'chunk-performance.json').write_text(json.dumps(chunks,indent=2)+'\n')
if __name__=='__main__':
    import argparse
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--results',type=Path,default=DIR/'results')
    run(p.parse_args().results)
