# Vilna Daf — צורת הדף

A browser-based static HTML renderer for Talmud pages in the classic **Vilna "Tzurat HaDaf"**
layout. Renders the Gemara (center), Rashi (inner column), and Tosafot (outer column) with
full marginal apparatus (Masoret HaShas, Ein Mishpat, Torah Or), reference-key linking, and
cross-column hover highlighting. All text sourced from the [Sefaria](https://www.sefaria.org)
API (William Davidson / Koren Noé Talmud).

## Why

Written by **Elad Raz** ([e@eladraz.com](mailto:e@eladraz.com)). This library is my way of
giving anyone a way to add Torah on the Gemara — chiddushim, notes, and commentary — in the
form everyone already loves to read: the classic printed Vilna daf. The same page renders
beautifully on screen and prints cleanly, so Torah you publish with it can live both in the
browser and on paper, exactly where learners expect to find it — on the daf itself.

## Quick Start

```bash
# Serve the static site
python3 -m http.server 8000

# Open in browser
open http://localhost:8000

# Or load a specific daf directly:
open "http://localhost:8000/?tractate=Berachot&page=2&side=a"
```

## Reading across sheets

The reader starts in classic Hebrew. In **הגדרות → עמודות הפירוש**, set
**מפרש שלישי** to **שטיינזלץ** to enable the Hebrew study edition across all tractates.
Choosing **ללא** (the default) restores the previous commentary choices.
On mobile, tap **Aa** to toggle **פירוש שטיינזלץ** and choose its font.
The **…** button opens general settings, including **פריסה ומפרשים**.
On desktop the font selectors sit below the commentary choices. On mobile,
they are also available under **גופן וגדלים**. **גופן שטיינזלץ** selects Frank-Rühl (default) or Rashi script
for the explanation independently of the Gemara and other commentaries.
For a pointed center text, choose **ארמית מנוקדת** under **נוסח הגמרא**.
The study edition loads the vocalized Davidson text from Sefaria. If it is
unavailable, Settings identifies the fallback to the offline unpointed text.
The centered header gives the chapter name, chapter number and tractate.
The folio and references start on the left for amud a and on the right for
amud b. They switch sides on each continuation sheet for two-sided printing.
Rashi stays on the binding side and Steinsaltz on the outside. Tosafot follows
Rashi on the binding side. The Gemara widens as the side columns finish. The layout uses the Hebrew sources
in the offline store. If the Gemara or Steinsaltz is unavailable or restricted,
the reader returns to the regular edition. Missing individual commentaries
leave room for the remaining text.

Choose **Classic** under **Commentary layout** in any translation to use measured
pagination, for example [Korean Berachot 2a](index.html?tractate=Berachot&page=2&side=a&textlang=ko&comm=classic).
Automatic uses the layout chosen by the pack. Combined keeps the existing
combined commentary layout. The sheet counter changes independently of the
daf and side. Downloading a tractate includes the text and layouts for these views.

See the [Steinsaltz layout guide](layout-steinsaltz.md) for source selection, column geometry, pagination and debugging.
See the [verification report](layout-evidence/README.md) for coverage and reproduction steps.

## Library Usage

The core renderer has no external dependencies. Include the layout scripts below to enable both paginated views in an embedded reader.

### Script Tag

```html
<link rel="stylesheet" href="css/daf.css">
<link rel="stylesheet" href="css/hebrew-study.css">
<script src="vilna-daf.js"></script>
<script src="js/translation-fit.js"></script>
<script src="js/study-notes.js"></script>
<script src="js/study-bands.js"></script>
<script src="js/hebrew-study.js"></script>
<script>
  const renderer = new VilnaDaf({ container: '#daf-content' });
  await renderer.load('Berachot', 2, 'a');
</script>
```

### Starting Vilna Daf with arguments

Everything the settings menu (`…`) does is also available programmatically. Pass a
`settings` object to the constructor (all keys optional — omitted keys keep the classic
Vilna defaults), or change settings later with `updateSettings`, which reconstructs the
current page around the new selection:

```html
<link rel="stylesheet" href="css/daf.css">
<link rel="stylesheet" href="css/hebrew-study.css">
<script src="vilna-daf.js"></script>
<script src="js/translation-fit.js"></script>
<script src="js/study-notes.js"></script>
<script src="js/study-bands.js"></script>
<script src="js/hebrew-study.js"></script>
<script>
  const renderer = new VilnaDaf({
    container: '#daf-content',
    settings: {
      edition: 'vocalized',        // center text: 'aramaic' (default) | 'vocalized'
                                   //   | 'wikisource' | 'english'
      inner: 'rashi',              // binding-side wrap column (see catalog below)
      outer: 'steinsaltz',         // page-edge wrap column
      textLang: 'he',              // whole-page language: 'he' | 'en' | 'ru' | 'yi' | 'fr' | 'es' | 'ko'
                                   //   ('he' keeps the classic page; the others use offline translations)
      steinsaltzFont: 'frank',     // 'frank' or 'rashi' for the Hebrew explanation
      study: false,                // true selects the Hebrew study layout
      commLayout: 'auto',          // translated pages: auto | classic | combined
      lang: 'he',                  // commentary language when textLang is 'he': 'he' | 'en'
      extras: ['gilyonHaShas', 'rabbeinuChananel', 'steinsaltz'],
                                   // extra commentaries below the core / in margins
      commFont: 'frank',           // commentary font: 'rashi' (default) | 'frank'
                                   //   | any CSS font-family, e.g. 'David Libre'
      gemaraFont: 'frank',         // center-text font: 'frank' (default) | 'rashi'
                                   //   | any CSS font-family
      fontScale: 1.15,             // multiply all font sizes (0.7–1.5, default 1)
    },
  });
  await renderer.load('Berachot', 2, 'a');

  // Later — page re-renders around the change ('extras' replaces the whole array):
  await renderer.updateSettings({ edition: 'aramaic', fontScale: 1 });
</script>
```

The valid ids come from the exposed catalogs:

| Catalog | Contents |
|---------|----------|
| `VilnaDaf.EDITIONS` | The four center-text editions and their Sefaria version names |
| `VilnaDaf.WRAP_COMMENTARIES` | Texts a wrap column can hold (Rashi, Tosafot, Rashbam, Ran, Rif, Rosh, Rabbeinu Chananel/Gershom, Ktav Yad Rashi, the Tosafot family, Steinsaltz, …) — each `{id, he, ref}` |
| `VilnaDaf.EXTRA_COMMENTARIES` | The toggleable extra commentaries, grouped `rishonim` / `acharonim` / `modern` |
| `VilnaDaf.DEFAULT_SETTINGS` | The shipped defaults (the classic Vilna page) |
| `VilnaDaf.TEXT_LANGS` | The text languages the page can show, each `{id, label, dir, mt?}`; `mt` marks a machine translation |

`textLang` replaces every stream (Gemara, Rashi, Tosafot and the extra commentaries) with that
language when the offline pack has it, and falls back block by block to Hebrew where it does not;
Yiddish is right-to-left. `VilnaDaf.isLtrLang(id)` reports a language's direction.

Notes: a selected source that does not exist for the current daf is silently omitted
(nothing is ever fabricated); `fontScale` enlarges the text at the expense of the fixed
sheet aspect — dense pages render longer rather than clipping; custom font families must
be available in the browser (installed locally or loaded via your own `@font-face`).

The bundled `index.html` persists the same settings object to `localStorage`
(key `vilnaDafSettings`) and passes it to this constructor on startup.

### API

#### `new VilnaDaf(opts)`

| Option | Type | Description |
|--------|------|-------------|
| `container` | `string \| HTMLElement` | CSS selector or DOM element to render into |
| `settings` | `object` | Source/typography selection (see "Starting Vilna Daf with arguments") |
| `reflowOnResize` | `boolean` | **Default `false`.** Responsive reflow — see below. |

#### `reflowOnResize` (default `false`)

The Vilna daf is a fixed-proportion page whose Gemara/Rashi/Tosafot columns are computed
for one specific width. By default the rendered sheet keeps that size: if the window (or the
available space when the AI panel opens) is narrower than the daf, the page **scrolls** —
the text is never squished.

Set `reflowOnResize: true` to opt into responsive behavior: a `ResizeObserver` re-lays-out
the daf to fit whenever its container narrows (window resize, or the AI panel reserving
space). This keeps everything on-screen at the cost of re-flowing the columns (and a brief
relayout) on each width change.

```js
new VilnaDaf({ container: '#daf-content', reflowOnResize: true });
```

This option is **forced off on mobile** (viewport ≤ 700 px) regardless of the value, because
reflowing a touch-zoomable daf on every viewport change is disorienting; phones get the
stable fixed layout. The bundled `index.html` leaves it at the default (off).

#### `await renderer.updateSettings(patch)`

Merge a settings patch (per key; `extras` replaces the whole array) and re-render the
current page around it.

#### `await renderer.load(tractate, page, side)`

Load and render a specific daf.

| Param | Type | Example | Description |
|-------|------|---------|-------------|
| `tractate` | `string` | `'Berachot'`, `'Shabbat'` | English tractate name |
| `page` | `number` | `2` | Daf number (Talmud starts at 2) |
| `side` | `string` | `'a'`, `'b'` | Amud side |

Returns the parsed model object.

#### `await renderer.loadFromURL()`

Reads `?tractate=...&page=...&side=...` from the URL query string and loads that daf.
Supports short form: `?m=Berachot&d=3&s=b`.

#### `await renderer.getTractates()`

Returns the tractate metadata array (37 tractates with Hebrew/English names, page counts).

#### `renderer.onLoad(fn)`

Register a callback invoked after each successful load. Receives the model object.

#### `renderer.current`

The most recently loaded model (or `null`).

#### Static helpers

```js
VilnaDaf.heb(15);          // → 'ט״ו'  (Hebrew numeral)
VilnaDaf.HEBREW_NUMERAL(2); // → 'ב׳'
```

### URL Parameters

| Parameter | Aliases | Example | Description |
|-----------|---------|---------|-------------|
| `tractate` | `masechet`, `m` | `Berachot` | Tractate name |
| `page` | `daf`, `d` | `2` | Daf number |
| `side` | `amud`, `s` | `a` | Amud side |

## How It Works

### Architecture

```
┌────────────────────────────────────────────────┐
│                  vilna-daf.js                │
│  ┌──────────┐  ┌──────────┐  ┌──────────────┐  │
│  │  Data    │  │  Layout  │  │   Renderer   │  │
│  │  Layer   │  │  Engine  │  │   (DOM+CSS)  │  │
│  │ (Sefaria │  │ (Bands + │  │              │  │
│  │   API)   │  │Absorption│  │              │  │
│  └──────────┘  └──────────┘  └──────────────┘  │
└────────────────────────────────────────────────┘
```

### Layout Law

The page is tiled top-to-bottom in horizontal **bands**. In each band, streams that are
"alive" at that height share the full core width by an **absorption rule**: when a stream
ends, the adjacent alive stream absorbs its column.

```
Band sequence (top→bottom):
  {Rashi, Tosafot}  →  50/50 split (above Gemara)
  {Rashi, Gemara, Tosafot}  →  C0 · center · C0
  {Gemara, Tosafot} →  Gemara absorbs Rashi column (one-sided widening)
  {Tosafot}         →  full width (both ended)
```

Commentaries anchor at `y=0` (top of page). Gemara anchors at `y_top_gem` (small inset for
the first-word box). Only **end positions** are computed; starts are fixed.

### Fonts

| Stream | Font | Source |
|--------|------|--------|
| Gemara | FrankRuehl CLM (square Hebrew) | Self-hosted WOFF2 (GPL) |
| Rashi / Tosafot | Noto Rashi Hebrew (semi-cursive) | Self-hosted WOFF2 (SIL) |
| Margins | FrankRuehl CLM (tiny) | Self-hosted WOFF2 |

### Features

- **Cross-column hover**: Hover any Gemara segment → highlights matching Rashi + Tosafot
  comments (and vice versa). Uses CSS Highlight API with class-based fallback.
- **Reference-key linking**: In-text Hebrew letter keys (א ב ג) link to margin apparatus
  notes. Click scrolls + highlights.
- **Zoom/pan**: Ctrl+wheel to zoom, drag to pan, double-click to reset.
- **Text selection**: Native selection works — no per-word span wrapping.
- **Offline-first**: Pre-fetch data as JSON to `data/{Tractate}/{page}{side}.json`.
- **Generalized**: Same code renders any daf. Zero per-daf tuning.
- **Source selection** (the `…` menu): the page reconstructs around the sources you pick —
  - Center text edition: Davidson Aramaic (default), Davidson Vocalized (with nikud),
    Wikisource Talmud Bavli, or Davidson English.
  - The two wrap columns can hold any per-daf commentary (Rashi, Tosafot, Rashbam, Ran,
    Rif, Rosh, Rabbeinu Chananel/Gershom, Ktav Yad Rashi, the Tosafot family,
    Steinsaltz, and more).
  - Typography: commentary font switchable from Rashi script to Frank Ruhl (easier to
    read) or any custom CSS font family; same for the center text; global font-size
    slider (70%–150%).
  - Extra commentaries toggle on/off, grouped Rishonim / Acharonim / modern (including
    **Steinsaltz**), rendered below the core or in the margins; Hebrew/English preference
    applies across commentaries. A source that doesn't exist for the current daf is
    silently omitted. Selections persist in `localStorage`; defaults reproduce the
    classic Vilna page.

  Programmatic use: `new VilnaDaf({ container, settings })` and
  `renderer.updateSettings(patch)`; catalogs are exposed as `VilnaDaf.EDITIONS`,
  `VilnaDaf.WRAP_COMMENTARIES`, `VilnaDaf.EXTRA_COMMENTARIES`, `VilnaDaf.DEFAULT_SETTINGS`.

## AI חברותא

The tornado button (bottom-left) opens an AI study companion with the full daf as
context. Two providers: **Claude** (keyless, works inside a Claude artifact
environment) and **ChatGPT** via OpenAI ChatKit — no chatgpt.com iframe, no ChatGPT
credentials, no client-side API key; the browser only receives a short-lived session
secret from your own backend. See [docs/CHATKIT.md](docs/CHATKIT.md) and the
reference server in `server/` (`node server/chavruta-server.mjs`,
tests: `node server/test-server.mjs`).

## Project Structure

```
├── vilna-daf.js     # Self-contained library (data + layout + render)
├── index.html           # Example page with navigation bar
├── css/daf.css          # Stylesheet (fonts, layout, highlights)
├── fonts/               # FrankRuehl + Noto Rashi Hebrew WOFF2
├── data/
│   ├── offline/Berachot/2a.json.gz  # Hebrew and translated source texts
│   └── vilna-layout/                # Hebrew page geometry and translated layouts
├── scripts/
│   └── fetch_daf.py     # Pre-fetch dapim from Sefaria into data/
├── harness/             # Acceptance matrix (check.mjs + run.sh)
├── PROGRESS.md          # Fix log + matrix results + screenshots
├── CALIBRATION.md       # Layout calibration data
└── README.md
```

## Running Tests

```bash
# Refresh cached test data (optional; matrix pages are committed)
python3 scripts/fetch_daf.py --matrix

# Run the acceptance matrix (starts its own static server)
bash harness/run.sh            # full matrix + one random held-out daf
bash harness/run.sh Berachot 5 b   # single page
```

Each page is checked for: sheet aspect 0.707, Gemara width/widening, zero stream
overlaps, no empty plan-occupied cells, sanitizer/diacritics health, loaded Rashi font,
Hebrew-only header, < 2 s cached load, and relaxation convergence (≤ 8 rounds).

## Goals & Non-Goals

**Goals:**
- Faithful reproduction of the Vilna Tzurat HaDaf layout
- Two distinct fonts (square Hebrew + Rashi script)
- Full marginal apparatus where data exists
- Text-exact rendering (no truncation, no fabrication)
- Generalized: works on any daf with zero code changes
- Accessible: keyboard navigation, touch support, zoom

**Non-goals:**
- Pixel-identical match to metal-type scans (font differences are a known residual)
- Server-side rendering
- Vocalized/pointed text (uses plain Vilna edition where available)

## Offline data pack (optional)

The library itself (`vilna-daf.js`, `index.html`, `css/`, `js/`, `fonts/`) needs no data files: every
page is fetched live from Sefaria. Add the folder **`data/offline/`** next to it to serve every page
offline instead. It has one file per amud, `data/offline/<Tractate>/<daf><a|b>.json.gz` (gzip-compressed JSON, schema
`vilna-offline/1`). Each file holds the texts in every language (`langs.he`, `langs.en`, `langs.ru`,
`langs.yi`, `langs.fr`, `langs.es`, `langs.ko`, …), the page metadata (chapter and Masoret HaShas / Ein Mishpat / Torah Or links) and the source and
licence of each block (`sources`). The loader tries the pack first and falls back to Sefaria per page.
For tools that edit plain JSON, run `python3 server/compress-amud-data.py --unpack --tractate Berachot`, edit the pages, then run the same command without `--unpack` and rebuild the offline inventory.
Set another location with `new VilnaDaf({offlineBase: 'path/to/offline'})`, or turn it off with
`offlineBase: false`.

## Credits — Powered by Sefaria

This project would not exist without **[Sefaria](https://www.sefaria.org)**. Every word of
Talmud, every commentary, the vocalization, the cross-references and the chapter structure are
served live from Sefaria's free, open API — Sefaria is the foundation this renderer is built
on, and we are deeply grateful for their work in making Torah open and accessible to all.

The primary text is the **William Davidson digital edition of the Koren Noé Talmud**, with
commentary by **Rabbi Adin Even-Israel Steinsaltz**, made available by Sefaria under a
[Creative Commons Attribution-NonCommercial 4.0 (CC-BY-NC 4.0)](https://creativecommons.org/licenses/by-nc/4.0/)
license. Anyone using or deploying this software must keep the Sefaria attribution (it is
shown in the page footer and required by the text license) and must comply with CC-BY-NC —
**no commercial use of the text** without separate permission from the rights holders (Koren
Publishers Jerusalem). Full terms in [LICENSE.md](LICENSE.md) and at
[sefaria.org](https://www.sefaria.org/terms).

Per-block licences (Public Domain, CC0, CC-BY, CC-BY-SA, CC-BY-NC) and the Russian, Yiddish, French,
Spanish and Korean machine translations are described in
[LICENSE.md](LICENSE.md#additional-text-attributions-sefaria-sources-per-version-licences); text that is not
Public Domain is flagged `"special": true` in `data/offline/` so it can be removed.

Fonts: Frank Ruhl Libre and Noto Rashi Hebrew, plus Noto Serif / Noto Sans (Cyrillic subset) for Russian
(Google Fonts, SIL Open Font License 1.1). Yiddish uses the Hebrew faces (with system Hebrew fallback
for װ ױ ײ); Korean uses the system Hangul fallback.

## License

This project is licensed under the MIT License. See [LICENSE.md](LICENSE.md).
