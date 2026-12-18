"""Run against the static build with Python Playwright and Chromium."""
import os
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


os.chdir(os.getenv("SITE_DIR", "public"))
server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
threading.Thread(target=server.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(error))
    for width in [320, 390, 920, 1440]:
        page.set_viewport_size(dict(width=width, height=840))
        for file in Path(".").rglob("index.html"):
            page.goto(f"http://127.0.0.1:{server.server_port}/{file}")
            page.evaluate("document.fonts.ready")
            assert page.locator("h1").count() == 1, file
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), (width, file)
            for href in page.locator("a[href]").evaluate_all("(nodes)=>nodes.map(a=>a.getAttribute('href'))"):
                if href.startswith("/"):
                    path, _, fragment = href.partition("#")
                    target = Path(path.split("?")[0][1:]) / "index.html"
                    assert target.exists() and (not fragment or f'id="{fragment}"' in target.read_text()), href
            if str(file) == "index.html" and width < 900:
                page.click("[data-nav-toggle]")
                page.keyboard.press("Escape")
                assert page.locator("[data-nav-toggle]").get_attribute("aria-expanded") == "false"
        print("Checked width", width)
    browser.close()
    assert not errors, errors
