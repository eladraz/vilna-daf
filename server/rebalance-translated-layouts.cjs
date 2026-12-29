// Spread overfull lines of saved combined layouts over the neighbouring lines.
//
//   node server/rebalance-translated-layouts.cjs <list file> <output directory>
//
// The list has one layout per line, e.g. Bava_Kamma/63b.fr.vlp. After a text
// correction a paragraph can outgrow its saved lines. This keeps every line slot
// and rebreaks each stream across the whole amud, with fonts measured in
// Chromium. If the words still do not fit, the type shrinks by up to 6%,
// then the Gemara continues at full width in the free space at the foot of the
// last sheet, and as a last resort the type shrinks by up to 15%.
// Needs the playwright package (set NODE_PATH for a global install).
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { gunzipSync } = require('node:zlib');

const root = path.resolve(__dirname, '..');

async function rebalance({ layer, store, edition, extra = 0, scales = [1, 0.97, 0.94] }) {
  const { buildKeyIndex } = VilnaDaf._internals;
  const lang = layer.lang;
  const family = lang === 'ko' ? "'VilnaKR', 'VilnaExtra', 'VilnaCyrFrank', 'FrankRuhl', 'RashiScript'"
    : lang === 'yi' ? "'VilnaExtra', 'FrankRuhl', 'RashiScript'"
      : "'VilnaExtra', 'VilnaCyrFrank', 'FrankRuhl', 'RashiScript'";
  const gemaraWeight = lang === 'ko' ? 600 : lang === 'yi' ? edition : 500;
  const model = { ...store.page, settings: { ...VilnaDaf.DEFAULT_SETTINGS, textLang: lang },
    apparatus: store.apparatus, apparatusSources: store.apparatusSources };
  const keys = {};
  for (const block of Object.values(buildKeyIndex(model))) for (const { segNum } of block.entries) keys[segNum] = (keys[segNum] || 0) + 1;
  const slots = new Map();
  for (const sheet of layer.sheets) for (const region of sheet.regions) for (const line of region?.lines || []) {
    if (line[3].length !== 1 || line[3][0][1].r.length !== 1) return { layer, worst: null, reason: 'mixed line' };
    const [face, { r: [ref] }] = line[3][0];
    if (ref[0].includes('@') || ref[1] === ref[2]) continue;
    if (!slots.has(ref[0])) slots.set(ref[0], []);
    slots.get(ref[0]).push({ ref, face, width: line[2] - line[1], gemara: ref[0] === 'gemara' });
  }
  if (extra) {
    const last = layer.sheets.at(-1);
    const isCatchword = r => r?.lines?.some(l => l[3][0][1].r[0][0].includes('@'));
    const gemara = last.regions.find(r => r?.lines?.length && r.lines[0][3][0][1].r[0][0] === 'gemara');
    if (!gemara) return { layer, worst: null, reason: 'no Gemara on the last sheet' };
    const body = last.regions.filter(r => r?.lines && !isCatchword(r)).flatMap(r => r.lines);
    const steps = layer.sheets.flatMap(sh => sh.regions).filter(r => r?.lines?.[0]?.[3][0][1].r[0][0] === 'gemara')
      .flatMap(r => r.lines.slice(1).map((l, i) => l[0] - r.lines[i][0])).filter(d => d > 0).sort((a, b) => a - b);
    const pitch = steps[steps.length >> 1] || 14;
    const x0 = Math.min(...body.map(l => l[1])), x1 = Math.min(Math.max(...body.map(l => l[2])), 640);
    let y = Math.max(...body.map(l => l[0]));
    const total = layer.streams.gemara.n, face = gemara.lines[0][3][0][0];
    for (let i = 0; i < extra; i++) {
      y += pitch;
      const ref = ['gemara', total - extra + i, total - extra + i + 1];
      gemara.lines.push([+y.toFixed(3), x0, x1, [[face, { r: [ref] }]]]);
      slots.get('gemara').push({ ref, face, width: x1 - x0, gemara: true, added: true });
    }
    if (y > 940) return { layer, worst: null, reason: 'no room' };
    const catchword = last.regions.find(isCatchword);
    if (catchword) catchword.lines[0][0] = Math.max(catchword.lines[0][0], +(y + pitch).toFixed(3));
  }
  const streams = [];
  for (const [name, list] of slots) {
    list.sort((a, b) => !!a.added - !!b.added || a.ref[1] - b.ref[1]);
    const value = name.startsWith('print.') ? store.print[name.slice(6)] : store.langs[layer.streams[name].lang || lang][name];
    const tokens = VilnaDaf.layoutTokenStream(value);
    const face = layer.faces[list[0].face];
    const explicit = /^['"]/.test(face[0]);
    const measure = VilnaFit.measure(explicit && list[0].face > 1 ? face[0] : family, 100, list[0].gemara ? gemaraWeight : 400);
    const bold = VilnaFit.measure(family, 100, 700);
    const runIn = /^(rashi|tosafot)$/.test(name);
    const space = measure(' ') / 100;
    const sums = [0], hard = new Set([tokens.length]);
    tokens.forEach((t, i) => {
      const p = tokens[i - 1], entry = !p || p.seg !== t.seg || p.sub !== t.sub;
      const key = list[0].gemara && entry ? (keys[t.seg + 1] || 0) * 0.5 : 0;
      sums.push(sums[i] + (runIn && entry ? bold : measure)(t.text) / 100 + key);
      if (!runIn && t.paragraph) hard.add(i);
    });
    streams.push({ name, list, tokens, sums, hard, space, size: explicit ? face[1] : face[1] * layer.build.k, explicit });
  }
  const solve = (s, size) => {
    const n = s.list.length, T = s.tokens.length, mapped = [...s.list.map(x => x.ref[1]), T];
    let excess = 0;
    for (let i = 0, run = 0; i < n; i++) {
      const w = s.sums[mapped[i + 1]] - s.sums[mapped[i]] + (mapped[i + 1] - mapped[i] - 1) * s.space;
      run = Math.max(0, run + w * size / s.list[i].width - 1);
      excess = Math.max(excess, run);
    }
    const reach = Math.ceil(24 + excess * 1.5 * T / n);
    let next = new Map([[T, 0]]);
    const choice = [];
    for (let i = n - 1; i >= 0; i--) {
      const here = new Map(), pick = new Map(), width = s.list[i].width / size;
      const lo = i ? Math.max(i, mapped[i] - reach) : 0, hi = i ? Math.min(T - (n - i), mapped[i] + reach) : 0;
      for (let a = lo; a <= hi; a++) {
        let best = Infinity, at = -1;
        for (let b = a + 1; b <= T; b++) {
          const gaps = b - a - 1, natural = s.sums[b] - s.sums[a] + gaps * s.space;
          const over = Math.max(0, (natural - gaps * 0.1) / width - 1);
          const after = next.get(b);
          if (after !== undefined) {
            const short = Math.max(0, 1 - natural / width);
            const cost = after + 3000 * over ** 2 + 20000 * Math.max(0, over - 0.06) +
              (s.hard.has(b) ? 0 : 40 * short ** 2 + (gaps ? 0 : 4)) + 0.004 * Math.abs(b - mapped[i + 1]);
            if (cost < best) { best = cost; at = b; }
          }
          if (s.hard.has(b) || over > 3) break;
        }
        if (at >= 0) { here.set(a, best); pick.set(a, at); }
      }
      choice[i] = pick;
      next = here;
    }
    if (!next.has(0)) return null;
    const cuts = [0];
    let worst = 0;
    for (let i = 0; i < n; i++) {
      const a = cuts[i], b = choice[i].get(a);
      cuts.push(b);
      worst = Math.max(worst, ((s.sums[b] - s.sums[a] + (b - a - 1) * (s.space - 0.1)) * size) / s.list[i].width - 1);
    }
    return { cuts, worst };
  };
  let best = null;
  for (const scale of scales) {
    const got = streams.map(s => solve(s, s.size * scale));
    if (got.some(g => !g)) continue;
    const worst = Math.max(...got.map(g => g.worst));
    if (!best || worst < best.worst - 0.005) best = { scale, got, worst };
    if (worst <= 0.04) break;
  }
  if (!best) return { layer, worst: null, reason: 'more paragraphs than lines' };
  streams.forEach((s, k) => s.list.forEach((x, i) => { x.ref[1] = best.got[k].cuts[i]; x.ref[2] = best.got[k].cuts[i + 1]; }));
  if (best.scale !== 1) {
    layer.build.k = +(layer.build.k * best.scale).toFixed(4);
    layer.faces = layer.faces.map(f => /^['"]/.test(f[0]) ? [f[0], +(f[1] * best.scale).toFixed(4)] : f);
  }
  const tokensOf = Object.fromEntries(streams.map(s => [s.name, s.tokens]));
  for (const sheet of layer.sheets) {
    const first = {};
    for (const region of sheet.regions) {
      for (const line of region?.lines || []) for (const run of line[3]) for (const r of run[1].r) first[r[0]] ??= r[1];
      if (!region?.segs || region.lines.some(l => l[3][0][1].r[0][0].includes('@'))) continue;
      const segs = [];
      let offset = 0, last = null;
      for (const line of region.lines) for (const run of line[3]) for (const [name, a, b] of run[1].r) for (let i = a; i < b; i++, offset++) {
        const t = tokensOf[name][i];
        if (last && last.seg === t.seg && last.sub === t.sub) continue;
        segs.push(t.sub == null ? [offset, t.seg] : [offset, t.seg, t.sub]);
        last = t;
      }
      region.segs = segs;
    }
    for (const name of Object.keys(sheet.carryIn || {})) if (sheet.carryIn[name] != null && first[name] != null) sheet.carryIn[name] = first[name];
  }
  return { layer, worst: +best.worst.toFixed(3), scale: best.scale };
}

async function main() {
  const [list, out] = process.argv.slice(2);
  if (!out) throw Error('Usage: rebalance-translated-layouts.cjs <list file> <output directory>');
  const { chromium } = require('playwright');
  require(path.join(root, 'vilna-daf.js'));
  const { decodeVlpPair } = globalThis.VilnaDaf;
  const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
  const server = http.createServer((request, response) => {
    const url = decodeURIComponent(request.url.split('?')[0]);
    fs.readFile(path.join(root, url === '/' ? 'README.md' : url), (error, data) => {
      response.writeHead(error ? 404 : 200, { 'content-type': (url === '/' ? 'text/html' : types[path.extname(url)] || 'application/octet-stream') + ';charset=utf-8' });
      response.end(error ? '' : url === '/' ? '<!doctype html><body></body>' : data);
    });
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const vilna = path.join(root, 'data/vilna-layout');
  const profileId = JSON.parse(fs.readFileSync(path.join(vilna, 'index.json'))).default;
  const weight = JSON.parse(fs.readFileSync(path.join(vilna, profileId, 'profile.json'))).webFonts?.['sq-text']?.wght || 650;
  const names = Object.fromEntries(fs.readdirSync(path.join(root, 'data/offline')).map(n => [n.replaceAll(' ', '_'), n]));
  const unzip = file => JSON.parse(gunzipSync(fs.readFileSync(file)));
  const jobs = fs.readFileSync(list, 'utf8').split('\n').filter(Boolean);
  const report = {};
  await Promise.all(Array.from({ length: 12 }, async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.addStyleTag({ url: '/css/daf.css' });
    for (const url of ['/vilna-daf.js', '/js/translation-fit.js']) await page.addScriptTag({ url });
    await page.evaluate(() => VilnaDaf.tsFontsReady());
    while (jobs.length) {
      const id = jobs.shift();
      const [, folder, at] = id.match(/^(.+)\/(\d+[ab])\./);
      const [classic, combined] = decodeVlpPair(unzip(path.join(vilna, profileId, id)));
      const store = unzip(path.join(root, 'data/offline', names[folder], at + '.json.gz'));
      let { layer, ...result } = await page.evaluate(rebalance, { layer: combined, store, edition: weight });
      const attempt = async options => {
        const { layer: other, ...next } = await page.evaluate(rebalance, { layer: combined, store, edition: weight, ...options });
        if (next.worst != null && (result.worst == null || next.worst < result.worst - 0.01)) {
          layer = other;
          result = { ...next, extra: options.extra };
        }
      };
      for (let extra = 2; !(result.worst <= 0.06) && extra <= 24; extra += 2) await attempt({ extra });
      if (!(result.worst <= 0.08)) await attempt({ scales: [0.91, 0.88, 0.85] });
      if (!(result.worst <= 0.08)) for (let extra = 2; !(result.worst <= 0.08) && extra <= 24; extra += 4) await attempt({ extra, scales: [0.91, 0.88, 0.85] });
      report[id] = result;
      const stem = path.join(out, id.slice(0, -4));
      fs.mkdirSync(path.dirname(stem), { recursive: true });
      fs.writeFileSync(stem + '.json', JSON.stringify(classic));
      fs.writeFileSync(stem + '.cm.json', JSON.stringify(layer));
    }
    await browser.close();
  }));
  server.close();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report));
}

if (require.main === module) main().catch(error => { console.error(error); process.exit(1); });
