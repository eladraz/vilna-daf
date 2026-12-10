// Run from any directory with node server/check-translated-layouts.cjs [tractate].
const fs = require('node:fs');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const root = path.resolve(__dirname, '..');
require(path.join(root, 'vilna-daf.js'));
const { decodeVlpPair, layoutTokenStream, fnv1a64, tractateKey } = globalThis.VilnaDaf;
const offline = path.join(root, 'data/offline');
const layouts = path.join(root, 'data/vilna-layout');
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const edition = read(path.join(layouts, 'index.json')).default;
const packed = read(path.join(layouts, edition, 'profile.json')).translationPacking === 'vlp1';
const utf8 = new TextDecoder('utf-8', { fatal: true });
const modes = ['classic', 'combined'];

function checkTractate(tractate) {
  const directory = path.join(offline, tractate);
  const sourceFiles = new Map();
  for (const filename of fs.readdirSync(directory)) {
    const match = filename.match(/^(\d+[ab])\.json(\.gz)?$/);
    if (!match) continue;
    const [, at, compressed] = match;
    if (compressed || !sourceFiles.has(at)) sourceFiles.set(at, filename);
  }
  const stores = new Map();
  const signatures = new Map();
  const folder = path.join(layouts, edition, tractateKey(tractate));
  let checked = 0;
  let failures = 0;

  function store(at) {
    if (!stores.has(at)) {
      const filename = sourceFiles.get(at);
      if (!filename) throw Error('Missing source for ' + at);
      const file = path.join(directory, filename);
      const source = filename.endsWith('.gz')
        ? JSON.parse(utf8.decode(gunzipSync(fs.readFileSync(file))))
        : read(file);
      stores.set(at, source);
    }
    return stores.get(at);
  }

  function signature(at, block, language) {
    const key = [at, block, language].join('|');
    if (!signatures.has(key)) {
      const s = store(at);
      const printed = block.startsWith('print.');
      const name = printed ? block.slice(6) : block;
      const entry = printed ? s.printSources?.[name] : s.sources?.[name]?.[language];
      const value = printed ? s.print?.[name] : s.langs?.[language]?.[name];
      const words = entry?.show ? layoutTokenStream(value).map(t => t.text) : [];
      signatures.set(key, { n: words.length, h: fnv1a64(words.join(' ')) });
    }
    return signatures.get(key);
  }

  function checkLayer(layer, at, lang, mode) {
    if (!layer.sheets?.length || layer.lang !== lang || layer.daf + layer.side !== at ||
        (layer.build?.mode || 'classic') !== mode) throw Error('Wrong page or layout mode');
    for (const [name, declared] of Object.entries(layer.streams)) {
      const [block, neighbor] = name.split('@');
      const actual = signature(neighbor || at, block, declared.lang || lang);
      if (!actual.n || actual.n !== declared.n || actual.h !== declared.h) {
        throw Error('Stale or unavailable source ' + name);
      }
    }

    // A combined stream can pass from one physical column to the other.
    // Order its token ranges by source position before looking for gaps.
    const ranges = new Map();
    for (const sheet of layer.sheets) {
      for (const region of sheet.regions) {
        for (const line of region?.lines || []) {
          for (const run of line[3] || []) {
            for (const [stream, start, end] of run[1]?.r || []) {
              if (!layer.streams[stream] || !Number.isInteger(start) || !Number.isInteger(end) ||
                  start < 0 || end < start || end > layer.streams[stream].n) {
                throw Error('Invalid token range in ' + stream);
              }
              if (start === end || stream.includes('@')) continue;
              if (!ranges.has(stream)) ranges.set(stream, []);
              ranges.get(stream).push([start, end]);
            }
          }
        }
      }
    }
    if (!ranges.has('gemara')) throw Error('Missing Gemara');
    if (tractate !== 'Berachot') {
      const blocks = ['rashi', 'tosafot', 'rabbeinuChananel', 'gilyonHaShas', 'ravNissimGaon'];
      if (mode === 'combined') blocks.push('steinsaltz');
      for (const name of blocks) {
        if (!signature(at, name, lang).n) continue;
        if (!layer.streams[name] || layer.streams[name].lang === 'he' ||
            (!ranges.has(name) && !layer.marginText?.[name]?.r?.length)) {
          throw Error('Missing available translation for ' + name);
        }
      }
    }
    for (const [stream, intervals] of ranges) {
      let next = 0;
      for (const [start, end] of intervals.sort((a, b) => a[0] - b[0])) {
        if (start !== next) throw Error('Gap or duplicate in ' + stream + ' at token ' + next);
        next = end;
      }
      if (next !== layer.streams[stream].n) throw Error('Incomplete ' + stream);
    }
  }

  for (const at of sourceFiles.keys()) {
    for (const lang of Object.keys(store(at).langs)) {
      if (lang === 'he' || !signature(at, 'gemara', lang).n) continue;
      const file = path.join(folder, at + '.' + lang);
      let pair;
      if (packed) {
        try {
          const bytes = gunzipSync(fs.readFileSync(file + '.vlp'));
          pair = decodeVlpPair(JSON.parse(utf8.decode(bytes)));
        } catch (error) {
          console.error(tractate, at, lang, error.message);
          checked += modes.length;
          failures += modes.length;
          continue;
        }
      }
      for (const [index, mode] of modes.entries()) {
        checked++;
        try {
          const layer = packed ? pair[index] : read(file + (mode === 'combined' ? '.cm.json' : '.json'));
          checkLayer(layer, at, lang, mode);
        } catch (error) {
          console.error(tractate, at, lang, mode, error.message);
          failures++;
        }
      }
    }
  }
  console.log(tractate, checked + ' layouts checked,', failures + ' failures');
  if (failures) process.exitCode = 1;
}

const requested = process.argv.slice(2);
const names = fs.readdirSync(offline, { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name);
for (const tractate of requested.length ? requested : names) {
  if (!names.includes(tractate)) throw Error('Unknown tractate ' + tractate);
  checkTractate(tractate);
}
