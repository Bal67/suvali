"""Responsive, keyboard and task-flow regression tests for the v0.14 culinary redesign."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import subprocess, time, os
from urllib.parse import urlsplit
ROOT=Path(__file__).resolve().parents[1]
BASE=os.getenv('ALLERLENS_URL','http://127.0.0.1:8778/')
server=None
if 'ALLERLENS_URL' not in os.environ:
    server=subprocess.Popen(['python','-m','http.server','8778','--directory',str(ROOT/'dist')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    time.sleep(.5)
try:
    with sync_playwright() as p:
        proxy=None
        if os.getenv('USE_ENV_PROXY')=='1':
            u=urlsplit(os.getenv('HTTPS_PROXY') or os.getenv('HTTP_PROXY') or '')
            if u.hostname:
                proxy={'server':f'{u.scheme}://{u.hostname}:{u.port}','bypass':'localhost,127.0.0.1'}
                if u.username: proxy['username']=u.username
                if u.password: proxy['password']=u.password
        b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'],proxy=proxy)
        for width,height in [(320,640),(390,844),(768,1024),(1440,900)]:
            mobile=width<=800
            page=b.new_page(viewport={'width':width,'height':height},is_mobile=mobile,has_touch=mobile,device_scale_factor=1,ignore_https_errors=os.getenv('TEST_PROXY_CERT')=='1')
            errors=[]
            page.on('pageerror',lambda err:errors.append(str(err)))
            page.goto(BASE)
            page.locator('.home-grid').wait_for()
            assert page.locator('.culinary-tile').count()==4
            page.locator('.hero-action').click()
            assert page.locator('#scanner').is_visible()
            assert page.locator('.task-tab').count()==4
            assert page.locator('[data-action=camera]').is_visible()
            nav_home=page.locator('.mobile-nav' if mobile else '#navigation')
            nav_home.locator('[data-page=scan]').click()
            view=page.locator('[data-mode=barcode]').bounding_box()
            nav_height=page.locator('.mobile-nav').bounding_box()['height'] if mobile else 0
            assert view['y']+view['height'] <= height-nav_height, (width,view,nav_height)
            assert page.locator('[data-mode=barcode]').is_visible()
            page.locator('[data-mode=barcode]').click()
            page.locator('#scanner').wait_for()
            assert page.locator('[data-mode=barcode]').get_attribute('aria-pressed')=='true'
            assert page.locator('#navigation' if not mobile else '.mobile-nav').locator('[aria-current=page]').get_attribute('data-page')=='choose'
            for method in ['photo','label','menu','barcode']:
                page.locator('[data-mode='+method+']').click()
                assert page.locator('[data-mode='+method+']').get_attribute('aria-pressed')=='true'
                action=page.locator('.capture-primary').first.bounding_box()
                assert action['y']+action['height']<=height-nav_height+2,(width,method,action,nav_height)
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), (width,method)
            # Profile access and selection; history is opt-in/out via existing settings.
            nav=page.locator('.mobile-nav' if mobile else '#navigation')
            nav.locator('[data-page=scan]').click()
            page.locator('.culinary-person [data-page=profile]').click()
            page.locator('[data-allergen="Milk"]').click()
            assert page.locator('[data-allergen="Milk"]').get_attribute('aria-pressed')=='true'
            assert page.locator('#profileHeader').text_content()=='1 allergen'
            page.get_by_role('button',name='Done · back to home').click()
            page.locator('[data-mode=label]').click()
            if page.locator("#label-edit").count(): page.locator("#label-edit summary").click()
            page.locator('#ingredients').fill('Milk powder. May contain peanuts.')
            page.get_by_role('button',name='Check ingredient text').click()
            page.get_by_text('Ingredient match found',exact=True).wait_for()
            nav.locator('[data-page=scan]').click()
            assert page.locator('.mini-row').count()==1
            page.locator('.mini-row').click()
            page.get_by_text('Ingredient match found',exact=True).wait_for()
            assert 'Milk' in page.locator('.coverage').inner_text()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            nav.locator('[data-page=history]').click()
            assert page.locator('.history-row').count()==1
            page.locator('.history-row').click()
            page.get_by_text('Ingredient match found',exact=True).wait_for()
            assert page.locator('#history-result').is_visible()
            assert not page.locator('#scanner').count()
            assert not page.get_by_role('button',name='Correct extracted text').count()
            page.get_by_role('button',name='Close details').click()
            assert page.locator('#history-result').inner_text()==''
            assert page.locator('.history-row').count()==1
            assert not errors,errors
            page.close()
            print(f'PASS {width}×{height}: first-screen scan action, four scan modes, navigation, profile setup, ingredient result, recent/history, new scan, no page errors/overflow',flush=True)
        b.close()
finally:
    if server: server.terminate()
