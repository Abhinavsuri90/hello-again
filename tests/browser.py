"""Clicks through the app in a real browser. Usage: python tests/browser.py [url]"""
import functools, glob, http.server, os, sys, threading
from urllib import parse
from playwright.sync_api import sync_playwright
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); n = 0
def ok(name, cond, got=""):
    global n; n += 1; print("ok " if cond else "FAILED", name, "" if cond else repr(got)); assert cond, name
if len(sys.argv) > 1: URL = sys.argv[1]
else:
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a): pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=R + "/docs")); threading.Thread(target=srv.serve_forever, daemon=True).start(); URL = f"http://127.0.0.1:{srv.server_port}/"
exe = sorted(glob.glob(os.path.expanduser("~/Library/Caches/ms-playwright/chromium_headless_shell-*/*/*headless*shell")))
with sync_playwright() as p:
    b = p.chromium.launch(**({"executable_path": exe[-1]} if exe else {})); c = b.new_context(viewport={"width": 1280, "height": 900}); g = c.new_page(); errs = []; g.on("pageerror", lambda e: errs.append(str(e)))
    first = lambda: g.locator("#people summary b").first.inner_text(); tab = lambda t: g.click(f"[data-tab={t}]"); txt = lambda s: g.inner_text(s)
    def paste(t):
        if g.locator("#paste").is_hidden(): g.click("#paste-toggle")
        g.fill("#text", t); g.click("#read")
    LIST = "Date,Name,Amount\n01/02/2024,Lim Mei,50\n01/03/2024,Raj Kumar,40\n01/03/2024,Siti Ali,30\n"
    g.goto(URL); g.wait_for_selector("#people summary"); ok("sample list loads", "180 people" in txt("#status"), txt("#status"))
    half = txt("#expect"); g.select_option("#response", "1"); ok("the forecast follows the stated assumption", txt("#expect") != half); g.select_option("#response", "0.5")
    paste(LIST); who = first(); g.click("#people summary"); g.click(".compose >> text=Don't contact again"); ok("a person who said no leaves the list", first() != who)
    g.click("#people summary"); two = first(); g.click(".compose >> text=Mark as sent"); paste(LIST + "01/04/2024,Wong Li,20\n")
    left = [x for x in g.locator("#people summary b").all_inner_texts()]; ok("both records survive a new list", who not in left and two not in left and len(left) == 2, left)
    g.reload(); g.wait_for_selector("#people summary"); left = g.locator("#people summary b").all_inner_texts(); ok("and a page reload", who not in left and two not in left, left)
    ok("no donor name is kept in those records", not any(who.split()[0].lower() in g.evaluate(f"localStorage.getItem('ha_{k}')||''").lower() for k in ("no", "sent")))
    tab("rest"); ok("both are under Leave alone", g.locator("#people li").count() == 2); tab("ask")
    g.click("#sent-all"); ok("mark all as sent empties today's list", "Nobody to ask" in txt("#people"), txt("#people")); g.click("#tab-note button"); ok("undo brings them back", g.locator("#people summary").count() == 2)
    g.click("#sample"); g.fill("[name=owed]", "1840.50"); ok("a bill with sen is accepted", "1,841" in txt("#owe-title") and g.locator("#bill-error").is_hidden(), txt("#owe-title"))
    g.fill("[name=owed]", ""); ok("an empty amount shows an error", g.locator("#bill-error").is_visible()); g.fill("[name=owed]", "1840")
    donor = first(); g.click("#people summary"); g.click(".compose >> text=Tulis dalam BM"); m = g.locator(".compose textarea").input_value(); ok("the Malay message has no English reason", "pembedahan kaki patah" in m and "surgery" not in m, m); g.click(".compose >> text=Write in English")
    with c.expect_page() as pop: g.click(".compose >> text=See the donor's page")
    d = pop.value; d.wait_for_selector("#go"); d.click("#go"); ok("the pretend gift is recorded", "pretend gift is recorded" in d.inner_text("#done")); g.wait_for_timeout(300)
    ok("the gift reaches the rescuer's page and the donor moves", "still owed" in txt("#owe-title") and "given since" in txt("#owe-note") and first() != donor, txt("#owe-note"))
    tab("thank"); g.fill("#news", "She is eating again"); m = parse.unquote(g.locator("#people li a").first.get_attribute("href")); ok("the thank-you names the new gift, the bill and the news", "for Coco's vet bill has arrived" in m and "now down to" in m and "She is eating again. From" in m, m)
    m = parse.unquote(g.locator("#people li a").nth(1).get_attribute("href")); ok("the message can be read before sending", "She is eating again" in txt("#news-preview") and "Message to" in txt("#news-preview"), txt("#news-preview")); ok("an earlier donor is thanked for the earlier gift", "you gave in" in m, m); g.fill("#news", ""); tab("ask"); ok("the news box is only on the thank-you tab", g.locator("#news-wrap").is_hidden())
    href = d.url; e = c.new_page(); e.route("**/give.js", lambda r: None); e.goto(href, wait_until="commit"); e.wait_for_selector("#go"); ok("the give button waits until the page is ready", e.locator("#go").is_disabled()); e.close()
    g.fill("[name=pet]", "Milo"); ok("a new animal starts a new bill", "Owed to" in txt("#owe-note"), txt("#owe-note")); g.fill("[name=pet]", "Coco"); ok("the old bill keeps its gift", "given since" in txt("#owe-note"))
    g.click("#sample-big"); ok("long lists say how many are hidden", "first 200" in g.locator("#people li").last.inner_text())
    with g.expect_download() as dl: g.click("#csv")
    rows = open(dl.value.path(), encoding="utf-8-sig").read().count("Suggested") ; ok("the list downloads", rows == 1)
    for w in (375, 768): g.set_viewport_size({"width": w, "height": 800}); ok(f"no sideways scroll at {w}px", g.evaluate("document.documentElement.scrollWidth") <= w)
    ok("no page errors", not errs, errs); b.close()
print(n, "browser checks passed")
