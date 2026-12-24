import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

test('streamlined meal flow: one model request, confirmation immediately analyzes, and saved details are read-only',async()=>{
 const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
 const dir=mkdtempSync(join(tmpdir(),'suvali-ux-flow-'));
 const file=join(dir,'view.mjs');
 const script=source.slice(0,source.indexOf('document.addEventListener("click"')).replace(/from '\.\/(.*?)'/g,(_,name)=>'from '+JSON.stringify(pathToFileURL(join(resolve('dist'),name.split('?')[0])).href));
 writeFileSync(file,script+'\nexport {runLocalAI,selectMealCandidate,scanForm,showResult,historyView};export function setup(){mode="photo";page="scan";home=false;photoURL="blob:demo";profile={selected:["Milk"],custom:[],rememberHistory:true};history=[];last=null;}export function state(){return {last,history};}export function cancel(){aiRequest++;}');
 const fields={};
 for(const id of ['meal-cloud','meal-hint','aiStatus','candidates','dish','result','history-result']) fields['#'+id]={checked:true,value:'',textContent:'',innerHTML:'',replaceChildren(){this.innerHTML=''},scrollIntoView(){this.scrolled=true}};
 fields['#meal-hint'].value='sweet';
 const candidate={dataset:{candidate:'Caramelized apples',novaCandidate:'0'},classList:{toggle(){}},setAttribute(){}};
 const button={disabled:false,isConnected:true};
 globalThis.document={addEventListener(){},querySelector(id){return fields[id]||null},querySelectorAll(q){return q==='.candidate'?[candidate]:[button]}};
 const saved={};
 globalThis.localStorage={getItem(){return null},setItem(k,v){saved[k]=JSON.parse(v)}};
 try{
  const mod=await import(pathToFileURL(file));mod.setup();
  const food={candidates:[{label:'Caramelized apples',typicalIngredients:['apple','sugar','butter'],visualClues:['apple wedges']}]};
  let paid=0,local=0;
  const nova=async args=>{paid++;assert.equal(args.kind,'food');assert.equal(args.hint,'sweet');assert.equal(args.client,null);return food};
  const device=async()=>{local++;return [{label:'Pizza',score:.94}]};
  await mod.runLocalAI('food',null,false,{nova,local:device,enabled:()=>true});
  assert.equal(paid,1);assert.equal(local,0);
  assert.match(fields['#candidates'].innerHTML,/Caramelized apples/);
  assert.equal(mod.state().last,null);
  mod.selectMealCandidate(candidate);
  const result=mod.state().last;
  assert.equal(paid,1);assert.match(fields['#result'].innerHTML,/Typical ingredients/);
  assert.doesNotMatch(fields['#result'].innerHTML,/Source text/);
  assert.equal(result.matches[0].type,'possible');assert.equal(result.matches[0].allergen,'Milk');
  assert.equal(mod.state().history.length,1);
  assert.equal(saved['allerlens-history'].length,1);
  mod.showResult(result,false,true);
  assert.match(fields['#history-result'].innerHTML,/Close details/);
  assert.doesNotMatch(fields['#history-result'].innerHTML,/data-action="new-scan"|data-action="edit-label"|data-action="edit-menu"/);
  assert.equal(mod.state().history.length,1);
  fields['#meal-cloud'].checked=false;
  await mod.runLocalAI('food',null,false,{nova,local:device,enabled:()=>true});
  assert.equal(paid,1);assert.equal(local,1);
  assert.match(fields['#candidates'].innerHTML,/Pizza/);
  fields['#meal-cloud'].checked=true;
  let finish;
  const pending=mod.runLocalAI('food',null,false,{nova:()=>new Promise(r=>finish=r),local:device,enabled:()=>true});
  mod.cancel();finish(food);await pending;
  assert.equal(fields['#candidates'].innerHTML,'');
  // The upload function is the sole automatic entry point, including sample uploads.
  assert.match(source,/else if\(mode==="photo"&&!isLabel\)await runLocalAI\("food"/);
  assert.match(source,/else await upload\(file,type==="ocr",true\)/);
  assert.doesNotMatch(source,/Confirm the dish name, then investigate/);
 }finally{delete globalThis.document;delete globalThis.localStorage;rmSync(dir,{recursive:true,force:true})}
});
