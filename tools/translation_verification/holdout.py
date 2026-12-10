"""Build disjoint references stratified by tractate and language for follow-up qualification."""
from collections import defaultdict
from pathlib import Path
import argparse,hashlib,heapq,re
from benchmark import DIR,digest,read,write
from catalog import iter_records
from verify import validated_record

# A paired lexical intervention requires both a Hebrew cue and a target anchor.
# Reviewers can still challenge either the intervention or the baseline reading.
RULES={
 'number':('של[וש]ש|שלשה',{'en':('three','seven'),'fr':('trois','sept'),'es':('tres','siete'),'ru':('три','семь'),'yi':('דרײַ','זיבן'),'ko':('세 ','일곱 ')}),
 'attribution':('רבי יהודה',{'en':('Rabbi Yehuda','Rabbi Akiva'),'fr':('Rabbi Yehouda','Rabbi Akiva'),'es':('Rabí Yehudá','Rabí Akiva'),'ru':('рабби Йеуда','рабби Акива'),'yi':('רבי יהודה','רבי עקיבא'),'ko':('랍비 예후다','랍비 아키바')}),
 'legal_status':('מותר',{'en':('permitted','forbidden'),'fr':('permis','interdit'),'es':('permitido','prohibido'),'ru':('разрешено','запрещено'),'yi':('מותר','אסור'),'ko':('허용','금지')}),
}
TOPICS=[('biblical_interpretation','שנאמר|דכתיב|תלמוד לומר'),('objection','מיתיבי|מתקיף|ורמינהו'),
 ('financial','זוז|דינר|ממון|פרוטה'),('narrative','מעשה|הוה עובדא|אשתעי'),('disagreement','פליגי|מחלוקת'),
 ('retraction','הדר ביה|אלא מעתה'),('halachic','חייב|אסור|טמא|מותר|טהור')]
def plain(s):return re.sub('<[^>]+>', '',s).strip()
def build(root,output):
    used={(r['tractate'],r['at'],r['index']) for r in read(DIR/'benchmark_dataset.jsonl')}
    buckets=defaultdict(list)
    for raw in iter_records(root):
        tr=raw['tractate']; at=str(raw['daf'])+raw['amud'];i=raw['index'];lang=raw['language']
        if (tr,at,i) in used or validated_record(raw)['eligibility']!='eligible':continue
        source=plain(raw['source']);target=plain(raw['target'])
        if not 25<=len(source)<=900 or not 25<=len(target)<=1800:continue
        norm=re.sub('[\\u0591-\\u05c7]','',source)
        topics=[tag for tag,pattern in TOPICS if re.search(pattern,norm)]
        inj=None
        for category,(cue,table) in RULES.items():
            old,new=table[lang]
            matches=list(re.finditer(re.escape(old),target,flags=re.I))
            if re.search(cue,norm) and len(matches)==1:
                m=matches[0];inj=dict(category=category,offset=m.start(),remove=m.group(),insert=new,critical_challenge=category=='legal_status')
                break
        rank=int(digest('holdout-v1'+raw['id'])[:15],16);slot=(tr,lang,bool(inj))
        record=dict(id='holdout-'+digest(raw['id'])[:20],tractate=tr,at=at,index=i,language=lang,
                    source_ref='%s.%s:%d'%(tr,at,i+1),source_sha256=digest(source),target_sha256=digest(target),
                    source_category=topics[0] if topics else 'other',injection=inj)
        heap=buckets[slot]
        if len(heap)<12:heapq.heappush(heap,(-rank,raw['id'],record))
        elif rank < -heap[0][0]:heapq.heapreplace(heap,(-rank,raw['id'],record))
    rows=[]
    for tr,lang in sorted({k[:2] for k in buckets}):
        for injected in (True,False):
            n=1 if injected else 2
            selected=sorted(buckets[tr,lang,injected],key=lambda x:-x[0])
            for _,_,r in selected[:n]:rows.append(r)
    write(output,rows)
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--root',type=Path,default=DIR.parents[1]);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args();build(a.root,a.out)
