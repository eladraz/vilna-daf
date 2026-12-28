import json
from pathlib import Path
import tempfile
import unittest
from shard_jobs import split_plan


class ShardJobsTests(unittest.TestCase):
    def test_context_is_preserved_and_duplicate_targets_rejected(self):
        with tempfile.TemporaryDirectory() as work:
            root = Path(work)
            plan = root / "plan"
            jobs = [
                {"kind": "review", "job_id": str(i), "context": [{"id": "neighbor"}],
                 "segments": [{"id": str(i), "source": "א", "target": "x" * size}]}
                for i, size in enumerate([4, 7, 3, 2])
            ]
            def save():
                plan.write_text("\n".join(json.dumps(job) for job in jobs))
            save()
            counts = split_plan(plan, root / "two")
            self.assertEqual(sum(counts), len(jobs))
            assigned = [json.loads(line) for p in (root / "two").glob("*.jsonl")
                        for line in p.read_text().splitlines()]
            self.assertEqual(sorted(assigned, key=lambda j: j["job_id"]), jobs)
            jobs[1]["segments"][0]["id"] = jobs[0]["segments"][0]["id"]
            save()
            with self.assertRaises(ValueError):
                split_plan(plan, root / "conflict")
            self.assertFalse((root / "conflict").exists())
