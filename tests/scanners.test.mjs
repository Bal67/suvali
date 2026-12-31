import test from 'node:test';
import assert from 'node:assert/strict';
import {isolateLabel,readLabelPhoto} from '../dist/label-scanner.js';
import {lookupProduct,equivalentGTINs} from '../dist/product-lookup.js';
import {readLabel} from '../dist/engine.js';
const chilli=`Maggi
Unique
Spicy and
Sweet-
taste from a blend
of chillies
Nestle
Chilli Club™
Perfect for
cooking or
dipping
Ingredients: Sugar, Chilli, Vinegar, Tomato Puree,
Stabilisor,
Salt, Garlic and Ginger.
May Contain: Crustacean, Fish, Soya, Molluscs.
Nestle
Good food, Good life®
USE BY:
Please See Cap`;
const expected='Ingredients: Sugar, Chilli, Vinegar, Tomato Puree, Stabilisor, Salt, Garlic and Ginger.\nMay Contain: Crustacean, Fish, Soya, Molluscs.';
test('Chilli Club user screenshot: only ingredients and warnings, no slogans or dates',()=>{
 const r=isolateLabel(chilli,96);assert.equal(r.text,expected);assert.equal(r.reliable,true);
 const result=readLabel(r.text,['Crustacean shellfish','Fish','Soy','Mollusks','Milk']);
 assert.deepEqual(result.map(m=>[m.allergen,m.type]),[['Crustacean shellfish','possible'],['Fish','possible'],['Soy','possible'],['Mollusks','possible']]);
});
test('ingredient headings and warnings before and after ingredient list, including unrelated nutrition text',()=>{
 const r=isolateLabel('Allergy advice: May contain peanuts.\nNutrition facts\nMilk 0g\nIngredients: flour, water, salt.\nServing size: 10g\nProduced in a facility using tree nuts.\nBest before date',92);
 assert.equal(r.text,'Allergy advice: May contain peanuts.\nIngredients: flour, water, salt.\nProduced in a facility using tree nuts.');
 assert.ok(!r.text.includes('Milk'));assert.ok(r.reliable);
});
test('multiple line ingredient and advisory continuation preserved',()=>{
 const r=isolateLabel('Ingredients: cocoa, milk,\nsugar and oil.\nMay contain: peanuts,\nsoy and fish.\nBrand',99);
 assert.match(r.text,/May contain: peanuts, soy and fish\./);
 assert.equal(readLabel(r.text,['Milk','Fish','Peanut','Soy']).find(m=>m.allergen==='Fish').type,'possible');
});
test('inline explicit section headings and multilingual label',()=>{
 assert.equal(isolateLabel('Brand Ingredients: flour, milk. Contains: Wheat, milk. May contain: peanuts. Use by 1 Jan',95).text,'Ingredients: flour, milk.\nContains: Wheat, milk.\nMay contain: peanuts.');
 const r=isolateLabel('Marca\nIngredientes: leite, açúcar.\nPode conter: amendoim.\nInformação nutricional: 10g',90);
 assert.equal(r.text,'Ingredientes: leite, açúcar.\nPode conter: amendoim.');
 assert.equal(readLabel(r.text,['Milk','Peanut']).find(x=>x.allergen==='Peanut').type,'possible');
});
test('missing heading, unreadable and cropped text are not reliable',()=>{
 for(const text of ['Water and salt','Ingredients: salt,','Ingredients: milk, [illegible].','Ingredients: milk (whey.','Ingredients: salt, water','May contain: peanut.']){
  const r=isolateLabel(text,98);assert.equal(r.reliable,false,text);
 }
 assert.equal(isolateLabel('Ingredients: milk.',65).reliable,false);
});
test('reliable local OCR uses zero Nova calls',async()=>{
 let calls=0;const r=await readLabelPhoto({local:async()=>({text:chilli,confidence:95}),cloud:async()=>{calls++;throw Error('unexpected')}});
 assert.equal(r.source,'device');assert.equal(calls,0);assert.equal(r.text,expected);
});
test('low confidence, runtime failure, and no heading invoke Nova once only',async()=>{
 for(const local of [async()=>({text:chilli,confidence:40}),async()=>{throw Error('timeout')},async()=>({text:'marketing',confidence:98})]){
  let calls=0;const r=await readLabelPhoto({local,cloud:async()=>{calls++;return {text:chilli}}});
  assert.equal(calls,1);assert.equal(r.text,expected);assert.equal(r.source,'nova');
 }
});
test('local-only and canceled reads never send a cloud request',async()=>{
 let calls=0;const cloud=async()=>{calls++;return {text:chilli}};
 let r=await readLabelPhoto({local:async()=>({text:'May contain: milk.',confidence:40}),cloud,allowCloud:false});
 assert.equal(r.incomplete,true);assert.equal(r.text,'May contain: milk.');
 r=await readLabelPhoto({local:async()=>({text:'',confidence:0}),cloud,isCurrent:()=>false});
 assert.equal(r,null);assert.equal(calls,0);
});
test('failed or empty fallback keeps partial positive evidence, no false clear',async()=>{
 for(const cloud of [async()=>{throw Error('quota')},async()=>({text:'Brand'})]){
  const r=await readLabelPhoto({local:async()=>({text:'May contain: milk.',confidence:40}),cloud});
  assert.equal(r.incomplete,true);assert.equal(r.cloudFailed,true);assert.match(r.text,/milk/);
 }
});
test('fallback preserves local advisory missing from model response',async()=>{
 const r=await readLabelPhoto({local:async()=>({text:'Ingredients: salt, water.\nMay contain: peanut.',confidence:62}),cloud:async()=>({text:'Ingredients: salt, water.'})});
 assert.match(r.text,/May contain: peanut/);assert.ok(r.incomplete);
});
const response=(status,data)=>({status,ok:status>=200&&status<300,json:async()=>data});
test('valid equivalent codes only, preserve leading zeros and packaging indicator',()=>{
 assert.deepEqual(equivalentGTINs('036000291452'),['036000291452','0036000291452']);
 assert.deepEqual(equivalentGTINs('0036000291452'),['0036000291452','036000291452']);
 assert.deepEqual(equivalentGTINs('036000291453'),[]);
 assert.deepEqual(equivalentGTINs('3017620422003'),['3017620422003']);
});
test('product lookup includes ingredients, manufacturer info and distinct allergen and trace evidence',async()=>{
 const r=await lookupProduct('3017620422003',{fetcher:async(url,opts)=>{
  assert.match(url,/3017620422003/);assert.ok(opts.signal);return response(200,{status:1,product:{code:'3017620422003',product_name:'Demo product',brands:'Demo brand',ingredients_text:'Sugar, whey powder (milk)',allergens_tags:['en:milk'],traces_tags:['en:peanuts']}});
 }});
 assert.equal(r.brand,'Demo brand');assert.equal(r.missing,false);
 assert.deepEqual(readLabel(r.ingredient,['Milk','Peanut'],[],r.tags,r.traces).map(m=>m.type),['match','possible']);
});
test('not found 404 or status 0 tries equivalent once, then returns missing',async()=>{
 let calls=0;const r=await lookupProduct('036000291452',{fetcher:async()=>++calls===1?response(404,{}):response(200,{status:0})});
 assert.equal(r,null);assert.equal(calls,2);
});
test('missing ingredients retains tags, does not invent list',async()=>{
 const r=await lookupProduct('3017620422003',{fetcher:async()=>response(200,{status:1,product:{code:'3017620422003',ingredients_text:' ',traces_tags:['en:milk']}})});
 assert.equal(r.missing,true);assert.equal(r.ingredient,'');assert.deepEqual(r.traces,['en:milk']);
});
test('mismatched code, malformed response, rate limited response and network failure reject',async()=>{
 for(const fetcher of [async()=>response(200,{status:1,product:{code:'036000291452'}}),async()=>response(200,{}),async()=>response(429,{}),async()=>{throw Error('offline')}])await assert.rejects(lookupProduct('3017620422003',{fetcher}));
});
test('low ingredient-line confidence triggers fallback even if branding was read clearly',async()=>{
 let calls=0;
 const r=await readLabelPhoto({local:async()=>({text:chilli,confidence:97,lines:[{text:'Ingredients: Sugar, Chilli, Vinegar, Tomato Puree,',confidence:60}]}),cloud:async()=>{calls++;return {text:chilli}}});
 assert.equal(calls,1);assert.equal(r.source,'nova');
});
test('cloud toggle checked at fallback time; no Nova after disabling during OCR',async()=>{
 let allowed=true;let calls=0;
 const r=await readLabelPhoto({allowCloud:()=>allowed,local:async()=>{allowed=false;return {text:'Ingredients: milk,',confidence:50}},cloud:async()=>{calls++;return {text:chilli}}});
 assert.equal(calls,0);assert.ok(r.incomplete);
});
test('fallback disagreements preserve both ingredient transcriptions, with incomplete status',async()=>{
 const r=await readLabelPhoto({local:async()=>({text:'Ingredients: sugar, milk.',confidence:60}),cloud:async()=>({text:'Ingredients: sugar, oil.'})});
 assert.match(r.text,/milk/);assert.match(r.text,/oil/);assert.equal(r.source,'device+nova');assert.ok(r.incomplete);
});
test('strong next section is a boundary even without ingredient-list punctuation',()=>{
 assert.equal(isolateLabel('Ingredients: sugar, salt\nNutrition facts\nCalories 2',93).reliable,true);
});
test('semicolon-separated advisory ingredients remain possible, and facility warnings retained',()=>{
 const r=isolateLabel('Ingredients: oil, salt.\nMay contain: peanuts; milk.\nThis product is manufactured in a facility that processes fish.',94);
 assert.match(r.text,/This product is manufactured/);
 assert.deepEqual(readLabel(r.text,['Peanut','Milk','Fish']).map(m=>m.type),['possible','possible','possible']);
});

test('chip label wraps compound oil ingredients without inventing an allergen warning',()=>{
 const raw='Ingredients: Potatoes, Vegetable Oil (\nContains One or More of the Following: Sunflower, Corn, or Canola Oil),\nSea Salt.\nMay contain: peanuts.';
 const r=isolateLabel(raw,96);
 assert.equal(r.reliable,true);assert.equal(r.sections.filter(s=>s.kind==='ingredients').length,1);
 assert.match(r.text,/Vegetable Oil \( Contains One or More/);
 assert.deepEqual(r.sections.filter(s=>s.kind==='advisory').map(s=>s.text),['May contain: peanuts.']);
 assert.equal(readLabel(r.text,['Peanut'])[0].type,'possible');
 const standalone=isolateLabel('Ingredients: Potatoes, Salt.\nContains One or More of the Follow : - Sunflower, Corn, or Canola ify, Sea Salt: a , pread.',80);
 assert.equal(standalone.incomplete,true);
 assert.equal(standalone.hasAdvisory,false);
 assert.ok(standalone.sections.some(s=>s.kind==='unclear'));
 const positive=isolateLabel('Ingredients: oil (contains: soy, sunflower), salt.\nContains: milk.',96);
 assert.deepEqual(positive.sections.filter(s=>s.kind==='advisory').map(s=>s.text),['Contains: milk.']);
 assert.equal(readLabel(positive.text,['Soy','Milk']).length,2);
});
test('fallback cosmetic differences are not treated as an incomplete reading; actual terms remain',async()=>{
 const r=await readLabelPhoto({local:async()=>({text:'INGREDIENTS: POTATOES , SEA SALT .',confidence:55}),cloud:async()=>({text:'Ingredients: Potatoes, sea salt.'})});
 assert.equal(r.incomplete,false);
 assert.equal(r.alternateText,'');
 assert.equal(r.source,'nova');
 const actual=await readLabelPhoto({local:async()=>({text:'Ingredients: Potatoes, soybean oil.',confidence:55}),cloud:async()=>({text:'Ingredients: Potatoes, sunflower oil.'})});
 assert.equal(actual.incomplete,true);assert.match(actual.alternateText,/soybean/);
 assert.equal(readLabel(actual.text,['Soy'])[0].type,'match');
});
