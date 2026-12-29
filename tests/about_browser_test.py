"""Check FAQ links, disclosure controls, responsive layout and deep linking with a simulated account SDK."""
from pathlib import Path
import os, threading, http.server, functools
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
dist=Path(os.getenv("DIST",root/"dist"))
sdk=(root/"tests/account-browser_test.py").read_text().split('SDK=r"""')[1].split('"""')[0]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a): pass
def serve(folder):
 server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(folder)))
 threading.Thread(target=server.serve_forever,daemon=True).start()
 return 'http://127.0.0.1:'+str(server.server_port)+'/'
url=serve(dist)
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 errors=[]
 p=b.new_page(viewport={'width':1440,'height':1000},device_scale_factor=1,service_workers='block')
 p.set_default_timeout(10000)
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:') else r.abort())
 p.route('**/cloud-config.js',lambda r:r.fulfill(content_type='text/javascript',body="export const cloudConfig={url:'https://example.com',key:'test'};"))
 p.route('**/vendor/cloud-sdk.mjs',lambda r:r.fulfill(content_type='text/javascript',body=sdk))
 p.goto(url)
 p.locator('.aw-home').wait_for()
 for width,height in [(1440,985),(390,770),(320,568),(353,615),(768,950),(901,770),(1024,800)]:
  p.set_viewport_size(dict(width=width,height=height))
  p.locator('.app-header [data-page="faq"]:visible').click()
  p.locator('.aw-faq').wait_for()
  p.evaluate('document.fonts.ready')
  assert p.locator('.aw-faq details').count()==8
  assert p.url.endswith("#faq") and p.locator("h1").inner_text()=="FAQ"
  assert "About" not in p.locator("body").inner_text()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
  assert p.evaluate("""()=>{let nodes=[...document.querySelectorAll('.app-header .brand,.app-header button')].filter(e=>e.offsetWidth).map(e=>e.getBoundingClientRect());return nodes.every((n,i)=>n.right<=innerWidth&&(!i||n.left>=nodes[i-1].right-1))}"""),width
  if os.getenv('SNAPS'): p.screenshot(path=os.environ['SNAPS']+str(width)+'.png')
  q=p.locator('.aw-faq summary')
  q.first.focus()
  p.keyboard.press('Enter')
  assert not p.locator('.aw-faq details').first.evaluate('e=>e.open')
  for item in q.all():item.click()
  assert p.locator('.aw-faq details[open]').count()==8
  assert p.url.endswith("#faq") and p.locator("h1").inner_text()=="FAQ"
  assert "About" not in p.locator("body").inner_text()
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
  p.locator('.aw-privacy-link').click()
  p.locator('[data-action=clear-data]').wait_for()
  assert 'diary' not in p.locator('#content').inner_text().lower()
  assert p.locator('[data-action="clear-data"]').count()==1
  assert p.locator('a[href*="ATTRIBUTION"]').count()==1
  assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), width
  p.locator('.brand').click()
  p.locator('.aw-home').wait_for()
  print('Header, FAQ and privacy at',width,flush=True)
 p.goto(url+'#about')
 p.reload()
 assert p.url.endswith("#faq")
 p.locator('.aw-faq').wait_for()
 for selector,expected in [('button[data-mode=label]','[data-scan-kind=label]'),('[data-page=passport]','#language'),('[data-page=profile]','.allergen-toggle'),('[data-action=guided-label]','.culinary-result')]:
  btn=p.locator('.aw-about '+selector)
  btn.evaluate("b=>{let d=b.closest('details');if(d)d.open=true}")
  btn.click()
  p.locator(expected).first.wait_for()
  p.locator('.app-header [data-page="faq"]:visible').click()
  print('Action',selector,flush=True)
 assert not errors,errors
 b.close()
