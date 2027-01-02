import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {reviewMeal} from '../dist/nova-ai.js';

test('multiple meal regions, human correction, and references use one model call and one review',async()=>{
  const source=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
  const dir=mkdtempSync(join(tmpdir(),'food-intelligence-'));
  const file=join(dir,'view.mjs');
  const script=source.slice(0,source.indexOf('document.addEventListener("click"')).replace(/from '\.\/(.*?)'/g,(_,name)=>'from '+JSON.stringify(pathToFileURL(join(resolve('dist'),name.split('?')[0])).href));
  writeFileSync(file,script+'\nexport {runLocalAI,checkFoodReview,readFoodReview};export function setup(){mode="photo";page="scan";home=false;photoURL="blob:synthetic";profile={selected:["Milk","Soy"],custom:[],rememberHistory:false};history=[];last=null;}export function state(){return {last,history};}');
  const fields={};
  for(const id of ['meal-cloud','meal-hint','meal-restaurant','meal-location','aiStatus','candidates','dish','result','food-review-status','food-references']){
    fields['#'+id]={checked:true,value:'',textContent:'',innerHTML:'',replaceChildren(){this.innerHTML=''},scrollIntoView(){}};
  }
  fields['#meal-restaurant'].value='Jimmy Changas';fields['#meal-location'].value='Houston, TX';
  const button={disabled:false,isConnected:true};
  globalThis.document={addEventListener(){},querySelector(id){return fields[id]||null},querySelectorAll(){return [button]}};
  globalThis.localStorage={getItem(){return null},setItem(){}};
  const mkrow=(label,index,checked=true)=>({querySelector(sel){return sel==='[data-food-include]'?{checked}:{value:label,dataset:{originalIndex:String(index)}}}});
  const form={isConnected:true,querySelectorAll(){return [mkrow('Spanish rice',0),mkrow('Unidentified food',1,false),mkrow('Refried beans',-1)]},querySelector(){return button}};
  try{
    const mod=await import(pathToFileURL(file));mod.setup();
    let scans=0,reviews=0;
    await mod.runLocalAI('food',null,false,{enabled:()=>true,nova:async args=>{
      scans++;assert.equal(args.restaurantName,'Jimmy Changas');assert.equal(args.restaurantLocation,'Houston, TX');
      return {recognitionMode:'components',reviewReceipt:'test-receipt',candidates:[{label:'Taco rice bowl',region:'left',identity:'ambiguous',alternatives:['Spanish rice','Fried rice'],bbox:[0,0,400,400],visualClues:['orange grains'],typicalIngredients:['milk']},{label:'Unidentified food',region:'right',typicalIngredients:[]}]};
    },local:()=>{throw Error('should not use local fallback')}});
    assert.equal(scans,1);assert.match(fields['#candidates'].innerHTML,/food-review-form/);
    assert.match(fields['#candidates'].innerHTML,/Add food/);
    assert.match(fields['#candidates'].innerHTML,/Other possible matches/);
    assert.match(fields['#candidates'].innerHTML,/Needs confirmation/);
    assert.match(fields['#candidates'].innerHTML,/Possible recipe ingredients \(unverified\)/);
    assert.doesNotMatch(fields['#candidates'].innerHTML,/food-share/);
    await mod.checkFoodReview(form,{submit:async args=>{
      reviews++;assert.deepEqual(args.labels,['Spanish rice','Refried beans']);assert.equal(args.receipt,'test-receipt');assert.equal(args.share,false);
      return {shared:false,references:{'Spanish rice':[{fdcId:123,description:'Rice, Spanish'}]}};
    }});
    assert.equal(reviews,1);assert.equal(scans,1);
    assert.equal(mod.state().last.title,'Spanish rice + Refried beans');
    assert.equal(mod.state().last.missing,true);
    assert(mod.state().last.matches.every(m=>m.type==='possible'));
    assert.doesNotMatch(fields['#result'].innerHTML,/Taco rice bowl/i);
    assert.match(fields['#food-references'].innerHTML,/USDA food references/);
    await mod.checkFoodReview(form,{submit:async()=>{throw Error('duplicate review should not be sent')}});
    assert.equal(reviews,1);
  }finally{delete globalThis.document;delete globalThis.localStorage;rmSync(dir,{recursive:true,force:true})}
});

test('review transport sends only names, receipt and opt-in, not image or allergy data',async()=>{
  let body;
  const out=await reviewMeal({receipt:'abc',labels:['Refried beans'],share:false,endpoint:'/test',fetcher:async(_url,req)=>{
    body=JSON.parse(req.body);
    assert.equal(req.headers.Authorization,undefined);
    return {ok:true,json:async()=>({provider:'Amazon Nova 2 Lite',kind:'food-review',shared:false,references:{}})};
  }});
  assert.deepEqual(body,{kind:'food-review',receipt:'abc',labels:['Refried beans'],share:false});
  assert.equal(out.shared,false);
  await assert.rejects(reviewMeal({receipt:'abc',labels:['Rice'],share:true,endpoint:'/test'}),/Sign in/);
});

test('meal photo sends full scene and four overlapping detailed crops within request cap; OCR never crops',async()=>{
 const {prepareNovaPhoto}=await import('../dist/nova-ai.js');
 const draws=[];
 let heavy=false;
 globalThis.document={createElement(tag){
  assert.equal(tag,'canvas');
  return {width:0,height:0,getContext:()=>({fillRect(){},drawImage(...args){draws.push(args.slice(1))}}),
    toDataURL(_type,quality){return 'data:image/jpeg;base64,'+'A'.repeat(heavy?260000:Math.floor(quality*1000))}};
 }};
 try{
  const img={naturalWidth:2200,naturalHeight:1600};
  let p=prepareNovaPhoto(img,'food');
  assert.equal(p.detailImages.length,4);assert.equal(draws.length,5);
  assert.deepEqual(draws[0],[0,0,2200,1600,0,0,1400,1018]);
  assert.deepEqual(draws.slice(1).map(v=>v.slice(0,4)),[[0,0,1364,992],[836,0,1364,992],[0,608,1364,992],[836,608,1364,992]]);
  assert(p.image.length+p.detailImages.reduce((n,s)=>n+s.length,0)<=980000);
  draws.length=0;
  p=prepareNovaPhoto(img,'label');assert.equal(p.detailImages.length,0);assert.equal(draws.length,1);
  p=prepareNovaPhoto({naturalWidth:100,naturalHeight:100},'food');assert.equal(p.detailImages.length,0);
  heavy=true;p=prepareNovaPhoto(img,'food');assert.equal(p.detailImages.length,0);assert(p.image.length<=980000);
 }finally{delete globalThis.document}
});
