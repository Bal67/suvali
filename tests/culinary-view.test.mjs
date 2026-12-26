import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
test('culinary home, scan selection and task views keep scan controls and evidence language',async()=>{
 const base=resolve('dist');
 const temp=mkdtempSync(join(tmpdir(),'suvali-tests-'));
 const file=join(temp,'view.mjs');
 const script=source.slice(0,source.indexOf('document.addEventListener("click"')).replace(/from '\.\/(.*?)'/g,(_,name)=>'from '+JSON.stringify(pathToFileURL(join(base,name.split("?")[0])).href));
 writeFileSync(file,script+'\ncloud.available=true;cloud.status="guest";export {homeView,chooseView,scanView,profileView,historyView,passportView,welcomeView};export function switchMode(m){home=false;mode=m;} export function restaurantMode(){home=false;mode="menu";menuSource="restaurant";}');
 try{
 globalThis.document={addEventListener(){}};const mod=await import(pathToFileURL(file));
 const home=mod.homeView();
 assert.match(home,/Food allergies/);assert.match(home,/For you and the people you love/);assert.match(home,/data-page="choose"/);assert.match(home,/data-page="passport"/);assert.match(home,/data-page="profile"/);assert.doesNotMatch(home,/No scans yet/);assert.match(home,/See it work in seconds/);assert.match(home,/Avoid ·/);assert.match(home,/Demo label/);assert.match(home,/Demo menu/);assert.match(home,/Evidence Check/);assert.match(home,/Table Mode/);
 for(const mode of ['barcode','photo','label','menu']){
  assert.match(home,new RegExp('data-mode="'+mode+'"'));
  assert.match(mod.chooseView(),new RegExp('data-mode="'+mode+'"'));
  mod.switchMode(mode);const html=mod.scanView();
  assert.match(html,/Scan your food\./);assert.match(html,/class="capture-guide /);assert.doesNotMatch(html,/task-return|task-side|scanner-heading|guidance-card/);assert.equal((html.match(/class="scan-profile-quick"/g)||[]).length,1);assert.match(html,/id="scanner"/);assert.match(html,/id="result"/);assert.match(html,new RegExp('data-mode="'+mode+'" aria-pressed="true"'));
  if(mode==='barcode'){assert.match(html,/id="barcode"/);assert.ok(html.indexOf('Open camera')<html.indexOf('Enter barcode'));assert.match(html,/class="scan-examples"/);}
  else {assert.ok(html.indexOf('capture-guide')<html.indexOf('class="label-settings"')||!html.includes('class="label-settings"'));assert.match(html,/capture="environment"/);}
  if(mode==='photo'){assert.match(html,/id="food-upload"/);assert.match(html,/select the dish that looks right/i);}
  if(mode==='label'||mode==='menu')assert.match(html,/id="ingredients"/);
 }
 mod.restaurantMode();const restaurant=mod.scanView();assert.match(restaurant,/id="restaurant-search"/);assert.match(restaurant,/id="restaurant-location"/);assert.match(restaurant,/data-action="import-menu"/);assert.doesNotMatch(restaurant,/id="dining-confirm"/);assert.match(restaurant,/<details class="menu-manual" id="menu-edit">/);assert.match(restaurant,/Results appear automatically/);assert.match(restaurant,/id="ingredients"/);
 assert.match(mod.profileView(),/data-allergen="Milk"/);
 assert.match(mod.historyView(),/Your food diary/);
 assert.match(mod.passportView(),/id="language"/);
 assert.match(mod.welcomeView(),/Continue as guest/);
 }finally{delete globalThis.document;rmSync(temp,{recursive:true,force:true})}
});
test('offline shell contains all new theme assets and versioned cache',()=>{
 const sw=readFileSync(new URL('../dist/sw.js',import.meta.url),'utf8');
 const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
 assert.match(sw,/allerwise-v190-family-first/);assert.match(sw,/culinary\.css/);assert.match(html,/culinary\.v190\.css/);
 const assets=sw.match(/const ASSETS=(\[.*?\]);/)[1];
 for(const p of JSON.parse(assets))if(p!=='./')assert.ok(readFileSync(new URL('../dist/'+p,import.meta.url)).length,p);
});

test('dining card overrides fixed site-header height and legacy inner padding',()=>{
 const css=readFileSync(new URL('../dist/culinary.css',import.meta.url),'utf8');
 assert.match(css,/\.passport-card\s*\{[^}]*padding:0/);
 assert.match(css,/\.passport-card \.passport-top\s*\{[^}]*height:auto/);
 assert.match(css,/\.passport-card h2\s*\{[^}]*overflow-wrap:anywhere/);
 assert.match(css,/\.passport-present-dialog\s*\{[^}]*max-height:calc\(100dvh - 48px\)[^}]*overflow:auto/);
});

test('camera-first capture grid centers under the header on wide screens',()=>{
 const css=readFileSync(new URL('../dist/culinary.css',import.meta.url),'utf8');
 assert.match(css,/\.camera-first \.task-body\{[^}]*grid-template-columns:minmax\(0,640px\);justify-content:center/);
});
