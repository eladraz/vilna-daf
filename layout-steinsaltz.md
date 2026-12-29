# Typesetting a Hebrew daf with Steinsaltz

The Hebrew study edition fits four text streams around a central Gemara. Rashi and Tosafot share the binding side. Steinsaltz runs along the outside, beside a separate margin for references. An **amud** is one side of a daf. A **sheet** is one screen or print page used to display that amud. Turning a sheet can change the binding side without changing the amud.

Start with the [Berachot 2a print proof](layout-evidence/Berachot/2a.study.pdf) for the chapter opening. Compare [7b, sheet 1](layout-evidence/Berachot/7b.study.1.png) with [sheet 2](layout-evidence/Berachot/7b.study.2.png) to see how the columns and outer references change sides.

## Reproduce a page

From the repository root, run `python3 -m http.server 8000 --bind 127.0.0.1` and open [Berachot 7b locally](http://127.0.0.1:8000/?tractate=Berachot&page=7&side=b). Choose Hebrew first.

- **Desktop** — In **הגדרות → עמודות הפירוש**, set **מפרש שלישי** to **שטיינזלץ**. Choose **ללא** to return to the previous commentary choices.
- **Mobile** — Open **Aa** and turn on **פירוש שטיינזלץ**. The **…** menu opens general settings. **פריסה ומפרשים** has the same switch, and **גופן וגדלים** has the font controls.
- **Vocalization** — Select **ארמית מנוקדת** under **נוסח הגמרא**. On mobile this is under **הגדרות קריאה**. Allow room for different line and sheet breaks.

Classic Hebrew remains the default. The reader saves the preference in Settings. For translated pages, see [Typesetting a translated Vilna daf](layout.md).

## Follow the text from source to sheet

1. [The reader](vilna-daf.js) loads the amud and its offline text store. It tries `_loadStudy` when `study` is true, `textLang` is `he`, and the license mode permits the study sources. Public-domain-only mode bypasses this layout.
2. [The Hebrew renderer](js/hebrew-study.js) checks the Hebrew text and source visibility for each stream. Gemara and Steinsaltz are required. If either is unavailable, the regular reader takes over. [Berachot 34b](http://127.0.0.1:8000/?tractate=Berachot&page=34&side=b) exercises that fallback. Missing Rashi or Tosafot releases its space.
3. For vocalized study, `vocalizedPage` requests the Davidson Vocalized Aramaic edition from Sefaria. It checks the version title and vowel marks. When available, the text and attribution replace the unpointed Gemara for this render. The numbered segment slots stay intact. If the request fails, Settings identifies the unpointed fallback. The downloaded pack alone does not provide vocalization.
4. `layoutTokenStream` supplies the canonical word order. `tokensOf` adds emphasis and opening-word styles. [The compositor](js/study-bands.js) measures the words, chooses sheet breaks and returns positioned lines. The renderer builds the DOM, then [the notes module](js/study-notes.js) places the references.

Each stream has its own zero-based token offsets. A sheet's range `[lo, hi)` includes `lo` and excludes `hi`. Its `carryOut` must equal the next sheet's `carryIn` for that stream. A word's `data-segment` is zero-based, while `data-seg` is the one-based number used for reader navigation. Preserve both when changing line breaks.

## How the page takes shape

The compositor works in an 800 × 1,132 CSS pixel coordinate system. The body spans 81.7% of the sheet width. Its top is 41 px below the sheet edge, and the bottom 50 px are reserved for the footer. The reader scales the finished sheet for display.

| Physical position | Amud a, first sheet | Amud b, first sheet |
|---|---|---|
| Left edge | Folio and references | Binding |
| Left commentary | Steinsaltz | Rashi, then Tosafot |
| Right commentary | Rashi, then Tosafot | Steinsaltz |
| Right edge | Binding | Folio and references |

Every even-numbered sheet reverses the first sheet's geometry. For a line with left coordinate `x` and width `span`, the mirrored coordinate is `800 - x - span`. Hebrew reading order and token ranges stay unchanged. The header repeats the chapter name, ordinal and tractate. The footer counts sheets separately from the folio.

**Above the Gemara**, Rashi and Steinsaltz can each occupy up to three half-width lines. If Rashi is absent, Tosafot can open on the binding side. The Gemara starts below the deeper of the two blocks.

**Beside the Gemara**, unfinished commentaries narrow. Tosafot starts below Rashi with a short divider, even if the Gemara continues beside it. When either side finishes, the next Gemara line can widen after clearing the last occupied line on that side.

**Below the Gemara**, remaining commentaries share two halves. The last stream expands across the body once both halves are clear. `closeGaps` distributes small residual gaps across preceding lines of the same width, keeping the first baseline fixed.

## Typography and pagination

The browser loads the fonts before measuring. The compositor uses canvas widths for regular and bold text. [The stylesheet](css/hebrew-study.css) controls the chapter frame, headings, justification and print breaks.

| Stream | Default face | Size relative to the base |
|---|---|---:|
| Gemara | Frank-Rühl | 1.33 |
| Rashi and Tosafot | Rashi script | 1.00 |
| Steinsaltz | Frank-Rühl | 0.98 |

The commentary font and Steinsaltz font are independent. Rashi and Tosafot opening quotations use bold square Hebrew. A chapter beginning at segment 1 gets a framed opening word. The frame uses the original token exactly once. Keep size multipliers in `metrics` and CSS synchronized. Vocalized Gemara uses a line pitch of 1.32 times its font size, compared with 1.13 for unpointed text.

The solver estimates a starting sheet count from measured text area. It tries breaks near entry or sentence boundaries, plus a variant aligned to nearby Gemara segment ends when the ranges remain ordered. For each variant it tries center widths of 48%, 44% and 52% of the body and searches for a common base size across the amud. It rejects empty or overfull sheets and scores the rest by size, use of space on the least-filled sheet and alignment. If nothing fits, it increases the sheet count. The 200-sheet limit guards against a failed search.

## References and catchwords

מסורת הש״ס, עין משפט and תורה אור use the outer margin. A note belongs to the sheet containing the first visible word of its target Gemara segment. A full margin pushes notes to later sheets. A references-only continuation uses a wider area and a larger font, so the notes are measured again. An unmatched citation keeps its text without a fabricated jump target.

The catchword points to the next Gemara token when the text continues. On the last body sheet it can come from the next amud if that source is available. Exclude catchwords, headings and notes from body token counts.

## Diagnose a bad break

Wait for `[data-vilna-ready="1"]`, then run this in the browser console. The plan exists only for the current render.

```js
const { reason, studyPlan } = window.__vilna.getDiagnostics();
console.log(reason, studyPlan?.sizes);
if (studyPlan) {
  console.table(studyPlan.sheets.map(sheet => ({
    sheet: sheet.sheet,
    binding: sheet.inside,
    notes: sheet.notes.length,
    notesOnly: !!sheet.apparatusOnly,
    ...Object.fromEntries(Object.entries(sheet.regions)
      .map(([id, region]) => [id, region.range.join(' → ')]))
  })));
}
```

If the reason differs from `hebrew-study`, check eligibility and the selected edition first. For a missing word, compare adjacent ranges and the stream's final token count. For a clipped line, compare the computed font and weight with the canvas measurement. For a misplaced reference, check the segment number, note owner and physical binding side.

## Verify a change

Use Python with Playwright and Google Chrome. Run the focused checks first, then omit the tractate argument for a full sweep. Use separate output directories for each font combination.

```sh
out=$(mktemp -d)
python3 server/check-study-settings.py
python3 server/check-study-dom.py "$out/berachot" Berachot
python3 server/check-study-dom.py "$out/all"
python3 server/check-study-dom.py "$out/rashi" --steinsaltz-font rashi
python3 server/check-berachot.py "$out/classic"
python3 server/proof-layouts.py "$out/print" --compare layout-evidence/before --offline
```

The DOM sweep checks the packed Hebrew sources. The settings test uses a controlled vocalized response. Check live vocalization separately when changing the Sefaria integration. Inspect the print preview for readable vowels, column transitions and mirrored margins. See the [verification report](layout-evidence/README.md) for measured coverage, exceptions and example outputs.
