"""Measure benchmark packing overhead across five token budgets using the same records."""
import argparse,json
from pathlib import Path
from collections import defaultdict
from benchmark import BASELINE,materialize,DIR

def study(rows,encode,prefix):
    fixed=len(encode(prefix)); result=[]
    by_lang=defaultdict(list)
    for row in rows:
        by_lang[row['language']].append(row)
    for budget in (1000,4000,8000,16000,32000):
        jobs=overflow=total=0
        for group in by_lang.values():
            used=0
            for row in group:
                size=len(encode(json.dumps(row,ensure_ascii=False,separators=(',',':'))+'\n'))
                if used and fixed+used+size>budget:
                    jobs+=1; total+=used+fixed; used=0
                if fixed+size>budget: overflow+=1
                used+=size
            if used: jobs+=1;total+=used+fixed
        result.append(dict(budget=budget,requests=jobs,input_tokens=total,oversize_singletons=overflow,
                           prefix_tokens_per_request=fixed,semantic_recall=None))
    return result

if __name__=='__main__':
    import tiktoken
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    rows,_=materialize(DIR.parents[1],DIR/'benchmark_dataset.jsonl',BASELINE)
    metrics=study(rows,tiktoken.get_encoding('o200k_base').encode_ordinary,
                  (DIR/'prompt.txt').read_text()+'\n'+(DIR/'glossary.txt').read_text())
    a.out.write_text(json.dumps(metrics,indent=2)+'\n')
