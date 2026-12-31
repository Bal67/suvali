"""Deterministic browser regression. No real model requests or personal photos.
Run with: python tests/label-priority_browser_test.py [base URL] [Chromium path]
Serve dist first (npm run serve). Optional PREVIEW_DIR saves the local screenshots.
"""
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000'
EXE = sys.argv[2] if len(sys.argv) > 2 else None
SAMPLE = Path(__file__).resolve().parents[1] / 'dist/samples/label.png'
NOVA = 'Ingredients: Potatoes, Vegetable Oil (Contains One or More of the Following: Sunflower, Corn, or Canola Oil), Sea Salt.'
OCR = 'Ingredients: Potatoes, Vegetable Oil, Sea Salt.\nContains One or More of the Follow : - Sunflower, Corn, or Canola ify, Sea Salt: a , pread.'
EXPECTED = ['Potatoes', 'Vegetable Oil (Contains One or More of the Following: Sunflower, Corn, or Canola Oil)', 'Sea Salt']
MOCK = '''export async function extractText(){return globalThis.__labelTestOCR}
export async function classifyFood(){return []}
export async function decodeBarcodeFrame(){return null}
export async function decodeBarcodeImage(){return null}'''
PROFILE = '''localStorage.setItem('allerlens-profile', JSON.stringify({selected:['Tree nuts','Peanut','Soy','Crustacean shellfish'], custom:[],rememberHistory:false}))'''
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=EXE, args=['--no-sandbox'])
    for width,height in [(390,844),(1440,900)]:
        # Disable service worker, isolate guest state, mock all AI traffic.
        context = browser.new_context(viewport={'width':width,'height':height}, service_workers='block')
        page = context.new_page()
        page.add_init_script(PROFILE)
        page.route('**/local-ai.js', lambda route: route.fulfill(content_type='application/javascript',body=MOCK))
        page.route('**/nova-config.js', lambda route: route.fulfill(content_type='application/javascript',body='export const novaEndpoint="/nova-test";'))
        page.route('**/cloud-config.js', lambda route: route.fulfill(content_type='application/javascript',body='export const cloudConfig={url:"",key:"",authOrigin:""};'))
        requests=[]
        current={'text': NOVA}
        def reply(route):
            requests.append(route.request.post_data_json)
            route.fulfill(json={'provider':'Amazon Nova 2 Lite','kind':'label','text':current['text']})
        page.route('**/nova-test',reply)
        def scan(local,confidence,nova):
            current['text']=nova
            page.goto(BASE,wait_until='domcontentloaded')
            page.locator('[data-mode="label"]:visible').first.click()
            page.evaluate('(v)=>{globalThis.__labelTestOCR=v}',{'text':local,'confidence':confidence})
            page.locator('#label-upload').set_input_files(SAMPLE)
            expect(page.locator('#result .status')).to_be_visible(timeout=15000)
            page.wait_for_timeout(700)
        scan(OCR,50,NOVA)
        result=page.locator('#result')
        expect(result.locator('.status')).to_contain_text('No selected allergen terms found')
        expect(result.locator('.status')).to_contain_text('Partial or differing reading')
        expect(result.locator('.ingredient-token')).to_have_text(EXPECTED)
        expect(result.locator('.ingredient-warnings:not(.unclear-warnings)')).to_have_count(0)
        assert result.locator('.ingredient-register').bounding_box()['y'] < result.locator('.menu-profile-summary').bounding_box()['y']
        assert len(requests)==1
        if width==390:
            assert result.locator('.ingredient-token').last.bounding_box()['y']+result.locator('.ingredient-token').last.bounding_box()['height'] < height-70, 'ingredients should fit above the bottom navigation'
        if os.getenv('PREVIEW_DIR'):
            page.screenshot(path=str(Path(os.environ['PREVIEW_DIR'])/f'label-{width}.png'))
        result.locator('.alternate-reading summary').click()
        expect(result.locator('.alternate-reading')).to_contain_text('Contains One or More of the Follow')
        scan('Ingredients: soybeans, salt.',99,'')
        expect(result.locator('.allergen-action')).to_contain_text('Do not eat — Soy listed')
        assert len(requests)==1
        scan('Ingredients: potatoes, salt.\nMay contain: peanuts.',50,NOVA)
        expect(result.locator('.status')).to_contain_text('Possible allergen exposure')
        expect(result.locator('.alternate-warnings')).to_contain_text('peanuts')
        assert len(requests)==2
        scan('Brand only',20,'')
        expect(result.locator('.status')).to_have_text('Insufficient evidence')
        expect(result).to_contain_text('Ingredients not readable')
        assert len(requests)==3
        print(f'PASS {width}x{height}: ingredients-first, no false advisory, direct soy warning, alternate peanut warning, unreadable label, exactly 3 mocked fallbacks')
        context.close()
    browser.close()
