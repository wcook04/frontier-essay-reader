#!/usr/bin/env python3
"""Photograph the picture that a message shows for a link to the site.

Needs Playwright for Python and the interface running from source, with the bundle in place:

    cd web && npx vite --port 5190
    python3 tools/link_preview.py http://localhost:5190

It opens `web/link-preview.html`, which draws the page's own picture at 1200 by 630 from the same
data and the same geometry, and writes `web/public/link-preview.png`. Run it again whenever a
comparison is added, removed or moved to another group. The address of the picture is in
`web/index.html`.
"""
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = ROOT / "web" / "public" / "link-preview.png"
SIZE = {"width": 1200, "height": 630}


def main() -> int:
    url = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5190").rstrip("/")
    with sync_playwright() as play:
        browser = play.chromium.launch()
        page = browser.new_page(viewport=SIZE, color_scheme="light", reduced_motion="reduce")
        page.goto(url + "/link-preview.html")
        page.locator(".card[data-ready]").wait_for()
        page.evaluate("document.fonts.ready")
        page.screenshot(path=OUTPUT)
        browser.close()
    print(f"{OUTPUT.relative_to(ROOT)}: {OUTPUT.stat().st_size // 1024} KiB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
