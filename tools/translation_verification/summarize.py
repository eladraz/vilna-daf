"""Aggregate frozen benchmark receipts and production coverage for the baseline revision."""
import argparse
import csv
import gzip
import json
from collections import Counter,defaultdict
from pathlib import Path
from benchmark import BASELINE,DIR,materialize,score


MODELS={'luna':'gpt-6-luna','terra':'gpt-6.1-terra','sol':'gpt-6.2-sol'}
def frozen(path):
    with gzip.open(path,'rt',encoding='utf8') as stream:return [json.loads(line) for line in stream]

def main(args):
    result=args.results
    inventory=json.loads((result/'inventory.json').read_text())
    _,gold=materialize(args.root,DIR/'benchmark_dataset.jsonl',BASELINE)
    comparisons={}
    for f in sorted((result/'benchmark').glob('*.jsonl.gz')):
        mode=f.name.split('.')[0]
        predictions=frozen(f)
        m=score(predictions,gold)
        excluded=set(json.loads((DIR/'benchmark_exclusions.json').read_text())['ids'])
        sensitivity=score([row for row in predictions if row['id'] not in excluded],{k:v for k,v in gold.items() if k not in excluded})
        m['sensitivity_excluding_five_negative_forms']={k:sensitivity.get(k,0) for k in ('injected','located','critical','critical_located')}
        family,effort=mode.split('-')[:2]
        m.update(model=MODELS[family],effort=effort,provider='Work',actual_input_tokens=None,
                 actual_output_tokens=None,actual_reasoning_tokens=None,actual_cached_tokens=None,actual_cost=None)
        comparisons[mode]=m
    (result/'comparison.json').write_text(json.dumps(comparisons,indent=2,sort_keys=True)+'\n')
    counts=defaultdict(Counter); errors=Counter(); categories=Counter(); audit=Counter()
    reviewed=set()
    # Each new run directory holds first-pass receipts on previously uncovered slots.
    # Follow-up receipts are counted separately below.
    runs=sorted((result/'primary-runs').glob('*/primary.jsonl.gz'))
    primary_files=[result/'pilot-primary.jsonl.gz',*runs]
    for path in primary_files:
        for receipt in frozen(path) if path.exists() else []:
            r=receipt['result'];ids=set(r['checked_segment_ids'])
            if ids & reviewed: raise ValueError('duplicate ownership')
            reviewed.update(ids)
            k=(r['masechet'],r['language']);counts[k]['reviewed']+=len(ids)
            counts[k]['candidate_errors']+=len(r['errors'])
            for e in r['errors']:
                errors[e['severity']]+=1;categories[e['category']]+=1
                if e['requires_deeper_review']:counts[k]['deeper_review']+=1

    audit_files=[result/'pilot-audit.jsonl.gz',*(path.with_name('audit.jsonl.gz') for path in runs)]
    for path in audit_files:
        for receipt in frozen(path) if path.exists() else []:
            audit[receipt['result']['verdict']]+=1
    with (result/'coverage.csv').open('w',newline='') as f:
        w=csv.writer(f);w.writerow(['tractate','language','source_slots','present','eligible','reviewed','pending_eligible','reviewed_percent_eligible','candidate_errors'])
        for tract,langs in sorted(inventory['per_tractate'].items()):
            for lang,stats in sorted(langs.items()):
                e=stats.get('eligible',0);c=counts[tract,lang]
                w.writerow([tract,lang,stats['slots'],stats['present'],e,c['reviewed'],e-c['reviewed'],round(100*c['reviewed']/e,4) if e else '',c['candidate_errors']])
    eligible=sum(k['eligible'] for k in inventory['per_language'].values())
    text_tokens=sum(k['source_tokens']+k['target_tokens'] for k in inventory['per_language'].values())
    summary=dict(eligible=eligible,production_reviewed=len(reviewed),pending_eligible=eligible-len(reviewed),
                 reviewed_percent=100*len(reviewed)/eligible,production_findings=sum(errors.values()),candidate_findings_per_1000_reviewed=1000*sum(errors.values())/len(reviewed) if reviewed else None,severity=errors,
                 category=categories,audit_verdicts=audit,raw_source_target_tokens=text_tokens,
                 input_only_short_batch_sol_usd=text_tokens/1e6,actual_work_cost=None,api_jobs_submitted=0,
                 remaining_error_rate=None,reason='Independent quality sample is too small and lacks human adjudication.')
    applied=set()
    for app in result.rglob('application.json'):
        applied.update(json.loads(app.read_text())['changed_segments'])
    summary['distinct_changed_segments']=len(applied)
    summary['baseline_revision']='fe568f97de77d71eb8e7b0ec29ea82a69dd75eae'
    summary['followup_review_stages']={}
    followup=result/'followup'
    for path in sorted(followup.glob('*.receipts.jsonl.gz')):
        receipts=frozen(path)
        stages=summary['followup_review_stages']
        if receipts and 'verdict' in receipts[0]['result']:
            stages[path.name]=dict(Counter(r['result']['verdict'] for r in receipts))
        else:
            stages[path.name]=dict(reviewed=sum(len(r['result']['checked_segment_ids']) for r in receipts),
                                   findings=sum(len(r['result']['errors']) for r in receipts))
    if (result/'api-scenario.json').exists():
        api=json.loads((result/'api-scenario.json').read_text())
        total_input=sum(v['input_tokens'] for v in api.values())
        total_output=sum(v['empty_response_tokens'] for v in api.values())
        usd=(total_input+5*total_output)/1e6
        summary['short_sol_batch_no_findings_scenario']=dict(input_tokens=total_input,output_tokens=total_output,
           usd=usd,usd_per_eligible_segment=usd/eligible,usd_per_catalog_daf=usd/inventory['dapim'],
           usd_per_detected_error=None,includes_reasoning=False,cache_hits_assumed=0)
    (result/'quality.json').write_text(json.dumps(summary,indent=2)+'\n')
    return summary

if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=DIR.parents[1])
    p.add_argument('--results',type=Path,default=DIR/'results')
    main(p.parse_args())
