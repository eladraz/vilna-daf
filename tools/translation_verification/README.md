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

## Incremental verification

Run `verify.py plan --changed-since <base-commit> --output changed.jsonl` after editing page files. The plan revisits affected segments and their changed neighbors. After a prompt or glossary edit run an unfiltered plan to invalidate old fingerprints. Deleting a translation removes it from current coverage. Retain prior receipts as history. A CI job can run the unit tests and offline dry run on pull requests touching the corpus or verifier. Semantic execution needs a separately configured runner and persistent database shared between runs.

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
