import gzip, json, tempfile, unittest
from pathlib import Path
from catalog import iter_records
from deterministic import findings
class CatalogTests(unittest.TestCase):
 def test_missing_target_keeps_slot_and_provenance(self):
  with tempfile.TemporaryDirectory() as d:
   p=Path(d)/'T'; p.mkdir(); data={'ref':'T.3b','page':{'ref':'T 3b'},'sources':{'gemara':{'he':{'show':True},'en':{'show':True}}},'langs':{'he':{'gemara':['מקור','עוד']},'en':{'gemara':['Target']}}}
   with gzip.open(p/'3b.json.gz','wt',encoding='utf8') as f: json.dump(data,f)
   rows=list(iter_records(Path(d))); row=next(x for x in rows if x['language']=='en' and x['index']==1)
   self.assertEqual(row['id'],'T/3b/gemara/1/en'); self.assertEqual(row['target'],''); self.assertFalse(row['target_present']); self.assertEqual(row['source'],'עוד'); self.assertIn('file',row['provenance'])
 def test_findings_candidates(self):
  self.assertIn('missing_target',findings('מקור',None,'en'))
  self.assertIn('unexpected_hebrew_script',findings('מקור','טקסט','en'))
  self.assertIn('number_sequence_mismatch',findings('page 12','page 14','en'))
if __name__=='__main__': unittest.main()
