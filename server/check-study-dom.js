async function checkStudyDOM([tractate, at, steinsaltzFont = 'frank', commFont = 'rashi']) {
  const page = Number(at.slice(0, -1)),
    side = at.slice(-1);
  try {
    const resp = await fetch('/data/offline/' + tractate + '/' + at + '.json.gz');
    const store = await new Response(resp.body.pipeThrough(new DecompressionStream('gzip'))).json();
    const container = document.createElement('main');
    document.body.replaceChildren(container);
    const nextAt = side === 'a' ? page + 'b' : page + 1 + 'a';
    let adjacent;
    const nextStore = async () => {
      const next = await fetch('/data/offline/' + tractate + '/' + nextAt + '.json.gz');
      if (!next.ok) return null;
      adjacent = await new Response(next.body.pipeThrough(new DecompressionStream('gzip'))).json();
      return adjacent;
    };
    const result = await VilnaStudy.render({
      settings: { steinsaltzFont, commFont },
      nextStore,
      container,
      store,
      page,
      side,
      tractate,
      model: { page, side, tractate },
    });
    const missingSources = ['gemara', 'steinsaltz'].filter(
      (id) => !store.sources?.[id]?.he?.show || !VilnaDaf.layoutTokenStream(store.langs.he[id]).length,
    );
    if (!result && missingSources.length)
      return { at, status: 'unavailable', reason: 'Missing ' + missingSources.join(', ') };
    if (!result || missingSources.length) throw Error('Incorrect study eligibility');
    const { sheets, plan } = result;
    const explanation = container.querySelector('.study-steinsaltz');
    const expectedFace = steinsaltzFont === 'rashi' ? 'RashiScript' : 'FrankRuhl';
    if (!explanation || !getComputedStyle(explanation).fontFamily.includes(expectedFace))
      throw Error('Wrong Steinsaltz font');
    for (const id of ['rashi', 'tosafot']) {
      const line = container.querySelector('.study-' + id);
      if (
        line &&
        !getComputedStyle(line).fontFamily.includes(commFont === 'rashi' ? 'RashiScript' : 'FrankRuhl')
      )
        throw Error('Wrong commentary font for ' + id);
    }
    if (tractate === 'Berachot' && at === '2a') {
      const opening = container.querySelector('.study-opening');
      const firstGemara = opening?.querySelector('.word[data-source="gemara"]');
      if (firstGemara?.dataset.token !== '0' || firstGemara.textContent.trim() !== 'מאימתי')
        throw Error('Wrong opening Gemara word');
      for (const id of ['rashi', 'tosafot']) {
        const lead = container.querySelector('.study-lead[data-source="' + id + '"]');
        const style = lead && getComputedStyle(lead.querySelector('b'));
        if (
          !lead?.getClientRects().length ||
          !style.fontFamily.includes('FrankRuhl') ||
          Number(style.fontWeight) < 900
        )
          throw Error('Invisible or incorrectly styled ' + id + ' lead');
      }
    }
    const body = plan.sheets.filter((s) => !s.apparatusOnly);
    const tokens = {},
      hashes = {};
    for (const id of ['gemara', 'rashi', 'steinsaltz', 'tosafot']) {
      const expected = VilnaDaf.layoutTokenStream(store.sources?.[id]?.he?.show ? store.langs.he[id] : []);
      const words = [...container.querySelectorAll('.word[data-source="' + id + '"]')];
      if (words.length !== expected.length) throw Error('Wrong DOM count ' + id);
      hashes[id] = VilnaDaf.fnv1a64(expected.map((t) => t.text).join(' '));
      tokens[id] = words.length;
      if (plan.streams[id].textHash !== hashes[id]) throw Error('Stale text ' + id);
      let cursor = 0;
      for (const sh of body) {
        const [lo, hi] = sh.regions[id].range;
        if (lo !== cursor || sh.carryIn[id] !== lo || sh.carryOut[id] !== hi || hi < lo)
          throw Error('Invalid carry ' + id);
        cursor = hi;
      }
      if (cursor !== expected.length) throw Error('Incomplete ' + id);
      words.forEach((word, i) => {
        const d = word.dataset,
          t = expected[i];
        if (
          +d.token !== i ||
          +d.segment !== t.seg ||
          +d.seg !== t.seg + 1 ||
          (d.sub == null ? null : +d.sub) !== t.sub ||
          word.textContent !== t.text
        )
          throw Error('Wrong token ' + id + ' ' + i);
      });
    }
    const catchword =
      adjacent?.sources?.gemara?.he?.show && VilnaDaf.layoutTokenStream(adjacent.langs.he.gemara)[0];
    if ((catchword?.text || null) !== (plan.catchword?.text || null))
      throw Error('Adjacent catchword mismatch');
    const expectedNotes = Object.entries(store.apparatus?.he || {}).flatMap(([block, items]) =>
      store.apparatusSources?.[block]?.he?.show ? items.map((n) => 'note-' + block + '-' + n.i) : [],
    );
    const actual = new Set([...container.querySelectorAll('.marg-note')].map((n) => n.id));
    if (expectedNotes.length !== actual.size || expectedNotes.some((id) => !actual.has(id)))
      throw Error('Wrong note IDs');
    let collisions = 0,
      outside = 0,
      overruns = 0,
      orphan = 0,
      notes = 0,
      maxOver = 0,
      missing = 0;
    for (const [index, sheet] of sheets.entries()) {
      const box = sheet.getBoundingClientRect(),
        rects = [];
      const left = (side === 'a') === (index % 2 === 0);
      if (sheet.dataset.binding !== (left ? 'right' : 'left')) throw Error('Wrong binding');
      const folio = sheet.querySelector('.study-folio');
      if (folio?.textContent !== VilnaDaf.hebLetter(page - 1) + (side === 'a' ? '.' : ':'))
        throw Error('Wrong folio');
      const heading = [...sheet.querySelectorAll('.study-page-header span')].map((s) => s.textContent);
      if (tractate === 'Berachot' && at === '2a' && heading.join(' ') !== 'מאימתי פרק ראשון ברכות')
        throw Error('Wrong header ' + heading.join(' '));
      if ([...sheet.querySelectorAll('.study-band-title')].some((s) => s.textContent === 'גמרא'))
        throw Error('Unexpected Gemara label');
      for (const item of sheet.querySelectorAll('.study-folio, :scope:not(.apparatus-cont) .study-notes')) {
        const r = item.getBoundingClientRect();
        if (left ? r.right > box.left + box.width * 0.15 : r.left < box.right - box.width * 0.15)
          throw Error('Wrong outer margin on sheet ' + (index + 1));
      }
      for (const line of sheet.querySelectorAll(
        '.study-line,.study-band-title,.study-notes,.study-page-header,.study-catchword',
      )) {
        const rect = line.getBoundingClientRect(),
          range = document.createRange();
        range.selectNodeContents(line);
        const a = range.getBoundingClientRect();
        if (
          a.left < box.left - 1 ||
          a.top < box.top - 1 ||
          a.bottom > box.bottom + 1 ||
          a.right > box.right + 1
        )
          outside++;
        if (
          line.classList.contains('study-justify') &&
          (Math.abs(a.left - rect.left) > 2 || Math.abs(a.right - rect.right) > 2)
        )
          throw Error(
            'Justified line misses column edges ' + line.dataset.source + ' ' + (a.left - rect.left),
          );
        const over = Math.max(rect.left - a.left, a.right - rect.right);
        if (over > 1) {
          overruns++;
          maxOver = Math.max(maxOver, over);
        }
        for (const [id, b] of rects)
          if (
            id !== line.dataset.source &&
            Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
            Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
          )
            collisions++;
        rects.push([line.dataset.source, a]);
      }
      for (const n of sheet.querySelectorAll('.marg-note')) {
        notes++;
        const key = n.querySelector('.ref-key');
        if (!key) orphan++;
        else if (!document.getElementById(key.dataset.target)) missing++;
      }
    }
    return {
      at,
      tokens,
      hashes,
      catchword: !!catchword,
      pd: 'license-restricted',
      status:
        notes !== expectedNotes.length || missing || collisions || outside || overruns ? 'failed' : 'passed',
      sheets: sheets.length,
      notes,
      orphan,
      missing,
      collisions,
      outside,
      overruns,
      maxOver,
    };
  } catch (e) {
    return { at, status: 'failed', reason: String(e) };
  }
}
