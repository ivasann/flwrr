import threading, functools, http.server,os
from playwright.sync_api import sync_playwright
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(http.server.SimpleHTTPRequestHandler,directory='frontend'))
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(server.server_port)+'/'
with sync_playwright() as w:
 b=w.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'))
 for state in ['static','login','user']:
  p=b.new_page(service_workers='block')
  p.on('pageerror',lambda e:print('ERROR',str(e)[:150],flush=True))
  p.set_default_timeout(3000)
  if state!='static':
   p.route('**/api/features',lambda r:r.fulfill(json={'google':True,'billing':True}))
   p.route('**/auth/me',lambda r:r.fulfill(json={'user':{'id':'alice','email':'a@example.org'}} if state=='user' else {},status=200 if state=='user' else 401))
   p.route('**/api/billing/entitlement',lambda r:r.fulfill(json={'premium':False}))
  p.goto(url)
  if state=='user':
   p.click('#settings-btn')
   p.wait_for_selector('#cloud-panel')
   p.click('#close-settings-btn')
   p.click('#pricing-btn')
   assert 'Unlock all twelve' in p.inner_text('.plan-try')
  else:
   p.wait_for_selector('#fx-enter')
   assert p.is_visible('#google')==(state=='login')
   p.click('#fx-enter')
   p.fill('#editor-body','sample')
   p.wait_for_timeout(600)
   p.reload()
   assert p.input_value('#editor-body')=='sample'
  print('passed',state,flush=True)
  p.close()
