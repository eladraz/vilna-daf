"""Check visible line rectangles and segment back-links in Chromium for every Hebrew study page."""

import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def check(directories):
    failed = 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1280, "height": 1500})
        page.goto(f"http://127.0.0.1:{server.server_port}/css/")
        for css in ["daf", "hebrew-study"]:
            page.add_style_tag(url="/css/" + css + ".css")
        for script in [
            "vilna-daf",
            "js/study-bands",
            "js/study-notes",
            "js/hebrew-study",
            "server/check-study-dom",
        ]:
            page.add_script_tag(url="/" + script + ".js")
        page.evaluate(
            "async ()=>{document.body.replaceChildren();await VilnaDaf.tsFontsReady();}"
        )
        for directory in directories:
            file = args.output / (directory.name + ".jsonl")
            with file.open("w") as target:
                for path in sorted(directory.glob("*.json.gz")):
                    at = path.name.split(".")[0]
                    try:
                        r = page.evaluate(
                            "args=>checkStudyDOM(args)", [directory.name, at, args.steinsaltz_font, args.comm_font]
                        )
                    except Exception as exc:
                        r = dict(at=at, status="failed", reason=str(exc))
                    failed += r["status"] == "failed"
                    print(json.dumps(r), file=target, flush=True)
            print(directory.name, flush=True)
        browser.close()
    return failed


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("tractates", nargs="*")
    parser.add_argument("--jobs", type=int, default=3)
    parser.add_argument("--steinsaltz-font", choices=["frank", "rashi"], default="frank")
    parser.add_argument("--comm-font", choices=["frank", "rashi"], default="rashi")
    args = parser.parse_args()
    args.output.mkdir(exist_ok=True, parents=True)
    dirs = [
        d
        for d in sorted((ROOT / "data/offline").iterdir())
        if d.is_dir() and (not args.tractates or d.name in args.tractates)
    ]
    if not dirs or args.jobs < 1:
        parser.error("Choose valid tractate names and a positive worker count")
    with ThreadingHTTPServer(
        ("127.0.0.1", 0), partial(Handler, directory=str(ROOT))
    ) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        with ThreadPoolExecutor(max_workers=args.jobs) as workers:
            failures = sum(
                workers.map(
                    check,
                    [dirs[i :: args.jobs] for i in range(min(args.jobs, len(dirs)))],
                )
            )
        server.shutdown()
    if failures:
        raise SystemExit(f"{failures} Hebrew study DOM checks failed")
