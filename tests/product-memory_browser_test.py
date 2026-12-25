"""Product memory end-to-end UX using a stubbed Amplify SDK and product database.
Database policies and validation are tested against PostgreSQL separately."""
from pathlib import Path
import os, subprocess, time
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python','-m','http.server','8796','--directory',str(ROOT/'dist')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
SDK=r"""
export function createClient(){
 let user={id:'alpha@example.com',name:'Alpha',email:'alpha@example.com',emailVerified:true},profiles=[],scans=[],labels=[],catalog=[],counter=0;
 const db=()=>user?.id;const ok=data=>({data,error:null});
 class Query{
 constructor(t){this.t=t;this.action='select';this.filters=[];this.one=false}
 select(){return this} order(){return this} limit(){return this} single(){this.one=true;return this} eq(k,v){this.filters.push([k,v]);return this}
 insert(v){this.action='insert';this.value=v;return this} update(v){this.action='update';this.value=v;return this} delete(){this.action='delete';return this}
 then(resolve,reject){try{let all=this.t==='allerlens_profiles'?profiles:this.t==='suvali_product_labels'?labels:this.t==='suvali_product_catalog'?catalog:scans;
 let rows=all.filter(r=>r.owner_id===db()&&this.filters.every(([k,v])=>r[k]===v)); if(this.action==='insert'){const r={id:'row-'+(++counter),owner_id:db(),selected:[],custom:[],remember_history:false,is_self:false,captured_at:new Date().toISOString(),created_at:new Date().toISOString(),...this.value};all.push(r);rows=[r]}
 else if(this.action==='update'){for(const r of rows)Object.assign(r,this.value)}
 else if(this.action==='delete'){for(const r of rows){all.splice(all.indexOf(r),1);if(this.t==='allerlens_profiles')scans=scans.filter(s=>s.profile_id!==r.id)}}
 return Promise.resolve(ok(structuredClone(this.one?rows[0]:rows))).then(resolve,reject)}catch(e){return Promise.reject(e).then(resolve,reject)}}
 }
 return {auth:{$store:{subscribe:()=>()=>{}},getSession:async()=>ok({session:user?{user}:null}),signIn:{email:async({email})=>{user={id:email,email,name:email.split('@')[0],emailVerified:true};return ok({session:{user}})}},signUp:{email:async()=>ok({session:null})},resendVerificationEmail:async()=>ok({}),requestPasswordReset:async()=>ok({}),resetPassword:async()=>ok({}),signOut:async()=>{user=null;return ok(null)}},from:t=>new Query(t)};
}
"""

try:
 time.sleep(.5)
 with sync_playwright() as p:
  b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or '/usr/bin/chromium',args=['--no-sandbox'])
  for width,height in [(390,844),(1440,900)]:
   page=b.new_page(viewport={'width':width,'height':height},is_mobile=width<500,has_touch=width<500,service_workers='block')
   errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
   page.route('**/cloud-config.js',lambda r:r.fulfill(content_type='text/javascript',body="export const cloudConfig={url:'https://example.com',key:'test'};"))
   page.route('**/vendor/cloud-sdk.mjs',lambda r:r.fulfill(content_type='text/javascript',body=SDK))
   page.route('https://world.openfoodfacts.org/api/v2/product/**',lambda r:r.fulfill(json={'status':1,'product':{'code':'036000291452','product_name':'Example Wafers','ingredients_text':''}}))
   page.goto('http://127.0.0.1:8796/')
   page.locator('.home-grid').wait_for()
   nav=page.locator('.mobile-nav' if width<500 else '#navigation')
   page.locator('.culinary-person [data-page=profile]').click()
   page.locator('[data-allergen="Soy"]').click()
   page.get_by_text('Saved to your account.',exact=True).wait_for()
   page.get_by_role('button',name='Done · back to home').click()
   page.locator('[data-mode=label]').first.click()
   page.locator('#label-edit summary').click()
   page.locator('#ingredients').fill('Ingredients: wheat, soy lecithin. May contain peanuts.')
   page.get_by_role('button',name='Check ingredients').click()
   page.get_by_role('button',name='Link barcode & remember').click()
   page.get_by_role('heading',name='Link this label to its barcode').wait_for()
   page.locator('#barcode-edit summary').click()
   page.locator('#barcode').fill('036000291452')
   page.get_by_role('button',name='Look up product').click()
   page.get_by_text('Remembered in your account.',exact=True).wait_for()
   page.get_by_role('button',name='View product memory →').click()
   page.get_by_text('1 of 100 saved label readings').wait_for()
   assert page.get_by_text('Example Wafers',exact=True).is_visible()
   nav.locator('[data-page=scan]').click()
   page.locator('[data-mode=barcode]').first.click()
   page.locator('#barcode-edit summary').click()
   page.locator('#barcode').fill('036000291452')
   page.get_by_role('button',name='Look up product').click()
   page.get_by_text('Previously listed: Soy',exact=True).wait_for()
   assert page.get_by_text('Earlier package evidence · not a current verification').is_visible()
   page.get_by_role('button',name='Scan & remember label').click()
   page.locator('#label-edit summary').click()
   page.locator('#ingredients').fill('Ingredients: wheat, milk.')
   page.get_by_role('button',name='Check ingredients').click()
   page.get_by_role('button',name='Remember this label').click()
   page.get_by_text('Remembered in your account.',exact=True).wait_for()
   page.get_by_role('button',name='View product memory →').click()
   page.get_by_text('2 of 100 saved label readings').wait_for()
   page.locator('[data-action=forget-product-label]').first.click()
   page.get_by_text('1 of 100 saved label readings').wait_for()
   assert not page.evaluate("document.documentElement.scrollWidth > innerWidth")
   assert not errors,errors
   page.screenshot(path=f'/tmp/suvali-product-memory-{width}.png',full_page=True)
   page.close()
   print(f'PASS {width}px: label first, barcode link, recall with Soy warning, barcode first, second version, delete, no overflow',flush=True)
  b.close()
finally: server.terminate()
