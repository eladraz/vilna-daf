# Verifying existing Gemara translations

Run the commands below from the repository root on the local `translation-verification` branch. The reader's existing attribution and license metadata apply to exported jobs. Keep job payloads local unless their destination and terms have been authorized.

## Corpus and identity

The source is `data/offline/<tractate>/<daf><amud>.json.gz`. Each page has parallel `langs.he.gemara` and target-language arrays and a `sources.gemara` attribution map. A stable verification ID is `Horayot/2a/gemara/0/fr`. Indices start at zero. Public source references generally start at one. The adapters preserve inline markup, inspect visibility metadata and quarantine the whole page-language pair when the arrays have different lengths. Equal lengths alone cannot establish semantic alignment.

The reader supplies English, Russian, Yiddish, French, Spanish and Korean. The cited English editions can include explanatory expansion. Russian and the four other machine-translated languages often have generic machine-translation attribution. The model named in project history is Claude Haiku. The exports do not establish that model for every segment. An explanatory gloss can be legitimate. Keep the Gemara's own claim distinct from an edition's interpretation. Rashi, Tosafot and other commentary are inventoried separately and can provide evidence in escalation. Their texts are outside the primary Gemara coverage denominator.

## Local workflow

```sh
V=tools/translation_verification
W=data/offline-work/translation-verifier
mkdir -p "$W"
python3 -m unittest discover -s "$V"
python3 "$V/inventory.py" --out "$W/inventory"
python3 "$V/verify.py" plan --tractate Horayot --language fr --daf 2a --output "$W/jobs.jsonl"
python3 "$V/verify.py" ingest "$W/responses.jsonl" --rejections "$W/rejected.jsonl"
python3 "$V/verify.py" audit --tractate Horayot --language fr --output "$W/audits.jsonl"
python3 "$V/verify.py" ingest "$W/audit-responses.jsonl"
python3 "$V/verify.py" patches --approved-only --tractate Horayot --output "$W/approved.jsonl"
python3 "$V/verify.py" report --tractate Horayot --output "$W/status.json"
```

Only the token inventory and chunk study require `tiktoken` with the public `o200k_base` vocabulary. These are reproducible tokenizer estimates. The review engine and its tests use the Python standard library. Omit location filters for the whole corpus. Use `--segment-ids` for one ID per line and `--max-jobs`, `--max-chars`, `--max-segments` and `--max-input-bytes` to bound execution. `plan --dry-run` leaves the database untouched. Use global `--db PATH` before the subcommand to create an independent secondary-verifier run.

Each Work verifier receives the job's prompt, glossary, owned segments and neighbors. The response envelope records the actual reviewer, model, effort, measured usage (or null) and the structured result. Collection checks assignment equality, duplicate IDs, exact excerpts, confidence range, categories and markup-preserving edits. A receipt replay is idempotent; conflicting responses are rejected. Auditors use a separate identity and see the original and proposed versions. Save receipts with the input Git revision, model and prompt hashes to reproduce a run. SQLite stores receipts and per-segment results. Back up the database between machines. `report` includes unresolved issues and current fingerprints. Proposed replacements can coexist with a request for deeper review. Only a separate audit may approve one.

## Parallel Work reviews

Generate one plan against the shared database, then run `python3 "$V/shard_jobs.py" "$W/jobs.jsonl" "$W/shards" --workers 2`. Give one file to each worker. The splitter assigns the longest jobs first using owned source and target character counts, keeps their context and IDs intact, and rejects overlapping ownership. Use a new destination for each run. After workers finish, use the existing `ingest` command for each receipt file. Replan against the same database after an interruption to pick up only unfinished segments.

## Incremental verification

Run `verify.py plan --changed-since <base-commit> --output changed.jsonl` after editing page files. The plan revisits affected segments and their changed neighbors. After a prompt or glossary edit run an unfiltered plan to invalidate old fingerprints. Deleting a translation removes it from current coverage. Retain prior receipts as history. The included GitHub Actions job runs the unit tests and offline dry run on pull requests touching the corpus or verifier. Semantic execution needs a separately configured runner and persistent database shared between runs.

## Optional external Batch jobs

```sh
python3 "$V/batch.py" export "$W/jobs.jsonl" "$W/batch" --model gpt-6.2-sol --effort medium
python3 "$V/batch_run.py" "$W/batch"
python3 "$V/batch.py" collect "$W/batch/batch-0001.output.jsonl" "$W/responses.jsonl" "$W/provider-errors.jsonl" --effort medium
```

The middle command is an offline dry run. Only an authorized operator may supply `--authorize-paid`, the OpenAI Python SDK and an environment-provided API key. Rerunning the submission command reconciles recorded batch IDs and downloads available results. It defaults to one active shard. A transport error with ambiguous creation requires reconciliation before resubmission. Collect successful results and re-plan pending segments to retry failures. Inspect error files from both the provider and local validation. No secret belongs in repository files. Check model availability on the account before submitting.

OpenAI documents a 24-hour Batch window and separate pricing for qualifying requests. Only a matching shared prefix may be eligible for cached-input pricing. Model, context tier, cache writes, cache hits and billable output including reasoning affect the invoice. Work subagents have separate accounting. No API-to-Work discount conversion is established. [Batch guide](https://developers.openai.com/api/docs/guides/batch) · [Prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching) · [API rates](https://developers.openai.com/api/docs/pricing)

## Release check

Retain an auditable proposal and its independent verdict. Compare current hashes before applying approved edits. For a changed reader page regenerate both saved layout modes, check the affected tractate with `node server/check-translated-layouts.cjs TRACTATE`, rebuild the offline inventory, and visually inspect the affected amud. Keep disputed or unvalidated edits out of release data. See [the layout workflow](../../layout.md).

## Benchmark and costs

The frozen dataset contains source references, content hashes and offset-based synthetic mutations. Build the blinded input with `benchmark.py --blind-output work/blind.jsonl`. Keep the gold recipes and originals away from workers. Use `benchmark.py --predictions work/model.jsonl` to score current checkpoints and `benchmark_rates.py` to compare models only on IDs reviewed by all configurations. A localized hit quotes the edited span. Exact restoration is a stricter lexical measure and can miss correct paraphrases. An untouched production translation can contain real errors. An untouched flag is neither automatically a false positive nor evidence of a correct repair.

Run `chunk_study.py --out work/chunks.json` for the five token budgets and `budget.py --out work/api-scenario.json` for the full-corpus request estimate. Token counts cover request text, output IDs and the shared prompt and schema; provider-specific wrappers and private reasoning can change billing. The 1,000-token setting reports oversized indivisible segments. A decode-light request can still have substantial output overhead when it must echo segment IDs. Cost comparisons assume zero cached inputs unless the provider reports a cache hit.

## Pilot reconstruction and staging

The corpus revision used for the initial benchmark and review is `fe568f97de77d71eb8e7b0ec29ea82a69dd75eae`. Use a checkout of that revision as `--root` when replaying the baseline. The verifier code can be invoked by absolute path from a newer checkout. Persist only reviewed responses. Reconstruct jobs with the exact original chunking and overlap before ingesting compressed archival receipts, using `gzip -dc file.jsonl.gz | python3 "$V/verify.py" --db "$W/replay.sqlite3" ingest -`. A changed source or neighboring segment will produce a different identity for the new review.

`apply_patches.py --tractate Horayot --out "$W/stage"` writes freshly approved edits to a new staging tree with per-file hashes and proposal IDs. Rejected, ambiguous, overlapping, or stale submissions are excluded or reported. Independent expert corrections are recorded with unique source and target excerpts, audit verdicts and reviewer identities. Compare the stage against the baseline and update both layout modes and the previous amud’s catchword references before integrating with the reader.


For audit batches, export audit jobs into a separate empty directory and collect them with the independent provider execution identity in `--reviewer`. Supply a separate SQLite database for each primary model configuration when comparing configurations. A normal incremental review intentionally reuses an existing validated result regardless of which model performed it. The CI workflow performs deterministic checks and emits a job count. The local persistent review store supplies the semantic receipts.

The [project report](results/REPORT.md) links the frozen experiments and release data. For an executable replay of experiment scores, use `summarize.py`, `benchmark_rates.py`, and `experiment_report.py`; `usage.py` also requires `tiktoken`. Regenerating the later holdout on the original corpus uses `holdout.py --root /path/to/baseline --out work/holdout_dataset.jsonl`. The approved corpus commit and follow-up commit record original text history. `ledger.py` imports an applied ledger only when the integrated gzip bytes agree with its hashes.

### Continuing local Work reviews

From the repository root on branch `translation-verification`, run
`python3 -u tools/translation_verification/continuous.py --workers 10 --first-tractate Horayot`.
A detached terminal can keep the process running between chat sessions. It uses
the local Codex ChatGPT login. Each accepted job commits to the same SQLite
database used by `verify.py`. Restarting the command reuses those checkpoints.
Each tractate and language goes through primary review and then separate
correction audit sessions. These are diagnostic model assessments. The runner
does not apply edits or grant publication approval.

The active detached session is named `corpus` on tmux socket `vilna-verification`.
Its progress log is `data/offline-work/translation-verifier/continuous/runner.log`.
The `rejected` directory beside that log records jobs requiring intervention
after three invalid replies. Correct the underlying issue and remove the
individual rejection marker before rerunning its assignment.
