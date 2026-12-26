"""Pixel compare all classic Berachot pages with the target revision and check study mode."""

from concurrent.futures import ThreadPoolExecutor
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlencode
import argparse, functools, hashlib, json, subprocess, tempfile, threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("output", type=Path)
parser.add_argument("--revision", default="76e2a845d1b4d1a4eef2f5e3213704ab59b85cca")
args = parser.parse_args()
args.output.mkdir(exist_ok=True, parents=True)


class Reader(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def translate_path(self, url):
        path = Path(super().translate_path(url))
        if self.server.control:
            original = baseline / path.relative_to(ROOT)
            if original.is_file():
                return str(original)
        return str(path)


def check(batch):
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome")
        results = {}
        pages = []
        for i in (0, 1, 1):
            p = b.new_page(
                viewport={"width": 1280, "height": 1500}, service_workers="block"
            )
            p.route("https://**", lambda r: r.abort())
            query = "tractate=Berachot&page=2&side=a&compare=1&sheetw=800"
            if len(pages) == 2:
                query += "&" + urlencode({"settings": json.dumps({"study": True})})
            p.goto(f"http://127.0.0.1:{servers[i].server_port}/?{query}")
            p.wait_for_selector('[data-vilna-ready="1"]')
            p.evaluate('() => VilnaDaf.tsFontsReady()')
            p.mouse.move(1,1)
            pages.append(p)
        for at in batch:
            result = results[at] = {}
            try:
                for name, p in zip(("before", "after", "study"), pages):
                    state = p.evaluate(
                        """async ([n,side])=>{
                      await __vilna.load('Berachot',n,side);
                      await document.fonts.ready;
                      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
                      const d=__vilna.getDiagnostics();
                      return {ready:d.ready,reason:d.reason,sheets:d.sheets.length,
                        words:document.querySelectorAll('.hebrew-study .word').length,
                        notes:document.querySelectorAll('.study-notes .marg-note').length,
                        counters:[...document.querySelectorAll('.study-page-count')].map(e=>e.textContent)};
                    }""",
                        [int(at[:-1]), at[-1]],
                    )
                    assert state["ready"]
                    if name == "study":
                        result[name] = state
                        assert (state["reason"] == "hebrew-study") == (at != "34b")
                        if at in ("2a", "7b"):
                            for i, sh in enumerate(
                                p.locator("#daf-content > .page-sheet").all(), 1
                            ):
                                sh.screenshot(
                                    path=args.output / f"{at}.study.{i}.png",
                                    animations="disabled",
                                )
                            p.pdf(
                                path=args.output / f"{at}.study.pdf",
                                print_background=True,
                                prefer_css_page_size=True,
                            )
                    else:
                        hashes = []
                        for sh in p.locator("#daf-content > .page-sheet").all():
                            hashes.append(
                                hashlib.sha256(
                                    sh.screenshot(animations="disabled")
                                ).hexdigest()
                            )
                        result[name] = hashes
                assert (
                    result["before"] == result["after"] and result["after"]
                ), "classic image mismatch"
            except Exception as e:
                result["error"] = str(e)
                print(at, repr(e), flush=True)
        b.close()
        return results


with tempfile.TemporaryDirectory() as folder:
    baseline = Path(folder)
    # Only reader assets changed since the target. Share the immutable font and data trees.
    for asset in [
        "index.html",
        "vilna-daf.js",
        "css/daf.css",
        "js/chavruta/deepLink.js",
    ]:
        file = baseline / asset
        file.parent.mkdir(exist_ok=True, parents=True)
        file.write_bytes(
            subprocess.check_output(
                ["git", "show", args.revision + ":" + asset], cwd=ROOT
            )
        )
    servers = []
    for control in (True, False):
        server = ThreadingHTTPServer(
            ("127.0.0.1", 0), functools.partial(Reader, directory=str(ROOT))
        )
        server.control = control
        threading.Thread(target=server.serve_forever, daemon=True).start()
        servers.append(server)
    amudim = sorted(
        [
            p.name.split(".")[0]
            for p in (ROOT / "data/offline/Berachot").glob("*.json.gz")
        ],
        key=lambda x: (int(x[:-1]), x[-1]),
    )
    with ThreadPoolExecutor(max_workers=3) as workers:
        data = {
            k: v
            for batch in workers.map(check, [amudim[i::3] for i in range(3)])
            for k, v in batch.items()
        }
    for server in servers:
        server.shutdown()
    (args.output / "hebrew.json").write_text(
        json.dumps(data, indent=2, sort_keys=True) + "\n"
    )
    print(len(data), "amudim", sum("error" in r for r in data.values()), "failures")
    if any("error" in r for r in data.values()):
        raise SystemExit(1)
