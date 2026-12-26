"""Exercise every classic pack in Chromium. Resume with the same output directory.

Run from the checkout with Python Playwright and Chrome installed.
"""
import argparse
import functools
import http.server
import json
from pathlib import Path
import threading
from urllib.parse import urlencode

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
PROFILE = json.loads((ROOT / "data/vilna-layout/index.json").read_text())["default"]


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def run(page, tractate, output):
    target = output / (tractate + ".jsonl")
    previous = {}
    if target.exists():
        for line in target.read_text().splitlines():
            row = json.loads(line)
            if row["status"] != "failed":
                previous[(row["at"], row["lang"])] = row
    directory = ROOT / "data/offline" / tractate
    pages = {p.name.split(".")[0] for p in directory.glob("[0-9]*.json*")}
    for at in sorted(pages, key=lambda x: (int(x[:-1]), x[-1])):
        if all((at, lang) in previous for lang in ("en", "es", "fr", "ko", "ru", "yi")):
            continue
        try:
            rows = page.evaluate("([tractate, at, profile]) => verifyAmud(tractate, at, profile)", [tractate, at, PROFILE])
        except Exception as error:
            rows = [dict(at=at, lang=lang, status="failed", reason=str(error)) for lang in ("en", "es", "fr", "ko", "ru", "yi")]
        for row in rows:
            previous[(at, row["lang"])] = row
    temp = target.with_suffix(".tmp")
    temp.write_text("".join(json.dumps(row, ensure_ascii=False) + "\n" for row in previous.values()))
    temp.replace(target)
    failures = sum(row["status"] == "failed" for row in previous.values())
    print(tractate, len(previous), failures, "failed", flush=True)
    return failures


def run_samples(page, names, output, base):
    """Sample the longest, shortest, most complex and most annotated pages."""
    cases = {}
    for index, tractate in enumerate(names):
        records = [json.loads(line) for line in (output / (tractate + ".jsonl")).read_text().splitlines()]
        language = ("en", "ko", "yi", "ru", "es", "fr")[index % 6]
        eligible = [r for r in records if r["status"] == "passed" and r["lang"] == language]

        def score(row):
            risks = (row["sheets"], (1 - row["fill"]) * 5, len(row["tokens"]), row["notes"] * 0.01)
            return risks[index % 4] + 0.1 * len(row["tokens"]) + sum(k.startswith("print.") for k in row["tokens"])

        row = max(eligible, key=score)
        at = row["at"]
        key = f"{tractate}.{at}.{language}"
        query = urlencode(dict(tractate=tractate, page=at[:-1], side=at[-1], textlang=language,
                               comm="classic", compare=1, sheetw=800))
        try:
            page.goto(base + "/?" + query)
            page.wait_for_selector('[data-vilna-ready="1"]', timeout=15000)
            page.add_script_tag(url="/server/verify-translation-fit.js")
            cases[key] = page.evaluate("row => verifyRenderedPage(row)", row)
        except Exception as error:
            cases[key] = {"failures": [str(error)]}
        print(key, cases[key]["failures"] or "passed", flush=True)
    (output / "rendered-samples.json").write_text(json.dumps(cases, indent=2))
    return sum(bool(c["failures"]) for c in cases.values())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("tractates", nargs="*")
    parser.add_argument("--samples", action="store_true", help="Render one stress case per tractate after the fit checks")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    names = args.tractates or sorted(p.name for p in (ROOT / "data/offline").iterdir() if p.is_dir())
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        page = browser.new_page(viewport={"width": 1350, "height": 1100}, service_workers="block")
        page.route("https://**", lambda route: route.abort())
        page.goto(f"http://127.0.0.1:{server.server_port}/css/")
        page.add_style_tag(url="/css/daf.css")
        for script in ("vilna-daf.js", "js/translation-fit.js", "server/verify-translation-fit.js"):
            page.add_script_tag(url="/" + script)
        page.evaluate("VilnaDaf.tsFontsReady()")
        failed = sum(run(page, tractate, args.output) for tractate in names)
        if args.samples:
            failed += run_samples(page, names, args.output, f"http://127.0.0.1:{server.server_port}")
        browser.close()
    server.shutdown()
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
