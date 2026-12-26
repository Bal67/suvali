"""Playwright regression: no production data or model requests."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess,time,os,json
ROOT=Path(__file__).resolve().parents[1]
server=subprocess.Popen(["python","-m","http.server","8792","--directory",str(ROOT/"dist")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(.5)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,args=["--no-sandbox"])
  for w,h in [(390,844),(1440,1000),(320,760)]:
   ctx=browser.new_context(viewport={"width":w,"height":h},is_mobile=w<500,has_touch=w<500,device_scale_factor=1)
   page=ctx.new_page()
   errors=[];external=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   page.on("request",lambda r:external.append(r.url) if not r.url.startswith("http://127.0.0.1:8792/") else None)
   page.goto("http://127.0.0.1:8792/")
   page.get_by_role("heading",name="See it work in seconds.").wait_for()
   assert page.locator(".preview-verdict").inner_text().startswith("Avoid")
   assert page.locator(".preview-evidence").get_by_text("Soy",exact=True).is_visible()
   assert page.locator(".job-card").count()==3
   assert page.locator(".empty-recent").count()==0
   assert not page.evaluate("document.documentElement.scrollWidth>innerWidth")
   page.screenshot(path=f"/tmp/allerwise-home-{w}.png",full_page=True)
   for a in ["Milk","Soy"]:
    page.locator(f'[data-demo-allergen="{a}"]').click()
   assert page.locator(".preview-verdict").inner_text().startswith("Check · Peanut")
   page.locator('[data-demo-allergen="Peanut"]').click()
   assert "No selected terms" in page.locator(".preview-verdict").inner_text()
   assert page.evaluate("localStorage.getItem('allerlens-profile')")==None
   page.locator('[data-demo-allergen="Milk"]').click()
   page.locator('.demo-actions [data-action="guided-label"]').click()
   page.get_by_text("Do not eat — Milk listed",exact=True).wait_for()
   assert page.evaluate("localStorage.getItem('allerlens-history')")==None
   page.locator('.brand').click()
   page.locator('.demo-actions [data-action="demo-table"]').click()
   page.get_by_role("heading",name="Table Mode · 3 diners").wait_for()
   assert page.locator(".table-person-summary").count()==3
   assert page.locator(".table-dish").count()==4
   page.screenshot(path=f"/tmp/allerwise-table-{w}.png",full_page=True)
   page.get_by_role("button",name="Clear",exact=True).click()
   page.get_by_role("heading",name="Table Mode · 0 diners").wait_for()
   page.get_by_role("button",name="Select everyone",exact=True).click()
   page.get_by_role("heading",name="Table Mode · 3 diners").wait_for()
   assert page.evaluate("localStorage.getItem('allerlens-history')")==None
   page.locator('.brand').click()
   page.locator('[data-action="use-demo-profile"]').click()
   page.get_by_role("heading",name="What do you avoid?").wait_for()
   assert page.locator('[data-allergen="Milk"]').get_attribute("aria-pressed")=="true"
   page.locator('.brand').click()
   page.locator('.job-card [data-mode="menu"]').click()
   page.locator('#menu-edit summary').click()
   page.locator('#ingredients').fill('Soup — milk, onion\nPlain rice — rice, salt')
   page.get_by_role('button',name='Check menu text').click()
   page.get_by_role('button',name='Save menu on this device').click()
   stored=page.evaluate("JSON.parse(localStorage.getItem('allerlens-saved-menus'))")
   assert len(stored)==1 and 'profile' not in stored[0] and 'matches' not in stored[0]
   page.get_by_role('button',name='Compare for the whole table →').click()
   page.get_by_role('heading',name='Table Mode · 1 diner').wait_for()
   assert page.get_by_text('Start the conversation here',exact=True).is_visible()
   page.locator('.brand').click()
   page.get_by_role('button',name='Saved menus (1)').click()
   page.get_by_role('button',name='Recheck menu').click()
   assert 'Saved menu snapshot' in page.locator('#result').inner_text()
   assert len(page.evaluate("JSON.parse(localStorage.getItem('allerlens-history'))"))==1
   assert not page.evaluate("document.documentElement.scrollWidth>innerWidth")
   # Cache installation is tested in the localhost secure context; no remote downloads needed.
   page.evaluate("navigator.serviceWorker.ready")
   page.wait_for_function("!!navigator.serviceWorker.controller",timeout=15000)
   ctx.set_offline(True)
   page.goto("http://127.0.0.1:8792/")
   page.get_by_role("heading",name="See it work in seconds.").wait_for()
   assert page.locator('#offline-notice').is_visible()
   page.get_by_role("button",name="Saved menus (1)").click()
   page.get_by_role("button",name="Recheck menu").click()
   assert 'Saved menu snapshot' in page.locator('#result').inner_text()
   assert not errors,errors
   assert not external,external
   print(f"PASS {w}px: fresh demo, profiles, group comparison, saved menus, offline reopen, no external requests or JS errors",flush=True)
   ctx.close()
  browser.close()
finally: server.terminate()
