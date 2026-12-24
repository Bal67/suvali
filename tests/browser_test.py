"""UI regression tests; database responses are deliberately mocked (not live verification)."""
import subprocess, time, pathlib, re, os
from playwright.sync_api import sync_playwright
ROOT=pathlib.Path(__file__).resolve().parents[1]
server=subprocess.Popen(["python","-m","http.server","8765","--directory",str(ROOT/"dist")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(.5)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or None,args=["--no-sandbox"])
  page=browser.new_page(viewport={"width":1440,"height":1000})
  errors=[]; page.on("pageerror",lambda error:errors.append(str(error)))
  page.goto("http://127.0.0.1:8765/");page.get_by_role("heading",name="What's on your plate?").wait_for()
  page.get_by_role("button",name="Demo label",exact=True).click()
  page.get_by_text("Ingredient match found",exact=True).wait_for()
  assert "Milk" in page.locator(".coverage").inner_text()
  page.locator(".scanner-more").filter(has_text="Why these allergens were flagged").locator("summary").first.click()
  page.locator(".evidence-detail").first.locator("summary").click()
  assert page.locator(".evidence-quotes").first.is_visible()
  assert page.evaluate("JSON.parse(localStorage.getItem('allerlens-profile')||'null')") is None
  page.screenshot(path="/tmp/allerlens-desktop.png",full_page=True)
  page.locator('nav#navigation [data-page=scan]').click();page.get_by_role("button",name="Demo menu",exact=True).click()
  assert page.locator(".menu-item").count()==4
  assert "No listed match" in page.locator(".menu-item").last.inner_text()
  assert page.evaluate("JSON.parse(localStorage.getItem('allerlens-history')||'[]')").__len__()==0
  page.locator('nav#navigation [data-page=scan]').click();page.locator('.culinary-person [data-page=profile]').click()
  page.get_by_role("button",name=re.compile("^Peanut")).click()
  page.get_by_role("button",name="Done · back to home").click()
  page.locator('[data-mode=label]').first.click()
  if page.locator("#label-edit").count(): page.locator("#label-edit summary").click()
  page.locator("#ingredients").fill("Sugar. May contain peanuts.")
  page.get_by_role("button",name="Check ingredient text").click()
  page.get_by_text("Possible allergen exposure",exact=True).wait_for()
  page.locator('nav#navigation [data-page=history]').click()
  assert page.locator(".history-row").count()==1
  page.locator('nav#navigation [data-page=scan]').click();page.locator('.culinary-person [data-page=profile]').click()
  page.locator("#remember-history").uncheck()
  page.get_by_role("button",name="Done · back to home").click()
  page.locator('[data-mode=barcode]').first.click()
  page.route("https://world.openfoodfacts.org/api/v2/product/**",lambda route:route.fulfill(json={"status":1,"product":{"product_name":"Test fixture snack","ingredients_text":"Peanuts, cocoa.","allergens_tags":["en:peanuts"],"traces_tags":["en:milk"]}}))
  page.locator("#barcode-edit summary").click();page.locator("#barcode").fill("012345678905")
  page.get_by_role("button",name="Look up product").click()
  page.get_by_role("heading",name="Test fixture snack").wait_for()
  assert "Ingredient match found" in page.locator("#result").inner_text()
  page.locator('nav#navigation [data-page=history]').click()
  assert page.locator(".history-row").count()==1
  page.locator('nav#navigation [data-page=passport]').click()
  page.locator("#language").select_option("pt")
  assert "amendoim" in page.locator("#passport-output").inner_text()
  page.locator('nav#navigation [data-page=scan]').click();page.locator('[data-mode=barcode]').first.click()
  page.unroute("https://world.openfoodfacts.org/api/v2/product/**")
  page.route("https://world.openfoodfacts.org/api/v2/product/**",lambda route:route.fulfill(json={"status":0}))
  page.locator("#barcode-edit summary").click();page.locator("#barcode").fill("012345678905")
  page.get_by_role("button",name="Look up product").click()
  page.get_by_role("heading",name="Product not found").wait_for()
  print("PASS: guided demo isolation, evidence details, menu grouping, profile, advisory label, history, history opt-out, mocked product success/missing, Portuguese passport")
  assert not errors,errors
  mobile=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,device_scale_factor=1)
  mobile.goto("http://127.0.0.1:8765/")
  mobile.get_by_role("button",name="Demo menu",exact=True).click()
  assert mobile.locator(".menu-item").count()==4
  overflow=mobile.evaluate("document.documentElement.scrollWidth>innerWidth")
  assert not overflow,"Mobile horizontal overflow"
  mobile.screenshot(path="/tmp/allerlens-mobile.png",full_page=True)
  print("PASS: mobile menu flow, no horizontal overflow")
  browser.close()
finally:server.terminate()
