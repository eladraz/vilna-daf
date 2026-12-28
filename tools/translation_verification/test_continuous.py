import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Event
from unittest.mock import patch

import continuous


class DispatchTest(unittest.TestCase):
    def test_cross_group_work_and_audit_barrier(self):
        second_started = Event()
        first_completed = Event()
        stages = []

        def plan(action, tractate, language, directory):
            stages.append((tractate, action))
            if action == "audit":
                if tractate == "first":
                    self.assertTrue(first_completed.is_set())
                return []
            return [{"job_id": tractate}]

        def work(job, *args):
            if job["job_id"] == "second":
                second_started.set()
            else:
                self.assertTrue(second_started.wait(timeout=5))
                first_completed.set()

        with tempfile.TemporaryDirectory() as directory, ThreadPoolExecutor(2) as pool:
            with patch.object(continuous, "plan", plan), patch.object(continuous, "run_job", work), patch.object(continuous, "on_branch"):
                continuous.dispatch([("first", "en"), ("second", "en")], 2, pool, Path(directory), {}, "test", "high")
        self.assertCountEqual(stages, [(name, action) for name in ("first", "second") for action in ("plan", "audit")])
