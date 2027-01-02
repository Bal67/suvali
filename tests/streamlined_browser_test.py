"""Browser integration: automatic meal upload, candidate selection, privacy, scan history.
Nova and external product/menu responses are intercepted with synthetic data.
No paid requests, real user accounts, or private data are used.
"""
import os, subprocess, time, json
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
BASE="http://127.0.0.1:8789/"
server=subprocess.Popen(["python","-m","http.server","8789","--directory",str(ROOT/"dist")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(.4)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or "/usr/bin/chromium",args=["--no-sandbox"])
  for width,height in [(390,844),(1440,900)]:
   page=browser.new_page(viewport={"width":width,"height":height},is_mobile=width<500,has_touch=width<500,service_workers="block")
   errors=[];calls=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   page.route("**/nova-config.js", lambda r:r.fulfill(content_type="application/javascript",body='export const novaEndpoint="/nova-test";'))
   def nova(route):
    body=route.request.post_data_json;calls.append(body)
    if body["kind"]=="food":
     route.fulfill(json={"provider":"Amazon Nova 2 Lite","kind":"food","candidates":[{"label":"Caramelized apples","visualClues":["Apple slices in syrup"],"typicalIngredients":["apple","sugar","butter"],"possibleAllergens":["Milk"],"questions":["Was butter used?"]}]})
    elif body["kind"]=="restaurant":
     route.fulfill(json={"provider":"Amazon Nova 2 Lite","kind":"restaurant","found":True,"restaurant":"Example cafe","location":"Example City","scope":"location","items":[{"name":"Pasta","description":"Cream and cheese"},{"name":"Salad","description":"Mixed greens"}],"sources":["https://example.com/menu"]})
    else:route.abort()
   page.route("**/nova-test",nova)
   page.goto(BASE);page.locator(".aw-home").wait_for()
   page.locator(".aw-person:visible").first.click()
   page.locator('[data-allergen="Milk"]').click()
   page.locator(".brand").click();page.locator(".aw-home").wait_for()
   page.locator('[data-mode="photo"]:visible').first.click()
   assert not page.locator("#dish").is_visible()
   assert page.get_by_text("Meal photos use cloud AI by default.",exact=False).is_visible()
   assert page.locator("#meal-restaurant-card summary").is_visible()
   page.locator("#food-upload").set_input_files(str(ROOT/"dist/samples/pizza.jpg"))
   page.get_by_role("button",name="Caramelized apples",exact=False).wait_for(timeout=10000)
   assert len(calls)==1 and calls[0]["kind"]=="food" and "image" in calls[0]
   assert "profile" not in calls[0]
   page.locator(".candidate").first.click()
   page.get_by_role("heading",name="Typical ingredients",exact=True).wait_for()
   assert "Possible allergen exposure" in page.locator("#result").inner_text()
   assert not page.locator("#dish").is_visible()
   assert "Source text" not in page.locator("#result").inner_text()
   assert len(calls)==1
   page.locator('[data-mode="menu"]').click()
   assert not page.locator("#ingredients").is_visible()
   assert not page.locator("#menu-cloud-fallback").is_visible()
   page.locator(".label-settings summary").click()
   page.locator("#menu-cloud-fallback").uncheck()
   page.locator(".label-settings summary").click()
   page.locator('[data-menu-source="restaurant"]').click()
   page.locator("#restaurant-name").fill("Example cafe");page.locator("#restaurant-location").fill("Example City")
   page.get_by_role("button",name="Find menu online").click()
   page.get_by_role("heading",name="Menu · 2 dishes").wait_for()
   assert len(calls)==2 and calls[1]["kind"]=="restaurant"
   assert page.locator(".menu-item").count()==2
   assert page.get_by_text("Verification questions and report",exact=True).is_visible()
   assert not page.get_by_role("button",name="Copy questions").is_visible()
   page.locator('[data-mode="label"]').click()
   assert not page.locator("#ingredients").is_visible()
   assert page.get_by_text("Device-first. Unclear photos may be sent to AWS.",exact=True).is_visible()
   page.locator("#label-edit summary").click()
   page.locator("#ingredients").fill("Ingredients: Milk, sugar. May contain peanuts.")
   page.get_by_role("button",name="Check ingredient text").click()
   page.locator("#result .allergen-action").get_by_text("Ingredient match found",exact=True).wait_for()
   assert len(calls)==2
   page.locator('.mobile-nav [data-page=history]' if width<500 else '#navigation [data-page=history]').click()
   assert page.locator(".history-row").count()==3
   page.locator(".history-row").first.click()
   assert page.locator("#history-result").is_visible()
   assert not page.locator("#scanner").count()
   assert not page.get_by_role("button",name="Correct extracted text").count()
   page.get_by_role("button",name="Close details").click()
   assert page.locator("#history-result").inner_text()==""
   assert page.locator(".history-row").count()==3
   page.locator('.mobile-nav [data-page=scan]' if width<500 else '#navigation [data-page=scan]').click()
   page.locator('[data-mode="barcode"]:visible').first.click()
   assert not page.locator("#barcode").is_visible()
   page.locator("#barcode-edit summary").click()
   page.route("https://world.openfoodfacts.org/api/v2/product/**",lambda r:r.fulfill(json={"status":1,"product":{"code":"3017620422003","product_name":"Example product","ingredients_text":"Milk, cocoa","allergens_tags":["en:milk"]}}))
   page.locator("#barcode").fill("3017620422003")
   page.get_by_role("button",name="Look up product").click()
   page.get_by_role("heading",name="Example product").wait_for()
   assert not errors,errors
   assert page.evaluate("document.documentElement.scrollWidth<=innerWidth")
   print(f"PASS {width}×{height}: automatic Nova photo, single-click dish, optional editors, menu one-step, label and barcode, read-only history, no overflow, no paid calls",flush=True)
   page.close()
  browser.close()
finally:
 server.terminate()
