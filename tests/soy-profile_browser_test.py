"""Reproduce the reported empty saved profile, then select Soy and recheck.
Mock product lookup with ingredient wording from the user's screenshot.
No real AWS profile, actual barcode lookup or Nova request is used."""
from pathlib import Path
import os, subprocess, time
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
server=subprocess.Popen(["python","-m","http.server","8793","--directory",str(ROOT/"dist")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
PRODUCT={"status":1,"product":{"code":"012345678905","product_name":"Chocolate Chip Soft-Baked Energy Snack Bar","brands":"CLIF ZBAR","ingredients_text":"Organic oat blend (organic rolled oats, organic oat flour), organic chocolate chips (organic cocoa butter, organic soy lecithin), organic soy butter (organic roasted soybeans, organic soybean oil, salt).","allergens_tags":["en:soybeans"]}}
try:
 time.sleep(.5)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,args=["--no-sandbox"])
  for width,height in [(1440,1000),(390,844)]:
   page=browser.new_page(viewport={"width":width,"height":height},is_mobile=width<500,has_touch=width<500,service_workers="block")
   errors=[]
   page.on('pageerror',lambda e:errors.append(str(e)))
   page.route("https://world.openfoodfacts.org/api/v2/product/**",lambda r:r.fulfill(json=PRODUCT))
   page.goto("http://127.0.0.1:8793/")
   page.locator(".home-grid").wait_for()
   page.locator('[data-mode=barcode]').first.click()
   page.locator('#barcode-edit summary').click()
   page.locator('#barcode').fill('012345678905')
   page.get_by_role('button',name='Look up product').click()
   page.get_by_text('Listed allergens in this source: Soy.',exact=True).wait_for()
   assert page.locator('#result .allergen-action').count()==0
   saved=page.evaluate("JSON.parse(localStorage.getItem('allerlens-history'))")
   assert saved[0]['profile']==[],saved
   page.get_by_role('button',name='Set up my allergies',exact=True).click()
   page.locator('[data-allergen="Soy"]').click()
   page.get_by_role('button',name='Done · back to home').click()
   nav=page.locator('.mobile-nav' if width<500 else 'nav#navigation')
   nav.locator('[data-page=history]').click()
   assert 'Avoid · Soy' in page.locator('.history-row').inner_text()
   assert page.locator('.history-metrics > div').nth(1).locator('strong').inner_text()=='1'
   page.locator('.history-row').click()
   page.get_by_text('Do not eat — Soy listed',exact=True).wait_for()
   assert 'Rechecked with your current profile.' in page.locator('.history-recheck').inner_text()
   assert page.locator('.ingredient-token.has-match').count()>=2
   assert page.evaluate("JSON.parse(localStorage.getItem('allerlens-history'))")==saved,'original record modified'
   assert not page.evaluate("document.documentElement.scrollWidth > innerWidth"),'horizontal overflow'
   page.screenshot(path=f'/tmp/suvali-soy-history-{width}.png',full_page=True)
   nav.locator('[data-page=scan]').click()
   page.locator('[data-mode=barcode]').first.click()
   page.locator('#barcode-edit summary').click()
   page.locator('#barcode').fill('012345678905')
   page.get_by_role('button',name='Look up product').click()
   page.get_by_text('Do not eat — Soy listed',exact=True).wait_for()
   assert page.locator('#result .ingredient-token.has-match').count()>=2
   assert page.evaluate("JSON.parse(localStorage.getItem('allerlens-history'))[0].profile")==['Soy']
   assert not errors,errors
   page.close()
   print(f'PASS {width}px: no-profile soy notice, history recheck, immutable original, direct warning, new scan saved with Soy')
  browser.close()
finally: server.terminate()
