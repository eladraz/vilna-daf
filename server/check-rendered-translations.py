"""Render every eligible translated amud from a verify-translation-fit.py manifest."""
import argparse
import asyncio
import functools
import http.server
import json
from pathlib import Path
import threading
from urllib.parse import urlencode

from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


async def sweep(browser, tractate, rows, base, target, workers):
    results = {}
    if target.exists():
        results.update({k: v for k, v in json.loads(target.read_text()).items() if not v["failures"]})
    cases = iter(row for row in rows if row["status"] == "passed" and
                 f'{row["at"]}.{row["lang"]}' not in results)

    async def worker():
        page = await browser.new_page(viewport={"width": 1350, "height": 1100}, service_workers="block")
        await page.route("https://**", lambda route: route.abort())
        for row in cases:
            at, lang = row["at"], row["lang"]
            key = f"{at}.{lang}"
            try:
                if not await page.evaluate("Boolean(window.__vilna?.current)"):
                    query = urlencode(dict(tractate=tractate, page=at[:-1], side=at[-1], textlang=lang,
                                           comm="classic", compare=1, sheetw=800))
                    await page.goto(base + "/?" + query)
                    await page.wait_for_selector('[data-vilna-ready="1"]', timeout=20000)
                    await page.add_script_tag(url="/server/verify-translation-fit.js")
                else:
                    await page.evaluate("""async ([tractate, at, lang]) => {
                        const reader = window.__vilna;
                        reader.settings = { ...reader.settings, textLang: lang };
                        await reader.load(tractate, Number(at.slice(0, -1)), at.slice(-1));
                        await document.fonts.ready;
                    }""", [tractate, at, lang])
                results[key] = await page.evaluate("row => verifyRenderedPage(row)", row)
            except Exception as error:
                results[key] = {"failures": [str(error)]}
                await page.goto("about:blank")
            if results[key]["failures"]:
                print(key, results[key]["failures"], flush=True)
            if len(results) % 25 == 0:
                print(len(results), "cases", flush=True)
                target.write_text(json.dumps(results))
        await page.close()

    await asyncio.gather(*(worker() for _ in range(workers)))
    target.write_text(json.dumps(results, indent=2))
    failures = sum(bool(row["failures"]) for row in results.values())
    print(tractate, len(results), "rendered", failures, "failed", flush=True)
    return failures


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("manifest", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    rows = [json.loads(line) for line in args.manifest.read_text().splitlines()]
    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Handler, directory=ROOT))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(channel="chrome")
        failures = await sweep(browser, args.manifest.stem, rows, f"http://127.0.0.1:{server.server_port}",
                               args.output, args.workers)
        await browser.close()
    server.shutdown()
    if failures:
        raise SystemExit(1)


if __name__ == "__main__":
    asyncio.run(main())
