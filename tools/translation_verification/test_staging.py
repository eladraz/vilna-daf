import gzip,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
from apply_patches import materialize
from verify import hash_text
class Staging(unittest.TestCase):
    def test_audited_patch_hash_and_staging_isolation(self):
        with tempfile.TemporaryDirectory() as temp:
            root=Path(temp);name='data/offline/X/2a.json.gz';src=root/name
            src.parent.mkdir(parents=True);page={'langs':{'he':{'gemara':['לא']},'en':{'gemara':['yes']}}}
            raw=gzip.compress(json.dumps(page).encode());src.write_bytes(raw)
            proposal=dict(proposal_id='test',id='X/2a/gemara/0/en',provenance=dict(file=name),
                          path=dict(index=0,language='en'),source_sha256=hash_text('לא'),target_sha256=hash_text('yes'),
                          replacement_html='no')
            def approve(cmd,check):
                Path(cmd[-1]).write_text(json.dumps(proposal)+'\n')
            with patch('apply_patches.subprocess.run',side_effect=approve):
                self.assertEqual(materialize(root,root/'db','X',root/'first'),1)
                self.assertEqual(json.loads(gzip.decompress((root/'first'/name).read_bytes()))['langs']['en']['gemara'],['no'])
                self.assertEqual(src.read_bytes(),raw)
                proposal['target_sha256']='stale'
                with self.assertRaises(ValueError):materialize(root,root/'db','X',root/'second')
                self.assertFalse((root/'second').exists())
