"""Balance an existing review plan across workers while keeping jobs and context intact."""
import argparse
from contextlib import ExitStack
import json
from pathlib import Path
from tempfile import TemporaryDirectory


def split_plan(plan, destination, workers=2):
    if workers < 1:
        raise ValueError("at least one worker is required")
    if destination.exists():
        raise FileExistsError(destination)
    jobs = []
    ids = set()
    owned = set()
    with plan.open("rb") as source:
        while True:
            offset = source.tell()
            line = source.readline()
            if not line:
                break
            if not line.strip():
                continue
            job = json.loads(line)
            if job.get("kind") != "review" or job["job_id"] in ids:
                raise ValueError("expected distinct primary review jobs")
            ids.add(job["job_id"])
            weight = 0
            for segment in job["segments"]:
                if segment["id"] in owned:
                    raise ValueError("overlapping ownership: " + segment["id"])
                owned.add(segment["id"])
                weight += len(segment["source"]) + len(segment["target"])
            jobs.append((offset, weight, len(job["segments"])))

        loads = [0] * workers
        counts = [0] * workers
        with TemporaryDirectory(dir=destination.parent) as directory:
            staged = Path(directory) / "shards"
            staged.mkdir()
            with ExitStack() as stack:
                files = [stack.enter_context((staged / f"jobs-{i}.jsonl").open("wb")) for i in range(workers)]
                for offset, weight, count in sorted(jobs, key=lambda item: -item[1]):
                    i = min(range(workers), key=loads.__getitem__)
                    source.seek(offset)
                    files[i].write(source.readline().rstrip(b"\n") + b"\n")
                    loads[i] += weight
                    counts[i] += count
            staged.rename(destination)
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--workers", type=int, default=2)
    args = parser.parse_args()
    print(json.dumps({"owned_segments": split_plan(args.plan, args.destination, args.workers)}))
