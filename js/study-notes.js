// Hebrew study apparatus. Keep the store's note index even when an anchor
// spans amudim or the referenced segment has no visible words on this page.
(function (root) {
  'use strict';
  const titles = { mesoretHaShas: 'מסורת הש״ס', einMishpat: 'עין משפט', torahOr: 'תורה אור' };

  function attach({ store, sheets, plan, options, sources }) {
    const [w, h] = plan.dimensions;
    const at = String(options.page) + options.side;
    const anchors = new Map();
    const records = [];
    plan.sourcesUsed = [];
    plan.apparatusUsed = [];
    for (const [block, stream] of Object.entries(plan.streams)) {
      if (stream.tokenCount) plan.sourcesUsed.push({ block, ...sources[block].meta });
    }
    sheets.forEach((sheet, index) => {
      plan.sheets[index].notes = [];
      for (const word of sheet.querySelectorAll('.word[data-source="gemara"]')) {
        const seg = Number(word.dataset.segment);
        if (!anchors.has(seg)) anchors.set(seg, { index, word });
      }
    });

    // Use the first segment of the range on this amud, not an earlier
    // amud's segment number. Keep the complete reference with the entry.
    for (const [block, title] of Object.entries(titles)) {
      const src = store.apparatusSources?.[block]?.he;
      const notes = store.apparatus?.he?.[block];
      if (!src?.show || (options.settings?.licenseMode === 'pd' && src.special) || !notes?.length) continue;
      plan.apparatusUsed.push({ block, ...src });
      for (const note of notes) {
        const link = store.page.links?.[block]?.[note.i];
        const anchor = link?.anchorRef || '';
        const match = [...anchor.matchAll(/(\d+[ab]):(\d+)/g)].find((m) => m[1] === at);
        const seg = match ? Number(match[2]) - 1 : null;
        const owner = anchors.get(seg);
        const id = 'note-' + block + '-' + note.i;
        const entry = document.createElement('div');
        entry.className = 'marg-note';
        entry.id = id;
        entry.dataset.anchor = anchor;
        entry.title = [anchor, note.ref, note.verse].filter(Boolean).join('\n');
        const key = document.createElement('b');
        if (owner) {
          const target = 'study-seg-' + seg;
          owner.word.id = target;
          entry.dataset.seg = seg + 1;
          key.className = 'ref-key';
          key.dataset.target = target;
          key.dataset.seg = seg + 1;
          key.textContent = String(seg + 1) + ' ';
          key.style.cursor = 'pointer';
          // The surrounding citation opens the context sidebar and stops
          // bubbling. Its segment number jumps back to the Gemara instead.
          key.addEventListener('click', (event) => {
            event.stopPropagation();
            owner.word.scrollIntoView({ behavior: 'smooth', block: 'center' });
            owner.word.classList.add('hl-flash');
            setTimeout(() => owner.word.classList.remove('hl-flash'), 1500);
          });
        }
        entry.append(key, note.short || note.ref || link?.sourceHeRef || '');
        records.push({
          entry,
          title,
          owner: owner?.index ?? 0,
          identity: { id, anchor, seg, linked: !!owner, block, i: note.i },
        });
      }
    }
    if (!records.length) return;
    // One layout read for the complete list. The reference rail is measured
    // in the same coordinate system as the body and reserves its own gutter.
    const rail = document.createElement('aside');
    rail.className = 'study-notes';
    rail.dir = 'rtl';
    Object.assign(rail.style, {
      position: 'absolute',
      top: '41px',
      width: w * 0.108 + 'px',
      font: '400 ' + w * 0.0118 + 'px/1.17 var(--font-gemara)',
      overflowWrap: 'anywhere',
      textAlign: 'right',
    });
    const heading = document.createElement('div');
    heading.style.cssText = 'font-weight:700;text-align:center;border-bottom:1px solid;margin-bottom:2px';
    const probe = rail.cloneNode();
    probe.style.visibility = 'hidden';
    heading.textContent = titles.mesoretHaShas;
    probe.append(heading, ...records.map((r) => r.entry));
    document.body.append(probe);
    try {
      for (const r of records) r.height = r.entry.offsetHeight + 1.5;
    } finally {
      probe.remove();
    }
    const rails = sheets.map(() => rail.cloneNode());
    const room = sheets.map(() => h * 0.87);
    const last = [];
    const bodyCount = sheets.length;
    const continuation = rail.cloneNode();
    continuation.style.width = w * 0.76 + 'px';
    continuation.style.fontSize = w * 0.017 + 'px';
    for (const record of records) {
      const { entry, title, owner, identity, height } = record;
      let index = owner;
      const required = () =>
        (index < bodyCount ? height : record.contHeight) + (last[index] === title ? 0 : w * 0.018 + 4);
      while (index < room.length && room[index] < required()) index++;
      if (index === room.length) {
        // References retain their targets when the owning margin overflows.
        const sheet = sheets[0].cloneNode(false);
        sheet.classList.add('apparatus-cont');
        sheets.push(sheet);
        plan.sheets.push({
          sheet: index + 1,
          notes: [],
          apparatusOnly: true,
          carryIn: plan.sheets[bodyCount - 1].carryOut,
          carryOut: plan.sheets[bodyCount - 1].carryOut,
          regions: {},
        });
        room.push(h * 0.87);
        if (index === bodyCount) {
          // The detached probe still contains every unplaced reference.
          // Measure those again at the larger continuation-page type size.
          probe.style.width = continuation.style.width;
          probe.style.fontSize = continuation.style.fontSize;
          document.body.append(probe);
          try {
            for (const r of records) {
              if (r.entry.parentNode === probe) r.contHeight = r.entry.offsetHeight + 1.5;
            }
          } finally {
            probe.remove();
          }
        }
        rails.push(continuation.cloneNode());
      }
      room[index] -= required();
      if (last[index] !== title) {
        const head = heading.cloneNode();
        head.textContent = title;
        rails[index].append(head);
        last[index] = title;
      }
      rails[index].append(entry);
      plan.sheets[index].notes.push({ ...identity, owner });
    }
    rails.forEach((node, index) => {
      if (node.childElementCount) sheets[index].append(node);
    });
  }
  root.VilnaStudyNotes = { attach };
})(window);
