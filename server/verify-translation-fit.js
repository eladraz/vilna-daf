// Browser counterpart to verify-translation-fit.py. Run the same fit and
// hydration code as the reader, auditing the resulting ranges independently.
async function verifyAmud(tractate, at, profile) {
  const { fitTranslation, hydrateLayer2, shekalimTranslationBase } = VilnaDaf._internals;
  const languages = VilnaDaf.TEXT_LANGS.map(x => x.id).filter(lang => lang !== 'he');
  const compressed = async url => {
    const response = await fetch(url);
    if (!response.ok) throw Error('Missing ' + url);
    return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
  };
  const path = '/data/vilna-layout/' + profile;
  const folder = path + '/' + VilnaDaf.tractateKey(tractate);
  const offline = suffix => compressed('/data/offline/' + tractate + '/' + suffix + '.json.gz');
  const side = at.slice(-1), page = Number(at.slice(0, -1));
  const next = side === 'a' ? page + 'b' : (page + 1) + 'a';
  let store, lp, edition, stores;
  try {
    store = await offline(at);
    if (!languages.some(lang => store.sources?.gemara?.[lang]?.show))
      return languages.map(lang => ({ at, lang, status: 'unavailable', reason: 'Missing or hidden Gemara' }));
    [lp, edition, stores] = await Promise.all([
      tractate === 'Shekalim' ? shekalimTranslationBase(page, side) : compressed(folder + '/' + at + '.json.gz'),
      fetch(path + '/profile.json').then(r => r.json()),
      offline(next).then(s => ({ [next]: s }), () => ({})),
    ]);
  } catch (error) {
    return languages.map(lang => ({ at, lang, status: 'failed', reason: error.message }));
  }
  return Promise.all(languages.map(async lang => {
    const row = { at, lang };
    const src = store.sources?.gemara?.[lang];
    if (!src?.show || !VilnaDaf.layoutTokenStream(store.langs?.[lang]?.gemara).length)
      return { ...row, status: 'unavailable', reason: 'Missing or hidden Gemara' };
    try {
      const [classic] = VilnaDaf.decodeVlpPair(await compressed(folder + '/' + at + '.' + lang + '.vlp'));
      const model = { ...store.page, settings: { ...VilnaDaf.DEFAULT_SETTINGS, textLang: lang },
        apparatus: store.apparatus, apparatusSources: store.apparatusSources };
      const layer = fitTranslation(lp, classic, store, model, edition);
      const hydrated = hydrateLayer2(lp, store, lang, layer, { stores });
      if (hydrated.layoutUnusable) throw Error(hydrated.reason);
      const source = {};
      for (const [name, declaration] of Object.entries(layer.streams)) {
        const [block, suffix] = name.split('@');
        const data = suffix ? stores[suffix] : store;
        const value = block.startsWith('print.') ? data.print[block.slice(6)] : data.langs[declaration.lang || lang][block];
        source[name] = VilnaDaf.layoutTokenStream(value);
      }
      const ends = {};
      const seen = new Set();
      const expected = Object.values(VilnaDaf._internals.buildKeyIndex(model)).flatMap(block => block.entries);
      const owners = new Map();
      let catchwords = 0;
      for (const [j, sheet] of layer.sheets.entries()) {
        const page = hydrated.sheets[j];
        for (const segment of page.gemaraSegs) if (!owners.has(segment)) owners.set(segment, j);
        const regions = page.regions[Symbol.iterator]();
        const occupied = [];
        for (const region of sheet.regions) {
          if (!region) continue;
          const rendered = regions.next().value;
          const lookup = VilnaDaf._internals.segLookup(rendered.segs);
          let offset = 0;
          for (const [index, [y, left, right, runs]] of region.lines.entries()) {
            if (!(y > 0 && y < lp.page.h && left >= 0 && right > left && right <= lp.page.w))
              throw Error('Invalid line box');
            for (const [face, ref] of runs) {
              const [name, lo, hi] = ref.r[0];
              if (lo !== (ends[name] || 0) || hi <= lo) throw Error('Bad cursor ' + name);
              if (name.includes('@')) {
                if (j !== layer.sheets.length - 1 || ++catchwords !== 1) throw Error('Misplaced catchword');
              } else if (!seen.has(name) && lo !== 0) throw Error('Missing stream start');
              seen.add(name);
              const line = rendered.sourceLines[index];
              if (!line.length || line.length !== hi - lo) throw Error('Bad hydrated line length');
              if (rendered.lines[index][3][0][1] !== source[name].slice(lo, hi).map(t => t.text).join(' '))
                throw Error('Changed rendered text ' + name);
              for (const [i, token] of line.entries()) {
                const original = source[name][lo + i];
                if (token.offset !== lo + i || token.stream !== name || token.text !== original.text ||
                    token.seg !== original.seg || token.sub !== original.sub) throw Error('Wrong token identity');
                if (!name.includes('@')) {
                  const position = lookup(offset++);
                  if (position[1] !== token.seg + 1 || (position[2] ?? null) !== token.sub) throw Error('Wrong child or segment');
                }
              }
              if (lo && index === 0 && name !== 'gemara' && !name.includes('@') && sheet.carryIn[name] !== lo)
                throw Error('Wrong carry in ' + name);
              if (!Number.isFinite(page.faces[face]?.[1])) throw Error('Invalid face');
              ends[name] = hi;
              const size = page.faces[face][1];
              const box = { left, right, top: y - size * 0.92, bottom: y + size * 0.24 };
              const overlap = occupied.find(b => b.left < right && b.right > left && b.bottom > box.top && b.top < box.bottom);
              if (overlap) throw Error('Overlapping line boxes ' + JSON.stringify([overlap, box]));
              occupied.push(box);
            }
          }
        }
        if (!occupied.length) throw Error('Empty sheet');
      }
      const missingAnchors = expected.filter(e => !owners.has(e.segNum)).length;
      for (const [name, end] of Object.entries(ends)) {
        if (!name.includes('@') && end !== layer.streams[name].n) throw Error('Incomplete ' + name);
      }
      return { ...row, status: 'passed', sheets: layer.sheets.length,
        tokens: ends, notes: expected.length, missingAnchors, size: +layer.build.fit.size.toFixed(3), fill: +layer.build.fit.fill.toFixed(3),
        pd: 'license-restricted' };
    } catch (error) {
      return { ...row, status: 'failed', reason: error.message };
    }
  }));
}

// Chromium selection rectangles on the actual reader, including every sheet.
function verifyRenderedPage(row) {
  const diagnostics = window.__vilna.getDiagnostics();
  const words = document.querySelectorAll('.word[data-source]');
  const stats = {};
  let gaps = 0;
  for (const word of words) {
    const name = word.dataset.source;
    if ((stats[name] || 0) !== Number(word.dataset.token)) gaps++;
    stats[name] = (stats[name] || 0) + 1;
  }
  const keys = [...document.querySelectorAll('.ref-key')];
  const notes = [...document.querySelectorAll('.marg-note[id]')];
  const lines = [...document.querySelectorAll('.vl')];
  const range = document.createRange();
  const boxes = lines.map(line => {
    range.selectNodeContents(line);
    const rect = range.getBoundingClientRect();
    return { rect, region: line.closest('.vregion')?.dataset.vregion };
  });
  let collisions = 0;
  for (const [i, a] of boxes.entries()) {
    for (let j = 0; j < i; j++) {
      const b = boxes[j];
      if (a.region === b.region) continue;
      const dx = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
      const dy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
      if (dx > 1 && dy > 2) collisions++;
    }
  }
  const result = {
    reason: diagnostics.reason, sheets: diagnostics.sheets.length, stats, gaps, collisions,
    offSheet: diagnostics.safety.offSheet.length, apparatus: diagnostics.apparatusChecks,
    keys: keys.length, missing: keys.filter(key => !document.getElementById(key.dataset.target)).length,
    notes: notes.length, duplicateNotes: notes.length - new Set(notes.map(n => n.id)).size,
    missingAnchors: row.missingAnchors,
    minScale: Math.min(...lines.map(line => Number(line.dataset.sx || 1))),
  };
  const failures = [];
  if (!diagnostics.layerBuild?.fit) failures.push('Expected measured layer');
  if (gaps || Object.keys(stats).length !== Object.keys(row.tokens).length ||
      Object.keys(row.tokens).some(name => row.tokens[name] !== stats[name])) failures.push('Source coverage');
  if (result.offSheet || collisions) failures.push('Geometry');
  if (result.missing || result.duplicateNotes || result.notes !== row.notes ||
      result.keys !== row.notes - row.missingAnchors || !result.apparatus ||
      Object.values(result.apparatus).some(Boolean)) failures.push('Apparatus');
  return { ...result, failures };
}
