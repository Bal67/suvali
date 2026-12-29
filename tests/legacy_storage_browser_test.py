"""Check retired links and local record isolation using only a temporary browser."""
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
 p.set_default_timeout(12000)
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.route('**/*',lambda r:r.continue_() if r.request.url.startswith('http://127.0.0.1:') else r.abort())
 p.route('**/cloud-config.js',lambda r:r.fulfill(content_type='text/javascript',body="export const cloudConfig={url:'https://example.com',key:'test'};"))
 p.route('**/vendor/cloud-sdk.mjs',lambda r:r.fulfill(content_type='text/javascript',body=sdk))
 p.goto(url+'#diary')
 p.locator('.aw-home').wait_for()
 assert p.locator('[data-diary],[data-page=diary]').count()==0
 assert not p.evaluate("indexedDB.databases().then(list=>list.some(d=>d.name==='allerwise-meals'))")
 p.evaluate("""()=>new Promise((resolve,reject)=>{
   const req=indexedDB.open('allerwise-meals',1);
   req.onupgradeneeded=()=>{
     const s=req.result.createObjectStore('meals',{keyPath:['scope','id']});
     s.createIndex('scope','scope');
     for (const scope of ['guest','profile:sample','profile:other']) s.put({scope,id:1});
   };
   req.onsuccess=()=>{req.result.close();resolve()};
   req.onerror=()=>reject(req.error);
 })""")
 read="""()=>new Promise((resolve,reject)=>{
   const req=indexedDB.open('allerwise-meals');
   req.onsuccess=()=>{
     const read=req.result.transaction('meals').objectStore('meals').getAllKeys();
     read.onsuccess=()=>resolve(read.result.map(r=>r[0]));
     read.onerror=()=>reject(read.error);
     req.result.close();
   };req.onerror=()=>reject(req.error);
 })"""
 p.reload()
 p.locator('.aw-home').wait_for()
 assert p.evaluate(read)==['guest','profile:other','profile:sample']
 p.locator('.aw-shortcuts [data-page=privacy]').click()
 assert not p.locator('[data-page=diary]').count()
 p.once('dialog',lambda d:d.dismiss())
 p.locator('[data-action=clear-data]').click()
 assert p.evaluate(read)==['guest','profile:other','profile:sample']
 p.once('dialog',lambda d:d.accept())
 p.locator('[data-action=clear-data]').click()
 p.locator('.aw-home').wait_for()
 p.wait_for_function('async()=> (await ('+read+')()).length===2')
 assert p.evaluate(read)==['profile:other','profile:sample']
 p.evaluate("""async()=>{const m=await import('./web05.js');await m.clearLegacyRecords('sample')}""")
 assert p.evaluate(read)==['profile:other']
 print('Old links open Home. Existing records remain intact until explicit deletion, scoped to the selected profile.')
 assert not errors,errors
 b.close()
