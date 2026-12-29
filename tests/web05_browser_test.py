"""Exercise the production web bundle using fictional profiles and a simulated account SDK."""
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
 p=b.new_page(viewport={'width':1440,'height':1000},device_scale_factor=.5,service_workers='block')
 p.set_default_timeout(3500)
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:') else r.abort())
 p.route('**/cloud-config.js',lambda r:r.fulfill(content_type='text/javascript',body="export const cloudConfig={url:'https://example.com',key:'test'};"))
 p.route('**/vendor/cloud-sdk.mjs',lambda r:r.fulfill(content_type='text/javascript',body=sdk))
 def snap(name):
  p.evaluate('Promise.all(Array.from(document.images,i=>i.decode()))')
  if os.getenv('SNAPS'):p.screenshot(path=name+'.png',full_page=True)
 def click(sel):p.locator(sel).first.click()
 def nav(page):click('#navigation [data-page='+page+']:visible')
 def check_width():assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 def home():
  click('.brand')
  p.locator('.aw-home').wait_for()
 p.goto(url)
 p.locator('.aw-home').wait_for()
 for w in [901,1024,1440]:
  p.set_viewport_size({'width':w,'height':950})
  check_width()
  assert 'diary' not in p.inner_text('#navigation').lower()
  assert 'diary' not in p.inner_text('.aw-home').lower()
  nav('choose')
  p.locator('[data-scan-kind=barcode]').wait_for()
  assert p.locator('#navigation .aw-nav.selected').inner_text()=='Scan'
  assert p.locator('.task-tab').count()==4
  nav('scan')
  p.locator('.aw-home').wait_for()
  assert p.locator('.aw-tile').count()==4
  for mode in ['barcode','photo','menu','label']:
   click('.aw-tile[data-mode='+mode+']')
   p.locator('[data-scan-kind='+mode+']').wait_for()
   check_width()
   home()
 snap('scan_home')
 p.evaluate('''() => {window.calls=0; Object.defineProperty(navigator.mediaDevices,'getUserMedia',{value:async()=>{window.calls++;throw new DOMException('Camera blocked','NotAllowedError')}})}''')
 click('[data-action=quick-camera]')
 p.wait_for_function('calls===1')
 p.locator('#barcode-edit').wait_for()
 home()
 print('Scanner navigation and denied camera fallback passed')
 click('.aw-person')
 click('[data-allergen=Soy]')
 home()
 assert 'Soy' in p.inner_text('.aw-person')
 click('.aw-tile[data-mode=label]')
 click('#label-edit summary')
 p.fill('#ingredients','Ingredients: oats, soybeans, salt. Contains: Soy.')
 click('#label-form button')
 p.locator('.culinary-result').wait_for()
 assert 'soy' in p.inner_text('.culinary-result').lower()
 snap('warning')
 home()
 p.locator('.aw-row .aw-red').wait_for()
 click('.aw-row[data-history]')
 p.locator('.culinary-result').wait_for()
 nav('history')
 assert p.inner_text('.page-title h1')=='Scan history'
 nav('passport')
 p.locator('#language').wait_for()
 check_width()
 home()
 print('Soy, recent scans and allergy card passed')
 click('.aw-link[data-page=privacy]')
 assert p.locator('[data-action=clear-data]').count()==1
 assert 'diary' not in p.inner_text('#content').lower()
 home()
 click('.aw-person')
 assert not p.locator('[data-page=diary]').count()
 home()
 click('.profile-btn')
 p.fill('#account-email','test@example.com')
 p.fill('#account-password','FictionalPassword1!')
 p.get_by_role('button',name='Sign in',exact=True).click()
 p.locator('.personal-identity').wait_for()
 snap('myaccount')
 assert not p.locator('[data-page=diary], [data-diary]').count()
 p.get_by_text('Add someone',exact=True).click()
 p.fill('#family-name','Child')
 p.get_by_role('button',name='Add profile',exact=True).click()
 p.locator('.person-select.active').get_by_text('Child',exact=True).wait_for()
 assert not p.locator('[data-page=diary], [data-diary]').count()
 click('.person-select:not(.active)')
 home()
 click('.profile-btn')
 assert not p.locator('[data-page=diary], [data-diary]').count()
 print('Guest, personal and family profiles passed')
 for w,h in [(353,627),(375,667),(390,693),(430,847)]:
  p.set_viewport_size({'width':w,'height':h})
  click('.mobile-nav [data-page=scan]')
  assert p.locator('.mobile-nav button').all_inner_texts()==['Home','Scan','History','Card','Profile']
  assert p.locator('.aw-tile').count()==4
  assert p.locator('.aw-tiles').evaluate('(el)=>el.getBoundingClientRect().bottom<=document.querySelector(".mobile-nav").getBoundingClientRect().top')
  assert p.locator('.app-header').evaluate("el=>getComputedStyle(el).backdropFilter.includes('blur')")
  for kind in ['label','barcode','photo','menu']:
   click('.aw-tile[data-mode='+kind+']')
   p.locator('[data-scan-kind='+kind+']').wait_for()
   assert p.locator('.scan-nav').evaluate("el=>getComputedStyle(el).backgroundColor==='rgb(144, 50, 48)'")
   click('.mobile-nav [data-page=scan]')
  click('.mobile-nav .scan-nav')
  p.locator('[data-scan-kind=barcode]').wait_for()
  check_width()
  assert p.locator('.mobile-nav').evaluate('(e)=>Array.from(e.children).every(a=>a.getBoundingClientRect().bottom<=innerHeight && a.getBoundingClientRect().width>=44 && a.getBoundingClientRect().right<=innerWidth)')
  if w==390:p.screenshot(path='phone_scanner.png')
  click('.task-tab[data-mode=label]')
  p.locator('[data-scan-kind=label]').wait_for()
  click('.mobile-nav [data-page=history]')
  assert 'Scan history' in p.inner_text('.page-title h1')
  click('.mobile-nav [data-page=passport]')
  p.locator('#language').wait_for()
 print('Mobile navigation and scan tab passed at 4 sizes')
 assert not errors, errors
 b.close()
