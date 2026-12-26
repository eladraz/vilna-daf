"""Exercise the optional Hebrew study edition through the real Settings UI."""

from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
import threading
from urllib.parse import parse_qs, urlencode, urlparse

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class Local(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def ready(page):
    page.wait_for_selector('[data-vilna-ready="1"]', timeout=60000)


def reason(page):
    return page.evaluate("() => __vilna.getDiagnostics().reason")


with ThreadingHTTPServer(
    ("127.0.0.1", 0), lambda *args, **kwargs: Local(*args, directory=str(ROOT), **kwargs)
) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    BASE = f"http://127.0.0.1:{server.server_port}"
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(viewport={"width": 1280, "height": 1000})
    errors = []
    page.on("pageerror", lambda exc: errors.append(str(exc)))

    # Only mock the live source. The local unpointed pack must stay unchanged.
    vocalized = "אָמַר רַבִּי חֲנִינָא"
    vocalized_requests = []

    def route_vocalized_text(route):
        request_url = urlparse(route.request.url)
        query = parse_qs(request_url.query)
        version = query.get("version", [""])[0]
        if version != "hebrew|William Davidson Edition - Vocalized Aramaic":
            route.continue_()
            return
        vocalized_requests.append(route.request.url)
        route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps({
                "ref": "Sanhedrin 45a",
                "versions": [{
                    "language": "he",
                    "versionTitle": "William Davidson Edition - Vocalized Aramaic",
                    "license": "CC-BY-NC",
                    "text": [vocalized],
                }],
            }, ensure_ascii=False),
        )

    page.route("https://www.sefaria.org/api/v3/texts/**", route_vocalized_text)

    # Old bookmarks must no longer override the saved commentator choice.
    bookmark = BASE + "/index.html?tractate=Sanhedrin&page=45&side=a&" + urlencode({"study": 1})
    page.goto(bookmark)
    ready(page)
    expect(page.locator(".hebrew-study")).to_have_count(0)
    assert "study" not in parse_qs(urlparse(page.url).query)
    page.locator("#btn-settings").click()
    study = page.locator("#set-study")
    expect(study).to_have_value("0")

    study.select_option("1")
    center = page.locator(".study-gemara .word")
    expect(center.first).to_be_visible()
    original = center.all_text_contents()
    expect(page.locator("#set-inner")).to_be_disabled()
    expect(page.locator("#set-outer")).to_be_disabled()

    page.locator('input[name="set-edition"][value="vocalized"]').check()
    expect(center).to_have_text(vocalized.split())
    source = page.locator('#daf-content .daf-src-line[data-note-block="gemara"]')
    expect(source).to_contain_text("William Davidson Edition - Vocalized Aramaic")
    expect(source).to_contain_text("CC-BY-NC")
    assert vocalized_requests

    page.locator('input[name="set-edition"][value="aramaic"]').check()
    expect(center).to_have_text(original)
    expect(source).not_to_contain_text("Vocalized Aramaic")
    study.select_option("0")
    page.wait_for_function("() => __vilna.getDiagnostics()?.reason !== 'hebrew-study' && document.querySelector('[data-vilna-ready]')")
    expect(page.locator(".hebrew-study")).to_have_count(0)

    page.reload()
    ready(page)
    page.locator("#btn-settings").click()
    expect(page.locator("#set-study")).to_have_value("0")

    page.locator("#set-study").select_option("1")
    page.wait_for_function("() => __vilna.getDiagnostics().reason === 'hebrew-study'", timeout=60000)
    page.reload()
    ready(page)
    assert reason(page) == "hebrew-study"
    assert "study" not in parse_qs(urlparse(page.url).query)
    page.goto(BASE + "/index.html?tractate=Berachot&page=34&side=b")
    ready(page)
    assert reason(page) != "hebrew-study", "Berachot 34b should use the fallback layout"
    expect(page.locator(".hebrew-study")).to_have_count(0)
    page.locator("#btn-settings").click()
    expect(page.locator("#study-hint")).to_be_visible()
    expect(page.locator("#study-hint")).to_contain_text("אינה זמינה בדף זה")
    expect(page.locator("#set-inner")).to_be_enabled()
    expect(page.locator("#set-outer")).to_be_enabled()

    mobile = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True)
    mobile.goto(BASE + "/index.html?tractate=Sanhedrin&page=45&side=a")
    ready(mobile)
    mobile.locator("#btn-mobile-nav").click()
    mobile.locator("#btn-settings").click()
    expect(mobile.locator("#set-study")).to_be_visible()
    expect(mobile.locator("#set-study")).to_have_value("0")
    mobile.locator("#set-study").select_option("1")
    mobile.wait_for_function("() => __vilna.getDiagnostics().reason === 'hebrew-study'", timeout=60000)
    mobile.locator("#set-study").select_option("0")
    mobile.wait_for_function("() => __vilna.getDiagnostics().reason !== 'hebrew-study'", timeout=60000)
    expect(mobile.locator(".hebrew-study")).to_have_count(0)

    assert not errors, errors
    print("Study Settings checks passed: default off, vocalized v3 edition and attribution, switch back, reload, mobile controls, and 34b fallback")
    browser.close()
    server.shutdown()
