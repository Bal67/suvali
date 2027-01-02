"""End-to-end browser flow using intercepted model and USDA responses.

Optional ALLERWISE_JIMMY_FIXTURE points at user's private screenshot. It is
never included in the distributed source. The default uses a bundled sample.
No network inference or actual USDA calls are made.
"""
import os,subprocess,time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT=Path(__file__).resolve().parents[1]
BASE="http://127.0.0.1:8797/"
FIXTURE=Path(os.environ.get("ALLERWISE_JIMMY_FIXTURE", ROOT/"dist/samples/pizza.jpg"))
server=subprocess.Popen(["python","-m","http.server","8797","--directory",str(ROOT/"dist")],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
try:
 time.sleep(.4)
 with sync_playwright() as p:
  browser=p.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH") or "/usr/bin/chromium",args=["--no-sandbox"])
  for w,h in [(390,844),(1440,900)]:
   page=browser.new_page(viewport={"width":w,"height":h},is_mobile=w<500,has_touch=w<500,service_workers="block")
   errors=[];calls=[]
   page.on("pageerror",lambda e:errors.append(str(e)))
   page.route("**/nova-config.js",lambda r:r.fulfill(content_type="application/javascript",body='export const novaEndpoint="/nova-test";'))
   def api(route):
    data=route.request.post_data_json;calls.append(data)
    if data["kind"]=="food":
     # Simulate the legacy wrong identity *as one region*, then correct it
     # and add the missing beans without invoking a second model.
     route.fulfill(json={"provider":"Qwen3 VL 235B" if w==390 else "Amazon Nova 2 Lite","kind":"food","recognitionMode":"components","recognitionVersion":2,"scene":"food","reviewReceipt":"signed-test",
       "candidates":[{"label":"Taco rice bowl","region":"bottom left","bbox":[100,530,500,925],"identity":"ambiguous","alternatives":["Spanish rice","Fried rice"],"visualClues":["orange grains"],"typicalIngredients":["milk","wheat"]},
                     {"label":"Unidentified food","region":"right","bbox":[540,100,950,950],"identity":"unknown","visualClues":["partially eaten"],"typicalIngredients":[]}]})
    elif data["kind"]=="food-review":
     route.fulfill(json={"provider":"Amazon Nova 2 Lite","kind":"food-review","shared":False,"references":{"Spanish rice":[{"fdcId":123,"description":"Rice, Spanish","dataType":"Survey (FNDDS)"}]}})
    else:route.abort()
   page.route("**/nova-test",api)
   page.goto(BASE)
   page.locator(".aw-home").wait_for()
   page.locator('[data-mode="photo"]:visible').first.click()
   card=page.locator("#meal-restaurant-card")
   summary=card.locator("summary")
   assert summary.is_visible() and "Add restaurant" in summary.inner_text()
   assert summary.bounding_box()["height"]>=64
   assert summary.bounding_box()["y"]<page.locator(".capture-primary").bounding_box()["y"]
   assert summary.bounding_box()["y"]+summary.bounding_box()["height"]<h
   if os.getenv("PREVIEW_DIR"): page.screenshot(path=str(Path(os.environ["PREVIEW_DIR"])/f"restaurant-{w}.png"))
   summary.click()
   page.locator("#meal-restaurant").fill("Jimmy Changas")
   page.get_by_role("button",name="Done",exact=True).click()
   assert page.locator("#meal-context-error").is_visible() and card.get_attribute("open") is not None
   assert len(calls)==0
   page.locator("#meal-location").fill("Houston, TX")
   assert "Jimmy Changas" in summary.inner_text()
   if os.getenv("PREVIEW_DIR"): page.screenshot(path=str(Path(os.environ["PREVIEW_DIR"])/f"restaurant-open-{w}.png"))
   page.get_by_role("button",name="Done",exact=True).click()
   assert card.get_attribute("open") is None and "Houston, TX" in summary.inner_text()
   assert len(calls)==0
   page.locator("#food-upload").set_input_files(str(FIXTURE))
   page.locator("#food-review-form").wait_for(timeout=10000)
   assert len(calls)==1 and calls[0]["kind"]=="food"
   assert calls[0]["restaurantName"]=="Jimmy Changas"
   assert calls[0]["restaurantLocation"]=="Houston, TX"
   assert "profile" not in calls[0]
   assert len(calls[0].get("detailImages",[]))==4
   assert len(calls[0]["image"])+sum(map(len,calls[0]["detailImages"]))<=980000
   assert page.locator(".food-region-marker").count()==2
   assert page.get_by_text("Possible recipe ingredients (unverified)",exact=True).is_visible()
   page.locator(".food-region-marker").first.click()
   assert page.locator("[data-food-label]").first.evaluate("(el)=>el===document.activeElement")
   page.get_by_role("button",name="Spanish rice",exact=True).click()
   assert page.locator("[data-food-label]").first.input_value()=="Spanish rice"
   assert not page.locator("[data-food-hypotheses]").first.is_visible()
   assert len(calls)==1
   page.locator("[data-food-include]").nth(1).uncheck()
   page.get_by_role("button",name="+ Add food").click()
   page.locator("[data-food-label]").nth(2).fill("Refried beans")
   assert not page.locator("#food-share").count()
   page.get_by_role("button",name="Check selected foods").click()
   page.get_by_role("heading",name="Spanish rice + Refried beans",exact=True).wait_for()
   page.get_by_text("General USDA matches available.",exact=False).wait_for()
   assert calls[1]=={"kind":"food-review","receipt":"signed-test","labels":["Spanish rice","Refried beans"],"share":False}
   assert len(calls)==2 and len([x for x in calls if x["kind"]=="food"])==1
   result=page.locator("#result").inner_text()
   assert "actual ingredients unverified" in result and "Taco rice bowl" not in result
   assert page.get_by_text("USDA food references (general)",exact=True).count()==1
   page.get_by_text("USDA food references (general)",exact=True).click()
   assert page.get_by_role("link",name="Rice, Spanish").get_attribute("href").endswith("/123/nutrients")
   page.get_by_role("button",name="Check selected foods").click()
   assert len(calls)==2 # no duplicate review on repeat local check
   assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+1")
   assert not errors,errors
   # Restaurant context is genuinely optional; a fresh scan without any details uses the original path.
   page.goto(BASE);page.locator(".aw-home").wait_for()
   page.locator('[data-mode="photo"]:visible').first.click()
   assert "Add restaurant" in page.locator("#meal-restaurant-card summary").inner_text()
   page.locator("#food-upload").set_input_files(str(FIXTURE))
   page.locator("#food-review-form").wait_for(timeout=10000)
   assert len(calls)==3 and calls[-1]["kind"]=="food"
   assert not calls[-1].get("restaurantName") and not calls[-1].get("restaurantLocation")
   page.get_by_text("Fix recognition with a description",exact=True).click()
   page.locator("#meal-redo-hint").fill("Rice beside mashed beans")
   assert len(calls)==3
   page.get_by_role("button",name="Re-analyze with context").click()
   page.locator("#food-review-form").wait_for(timeout=10000)
   assert len(calls)==4 and calls[-1].get("hint")=="Rice beside mashed beans"
   assert not errors,errors
   page.close()
  browser.close()
  print("PASS: mobile and desktop prominent optional restaurant card, validation, component correction, context, USDA reference, no repeat request, no overflow")
finally:server.terminate();server.wait()
