/* Opt-in four stream Hebrew study layout. Source offsets are zero based. */
(function (root) {
  'use strict';
  const IDS = ['gemara', 'rashi', 'steinsaltz', 'tosafot'];
  const hash = (value) => root.VilnaDaf.fnv1a64(value);

  function sourceFor(store, id, settings) {
    const meta = store?.sources?.[id]?.he;
    const pd = settings?.licenseMode === 'pd';
    const texts = store?.langs?.he?.[id];
    if (!meta?.show || (pd && meta.special) || !Array.isArray(texts) || !texts.length) return null;
    return { meta, texts };
  }
  function tokensOf(id, segments, chapter) {
    const canonical = root.VilnaDaf.layoutTokenStream(segments);
    const commentary = id === 'rashi' || id === 'tosafot';
    const opening = id === 'gemara' && chapter?.startsHere && chapter.startSeg === 1;
    // Keep the Yerushalmi's standalone Mishnah or Halakha label in the
    // stream, but frame the first word of the text as in the classic layout.
    const prefixLabel =
      opening &&
      canonical[1]?.seg === 0 &&
      /^\s*<(strong|b)>\s*(?:<big>)?\s*(?:משנה|הלכה|מתני׳|מתני')\s*[:׃]?\s*(?:<\/big>)?\s*<\/\1>/i.test(
        segments[0],
      );
    const markup = new Map();
    segments.forEach((raw, seg) => {
      const children = Array.isArray(raw) ? raw : [raw];
      children.forEach((child, sub) => {
        const template = document.createElement('template');
        template.innerHTML = String(child ?? '');
        const walk = document.createTreeWalker(template.content, NodeFilter.SHOW_TEXT);
        let node,
          plain = '',
          bold = [],
          large = [];
        while ((node = walk.nextNode())) {
          const isBold = !!node.parentElement?.closest('b,strong');
          const isLarge = id === 'gemara' && !!node.parentElement?.closest('big');
          plain += node.data;
          for (let k = 0; k < node.data.length; k++) {
            bold.push(isBold);
            large.push(isLarge);
          }
        }
        markup.set(`${seg}:${Array.isArray(raw) ? sub : 'null'}`, { plain, bold, large, cursor: 0 });
      });
    });
    // Vilna commentaries introduce a quotation before the long dash. Mark
    // the opening once per child, even if the entry continues on another sheet.
    let openerEnd = 0,
      awaitingWord = false;
    return canonical.map((t, offset) => {
      const previous = canonical[offset - 1];
      if (commentary && (!previous || previous.seg !== t.seg || previous.sub !== t.sub)) {
        awaitingWord = true;
        openerEnd = offset + 1;
        for (let i = offset + 1; i < Math.min(offset + 17, canonical.length); i++) {
          const next = canonical[i];
          if (next.seg !== t.seg || next.sub !== t.sub || next.paragraph) break;
          if (/^[–—-]$/.test(next.text)) {
            openerEnd = i;
            break;
          }
        }
      }
      const key = `${t.seg}:${t.sub == null ? 'null' : t.sub}`,
        m = markup.get(key),
        pos = m?.plain.indexOf(t.text, m.cursor) ?? -1;
      if (pos >= 0) m.cursor = pos + t.text.length;
      const strong = pos >= 0 && m.bold.slice(pos, pos + t.text.length).some(Boolean);
      const lead = awaitingWord && /[\p{L}\p{N}]/u.test(t.text);
      if (lead) awaitingWord = false;
      const boxed = opening && t.seg === 0 && offset === (prefixLabel ? 1 : 0);
      return {
        id,
        seg: t.seg,
        sub: t.sub,
        offset,
        text: t.text,
        bold: strong || offset < openerEnd || lead || boxed,
        lead,
        boxed,
        prefixLabel: prefixLabel && offset === 0,
        large: !boxed && pos >= 0 && m.large.slice(pos, pos + t.text.length).some(Boolean),
        paragraph: !!t.paragraph,
      };
    });
  }
  async function render(options) {
    const { store, model, settings = {}, side } = options || {};
    if (!store || !model) return null;
    const sources = Object.fromEntries(IDS.map((id) => [id, sourceFor(store, id, settings)]));
    if (!sources.gemara || !sources.steinsaltz) return null;
    // Sefaria uses the same numbered segment slots for both Davidson editions.
    // Keep empty slots intact so references still land on their original segment.
    const vocalized = settings.edition === 'vocalized' && !!model.vocalizedSource;
    if (vocalized) sources.gemara = { meta: model.vocalizedSource, texts: model.gemara };
    const chapter = store.page.chapter || model.chapter || {};
    const streams = Object.fromEntries(
      IDS.map((id) => [id, sources[id] ? tokensOf(id, sources[id].texts, chapter) : []]),
    );
    if (!streams.gemara.length || !streams.steinsaltz.length) return null;
    const rashiExplanation = settings.steinsaltzFont === 'rashi';
    // Keep the CSS font stack identical for loading, measuring and drawing.
    const commentary =
      !settings.commFont || settings.commFont === 'rashi'
        ? 'RashiScript'
        : settings.commFont === 'frank'
          ? 'FrankRuhl'
          : '"' + CSS.escape(String(settings.commFont)) + '", FrankRuhl';
    const family = {
      gemara: 'FrankRuhl',
      rashi: commentary,
      steinsaltz: rashiExplanation ? 'RashiScript' : 'FrankRuhl',
      tosafot: commentary,
    };
    // Match vilna-ref1 sq-text, rashi and sq-bold. The modern explanation
    // uses square text with a lighter body for its marked quotations.
    const weight = { gemara: 650, rashi: 750, steinsaltz: rashiExplanation ? 650 : 450, tosafot: 750 };
    const boldWeight = { gemara: 900, rashi: 900, steinsaltz: rashiExplanation ? 900 : 750, tosafot: 900 };
    if (document.fonts?.load)
      await Promise.all(
        IDS.flatMap((id) =>
          [weight[id], boldWeight[id]].map((value) =>
            document.fonts.load(value + ' 100px ' + family[id], 'אבג '),
          ),
        ),
      );
    const w = 800,
      h = 1132,
      sideName = side || model.side || 'a';
    const composition = root.VilnaBands.compose({
      streams,
      vocalized,
      side: sideName,
      w,
      h,
      family,
      weight,
      boldWeight,
    });
    let followingToken = null,
      followingRef = null;
    if (typeof options.nextStore === 'function') {
      try {
        const next = await options.nextStore();
        if (next && next.ref !== store.ref) {
          const nextGemara = sourceFor(next, 'gemara', settings);
          if (nextGemara) {
            const words = tokensOf('gemara', nextGemara.texts);
            if (words.length) {
              followingToken = words[0].text;
              followingRef = next.ref;
            }
          }
        }
      } catch (_) {
        /* Next-amud navigation remains usable when the adjacent store is unavailable. */
      }
    }
    const sheets = [],
      plan = {
        schema: 'vilna-study-live/1',
        tractate: model.tractate,
        daf: `${model.page}${sideName}`,
        dimensions: [w, h],
        streams: {},
        sheets: [],
        sizes: composition.sizes,
      };
    for (const id of IDS)
      plan.streams[id] = {
        tokenCount: streams[id].length,
        source: sources[id]?.meta.title || null,
        textHash: hash(streams[id].map((t) => t.text).join(' ')),
        markupHash: hash(JSON.stringify(sources[id]?.texts || [])),
        h: hash(streams[id].map((t) => `${t.seg}:${t.sub ?? ''}:${t.text}`).join('\u001f')),
      };
    const title = [
      chapter.name,
      chapter.num && 'פרק ' + root.VilnaDaf.perekOrdinal(chapter.num),
      store.page.tractateHe || model.tractateHe || model.tractate,
    ].filter(Boolean);
    const folio = root.VilnaDaf.hebLetter(model.page - 1) + (sideName === 'a' ? '.' : ':');
    const labels = { rashi: 'רש״י', steinsaltz: 'ביאור', tosafot: 'תוספות' };
    composition.pages.forEach((layout, index) => {
      const sheet = document.createElement('div');
      sheet.className = `page-sheet hebrew-study side-${sideName}`;
      sheet.lang = 'he';
      sheet.dir = 'rtl';
      sheet.style.setProperty('--study-w', `${w}px`);
      sheet.style.setProperty('--study-h', `${h}px`);
      // Mirror geometry only. Keep the source side and reading order intact.
      const mirror = index % 2 === 1;
      for (const lineData of layout.lines) {
        const { id, lo, hi, y, w: span, h: pitch, heading } = lineData;
        const x = mirror ? w - lineData.x - span : lineData.x;
        if (hi <= lo) continue;
        const line = document.createElement('div');
        line.className = `study-line study-${id}`;
        if (lineData.justify) line.classList.add('study-justify');
        line.dataset.source = id;
        line.style.left = `${x}px`;
        line.style.top = `${y}px`;
        line.style.width = `${span}px`;
        line.style.height = line.style.lineHeight = `${pitch}px`;
        if (lineData.spacing < 0) line.style.wordSpacing = lineData.spacing + 'px';
        line.style.fontFamily = family[id];
        line.style.fontSize = `${composition.sizes[id]}px`;
        line.style.fontWeight = String(weight[id]);
        if (heading) {
          const label = document.createElement('div');
          label.className = 'study-band-title';
          label.textContent =
            labels[id] +
            (lo > 0 &&
            streams[id][lo - 1].seg === streams[id][lo].seg &&
            streams[id][lo - 1].sub === streams[id][lo].sub
              ? ' · המשך'
              : '');
          label.style.left = `${x}px`;
          label.style.top = `${y - lineData.headingHeight}px`;
          label.style.width = `${span}px`;
          label.style.height = `${lineData.headingHeight - 2}px`;
          sheet.append(label);
        }
        for (let i = lo; i < hi; i++) {
          const tok = streams[id][i],
            word = document.createElement('span');
          word.className = `word ${id === 'gemara' ? 'gseg' : 'comment'}`;
          if (tok.boxed) {
            line.classList.add('study-opening');
            word.classList.add('study-boxed');
          }
          if (tok.large) word.classList.add('study-large');
          if (tok.lead) {
            word.classList.add('study-lead');
            if (tok.offset === 0) word.classList.add('study-initial');
          }
          if (id !== 'gemara') word.dataset.layer = id;
          word.dataset.source = id;
          word.dataset.seg = String(tok.seg + 1);
          word.dataset.segment = String(tok.seg);
          word.dataset.token = String(tok.offset);
          if (tok.sub != null) word.dataset.ci = word.dataset.sub = String(tok.sub);
          if (tok.bold) {
            const b = document.createElement('b');
            if (id === 'rashi' || id === 'tosafot') b.style.fontFamily = '"FrankRuhl"';
            b.style.fontWeight = String(boldWeight[id]);
            b.textContent = tok.text;
            word.append(b);
          } else word.textContent = tok.text;
          line.append(word);
          if (i + 1 < hi) line.append(document.createTextNode(' '));
        }
        sheet.append(line);
      }
      const nextGemara = composition.pages[index + 1]?.carryIn.gemara;
      const catchText =
        nextGemara != null && streams.gemara[nextGemara]
          ? streams.gemara[nextGemara].text
          : index === composition.pages.length - 1
            ? followingToken
            : null;
      if (catchText) {
        const catchword = document.createElement('div');
        catchword.className = 'study-catchword';
        catchword.textContent = `המשך · ${catchText}`;
        catchword.style.top = `${h - 39}px`;

        sheet.append(catchword);
        if (index === composition.pages.length - 1 && followingToken)
          plan.catchword = {
            source: 'gemara',
            ref: followingRef,
            range: [0, 1],
            text: followingToken,
            h: hash(followingToken),
          };
      }
      const regions = Object.fromEntries(
        IDS.map((id) => [
          id,
          { range: [layout.carryIn[id], layout.carryOut[id]], total: streams[id].length },
        ]),
      );
      plan.sheets.push({
        sheet: index + 1,

        regions,
        carryIn: { ...layout.carryIn },
        carryOut: { ...layout.carryOut },
      });
      sheets.push(sheet);
    });
    const finalCursor = composition.pages.at(-1)?.carryOut || {};
    for (const id of IDS)
      if (finalCursor[id] !== streams[id].length)
        throw new Error(`Hebrew study coverage gap in ${id}: ${finalCursor[id]}/${streams[id].length}`);
    plan.coverage = Object.fromEntries(IDS.map((id) => [id, [0, streams[id].length]]));
    if (root.VilnaStudyNotes?.attach)
      root.VilnaStudyNotes.attach({
        store,
        sheets,
        plan,
        sources,
        options: { ...options, settings, side: sideName, page: model.page },
      });
    sheets.forEach((s, i) => {
      s.dataset.sheet = String(i + 1);
      s.dataset.sheets = String(sheets.length);
      const outsideLeft = (sideName === 'a') === (i % 2 === 0);
      s.dataset.binding = plan.sheets[i].inside = outsideLeft ? 'right' : 'left';
      const head = document.createElement('header');
      head.className = 'study-page-header';
      const daf = document.createElement('strong');
      daf.className = 'study-folio';
      daf.textContent = folio;
      head.append(daf);
      for (const part of title) {
        const span = document.createElement('span');
        span.textContent = part;
        head.append(span);
      }
      s.prepend(head);
      if (sheets.length > 1) {
        const count = document.createElement('bdi');
        count.className = 'study-page-count';
        count.textContent = i + 1 + ' / ' + sheets.length;
        s.append(count);
      }
    });
    if (options.container) options.container.append(...sheets);
    return { sheets, pxPerPt: 96 / 72, plan };
  }
  root.VilnaStudy = { render };
})(window);
