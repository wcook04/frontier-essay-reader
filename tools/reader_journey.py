#!/usr/bin/env python3
"""Drive the reading view as a reader would and print what each step did.

Needs Playwright for Python and a running site: `python3 tools/reader_journey.py http://127.0.0.1:8770`.
It scrolls, points, selects, steps with the arrow keys, opens a question, changes tabs, switches
essay, opens a graph card and an author's link, follows a question from the Questions page, then
counts changes to the page over two idle seconds (expected: 0).
"""
import sys

from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5190"
STATE = """() => ({
  hash: location.hash,
  mode: document.querySelector('.pane')?.dataset.state,
  tab: document.querySelector('.tabs__tab[aria-selected=true]')?.textContent,
  disabled: [...document.querySelectorAll('.tabs__tab:disabled')].map(t => t.textContent),
  pin: document.querySelector('.s[data-pin]')?.dataset.s ?? null,
  follow: document.querySelector('.s[data-follow]')?.dataset.s ?? null,
  lead: document.querySelector('.context__lead')?.textContent?.slice(0, 50) ?? null,
  asks: document.querySelectorAll('.ask').length,
  answer: document.querySelector('.ask[data-open] .ask__a p')?.textContent?.slice(0, 40) ?? null,
  graph: [...document.querySelectorAll('.lg .claim__title')].map(t => t.textContent),
  essay: document.querySelector('.essay__title')?.textContent,
})"""

def check_picture(browser):
    """The page the site opens on: every answer has its thread, a question opens in place, and every way in and out works."""
    drawn = """() => {
      const box = e => e.getBoundingClientRect();
      const rows = [...document.querySelectorAll(".answers tr[data-point]")];
      const ends = [...document.querySelectorAll(".threads")].flatMap(side => [...side.querySelectorAll(".thread")].map(thread => {
        const line = thread.querySelector(".thread__ink");
        const at = line.getPointAtLength(line.getTotalLength()).matrixTransform(line.getScreenCTM());
        const words = box(document.querySelector(`tr[data-point="${thread.dataset.point}"] .answer[data-essay="${side.dataset.essay}"] .answer__says`));
        return Math.abs(at.y - (words.top + words.bottom) / 2);
      }));
      return { rows: rows.length, threads: ends.length, off: Math.max(...ends), strokes: document.querySelectorAll(".strokes rect").length,
        bottom: box(rows.at(-1)).bottom, wide: document.documentElement.scrollWidth - innerWidth };
    }"""
    errors = []
    for width, height in ((1280, 720), (1440, 900), (2560, 1440)):
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion="reduce")
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            page.goto(URL)
            page.wait_for_selector(".thread[data-point]")
            page.evaluate("document.fonts.ready")
            page.wait_for_timeout(500)
            got = page.evaluate(drawn)
            silent = page.locator(".answers .answer[data-absent]").count()
            assert got["rows"] == 18 and got["threads"] == 2 * got["rows"] - silent and silent == 7, got
            assert got["off"] < 1.5 and got["bottom"] < height and got["wide"] <= 0, got
        finally:
            page.close()
    page = browser.new_page(viewport={"width": 1440, "height": 900}, reduced_motion="reduce")
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        page.goto(URL)
        page.wait_for_selector(".thread[data-point]")
        page.locator(".ask-of button").first.focus()
        for _ in range(3):
            page.keyboard.press("ArrowDown")
        page.keyboard.press("Enter")
        opened = page.locator(".answers tr[data-open]").get_attribute("data-point")
        assert page.locator(".face__quote").count() == 2 and page.url.endswith(f"#/compare?r={opened}")
        # Tab goes from the question to Amodei's sentence, to OpenAI's, then to the opener for the rest.
        for stop in ('.face__quote[href*="/read/amodei/"]', '.face__quote[href*="/read/openai/"]', ".opened__rest button"):
            page.keyboard.press("Tab")
            assert page.locator(stop + ":focus").count() == 1, stop
        assert page.evaluate("[...document.querySelectorAll('h1, h2')][0].tagName") == "H1"
        page.locator(".answers tr[data-open] .ask-of button").focus()
        # The other questions stay on the page, one line each, and any of them opens with one press or an arrow key.
        tops = "[...document.querySelectorAll('.answers tr[data-point]')].map(row => row.getBoundingClientRect().top)"
        assert min(b - a for a, b in zip(page.evaluate(tops), page.evaluate(tops)[1:])) >= 23.5
        page.locator(".answers tr[data-point] .answer__says").last.click()
        assert page.locator(".answers tr[data-open]").count() == 1
        page.keyboard.press("ArrowUp")
        assert page.locator(".answers tr[data-open]").get_attribute("data-point") != opened
        page.keyboard.press("Escape")
        assert not page.locator(".answers tr[data-open]").count()
        page.locator(f'.ask-of button[data-id="{opened}"]').focus()
        page.keyboard.press("Enter")
        # The opener shows every sentence and source under the question and stays where it was; Back finds it so.
        rest = page.locator(".opened__rest button")
        before = rest.bounding_box()["y"]
        rest.click()
        assert abs(rest.bounding_box()["y"] - before) < 2
        assert page.locator(".face__quote").count() > 2 and page.locator(".opened__links .comparison-link").count() == 2
        page.locator(".opened__more .face__quote").first.click()
        page.wait_for_url(f"**/#/read/*/*?v=compare&r={opened}")
        page.go_back()
        page.locator(".opened__more .face__quote").first.wait_for()
        # An address opens its question and brings all of it into view, on a wide page and a narrow one.
        for width, height in ((1440, 900), (2000, 1040), (390, 844)):
            page.set_viewport_size({"width": width, "height": height})
            for point in ("competition-with-leaders", "cautious-companies", "competition-and-safety"):
                page.goto("about:blank")
                page.goto(URL + "/#/compare?r=" + point)
                page.wait_for_function("""() => {
                  const row = document.querySelector('.answers tr[data-open]')?.getBoundingClientRect();
                  const under = document.querySelector('.opened')?.getBoundingClientRect();
                  return under && row.top >= document.querySelector('.topbar').offsetHeight && (row.top < innerHeight * 0.4 || under.bottom <= innerHeight);
                }""")
        # The last address is of a question that was merged into another.
        assert page.locator("#cmp-competition-with-leaders[data-open]").count() == 1
        page.set_viewport_size({"width": 1440, "height": 900})
        page.goto(URL)
        page.wait_for_selector(".thread[data-point]")
        mark = page.locator('.strokes[data-essay="openai"] rect').nth(9)
        sentence, at = mark.get_attribute("data-sid"), mark.bounding_box()
        page.mouse.move(at["x"] + 4, at["y"] + at["height"] / 2)
        page.locator(".face__peek").wait_for()
        page.mouse.click(at["x"] + 4, at["y"] + at["height"] / 2)
        page.wait_for_url(f"**/#/read/openai/{sentence}")
    finally:
        page.close()
    assert not errors, errors
    print("picture     ", "18 questions, 29 threads, three sizes; keys, quotations, all the passages, addresses and a sentence")


def check_graph_ports(browser):
    """Every line joins its card to the claim in the middle, and no pointing moves the drawing."""
    ports = """root => {
      const box = e => e.getBoundingClientRect();
      const subject = box(root.querySelector(".lg__subject"));
      const cards = [...root.querySelectorAll(".lg__card[data-side]")];
      const wires = [...root.querySelectorAll(".lg__wires g")];
      if (wires.length !== cards.length) throw new Error("Expected one line for each card");
      const at = (line, length) => line.getPointAtLength(length).matrixTransform(line.getScreenCTM());
      const off = (p, r) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
      return wires.map(wire => {
        const line = wire.querySelector(".wire:not([data-ours])");
        // The end at the card is dashed where the author does not state the link.
        const dashed = wire.querySelector(".wire[data-ours]");
        const from = at(dashed ?? line, 0);
        const card = cards.reduce((a, b) => off(from, box(a)) <= off(from, box(b)) ? a : b);
        if (!!dashed === (card.dataset.basis === "stated")) throw new Error("The dash and the origin of the link differ: " + card.textContent);
        return Math.max(off(from, box(card)), off(at(line, line.getTotalLength()), subject));
      });
    }"""
    sizes = [(390, 844, "reduce"), (1280, 790, "reduce"), (1440, 860, "reduce"), (2560, 1236, "reduce"), (1440, 860, "no-preference")]
    for width, height, motion in sizes:
        page = browser.new_page(viewport={"width": width, "height": height}, reduced_motion=motion)
        try:
            page.goto(URL + "/#/read/amodei/case-for-pacing.s04?v=graph", wait_until="domcontentloaded")
            graph = page.locator(".lg__world")
            subject = graph.locator(".lg__subject", has_text="AI should slow down enough to be built safely")
            subject.wait_for()
            page.evaluate("document.fonts.ready")

            def attached():
                page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
                distances = graph.evaluate(ports)
                assert max(distances) < 1.5, (width, motion, distances)

            attached()
            cards = graph.locator(".lg__card[data-side]")
            assert cards.count() == 3, "Three linked claims stand first"
            sizes_seen = graph.evaluate("g => [...g.querySelectorAll('.claim__title, .lg__label')].map(e => parseFloat(getComputedStyle(e).fontSize))")
            assert min(sizes_seen) >= 16, (width, sizes_seen)
            resting = subject.bounding_box()
            for card in cards.all():
                card.hover()
                attached()
                box = subject.bounding_box()
                assert all(abs(box[k]-resting[k]) < 1 for k in ["x","y","width","height"]), (width, motion, resting, box)
            page.locator(".dock__more").click()
            assert cards.count() > 3
            attached()
            page.locator(".dock__more").click()
            assert cards.count() == 3
            # A claim opened from an address, with one claim of the other essay and one beside it.
            page.goto(URL + "/#/read/openai/oa-measurement.s02?c=oa-monitorability")
            page.locator(".lg__subject").wait_for()
            page.locator(".wire[data-rel=comparison]").first.wait_for(state="attached")
            if page.locator(".dock__more[aria-expanded=false]").count():
                page.locator(".dock__more").click()
            page.locator(".lg__card[data-side=beside]:not([data-compare])").first.wait_for()
            attached()
            print("connected graph", {"width": width, "height": height, "motion": motion})
        finally:
            page.close()


def check_sentence_marks(browser):
    """The margin follows the highlighted lines. Only terms and links have underlines."""
    page = browser.new_page(viewport={"width": 1440, "height": 790}, reduced_motion="reduce")
    try:
        page.goto(URL + "/#/read/amodei/september-plan.s02")
        sentence = '.s[data-s="september-plan.s02"]'
        page.locator(sentence + "[data-follow]").wait_for()
        # The glossary's underlines arrive after the essay's text.
        page.locator(sentence + " .term").first.wait_for()
        page.evaluate("document.fonts.ready")
        check = """s => {
            const css = getComputedStyle(s), mark = getComputedStyle(s, "::before");
            const term = getComputedStyle(s.querySelector(".term")), link = getComputedStyle(s.querySelector(".cite"));
            const text = s.getBoundingClientRect(), block = s.closest(".blk").getBoundingClientRect();
            return css.backgroundImage === "none" && css.textDecorationLine === "none" &&
                css.backgroundColor !== "rgba(0, 0, 0, 0)" &&
                term.textDecorationLine === "underline" && term.textDecorationStyle === "dotted" &&
                link.textDecorationLine === "underline" && link.textDecorationStyle === "solid" &&
                mark.borderLeftStyle === "solid" && mark.visibility === "visible" &&
                parseFloat(mark.left) + parseFloat(mark.borderLeftWidth) < 0 &&
                Math.abs(block.top + parseFloat(mark.top) - text.top) < 1 &&
                Math.abs(parseFloat(mark.height) - text.height) < 1;
        }"""
        selected = page.locator(sentence)
        selected.hover()
        assert selected.evaluate(check), "Auto select while pointing"
        page.get_by_role("button", name="Manual", exact=True).click()
        page.locator(sentence + "[data-pin]").wait_for()
        assert selected.evaluate(check), "Manual selection"
        page.set_viewport_size({"width": 390, "height": 844})
        # Let the resize observer measure the rewrapped lines before checking geometry.
        page.wait_for_function(check, arg=selected.element_handle(), timeout=3000)
        assert selected.evaluate(check), "Manual selection after rewrapping on a phone"
        print("sentence marks", "highlight, margin, definition and author’s link")
    finally:
        page.close()


def check_reading_space(browser):
    """A linked answer should share the available space with the explanation."""
    link = URL + "/#/read/amodei/fourteen-day-experiment.s01?q=2"
    page = browser.new_page(viewport={"width": 1269, "height": 715}, reduced_motion="reduce")
    try:
        requests = []
        page.on("request", lambda request: requests.append(request.url))
        data = URL.rstrip("/") + "/data/"
        manifest = page.request.get(data + "manifest.json").json()
        statements = page.request.get(data + manifest["statement_index"]["path"]).json()
        contexts = page.request.get(data + manifest["context_index"]["path"]).json()
        full = {data + item["path"] for item in statements.values()}
        heavy = {data + manifest[key]["path"] for key in ("graph", "sources", "comparison", "timeline", "search")}
        page.goto(link)
        answer = page.locator(".ask[data-open]", has_text="What would show")
        answer.wait_for()
        page.evaluate("document.fonts.ready")
        page.locator(".esrc__line").first.wait_for()
        sid = "fourteen-day-experiment.s01"
        # The explanation comes from its own small file. The graph is its own tab, so Context loads
        # no full record, no shared graph, no other sentence and no catalogue.
        assert not page.locator(".lg").count(), "Context has the whole pane; the graph is a tab"
        assert data + contexts[sid]["path"] in requests
        parts = manifest.get("bibliography_pages", {}).get("amodei", [])
        if parts:
            assert all(data + ref["path"] in requests for ref in parts)
            if len(parts) > 1:
                assert data + manifest["bibliographies"]["amodei"]["path"] not in requests
        assert not full.intersection(requests), full.intersection(requests)
        assert not heavy.intersection(requests), "Context must not load the shared graph or the catalogue"
        page.wait_for_function("""() => {
            const body = document.querySelector(".pane__body");
            const bounds = body.getBoundingClientRect();
            const lead = body.querySelector(".context__lead").getBoundingClientRect();
            const question = body.querySelector(".ask[data-open]").getBoundingClientRect();
            // The answer is in view; the explanation stays above it when both fit in the pane.
            const both = question.bottom - lead.top <= bounds.height + 1;
            return question.top >= bounds.top - 1 && question.bottom <= bounds.bottom + 1 && (!both || lead.top >= bounds.top - 1);
        }""")
        # Scrolling on past a pinned passage should never cost the reader the answer.
        page.mouse.move(310, 400)
        page.mouse.wheel(0, 1300)
        page.wait_for_function('document.querySelector(".s[data-pin]").getBoundingClientRect().bottom < 0')
        page.get_by_role("button", name="Amodei ¶28.1").click()
        page.wait_for_function('document.querySelector(".s[data-pin]").getBoundingClientRect().top > 56')
        assert page.url == link
        answer.wait_for()
        # There is no Graph switch. The Graph tab fills the pane and is kept in the address over a
        # reload; Context, Timeline and Sources have no graph under them.
        assert not page.get_by_role("switch", name="Graph").count()
        page.get_by_role("tab", name="Graph").click()
        page.locator(".lg").wait_for()
        assert "v=graph" in page.url, page.url
        page.wait_for_function("""() => {
            const pane = document.querySelector(".pane").getBoundingClientRect();
            const dock = document.querySelector(".dock").getBoundingClientRect();
            return dock.height > pane.height * 0.7;
        }""")
        page.reload()
        page.locator(".lg").wait_for()
        page.get_by_role("tab", name="Timeline").click()
        assert not page.locator(".lg").count()
        page.get_by_role("tab", name="Context").click()
        page.locator(".context__lead").wait_for()
        assert not page.locator(".lg").count()
        # Auto select and Manual: one switch, Escape returns to Auto select.
        auto = page.get_by_role("button", name="Auto select")
        manual = page.get_by_role("button", name="Manual")
        assert manual.get_attribute("aria-pressed") == "true"
        auto.click()
        page.wait_for_function("document.querySelector('.pane').dataset.state !== 'selected'")
        assert auto.get_attribute("aria-pressed") == "true"
        manual.click()
        page.locator(".s[data-pin]").wait_for()
        page.keyboard.press("Escape")
        page.wait_for_function("!document.querySelector('.s[data-pin]')")
        manual.click()
        page.locator(".s[data-pin]").wait_for()
        assert not page.locator(".pane select, .contents select").count(), "No dropdown in the reading view"
        # A sentence that makes two claims names both above the graph; the drawn one is marked.
        page.goto(URL + "/#/read/amodei/fourteen-day-experiment.s02?v=graph")
        claims = page.locator(".dock__claim")
        claims.nth(1).wait_for()
        assert claims.count() == 2 and claims.nth(0).get_attribute("aria-pressed") == "true"
        claims.nth(1).click()
        page.wait_for_function("document.querySelectorAll('.dock__claim')[1].getAttribute('aria-pressed') === 'true'")
        chosen = page.evaluate("new URLSearchParams(location.hash.split('?')[1]).get('c')")
        assert chosen == "review-time", chosen
        page.locator(".pane__map").click()
        page.wait_for_selector('.map-card[data-selected][data-claim="review-time"]')
    finally:
        page.close()

    phone = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, reduced_motion="reduce")
    try:
        phone.goto(URL + "/#/read/amodei")
        phone.locator(".essay .s").first.wait_for()
        phone.evaluate("document.fonts.ready")
        assert not phone.locator(".pane").count(), "An essay opens on a phone with its notes shut"
        summary = phone.get_by_role("button", name="-point summary", exact=False)
        assert summary.get_attribute("aria-expanded") == "false"
        summary.tap()
        phone.locator(".inshort__list a").first.wait_for()
        summary.tap()
        assert not phone.locator(".inshort__list").count()
        for url in (None, link):
            if url:
                phone.goto(url)
                phone.locator(".ask[data-open]").wait_for()
            else:
                phone.locator(".essay .s").first.tap()
                phone.locator(".context__lead").wait_for()
            phone.wait_for_function("""() => {
              const s = document.querySelector(".s[data-pin], .s[data-follow]");
              if (!s) return false;
              const text = s.getBoundingClientRect();
              return text.top >= document.querySelector(".topbar").getBoundingClientRect().bottom &&
                text.bottom <= document.querySelector(".pane").getBoundingClientRect().top;
            }""")
        phone.get_by_role("tab", name="Context").click()
        assert phone.locator(".pane__body").evaluate("body => body.scrollTop") == 0
        assert not phone.locator(".lg").count(), "Context has no graph under it"
        # A phone has the Graph tab too. A sentence that makes two claims names both above it, and
        # the Whole map link opens the chosen one on the map.
        phone.goto(URL + "/#/read/amodei/fourteen-day-experiment.s02?v=graph")
        claims = phone.locator(".dock__claim")
        claims.nth(1).wait_for()
        assert claims.count() == 2, claims.count()
        claims.nth(1).tap()
        phone.wait_for_function("document.querySelectorAll('.dock__claim')[1].getAttribute('aria-pressed') === 'true'")
        phone.locator(".pane__map").tap()
        phone.wait_for_selector('.map-card[data-selected][data-claim="review-time"]')
        print("reading space", "explanation, answer, return, Graph tab and phone selection")
    finally:
        phone.close()


def check_phone_back(browser):
    """On a phone Back closes what was opened last, then goes to the page before, then leaves the site."""
    phone = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True, is_mobile=True, reduced_motion="reduce")
    try:
        def back():
            phone.evaluate("history.back()")

        def shut(selector):
            phone.wait_for_function("s => !document.querySelector(s)", arg=selector)

        phone.goto(URL + "/#/read/amodei/recursive-speed-limit.s07")
        phone.wait_for_selector(".pane .context__lead")
        phone.wait_for_function("history.state && history.state.layers === 's'")
        first = phone.evaluate("history.length")
        # Another sentence, with the notes open, takes the entry in hand.
        phone.locator('.essay .s[data-s="recursive-speed-limit.s06"]').first.tap()
        phone.wait_for_selector('.s[data-pin][data-s="recursive-speed-limit.s06"]')
        assert phone.evaluate("history.length") == first
        at = phone.evaluate("scrollY")
        back()
        shut(".pane")
        assert phone.evaluate("scrollY") == at, "Closing the notes leaves the essay where it was"
        # The tap that closes the menu does not reach the sentence under it.
        phone.evaluate("scrollTo(0, 0)")
        phone.locator(".topbar__more").tap()
        phone.wait_for_selector(".topbar-menu")
        phone.touchscreen.tap(60, 700)
        shut(".topbar-menu")
        phone.wait_for_timeout(300)
        assert not phone.locator(".pane").count(), "The first tap outside a menu only closes it"
        # The map, a claim, its sentence in the essay, and all the way back.
        phone.locator('.topbar__view[data-view="map"]').tap()
        phone.locator('.map-card[data-claim="risk-shapeable"]').tap()
        phone.wait_for_selector(".map-panel--claim")
        phone.wait_for_function("history.state && history.state.layers === 's'")
        assert not phone.locator(".essay-switch:visible").count(), "One switch between the essays on the map"
        phone.locator(".map-panel__quote").first.tap()
        phone.wait_for_selector(".pane .context__lead")
        assert phone.locator(".wayback").get_attribute("aria-label") == "Back to the Reasoning map"
        phone.wait_for_function("history.state && history.state.layers === 's'")
        back()
        shut(".pane")
        assert phone.evaluate("location.hash").startswith("#/read/amodei")
        back()
        phone.wait_for_selector(".map-panel--claim")
        back()
        shut(".map-panel")
        assert phone.evaluate("location.hash") == "#/map"
        back()
        phone.wait_for_selector(".essay .s")
        assert not phone.locator(".pane").count()
        print("phone        Back closes, then goes back; the menu's tap; the way from the map")
    finally:
        phone.close()


def check_loading_answer(browser):
    """A position in one sentence must never select an answer in the previous one."""
    page = browser.new_page(viewport={"width": 390, "height": 844}, reduced_motion="reduce")
    try:
        requests = []
        page.on("request", lambda req: requests.append(req.url))
        page.goto(URL + "/#/read/openai/oa-purpose.s01?v=sources&n=oa-purpose.s01%23physics")
        page.locator(".snote[data-open]", has_text="Kestin").wait_for()
        # Inspect the pane after the selection changes, before releasing the
        # new sentence. Other requests, including prefetches, proceed normally.
        data = URL.rstrip("/") + "/data/"
        manifest = page.request.get(data + "manifest.json").json()
        index = page.request.get(data + manifest["context_index"]["path"]).json()
        observations = []

        def before_reply(route):
            page.locator('.s[data-pin][data-s="oa-benefits.s02"]').wait_for()
            observations.append((page.locator(".ask[data-open]").count(),
                                 page.locator('.pane__body[aria-busy="true"]').count()))
            route.continue_()

        page.route(data + index["oa-benefits.s02"]["path"], before_reply)
        page.goto(URL + "/#/read/openai/oa-benefits.s02?q=6")
        answer = page.locator(".ask[data-open]", has_text="Does the way pupils use an AI tutor")
        answer.wait_for()
        assert observations == [(0, 1)], "The loading pane must not show an answer from the previous sentence"
        assert answer.locator(".snote__source").count() == 2
        for end in ("%3F6", "%3F6.2"):
            answer.locator(f'a[href$="oa-benefits.s02{end}"]').wait_for()
        assert data + manifest["sources"]["path"] not in requests
        print("slow answer  correct sentence and both sources")
    finally:
        page.close()


def show_all(page):
    """Open everything there is on the open question of the Compare page, unless it is shown already."""
    page.locator(".opened__rest button").wait_for()
    closed = page.locator(".opened__rest button[aria-expanded=false]")
    if closed.count():
        closed.click()


def open_records(scope):
    """Open every closed list of outside records in scope. One opener can open its neighbours too."""
    for _ in range(6):
        closed = scope.locator(".map-records .dis__head[aria-expanded=false]")
        if not closed.count():
            return
        closed.first.click()


def check_passage_retry(browser):
    """Recover from a missing response in place, even after an idle prefetch fails."""
    page = browser.new_page(viewport={"width": 1269, "height": 715}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    try:
        data = URL.rstrip("/") + "/data/"
        manifest = page.request.get(data + "manifest.json").json()
        contexts = page.request.get(data + manifest["context_index"]["path"]).json()
        sid = "fourteen-day-experiment.s01"
        link = URL + "/#/read/amodei/" + sid + "?q=2"
        statements = page.request.get(data + manifest["statement_index"]["path"]).json()
        # The explanation and the full record (which the graph asks for) both fail once.
        page.route(data + contexts[sid]["path"], lambda route: route.abort(), times=1)
        page.route(data + statements[sid]["path"], lambda route: route.abort(), times=1)
        neighbour = data + contexts["fourteen-day-experiment.s02"]["path"]
        page.route(neighbour, lambda route: route.abort(), times=1)
        with page.expect_event("requestfailed", predicate=lambda r: r.url == neighbour):
            page.goto(link)
        page.get_by_role("button", name="Try again").click()
        page.locator(".ask[data-open]", has_text="What would show").wait_for()
        assert page.url == link
        page.keyboard.press("ArrowRight")
        page.locator('.s[data-pin][data-s="fourteen-day-experiment.s02"]').wait_for()
        page.locator('.pane__body[aria-busy="false"] .context__lead').wait_for()
        assert not errors, errors
        print("retry  selected answer and next sentence")
    finally:
        page.close()


def check_folded_map(browser):
    """The map opens on each conclusion and its reasons; opening a claim keeps its place, crosses no words and closes exactly."""
    page = browser.new_page(viewport={"width": 1600, "height": 900}, reduced_motion="reduce")
    try:
        titles = page.locator(".map-world .map-card")
        page.goto(URL + "/#/map")
        page.evaluate("localStorage.removeItem('fer-map-esc')")
        page.reload()
        titles.first.wait_for()
        opening = titles.count()
        assert opening < 25, opening
        # With nothing open every claim is on the page once: a title, or a short line beside the title it is folded under.
        counted = "() => document.querySelectorAll('.map-world .map-card').length + document.querySelectorAll('.map-world .map-mark').length"
        assert page.evaluate(counted) == 74, page.evaluate(counted)
        headings = set(page.locator(".map-group").all_text_contents())
        assert headings and headings <= {"Supported by", "Motivated by", "Motivates", "Ways to do it", "Parts of it", "Limited by", "Examples"}, headings
        # Faults: text on text, text cut at a side, or a line through a word.
        faults = """() => { const cv = document.querySelector('.map-canvas'), view = cv.getBoundingClientRect(), text = [], bad = [];
          for (const el of document.querySelectorAll('.map-card__t > span, .map-word > span, .map-group, .map-essay, .map-meet > *')) {
            const range = document.createRange(); range.selectNodeContents(el);
            for (const r of range.getClientRects()) if (r.width > 1) text.push({ says: el.textContent, l: r.left, r: r.right, t: r.top + 3, b: r.bottom - 3 }); }
          text.forEach((a, i) => { if (a.l < view.left - 1 || a.r > view.left + cv.clientWidth + 1) bad.push('cut: ' + a.says);
            text.forEach((b, j) => { if (j > i && a.l < b.r - 1 && b.l < a.r - 1 && a.t < b.b - 1 && b.t < a.b - 1) bad.push(a.says + ' / ' + b.says); }); });
          const from = document.querySelector('.map-lines').getBoundingClientRect();
          for (const path of document.querySelectorAll('.map-lines path')) for (let d = 0, n = path.getTotalLength(); d <= n; d += 4) {
            const p = path.getPointAtLength(d), x = p.x + from.left, y = p.y + from.top;
            for (const t of text) if (x > t.l - 1 && x < t.r + 1 && y > t.t && y < t.b) bad.push('line through ' + t.says); }
          return [...new Set(bad)]; }"""
        assert not page.evaluate(faults), page.evaluate(faults)
        where = """() => [...document.querySelectorAll('.map-world .map-card')].map(c => { const r = c.getBoundingClientRect(); return [c.dataset.claim, Math.round(r.left), Math.round(r.top)]; })"""
        rest = page.evaluate(where)
        # The switch shows every claim of both essays, and folds the map back.
        switch = page.get_by_role("switch", name="All claims")
        switch.click()
        page.wait_for_function("document.querySelectorAll('.map-world .map-card').length === 74")
        assert switch.get_attribute("aria-checked") == "true" and not page.evaluate(faults)
        switch.click()
        page.wait_for_function("n => document.querySelectorAll('.map-world .map-card').length === n", arg=opening)
        assert page.evaluate(where) == rest, [each for each in zip(rest, page.evaluate(where)) if each[0] != each[1]]
        # A link to a claim far down the argument opens on it, with the words of every link it has.
        page.goto(URL + "/#/map?c=oa-monitorability&v=links")
        page.locator('.map-card[data-selected][data-claim="oa-monitorability"]').wait_for()
        # Every link in the panel is on the map: over a line of its own, or under a heading that says how the claim hangs.
        named = page.locator(".map-conn__title").all_text_contents()
        shown = page.evaluate("[...document.querySelectorAll('.map-world .map-card, .map-world .map-word__name')].map(e => e.innerText.replace(/\\s+/g, ' ').trim())")
        shown_text = " | ".join(shown)
        assert named and all(name in shown_text for name in named), (named, shown)
        # What a selected claim puts on show lasts only while it is selected: Esc, Close or a click on
        # the ground puts every claim back where it stood.
        page.goto(URL + "/#/map")
        page.wait_for_function("n => document.querySelectorAll('.map-world .map-card').length === n", arg=opening)
        say = page.locator(".map-head__say")
        page.mouse.move(5, 5)
        guide = say.inner_text()
        assert not guide.startswith("Press"), guide
        seen = []
        for claim, leave in [("speed-pressure", "key"), ("risk-shapeable", "close"), ("prototypes-provisional", "ground")]:
            before = [each[0] for each in rest]
            page.locator(f'.map-world .map-card[data-claim="{claim}"]').click()
            page.locator(f'.map-card[data-selected][data-claim="{claim}"]').wait_for()
            page.mouse.move(5, 5)
            page.wait_for_timeout(200)
            assert not page.evaluate(faults), (claim, page.evaluate(faults))
            order = [each[0] for each in page.evaluate(where) if each[0] in before]
            assert order == [each for each in before if each in order], claim
            seen.append((claim, titles.count(), say.inner_text()[:26]))
            if leave == "key":
                page.keyboard.press("Escape")
            elif leave == "close":
                page.locator(".map-panel__close").click()
            else:
                box = page.locator(".map-canvas").bounding_box()
                page.mouse.click(box["x"] + box["width"] - 6, box["y"] + box["height"] - 6)
            page.locator(".map-panel").wait_for(state="detached")
            assert page.url.endswith("#/map"), page.url
            assert page.evaluate(where) == rest, (claim, [each for each in zip(rest, page.evaluate(where)) if each[0] != each[1]])
        # The line about Esc is there until the key has been used twice.
        assert seen[0][2].startswith("Press Esc to close this"), seen
        # Stepping from a claim to one under it keeps the claims beside that one on show.
        page.locator('.map-world .map-card[data-claim="common-rules"]').click()
        page.locator('.map-card[data-selected][data-claim="common-rules"]').wait_for()
        page.locator('.map-world .map-card[data-claim="voluntary-coordination"]').click()
        page.locator('.map-card[data-selected][data-claim="voluntary-coordination"]').wait_for()
        for claim in ("liability-retained", "state-federal-floor"):
            assert page.locator(f'.map-world .map-card[data-claim="{claim}"]').count() == 1, claim
        assert not page.evaluate(faults), page.evaluate(faults)
        page.locator(".map-panel__close").click()
        page.wait_for_function("n => document.querySelectorAll('.map-world .map-card').length === n", arg=opening)
        # The arrow keys go from title to title.
        page.locator('.map-card[data-claim="common-rules"]').focus()
        page.keyboard.press("ArrowDown")
        page.keyboard.press("ArrowUp")
        assert page.evaluate("document.activeElement.dataset.claim") == "common-rules"
        # The list of points leaves the map as it is; pointing at a point lights its claims.
        page.locator(".map-middle button").click()
        page.locator(".map-row").first.wait_for()
        assert titles.count() == opening, titles.count()
        page.locator(".map-row").first.hover()
        page.locator(".map-world .map-card[data-lit]").first.wait_for()
        assert titles.count() == opening and page.locator(".map-world .map-card[data-dimmed]").count()
        page.keyboard.press("Escape")
        page.locator(".map-panel").wait_for(state="detached")
        print("folded map  opens on", opening, "of 74 claims;", seen, "back in place on Esc, Close and a click on the ground")
    finally:
        page.close()


def check_pointed_link(browser):
    """Pointing at one link of a selected claim shows that link alone in the panel, and leaving brings the claim back."""
    page = browser.new_page(viewport={"width": 1600, "height": 900}, reduced_motion="reduce")
    try:
        page.goto(URL + "/#/map?c=risk-shapeable")
        page.locator('.map-card[data-selected][data-claim="risk-shapeable"]').wait_for()
        panel = page.locator(".map-panel")
        panel.locator(".map-tabs").wait_for()
        panel.evaluate("p => { p.scrollTop = 180; }")
        page.wait_for_timeout(150)
        left = panel.evaluate("p => p.scrollTop")
        ground = page.locator(".map-canvas").bounding_box()
        seen = []
        for to, words, other, says in [
            ("race-to-top", "Motivates", "A company can encourage rivals to be safer", "Amodei makes this link."),
            ("oa-monitoring-trend", "They want different things: Amodei wants to look inside models, OpenAI finds that harder", "Models have become harder to monitor", "Must labs be able to monitor a model before going further?"),
        ]:
            page.locator(f'.map-word[data-to="{to}"]').hover()
            view = page.locator(".map-panel--pointed")
            view.locator(".map-pointed__rel", has_text=words).wait_for()
            # The selected claim keeps its place as the title; the claim at the other end follows as a card.
            assert view.locator(".map-panel__title").inner_text().replace("\n", " ") == "Choices can reduce AI risk"
            assert view.locator(".map-pointed__other .map-conn__title").inner_text() == other
            assert says in view.inner_text(), says
            assert view.locator(".map-panel__quotes .quote").count() and not view.locator(".map-tabs").count()
            # Nothing in the view is a control except Close, and the map says the link once, in the panel.
            assert view.locator("button, a").count() == 1 and view.evaluate("p => p.scrollTop") == 0
            assert page.locator(".map-word[data-hot]").count() == 1
            seen.append(words)
        # The pointer leaves the link: the claim's own panel is back where the reader left it.
        page.mouse.move(ground["x"] + ground["width"] - 8, ground["y"] + ground["height"] - 8)
        page.locator(".map-panel--pointed").wait_for(state="detached")
        panel.locator(".map-tabs").wait_for()
        assert panel.evaluate("p => p.scrollTop") == left, (panel.evaluate("p => p.scrollTop"), left)
        # The claim at a link's other end shows the same link. A row under Links picks the link out
        # on the map and leaves the panel on the claim.
        page.locator('.map-world .map-card[data-claim="defensive-work"]').hover()
        page.locator(".map-panel--pointed .map-pointed__rel", has_text="Is supported by").wait_for()
        page.mouse.move(ground["x"] + ground["width"] - 8, ground["y"] + ground["height"] - 8)
        page.locator(".map-panel--pointed").wait_for(state="detached")
        panel.get_by_role("tab", name="Links").click()
        panel.locator(".map-conn", has_text="A company can encourage rivals to be safer").hover()
        page.locator('.map-word[data-hot][data-to="race-to-top"]').wait_for()
        page.wait_for_timeout(400)
        assert not page.locator(".map-panel--pointed").count() and panel.locator(".map-conn[data-hot]").count() == 1
        print("pointed link ", seen, "claim panel back at", left)
    finally:
        page.close()


def check_linked_views(browser):
    """Open a pair on a narrow screen, change views and find evidence by its words."""
    page = browser.new_page(viewport={"width": 531, "height": 717}, reduced_motion="reduce")
    try:
        # The same link must read in its original direction from either end.
        for start, other in [("oa-monitorability", "oa-understanding-control"),
                             ("oa-understanding-control", "oa-monitorability")]:
            here = URL + "/#/map?c=" + start + "&v=links"
            page.goto(here)
            page.locator(f'.map-word[data-to="{other}"]').first.click()
            page.wait_for_url(here + "&link=" + other)
            panel = page.locator(".map-panel--link")
            panel.locator('[data-basis="reconstructed"]').wait_for()
            assert panel.locator(".map-ends > a").all_text_contents() == ["The first threshold should test monitorability", "Even aligned AI may exceed human control"]
            # The map stays, with both claims on it.
            for claim in (start, other):
                page.locator(f'.map-world .map-card[data-claim="{claim}"]').wait_for()
            assert panel.locator(".quote").count() == 2
            panel.locator(".snote__head").click()
            page.reload()
            panel.locator('.snote[data-open] .out[href$="#page=98"]').first.wait_for()
            page.keyboard.press("Escape")
            page.wait_for_url(here)
            page.locator(f'.map-conn__read:focus[href$="link={other}"]').wait_for()
        page.goto(URL + "/#/map?c=oa-monitorability&v=links&link=risk-shapeable")
        page.locator(".map-panel--claim").wait_for()
        assert not page.locator(".map-panel--link").count()
        # Follow one blue line through its reports and back to the exact
        # passage on a document used by several different comparisons.
        pair = "safety-review-methods%3Eoa-standard-design"
        point_id = "applying-safety-rules"
        page.goto(URL + f"/#/map?r={point_id}&pair={pair}")
        # The whole map stays, with the two claims lit and one line between them, also at the old address
        # that asked for the full map and at the one that asked for the pair alone.
        ends = ["safety-review-methods", "oa-standard-design"]
        lit = "[...document.querySelectorAll('.map-world .map-card:not([data-dimmed])')].map(c => c.dataset.claim)"
        for width, height in [(2560, 1313), (1440, 900)]:
            page.set_viewport_size({"width": width, "height": height})
            for extra in ("", "&context=1"):
                page.goto("about:blank")
                page.goto(URL + f"/#/map?r={point_id}&pair={pair}{extra}")
                page.locator(".map-word").first.wait_for()
                assert page.evaluate(lit) == ends, page.evaluate(lit)
                assert page.locator(".map-word").count() == 1 and page.locator(".map-line--across").count() == 1
                assert page.locator(".map-panel .map-panel__quotes").count() == 2
        for width, height in [(320, 711), (531, 717)]:
            page.set_viewport_size({"width": width, "height": height})
            page.locator('.map-world .map-card[data-claim="safety-review-methods"]').wait_for()
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator(".map-panel a[href*='compare?r=']").first.click()
        # Keep the editorial question separate from the dated accounts. Its
        # notes must lead to the precise passages and back to this same link.
        page.locator(".opened .pair-test .dis__head").click()
        test_url = page.url
        assert test_url.endswith("&test=1")
        page.get_by_text("Show on the reasoning map", exact=True).click()
        page.locator(".map-panel .pair-test[data-open]").wait_for()
        page.locator(".map-panel a[href*='compare?r=']").first.click()
        page.wait_for_url(test_url)
        for i, pdf in enumerate((35, 85)):
            note = page.locator(".opened .pair-test[data-open] li").nth(i)
            note.locator(f'a.out[href$="#page={pdf}"]').wait_for()
            note.locator('a[href*="/read/"]').click()
            opened = page.locator(".snote[data-open]")
            opened.locator(f'a.out[href$="#page={pdf}"]').wait_for()
            opened.get_by_role("link", name="Back to the comparison").click()
            page.wait_for_url(test_url)
        page.reload()
        page.locator(".opened .pair-test[data-open] .dis__head").click()
        open_records(page.locator(".opened"))
        cited = page.locator(".opened .map-records .outside__date").evaluate_all(
            "links => links.map(a => 'ev-' + new URLSearchParams(a.hash.split('?')[1]).get('e'))")
        assert {"ev-anthropic-alignment-risk-update-2026-12-10", "ev-openai-astra-instructions-2026-12-11",
                "ev-anthropic-alignment-evaluations-2026-12-21"} <= set(cited), cited
        page.locator(".opened .map-records li", has_text="21.57%").locator(".outside__date").click()
        passage = page.locator(".ev__cited li[data-chosen]")
        passage.locator('a[href$="#page=85"]').wait_for()
        events = page.locator(".tlp__rows .ev").evaluate_all("rows => rows.map(row => row.id)")
        assert sorted(events) == sorted(set(cited)), (events, cited)
        record_url = page.url
        passage.locator('a[href*="sources?s="]').click()
        page.locator(".source-citations li[data-origin]").wait_for()
        page.reload()
        entry = page.locator(".source-citations li[data-origin]")
        assert "7.46%" in entry.inner_text()
        page.get_by_role("link", name="See citations on PDF page 85").click()
        page.locator(".sdetail--location .source-citations li", has_text="21.57%").wait_for()
        assert page.locator(".locs a[aria-current]").inner_text().strip() == "85"
        page.go_back()
        entry.get_by_text("Back to the cited passage", exact=False).click()
        page.wait_for_url(record_url)
        page.goto(record_url.replace(pair, "blocking-authority%3Eoa-standard-design"))
        # This other line is real but does not use Figure 26.
        passage.locator('a[href$="#page=85"]').wait_for()
        assert "pair=" not in page.locator(".tlp__scope a[href*='compare?r=']").get_attribute("href")
        # A clip, its question, and the exact starting second survive the round trip.
        clip_url = URL + "/#/sources?s=kaplan-klimovic-eth-2026-12-10&t=469"
        page.goto(clip_url)
        page.locator('.sdetail--location a[href$="q=10"]').click()
        page.locator('.ask[data-open] a[href$="t=469s"]').wait_for()
        page.locator('.ask[data-open] a[href*="from="][href*="kaplan"]').click()
        page.get_by_role("link", name="See citations at 7:49").click()
        page.wait_for_url(clip_url)
        # A related event stays selected on the way back without becoming direct evidence.
        background = "p01-r8-concrete-safety"
        page.goto(URL + "/#/timeline?e=" + background + "&s=risk-is-shaped.s01")
        page.locator("#ev-" + background + "[data-open] .ev__title", has_text="Related context").wait_for()
        topic_url = page.url
        page.get_by_role("link", name="Back to the sentence").click()
        related = page.locator("#timeline-" + background + "[data-open]")
        related.locator(".ev__title", has_text="Related context").wait_for()
        assert related.locator(".ev__connection").inner_text().startswith("Related context.")
        more = page.locator(".stl__related")
        original = page.locator(".stl .ev").count()
        more.click()
        assert page.locator(".stl .ev").count() > original
        more.click()
        assert page.locator(".stl .ev").count() == original
        related.get_by_role("link", name="See all events on this subject").click()
        page.wait_for_url(topic_url)
        # Several links in one paragraph must return to their own sentences with the date open.
        for sid in ("risk-is-shaped.s01", "risk-is-shaped.s03", "risk-is-shaped.s04"):
            page.locator(f'#ev-{background} .ev__sentences a[href*="/{sid}?"]').click()
            page.locator("#timeline-" + background + "[data-open] .ev__connection").wait_for()
            assert "/" + sid + "?" in page.url
            page.go_back()
            page.wait_for_url(topic_url)
        # With no event chosen, the one with the reading for the sentence is open in its place.
        page.goto(URL + "/#/read/amodei/risk-is-shaped.s01?v=timeline")
        page.locator(".stl .ev[data-open] .ev__connection", has_text="For this sentence.").wait_for()
        page.goto(URL + "/#/sources?s=ref-f9e9a266567f4114")
        page.wait_for_selector("#src-s-63d18346c1[data-open]")
        assert page.locator(".srow[data-open]").count() == 1
        page.goto(URL + "/#/map?c=oa-monitorability")
        page.wait_for_selector(".map-panel--claim")
        page.keyboard.press("Escape")
        page.locator(".map-middle button").click()
        page.locator(".map-row", has_text="What work does each company").click()
        page.wait_for_selector(".map-conn[data-compare=company-pauses]")
        page.get_by_text("Read the comparison", exact=True).click()
        point = page.locator("#cmp-company-pauses-open")
        page.wait_for_function("""() => {
          const top = document.querySelector('#cmp-company-pauses[data-open]')?.getBoundingClientRect().top;
          return top >= document.querySelector('.topbar').offsetHeight && top < innerHeight * 0.6;
        }""")
        show_all(page)
        open_records(point)
        assert point.locator('a[href$="#page=24"]').count() == 1
        # Five blue links share this question. Only one singles out the footnote.
        links = point.locator(".pt__links")
        links.get_by_role("link", name="Anthropic limited use, OpenAI paused training").click()
        point.locator(".pair-test .dis__head").click()
        restart = point.get_by_role("link", name="OpenAI says it restarted frontier work on 1 October", exact=True)
        restart.wait_for()
        assert restart.evaluate("a => a.getClientRects().length === 1")
        links.get_by_role("link", name="Only Amodei says which research continues during a delay").click()
        page.reload()
        assert "smaller-research-continues" in links.locator("a[aria-current]").get_attribute("href")
        assert point.locator(".face__quote").count() == 2
        point.locator('a.face__quote[href*="oa-reported-pause.s02"]').click()
        page.locator('.compare__row:first-child a.quote[href*="fn-8.s01"]').wait_for()
        page.keyboard.press("e")
        page.wait_for_url("**/read/amodei/fn-8.s01?v=compare&r=company-pauses&pair=*")
        page.get_by_role("tab", name="Sources", exact=True).click()
        page.locator('.essay-switch__option[data-essay="openai"][href*="pair="]').click()
        page.wait_for_url("**/read/openai/oa-reported-pause.s02?v=sources&r=company-pauses&pair=*")
        page.goto(URL + "/#/compare?r=company-pauses&pair=unknown")
        show_all(page)
        assert "pair=" not in point.locator(".pt__links a[aria-current]").get_attribute("href")
        open_records(point)
        assert point.locator('a[href$="#page=24"]').count() == 1
        page.keyboard.press("/")
        field = page.locator(".search__field")
        field.fill("Astra")
        page.wait_for_selector(".search__hit mark")
        assert page.locator(".search__hit").evaluate_all("rows => rows.every(row => row.querySelector('mark'))")
        field.fill("Did AI agents improve faster at the same time")
        # The index arrives in parts; Enter opens the first match, so wait for the one meant.
        page.locator('.search__hit[aria-selected="true"]', has_text="Did AI agents improve faster at the same time").wait_for()
        field.press("Enter")
        page.locator(".ask[data-open]", has_text="METR’s researchers").wait_for()
        page.keyboard.press("/")
        field.fill("GPT-6.3 Astra System Card")
        page.locator(".search__hit", has_text="deploymentsafety.openai.com").first.click()
        source = page.locator("#src-openai-gpt-6-3-astra-system-card")
        source.wait_for()
        assert "Company publications" in source.evaluate("e => e.closest('section').querySelector('h2,h3').textContent")
        # Follow each type of source occurrence, including the return path and a reload.
        source.locator(".srcnotes__filter input").fill("21.57")
        source.locator(".srcnotes__excerpt mark").first.wait_for()
        source.locator(".srcnotes__filter input").fill("checking whose it was")
        source.get_by_role("link", name="GPT-6.3 Astra checked who owned a program before stopping it", exact=True).click()
        note = page.locator(".snote[data-open]", has_text="AgentReplay")
        note.wait_for()
        assert "risk-is-shaped.s01%23astra-scope" in page.url
        page.reload()
        note.locator('a[href*="sources?s="]').click()
        assert "checked who owned a program" in source.locator("li[data-origin]").inner_text()
        source.locator(".srcnotes__filter input").fill("Excel program")
        source.locator('a[href*="cite="]').first.click()
        assert "Excel program" in page.locator(".src__where[data-target]").inner_text()
        page.goto(URL + "/#/timeline?e=openai-astra-assessment-2026-12-11&s=oa-competition.s06")
        record = page.locator(".ev[data-open] .ev__sources")
        record.wait_for()
        assert record.locator('a[href$="#page=98"]').count() == 1
        record.locator('a[href*="sources?s=openai-gpt-6-3-astra-system-card"]').click()
        source.wait_for()
        page.keyboard.press("/")
        field.fill("AI Act Article 51 classification")
        page.locator(".search__hit", has_text="Article 51").first.click()
        page.locator('.srow--cited[data-open] a[href*="q=4"]').click()
        page.locator(".ask[data-open]", has_text="Can an AI law let its technical thresholds change over time?").wait_for()

        # Two positions come from the very same article. Preserve which one
        # the reader followed across the source catalogue and a reload.
        page.goto(URL + "/#/map?c=oa-publish-loss&v=evidence")
        reading = page.locator(".map-reading a")
        reading.nth(1).press("Enter")
        published = page.locator(".map-voice[data-open]")
        published.locator('a[href*="sources?s=metr-perplexity-review"]').click()
        origin = page.locator(".source-arguments li[data-origin]")
        origin.wait_for()
        page.reload()
        origin.locator('a[href*="map?c=oa-publish-loss"]').click()
        published.wait_for()
        assert "METR has no agreed view" in published.inner_text()
        # The panel changes height when entering the map. A selected row
        # can exist in the DOM and still be below the phone screen.
        assert published.evaluate("""el => {
          const row = el.getBoundingClientRect();
          const panel = el.closest(".map-panel");
          const top = panel.querySelector(".map-tabs").getBoundingClientRect().bottom;
          return row.top >= top - 1 && row.top < panel.getBoundingClientRect().bottom - 40;
        }""")
        published.locator(".map-reading__back").press("Enter")
        page.wait_for_selector(".map-reading a:focus")
        assert reading.nth(1).evaluate("a => document.activeElement === a")
        reading.nth(2).click()
        page.locator(".map-panel .snote[data-open]", has_text="own internal code").wait_for()

        # A reading on one passage must not inherit the other links from the same PDF.
        page.goto(URL + "/#/timeline?later=1")
        page.locator("input.tlp__filter, .tlp__filter input").fill("some parentheses")
        page.locator(".tlp .ev__head").click()
        later = page.locator(".tlp__year--later .ev[data-open]")
        later.locator('a[href$="#page=98"]').wait_for()
        assert later.locator(".ev__pair").count() == 1
        later.locator('.ev__pair a[href*="map?"]').click()
        # A narrow window shows one essay, with the other essay's claim under its line.
        page.wait_for_selector('.map-canvas :is([data-claim="oa-monitoring-trend"], .map-word[data-to="oa-monitoring-trend"])')
        page.go_back()
        later.locator(".ev__quote a").wait_for()
        assert page.locator("input.tlp__filter, .tlp__filter input").input_value() == "some parentheses"
        later.locator(".ev__quote a").click()
        page.locator('.stl .ev[data-open] a[href*="later=1"]').click()
        later.locator('.ev__more a[href*="timeline?e="]').click()
        page.locator("#ev-openai-astra-assessment-2026-12-11[data-open] .ev__when").wait_for()

        # This sentence belongs to several comparisons. Follow one specific point
        # through a dated source and across both essays, including a page reload.
        page.goto(URL + "/#/map?r=waiting-versus-capability")
        page.locator(".map-records .dis__head").click()
        assert page.locator('.map-records a[href$="#page=29"]').count() == 1
        page.locator('.map-records a[href*="timeline?e=anthropic-institute"]').click()
        page.locator('.ev[data-open] .ev__more a[href*="recursive-speed-limit.s08"]').first.click()
        page.locator('.stl .ev[data-open] .ev__comparisons a[href*="waiting-versus"]').click()
        show_all(page)
        page.locator('.opened a[href*="oa-safeguards.s01?v=compare"]').first.click()
        title = page.locator(".compare__title").first
        assert title.inner_text().startswith("Should new models wait")
        assert page.locator('.tabs__tab[aria-selected="true"]').inner_text() == "Compare"
        page.get_by_role("tab", name="Sources").click()
        assert "v=sources&r=waiting-versus-capability" in page.url
        page.get_by_role("tab", name="Compare", exact=True).click()
        assert title.inner_text().startswith("Should new models wait")
        page.reload()
        assert title.inner_text().startswith("Should new models wait")
        page.keyboard.press("e")
        page.wait_for_url("**/read/amodei/**")
        assert title.inner_text().startswith("Should new models wait")

        # Switching twice must return to the original quotation, even when
        # more than one sentence on that side addresses the same question.
        page.keyboard.press("e")
        page.wait_for_url("**/read/openai/oa-safeguards.s01?v=compare&r=waiting-versus-capability")

        page.goto(URL + "/#/read/amodei/risk-is-shaped.s01?v=sources")
        group = page.locator(".srcs--answers .src", has_text="Excessive Agency")
        # Each source is one row; the questions it answers open on request.
        assert not group.locator(".src__answer").count()
        group.get_by_role("button", name="The questions it answers").click()
        assert group.locator(".src__answer").first.inner_text()
        assert group.locator(".src__answer").count() == 2
        assert "Complete mediation" in group.inner_text()
        group.locator('a[href$="q=4"]').click()
        page.locator(".ask[data-open]", has_text="decide for itself whether it has permission").wait_for()
        page.keyboard.press("/")
        field.fill("who owned a program")
        page.locator(".search__hit", has_text="Research note").first.click()
        page.locator('.snote[data-open] a[href*="map?c=risk-shapeable"]').click()
        page.locator(".map-panel .snote[data-open]", has_text="Excel").wait_for()

        page.goto(URL + "/#/read/amodei/release-and-use-delays.s03?q=1")
        primary = page.locator(".ask[data-open] .snote__source")
        primary.first.wait_for()
        assert primary.count() == 2
        primary.last.locator('a[href*="sources?s="]').click()
        page.locator('.srcnotes [data-origin] a[href$="q=1"]').wait_for()
        page.go_back()
        primary.last.wait_for()
        page.goto(URL + "/#/map?c=speed-pressure&v=evidence&n=case-for-pacing.s01%23slope")
        page.locator('.map-panel .snote[data-open] a[href*="read/amodei/"]').click()
        page.locator('.pane .snote[data-open] a[href$="#page=39"]').wait_for()
        page.goto(URL + "/#/read/amodei/safety-thresholds.s02?v=graph")
        # On a narrow screen too, a sentence's claims are named above the Graph tab; the chosen one
        # opens on the map from Whole map.
        chips = page.locator(".dock__claim")
        chips.first.wait_for()
        for index in range(chips.count()):
            chips.nth(index).click()
            page.wait_for_function("i => document.querySelectorAll('.dock__claim')[i].getAttribute('aria-pressed') === 'true'", arg=index)
            if "safety-gate-policy" in (page.locator(".pane__map").get_attribute("href") or ""):
                break
        page.locator('.pane__map[href*="safety-gate-policy"]').click()
        page.wait_for_selector('.map-card[data-selected][data-claim="safety-gate-policy"]')
        page.wait_for_selector('.map-word[data-compare="safe-or-capped"]')
        # The comparison groups three accounts under one event. Following the
        # complaint should retain the selected passage and its date on reload.
        page.goto(URL + "/#/map?r=company-pauses")
        page.locator('.map-panel a[href="#/timeline?r=company-pauses"]').click()
        scope = page.locator(".tlp__scope--comparison")
        scope.wait_for()
        # Each event appears once even if the comparison uses several passages.
        events = page.locator(".tlp .ev").evaluate_all("rows => rows.map(row => row.id)")
        assert len(events) == len(set(events)), events
        assert {"ev-e-2026-09-20-b", "ev-amodei-time-interview-2026-11-30",
                "ev-e-2026-11-30-e", "ev-e-2027-01-a", "ev-anthropic-alignment-risk-update-2026-12-10",
                "ev-amodei-60-minutes-2026-12-09"} <= set(events), events
        interview = page.locator("#ev-amodei-60-minutes-2026-12-09")
        interview.locator(".ev__head").click()
        for second, claim in [(3460, "six-week-delay-example"), (3493, "internal-rollout")]:
            passage = interview.locator(".ev__cited li").filter(
                has=page.locator(f'a[href$="drOg1MMECHI&t={second}s"]'))
            passage.locator(f'a[href*="pair={claim}%3Eoa-september-pause"]').wait_for()
        interview.locator(".ev__head").click()
        field = page.locator("input.tlp__filter, .tlp__filter input")
        for phrase in ("25 September 2026", "16 November 2026", "paragraph 85"):
            field.fill(phrase)
            assert page.locator(".tlp .ev").count() == 1
        field.fill("")
        scope.locator('a[href="#/compare?r=company-pauses"]').click()
        show_all(page)
        open_records(point)
        point.locator('a[href*="timeline?e=e-2026-09-20-b"][href$="ref=5"]').click()
        selected = page.locator(".ev__cited li[data-chosen]")
        selected.locator('a[href$="#page=24"]').wait_for()
        page.reload()
        # The event's sources are drawn after the reload: wait for the chosen one before reading it.
        selected.locator('a[href$="#page=24"]').wait_for()
        selected.get_by_text("16 November 2026").wait_for()
        assert "16 November 2026" in selected.inner_text()
        assert page.locator(".ev__cited > ul > li").count() == 3
        page.goto(URL + "/#/timeline?e=e-2026-09-20-b&r=benefit-and-control")
        page.locator("#ev-e-2026-09-20-b[data-open]").wait_for()
        assert not scope.count()
        page.goto(URL + "/#/questions?checks=1&e=openai&find=first%20mistake")
        page.locator('.qsp__row[href$="oa-measurement.s02?q=check"]').click()
        check = page.locator(".ask[data-open]", has_text="Is a monitor good enough")
        check.locator('a[href*="astra-edits"]').click()
        page.reload()
        note = page.locator(".snote[data-open]", has_text="An OpenAI monitor missed 19 of 30")
        note.locator('a[href$="#page=98"]').wait_for()
        note.get_by_role("link", name="Back to the question", exact=False).click()
        check.locator('a[href*="astra-edits"]').wait_for()
        check.locator('a[href*="timeline?s=oa-measurement.s02"]').click()
        page.locator(".tlp .ev").first.wait_for()
        page.go_back()
        check.locator('a[href*="astra-edits"]').wait_for()
        page.go_back()
        page.locator('.qsp__row[href$="oa-measurement.s02?q=check"]').wait_for()
        assert page.locator(".qsp__filter input").input_value() == "first mistake"
        print("weighing evidence", "question, note, locator, reload, timeline and return to search")
        page.goto(URL + "/#/questions?e=openai")
        query = page.locator(".qsp__filter input")
        query.fill("82.89")
        page.locator(".qsp__answer mark", has_text="82.89").wait_for()
        assert page.locator(".qsp__row").count() == 1
        page.locator(".qsp__row").click()
        answer = page.locator(".ask[data-open]", has_text="KernelGen")
        answer.locator('a[href$="#page=33"]').wait_for()
        assert answer.locator(".snote__source").count() == 3
        page.go_back()
        page.locator(".qsp__answer").wait_for()
        assert query.input_value() == "82.89"
        page.locator(".qsp__status button").click()
        query.fill("7:49")
        page.locator(".qsp__source").first.wait_for()
        assert page.locator(".qsp__row").count() == 2
        page.reload()
        page.locator('.qsp__source[href*="s05%3F10.2"]').click()
        page.locator('.srcnotes [data-origin] a[href$="q=10"]').click()
        page.locator('.ask[data-open] a[href*="t=469s"]').wait_for()
        print("question filters", "answer, back, timestamp, second citation and return to answer")
        print("linked views", "map, comparison, search, source occurrences, event, answer and linked notes")
    finally:
        page.close()


def check_recording(browser):
    """A clip has one play action, plus distinct links to its readings."""
    page = browser.new_page(viewport={"width": 1440, "height": 790})
    try:
        page.goto(URL + "/#/sources?s=amodei-60-minutes-extended&t=4520")
        source = page.locator(".srow[data-open]")
        source.locator(".source-citations li").first.wait_for()
        assert source.locator('a[href$="t=4520s"]').count() == 1
        assert source.inner_text().count("Douthat asks about a final limit") == 1
        for width in [1440, 390]:
            page.set_viewport_size({"width": width, "height": 820})
            assert source.locator(".sdetail a").evaluate_all(
                "els => els.every(el => !getComputedStyle(el).textDecorationLine.includes('underline'))")
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        source.locator(".source-locations__guide").click()
        page.locator(".qsp__clip").first.wait_for()
        page.get_by_role("button", name="Read all answers").click()
        page.locator(".qsp__clip .qsp__answer").first.wait_for()
        times = page.locator(".qsp__clip > a").evaluate_all(
            "els => els.map(el => parseInt(new URL(el.href).searchParams.get('t')))")
        assert len(times) >= 50 and times == sorted(times)
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        query = page.locator(".qsp__filter input")
        query.fill("lobbying")
        page.locator('.qsp__clip a[href$="legislative-commitment.s01?q=5"]').click()
        page.locator('.ask[data-open] a[href$="drOg1MMECHI&t=2706s"]').first.wait_for()
        page.go_back()
        page.locator(".qsp__clip .qsp__answer").first.wait_for()
        assert query.input_value() == "lobbying"
        page.goto(URL + "/#/questions?s=a16z-altman-dec-2026")
        page.locator(".qsp__clip").first.wait_for()
        guides = page.get_by_role("button", name="Questions by source", exact=True)
        assert guides.get_attribute("aria-expanded") == "false"
        guides.click()
        page.locator('.qsp__guides a[href*="ackman-master-investor"]').click()
        page.locator('.qsp__clip a[href*="DDNt5vKpK9Y"]').first.wait_for()
        assert guides.get_attribute("aria-expanded") == "false"
        page.set_viewport_size({"width": 1440, "height": 820})
        guides.click()
        page.locator('.qsp__guides a[href*="anthropic-scaling-agents-pdf"]').click()
        page.locator('.qsp__clip a[href$=".pdf#page=3"]').first.wait_for()
        page.set_viewport_size({"width": 390, "height": 820})
        pages = page.locator(".qsp__clip > a").evaluate_all(
            "els => els.map(el => Number(new URL(el.href).hash.slice(6)))")
        assert len(pages) >= 25 and pages == sorted(pages) and min(pages) > 0 and max(pages) <= 22
        assert page.locator('.qsp__status a[href*="anthropic.com/institute/scaling-agents"]').count() == 1
        page.get_by_role("button", name="Read all answers").click()
        query.fill("500 times")
        page.locator('.qsp__clip a[href$="recursive-speed-limit.s05?q=12"]').click()
        page.locator('.ask[data-open] a[href$=".pdf#page=4"]').first.wait_for()
        page.go_back()
        page.locator(".qsp__clip .qsp__answer").first.wait_for()
        assert query.input_value() == "500 times"
        page.goto(URL + "/#/sources?s=anthropic-scaling-agents-pdf&page=15")
        page.get_by_role("link", name="Report guide", exact=True).click()
        page.locator('.qsp__clip a[href$="oa-measurement.s01?q=14"]').click()
        page.locator('.ask[data-open] a[href$=".pdf#page=15"]').first.wait_for()
        page.goto(URL + "/#/sources?s=clark-sky-news-2026-12-15&t=523")
        page.locator(".source-locations__guide").click()
        page.locator('.qsp__clip a[href$="4JYEDaWYfY0&t=523s"]').wait_for()
        assert page.locator(".qsp__part").count() == 8
        starts = page.locator(".qsp__clip > a").evaluate_all(
            "els => els.map(el => parseInt(new URL(el.href).searchParams.get('t')))")
        assert len(starts) >= 38 and starts == sorted(starts) and 0 not in starts
        query.fill("8:43")
        page.locator('.qsp__clip a[href$="safety-levers.s05?q=4"]').click()
        answer = page.locator(".ask[data-open]")
        # The full exchange starts at 8:43. The excerpt at the beginning is a secondary citation.
        answer.locator('a[href$="4JYEDaWYfY0&t=523s"]').first.wait_for()
        answer.locator('a[href$="4JYEDaWYfY0&t=0s"]').first.wait_for()
        page.go_back()
        assert query.input_value() == "8:43"
        query.fill("2028")
        page.locator('.qsp__clip a[href$="recursive-speed-limit.s05?q=14"]').click()
        answer.locator('a[href*="jack-clark.net/2026/10/12/"]').first.wait_for()
        page.goto(URL + "/#/sources?s=anthropic-undercurrents")
        page.get_by_role("link", name="Report guide", exact=True).click()
        page.locator(".qsp__answer").first.wait_for()
        pages = page.locator(".qsp__clip > a").evaluate_all(
            "els => els.map(el => Number(new URL(el.href).hash.slice(6)))")
        assert len(pages) >= 37 and pages == sorted(pages) and 1 <= min(pages) <= max(pages) <= 17
        assert page.locator('.qsp__status a[href*="anthropic.com/research/economic-index-december-2026-report"]').count() == 1
        query.fill("2.5 percentage points")
        item = page.locator(".qsp__clip").filter(has_text="Is AI the reason US workers’ share")
        # Note 28 is on page 19 of the appendix. The main PDF has only 17 pages.
        main = item.locator('a[href$=".pdf#page=7"]').get_attribute("href")
        appendix = item.get_by_role("link", name="Appendix p. 19").get_attribute("href")
        assert main.split("#")[0] != appendix.split("#")[0] and appendix.endswith("#page=19")
        item.locator(".qsp__row").click()
        for url in (main, appendix):
            answer.locator(f'a[href="{url}"]').first.wait_for()
        group = answer.locator(".ask__document")
        assert group.locator("strong").count() == 1
        assert group.locator('a[href*="sources?s=anthropic-undercurrents-appendix"]').count() == 3
        assert answer.locator(".snote__source a").evaluate_all(
            "els => els.every(a => !getComputedStyle(a).textDecorationLine.includes('underline'))")
        page.go_back()
        item.wait_for()
        assert query.input_value() == "2.5 percentage points"
        page.goto(URL + "/#/timeline?later=1&e=anthropic-undercurrents-2026-12-15")
        later = page.locator(".ev[data-open]")
        later.locator('.ev__quote a[href*="oa-benefits.s04"]').wait_for()
        assert later.locator(".ev__sources a, .ev__quote a, .ev__more a").evaluate_all(
            "els => els.every(a => !getComputedStyle(a).textDecorationLine.includes('underline'))")
        page.goto(URL + "/#/sources?s=anthropic-conjectures-terms")
        page.get_by_role("link", name="Report guide", exact=True).click()
        page.locator(".qsp__answer").first.wait_for()
        places = page.locator(".qsp__clip > a").evaluate_all("els => els.map(el => el.href)")
        terms = "https://conjectures.claude.com/grant-terms"
        pages = [int(url.split("#page=")[1]) for url in places if ".pdf#page=" in url]
        assert len(pages) >= 27 and pages == sorted(pages) and 1 <= min(pages) <= max(pages) <= 53
        assert places.count(terms) >= 8 and all(url == terms for url in places[len(pages):])
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
        query.fill("lab it funds from publishing")
        page.locator('.qsp__clip a[href$="oa-benefits.s04?q=15"]').click()
        answer.locator(f'a[href="{terms}"]').first.wait_for()
        page.go_back()
        page.locator(".qsp__answer").first.wait_for()
        assert query.input_value() == "lab it funds from publishing"
        query.fill("270 conjectures")
        page.locator('.qsp__clip a[href$="personal-motivation.s02?q=14"]').click()
        for end in (".pdf#page=8", ".pdf#page=19", "anthropic.com/conjectures"):
            answer.locator(f'a[href$="{end}"]').first.wait_for()
        # Collections link each answer to its own primary document.
        for slug, total, groups, phrase in (
            ("spacex-and-claude", 18, 6, "How much was Anthropic prepared to pay SpaceX?"),
            ("december-2026", 35, 7, "Could two models with the same test score"),
        ):
            page.goto(URL + "/#/questions?s=" + slug + "&answers=1")
            item = page.locator(".qsp__clip").filter(has_text=phrase)
            item.locator(".qsp__answer").wait_for()
            assert page.locator(".qsp__part").count() == groups
            links = page.locator(".qsp__clip .qsp__row").evaluate_all("els => els.map(a => a.href)")
            assert len(links) == len(set(links)) == total
            passage = item.locator("a.out").get_attribute("href")
            assert ".pdf#page=" in passage
            item.locator(".qsp__row").click()
            answer.locator(f'a[href="{passage}"]').first.wait_for()
            page.go_back()
            item.wait_for()
        for source, fragment, phrase, groups in (
            ("claude-umber-finch", "h_51ea3572a2", "Why did people call Umber Finch spyware?", 7),
            ("openai-safety-cases-december", "pausing-experiments-with-large-teams-of-agents", "Why go from about 10,000 agents to 64?", 5),
            ("anthropic-model-8-pilot", "results-from-the-pilot", "What went into the 0.3%", 6),
            ("anthropic-alignment-evaluations", "automated-auditing", "Why does Anthropic give both 27%", 10),
            ("openai-eim1", "internet-access-and-safeguards", "Had OpenAI considered", 6),
            ("openai-eim1-sonnet", "8-the-agents-returned-to-the-original-task-on-their-own", "Did the wedding", 17),
            ("openai-staying-in-the-loop", "oversight-of-agent-driven-decisions", "most important decisions", 5),
            ("anthropic-expanding-safeguards", "what-about-our-own-work", "Does Anthropic keep a more capable", 4),
        ):
            page.goto(URL + "/#/sources?s=" + source)
            page.get_by_role("link", name="Report guide", exact=True).click()
            item = page.locator(".qsp__clip").filter(has_text=phrase)
            item.locator(".qsp__answer").wait_for()
            assert page.locator(".qsp__part").count() == groups
            assert page.get_by_role("link", name="Read the article", exact=True).count() == 1
            section = item.locator("a.out").get_attribute("href")
            assert section.endswith("#" + fragment)
            item.locator(".qsp__row").click()
            answer.locator(f'a[href="{section}"]').first.wait_for()
            if source == "openai-eim1":
                answer.locator('a[href$="2026_2.pdf#page=12"]').wait_for()
            if source == "anthropic-alignment-evaluations":
                answer.locator('a[href$=".pdf#page=34"]').wait_for()
            page.go_back()
            item.wait_for()
        page.goto(URL + "/#/sources?s=amodei-chip-controls")
        page.get_by_role("link", name="Questions about the post", exact=True).click()
        item = page.locator(".qsp__clip").filter(has_text="Were 660,000 chips smuggled into China?")
        item.locator(".qsp__answer").wait_for()
        assert page.locator(".qsp__part").count() == 4
        assert "466,000" in item.inner_text() and "¶ 2" in item.locator("a.out").inner_text()
        item.locator(".qsp__row").press("Enter")
        answer.locator('a[href="https://epoch.ai/publications/chip-smuggling"]').first.wait_for()
        assert "geopolitical-buffer.s04?q=10" in page.url
        page.goto(URL + "/#/sources?s=amodei-security")
        page.get_by_role("link", name="Questions about the post", exact=True).click()
        item = page.locator(".qsp__clip").filter(has_text="What did Amodei add on 30 December?")
        item.locator(".qsp__answer").wait_for()
        assert page.locator(".qsp__part").count() == 2
        assert "¶ 2" in item.locator("a.out").inner_text()
        security = "https://x.com/DarioAmodei/status/2138418069097906601"
        assert set(page.locator(".qsp__clip > a").evaluate_all("els => els.map(e => e.href)")) == {security}
        item.locator(".qsp__row").press("Enter")
        answer.locator(f'a[href="{security}"]').first.wait_for()
        assert "safety-thresholds.s02?q=9" in page.url
        page.go_back()
        item.wait_for()
        page.goto(URL + "/#/sources?s=altman-federal-agency")
        page.get_by_role("link", name="Questions about the post", exact=True).click()
        item = page.locator(".qsp__clip").filter(has_text="If society decides")
        item.locator(".qsp__answer").wait_for()
        assert page.locator(".qsp__part").count() == 6
        post = "https://x.com/sama/status/2135841878721589325"
        assert page.get_by_role("link", name="Read the post", exact=True).get_attribute("href") == post
        assert set(page.locator(".qsp__clip > a").evaluate_all("els => els.map(e => e.href)")) == {post}
        item.locator(".qsp__row").click()
        answer.locator(f'a[href="{post}"]').first.wait_for()
        page.go_back()
        item.wait_for()
        guides.click()
        page.locator('.qsp__guides a[href*="amodei-cleo-abram"]').click()
        page.locator('.qsp__clip a[href$="GZ5yON9Bhpk&t=1656s"]').first.wait_for()
        starts = page.locator(".qsp__clip > a").evaluate_all(
            "els => els.map(el => parseInt(new URL(el.href).searchParams.get('t')))")
        assert len(starts) >= 33 and starts == sorted(starts)
        query.fill("75 to 80")
        page.locator('.qsp__clip a[href*="public-updates.s03"]').click()
        for end in ("GZ5yON9Bhpk&t=1656s", ".pdf#page=8", ".pdf#page=19"):
            answer.locator(f'a[href$="{end}"]').first.wait_for()
        page.goto(URL + "/#/questions?s=inside-anthropic-conjectures")
        page.locator('.qsp__clip a[href$="mY9lemOtqmU&t=395s"]').wait_for()
        guides.click()
        page.locator('.qsp__guides a[href*="anthropic-dec10-rd-update"]').click()
        page.locator('.qsp__clip a[href$=".pdf#page=47"]').first.wait_for()
        pages = page.locator(".qsp__clip > a").evaluate_all(
            "els => els.map(el => Number(new URL(el.href).hash.slice(6)))")
        assert len(pages) >= 66 and pages == sorted(pages) and 1 <= min(pages) <= max(pages) <= 49
        print("reading guides", "clip, section and page order, grants, answers, search and return")
    finally:
        page.close()


def check_timeline_lead(browser):
    """The highlighted event is reachable without unfolding a month or selecting a chart mark."""
    for phone in (False, True):
        page = browser.new_page(viewport={"width": 375 if phone else 1440, "height": 812},
                                has_touch=phone, is_mobile=phone, reduced_motion="reduce")
        page.goto(URL + "/#/timeline")
        title = page.locator(".tlp__headline")
        title.wait_for()
        assert title.bounding_box()["y"] < 812 and "chip controls" in title.inner_text()
        assert title.locator("time").inner_text() == "A key event · 2 January 2027"
        assert "the key event" not in page.locator(".tlp").inner_text().lower()
        assert page.locator(".tlp__lead .comparison-link").get_attribute("href") == "#/compare?r=national-and-shared"
        if phone:
            assert not page.locator(".tlp .ev").count()
            title.tap()
        else:
            # One thread per direct sentence. Related background has no line.
            page.wait_for_function("""() => document.querySelector(".tpic__thread")?.getAttribute("d")?.includes("M")""")
            threads = page.locator(".tpic__thread").get_attribute("d").count("M")
            title.press("Enter")
        entry = page.locator("#ev-export-controls-law-2027-01-02[data-open]")
        entry.wait_for()
        assert 0 <= entry.bounding_box()["y"] < 812
        if not phone:
            assert threads == 2
        for sid in ("geopolitical-buffer.s06", "geopolitical-buffer.s04"):
            assert entry.locator(f'.ev__sentences a[href*="{sid}"]').count()
        page.locator(".tlp__filter").fill("Astra")
        page.locator(".tlp__lead").wait_for(state="detached")
        page.locator(".tlp__filter").clear()
        title.wait_for()
        # The selection is a filter on the same chronology, including on touch screens.
        toggle = page.locator(".tlp__selection a")
        total, selected = [int(text) for text in toggle.locator(".num").all_text_contents()]
        assert 0 < selected < total
        if phone:
            toggle.last.tap()
        else:
            toggle.last.press("Enter")
        page.wait_for_url("**/#/timeline?key=1")
        page.locator(".ev__reason").first.wait_for()
        assert page.locator(".tlp .ev").count() == page.locator(".ev__reason").count() == selected
        assert not page.locator(".tlp__lead, .ev[data-planned]").count()
        if not phone:
            assert page.locator("#tpic-events").get_attribute("aria-valuemax") == str(selected)
        page.get_by_role("button", name="Actions", exact=True).click()
        search = page.locator(".tlp__filter")
        search.fill("eleven days")
        pause = page.locator("#ev-e-2026-09-20-b")
        pause.locator(".ev__head").click()
        assert "key=1" in page.url and "kind=action" in page.url and "find=eleven+days" in page.url
        page.reload()
        pause.locator(".ev__body").wait_for()
        assert toggle.last.get_attribute("aria-current") == "page"
        search.focus()
        search.fill("no matches for these words")
        page.locator(".tlp__empty").wait_for()
        assert toggle.last.locator(".num").inner_text() == "0"
        search.clear()
        page.get_by_role("button", name="All kinds", exact=True).click()
        page.locator('.page__tools a[href*="later=1"]').click()
        assert "key=1" in page.url
        page.locator(".tlp__year--later .ev__reason").first.wait_for()
        assert page.locator(".ev").count() == int(toggle.last.locator(".num").inner_text())
        toggle.first.click()
        assert "key=1" not in page.url and "later=1" in page.url
        # A shared link to an unselected event must still show that event.
        page.goto(URL + "/#/timeline?key=1&e=openai-gpt-ada-preview-2026-12-21")
        page.locator("#ev-openai-gpt-ada-preview-2026-12-21[data-open]").wait_for()
        assert "key=1" not in page.url
        page.close()


with sync_playwright() as p:
    browser = p.chromium.launch()
    check_timeline_lead(browser)
    check_picture(browser)
    if "--picture-only" in sys.argv:
        browser.close()
        sys.exit(0)
    check_recording(browser)
    check_sentence_marks(browser)
    check_reading_space(browser)
    check_loading_answer(browser)
    check_phone_back(browser)
    check_passage_retry(browser)
    check_folded_map(browser)
    check_pointed_link(browser)
    check_linked_views(browser)
    check_graph_ports(browser)
    if "--graph-only" in sys.argv:
        browser.close()
        sys.exit(0)
    page = browser.new_page(viewport={"width": 1440, "height": 790})
    errors = []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(URL + "/#/read/amodei")
    page.wait_for_selector(".essay .s")
    page.wait_for_timeout(700)

    def show(label):
        page.wait_for_timeout(450)
        print(label, page.evaluate(STATE))

    show("open        ")
    page.mouse.move(600, 500)
    page.mouse.wheel(0, 1400)
    show("scrolled    ")
    page.hover(".s[data-s='race-to-the-top.s03']")
    show("hover       ")
    page.click(".s[data-s='race-to-the-top.s03']")
    show("click       ")
    page.keyboard.press("ArrowRight")
    show("arrow right ")
    page.keyboard.press("ArrowRight")
    show("arrow right ")
    page.click(".ask__q")
    show("question    ")
    page.keyboard.press("3")
    show("key 3       ")
    # Three events or fewer start open; with more, the first is opened here.
    if page.query_selector(".stl .ev__head") and not page.query_selector(".stl .ev[data-open]"):
        page.click(".stl .ev__head")
    print("event opened", page.evaluate("document.querySelector('.stl .ev[data-open] .ev__sources a')?.textContent"))
    page.keyboard.press("4")
    show("key 4       ")
    print("facts shown ", page.evaluate("document.querySelectorAll('.sources .snote').length"))
    page.keyboard.press("5")
    show("key 5       ")
    page.keyboard.press("Escape")
    show("escape      ")
    page.goto(URL + "/#/read/amodei/recursive-speed-limit.s07")
    show("deep link   ")
    page.keyboard.press("e")
    show("key e       ")
    page.keyboard.press("2")
    show("key 2       ")
    page.click(".lg .lg__group .claim")
    show("graph card  ")
    page.go_back()
    show("back        ")
    page.click(".cite")
    show("author link ")
    page.goto(URL + "/#/timeline")
    page.wait_for_selector(".tlp .ev")
    page.click(".tlp .ev__head")
    print("timeline    ", page.evaluate("""({rows: document.querySelectorAll('.tlp .ev').length,
      open: document.querySelector('.tlp .ev[data-open] .ev__title')?.textContent, hash: location.hash})"""))
    page.click(".tlp .ev[data-open] .ev__sentences a")
    show("to sentence ")
    page.goto(URL + "/#/questions")
    page.wait_for_selector(".fold__head")
    parts = page.locator(".fold").count()
    page.click(".fold__head >> nth=1")
    page.click(".qsp__para .fold__head >> nth=1")
    print("questions   ", {"parts": parts, "shown": page.evaluate("document.querySelectorAll('.qsp__row').length")})
    page.click(".qsp__row >> nth=4")
    show("to answer   ")
    page.hover(".essay .term")
    page.wait_for_timeout(400)
    print("definition  ", page.evaluate("document.querySelector('.term-tip .term-tip__label')?.textContent"))
    page.click(".term-tip .textlink")
    print("more        ", page.evaluate("!!document.querySelector('.term-tip[data-more]')"))
    page.mouse.move(5, 300)
    # A term that means something particular in one sentence says so first.
    page.goto(URL + "/#/read/amodei/frontier-scope.s02")
    page.wait_for_selector(".essay .term[data-at]")
    page.hover(".essay .term[data-at]")
    page.wait_for_timeout(400)
    print("local sense ", page.evaluate("""(() => { const tip = document.querySelector('.term-tip'); return tip && {term: tip.querySelector('.term-tip__label').textContent,
      text: tip.querySelector('.term-tip__text').textContent.slice(0, 60), labelled: /^(Here|In general)\\./.test(tip.querySelector('.term-tip__text').textContent)}; })()"""))
    page.mouse.move(5, 300)
    # A number after a phrase of the explanation opens the source for that phrase.
    page.goto(URL + "/#/read/amodei/training-delay.s02")
    page.wait_for_selector(".context .cite-n button")
    cited = page.evaluate("document.querySelectorAll('.context .cite-n').length")
    page.hover(".context .cite-n button")
    lit = page.evaluate("document.querySelectorAll('.context .cited[data-lit]').length")
    page.click(".context .cite-n button")
    page.wait_for_timeout(450)
    print("cited phrase", {"numbers": cited, "lit": lit, "tab": page.evaluate("document.querySelector('.tabs__tab[aria-selected=true]')?.textContent"),
                           "source": page.evaluate("document.querySelector('.sources .src[data-flash] .src__title')?.textContent"),
                           "tells": page.evaluate("document.querySelectorAll('.sources .snote__tells').length")})
    # Pointing at a card in the graph changes the line under it. The drawing must not move when it does.
    page.goto(URL + "/#/read/amodei/competition-mechanism.s08?v=graph")
    page.wait_for_selector(".lg .lg__group .claim")
    page.wait_for_timeout(500)
    tops = [page.evaluate("document.querySelector('.dock__canvas').getBoundingClientRect().top")]
    said = set()
    for index in range(page.locator(".lg .lg__group .claim").count()):
        page.locator(".lg .lg__group .claim").nth(index).hover()
        page.wait_for_timeout(200)
        tops.append(page.evaluate("document.querySelector('.dock__canvas').getBoundingClientRect().top"))
        said.add(page.evaluate("document.querySelector('.dock__explain p[data-on]')?.textContent.slice(0, 30)"))
    page.mouse.move(5, 300)
    print("graph steady", {"cards": len(tops) - 1, "captions": len(said), "moved": max(tops) - min(tops)})
    # The Graph tab fills the pane from the tabs to the foot bar. On a desktop monitor every card
    # of the largest small graph is whole inside the frame.
    page.set_viewport_size({"width": 1920, "height": 953})
    page.goto(URL + "/#/read/amodei/collective-action.s01?v=graph")
    page.wait_for_selector(".lg .lg__group .claim")
    page.wait_for_timeout(600)
    print("graph fits  ", page.evaluate("""(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      const frame = box('.dock__canvas');
      const cards = [...document.querySelectorAll('.lg .claim')].map(c => c.getBoundingClientRect());
      return {top: Math.round(box('.dock').top - box('.tabs').bottom), bar: document.querySelector('.pane__bar').innerText.replace(/\\s+/g, ' '),
              cards: cards.length, cut: cards.filter(c => c.top < frame.top || c.bottom > frame.bottom || c.left < frame.left || c.right > frame.right).length,
              foot: Math.round(box('.pane__bar').top - box('.dock').bottom), share: +(box('.dock').height / box('.pane').height).toFixed(2)};
    })()"""))
    # A card is a way into the essay: the pointer marks where its claim is made, selecting it opens
    # the claim with a Back button and leaves the essay where it is, and Back returns.
    page.goto(URL + "/#/read/amodei/risk-assessments.s04?v=graph")
    page.wait_for_selector(".lg .lg__group .claim")
    page.wait_for_timeout(500)
    if page.locator(".dock__more").count():
        page.click(".dock__more")
    start = page.evaluate("scrollY")
    marks = "({point: document.querySelectorAll('.s[data-claim-point]').length, open: document.querySelectorAll('.s[data-claim]').length, back: document.querySelector('.pane__back')?.innerText ?? null, home: document.querySelectorAll('.lg__card[data-home]').length, moved: Math.abs(scrollY - %d) > 4})" % start
    page.hover(".lg .claim:has-text('Unreleased models')")
    page.wait_for_timeout(250)
    print("card pointed", page.evaluate(marks))
    page.click(".lg .claim:has-text('Safety law needs')")
    page.wait_for_timeout(1200)
    print("card opened ", page.evaluate(marks))
    page.click(".pane__back")
    page.wait_for_timeout(1200)
    page.mouse.move(5, 300)
    print("card back   ", page.evaluate(marks))
    page.set_viewport_size({"width": 1440, "height": 790})
    page.goto(URL + "/#/background")
    page.wait_for_selector(".bg__row")
    closed = page.evaluate("document.documentElement.scrollHeight")
    page.click(".bg__head >> nth=3")
    page.click("#ten-openai .bg__head")
    print("background  ", page.evaluate("""({rows: document.querySelectorAll('.bg__row').length, open: [...document.querySelectorAll('.bg__row[data-open] .bg__title')].map(t => t.textContent),
      places: document.querySelectorAll('.bg__row[data-open] .where-line a').length, ten: document.querySelectorAll('#ten-openai .bg__ten li').length + 1})"""), "page height closed", closed)
    # The glossary is a page of its own under More. A link to a term on the old Background page opens it there.
    page.goto(URL + "/#/background?t=alignment")
    page.wait_for_selector(".gl__row")
    arrived = page.evaluate("({hash: location.hash, open: document.querySelector('.gl__row[data-open] .gl__label')?.textContent ?? null})")
    page.click(".gl__head >> nth=3")
    print("glossary    ", arrived, page.evaluate("""({terms: document.querySelectorAll('.gl__row').length, open: document.querySelector('.gl__row[data-open] .gl__label')?.textContent,
      places: document.querySelectorAll('.gl__row[data-open] .where-line a').length, filter: getComputedStyle(document.querySelector('input.find')).borderTopLeftRadius, hash: location.hash,
      menu: document.querySelector('.topbar__more')?.textContent})"""))
    page.click(".topbar__more")
    page.click(".topbar-menu [role=menuitem]:has-text('About this site')")
    print("about       ", page.evaluate("document.querySelector('dialog.about[open] .sheet__title')?.textContent"))
    page.keyboard.press("Escape")
    # Pointing at another sentence changes nothing in the pane: the notes stay on the sentence in
    # hand while the pointer crosses the essay to the pane, so a dotted word there opens its definition.
    page.goto("about:blank")
    page.goto(URL + "/#/read/amodei")
    page.wait_for_selector(".essay .s")
    page.wait_for_timeout(900)
    shown = page.evaluate("document.querySelector('.context__lead')?.textContent.slice(0, 30)")
    spot = page.locator(".essay .s[data-s='personal-motivation.s04']").first.bounding_box()
    page.mouse.move(spot["x"] - 80, spot["y"] - 60)
    page.mouse.move(spot["x"] + 40, spot["y"] + 8, steps=4)
    page.wait_for_timeout(500)
    pointed = page.evaluate("document.querySelector('.context__lead')?.textContent.slice(0, 30)")
    word = page.locator(".pane .context__lead .term[data-term]").first.bounding_box()
    page.mouse.move(word["x"] + word["width"] / 2, word["y"] + word["height"] / 2, steps=25)
    page.wait_for_timeout(700)
    print("no preview  ", {"pointing_kept_notes": pointed == shown,
                           "same_notes": page.evaluate("document.querySelector('.context__lead')?.textContent.slice(0, 30)") == shown,
                           "definition": page.evaluate("document.querySelector('.term-tip .term-tip__label')?.textContent ?? null"),
                           "author_links": page.evaluate("getComputedStyle(document.querySelector('.essay .cite')).textDecorationStyle")})
    page.mouse.move(5, 300)
    # A link along the outline is named by the heading of its group, whichever of the two claims is
    # open, and pointing at the claim at the other end picks the link out.
    places = {}
    for end, other in (("common-rules", "voluntary-coordination"), ("voluntary-coordination", "common-rules")):
        page.goto(URL + "/#/map?c=" + end)
        page.locator(f'.map-card[data-selected][data-claim="{end}"]').wait_for()
        page.wait_for_timeout(900)
        page.hover(f".map-card[data-claim='{other}'] .map-card__t")
        page.locator(".map-pointed__rel").wait_for()
        places[end] = page.locator(".map-pointed__rel").inner_text()
    print("map links   ", places)
    assert places == {"common-rules": "Is limited by", "voluntary-coordination": "Limits"}, places
    # Off the link, the panel is back on the claim.
    page.mouse.move(5, 5)
    page.locator(".map-tabs__tab").first.wait_for()
    # The panel beside the map: three tabs with counts, and a row under Links picks its line out on the map.
    tabs = page.evaluate("[...document.querySelectorAll('.map-tabs__tab')].map(t => t.textContent)")
    page.locator(".map-tabs__tab", has_text="Links").click()
    page.wait_for_timeout(250)
    page.locator(".map-conn").first.hover()
    page.wait_for_timeout(300)
    print("map panel   ", {"tabs": tabs, "rows": page.evaluate("document.querySelectorAll('.map-conn').length"),
                           "row": page.evaluate("document.querySelector('.map-conn[data-hot] .map-conn__title')?.textContent ?? null"),
                           "card": page.evaluate("document.querySelector('.map-word[data-hot]')?.dataset.to ?? null")})
    page.locator(".map-tabs__tab").first.click()
    page.mouse.move(5, 400)
    # A blue link compares passages from two essays. Follow it both ways.
    page.goto(URL + "/#/map?c=oa-monitorability")
    bridge = page.locator('.map-word[data-compare="monitoring-control"]').first
    bridge.wait_for()
    strokes = page.locator(".map-line[data-lit], .map-line--across").evaluate_all(
        "els => [...new Set(els.map(el => getComputedStyle(el).stroke))]")
    assert len(strokes) == 2, strokes
    bridge.click()
    point = page.locator("#cmp-monitoring-control-open")
    selected = point.locator(".pt__links a[aria-current]").get_attribute("href")
    assert "pair=" in selected and point.locator(".face__quote").count() >= 2
    point.locator('a[href^="#/map?r=monitoring-control&pair="]').click()
    page.wait_for_function("document.querySelectorAll('.map-word[data-compare=monitoring-control]').length === 1")
    page.locator(".map-panel a[href*='compare?r=monitoring-control&pair=']").click()
    assert point.locator(".pt__links a[aria-current]").get_attribute("href") == selected
    point.locator('a[href^="#/map?r=monitoring-control&pair="]').click()
    page.get_by_text("Show all links for this comparison", exact=True).click()
    page.wait_for_function("document.querySelectorAll('.map-word[data-compare=monitoring-control]').length > 1")
    assert not page.locator(".map-word:not([data-compare])").count()
    print("comparison  ", {"colours": strokes, "back": page.url})
    # A topic in the contents key: pointing at it opens its card, and each click goes to its next
    # sentence, through this essay and then the other.
    page.goto(URL + "/#/read/amodei")
    # There is no Topics switch. The key is in the contents column, which shows while the pointer is on it.
    page.wait_for_selector(".topics__row", state="attached")
    assert not page.get_by_role("switch", name="Topics").count()
    row = ".topics__row[data-topic-tip='thresholds']"
    page.wait_for_timeout(900)
    page.hover(".contents .where")
    page.wait_for_selector(".contents[data-reveal]")
    page.hover(row)
    page.wait_for_timeout(600)
    card = page.evaluate("document.querySelector('.topic-tip')?.innerText.replace(/\\n+/g, ' | ').slice(0, 90)")
    stops = []
    for _ in range(8):
        page.click(row)
        page.wait_for_timeout(700)
        stops.append(page.evaluate("location.hash.split('/')[2] + ':' + (document.querySelector('.s[data-pin], .s[data-follow]')?.dataset.s ?? '')"))
    print("topic       ", {"card": card, "stops": stops, "count": page.evaluate("document.querySelector('.topics__row[aria-pressed=true] .count')?.textContent")})
    page.click(".topics__clear")
    page.mouse.move(5, 300)
    # A link to a sentence, opened fresh, opens the essay on it in Auto select: the pane is on that
    # sentence, the address keeps naming it (so a reload or Back returns there) until the reading
    # moves on, and then the pane follows and the address drops it.
    page.goto("about:blank")
    page.goto(URL + "/#/read/amodei/fourteen-day-experiment.s01")
    page.wait_for_selector(".essay .s")
    page.wait_for_timeout(900)
    linked = page.evaluate("({mode: document.querySelector('.pane')?.dataset.state, on: document.querySelector('.s[data-follow]')?.dataset.s ?? null, hash: location.hash})")
    page.mouse.move(600, 400)
    page.mouse.wheel(0, 600)
    page.wait_for_timeout(700)
    after = page.evaluate("({on: document.querySelector('.s[data-follow]')?.dataset.s ?? null, hash: location.hash})")
    assert linked == {"mode": "following", "on": "fourteen-day-experiment.s01", "hash": "#/read/amodei/fourteen-day-experiment.s01"}, linked
    assert after["on"] != "fourteen-day-experiment.s01" and after["hash"] == "#/read/amodei", after
    print("link opens  ", {**linked, "after_scroll": after})
    # Compare: a chosen topic keeps only its questions lit, and Escape lights every one again.
    page.goto(URL + "/#/compare")
    page.wait_for_selector(".thread[data-point]")
    lit = "[...document.querySelectorAll('.answers tr[data-point]')].filter(row => getComputedStyle(row.cells[0]).opacity === '1').length"
    every = page.evaluate(lit)
    page.mouse.move(700, 5)
    page.select_option(".face__topics select", "competition")
    chosen = page.evaluate(lit)
    threads = page.locator(".thread[data-lit]").count()
    page.keyboard.press("Escape")
    assert (every, chosen, threads, page.evaluate(lit)) == (18, 2, 4, 18), (every, chosen, threads, page.evaluate(lit))
    print("compare     ", {"all": every, "one_topic": chosen, "its_threads": threads, "after_escape": page.evaluate(lit)})
    # The guided tour, from the "?" key. It plays by itself, and each step shows what its thing does
    # on the page: a sentence is selected, its questions opened, a card of the graph opened, a point
    # opened; on the map a claim is opened, the pointer rests on two of its links and the panel shows
    # each, and Close folds the map back; then the More menu is opened. It ends where it began.
    page.goto(URL + "/#/read/amodei/risk-assessments.s04")
    page.wait_for_timeout(600)
    before = page.evaluate("[location.hash, Math.round(scrollY)]")
    esc_uses = page.evaluate("localStorage.getItem('fer-map-esc')")
    page.keyboard.press("?")
    seen, did, links, folded, covered, run = [], {}, [], [], [], 0
    for _ in range(700):
        page.wait_for_timeout(120)
        title = page.evaluate("document.querySelector('.tour:not([data-waiting]) .tour__title')?.textContent ?? null")
        if not title:
            continue
        now = page.evaluate("""({pin: document.querySelector('.s[data-pin]')?.dataset.s ?? null, asked: document.querySelectorAll('.askcard .askcard__row').length,
          marked: document.querySelectorAll('.s[data-claim]').length, row: document.querySelectorAll('.answers tr[data-open]').length,
          claim: document.querySelectorAll('.map-card[data-selected]').length, menu: document.querySelectorAll('.topbar-menu').length,
          page: location.hash.split('/')[1].split('?')[0]})""")
        if title not in did:
            seen.append(title)
            did[title] = now
        for key, value in now.items():
            did[title][key] = value if key in ("pin", "page") else max(did[title][key], value)
        if title in ("See both arguments", "Hover over a link", "Fold the map back"):
            on_map = page.evaluate("""(() => {
              const card = document.querySelector('.tour').getBoundingClientRect();
              const lit = [...document.querySelectorAll('.tour-ring')].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect());
              const whole = lit.some((r) => r.width > innerWidth * 0.6 && r.height > innerHeight * 0.6);
              const over = (r) => r.left < card.right - 4 && card.left < r.right - 4 && r.top < card.bottom - 4 && card.top < r.bottom - 4;
              // While the whole map is lit the card may cover none of its claims; else none of the few lit things.
              const things = whole ? [...document.querySelectorAll('.map-world .map-card__t, .map-world .map-word')].map((e) => e.getBoundingClientRect()) : lit;
              return {link: document.querySelector('.map-pointed__rel')?.textContent ?? null, hot: document.querySelector('.map-word[data-hot]')?.textContent ?? null,
                cards: document.querySelectorAll('.map-world .map-card').length, panel: !!document.querySelector('.map-panel--claim'),
                still: getComputedStyle(document.querySelector('.tour')).left === document.querySelector('.tour').style.left, covers: things.filter(over).length};
            })()""")
            if title == "Hover over a link" and on_map["link"] and (on_map["hot"] or "").startswith(on_map["link"]) and on_map["link"] not in links:
                links.append(on_map["link"])
            if title == "Fold the map back":
                folded.append((on_map["cards"], on_map["panel"]))
            # Only where it stays there: when a panel opens under it the card leaves at once, and on
            # its way to a new place it passes over things.
            run = run + 1 if on_map["still"] and on_map["covers"] else 0
            if run >= 3:
                covered.append((title, on_map["covers"]))
        if title == "New to this?" and now["menu"]:
            break
    page.wait_for_timeout(600)
    page.keyboard.press("Escape")
    page.wait_for_timeout(900)
    assert seen == ["Click any sentence", "Ask about a sentence", "Follow the argument", "Auto select or Manual", "Compare the essays",
                    "See both arguments", "Hover over a link", "Fold the map back", "New to this?"], seen
    print("tour        ", {"steps": seen, "selected": did["Click any sentence"]["pin"] != "risk-assessments.s04", "questions": did["Ask about a sentence"]["asked"],
                           "marked": did["Follow the argument"]["marked"] > 0, "row": did["Compare the essays"]["row"], "claim": did["See both arguments"]["claim"],
                           "links": links, "folded": [folded[0], folded[-1]], "card_over_lit": covered[:4],
                           "menu": did["New to this?"]["menu"], "menu_closed": page.evaluate("!document.querySelector('.topbar-menu')"),
                           "pages": [did[title]["page"] for title in seen], "back_at": page.evaluate("location.hash"), "open": page.evaluate("!!document.querySelector('.tour')"),
                           "views": page.evaluate("[...document.querySelectorAll('.topbar__views > *')].map(e => e.textContent)")})
    assert did["Ask about a sentence"]["asked"] and did["Follow the argument"]["marked"] > 0
    assert did["Compare the essays"]["row"] and did["See both arguments"]["claim"] and did["New to this?"]["menu"]
    # The pointer rested on a link inside the essay and on one to the other essay, and the panel showed each.
    assert len(links) == 2 and links[0].startswith("Motivates") and links[1].startswith("They want different things"), links
    # Close folded the map back to its opening claims, with no panel.
    assert folded[0][1] and folded[-1] == (20, False), (folded[0], folded[-1])
    assert not covered, f"The tour's card sat over something lit: {covered[:6]}"
    assert page.evaluate("localStorage.getItem('fer-map-esc')") == esc_uses, "The tour's own Close must not count as the reader's use of Esc"
    page.wait_for_timeout(1200)
    after = page.evaluate("[location.hash, Math.round(scrollY)]")
    assert after[0] == before[0] and abs(after[1] - before[1]) < 4, f"The tour must end where it began: {before} then {after}"
    assert not page.evaluate("!!document.querySelector('.tour')")
    assert page.evaluate("document.querySelector('.pane').dataset.view") == "notes", "The tour must leave the tab as it found it"
    assert not page.locator(".lg").count()
    # After the page settles nothing should keep changing.
    page.goto(URL + "/#/read/amodei/recursive-speed-limit.s07")
    page.wait_for_timeout(1500)
    idle = page.evaluate("""() => new Promise(done => { let n = 0; const o = new MutationObserver(l => n += l.length);
      o.observe(document.body, {subtree: true, childList: true, attributes: true, characterData: true});
      setTimeout(() => { o.disconnect(); done(n); }, 2000); })""")
    print("idle mutations", idle, "errors", errors[:5])
    browser.close()
