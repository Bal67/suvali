"""Local browser regression using a mocked Amazon Location response (no paid calls)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json, os, shutil, subprocess, tempfile, time
ROOT=Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    dist=Path(tmp)/'dist';shutil.copytree(ROOT/'dist',dist)
    (dist/'nova-config.js').write_text('export const novaEndpoint="https://places.example.invalid/analyze";\n')
    server=subprocess.Popen(['python','-m','http.server','8787','--bind','127.0.0.1','--directory',str(dist)],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);time.sleep(.4)
    try:
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH') or None,args=['--no-sandbox'])
            for width,height in [(390,844),(1440,900)]:
                ctx=browser.new_context(viewport={'width':width,'height':height},service_workers='block',geolocation={'latitude':29.783,'longitude':-95.411},permissions=['geolocation'])
                page=ctx.new_page();seen=[];errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
                def handler(route):
                    req=route.request
                    if req.method=='OPTIONS':return route.fulfill(status=204,headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type','Access-Control-Allow-Methods':'POST,OPTIONS'})
                    data=req.post_data_json;seen.append(data)
                    if data['kind']=='places':
                        if data['query']=='Unavailable':return route.fulfill(status=429,headers={'Access-Control-Allow-Origin':'*'},body='{}')
                        return route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},json={'provider':'Amazon Location Service','kind':'places','items':[{'name':'Little V','address':'2640 E League City Pkwy, League City, TX'},{'name':'Little V','address':'Another location, TX'}]})
                    return route.fulfill(status=200,headers={'Access-Control-Allow-Origin':'*'},json={'provider':'Amazon Nova 2 Lite','kind':'restaurant','found':True,'restaurant':'Little V','location':data['location'],'scope':'location','items':[{'name':'Mock dish','description':'Mock menu description'}],'sources':['https://example.com/menu']})
                page.route('https://places.example.invalid/**',handler)
                page.goto('http://127.0.0.1:8787/');page.locator('.home-grid').wait_for();page.locator('.culinary-tile[data-mode=menu]').click();page.locator('[data-menu-source=restaurant]').click()
                search=page.locator('#restaurant-name');loc=page.locator('#restaurant-location')
                search.fill('Li');page.wait_for_timeout(650);assert seen==[]
                search.fill('Litt');search.fill('Little V');page.get_by_role('option').first.wait_for();assert len(seen)==1 and seen[0]['query']=='Little V';assert 'bias' not in seen[0]
                assert page.get_by_role('option').count()==2
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                if width>1000:search.press('ArrowDown');search.press('Enter')
                else:page.get_by_role('option').first.click()
                assert loc.input_value()=='2640 E League City Pkwy, League City, TX';assert not page.get_by_role('listbox').is_visible()
                page.get_by_role('button',name='Find menu online').click();page.get_by_text('1 dishes retrieved',exact=False).wait_for();page.get_by_role('heading',name='Mock dish',exact=True).wait_for();assert page.locator('#result .menu-item').count()==1;assert page.locator('#result .menu-item').get_attribute('data-menu-state')=='noProfile';assert not page.locator('.menu-manual').get_attribute('open');assert page.locator('#dining-confirm').count()==0;assert seen[-1]=={'kind':'restaurant','restaurantName':'Little V','location':'2640 E League City Pkwy, League City, TX'}
                search.fill('Unavailable');page.get_by_text('Suggestion limit reached',exact=False).wait_for();loc.fill('Custom city');assert loc.input_value()=='Custom city'
                search.fill('Little V');page.locator('#restaurant-near').click();page.get_by_role('option').first.wait_for();assert seen[-1]['bias']==[-95.4,29.8]
                page.get_by_role('option').nth(1).click();assert loc.input_value()=='Another location, TX';assert not errors,errors
                ctx.close();print(f'{width}px: autocomplete, branch selection, keyboard/touch, quota fallback, opt-in coarse geolocation and menu handoff passed')
            browser.close()
    finally:
        server.terminate();server.wait()
