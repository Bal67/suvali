import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {normalizedGTIN,labelObservation,memoryFindings,evidenceConflict} from '../dist/product-memory.js';
test('international GTIN normalization, no guesses, only complete label evidence',()=>{
 const code='036000291452',canonical='00036000291452';
 assert.equal(normalizedGTIN(code),canonical);
 assert.equal(normalizedGTIN('0036000291452'),canonical);
 assert.equal(normalizedGTIN('4006381333931'),'04006381333931');
 assert.equal(normalizedGTIN('96385074'),'00000096385074');
 assert.equal(normalizedGTIN('00000000'),null);
 assert.equal(normalizedGTIN('036000291453'),null);
 const label={kind:'Label',text:'Ingredients: cocoa, soy lecithin. May contain: peanuts.',labelIncomplete:false,labelReadSource:'device',labelLanguage:'en',profile:['Soy']};
 const value=labelObservation(label,code,'Wafers');
 assert.equal(value.gtin,canonical);assert.equal(value.label_text,'Ingredients: cocoa, soy lecithin.\nMay contain: peanuts.');
 assert.equal('profile' in value,false);
 for(const changes of [{demo:true},{labelIncomplete:true},{text:'soy'},{text:'Ingredients: sugar, ...'},{labelReadSource:'AI guessed'}])assert.equal(labelObservation({...label,...changes},code,'Wafers'),null);
 const reviewed=memoryFindings([value],['Soy','Peanut'])[0].matches;
 assert.equal(reviewed.find(x=>x.allergen==='Soy').type,'match');
 assert.equal(reviewed.find(x=>x.allergen==='Peanut').type,'possible');
 assert.equal(evidenceConflict([value,{...value,label_text:'Ingredients: wheat.'}]),true);
 assert.equal(evidenceConflict([value,value]),false);
});
test('additive DB: private label RLS, append-only, duplicates, quota, delete, reviewed-only catalog',async()=>{
 const db=new PGlite();
 try{
 await db.exec(`create role anon; create role authenticated; create schema auth; create table auth."user"(id text primary key);
 insert into auth."user" values ('alice'),('bob');
 create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$;
 grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`);
 const files=(await readdir(new URL('../migrations/',import.meta.url))).sort();
 for(const file of files)await db.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const q=async(s,p=[]) => (await db.query(s,p)).rows;
 async function user(id){await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')}
 const write=(code,body)=>q("insert into suvali_product_labels(gtin,product_name,label_text,language,reading_source) values ($1,'Test food',$2,'en','device') returning id",[code,body]);
 const code='00036000291452';
 await user('alice');
 const [a]=await write(code,'Ingredients: soy.');
 await assert.rejects(write(code,'Ingredients: soy.'),/duplicate key/);
 await assert.rejects(write('00036000291453','Ingredients: soy.'),/check constraint/);
 await assert.rejects(q("update suvali_product_labels set label_text='Changed'"),/permission denied/);
 await assert.rejects(q("insert into suvali_product_labels(owner_id,gtin,product_name,label_text,language,reading_source) values ('bob',$1,'Food','Ingredients: soy.','en','device')",[code]),/permission denied/);
 await user('bob');assert.equal((await q('select * from suvali_product_labels')).length,0);
 assert.equal((await q('delete from suvali_product_labels where id=$1 returning id',[a.id])).length,0);
 await write(code,'Ingredients: milk.');
 await assert.rejects(q("insert into suvali_product_catalog(gtin,product_name,label_text,language,label_observed_on,reviewed_at,provenance) values ($1,'Test','Ingredients: soy.','en',current_date,now(),'Test')",[code]),/permission denied/);
 await user('alice');assert.equal((await q('select * from suvali_product_labels')).length,1);
 for(let i=0;i<3;i++)await write(code,'Ingredients: soy, variant '+i+'.');
 await assert.rejects(write(code,'Ingredients: another.'),/version limit/);
 const gtin=n=>{const body=String(n).padStart(13,'0');let sum=0;for(let i=0;i<13;i++)sum+=Number(body[i])*(i%2===0?3:1);return body+((10-sum%10)%10)};
 for(let i=1;i<=96;i++)await write(gtin(i),'Ingredients: flour.');
 await assert.rejects(write(gtin(200),'Ingredients: flour.'),/memory limit/);
 await q('delete from suvali_product_labels where id=$1',[a.id]);assert.equal((await q('select count(*)::int n from suvali_product_labels'))[0].n,99);
 await db.exec('reset role');
 await q("insert into suvali_product_catalog(gtin,product_name,label_text,language,label_observed_on,reviewed_at,provenance,published_at) values ($1,'Review','Ingredients: wheat.','en',current_date,now(),'Test',now()),($1,'Draft','Ingredients: soy.','es',current_date,now(),'Test',null)",[code]);
 await db.exec('set role anon');await assert.rejects(q('select * from suvali_product_labels'),/permission denied/);
 assert.deepEqual((await q('select product_name from suvali_product_catalog')).map(x=>x.product_name),['Review']);
 await db.exec('reset role');await q("delete from auth.\"user\" where id='alice'");await user('alice');assert.equal((await q('select * from suvali_product_labels')).length,0);
 await user('bob');assert.equal((await q('select * from suvali_product_labels')).length,1);
 }finally{await db.close()}
});
test('signed-in scanner saves label evidence and recalls under active allergies without mixing current and previous evidence',async()=>{
 const {readFileSync,mkdtempSync,writeFileSync,rmSync}=await import('node:fs');
 const {tmpdir}=await import('node:os'),{join,resolve}=await import('node:path'),{pathToFileURL}=await import('node:url');
 const temp=mkdtempSync(join(tmpdir(),'suvali-memory-view-')),file=join(temp,'view.mjs');
 const src=readFileSync('dist/app.js','utf8').split('document.addEventListener("click"')[0].replace(/from '\.\/(.*?)'/g,(_,name)=>'from '+JSON.stringify(pathToFileURL(join(resolve('dist'),name.split('?')[0])).href));
 writeFileSync(file,src+'\nexport {barcode,runLabelScan,saveProductResult,recallProduct,productMemoryView,refreshProductMemory,forgetProductLabel,analyzeLabel,productMemoryAction,memoryEvidencePanel};export function setup(s,m="barcode"){store=s;Object.assign(cloud,{status:"signedIn",user:{id:"alice"},activeId:"self",busy:false,available:true});profile={selected:["Soy"],custom:[],rememberHistory:false};page="scan";mode=m;home=false;photoURL="blob:example";last=null;productRecall=null;}export function getLast(){return last;}export function setLink(r){evidenceLink=r;rememberLinked=true;mode="label";photoURL="blob:example";}export function waitWrites(){return pendingWrites;}');
 const fields={};
 for(const id of ['aiStatus','ingredients','result','barcode','ocr-language','label-cloud-fallback','product-memory-status','toast'])fields['#'+id]={value:'',textContent:'',innerHTML:'',checked:true,replaceChildren(){this.innerHTML=''},scrollIntoView(){},classList:{add(){},remove(){}}};
 globalThis.document={addEventListener(){},querySelector(id){return fields[id]||null}};
 const originalFetch=globalThis.fetch;
 const rows=[],code='036000291452';
 const memoryStore={productLabels:async()=>rows,catalogLabels:async()=>[],rememberProduct:async(value)=>{assert.equal('profile' in value,false);let row=rows.find(x=>x.label_text===value.label_text);if(row)return {row,duplicate:true};row={...value,id:'test-'+rows.length,captured_at:'2026-12-24T12:00:00Z'};rows.push(row);return {row,duplicate:false}},forgetProduct:async(id)=>{rows.splice(rows.findIndex(r=>r.id===id),1);return{id}}};
 try{
  const mod=await import(pathToFileURL(file));mod.setup(memoryStore);
  globalThis.fetch=async()=>({status:200,ok:true,json:async()=>({status:1,product:{code,product_name:'Test wafer',ingredients_text:''}})});
  await mod.barcode(code);assert.match(fields['#result'].innerHTML,/Scan &amp; remember label/);assert.equal(rows.length,0);
  mod.setLink(mod.getLast());await mod.runLabelScan({local:async()=>({text:'Ingredients: wheat, soy lecithin. May contain peanuts.',confidence:99}),fallback:async()=>{throw Error('Unexpected paid request')},enabled:()=>true});
  await mod.waitWrites();assert.equal(rows.length,1);assert.equal(rows[0].gtin,'00036000291452');assert.match(fields['#result'].innerHTML,/Do not eat — Soy listed/);
  await mod.saveProductResult(mod.getLast());assert.equal(rows.length,1);
  mod.setup(memoryStore);await mod.barcode(code);
  assert.match(fields['#result'].innerHTML,/Previously listed: Soy/);assert.match(fields['#result'].innerHTML,/Earlier package evidence · not a current verification/);assert.match(fields['#result'].innerHTML,/Insufficient evidence/);
  assert.equal(mod.getLast().matches.length,0,'previous evidence must not be presented as current barcode evidence');
  await mod.refreshProductMemory();assert.match(mod.productMemoryView(),/1 of 100 saved label readings/);
  assert.match(mod.productMemoryView(),/data-action="forget-product-label"/);
  globalThis.confirm=()=>true;await mod.forgetProductLabel('test-0');assert.equal(rows.length,0);
 }finally{globalThis.fetch=originalFetch;delete globalThis.document;delete globalThis.confirm;rmSync(temp,{recursive:true,force:true})}
});
