// Carry saved translation layouts over to corrected text.
//
//   node server/remap-translated-layouts.cjs --old <old data/offline> --out <directory> [tractate ...]
//   node server/remap-translated-layouts.cjs --old <old data/offline> --check [tractate ...]
//
// <old data/offline> holds the text the saved layouts were built from, e.g.
//   git archive <revision> data/offline | tar x -C <directory>
// Every saved token range is moved to the same words in the current text, using a
// word diff inside each segment. Geometry, faces and marks stay as they were.
// Pack the result with pack-translated-layouts.py <directory> and copy the .vlp files over.
// --check writes nothing and confirms that remapping the old text onto itself
// reproduces every saved layer.
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');
const { isDeepStrictEqual } = require('node:util');

const root = path.resolve(__dirname, '..');
require(path.join(root, 'vilna-daf.js'));
const { decodeVlpPair, layoutTokenStream, fnv1a64, tractateKey } = globalThis.VilnaDaf;
const layouts = path.join(root, 'data/vilna-layout');
const edition = JSON.parse(fs.readFileSync(path.join(layouts, 'index.json'), 'utf8')).default;

function reader(directory) {
  const stores = new Map(), streams = new Map();
  const store = at => {
    if (!stores.has(at)) {
      const file = path.join(directory, at + '.json.gz');
      stores.set(at, fs.existsSync(file) ? JSON.parse(gunzipSync(fs.readFileSync(file))) : null);
    }
    return stores.get(at);
  };
  return (at, block, lang) => {
    const key = [at, block, lang].join('|');
    if (!streams.has(key)) {
      const s = store(at), printed = block.startsWith('print.');
      const value = printed ? s?.print?.[block.slice(6)] : s?.langs?.[lang]?.[block];
      const tokens = value == null ? [] : layoutTokenStream(value);
      streams.set(key, { tokens, n: tokens.length, h: fnv1a64(tokens.map(t => t.text).join(' ')) });
    }
    return streams.get(key);
  };
}

// Longest common subsequence of two word lists, as matched index pairs.
function matches(a, b) {
  let lo = 0, ea = a.length, eb = b.length;
  while (lo < ea && lo < eb && a[lo] === b[lo]) lo++;
  while (ea > lo && eb > lo && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - lo, m = eb - lo, out = [];
  for (let i = 0; i < lo; i++) out.push([i, i]);
  if (n && m) {
    const w = m + 1, t = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) {
      t[i * w + j] = a[lo + i] === b[lo + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    }
    for (let i = 0, j = 0; i < n && j < m;) {
      if (a[lo + i] === b[lo + j]) out.push([lo + i++, lo + j++]);
      else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++;
      else j++;
    }
  }
  for (let i = ea, j = eb; i < a.length; i++, j++) out.push([i, j]);
  return out;
}

// boundary[i] is the position in `to` that corresponds to the gap before token i of `from`.
function boundaries(from, to) {
  const spans = tokens => {
    const map = new Map();
    tokens.forEach((t, i) => { if (!map.has(t.seg)) map.set(t.seg, [i, i]); map.get(t.seg)[1] = i + 1; });
    return map;
  };
  const a = spans(from), b = spans(to);
  const boundary = new Array(from.length + 1);
  let reached = 0;
  for (const [seg, [lo, hi]] of a) {
    const [left, right] = b.get(seg) || [reached, reached];
    const pairs = matches(from.slice(lo, hi).map(t => t.text), to.slice(left, right).map(t => t.text));
    pairs.unshift([-1, -1]);
    pairs.push([hi - lo, right - left]);
    for (let k = 1; k < pairs.length; k++) {
      const [i0, j0] = pairs[k - 1], [i1, j1] = pairs[k];
      // The gap after a matched word stays there; gaps inside a changed run are spaced evenly.
      for (let i = i0 + 1; i <= i1; i++) {
        const share = i1 - i0 > 1 ? (i - i0 - 1) / (i1 - i0 - 1) : 1;
        boundary[lo + i] = left + j0 + 1 + Math.round(share * (j1 - j0 - 1));
      }
    }
    reached = right;
  }
  boundary[0] = 0;
  boundary[from.length] = to.length;
  return boundary;
}

const refsOf = layer => {
  const out = new Map();
  for (const sheet of layer.sheets) for (const region of sheet.regions) for (const line of region?.lines || []) {
    for (const run of line[3]) for (const ref of run[1].r) {
      if (!out.has(ref[0])) out.set(ref[0], []);
      out.get(ref[0]).push(ref);
    }
  }
  return out;
};

const segsOf = (region, tokens, base) => {
  const segs = [];
  let offset = 0, last = null;
  for (const line of region.lines) for (const run of line[3]) for (const [name, lo, hi] of run[1].r) {
    for (let i = lo; i < hi; i++, offset++) {
      const t = tokens(name)[i];
      if (last && last.seg === t.seg && last.sub === t.sub) continue;
      segs.push(t.sub == null ? [offset, t.seg + base] : [offset, t.seg + base, t.sub]);
      last = t;
    }
  }
  return segs;
};

// Returns the layer for the text in `next`; throws when it cannot be carried over.
function remap(saved, at, lang, before, next, check = false) {
  const layer = structuredClone(saved);
  const pick = (read, name) => {
    const [block, neighbour] = name.split('@');
    return read(neighbour || at, block, layer.streams[name].lang || lang);
  };
  const maps = new Map();
  for (const [name, declared] of Object.entries(layer.streams)) {
    const a = pick(before, name), b = pick(next, name);
    if (a.n !== declared.n || a.h !== declared.h) throw Error('Old text does not match ' + name);
    if (!b.n) throw Error('No current text for ' + name);
    maps.set(name, a.h === b.h && a.n === b.n ? null : boundaries(a.tokens, b.tokens));
    declared.n = b.n;
    declared.h = b.h;
  }
  // Learn the numbering of the saved segment table before the ranges move.
  const old = name => pick(before, name).tokens;
  const bases = new Map();
  for (const sheet of layer.sheets) for (const region of sheet.regions) {
    if (!region?.segs) continue;
    const base = [0, 1].find(k => isDeepStrictEqual(segsOf(region, old, k), region.segs));
    // Five Berachot tables were off by a few words. Those are rebuilt from the text.
    if (base === undefined && check) throw Error('Segment table differs');
    bases.set(region, base ?? 0);
  }
  const at0 = (name, i) => maps.get(name) ? maps.get(name)[i] : i;
  for (const sheet of layer.sheets) for (const [name, from] of Object.entries(sheet.carryIn || {})) {
    if (from != null && maps.has(name)) sheet.carryIn[name] = at0(name, from);
  }
  for (const [name, refs] of refsOf(layer)) {
    if (!maps.get(name)) continue;
    refs.sort((x, y) => x[1] - y[1] || x[2] - y[2]);
    if (name.includes('@')) { for (const r of refs) { r[1] = at0(name, r[1]); r[2] = Math.max(r[1] + 1, at0(name, r[2])); } continue; }
    const total = layer.streams[name].n;
    const full = refs.filter(r => r[2] > r[1]);
    const cuts = full.map(r => at0(name, r[1]));
    if (cuts.length > total) throw Error('More lines than words in ' + name);
    cuts[0] = 0;
    cuts.push(total);
    // Keep at least one word on every saved line.
    for (let i = 1; i < cuts.length - 1; i++) cuts[i] = Math.max(cuts[i], cuts[i - 1] + 1);
    for (let i = cuts.length - 2; i > 0; i--) cuts[i] = Math.min(cuts[i], cuts[i + 1] - 1);
    for (const r of refs) if (r[2] === r[1]) r[1] = r[2] = at0(name, r[1]);
    full.forEach((r, i) => { r[1] = cuts[i]; r[2] = cuts[i + 1]; });
    for (const sheet of layer.sheets) if (sheet.carryIn?.[name] != null) {
      const first = sheet.regions.flatMap(r => r?.lines || []).flatMap(l => l[3]).flatMap(r => r[1].r).find(r => r[0] === name);
      if (first) sheet.carryIn[name] = first[1];
    }
  }
  for (const value of Object.values(layer.marginText || {})) for (const r of value.r || []) {
    const [name, lo, hi] = r;
    r[1] = at0(name, lo);
    r[2] = at0(name, hi);
  }
  const current = name => pick(next, name).tokens;
  for (const [region, base] of bases) region.segs = segsOf(region, current, base);
  return layer;
}

function main() {
  const args = process.argv.slice(2);
  const flag = name => { const i = args.indexOf(name); if (i < 0) return false; args.splice(i, 1); return true; };
  const check = flag('--check');
  const i = args.indexOf('--old');
  if (i < 0) throw Error('--old <directory> is required');
  const [, oldRoot] = args.splice(i, 2);
  const outIndex = args.indexOf('--out');
  if (!check && outIndex < 0) throw Error('--out <directory> is required without --check');
  const out = outIndex < 0 ? null : args.splice(outIndex, 2)[1];
  const offline = path.join(root, 'data/offline');
  const names = args.length ? args : fs.readdirSync(offline, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
  let bad = 0;
  for (const tractate of names) {
    const before = reader(path.join(oldRoot, tractate));
    const next = check ? before : reader(path.join(offline, tractate));
    const folder = path.join(layouts, edition, tractateKey(tractate));
    let seen = 0, changed = 0, failed = 0;
    for (const file of fs.readdirSync(folder)) {
      const m = file.match(/^(\d+[ab])\.([\w-]+)\.vlp$/);
      if (!m) continue;
      seen++;
      const pair = decodeVlpPair(JSON.parse(gunzipSync(fs.readFileSync(path.join(folder, file)))));
      const result = pair.map((layer, k) => {
        if (!layer.sheets.length) return layer;
        try {
          const got = remap(layer, m[1], m[2], before, next, check);
          if (check && !isDeepStrictEqual(got, layer)) throw Error('Identity remap differs');
          return got;
        } catch (error) {
          failed++;
          console.error(tractate, m[1], m[2], k ? 'combined' : 'classic', error.message);
          return layer;
        }
      });
      if (check || isDeepStrictEqual(result, pair)) continue;
      changed++;
      const dir = path.join(out, path.basename(folder));
      fs.mkdirSync(dir, { recursive: true });
      const stem = path.join(dir, file.slice(0, -4));
      fs.writeFileSync(stem + '.json', JSON.stringify(result[0]));
      fs.writeFileSync(stem + '.cm.json', JSON.stringify(result[1]));
    }
    bad += failed;
    console.log(tractate, seen + ' files,', changed + ' changed,', failed + ' failures');
  }
  if (bad) process.exitCode = 1;
}

if (require.main === module) main();
module.exports = { remap, boundaries, reader };
