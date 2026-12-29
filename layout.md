# Typesetting a translated Vilna daf

Use this guide to diagnose or change the layout of a translated amud (one side of a daf). The approved Hebrew page is the visual reference. Open the same Hebrew amud beside the translation. At reading size, compare the shape of the central Gemara, the density of its two commentaries, and the space left for notes. A translation can take several sheets and still look like the same edition. Preserve the Hebrew rendering, the complete translated text, and the reader’s ability to select a passage and follow its references.

## Start with one reproducible page

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1`. French Berachot 7b is a good first case. Sheet 1 tests whether the Gemara widens below a finished commentary. Sheet 2 tests justification, the space between lines, and whether the final notes fit. Open the Hebrew and French views at the same viewport, zoom, and toolbar state. [French 7b locally](http://127.0.0.1:8000/index.html?tractate=Berachot&page=7&side=b&textlang=fr&comm=classic) · [Hebrew 7b locally](http://127.0.0.1:8000/index.html?tractate=Berachot&page=7&side=b&textlang=he)

Record the commit, amud, language, commentary mode, browser, viewport, device pixel ratio, zoom, and affected sheet. Wait for `[data-vilna-ready="1"]` in the reader before inspecting it. Then run this in the browser console.

```js
await document.fonts.ready
const report = window.__vilna.getDiagnostics()
console.log(report.ready, report.policy, report.reason, report.layerBuild)
console.log(report.linking, report.apparatusChecks)
console.table([...document.querySelectorAll('#daf-content > .page-sheet')].map((sheet, i) => ({
  sheet: i + 1,
  translatedTextSheet: sheet.matches('.tsheet'),
  notesOnly: sheet.matches('.apparatus-cont'),
  openingWords: sheet.querySelectorAll('.comment-entry-word').length
})))
```

For a saved translation, look for `strict-vilna` and `translation-layout`. The strict `report.regions` describes the **first** sheet. For a defect on a later sheet, inspect that sheet’s DOM directly. The “2/2” label counts main sheets, so a notes-only sheet can still follow it. Count all `.page-sheet` elements and print the amud when investigating overflow. To compare the same words with browser-computed geometry, force adaptive mode. [Adaptive French 7b locally](http://127.0.0.1:8000/index.html?tractate=Berachot&page=7&side=b&textlang=fr&policy=adaptive)

## Find the text and the layout that drew it

| Question | Where to look |
| --- | --- |
| Which text and notes belong here? | The offline amud contains translated segments, Hebrew print streams, source eligibility and attribution. [Berachot 7b text](data/offline/Berachot/7b.json.gz) |
| What defines the Hebrew outline and faces? | The layout index selects the edition. Its profile describes the faces, and the base amud file contains the Hebrew layout. [Index](data/vilna-layout/index.json) · [Edition](data/vilna-layout/vilna-ref1/profile.json) · [Hebrew 7b](data/vilna-layout/vilna-ref1/Berachot/7b.json.gz) |
| Which translated arrangement was requested? | `comm=classic` selects separate Rashi and Tosafot positions. `comm=combined` selects a shared commentary flow that can occupy both sides. Keep section headings and dividers at real transitions. [Both French layouts](data/vilna-layout/vilna-ref1/Berachot/7b.fr.vlp) |
| Why did the browser lay it out differently? | `loadLayoutPage` resolves `auto` from the classic layout’s `build.auto`. Older downloads can supply these modes in separate JSON files. A missing forced layer can lead to adaptive layout. `policy=adaptive` exercises that path directly. `license=pd` bypasses saved translated layers. Adaptive layout can still use downloaded offline text. [Renderer](vilna-daf.js) |

Both commentary modes now have saved layouts for every amud with a published Gemara translation in the offline corpus. English and Russian each cover 5,374 amudim. Yiddish, French, Spanish, and Korean each cover 4,789. That gives 59,808 saved layouts across the six languages. Berachot remains the reviewed reference for spacing and typography. Shekalim uses a full-width frame for translations, with Korban HaEdah and Penei Moshe in the commentary positions.

The offline source store and the Hebrew base layout each use a separate `<amud>.json.gz` file. Decompressing one returns the original JSON bytes, including Hebrew text, source attribution and page geometry. Run `python3 server/compress-amud-data.py --help` for the publishing utility. The index and profile remain readable as plain JSON.

Each translated amud and language has one gzip-compressed `.vlp` file with the classic and combined layouts in that order. The edition profile advertises `vlp1`. In packed regions, `$LC` stores the original y, left and right coordinates in three arrays and the lines’ runs in a fourth. A single-source run records its face, stream, start relative to the previous end in that stream, and token count. The previous end starts at zero for each region. A one-element operation wraps the original runs for more complex lines. Text, attribution and source hashes resolve through the same hydration path as before. The reader decodes a single amud at a time.

To publish regenerated geometry, put the classic `<amud>.<lang>.json` and combined `<amud>.<lang>.cm.json` in a temporary directory. Run `python3 server/pack-translated-layouts.py <directory>`. The packer checks the saved pair against both inputs before removing the temporary JSON copies. Replace the corresponding edition `.vlp` with the reviewed pair, then rebuild the offline inventory. [Packer](server/pack-translated-layouts.py)

To check a tractate after a translation edit, run `node server/check-translated-layouts.cjs "Bava Batra"` from the repository root. Omit the tractate to check the whole corpus. The checker compares each saved stream with its published source and checks for gaps and duplicate token ranges across sheets. Also check for **newly translated commentary**. An older layer can still match the hash of its Hebrew fallback after a translation becomes available. Open the combined arrangement and confirm the commentary itself reads in the selected language.

After a text correction, extract the text the saved layouts were built from (`git archive <revision> data/offline | tar x -C <directory>`). [The remapper](server/remap-translated-layouts.cjs) moves every saved token range to the same words in the current text and refreshes the hashes. Run it with `--check` first, while the layouts still match the old text. Then measure the combined pages in a browser. Where a paragraph has outgrown its lines, [the rebalancer](server/rebalance-translated-layouts.cjs) rebreaks the amud, starting from the remapped files. Running it twice on the same file shrinks the type twice.

**Protect the words when changing the geometry.** Saved runs refer to half-open token ranges `[start, end)` in named streams. Hydration checks the source, token count, and FNV-1a 64-bit hash of the token text joined by single spaces. Streams can refer to a neighboring amud. Keep the source stream, parent segment, and child comment together when rebreaking lines. Compare the ordered words per stream, segment links, and note targets before and after. Matching word counts alone can hide a duplicated word and a missing one. For an approved text correction, remap affected ranges and hashes against the corrected text, then compare the column outlines with their approved versions. Rebuilding 98 corrected Berachot layers with a newer renderer previously narrowed both commentary columns.

## Set the type before adjusting the space

| Language | Approved treatment for translations |
| --- | --- |
| Yiddish | Use the square Frank Ruhl Libre face for Gemara, Rashi, and Tosafot. Follow the edition’s square-text weight for Gemara, preserve RTL order, and keep letter tracking at zero. |
| English, French, Spanish | Use the bundled Frank Ruhl Libre Latin face with the edition’s fallback for uncovered characters. Gemara weight is 500. Check accented words, transliterations, and French guillemets. |
| Russian | Use the bundled Noto Serif Cyrillic face (`VilnaCyrFrank`). Weight 500 gave the Gemara a density closer to Hebrew on 7b. Inspect long words in the narrowest column. |
| Korean | Use bundled Noto Serif KR (`VilnaKR`), weight 600 for Gemara. Modest spacing between Hangul syllables can share the adjustment that would otherwise fall on a few word spaces. |

Use the same font at the same weight for measuring and drawing. The renderer loads the active language’s regular face, Gemara weight, and bold opener before fitting. Font substitution changes word widths and the clearance above and below a line. Include actual accent marks and mixed-script words when comparing renders. [Font declarations](css/daf.css) · [Bundled subsets](fonts/SUBSETS.md)

**Run Rashi and Tosafot continuously.** Separate successive comments with a space and bold the first word of each source entry. A sentence continuing onto the next line, column, or sheet stays in the same entry. For French `« Qui …`, bold **Qui** and leave the standalone guillemet at its ordinary weight. Preserve real combined-section headings and Gemara paragraph boundaries. In the saved renderer, derive starts from stream, segment, and child-comment identity. In the adaptive renderer, `runInCommentary` removes presentation breaks within the commentary. Measure the opener at weight 700 and retain its comment and reference links. [French 11b commentary detail](docs/previews/berachot-11b-french-commentary.png)

**Justify all three columns.** A multiword interior line of Gemara, Rashi, or Tosafot should meet both edges with even word spacing. An actual paragraph ending can finish naturally. A sheet or column break in the middle of a sentence still calls for justification. Start by choosing better word breaks across neighboring lines. Then fit the remaining difference with word spacing, script-appropriate tracking, and limited horizontal scaling. Stretching three words across a wide line produces the conspicuous holes seen in early Russian renders. [Russian 7b reference](docs/previews/berachot-7b-russian.png)

In the strict renderer, `repackTranslatedRegion` chooses breaks for eligible single-face runs in the saved slots. `fitStrictLines` fits the rendered lines to those slots. For a suspect line, select the contents of its `.vr` runs with a DOM `Range` and compare the outermost text edges with the slot’s `x0` and `x1`. Convert layout points to screen pixels using the sheet’s `--pt` and its displayed scale. The width of the positioned `.vl` wrapper reports the allocated width even when the words inside leave a gap. Check both edge coverage and the widest spaces at phone reading size.

## Widen the Gemara as commentary ends

The *shoulder* is the step where the Gemara gains width below a neighboring commentary. The left and right shoulders can occur on different lines. A short Rashi should release its side even while a long Tosafot continues. Determine the physical side from the actual column edges for that amud and language.

1. Repack commentary first. Find the last occupied line on each side. Empty saved slots can extend well below the final word.
2. On the first Gemara baseline that clears the commentary, extend into the released space. Measure the ascent and descent of text at its rendered size. A baseline alone misses tall glyphs, fallback faces, and rounding.
3. Use the next persistent wide edge from the saved layout when available. If the sheet ends before it shows that wide band, use the adjacent commentary’s outer edge **at that height**. Follow any inset for Torah Or. Keep the gutter, margin notes, marks, and ornaments clear.
4. Rebreak Gemara in the new widths. If extra leading reserved for the old shoulder now leaves a horizontal stripe in continuous text, recover the ordinary local baseline spacing and ease the adjustment through the same-width lines. Keep real paragraph and section breaks.

On French 7b sheet 1, opening the right shoulder let the first eligible line carry 22 words instead of 17. On sheet 2, the old shoulder left almost a double line of vertical space after the commentary moved. These are distinct defects: fixing the right edge alone leaves the stripe. The implementation is in `openTranslatedShoulders` and `translatedLineBounds`. [Sheet 1 reference](docs/previews/berachot-7b-french-sheet-1.png) · [Sheet 2 reference](docs/previews/berachot-7b-french.png)

## Fit marginal notes and print the whole amud

Count main-text sheets and notes-only continuations separately. For a handful of notes on an extra sheet, first locate the Gemara segment each belongs to. Start in its home margin, then try the available opposite margin and the space below the core text. Measure the lower columns independently on **each** sheet. A long commentary on one side can coexist with room for notes on the other. Respect the page frame, headings, ornaments, and catchword at the foot. Carry the remainder forward in order. A continuation is appropriate when the remaining material genuinely needs it.

Preserve the note’s target ID on its first piece and retain the words and order of any split pieces. Compare ordered note text, unique target IDs, and inline references. Check the reported `apparatusChecks` counts for unplaced or duplicated content, off-sheet text, overlap, and ornament crossings. French 7b formerly produced a third page for five Ein Mishpat notes. All five fit on the two main sheets at the existing note size. [Placement and diagnostics](vilna-daf.js)

Use the reader’s Print action or save a browser PDF with CSS page size enabled. Inspect the first and last sheet and compare PDF page count with the reader. Printing fits the ink on **each** sheet to the printable area, then restores the reader’s zoom and sheet order. [Reader and print implementation](index.html)

## Check the page in the reader

On a phone, begin with the toolbar hidden. Pinch to zoom, pan to the opposite margin, and select text across two words. The dot belongs to the viewport. It starts at the upper left on a fresh install, can be dragged and released at a new position, and a tap on it should open only the top toolbar. Swipe the toolbar upward to return to reading. Test that tapping the dot over the daf selector never opens the operating system’s list of amudim. Language should be the first choice under **Aa**. On desktop, use the visible controls and compare the page at the same reading scale. [Mobile navigation](js/mobile-navigation.js) · [Reader controls](index.html)

Also open the installed web app and try the same amud from a downloaded tractate while offline. Installation gives the reader its standalone window. The tractate download supplies its text and saved layouts. On reconnect, the service worker can update the shared app. A changed tractate revision makes the worker try the network for current assets while keeping the older pack available offline. Use the download update action to replace the pack, disconnect, and reopen the amud to verify the new layout persisted. [Install manifest](manifest.webmanifest) · [Service worker](offline-worker.js) · [Download controls](js/offline-controls.js)

## Regression cases and handoff

These are observations at `f2d982a3`. Use them to reproduce defects and explain any future change in pagination.

| Berachot fixture | What to verify |
| --- | --- |
| Hebrew 7b and 11b | Capture before and after in the same browser with the same fonts, viewport, and zoom. The reference images matched pixel for pixel in the commentary and pagination review. |
| French 7b, classic | Two reader sheets and two PDF pages. Check both shoulders, the five Ein Mishpat notes, and all 36 note targets. |
| French and Korean 11b | Two sheets in classic and three in combined. Check all 24 Rashi and four Tosafot openers against the source, including the first words on later sheets. Exercise adaptive mode for the same run-in behavior. |
| French 19b and 42b, classic | Both legitimately need three sheets for core text. In the full 125-amud French classic pass, 123 fit on two sheets. Reclaiming space removed 29 notes-only third sheets while preserving ordered content. |
| Russian 7b, Yiddish 7b, English 14a combined, Spanish 2a | Inspect Cyrillic word gaps, RTL square commentary, combined-source boundaries, and Latin line fitting respectively. In Russian classic 7b, all three sheets carry core text. |

For a change outside Berachot, try French Arachin 10a in classic, Korean Arachin 10a in combined, Yiddish Shekalim 2a in classic, and Russian Bava Batra 50a in classic. Each produced two reader sheets and two PDF pages in the mobile Chromium check. Bava Batra exercises the Rashbam print source, and Shekalim exercises the full-width frame with its own commentary names.

For a renderer change, reproduce the reported case first. In the project’s review workflow, Astra identifies the affected paths and reference cases, Sol implements and compares candidate renders, and Astra reviews the result against Hebrew and the source text. Share before/after crops of the **same sheet at the same scale**, the ordered-content comparison, and reader/PDF sheet counts. Check phone, tablet, and desktop sizes. Record the engine and viewport when using emulation so another reviewer can repeat the comparison.

For a preview on `vilna-layout`, check `git diff --check` and run `node --check vilna-daf.js` for renderer edits. When layout data changes, stage the intended data blobs **before** running `python3 server/build-offline-inventory.py`. The generator reads staged data and working-tree shell assets. Run it again with `--check` and include the generated inventory and revision when they change. A standalone Markdown edit has no effect on the offline revision. Share a preview URL with the commit, language, commentary mode, and amud pinned so the reviewer opens the exact render. [Inventory builder](server/build-offline-inventory.py) · [Reviewed French 7b preview](https://raw.githack.com/eladraz/vilna-daf/f2d982a3526a7ea5755a176e05f3909f95de3fd0/index.html?tractate=Berachot&page=7&side=b&textlang=fr&comm=classic)
