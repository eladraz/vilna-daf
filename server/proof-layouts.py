"""Capture reader controls and rendered line boxes with Playwright and local Chrome."""

import argparse
import functools
import hashlib
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import re
from pathlib import Path
import threading
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
STUDY_SETTINGS = urlencode({"settings": json.dumps({"study": True})})
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument(
    "--compare", type=Path, help="directory containing the original Hebrew controls"
)
parser.add_argument("--offline", action="store_true")
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)


class Local(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def capture(page, base, at, lang, study=False):
    name = f"{at}.{'study' if study else lang}"
    tractate = "Sanhedrin" if study else "Berachot"
    suffix = (
        "&" + STUDY_SETTINGS
        if study
        else "" if lang == "he" else "&comm=classic&textlang=" + lang
    )
    page.goto(
        f"{base}/index.html?tractate={tractate}&page={at[:-1]}&side={at[-1]}{suffix}"
    )
    page.wait_for_selector('[data-vilna-ready="1"]', timeout=60000)
    report = page.evaluate("""async () => {
      await document.fonts.ready;
      const {ready,reason,policy,apparatusChecks,layerBuild} = __vilna.getDiagnostics();
      const pages = [...document.querySelectorAll('#daf-content > .page-sheet')];
      const keys = [...document.querySelectorAll('.page-sheet .ref-key[data-target]')];
      const ids = [...document.querySelectorAll('.page-sheet [id^="note-"]')].map(n=>n.id);
      return {ready,reason,policy,apparatusChecks,layerBuild, keys:keys.length,
        missing:keys.filter(k=>!document.getElementById(k.dataset.target)).length,
        duplicates:ids.length-new Set(ids).size,
        sheets:pages.map(sheet=>{
          const box=sheet.getBoundingClientRect(), rects=[];
          for(const region of ['inner','outer','gemara']) {
            for(const line of sheet.querySelectorAll('[data-vregion="'+region+'"] .vl')) {
              if(!line.textContent.trim()) continue;
              const range=document.createRange();
              range.selectNodeContents(line);
              rects.push([region,range.getBoundingClientRect()]);
            }
          }
          for(const line of sheet.querySelectorAll('.study-line')) {
            const range=document.createRange();
            range.selectNodeContents(line);
            rects.push([line.querySelector('.word')?.dataset.source,range.getBoundingClientRect()]);
          }
          let collisions=0, outside=0, bottom=0;
          rects.forEach(([region,a],i)=>{
            if(a.left<box.left-1 || a.right>box.right+1 || a.top<box.top-1 || a.bottom>box.bottom+1) outside++;
            bottom=Math.max(bottom,a.bottom-box.top);
            for(const [other,b] of rects.slice(0,i)) {
              if(region!==other && Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 &&
                Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>2) collisions++;
            }
          });
          return {lines:rects.length,collisions,outside,depth:+(bottom/box.height).toFixed(3)};
        })};
    }""")
    if lang != "he" or study:
        report["source"] = page.evaluate(
            """async ([tractate,at,lang,study]) => {
          const response = await fetch('/data/offline/'+tractate+'/'+at+'.json.gz');
          const store = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
          const results = {};
          const streams = {gemara:'gemara',rashi:'inner',tosafot:'outer'};
          if(study) streams.steinsaltz='steinsaltz';
          for(const [name,region] of Object.entries(streams)){
            const expected=VilnaDaf.layoutTokenStream(store.langs[lang][name]);
            let words, identity=true;
            if(study) {
              const nodes = [...document.querySelectorAll('.word[data-source="'+name+'"]')];
              words=nodes.map(n=>n.textContent);
              identity=nodes.every((n,i)=>+n.dataset.token===i && +n.dataset.seg-1===expected[i]?.seg);
            } else {
              const lines=[...document.querySelectorAll('.page-sheet [data-vregion="'+region+'"] .vl')];
              words=lines.flatMap(line=>{
                const copy=line.cloneNode(true);
                copy.querySelectorAll('.ref-key').forEach(k=>k.remove());
                return copy.textContent.trim().split(/\\s+/).filter(Boolean);
              });
            }
            const expectedHash=VilnaDaf.fnv1a64(expected.map(t=>t.text).join(' '));
            results[name]={words:words.length,expected:expected.length,expectedHash,identity,
              match:VilnaDaf.fnv1a64(words.join(' '))===expectedHash};
          }
          return results;
        }""",
            [tractate, at, lang, study],
        )
        for key, value in report["source"].items():
            if not value["match"] or not value["identity"]:
                raise AssertionError((name, key, value))
        if args.compare:
            assert report["reason"] == (
                "hebrew-study" if study else "translation-layout"
            ), name
            if not study:
                assert report["layerBuild"].get("fit"), name
            assert not any((report["apparatusChecks"] or {}).values()), name
            assert not report["missing"] and not report["duplicates"], name
            assert not any(
                r["collisions"] or r["outside"] for r in report["sheets"]
            ), name
    for i, sheet in enumerate(page.locator("#daf-content > .page-sheet").all(), 1):
        file = args.output / f"{name}.{i}.png"
        data = sheet.screenshot(path=file, animations="disabled")
        report["sheets"][i - 1]["sha256"] = hashlib.sha256(data).hexdigest()
        if args.compare and lang == "he" and not study:
            assert data == (args.compare / file.name).read_bytes(), file
    assert report["sheets"], name
    if name in ("2a.ko", "45a.study"):
        data = page.pdf(
            path=args.output / f"{name}.pdf",
            prefer_css_page_size=True,
            print_background=True,
        )
        report["printPages"] = len(re.findall(rb"/Type\s*/Page\b", data))
        assert report["printPages"] == len(report["sheets"]), name
    print(
        name,
        report["reason"],
        [
            (s["lines"], s["collisions"], s["outside"], s["depth"])
            for s in report["sheets"]
        ],
        flush=True,
    )
    return name, report


def reader_checks(page, base):
    def visit(query):
        page.goto(base + "/index.html?" + query)
        page.wait_for_selector('[data-vilna-ready="1"]')
        return page.evaluate("() => __vilna.getDiagnostics().reason")

    def switch(**settings):
        return page.evaluate(
            """async patch=>{
          await __vilna.updateSettings(patch);
          const d=__vilna.getDiagnostics();
          return [d.reason,d.layerBuild?.mode,!!d.layerBuild?.fit];
        }""",
            settings,
        )

    assert visit(f"tractate=Sanhedrin&page=45&side=a&{STUDY_SETTINGS}") == "hebrew-study"
    expected = page.locator(".hebrew-study").count()
    page.reload()
    page.wait_for_selector('[data-vilna-ready="1"]')
    assert page.locator(".hebrew-study").count() == expected > 0
    assert page.locator(".study-notes .marg-note").count() == 48
    assert (
        page.locator(
            '#daf-content > .daf-sources [data-note-block="steinsaltz"]'
        ).count()
        == 1
    )
    assert page.evaluate("""() => {
      const key=document.querySelector('.study-notes .ref-key');
      key.click();
      return document.getElementById(key.dataset.target).classList.contains('hl-flash');
    }""")
    assert switch(study=False)[0] != "hebrew-study"
    assert switch(study=True)[0] == "hebrew-study"
    assert switch(textLang="en", commLayout="classic") == [
        "translation-layout",
        "classic",
        True,
    ]
    assert switch(commLayout="combined") == ["translation-layout", "combined", False]
    assert switch(commLayout="auto")[0] == "translation-layout"
    assert switch(textLang="he")[0] == "hebrew-study"
    assert switch(licenseMode="pd")[0] != "hebrew-study"
    assert not page.locator(".hebrew-study").count()
    assert visit(f"tractate=Arachin&page=10&side=a&{STUDY_SETTINGS}") != "hebrew-study"
    assert visit(f"tractate=Bava+Batra&page=100&side=a&{STUDY_SETTINGS}") == "hebrew-study"
    assert not page.locator('.word[data-source="rashi"]').count()
    assert (
        visit("tractate=Berachot&page=2&side=a&textlang=ko&comm=classic")
        == "translation-layout"
    )
    assert page.evaluate("""() => {
      const key=document.querySelector('.page-sheet .ref-key[data-target]');
      key.click();
      return document.getElementById(key.dataset.target).classList.contains('hl-flash');
    }""")
    assert switch(licenseMode="pd")[0] != "translation-layout"
    print("Reader checks passed", flush=True)


with ThreadingHTTPServer(
    ("127.0.0.1", 0), functools.partial(Local, directory=str(ROOT))
) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    base = f"http://127.0.0.1:{server.server_port}"
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(
        viewport={"width": 1280, "height": 1500}, service_workers="block"
    )
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    results = dict(
        capture(page, base, at, lang)
        for lang in "he ko en es fr ru yi".split()
        for at in ["2a", "7b"]
    )
    if args.compare:
        results.update(capture(page, base, at, "he", True) for at in ["45a", "66b"])
    results["browser"] = browser.version
    results["errors"] = errors
    (args.output / "metrics.json").write_text(json.dumps(results, indent=2) + "\n")
    if args.compare:
        reader_checks(page, base)
    if args.offline:
        offline = browser.new_page(
            viewport={"width": 390, "height": 844}, is_mobile=True
        )
        offline.on("pageerror", lambda exc: errors.append(str(exc)))
        offline.goto(base + "/index.html?tractate=Berachot&page=2&side=a")
        offline.wait_for_selector('[data-vilna-ready="1"]')
        offline.evaluate("() => VilnaOffline.download('Berachot')")
        offline.evaluate("() => navigator.serviceWorker.ready.then(() => true)")
        offline.context.set_offline(True)
        for query, expected in [
            (STUDY_SETTINGS, "hebrew-study"),
            ("textlang=ko&comm=classic", "translation-layout"),
        ]:
            offline.goto(base + "/index.html?tractate=Berachot&page=2&side=a&" + query)
            offline.wait_for_selector('[data-vilna-ready="1"]')
            offline.reload()
            offline.wait_for_selector('[data-vilna-ready="1"]')
            status = offline.evaluate("() => __vilna.getDiagnostics().reason")
            assert status == expected, (query, status)
            assert (
                offline.locator("#daf-content > .page-sheet").first.bounding_box()[
                    "width"
                ]
                <= 391
            )
            offline.screenshot(path=args.output / f"{expected}-offline.png")
            print("Offline reload", status, flush=True)
    browser.close()
    server.shutdown()
    assert not errors, errors
