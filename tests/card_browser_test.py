"""Run the built card offline in Chromium using fictional guest data."""
import os,threading,http.server,functools
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
class Handler(http.server.SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Handler,directory=str(root/'dist')))
threading.Thread(target=server.serve_forever,daemon=True).start()
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
 ctx=b.new_context(viewport={'width':1400,'height':960},device_scale_factor=.7)
 p=ctx.new_page()
 p.set_default_timeout(6500)
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.add_init_script("""localStorage.setItem('allerlens-profile',JSON.stringify({selected:['Milk','Peanut','Soy'],custom:['Kiwi'],rememberHistory:false}));""")
 p.goto(f'http://127.0.0.1:{server.server_port}/#passport',wait_until='domcontentloaded')
 p.locator('#language').wait_for()
 assert p.locator('#language option').count()==76
 assert 'Milk' in p.inner_text('#passport-output')
 p.evaluate("Promise.race([navigator.serviceWorker.ready.then(()=>true),new Promise((_,r)=>setTimeout(()=>r(Error('Cache failed')),12000))])")
 p.wait_for_function("navigator.serviceWorker.controller !== null")
 p.wait_for_timeout(300)
 ctx.set_offline(True)
 p.reload(wait_until='domcontentloaded')
 p.locator('#language').wait_for()
 for w,h in [(1440,960),(390,674),(353,579),(320,568)]:
  p.set_viewport_size({'width':w,'height':h})
  p.locator('#search-languages').click()
  p.locator('#find-language input').fill('日本語')
  assert p.locator('.language-list button:visible').count()==1
  p.locator('.language-list button:visible').click()
  assert p.locator('#language').input_value()=='ja'
  assert '大豆' in p.inner_text('#passport-output')
  for lang in ['es','de','ar','hi','pt-PT','zh-TW','ko','fr']:
   p.select_option('#language',lang)
   assert p.locator('#passport-output article').get_attribute('lang')==lang
   assert 'Milk' in p.inner_text('#passport-output') and 'Kiwi' in p.inner_text('#passport-output')
   assert p.evaluate("document.documentElement.scrollWidth<=innerWidth"),(lang,w)
   for action in ['copy','present','print','share']:assert p.locator('[data-action='+action+'-card]').is_disabled()
   p.locator('#card-confirm').check()
   p.locator('[data-action=present-card]').click()
   assert p.locator('#passport-present-output article').get_attribute('dir')==('rtl' if lang=='ar' else 'ltr')
   assert p.locator('#passport-present-dialog').evaluate("d=>d.scrollWidth<=d.clientWidth+1"),(lang,w,'modal')
   if os.getenv('SNAPS') and w==390 and lang=='ar':p.screenshot(path='arabic-card.png')
   p.locator('[data-action=close-card]').click()
  if w==353:
   checked=p.evaluate("""()=>{
    const sel=document.querySelector('#language');
    for(const option of sel.options){
     if(option.value==='und') continue;
     sel.value=option.value;
     sel.dispatchEvent(new Event('change',{bubbles:true}));
     const a=document.querySelector('#passport-output article');
     if(a.lang!==option.value || !a.innerText.includes('Kiwi') || a.scrollWidth>a.clientWidth+1 || (a.lang!=='en'&&!document.querySelector('[data-action=present-card]').disabled))return option.value;
    }
    sel.value='fr';sel.dispatchEvent(new Event('change',{bubbles:true}));return 'all';
   }""")
   assert checked=='all', checked
   print('All 75 locale previews and review gates passed offline')
  print('Passed offline',w,h,flush=True)
 p.reload(wait_until='domcontentloaded')
 assert p.locator('#language').input_value()=='fr'
 p.select_option('#language','und')
 assert p.locator('#card-confirm').is_disabled()
 for i,t in enumerate(p.locator('#personal-translation textarea').all()):t.fill('Test <tag> '+str(i))
 assert p.locator('#passport-output tag').count()==0
 assert 'Milk' in p.inner_text('#passport-output')
 p.locator('#card-confirm').check()
 assert p.locator('[data-action=present-card]').is_enabled()
 p.locator('#personal-translation textarea').first.fill('')
 assert p.locator('[data-action=present-card]').is_disabled()
 p.select_option('#language','fr')
 p.locator('#card-confirm').check()
 p.emulate_media(media='print')
 assert not p.locator('#language').is_visible()
 assert p.locator('#passport-output').is_visible()
 assert not errors,errors
 b.close()
server.shutdown()
