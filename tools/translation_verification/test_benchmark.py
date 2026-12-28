import unittest
from benchmark import score
from batch import export
import tempfile
from pathlib import Path
import json

class BenchmarkTests(unittest.TestCase):
    def setUp(self):
        self.gold={'a':{'candidate':'A permitted it','original':'A forbade it','source':'אסר',
                       'language':'en','injection':{'category':'legal_status','offset':2,'insert':'permitted','critical_challenge':True}}}
    def test_unrelated_finding_has_no_credit(self):
        result={'id':'a','verdict':'error','errors':[dict(segment_id='a',source_span='אסר',incorrect_span='A',replacement='B')]}
        self.assertEqual(score([result],self.gold)['located'],0)
        with self.assertRaises(ValueError):score([result,result],self.gold)
    def test_localized_restoration(self):
        result={'id':'a','verdict':'error','errors':[dict(segment_id='a',source_span='אסר',incorrect_span='permitted',replacement='forbade')]}
        self.assertEqual(score([result],self.gold)['critical_exact_repair_recall'],1)
        self.assertEqual(score([],self.gold)['uninspected'],1)
    def test_independent_audit_export(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder);source=root/'jobs'
            source.write_text(json.dumps(dict(kind='audit',job_id='x',prompt='read',language='fr',
                                              segment={},context=[],proposal={})))
            export(source,root/'out','m','high')
            r=json.loads((root/'out'/'batch-0001.jsonl').read_text())
            self.assertEqual(set(r['body']['text']['format']['schema']['required']),{'job_id','verdict','reason'})
    def test_batch_export(self):
        with tempfile.TemporaryDirectory() as folder:
            root=Path(folder); source=root/'jobs'
            source.write_text(json.dumps(dict(job_id='test',masechet='X',daf=2,amud='a',language='en',
                                             prompt='p',context=[],segments=[])))
            self.assertEqual(export(source,root/'out','m','medium')['jobs'],1)
            r=json.loads((root/'out'/'batch-0001.jsonl').read_text())
            self.assertEqual(r['body']['text']['format']['strict'],True)
