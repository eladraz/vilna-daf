"""Recreate a blinded evaluation and score localized predictions on controlled edits."""
import argparse
import io
import subprocess
import tarfile
from collections import Counter, defaultdict
from functools import lru_cache
import gzip
import hashlib
import json
import re
from pathlib import Path

DIR = Path(__file__).resolve().parent
def digest(s):
    return hashlib.sha256(s.encode()).hexdigest()

def read(path):
    path=Path(path)
    opener=gzip.open if path.suffix=='.gz' else open
    with opener(path,"rt",encoding="utf8") as handle:
        return [json.loads(line) for line in handle if line.strip()]

def write(path, records):
    with Path(path).open("w", encoding="utf8") as out:
        for r in records:
            print(json.dumps(r, ensure_ascii=False), file=out)

BASELINE = "fe568f97de77d71eb8e7b0ec29ea82a69dd75eae"

def materialize(root, dataset, revision=None):
    records=read(dataset)
    by_path={}
    if revision:
        names=sorted({'data/offline/'+r['tractate']+'/'+r['at']+'.json.gz' for r in records})
        archive=subprocess.check_output(['git','-C',str(root),'archive',revision,'--',*names])
        with tarfile.open(fileobj=io.BytesIO(archive)) as tar:
            by_path={item.name:tar.extractfile(item).read() for item in tar if item.isfile()}
    @lru_cache(maxsize=64)
    def page(t, at):
        name="data/offline/"+t+"/"+at+".json.gz"
        if revision: return json.loads(gzip.decompress(by_path[name]))
        with gzip.open(root/name, "rt", encoding="utf8") as f:
            return json.load(f)
    strip = lambda s: re.sub("<[^>]+>", "", s).strip()
    blind, gold = [], {}
    for r in records:
        d = page(r["tractate"],r["at"])
        i = r["index"]
        he = d["langs"]["he"]["gemara"]
        src = strip(he[i])
        original = strip(d["langs"][r["language"]]["gemara"][i])
        if digest(src)!=r["source_sha256"] or digest(original)!=r["target_sha256"]:
            raise ValueError("benchmark source changed: "+r["id"])
        inj = r["injection"]
        candidate = original
        if inj:
            a = inj["offset"]
            old = inj["remove"]
            if original[a:a+len(old)] != old:
                raise ValueError("injection anchor changed")
            candidate = original[:a]+inj["insert"]+original[a+len(old):]
        if r["id"] in gold:
            raise ValueError("duplicate benchmark ID")
        gold[r["id"]] = dict(r, original=original, candidate=candidate, source=src)
        blind.append(dict(id=r["id"],source_ref=r["source_ref"],language=r["language"],hebrew=src,candidate=candidate,
                          context={"previous":strip(he[i-1]) if i else "", "following":strip(he[i+1]) if i+1<len(he) else ""}))
    blind.sort(key=lambda r:digest("blind-v1"+r["id"]))
    return blind, gold

def score(predictions, gold):
    seen=set()
    totals=Counter()
    types=defaultdict(Counter)
    languages=defaultdict(Counter)
    invalid=[]
    for p in predictions:
        sid=p["id"]
        if sid in seen or sid not in gold:
            raise ValueError("unexpected or repeated case "+sid)
        seen.add(sid)
        g=gold[sid]; inj=g["injection"]; text=g["candidate"]
        if p["verdict"] not in ("ok","error","uncertain") or not isinstance(p["errors"],list) or (p["verdict"]=="ok" and p["errors"]) or (p["verdict"]=="error" and not p["errors"]):
            raise ValueError("invalid verdict "+sid)
        totals["uncertain"] += p["verdict"]=="uncertain"
        located=restored=False
        for e in p["errors"]:
            span=e.get("incorrect_span"); fix=e.get("replacement"); source_span=e.get("source_span")
            if not isinstance(span,str) or not span or text.count(span)!=1 or not source_span or source_span not in g["source"] or e.get("segment_id")!=sid:
                invalid.append(sid)
                continue
            if inj:
                a=inj["offset"]; end=a+len(inj["insert"]); k=text.index(span)
                touches=(k<end and k+len(span)>a) if end>a else (k<=a<=k+len(span))
                if touches:
                    exact = isinstance(fix,str) and text.replace(span,fix,1)==g["original"]
                    # Broad criticism can overlap unrelated text. Require restoration for
                    # strict recall; location alone is a separately reported upper bound.
                    located |= touches
                    restored |= exact
        if inj:
            for c in (totals,types[inj["category"]],languages[g["language"]]):
                c["injected"]+=1
                c["flagged"]+=bool(p["errors"])
                c["located"]+=located
                c["exact_restorations"]+=restored
                if inj["critical_challenge"]:
                    c["critical"]+=1;c["critical_flagged"]+=bool(p["errors"]);c["critical_located"]+=located;c["critical_exact"]+=restored
        else:
            totals["untouched"]+=1
            totals["untouched_flagged"]+=bool(p["errors"])
    def ratio(a,b):return a/b if b else None
    def metrics(c):
        return dict(c, missed_without_any_flag=c["injected"]-c["flagged"], localized_recall_upper_bound=ratio(c['located'],c['injected']),
                    exact_repair_recall=ratio(c['exact_restorations'],c['injected']),
                    critical_exact_repair_recall=ratio(c['critical_exact'],c['critical']),
                    critical_localized_recall_upper_bound=ratio(c['critical_located'],c['critical']))
    return dict(cases=len(gold),checked=len(seen),uninspected=len(gold)-len(seen),
                invalid_span_findings=len(invalid),invalid_span_cases=sorted(set(invalid)),
                by_language={k:metrics(v) for k,v in sorted(languages.items())},
                by_injection_category={k:metrics(v) for k,v in sorted(types.items())},**metrics(totals),
                natural_precision=None,natural_false_positive_rate=None,semantic_correction_accuracy=None,
                untouched_flag_rate=ratio(totals['untouched_flagged'],totals['untouched']))
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root",type=Path,default=DIR.parents[1])
    p.add_argument("--dataset",type=Path,default=DIR/"benchmark_dataset.jsonl")
    p.add_argument("--revision",default=BASELINE,help="Git revision for frozen source and neighbors")
    p.add_argument("--blind-output",type=Path)
    p.add_argument("--predictions",type=Path)
    a=p.parse_args()
    inputs,key=materialize(a.root,a.dataset,a.revision)
    if a.blind_output:write(a.blind_output,inputs)
    if a.predictions:print(json.dumps(score(read(a.predictions),key),ensure_ascii=False,indent=2))
