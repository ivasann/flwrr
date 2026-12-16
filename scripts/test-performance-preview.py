import http.server
import threading
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parents[1]/'frontend'
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),partial(http.server.SimpleHTTPRequestHandler,directory=str(root)))
threading.Thread(target=server.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{server.server_port}/'
try:
    with sync_playwright() as p:
        browser=p.chromium.launch()
        for mobile in (True,False):
            ctx=browser.new_context(viewport={'width':390 if mobile else 1440,'height':844 if mobile else 900},is_mobile=mobile,has_touch=mobile,service_workers='block')
            page=ctx.new_page()
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.goto(url,wait_until='domcontentloaded')
            page.locator('#fx-guest').wait_for(state='visible')
            if mobile:
                assert page.locator('#garden-grid .fm-garden-tile').count()==0, 'Garden should render on entry'
            page.locator('#fx-guest').click()
            page.wait_for_function("!document.getElementById('fx-auth').open")
            assert page.locator('#garden-grid .fm-garden-tile').count()==72
            assert page.locator('#entries-list .fm-card').count()>0
            page.reload(wait_until='domcontentloaded')
            page.wait_for_function("document.querySelectorAll('#garden-grid .fm-garden-tile').length===72")
            assert not page.locator('#fx-auth').is_visible()
            assert not errors,errors
            ctx.close()
        browser.close()
finally:
    server.shutdown()
print('Mobile and desktop welcome/guest/reload smoke tests passed.')
