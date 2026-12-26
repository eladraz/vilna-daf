"""Join tractate checkpoints and require one outcome per amud and language."""

import argparse
from collections import Counter
import gzip
import json
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("translations", type=Path)
parser.add_argument("study", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
args.output.mkdir(parents=True, exist_ok=True)
languages = json.loads(
    subprocess.check_output(
        [
            "node",
            "-e",
            "require('./vilna-daf.js');console.log(JSON.stringify(VilnaDaf.TEXT_LANGS.map(x=>x.id)))",
        ],
        cwd=ROOT,
        text=True,
    )
)
corpus = {}
totals = {lang: Counter() for lang in languages}
summary = {}
for directory in sorted((ROOT / "data/offline").iterdir()):
    if not directory.is_dir():
        continue
    name = directory.name
    pages = {p.name.split(".")[0] for p in directory.glob("[0-9]*.json.gz")}
    table = corpus[name] = {}
    for source in (args.translations, args.study):
        for line in (source / (name + ".jsonl")).read_text().splitlines():
            row = json.loads(line)
            lang = row.pop("lang", "he")
            at = row.pop("at")
            if (
                at not in pages
                or (lang == "he") != (source == args.study)
                or lang in table.setdefault(at, {})
            ):
                raise ValueError((name, at, lang))
            table[at][lang] = row
            counter = totals[lang]
            counter[row["status"]] += 1
            if row["status"] == "passed":
                counter["sheets"] += row["sheets"]
                counter["notes"] += row["notes"]
                counter["unmatched"] += row.get("orphan", row.get("missingAnchors", 0))
                for block, n in row["tokens"].items():
                    counter["catchwords" if "@" in block else "bodyTokens"] += n
                if lang == "he":
                    counter["catchwords"] += int(row["catchword"])
                    if all(row["tokens"].values()):
                        counter["allFour"] += 1
    if set(table) != pages or any(set(row) != set(languages) for row in table.values()):
        raise ValueError(f"Incomplete checkpoints for {name}")
    summary[name] = len(pages)
data = json.dumps(
    corpus, ensure_ascii=False, sort_keys=True, separators=(",", ":")
).encode()
(args.output / "coverage.json.gz").write_bytes(gzip.compress(data, mtime=0))
(args.output / "summary.json").write_text(
    json.dumps(dict(tractates=summary, languages=totals), indent=2) + "\n"
)
print(json.dumps(totals, indent=2))
if any(counts["failed"] for counts in totals.values()):
    raise SystemExit("Failed cases remain in coverage manifest")
