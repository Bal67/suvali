import test from 'node:test';
import assert from 'node:assert/strict';
import {selectProductEvidence,lookupProduct,validIngredientImage,equivalentGTINs} from '../dist/product-lookup.js';
import {readLabel} from '../dist/engine.js';
import {swipeDirection,removeScan} from '../dist/history-actions.js';
import {cloudStore} from '../dist/cloud-store.js';
import {readFileSync} from 'node:fs';
const code='3017620422003';
test('international exact product localized ingredients are read without requiring English text', async()=>{
 const p=await lookupProduct(code,{fetcher:async url=>{
  assert.match(url,/ingredients_text_it/);assert.match(url,/ingredients_text_de/);
  return {status:200,ok:true,json:async()=>({status:1,product:{code,product_name:'Synthetic wafer',lang:'it',ingredients_text_it:'Farina di frumento, nocciole, lecitina di soia. Può contenere arachidi.'}})}
 }});
 assert.equal(p.language,'it');assert.equal(p.missing,false);
 assert.deepEqual(readLabel(p.ingredient,['Soy','Tree nuts','Peanut','Wheat']).map(m=>[m.allergen,m.type]),[['Soy','match'],['Tree nuts','match'],['Peanut','possible'],['Wheat','match']]);
});
test('German ingredients and trace declaration are distinct and preserve direct matches',()=>{
 const text='Zutaten: Weizenmehl, Haselnüsse, Sojalecithin. Kann Erdnüsse enthalten.';
 assert.deepEqual(readLabel(text,['Soy','Tree nuts','Peanut']).map(m=>[m.allergen,m.type]),[['Soy','match'],['Tree nuts','match'],['Peanut','possible']]);
});
test('localization missing, unknown language, or structured-only stays incomplete; exact image allowlist',()=>{
 assert.equal(selectProductEvidence({}).missing,true);
 assert.equal(selectProductEvidence({lang:'ja',ingredients_text:'小麦粉、大豆'}).missing,true);
 const structured=selectProductEvidence({ingredients:[{text:'soy lecithin'},{id:'en:milk'}]});
 assert.equal(structured.ingredient,'soy lecithin');assert.equal(structured.missing,true);
 assert.equal(validIngredientImage('https://images.openfoodfacts.org/images/products/301/762/042/2003/ingredients_en.3.400.jpg'),true);
 for(const url of ['https://images.openfoodfacts.org.evil.test/images/products/123','http://images.openfoodfacts.org/images/products/123','https://images.openfoodfacts.org/other/123'])assert.equal(validIngredientImage(url),false);
 assert.deepEqual(equivalentGTINs('00036000291452'),['00036000291452','0036000291452','036000291452']);
});
test('swipe left reveals deletion; vertical scroll and brief drags do not',()=>{
 assert.equal(swipeDirection(-85,8),'left');assert.equal(swipeDirection(60,10),'right');
 assert.equal(swipeDirection(-30,0),null);assert.equal(swipeDirection(-70,80),null);
 const rows=[{id:'x'},{id:'y'},{id:'z'}];assert.deepEqual(removeScan(rows,'y'),[{id:'x'},{id:'z'}]);assert.equal(rows.length,3);
});
test('cloud scan deletion scopes exact id AND active profile, confirms returned identifier',async()=>{
 const calls=[];const chain={delete(){calls.push(['delete']);return this},eq(k,v){calls.push([k,v]);return this},select(v){calls.push(['select',v]);return this},single(){calls.push(['single']);return {data:{id:'scan-1'}}}};
 const store=cloudStore({from(table){calls.push(['table',table]);return chain}});
 assert.deepEqual(await store.deleteScan('profile-1','scan-1'),{id:'scan-1'});
 assert.deepEqual(calls,[['table','allerlens_scans'],['delete'],['profile_id','profile-1'],['id','scan-1'],['select','id'],['single']]);
});
test('desktop deletion, mobile reveal, keyboard/detail alternative, and missing barcode action are present',()=>{
 const app=readFileSync('dist/app.js','utf8'),css=readFileSync('dist/culinary.css','utf8');
 assert.match(app,/data-delete-scan=/);assert.match(app,/delete-scan-dialog/);assert.match(app,/pending\.profileId!==cloud\.activeId/);
 assert.match(app,/history-detail-delete/);assert.match(css,/\.history-entry\.swiped \.history-row/);
 assert.match(css,/touch-action:pan-y/);assert.match(app,/Product found — ingredient evidence incomplete/);
 assert.match(app,/Previous package label/);assert.match(app,/not verification of the current package/);
});
