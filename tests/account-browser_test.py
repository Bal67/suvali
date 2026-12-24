"""Browser UX test with a simulated SDK only; live RLS tested separately."""
from pathlib import Path
import os, subprocess, time
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]
server=subprocess.Popen(['python','-m','http.server','8781','--directory',str(ROOT/'dist')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
SDK=r"""
export function createClient(){
 let user=null,profiles=[],scans=[],counter=0;
 const db=()=>user?.id;const ok=data=>({data,error:null});
 class Query{
 constructor(t){this.t=t;this.action='select';this.filters=[];this.one=false}
 select(){return this} order(){return this} limit(){return this} single(){this.one=true;return this} eq(k,v){this.filters.push([k,v]);return this}
 insert(v){this.action='insert';this.value=v;return this} update(v){this.action='update';this.value=v;return this} delete(){this.action='delete';return this}
 then(resolve,reject){try{let all=this.t==='allerlens_profiles'?profiles:scans;
 let rows=all.filter(r=>r.owner_id===db()&&this.filters.every(([k,v])=>r[k]===v)); if(this.action==='insert'){const r={id:'row-'+(++counter),owner_id:db(),selected:[],custom:[],remember_history:false,is_self:false,created_at:new Date().toISOString(),...this.value};all.push(r);rows=[r]}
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
  b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'])
  page=b.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.accept())
  page.route('**/cloud-config.js',lambda r:r.fulfill(content_type='text/javascript',body="export const cloudConfig={url:'https://example.com',key:'test'};"))
  page.route('**/vendor/cloud-sdk.mjs',lambda r:r.fulfill(content_type='text/javascript',body=SDK))
  page.goto('http://127.0.0.1:8781/')
  page.locator('.home-grid').wait_for()
  nav=page.locator('.mobile-nav')
  nav.locator('[data-page=profile]').click()
  page.locator('[data-allergen="Peanut"]').click()
  page.get_by_role('button',name='Sign in / create account →').click()
  page.get_by_role('button',name='Create an account →').click()
  page.locator('#account-name').fill('Test')
  page.locator('#account-email').fill('test@example.com')
  page.locator('#account-password').fill('LongTestPassword!')
  page.get_by_role('button',name='Create account',exact=True).click()
  page.get_by_text('Check your inbox.',exact=True).wait_for()
  page.get_by_role('button',name='Back to sign in').click()
  page.get_by_role('button',name='Forgot password?').click()
  page.locator('#account-email').fill('test@example.com')
  page.get_by_role('button',name='Send reset link').click()
  page.get_by_text('If an account exists, a password reset email will arrive.',exact=False).wait_for()
  page.get_by_role('button',name='Back to sign in').click()
  def login(email):
   page.locator('#account-email').fill(email)
   page.locator('#account-password').fill('LongTestPassword!')
   page.get_by_role('button',name='Sign in',exact=True).click()
   page.get_by_text('Your circle',exact=True).wait_for()
  login('alpha@example.com')
  page.get_by_text('Add someone',exact=True).click()
  page.locator('#family-name').fill('Child')
  page.get_by_role('button',name='Add profile',exact=True).click()
  page.locator('.person-select.active').get_by_text('Child',exact=True).wait_for()
  page.get_by_role('button',name='Edit profile',exact=True).click()
  page.locator('#rename-profile').fill('Child profile')
  page.locator('input[name=avatar_theme][value=sage]').check()
  page.locator('#profile-relationship').select_option('child')
  page.locator('#profile-card-language').select_option('pt')
  page.get_by_role('button',name='Save changes',exact=True).click()
  page.locator('.person-select.active').get_by_text('Child profile',exact=True).wait_for()
  assert page.locator('.identity-avatar.theme-sage').is_visible()
  page.get_by_role('button',name='My allergy card').click()
  assert page.locator('#language').input_value()=='pt'
  nav.locator('[data-page=profile]').click()
  page.get_by_role('button',name='Add your allergens →').click()
  assert page.locator('[data-allergen="Peanut"]').get_attribute('aria-pressed')=='false', 'guest must not import'
  page.locator('[data-allergen="Milk"]').click()
  page.get_by_text('Saved to your account.',exact=True).wait_for()
  assert not page.locator('#remember-history').is_checked()
  page.locator('#remember-history').check()
  page.get_by_text('Saved to your account.',exact=True).wait_for()
  nav.locator('[data-page=scan]').click()
  page.locator('[data-mode=label]').click()
  if page.locator("#label-edit").count(): page.locator("#label-edit summary").click()
  page.locator('#ingredients').fill('Milk powder')
  page.get_by_role('button',name='Check ingredient text').click()
  page.get_by_text('Ingredient match found',exact=True).wait_for()
  page.get_by_text('Scan saved to your profile.',exact=True).wait_for()
  nav.locator('[data-page=history]').click()
  assert page.locator('.history-row').count()==1
  page.get_by_role('button',name='Switch profile →').click()
  page.locator('.person-select').filter(has_text='alpha').click()
  page.locator('.person-select.active').get_by_text('alpha',exact=True).wait_for()
  nav.locator('[data-page=history]').click()
  assert page.locator('.history-row').count()==0
  page.get_by_role('button',name='Switch profile →').click()
  page.get_by_role('button',name='Sign out',exact=False).click()
  page.get_by_text('Welcome back.',exact=True).wait_for()
  login('beta@example.com')
  assert page.locator('.person-select').count()==1
  assert page.locator('.person-select.active').get_by_text('beta',exact=True).is_visible()
  page.get_by_text('Manage synced data',exact=True).click()
  page.get_by_role('button',name='Delete all synced profile data').click()
  page.get_by_text('All previous synced profiles and scans were deleted.',exact=False).wait_for()
  page.get_by_role('button',name='Sign out',exact=False).click()
  nav.locator('[data-page=profile]').click()
  assert page.locator('[data-allergen="Peanut"]').get_attribute('aria-pressed')=='true'
  assert page.locator('[data-allergen="Milk"]').get_attribute('aria-pressed')=='false'
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  assert not errors,errors
  print('PASS: mobile auth signup/verification/reset UI, two separate accounts, family switch, opt-in history, cloud delete, guest preserved, no horizontal overflow/page errors',flush=True)
  b.close()
finally: server.terminate()
