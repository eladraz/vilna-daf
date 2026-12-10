"""Count reproducible visible benchmark input and output proxies. No billing estimates for Work."""
import argparse,json,gzip
from pathlib import Path
from benchmark import BASELINE,DIR,materialize,read
def measure(out,encode):
    rows,_=materialize(DIR.parents[1],DIR/'benchmark_dataset.jsonl',BASELINE)
    raw={r['id']:len(encode(json.dumps(r,ensure_ascii=False,separators=(',',':')))) for r in rows}
    report={}
    for f in sorted((out/'benchmark').glob('*.jsonl.gz')):
        cfg=f.name.split('.')[0];pred=read(f)
        report[cfg]=dict(checked=len(pred),visible_input_record_tokens=sum(raw[r['id']] for r in pred),
          visible_output_record_tokens=sum(len(encode(json.dumps(r,ensure_ascii=False,separators=(',',':')))) for r in pred),
          input_tokens_billed=None,output_tokens_billed=None,reasoning_tokens=None,cached_tokens=None,
          worker_active_seconds=None,work_cost=None,cost_per_error=None)
    (out/'benchmark-usage.json').write_text(json.dumps(report,indent=2,sort_keys=True)+'\n')
if __name__=='__main__':
    import tiktoken
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--out',type=Path,default=DIR/'results');a=p.parse_args()
    measure(a.out,tiktoken.get_encoding('o200k_base').encode_ordinary)
