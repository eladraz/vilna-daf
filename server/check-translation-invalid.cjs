// Negative checks use disposable copies of the real Korean opening.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { gunzipSync } = require('node:zlib');
require('../vilna-daf.js');
require('../js/translation-fit.js');

const read = path => JSON.parse(gunzipSync(readFileSync(join(__dirname, '..', 'data', path))));
const folder = 'vilna-layout/vilna-ref1/Berachot/';
const lp = read(folder + '2a.json.gz');
const [layer] = VilnaDaf.decodeVlpPair(read(folder + '2a.ko.vlp'));
const store = read('offline/Berachot/2a.json.gz');
const stores = { '2b': read('offline/Berachot/2b.json.gz') };
const readStream = name => VilnaDaf.layoutTokenStream(store.langs.ko[name]);
const normal = text => text.length * 0.8;
// The range validator is independent of the font. Supply deterministic
// synthetic advances to keep these source rejection tests browser-free.
const fit = source => VilnaFit.fit({
  lp, layer: source, keys: {}, read: readStream, widths: () => ({ normal, bold: normal }),
});
const gemaraLines = source => source.sheets[0].regions
  .find(r => r?.lines?.[0]?.[3]?.[0]?.[1]?.r?.[0]?.[0] === 'gemara').lines;
for (const mutate of [
  lines => lines.shift(),
  lines => lines.push(lines[0]),
  lines => lines[1][3][0][1].r[0][1]++,
]) {
  const copy = structuredClone(layer);
  mutate(gemaraLines(copy));
  assert.throws(() => fit(copy), /Invalid range in gemara/);
}
const clean = fit(layer);
const hydrate = source => VilnaDaf._internals.hydrateLayer2(lp, source, 'ko', clean, { stores });
assert.ok(hydrate(store).sheets.length);
for (const mutate of [
  source => { source.langs.ko.gemara[0] += 'changed'; },
  source => { source.sources.gemara.ko.show = false; },
]) {
  const copy = structuredClone(store);
  mutate(copy);
  assert.equal(hydrate(copy).layoutUnusable, true);
}
console.log('Rejected dropped, duplicated and shifted ranges, stale text and hidden sources.');
