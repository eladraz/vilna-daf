# Gemara translation verification

The first release candidate covers French Horayot. The primary pass reviewed every French segment on the baseline revision. Independent checks found translation errors that survived that pass. The branch contains reviewed local corrections. The remaining tractates still need semantic verification.

A subsequent two-worker run also completed all 451 Russian Horayot segments. Across the French and Russian pilots, 902 of 459,773 eligible translations have received a primary semantic review, leaving 458,871. The later run measured primary throughput and independently audited proposed changes. [Russian parallel run](primary-runs/horayot-ru/README.md)

## Corpus

The baseline is `fe568f97de77d71eb8e7b0ec29ea82a69dd75eae`. The reader contains 5,375 amud files spanning 2,696 distinct tractate–daf pairs and 81,812 source segments. The 37 tractates include Shekalim from the Jerusalem Talmud in the printed Bavli sequence. The six languages yield 490,872 comparison slots. The adapter found 460,924 nonempty targets. It admitted 459,773 pairs to semantic review and quarantined 1,243 English slots on length-mismatched pages, including 92 slots with a missing target. Another 29,856 slots lack translations in the four less-complete languages. The [per-amud manifest](manifest.jsonl.gz) contains hashes, provenance and nonempty commentary counts. The [inventory](inventory.json) covers all languages and tractates.

| Language | Nonempty targets | Eligible | Missing targets | Source + translation tokens on eligible pairs |
|---|---:|---:|---:|---:|
| English | 81,720 | 80,569 | 92 | 18,845,028 |
| Russian | 81,812 | 81,812 | 0 | 9,527,028 |
| Yiddish | 74,348 | 74,348 | 7,464 | 9,219,415 |
| French | 74,348 | 74,348 | 7,464 | 8,470,519 |
| Spanish | 74,348 | 74,348 | 7,464 | 8,062,802 |
| Korean | 74,348 | 74,348 | 7,464 | 9,095,496 |

The English page metadata identify 5,119 Davidson pages, 213 Davidson pages with machine-translated gaps and 42 Guggenheimer pages. The other languages generally name a machine translation from Hebrew/Aramaic assisted by English. Nazir 33b has a page file with no Gemara segments, which accounts for 5,375 files and 5,374 English attribution entries. No per-segment metadata establish which Haiku release produced a given reading. English explanatory additions can be part of the published edition. Nonempty English Rashi and Tosafot appear on 3,735 and 3,619 amudim respectively. Availability and language differ by block. The repository also supplies Rabbeinu Chananel and other commentary. The primary audit denominator counts Gemara only.

The scanner flagged 136,989 slots. Leading signals include source/target markup differences, numerals in an explanatory translation, missing arrays, discrepancies in reused text and extreme length ratios. The [priority queue](queue.jsonl.gz) retains IDs and individual flags. Known differences between editions can explain many flags. Positional array equality cannot establish that every paragraph aligns semantically.

## French Horayot

The diagnostic primary run used GPT-6 Luna Medium and inspected all 451 French segments. Its 47 findings affected 44 segments. Of the 37 segment-level proposals that passed mechanical patch checks, an independent GPT-6.2 Sol High auditor approved 17 and rejected 20. For example, in 11b the primary worker correctly recognized that יורה means a cauldron but proposed an ungrammatical quantity construction. The audited rejection retains the suggested repair for another review. Coverage across all eligible baseline translations is 451 / 459,773 (0.0981%). The [coverage CSV](coverage.csv) includes every tractate–language pair.

A second Sol High reader independently inspected all 21 French segments on Horayot 10a, a page selected because of the prince's offering. It found concrete problems in 11 segments, including ten primary passes. On three separately hash-selected segments outside 10a the expert and the primary agreed on one issue and one pass. The expert found another error in a primary pass. The targeted page and three draws cannot support a corpus-wide estimate of residual error. These are independently collected model judgments. No human adjudication occurred. [Independent sample](independent-sample.json)

An independent correction auditor approved 16 expert span proposals. One overlapped an already approved primary edit on 10a, where the shorter correction was retained. The integrated changes cover 29 distinct French segments on 13 amudim. They include the scope of the negative inference on 10a, the High Priest's position on 12a, and priority between the goat and bull offerings on 13a. At that revision, all other language arrays, original Hebrew text, attribution and commentary compared equal before and after these edits. Twenty French layout packs were regenerated for the affected amudim and neighboring catchwords. The tractate checker passed all 300 saved layouts. Local Chromium loaded 40 affected layout modes with zero reported overlaps or missing apparatus targets. [Application ledger](applied-ledger.json) · [Affected segments](application.json)

### Follow-up review

A fresh Terra Medium worker rechecked the 70 invalidated source–target pairs and neighbors after the first corrections. It reported 19 findings. A final Sol High quality auditor independently proposed seven additional findings. Separate Sol High audits approved seven of Terra’s 13 patchable segment proposals and four of the final auditor’s six proposals. Two proposed edits addressed the same French offering rule on 9a. We retained *agnelle ou chèvre* (ewe lamb or she-goat), the more precise independently approved wording. A disputed suggestion on 10a was rejected after comparing the preceding Mishnah and Rashi’s explicit distinction between the date of the sin and loss of office. The second commit changed ten segments, bringing the two-commit total to **35 distinct French segments**. All 300 Horayot layouts passed again and Chromium rendered all 24 regenerated classic/combined views. [Follow-up receipts and applied edits](followup)

A third review checked the 24 invalidated segments and their context. An independent auditor approved nine proposals and found one French ellipsis defensible. Those nine changes brought the total to 40 distinct segments. Another independent review of all 20 newly invalidated segments found no substantive error introduced by the nine edits. It identified additional pre-existing problems in three neighboring segments. These follow-up observations are counted separately from the original 451-segment pilot. [Third-stage application](followup/final/application.json)

The three neighboring proposals were independently approved and applied. The final eight invalidated segments all passed the next review. In total, **43 distinct French Horayot segments changed** from the compressed baseline. The final revision has current primary receipts for all 451 French segments, and a repeated plan finds zero pending jobs. Some existing readings still carry unresolved or rejected proposals; a completed review is not a claim that the translation is error-free. [Current review counts](followup/current-review.json) · [Open findings](followup/open-issues.jsonl.gz) · [Latest applied edits](followup/neighbors/application.json)

## Qualification

The original frozen suite contains 600 cases, 100 per language, sampled across 14 tractates. It has 300 injected edits in ten categories and 300 unchanged production candidates. The latter can have genuine errors, so a flag on an unchanged row does not establish a false positive. The suite overrepresents Arachin (301 cases). Three further French mutations alter discourse connectives or produce malformed syntax (*de moins*, *certains deux*), so even an anchored detection is an imperfect semantic signal. A second bank has 642 disjoint cases covering all 37 tractates. A separate French challenge set exercises sentence deletion, attribution, question versus conclusion, unsupported explanations, office substitution and legal reversals. [Frozen recipes](../benchmark_dataset.jsonl) · [Stratified bank](../holdout_dataset.jsonl) · [Additional challenges](../supplement.jsonl)

A localized hit requires a source quotation and a unique candidate span that overlaps the controlled edit. Its overlap alone cannot prove the explanation or repair is correct. Exact restoration is a conservative text-match measure that can miss accurate paraphrases. The 60 critical challenges in the original suite are interventions in negation or legal status. Five French edits delete *ne* while retaining *pas*, leaving the negation intact. The comparison includes sensitivity results excluding these cases. Genuine precision, false-positive rate and semantic correction accuracy require adjudicated labels. The model predictions and corrected-text hashes remain available for rescoring.

On the full original benchmark Sol High located 250 of 300 injected edits (83.3%) and 57 of 60 critical edits (95.0%). Sol Medium located 221 and 55 respectively, and Terra Medium located 179 and 53. Each fell below the requested 95% overall or 98% critical recall thresholds. The [per-model comparison](comparison.json) includes exact repairs, anchored findings and language/category breakdowns. The [paired comparison](paired.json) evaluates ensembles on common IDs. Full-corpus semantic rollout is withheld pending qualification.

| Work verifier | Located / 300 | Critical located / 60 | Exact text restored / 300 | Untouched flagged / 300 |
|---|---:|---:|---:|---:|
| luna-low | 118 | 34 | 49 | 43 |
| luna-medium | 121 | 35 | 47 | 50 |
| luna-high | 82 | 21 | 42 | 22 |
| terra-medium | 179 | 53 | 84 | 58 |
| sol-medium | 221 | 55 | 80 | 138 |
| sol-high | 250 | 57 | 109 | 132 |

The revised Terra prompt was tested blind against its original configuration on the same 60 held-out cases from the first suite. It located 16 of 28 injected changes, compared with 17 originally. Both located two of three critical interventions. It located eight of nine edits in the separate, deliberately difficult French challenges. The retry offers no basis to promote Terra to full-corpus verification. [Paired retry](paired.json) · [French challenge results](supplement-scores.json)

Revised Sol High located **213/214** controlled changes and **66/67** critical changes in the 642-case tractate-stratified bank. The bank contains 428 unadjudicated originals, 87 named-attribution edits, 67 legal-status edits and 60 number edits. It spans 627 source coordinates, including 15 reused across languages. Its rates exceeded the numerical engineering targets for these intervention types. Scope, condition, omitted clauses, rejected arguments and interpretive paraphrase still need the broader challenge. [Holdout scores](holdout-score.json)

A fresh Sol High worker then used the same revised prompt on **all 600 cases of the broader suite**. It located 204/300 overall and 56/60 critical interventions, both below target. The easier intervention mix in the stratified bank accounts for an important part of the apparent improvement. Neither prompt qualifies a primary system across the requested error types. Even if another model independently flags a passage, exact anchors and a separate correction audit remain necessary. [Broad rerun](broad-v2-scores.json)

## Cost and deployment

Tokenization with `o200k_base` counted 63,220,288 tokens in the eligible source and translation strings. With page/language boundaries, 12 owned segments maximum, neighboring context, prompt, schema and coordinates, the export simulation used 52,184 requests and approximately 148,069,923 input tokens. Replies containing only the required IDs and empty findings still require approximately 9,944,603 output tokens. On the documented short-context GPT-6.2 Sol Batch rates of $1 / $5 per million input / output tokens, that scenario costs **$197.79** before findings, reasoning, retries or expert review, assuming zero cache hits. This is a planning scenario. Work billing and model-native usage counters were unavailable. No separately billed requests were submitted and no Gemini run was authorized. [Scenario by language](api-scenario.json) · [OpenAI pricing](https://developers.openai.com/api/docs/pricing) · [Batch terms](https://developers.openai.com/api/docs/guides/batch)

For the same 600 benchmark records, the five simulated token budgets yielded 600, 68, 30, 15 and 9 requests. At 1,000 tokens, 308 singletons exceeded the budget while retaining their context. At 4,000 and 32,000 tokens the corresponding input estimates were 243,693 and 198,912. Only the common instruction prefix could plausibly benefit from prompt caching. Differences in these counts alone cannot establish how chunk size affects recall. [Packing measurements](chunks.json)

Five fresh Luna Medium workers also reviewed the same 36 French cases (17 injected) using the five context budgets. Located edits were 12, 10, 8, 9 and 11 respectively. The last two settings produced byte-identical input packs, yet differed by two detections; this directly measures run variation. Work agents persisted between request groups within each configuration. This small experiment cannot establish an optimal context length. [Matched outcomes](chunk-performance.json)

Use the [runbook](../README.md) to replay baseline receipts, plan changed segments, collect audits and stage further edits. Keep unconfirmed readings in the [human review queue](human-review.jsonl.gz). No merge, push or website deployment is part of this local run.
