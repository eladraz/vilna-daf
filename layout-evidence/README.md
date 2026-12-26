# Vilna layout verification

Open [Berachot 2a](../index.html?tractate=Berachot&page=2&side=a) or [Korean classic](../index.html?tractate=Berachot&page=2&side=a&comm=classic&textlang=ko) with the site running. Steinsaltz is off by default. Choose שטיינזלץ on [desktop](Berachot/settings-desktop.png) or toggle פירוש שטיינזלץ in the mobile [Aa menu](Berachot/settings-mobile-aa.png). The three-dot button opens [general settings](Berachot/settings-mobile-general.png). The Steinsaltz font selector defaults to Frank-Rühl. It sits below the desktop commentary choices and in [גופן וגדלים](Berachot/settings-mobile-fonts.png) on mobile. Rashi script passed the same layout checks on all 4,544 eligible amudim across 6,457 sheets. A sheet turn keeps the same amud. In Hebrew study, the folio and marginal references start on the left for side a and on the right for side b. The entire layout mirrors on each continuation sheet. Tosafot begins directly below Rashi with a short divider, including within a narrow side column when the Gemara continues beside it. The centered header names the chapter and tractate. Gemara starts directly under the opening commentary without a separate label. Each edition recomputes line breaks from the current source and measured font metrics.

| Berachot | First sheet | Second sheet | Print |
|---|---|---|---|
| 2a Hebrew study | [View](Berachot/2a.study.1.png) | Single sheet | [PDF](Berachot/2a.study.pdf) |
| 7b Hebrew study | [View](Berachot/7b.study.1.png) | [View](Berachot/7b.study.2.png) | [PDF](Berachot/7b.study.pdf) |
| 2a Korean | [Before](before/2a.ko.1.png) → [After](after/2a.ko.1.png) | [Before](before/2a.ko.2.png) → [After](after/2a.ko.2.png) | [PDF](after/2a.ko.pdf) |

The study edition now uses the classic 800 px sheet width. Gemara uses FrankRuhl at weight 650. Rashi and Tosafot use RashiScript at 750. Each opening quotation switches to FrankRuhl at 900, with a larger first word. At a chapter start on the first segment, the opening Gemara word sits in a centered frame. Full lines justify to both edges of their current column. The final line of each source stays right-aligned. Steinsaltz retains square Hebrew for readability. Line pitch, word spacing and column gaps are tighter. The revision reduced Berachot from 273 sheets to 231, keeping the same text and citations.

The [Hebrew comparison](Berachot/hebrew.json) matched all 125 original Berachot pages byte for byte in Chrome with the comparison frame, 800 px sheets and preloaded fonts. An initial unpinned navigation run produced 10 differences. Running two identical original readers reproduced variability on 8 of 24 pages. The ordinary reader also matched both original controls on fresh loads at 1280 × 1500, including [2a before](before/2a.he.1.png) and [after](after/2a.he.1.png), [7b before](before/7b.he.1.png) and [after](after/7b.he.1.png). The original 2a control has one crossing of selection rectangles that remains unchanged.

Hebrew study rendered 124 amudim on 231 sheets with 313,873 body tokens and 6,045 references. All four streams exist on 112 amudim. Twelve have no Tosafot. [34b](../index.html?tractate=Berachot&page=34&side=b) has no available Steinsaltz and displays the regular Hebrew edition.

All [750 translated views](Berachot/translations.json) passed in the reader. Chrome rendered 1,768 sheets and checked word offsets, cross-column collisions, page bounds and reference targets. The 36,678 notes include 90 entries without a visible anchor (15 per language). All 36,588 emitted keys had a target.

| Language | Amudim | Sheets |
|---|---:|---:|
| English | 125 | 403 |
| Spanish | 125 | 259 |
| French | 125 | 265 |
| Korean | 125 | 309 |
| Russian | 125 | 276 |
| Yiddish | 125 | 256 |

The [first pass](Berachot/narrow-lines.json) found nine long words in seven views below 92% horizontal scale. Allowing the two commentary columns to take different widths brought all seven views above 99%. The minimum across all final Berachot views was 93.9% on Korean 35a.

## Repository coverage

The comparison baseline is `76e2a845d1b4d1a4eef2f5e3213704ab59b85cca`. The [inventory](summary.json) covers 37 tractates and 5,375 amudim. The [compressed manifest](coverage.json.gz) is keyed by tractate, amud and language. The original Hebrew options are unpointed Aramaic, vocalized Aramaic, Wikisource and English. The new study setting is off by default. The `all` license setting uses visible editions and the `pd` setting keeps the restricted-source fallback. See [source rights](../LICENSE.md).

* Hebrew study passed full Chrome DOM checks on 4,544 amudim, 6,323 sheets and 9,581,073 body tokens. Of those amudim 4,104 have all four streams and 440 have optional commentary gaps. Steinsaltz is unavailable on 830 additional amudim. Nazir 33b lacks both required streams. The tests compared token text, segment, child, offset, ordered carries, stream hashes, adjacent catchwords, note IDs, printed margins, folios, justification at both column edges and bounding rectangles. Of 118,725 citations, 71 have no matching visible segment. They retain the original reference without a fabricated jump target.
* Measured pagination and hydration passed for 32,244 translated classic layers, 74,354 body sheets, 70,688,073 body tokens and 185,265 catchword tokens. Each of the six languages has 5,374 eligible amudim. Nazir 33b is a continuation without independent Gemara. Across languages 3,597 of 830,814 notes lack a matching Gemara segment. The existing fallback retains their text without an inline key. The full sweep validated source hashes, rendered text runs, cursors, child identities, catchwords and computed line boxes. Full reader DOM checks covered Berachot and [one stress case per tractate](rendered-samples.json), 100 sheets in that sample. One sampled French line on Gittin 65a with many keys used 90.84% horizontal scale.
* Combined and automatic layout selection remain available. The existing `vilna-ref1` packs stay intact. The repository checker verified 64,488 classic and combined VLP layers. Runtime composition uses the decoded classic layer. It creates no new stored plan or pack format. The Hebrew study plan is transient. Source and markup changes trigger fresh composition on load.
* [Reference metrics](after/metrics.json) include the twelve translated Berachot cases and both Sanhedrin examples. The study solver chooses its own cuts. Sanhedrin [45a](after/45a.study.pdf) and [66b](after/66b.study.1.png) each fit on one sheet. The browser tests checked switching, reloads, clickable references, missing and restricted sources, and an offline Berachot download followed by disconnection and reload in [Hebrew study](after/hebrew-study-offline.png) and [Korean](after/translation-layout-offline.png).

These are automated source and layout checks with selected visual and print inspections. They do not establish editorial accuracy, uniform rendering across browsers, or the legibility of every printed line. Korean retains whole words, including mixed-script words.

## Reproduce

Use Node, Python with Playwright, and Google Chrome. From the repository root use a fresh output directory each time code, fonts or source data change. Translation checkpoints resume a run on the same inputs.

```sh
out=$(mktemp -d)
node server/check-translated-layouts.cjs
node server/check-translation-invalid.cjs
python3 server/build-offline-inventory.py --check
python3 server/check-study-settings.py
python3 server/check-berachot.py "$out/Berachot"
python3 server/proof-layouts.py "$out/after" --compare layout-evidence/before --offline
python3 server/verify-translation-fit.py "$out/translations" --samples
python3 server/check-rendered-translations.py "$out/translations/Berachot.jsonl" "$out/Berachot/translations.json"
python3 server/check-study-dom.py "$out/study"
python3 server/check-study-dom.py "$out/study-rashi" --steinsaltz-font rashi
python3 server/summarize-layouts.py "$out/translations" "$out/study" "$out"
```
