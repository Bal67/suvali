"""Actual media inference integration tests; no mock OCR/model or barcode decoder.
The camera stream is a simulated webcam containing a synthetic EAN-13 image.
Run: CHROMIUM_PATH=/path/to/chromium python tests/media_browser_test.py
Optional integration: ALLERLENS_URL=https://... validates the deployed build.
Optional in a controlled dev network: USE_ENV_PROXY=1 and TEST_PROXY_CERT=1.
No TLS behavior is changed in the application; only the test browser trusts the
workspace's TLS proxy when explicitly enabled.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright
from urllib.parse import urlsplit
import os, subprocess, time, tempfile
ROOT=Path(__file__).resolve().parents[1]
BASE=os.environ.get('ALLERLENS_URL','http://127.0.0.1:8774/')
server=None
if not os.environ.get('ALLERLENS_URL'):
 server=subprocess.Popen(['python','-m','http.server','8774','--directory',str(ROOT/'dist')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
 time.sleep(.5)
def open_browser(p,args):
 proxy=None
 if os.getenv('USE_ENV_PROXY')=='1':
  u=urlsplit(os.getenv('HTTPS_PROXY') or os.getenv('HTTP_PROXY') or '')
  if u.hostname:
   proxy={'server':f'{u.scheme}://{u.hostname}:{u.port}','bypass':'localhost,127.0.0.1'}
   if u.username:proxy['username']=u.username
   if u.password:proxy['password']=u.password
 return p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']+args,proxy=proxy)
def get_page(b):
 page=b.new_page(viewport={'width':1440,'height':1000},ignore_https_errors=os.getenv('TEST_PROXY_CERT')=='1')
 page.set_default_timeout(25000)
 page.on('pageerror',lambda e:print('PAGE ERROR',str(e)[:240],flush=True))
 page.on('requestfailed',lambda r:print('FAILED REQUEST',r.url.split('?')[0][:130],r.failure,flush=True) if ('huggingface' in r.url or 'jsdelivr' in r.url or 'tesseract' in r.url) else None)
 page.goto(BASE);page.get_by_role('heading',name="What's on your plate?").wait_for()
 return page
def mode(page,m):
 page.locator('[data-mode='+m+']').first.click()
def wait_status(page,action,timeout=210000):
 page.wait_for_function("(action)=>{const b=document.querySelector('[data-action='+action+']'); return b&&!b.disabled}",arg=action,timeout=timeout)
def choose_allergens(page):
 page.locator('nav#navigation [data-page=scan]').click();page.locator('.culinary-person [data-page=profile]').click()
 for name in ['Milk','Peanut','Wheat','Tree nuts']:
  page.locator('[data-allergen="'+name+'"]').click()
 page.locator('#remember-history').uncheck()
 page.get_by_role('button',name='Done · back to scan').click()
try:
 with sync_playwright() as p:
  b=open_browser(p,[]);page=get_page(b);choose_allergens(page)
  # Desktop Chrome (native BarcodeDetector may be unsupported -> bundled ZXing).
  # Validate an actual uploaded image, rotated image, and no-code image.
  mode(page,'barcode')
  page.locator('#barcode-upload').set_input_files(str(ROOT/'dist/samples/barcode.png'))
  page.get_by_role('heading',name='Nutella',exact=True).wait_for(timeout=35000)
  assert page.locator('#barcode').input_value()=='3017620422003'
  assert 'Ingredient match found' in page.locator('#result').inner_text()
  assert 'Milk' in page.locator('.coverage').inner_text()
  print('PASS uploaded barcode -> exact EAN13 -> live Open Food Facts record -> allergen evidence',flush=True)
  page.locator('#barcode-upload').set_input_files(str(ROOT/'tests/fixtures/barcode-rotated.png'))
  page.get_by_role('heading',name='Nutella',exact=True).wait_for(timeout=35000)
  assert page.locator('#barcode').input_value()=='3017620422003'
  print('PASS rotated barcode image -> exact EAN13 -> live product',flush=True)
  page.locator('#barcode-upload').set_input_files(str(ROOT/'tests/fixtures/no-barcode.png'))
  page.get_by_role('heading',name='Barcode could not be read').wait_for(timeout=30000)
  print('PASS no barcode -> explicit unknown fallback',flush=True)
  page.locator('#barcode').fill('3017620422004');page.get_by_role('button',name='Look up product').click()
  page.get_by_role('heading',name='Check the barcode digits').wait_for()
  print('PASS invalid barcode checksum rejected',flush=True)
  page.get_by_role('button',name='Decode sample barcode photo').click()
  page.get_by_role('heading',name='Nutella',exact=True).wait_for(timeout=35000)
  assert 'Photo decoded' in page.locator('#result').inner_text()
  assert 'Example' in page.locator('#result').inner_text()
  print('PASS sample barcode actually decoded and looked up',flush=True)
  mode(page,'label')
  page.locator('#label-upload').set_input_files(str(ROOT/'dist/samples/label.png'))
  page.locator('[data-action=extract-text]').wait_for()
  page.locator('[data-action=extract-text]').click();wait_status(page,'extract-text')
  text=page.locator('#ingredients').input_value().lower()
  assert 'milk powder' in text and 'may contain: peanuts' in text, (page.locator('#aiStatus').inner_text(),text)
  page.get_by_role('button',name='Check ingredient text').click()
  assert 'Review and confirm' in page.locator('#toast').inner_text()
  assert page.locator('#result').inner_text()=='' 
  page.locator('#ocr-confirm').check();page.get_by_role('button',name='Check ingredient text').click()
  page.get_by_text('Ingredient match found',exact=True).wait_for()
  assert 'warning' in page.locator('.coverage-chip').filter(has_text='Peanut').get_attribute('class'),page.locator('.coverage').inner_text()
  assert 'danger' in page.locator('.coverage-chip').filter(has_text='Milk').get_attribute('class'),page.locator('.coverage').inner_text()
  print('PASS real English OCR, text review gate, direct milk and advisory peanut evidence',flush=True)
  page.screenshot(path='/tmp/allerlens-ocr-v04.png',full_page=True)
  mode(page,'photo')
  page.locator('#food-upload').set_input_files(str(ROOT/'dist/samples/pizza.jpg'))
  page.locator('[data-action=recognize-food]').wait_for();page.locator('[data-action=recognize-food]').click()
  wait_status(page,'recognize-food',timeout=270000)
  assert page.locator('.candidate').count()==3,page.locator('#aiStatus').inner_text()
  first=page.locator('.candidate').first
  assert 'pizza' in first.inner_text().lower(),first.inner_text()
  print('PASS actual Food-101 ONNX inference on pizza photograph: '+first.inner_text().replace('\n',' | '),flush=True)
  first.click();assert page.locator('#dish').input_value().lower()=='pizza'
  page.get_by_role('button',name='Investigate dish').click()
  page.get_by_text('Possible allergen exposure',exact=True).wait_for()
  assert 'warning' in page.locator('.coverage-chip').filter(has_text='Milk').get_attribute('class'),page.locator('.coverage').inner_text()
  assert 'warning' in page.locator('.coverage-chip').filter(has_text='Wheat').get_attribute('class'),page.locator('.coverage').inner_text()
  print('PASS human-confirmed candidate -> typical recipe -> possible milk/wheat; no definitive safety claim',flush=True)
  page.screenshot(path='/tmp/allerlens-photo-v04.png',full_page=True)
  # Broken image input should not leave stale recognition results visible.
  page.locator('#food-upload').set_input_files({'name':'broken.jpg','mimeType':'image/jpeg','buffer':b'not an image'})
  page.get_by_text('This file could not be decoded.',exact=False).wait_for()
  assert not page.locator('#photoTools').is_visible()
  print('PASS corrupt photo fallback; old result cleared',flush=True)
  b.close()
  # Test the actual getUserMedia workflow with controlled fake camera frames.
  with tempfile.TemporaryDirectory() as folder:
   frame=Path(folder)/'barcode.y4m'
   subprocess.run(['ffmpeg','-loglevel','error','-y','-loop','1','-i',str(ROOT/'dist/samples/barcode.png'),'-vf','scale=1100:560:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=white','-r','5','-t','2','-pix_fmt','yuv420p',str(frame)],check=True)
   camera_browser=open_browser(p,['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-video-capture='+str(frame)])
   c=get_page(camera_browser);mode(c,'barcode')
   c.locator('[data-action=camera]').click()
   c.get_by_role('heading',name='Nutella',exact=True).wait_for(timeout=35000)
   assert c.locator('#barcode').input_value()=='3017620422003'
   assert 'Camera decoded' in c.locator('#result').inner_text()
   assert not c.locator('#cameraDialog').is_visible()
   assert c.evaluate("document.querySelector('#camera').srcObject===null")
   print('PASS simulated webcam -> actual getUserMedia -> frame decode -> live lookup -> camera closed/released',flush=True)
   camera_browser.close()
finally:
 if server:server.terminate()
