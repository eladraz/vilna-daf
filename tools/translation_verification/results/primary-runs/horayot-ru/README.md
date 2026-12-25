# Parallel review of Russian Horayot

Two GPT-6.2 Sol High workers reviewed all 451 segments in 48 disjoint jobs. A fresh plan reused all 451 reviews with zero pending jobs.

Primary wall time was 10.72 minutes. The sum of the worker intervals was 20.08 minutes, giving an estimated 1.87× speedup and 42.1 segments per minute. A separate serial control was not run. These measurements exclude the independent audit and reader publication.

The reviewers recorded 374 findings in 286 segments. Independent auditors assessed 278 patchable segment proposals, approving 216, rejecting 62, and marking 0 uncertain. An approved proposal can cover more than one finding. The [approved patch file](approved.jsonl.gz) preserves the replacements and their hashes for integration. The reader corpus was not edited in this throughput run.

The previously established qualification gate still applies. The additional 451 segments are diagnostic pilot coverage. Work billing and reasoning token usage are unavailable. No separately billed API jobs ran.

Reproduce the SQLite checkpoint against source revision `03f9e9d29` by planning Russian Horayot with the default job settings, ingesting the decompressed primary receipts, planning audits with the same filters, and ingesting the decompressed audit receipts.
