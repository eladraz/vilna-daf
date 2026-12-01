# License

## Code

MIT License

Copyright (c) 2026 Elad Raz <e@eladraz.com>

Vilna Daf is written and maintained by Elad Raz, as a way to give anyone the
ability to add Torah on the Gemara — in the classic Vilna daf form that
everyone loves to read, on screen and in print.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## Talmud Text — Powered by Sefaria

**This software is built on [Sefaria](https://www.sefaria.org).** All Talmud text,
commentary, vocalization, cross-references, and chapter structure are served from
Sefaria's free, open API; the project depends on it entirely. Sefaria's attribution
must be preserved in any use or deployment — it is shown in the application footer and
is a condition of the text license. See Sefaria's terms at
<https://www.sefaria.org/terms>.

The Talmud text and commentaries displayed by this software are sourced from
[Sefaria](https://www.sefaria.org) via their public API. The primary text version
used is the **William Davidson digital edition of the Koren Noé Talmud**, with
commentary by **Rabbi Adin Even-Israel Steinsaltz**.

This content is licensed under a **Creative Commons Attribution-NonCommercial
4.0 International License (CC-BY-NC 4.0)**.

> The William Davidson Talmud is a fully digital edition of the Babylonian Talmud
> with the complete traditional commentaries. It is made available through the
> generous support of the William Davidson Foundation.
>
> Hebrew text: Koren Publishers Jerusalem Ltd.  www.korenpub.com
> English translation: Sefaria, CC-BY-NC.
> Commentary: Rabbi Adin Even-Israel Steinsaltz, CC-BY-NC.
> Nikud (vocalization): Dicta - the Israel Center for Text Analysis.

**Users of this software must comply with the CC-BY-NC license terms**, which
prohibit commercial use of the text without separate permission from the rights
holders (Koren Publishers Jerusalem).

Full license text: https://creativecommons.org/licenses/by-nc/4.0/

The Rashi and Tosafot commentary texts are from the **Vilna Edition** (Public
Domain).

---

## Fonts

### Frank Ruhl Libre
Copyright the Frank Ruhl Libre Project Authors. Licensed under the SIL Open
Font License 1.1. https://fonts.google.com/specimen/Frank+Ruhl+Libre

### Noto Rashi Hebrew
Copyright the Noto Project Authors. Licensed under the SIL Open Font
License 1.1. https://fonts.google.com/specimen/Noto+Rashi+Hebrew

### Noto Serif KR (Korean translation text)
Copyright (c) 2017-2024 Adobe (http://www.adobe.com/). Licensed under the SIL Open
Font License 1.1 (`fonts/OFL-NotoSerifKR.txt`). Bundled as a subset:
`fonts/NotoSerifKR-hangul.woff2`. https://fonts.google.com/specimen/Noto+Serif+KR

### Noto Serif (38 code points: Latin Extended, Cyrillic, Greek, punctuation; see fonts/SUBSETS.md)
Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic).
Licensed under the SIL Open Font License 1.1 (`fonts/OFL-NotoSerif.txt`). Bundled as a subset:
`fonts/NotoSerif-extra.woff2`. https://fonts.google.com/specimen/Noto+Serif

### Alegreya (English, French and Spanish commentary text)
Copyright 2011 The Alegreya Project Authors (https://github.com/huertatipografica/Alegreya). Licensed under the
SIL Open Font License 1.1 (`fonts/OFL-Alegreya.txt`). Bundled as a Latin subset: `fonts/Alegreya-latin.woff2`.
https://fonts.google.com/specimen/Alegreya

---

## Attribution (required)

Anyone who uses, modifies, or deploys this software **must keep the Sefaria
attribution visible** (the application shows it in the page footer) and must
link back to Sefaria. The required credit:

> Talmud text, vocalization, and commentary courtesy of
> [Sefaria](https://www.sefaria.org) — the William Davidson Talmud, used under
> CC-BY-NC 4.0. Commentary by Rabbi Adin Even-Israel Steinsaltz. Hebrew
> vocalization by Dicta.

Removing or obscuring the Sefaria attribution is not permitted.


## Additional text attributions (Sefaria sources, per-version licences)

Texts under `data/offline/` come from [Sefaria](https://www.sefaria.org) and keep the licence of the
Sefaria version they were taken from. Each block records it in `sources` (`title`, `license`,
`pd`, and `special: true` for anything that is not Public Domain / CC0, so it can be found and
removed: `grep -l '"special":true' data/offline/*/*.json`).

- **Public Domain / CC0:** "Vilna Edition" Hebrew (Rashi, Tosafot, Gilyon HaShas, Rav Nissim
  Gaon, Rabbeinu Chananel, most pages; Rashbam on Bava Batra and Pesachim; Ran on Nedarim);
  "WikiSource Rashi" (Hebrew Rashi on some pages); Sefaria Community Translation (CC0).
- **CC-BY-SA:** "Wikisource Talmud Bavli" (the Hebrew/Aramaic Gemara text used for the print
  layout, stored as `print.gemara`), "Wikisource Ktav Yad Rashi" (Ktav Yad Rashi on Menachot), the
  "Vilna Edition" Rashi/Tosafot versions that Sefaria licenses as CC-BY-SA (about 224 pages), and other
  versions as listed per page. Attribution to Sefaria,
  Hebrew Wikisource and the version's contributors is required, and adaptations stay CC-BY-SA.
  The print-layout texts are recorded per page in `printSources`.
- **CC-BY:** Tosafot translation by Jan Buckler (English); and *The Jerusalem Talmud*, edition and
  translation with commentary by Heinrich W. Guggenheimer (Berlin, De Gruyter, 1999-2015), Hebrew and English,
  via Sefaria: the text of Shekalim on pages 2a-22b (in the Vilna Shas this tractate is the Jerusalem Talmud
  printed with Bavli-style page numbers, mapped from Sefaria's "Daf Yomi" alternative structure; built by
  `scripts/fetch_shekalim.py`). Attribution to Guggenheimer, De Gruyter and Sefaria is required; recorded as
  `special: true` like the other CC-BY text.
- **Public Domain (Shekalim commentaries):** *Korban HaEdah* and *Penei Moshe* on the Jerusalem Talmud, Hebrew
  ("Piotrków, 1898-1900" on Sefaria), shown in the two commentary columns of Shekalim.
- **CC-BY-NC:** William Davidson Edition (Hebrew/Aramaic and English) of the Talmud — non-commercial use only.
- **Public Domain (apparatus verses):** "Tanach with Ta'amei Hamikra" (Hebrew verses, niqqud and
  cantillation removed); "The Holy Scriptures: A New Translation (JPS 1917)" (English verses); "Bible du
  Rabbinat 1899" (French verses).
- **CC0 (apparatus verses):** "Yehoyesh's Yiddish Tanakh Translation" (Yiddish verses). Sefaria lists some
  of its books as Public Domain instead.
- **Sefaria link data (citations), special:** the Masoret HaShas, Ein Mishpat and Torah Or references shown
  in the apparatus (`apparatus`, `apparatusSources`). Not Public Domain / CC0: shown with attribution and
  removable (`special: true`).
- **Russian, Yiddish, French, Spanish, Korean:** translations made by Elad Raz using a variety
  of paid AI models, from the Hebrew and, where used, the English above. They are licensed here
  under the Vilna-Daf license agreement (this file), including the apparatus entries (citation titles
  and Torah Or verses) in those languages.
- Blocks whose version licence is unknown are not displayed.
