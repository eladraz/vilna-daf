"""Regression tests for deterministic planning and hash-bound patch review."""
from contextlib import redirect_stderr, redirect_stdout
import gzip
import io
import json
from pathlib import Path
import tempfile
import unittest

import verify


class VerifierTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.db = self.root / "reviews.sqlite3"
        self.prompt = self.root / "prompt.txt"
        self.prompt.write_text("Compare carefully.", encoding="utf-8")
        self.targets = ["<b>He is forbidden.</b>", "She says yes.", "Only on Tuesday."]
        self.page = self.root / "data" / "offline" / "Test Tractate" / "2a.json.gz"
        self.page.parent.mkdir(parents=True)
        self.write_page()

    def write_page(self):
        document = {
            "ref": "Test Tractate.2a",
            "langs": {
                "he": {"gemara": ["הוא מותר", "היא אומרת כן", "ביום שלישי"]},
                "en": {"gemara": self.targets},
                "fr": {"gemara": ["Il est interdit."]},
                "ru": {"gemara": ["unlisted 1", "unlisted 2", "unlisted 3"]},
            },
            "sources": {"gemara": {"he": {"show": True}, "en": {"show": True}, "fr": {"show": True}, "ru": {"show": False}}},
        }
        with gzip.open(self.page, "wt", encoding="utf-8") as compressed:
            json.dump(document, compressed, ensure_ascii=False)

    def run_command(self, *args, error=None):
        stdout = io.StringIO()
        stderr = io.StringIO()
        arguments = ["--root", str(self.root), "--db", str(self.db), "--prompt", str(self.prompt), *args]
        with redirect_stdout(stdout), redirect_stderr(stderr):
            if error:
                with self.assertRaises(SystemExit) as raised:
                    verify.main(arguments)
                self.assertEqual(raised.exception.code, 1)
                self.assertIn(error, stderr.getvalue())
                return []
            verify.main(arguments)
        return [json.loads(line) for line in stdout.getvalue().splitlines()] if stdout.getvalue() else []

    def result_for(self, job):
        return {
            "job_id": job["job_id"],
            "masechet": job["masechet"],
            "daf": job["daf"],
            "amud": job["amud"],
            "language": job["language"],
            "checked_segment_ids": [row["id"] for row in job["segments"]],
            "errors": [],
        }

    def wrap(self, result, reviewer="worker-a"):
        return {
            "model": "review-model", "effort": "low", "usage": {"input_tokens": 8},
            "reviewer": reviewer, "result": result,
        }

    def ingest(self, *items, error=None):
        responses = self.root / "responses.jsonl"
        responses.write_text("".join(verify.json_text(item) + "\n" for item in items), encoding="utf-8")
        return self.run_command("ingest", str(responses), error=error)

    def test_scoped_context_budget_and_catalog_quarantine(self):
        output = self.root / "jobs.jsonl"
        args = (
            "plan", "--dry-run", "--output", str(output), "--max-segments", "1",
            "--max-jobs", "2", "--max-input-bytes", "5000",
        )
        self.run_command(*args)
        original = output.read_bytes()
        self.assertFalse(self.db.exists())
        self.run_command(*args)
        self.assertEqual(original, output.read_bytes())
        jobs = [json.loads(line) for line in original.splitlines()]
        self.assertEqual(len(jobs), 2)
        self.assertTrue(all(job["language"] == "en" for job in jobs))
        self.assertEqual(jobs[0]["segments"][0]["context_ids"], [jobs[0]["context"][0]["id"]])
        self.assertEqual(jobs[1]["context"][0]["id"], jobs[0]["segments"][0]["id"])
        self.assertLessEqual(len(original), 5000)
        self.run_command("plan", "--dry-run", "--output", str(output), "--max-input-bytes", "1")
        self.assertEqual(output.read_bytes(), b"")

    def test_validation_and_incremental_invalidation(self):
        jobs = self.run_command("plan", "--language", "en", "--max-segments", "1")
        self.assertEqual(len(jobs), 3)
        results = [self.result_for(job) for job in jobs]
        results[1]["checked_segment_ids"].append(results[1]["checked_segment_ids"][0])
        self.ingest(*(self.wrap(result) for result in results), error="checked_segment_ids must match")
        self.assertEqual(len(self.run_command("plan", "--language", "en", "--max-segments", "1")), 3)
        results[1]["checked_segment_ids"].pop()
        self.ingest(*(self.wrap(result) for result in results))
        self.ingest(*(self.wrap(result) for result in results))
        self.assertEqual(self.run_command("plan", "--language", "en"), [])
        self.targets[2] = "Only on Wednesday."
        self.write_page()
        remaining = self.run_command("plan", "--language", "en")
        self.assertEqual([segment["id"] for segment in remaining[0]["segments"]],
                         [jobs[1]["segments"][0]["id"], jobs[2]["segments"][0]["id"]])
        self.prompt.with_name("glossary.txt").write_text("Use canonical text.", encoding="utf-8")
        remaining = self.run_command("plan", "--language", "en")
        self.assertEqual(sum(len(job["segments"]) for job in remaining), 3)

    def test_quarantine_one_invalid_response_and_resume_remaining_segment(self):
        jobs = self.run_command("plan", "--language", "en", "--max-segments", "1")
        responses = [self.wrap(self.result_for(job)) for job in jobs]
        responses[1]["result"]["checked_segment_ids"] = []
        source = self.root / "responses.jsonl"
        source.write_text("".join(verify.json_text(reply) + "\n" for reply in responses), encoding="utf-8")
        rejected = self.root / "rejected.jsonl"
        self.run_command("ingest", str(source), "--rejections", str(rejected))
        reject, = [json.loads(line) for line in rejected.read_text().splitlines()]
        self.assertEqual(reject["line"], 2)
        self.assertIn("checked_segment_ids", reject["reason"])
        remaining, = self.run_command("plan", "--language", "en")
        remaining_segment, = remaining["segments"]
        selected = self.root / "segments.txt"
        other_id = jobs[0]["segments"][0]["id"]
        selected.write_text(remaining_segment["id"] + "\n")
        self.prompt.write_text("Use the higher-effort escalation prompt.", encoding="utf-8")
        escalated, = self.run_command("plan", "--language", "en", "--segment-ids", str(selected))
        self.assertEqual([segment["id"] for segment in escalated["segments"]], [remaining_segment["id"]])
        self.assertIn(other_id, [segment["id"] for segment in escalated["context"]])

    def test_patch_audit_and_current_hash_guard(self):
        job, = self.run_command("plan", "--language", "en")
        result = self.result_for(job)
        result["errors"].append({
            "segment_id": job["segments"][0]["id"],
            "severity": "high",
            "category": "reversal",
            "source_span": "מותר",
            "incorrect_span": "prohibited",
            "replacement": "allowed",
            "confidence": 0.97,
            "reason": "The source permits the act.",
            "requires_deeper_review": True,
        })
        self.ingest(self.wrap(result), error="incorrect span: excerpt does not match")
        result["errors"][0]["incorrect_span"] = "forbidden"
        self.ingest(self.wrap(result))
        proposal, = self.run_command("patches")
        self.assertEqual(proposal["replacement_html"], "<b>He is allowed.</b>")
        self.assertEqual(proposal["target_sha256"], verify.hash_text(self.targets[0]))
        self.assertEqual(self.run_command("patches", "--approved-only"), [])
        audit, = self.run_command("audit")
        outcome = {"job_id": audit["job_id"], "verdict": "approve", "reason": "This fixes the reversal."}
        self.ingest(self.wrap(outcome), error="requires a different reviewer")
        self.ingest(self.wrap(outcome, "independent-worker"))
        approved, = self.run_command("patches", "--approved-only")
        self.assertEqual(approved["proposal_id"], proposal["proposal_id"])
        self.assertEqual(approved["audit"]["verdict"], "approve")
        self.targets[0] = "He remains forbidden."
        self.write_page()
        self.assertEqual(self.run_command("patches", "--approved-only"), [])

    def test_patch_refuses_repeated_anchor_and_escapes_replacement(self):
        correction = {"severity": "high", "confidence": 0.99,
                      "incorrect_span": "word", "replacement": "<tag> & text"}
        self.assertIsNone(verify.replacement_for([correction], {"target": "<b>word word</b>"}))
        self.assertEqual(verify.replacement_for([correction], {"target": "<b>word</b>"}),
                         "<b>&lt;tag&gt; &amp; text</b>")
        correction["incorrect_span"] = "b>word"
        self.assertIsNone(verify.replacement_for([correction], {"target": "<b>word</b>"}))


if __name__ == "__main__":
    unittest.main()
