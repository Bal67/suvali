"""Read-only live UI checks plus an invalid sign-in to a reserved, unregistered address.
Does not create a user or send email. Verified-user tests require authorized test identities."""
import os
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
url=os.environ['ALLERLENS_URL']
with sync_playwright() as p:
 proxy=None
 if os.getenv('USE_ENV_PROXY')=='1':
  u=urlsplit(os.getenv('HTTPS_PROXY') or os.getenv('HTTP_PROXY') or '')
  if u.hostname:
   proxy={'server':f'{u.scheme}://{u.hostname}:{u.port}','bypass':'localhost,127.0.0.1'}
   if u.username:proxy['username']=u.username
   if u.password:proxy['password']=u.password
 b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH') or None,args=['--no-sandbox'],proxy=proxy)
 for w,h in [(390,844),(1440,900)]:
  page=b.new_page(viewport={'width':w,'height':h},is_mobile=w<720,has_touch=w<720,ignore_https_errors=os.getenv('TEST_PROXY_CERT')=='1')
  errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(url,wait_until='domcontentloaded');page.locator('.home-grid').wait_for(timeout=45000)
  page.get_by_role('button',name='Sign in to sync →').wait_for(timeout=20000)
  page.get_by_role('button',name='Sign in to sync →').click()
  page.get_by_text('Welcome back.',exact=True).wait_for()
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if w==390:
   page.locator('#account-email').fill('allerlens-unknown-smoke@example.com')
   page.locator('#account-password').fill('synthetic-invalid-password-123!')
   page.get_by_role('button',name='Sign in',exact=True).click()
   page.get_by_text('Email or password is incorrect.',exact=True).wait_for(timeout=45000)
  page.get_by_role('button',name='Create an account →').click()
  assert page.locator('#account-password').get_attribute('minlength')=='12'
  assert page.get_by_text('Your selected allergens and optional scan records will be stored on AWS.',exact=False).is_visible()
  page.get_by_role('button',name='Back to sign in').click()
  page.get_by_role('button',name='Forgot password?').click()
  page.get_by_role('button',name='Send reset link').wait_for()
  page.get_by_role('button',name='Continue as guest').click()
  page.locator('.home-grid').wait_for()
  page.locator('[data-mode=label]').click()
  if page.locator("#label-edit").count(): page.locator("#label-edit summary").click()
  page.locator('#ingredients').fill('Milk powder, wheat flour')
  page.get_by_role('button',name='Check ingredient text').click()
  page.get_by_text('Select an allergy profile to personalize results',exact=True).wait_for()
  assert not errors,errors
  print(f'PASS hosted {w}x{h}: live SDK startup, account screens, guest scanning, layout and no JS errors'+('; invalid live sign-in rejected' if w==390 else ''),flush=True)
  page.close()
 b.close()
