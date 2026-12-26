// Runtime composition for classic layer/2. Only ranges, faces and geometry
// change. Combined layout and the two original packed members stay intact.
(function (global) {
  'use strict';

  function measure(family, size, weight) {
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fontKerning = 'none';
    ctx.textRendering = 'geometricPrecision';
    return text => ctx.measureText(text).width;
  }

  // Prefer a natural word break. A short line is preferable to forcing
  // punctuation apart or stretching a single space across the column.
  function breakLine(tokens, start, stop, width, space, size) {
    let end = start, used = 0;
    while (end < stop) {
      const word = tokens[end];
      if (end > start && (word.paragraph || word.stream !== tokens[start].stream)) break;
      const next = used + (end === start ? 0 : space) + word.width;
      if (end > start && next > width + Math.min(size * 0.05 * (end - start), width * 0.025)) break;
      used = next;
      end++;
    }
    if (end > start + 1 && end < stop &&
        (/^[,.;:!?»”’)\]]/.test(tokens[end].text) || /[¿¡«“‘(\[]$/.test(tokens[end - 1].text))) end--;
    return end;
  }

  const roles = ['gemara', 'inner', 'outer'];
  const median = values => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];

  // Use the Hebrew page's physical order and its modal central width. Reserve
  // a real gutter beyond the mapped margin columns, even on an empty margin.
  function frame(lp, margins) {
    const width = lp.page.w;
    const bounds = id => {
      const i = lp.regions.findIndex(region => region.id === id);
      const lines = lp.layers?.he?.regions[i]?.lines || [];
      return lines.length ? [median(lines.map(l => l[1])), median(lines.map(l => l[2]))] : null;
    };
    const inner = bounds('inner'), outer = bounds('outer'), gemara = bounds('gemara');
    const innerLeft = inner && outer ? inner[0] < outer[0] : lp.side === 'b';
    const left = Math.max(width * 0.13, (margins?.cols.L?.x1 || 0) + 10);
    const right = Math.min(width * 0.87, (margins?.cols.R?.x0 || width) - 10);
    const gutter = 10, span = right - left;
    const ratio = gemara ? (gemara[1] - gemara[0]) / span : 0.42;
    return {
      left, right, gutter, span, innerLeft, bottom: lp.page.h - 43,
      center: Math.max(0.4, Math.min(0.48, ratio)),
    };
  }

  // The saved regions establish which sources are in the edition. A secondary
  // commentary can move across columns in a tsplit/2 pack. Keep its first
  // column and concatenate its ranges in source order before assigning turns.
  function sources(lp, layer, read, widths, keys) {
    const queues = { gemara: [], inner: [], outer: [] };
    const streams = new Map();
    let catchword = null;
    for (const sheet of layer.sheets) {
      for (const [index, region] of sheet.regions.entries()) {
        if (!region) continue;
        const role = lp.regions[index].id;
        for (const line of region.lines || []) {
          for (const [face, ref] of line[3]) {
            for (const [name, lo, hi] of ref.r) {
              if (hi === lo) continue;
              if (name.includes('@')) {
                if (catchword || role !== 'catchword') throw Error('Unexpected catchword range');
                catchword = { index, face, name, lo, hi };
                continue;
              }
              if (!roles.includes(role)) throw Error('Unexpected translation region');
              if (!streams.has(name)) streams.set(name, { role, face, ranges: [] });
              streams.get(name).ranges.push([lo, hi]);
            }
          }
        }
      }
    }
    for (const [name, {role, face, ranges}] of streams) {
      const words = read(name);
      let cursor = 0;
      for (const [lo, hi] of ranges.sort((a, b) => a[0] - b[0])) {
        if (lo !== cursor || hi <= lo) throw Error('Invalid range in ' + name);
        cursor = hi;
      }
      if (cursor !== words.length) throw Error('Incomplete ' + name);
      const queue = queues[role];
      const hebrew = layer.streams[name].lang === 'he';
      const font = widths(role, hebrew, face);
      const space = font.normal(' ');
      let head = false;
      for (const [offset, token] of words.entries()) {
        const previous = words[offset - 1];
        const entry = !previous || token.seg !== previous.seg || token.sub !== previous.sub;
        if (entry) head = role !== 'gemara';
        const bold = head && /[\p{L}\p{N}]/u.test(token.text);
        if (bold) head = false;
        const keyCount = role === 'gemara' && entry ? keys[token.seg + 1] || 0 : 0;
        const advance = (bold ? font.bold : font.normal)(token.text);
        queue.push({ ...token, offset, stream: name, face, entry, bold, keyCount, space,
          width: advance + keyCount * 0.5, total: (queue.at(-1)?.total || 0) + advance + space + keyCount * 0.5 });
      }
    }
    if (!queues.gemara.length) throw Error('Missing Gemara');
    return { queues, catchword };
  }

  // Select a nearby whole entry, paragraph or sentence boundary. A carry
  // within a long entry retains its original child and opener identity.
  function cut(words, start, fraction, remaining) {
    if (!remaining || start >= words.length) return words.length;
    const target = words.at(-1).total * fraction;
    let end = start + 1;
    while (end < words.length && words[end - 1].total < target) end++;
    const last = Math.max(start + 1, words.length - remaining);
    let chosen = Math.min(end, last), best = Infinity;
    for (let i = Math.max(start + 1, end - 12); i <= Math.min(last, end + 12); i++) {
      const before = words[i - 1], after = words[i];
      const cost = Math.abs(before.total - target) + (after?.entry ? 0 : after?.paragraph ? 1 :
        /[.!?。։׃]["'”’»)]?$/.test(before.text) ? 2 : 5);
      if (cost < best) { best = cost; chosen = i; }
    }
    return chosen;
  }

  function compose(queues, frame, count, size, chapter, shoulder) {
    const { left, right, span, gutter, innerLeft, bottom } = frame;
    const sizes = { gemara: size, inner: size * 0.78, outer: size * 0.78 };
    const start = { gemara: 0, inner: 0, outer: 0 };
    const sheets = [];
    const sides = innerLeft ? ['inner', 'outer'] : ['outer', 'inner'];
    // A single unbreakable word can determine one shoulder. Widen only
    // that side, retaining at least 35% of the frame for the center.
    const nominal = (span * (1 - shoulder) - 2 * gutter) / 2;
    const extra = sides.map(role => Math.max(0, (frame.longest?.[role] || 0) * sizes[role] - nominal));
    const factor = Math.min(1, span * (shoulder - 0.35) / (extra[0] + extra[1] || 1));
    const [leftWidth, rightWidth] = extra.map(x => nominal + x * factor);
    const middle = (left + right) / 2;
    const top = 48;
    const pitch = size * 1.29;
    const commPitch = sizes.inner * 1.24;
    let maxDepth = 0, minDepth = Infinity;
    for (let j = 0; j < count; j++) {
      const stop = {};
      for (const role of roles) stop[role] = cut(queues[role], start[role], (j + 1) / count, count - j - 1);
      const pos = { ...start };
      const lines = { gemara: [], inner: [], outer: [] };
      const y = { inner: top, outer: top, gemara: top };
      const opening = j === 0 && chapter;
      const keyRow = opening && queues.gemara[0].keyCount > 0;
      const cap = Math.min(5, Math.max(2, Math.round(65 / commPitch)));
      const capEnd = top + cap * commPitch;
      const box = opening ? [left + leftWidth + gutter, capEnd + 4, right - rightWidth - gutter, capEnd + 62] : null;
      const ready = opening ? box[3] + (keyRow ? 23 : 6) : capEnd + 4;
      const active = role => pos[role] < stop[role];
      const pending = () => roles.filter(active);
      if (!pending().length) return null;
      if (active('gemara') && (opening || active('inner') || active('outer'))) y.gemara = ready;
      while (pending().length) {
        const live = pending();
        const role = live.reduce((a, b) => y[a] <= y[b] ? a : b);
        const words = queues[role], at = pos[role], word = words[at];
        const fs = sizes[role], step = role === 'gemara' ? pitch : commPitch;
        const heading = at > start[role] && word.offset === 0;
        if (heading) y[role] += step;
        const above = role !== 'gemara' && active('gemara') && y[role] < capEnd - 0.01;
        const neighbors = live.filter(r => r !== 'gemara');
        const leftSide = role === sides[0];
        let x0 = left, x1 = right;
        if (above || !active('gemara')) {
          if (neighbors.length === 2) {
            if (leftSide) x1 = middle - gutter / 2;
            else x0 = middle + gutter / 2;
          }
        } else if (role === 'gemara') {
          if (active(sides[0])) x0 += leftWidth + gutter;
          if (active(sides[1])) x1 -= rightWidth + gutter;
        } else if (leftSide) x1 = left + leftWidth;
        else x0 = right - rightWidth;
        const end = breakLine(words, at, stop[role], (x1 - x0) / fs, word.space, 1);
        const baseline = y[role] + 0.82 * step;
        lines[role].push({ at, end, x0, x1, baseline, heading });
        pos[role] = end;
        y[role] += step;
        if (!active(role)) {
          // Before a lane releases its space, both its last occupied row
          // and the chapter frame must clear the surviving lane.
          const clear = Math.max(y[role], opening && role === 'gemara' ? ready : 0);
          for (const other of pending()) {
            if (role === 'gemara' || other === 'gemara' || !active('gemara') || above)
              y[other] = Math.max(y[other], clear + 3);
          }
        }
      }
      const depth = Math.max(...Object.values(y)) - top;
      maxDepth = Math.max(maxDepth, depth);
      minDepth = Math.min(minDepth, depth);
      sheets.push({ lines, box, keyRow, depth });
      Object.assign(start, stop);
    }
    return { sheets, sizes, maxDepth, minDepth, fill: minDepth / (bottom - top) };
  }

  function fit({ lp, layer, read, widths, keys, margins }) {
    const { queues, catchword } = sources(lp, layer, read, widths, keys);
    const geometry = frame(lp, margins);
    geometry.longest = {};
    for (const role of ['inner', 'outer']) {
      geometry.longest[role] = queues[role].reduce((max, token) => Math.max(max, token.width), 0);
    }
    const chapter = !!layer.sheets[0].box;
    const height = geometry.bottom - 48;
    const area = roles.reduce((sum, role) => sum + (queues[role].at(-1)?.total || 0) *
      (role === 'gemara' ? 1.29 : 0.78 ** 2 * 1.24), 0);
    const minimum = layer.lang === 'ko' ? 11.75 : 10.25;
    const maximum = layer.lang === 'ko' ? 16.5 : 17.5;
    const estimate = Math.ceil(area * minimum ** 2 / (geometry.span * height * 0.91));
    let count = Math.max(1, Math.min(layer.sheets.length, estimate + 1));
    let best;
    while (!best) {
      for (const shoulder of [geometry.center, 0.43, 0.47]) {
        let lo = minimum, hi = maximum;
        for (let i = 0; i < 8; i++) {
          const size = i === 0 ? lo : (lo + hi) / 2;
          const trial = compose(queues, geometry, count, size, chapter, shoulder);
          if (!trial || trial.maxDepth > height) {
            if (i === 0) break;
            hi = size;
          } else {
            lo = size;
            if (!best || trial.fill > best.fill) best = trial;
          }
        }
      }
      if (best) break;
      if (++count > layer.streams.gemara.n + 1) throw Error('No readable sheet fit');
    }
    const faces = layer.faces.map(face => face.slice());
    const sheets = best.sheets.map(({ lines, box, keyRow }, j) => {
      const regions = lp.regions.map(() => null);
      const marks = [], carryIn = {};
      for (const role of roles) {
        if (!lines[role].length) continue;
        const words = queues[role], index = lp.regions.findIndex(r => r.id === role);
        const segs = [], body = [];
        let offset = 0;
        for (const line of lines[role]) {
          const { at, end, baseline, x0, x1, heading } = line;
          const first = words[at];
          const face = faces[first.face];
          const size = best.sizes[role];
          face[1] = /^['"]/.test(face[0]) ? size : size / layer.build.k;
          if (role !== 'gemara' && (!offset || heading)) {
            const cont = first.offset > 0;
            carryIn[first.stream] = cont ? first.offset : null;
            marks.push(heading
              ? { t: 'head', region: role, block: first.stream, x: [x0, x1], y: baseline - size * 2,
                size: size * 0.72, h: size, cont }
              : { t: 'title', region: role, block: first.stream, x0, cont });
          }
          for (let i = at; i < end; i++, offset++) {
            const token = words[i];
            if (!offset || token.entry) segs.push(token.sub == null
              ? [offset, token.seg + 1] : [offset, token.seg + 1, token.sub]);
          }
          body.push([baseline, x0, x1, [[first.face, { r: [[first.stream, first.offset, first.offset + end - at]] }]]]);
        }
        regions[index] = { lines: body, segs };
      }
      if (catchword && j === count - 1) {
        const { index, face, name, lo, hi } = catchword;
        regions[index] = { lines: [[lp.page.h - 23, geometry.left, geometry.right, [[face, { r: [[name, lo, hi]] }]]]] };
      }
      return { regions, carryIn, marks, box, keyRow };
    });
    return { ...layer, faces, sheets, build: { ...layer.build, N: count,
      fit: { version: 1, size: best.sizes.gemara, fill: best.fill } } };
  }

  global.VilnaFit = { measure, breakLine, fit };
})(typeof window === 'undefined' ? globalThis : window);
