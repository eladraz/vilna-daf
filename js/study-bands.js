// Compose an amud at one common scale. Coordinates are in the study sheet's
// intrinsic CSS pixels. Only the reader scales the finished sheets for display.
(function (root) {
  'use strict';

  const ids = ['gemara', 'rashi', 'steinsaltz', 'tosafot'];
  const map = (fn) => Object.fromEntries(ids.map((id) => [id, fn(id)]));

  function metrics(tokens, family, weight, boldWeight, squareOpenings) {
    const measure = (bold) => {
      const face = bold && squareOpenings ? 'FrankRuhl' : family;
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.font = (bold ? boldWeight : weight) + ' 100px ' + face;
      return (text) => ctx.measureText(text).width / 100;
    };
    const regular = measure(false),
      strong = measure(true);
    const space = regular(' ');
    // Keep these multipliers in sync with the study word styles.
    const widths = tokens.map((t, i) => {
      const scale = t.boxed ? 2.1 : t.large ? 1.25 : t.lead ? (i ? 1.08 : 1.38) : 1;
      return (t.bold ? strong : regular)(t.text) * scale;
    });
    const prefix = [0];
    for (const width of widths) prefix.push(prefix.at(-1) + width + space);
    return { widths, space, prefix };
  }

  // Find a nearby entry or sentence boundary without pushing a disproportionate
  // amount of text to a later turn. All ranges remain in source coordinates.
  function boundary(tokens, prefix, fraction, start) {
    const n = tokens.length;
    if (fraction === 1 || start >= n) return n;
    const target = prefix[n] * fraction;
    let end = start;
    while (end < n && prefix[end] < target) end++;
    let score = Infinity,
      cut = end;
    for (let j = Math.max(start + 1, end - 10); j <= Math.min(n - 1, end + 10); j++) {
      const a = tokens[j - 1],
        b = tokens[j];
      const penalty =
        b.seg !== a.seg || b.sub !== a.sub ? 0 : b.paragraph || /[.!?:׃]$/.test(a.text) ? 6 : 14;
      const distance = penalty + Math.abs(prefix[j] - target);
      if (distance < score) {
        score = distance;
        cut = j;
      }
    }
    return cut;
  }

  // A wider line must clear both columns. Spread the fraction of a line
  // left by the other column across the preceding baselines, keeping the
  // first baseline fixed and never moving text outside its original lane.
  function closeGaps(lines) {
    for (const id of ids) {
      const rows = lines.filter((line) => line.id === id);
      let start = 0;
      for (let i = 1; i < rows.length; i++) {
        const prev = rows[i - 1],
          row = rows[i];
        if (prev.w === row.w) continue;
        const gap = row.y - prev.y - prev.h;
        if (row.w > prev.w && gap > 0.1 && i - start > 1) {
          const step = Math.min(gap / (i - start - 1), prev.h * 0.12);
          for (let j = start + 1; j < i; j++) rows[j].y += (j - start) * step;
        }
        start = i;
      }
    }
  }

  function compose({ streams, vocalized, side, w, h, family, weight, boldWeight }) {
    const m = map((id) =>
      metrics(streams[id], family[id], weight[id], boldWeight[id], id === 'rashi' || id === 'tosafot'),
    );
    const ratios = { gemara: 1.33, rashi: 1, steinsaltz: 0.98, tosafot: 1 };
    const gutter = w * 0.008;
    const left = w * (side === 'a' ? 0.148 : 0.035),
      width = w * 0.817;
    const half = (width - gutter) / 2;
    const top = 41,
      bottom = h - 50;
    const innerRight = side === 'a';
    const extent = (id) => m[id].prefix.at(-1);
    const area = ids.reduce((a, id) => a + extent(id) * ratios[id] ** 2 * 1.17, 0);

    function layout(start, end, sizes, centerRatio) {
      const pos = { ...start },
        lines = [];
      const live = (id) => pos[id] < end[id];
      // The two commentary columns share baselines even with different faces.
      const pitch = (id) => (id === 'gemara' ? sizes.gemara * (vocalized ? 1.32 : 1.13) : sizes.rashi * 1.19);
      const inner = 'rashi',
        outer = 'steinsaltz',
        gem = 'gemara',
        tos = 'tosafot';
      const lane = (width * (1 - centerRatio)) / 2 - gutter;
      const next = map(() => top);
      const put = (id, x, span) => {
        const { widths, space } = m[id];
        const size = sizes[id],
          base = pitch(id),
          lo = pos[id];
        const heading = id === tos && lo === start[id];
        const y = next[id] + (heading ? Math.max(25, base) + 4 : 0);
        const tokens = streams[id];
        const opening = tokens[lo].boxed || tokens[lo].prefixLabel;
        let dy = opening ? size * 4.1 : base;
        let used = 0;
        while (live(id)) {
          const i = pos[id],
            word = widths[i] + (i === lo ? 0 : space);
          // A small reduction in spacing often fits the next word and
          // avoids a row of stretched gaps in a narrow commentary lane.
          if (i > lo && used + word > span / size - 0.06 + (i - lo) * 0.045) break;
          if (i > lo && tokens[i].boxed && !opening) break;
          if (!opening && (tokens[i].large || (tokens[i].lead && i === 0))) dy = size * 1.52;
          used += word;
          pos[id]++;
          if (opening && tokens[i].boxed) break;
        }
        const gaps = pos[id] - lo - 1;
        const slack = (span - used * size - 0.6) / Math.max(1, gaps);
        // Let the browser distribute positive space using the actual shaped glyphs.
        // Only a source ending may have a short last line, never a sheet turn.
        const justify = !opening && gaps > 0 && pos[id] < tokens.length;
        const spacing = opening ? 0 : Math.min(0, slack);
        lines.push({
          id,
          lo,
          hi: pos[id],
          x,
          y,
          w: span,
          h: dy,
          heading,
          headingHeight: Math.max(25, base),
          justify,
          spacing,
        });
        next[id] = y + dy;
      };
      const flank = (id, span) => {
        const right = (id !== outer) === innerRight;
        put(id, right ? left + width - span : left, span);
      };

      // Rashi and Tosafot share the binding-side column. The cursor stays
      // at the foot of Rashi when Tosafot starts, even alongside the Gemara.
      const innerSource = () => (live(inner) ? inner : tos);
      const hasInside = () => live(inner) || live(tos);
      let inside = top,
        outside = top;
      const putInside = (span) => {
        const id = innerSource();
        next[id] = inside;
        flank(id, span);
        inside = next[id];
      };
      if (live(gem)) {
        // When Rashi is absent, give the Tosafot heading and first line
        // the same width as the opening lines across from them.
        if (!live(inner) && live(tos)) putInside(half);
        else for (let row = 0; row < 3 && live(inner); row++) putInside(half);
        for (let row = 0; row < 3 && live(outer); row++) flank(outer, half);
        outside = next[outer];
        next[gem] = Math.max(inside, outside) + 2;
        while (live(gem)) {
          const inset = lane + gutter;
          const a = (innerRight ? live(outer) : hasInside()) ? inset : 0;
          const b = (innerRight ? hasInside() : live(outer)) ? inset : 0;
          put(gem, left + a, width - a - b);
          while (hasInside() && inside < next[gem]) putInside(lane);
          while (live(outer) && next[outer] < next[gem]) flank(outer, lane);
          outside = next[outer];
          if (!hasInside()) next[gem] = Math.max(next[gem], inside + 2);
          if (!live(outer)) next[gem] = Math.max(next[gem], outside + 2);
        }
      }
      inside = Math.max(next[gem] + 2, inside);
      outside = Math.max(next[gem] + 2, outside);
      let split = true;
      while (hasInside() || live(outer)) {
        const id = innerSource();
        if (live(id) && live(outer)) {
          const chosen = inside <= outside ? id : outer;
          next[chosen] = Math.min(inside, outside);
          flank(chosen, half);
          if (chosen === outer) outside = next[chosen];
          else inside = next[chosen];
        } else {
          const chosen = live(id) ? id : outer;
          // Square opening words extend slightly beyond the Rashi line box.
          // Clear the other column only where the two halves first merge.
          next[chosen] = Math.max(inside, outside) + (split ? 2 : 0);
          split = false;
          put(chosen, left, width);
          inside = outside = next[chosen];
        }
      }
      return { lines, carryIn: start, carryOut: end, depth: Math.max(inside, outside) };
    }

    // Prefer keeping each opening with its Gemara. The combined measured
    // area can be very uneven per segment, especially for a long Tosafot.
    // If a whole group cannot fit, let that entry carry across the cut.
    const segmentEnds = streams.gemara.flatMap((t, i, a) => (a[i + 1]?.seg === t.seg ? [] : [t.seg]));
    const cursor = map(() => 0);
    const groups = segmentEnds.map((seg) => {
      for (const id of ids) {
        while (streams[id][cursor[id]]?.seg <= seg) cursor[id]++;
      }
      const cost = ids.reduce((a, id) => a + m[id].prefix[cursor[id]] * ratios[id] ** 2 * 1.17, 0);
      return { cut: { ...cursor }, fraction: cost / area };
    });
    const minimum = w * 0.0126;
    let count = Math.max(1, Math.floor((area * minimum ** 2) / (width * (bottom - top))));
    for (; count <= 200; count++) {
      const cuts = [map(() => 0)];
      for (let j = 1; j <= count; j++) {
        cuts.push(map((id) => boundary(streams[id], m[id].prefix, j / count, cuts.at(-1)[id])));
      }
      const aligned = cuts.map((cut, j) => {
        if (!j || j === count) return cut;
        const near = groups.reduce((a, b) =>
          Math.abs(a.fraction - j / count) < Math.abs(b.fraction - j / count) ? a : b,
        );
        return Math.abs(near.fraction - j / count) < 0.16 / count ? near.cut : cut;
      });
      const ordered = aligned.every((cut, j) => !j || ids.every((id) => cut[id] >= aligned[j - 1][id]));
      const variants = ordered && aligned.some((cut, j) => cut !== cuts[j]) ? [aligned, cuts] : [cuts];
      let best;
      for (const turns of variants)
        for (const center of [0.48, 0.44, 0.52]) {
          let low = minimum,
            high = w * 0.016;
          for (let step = 0; step < 8; step++) {
            const scale = step ? (low + high) / 2 : low;
            const sizes = map((id) => scale * ratios[id]);
            const pages = turns.slice(1).map((end, i) => layout(turns[i], end, sizes, center));
            if (pages.some((p) => p.depth > bottom || !p.lines.length)) {
              if (!step) break;
              high = scale;
            } else {
              low = scale;
              const score =
                Math.min(...pages.map((p) => p.depth)) / bottom +
                scale / minimum +
                (turns === aligned ? 0.18 : 0);
              if (!best || score > best.score) best = { pages, sizes, score };
            }
          }
        }
      if (best) {
        for (const page of best.pages) closeGaps(page.lines);
        return best;
      }
    }
    throw Error('Study pagination exceeded 200 sheets');
  }

  root.VilnaBands = { compose };
})(window);
