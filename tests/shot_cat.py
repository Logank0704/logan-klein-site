from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    errs=[]
    for url, w, h, out, act in [("http://localhost:8765/trade-lab/",1200,900,"/tmp/trade_cat.png","cat"),
                                ("http://localhost:8765/injury-ripple/",390,800,"/tmp/ripple_m.png",None),
                                ("http://localhost:8765/draft-autopsy/",390,800,"/tmp/draft_m.png",None)]:
        pg = b.new_page(viewport={"width":w,"height":h})
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(url); pg.wait_for_timeout(1200)
        if act=="cat": pg.select_option("#mode","cat"); pg.wait_for_timeout(500)
        pg.screenshot(path=out, full_page=True)
        ov = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        print(out, "horizontal overflow px:", ov)
    print(errs)
    b.close()
