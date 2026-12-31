import test from 'node:test';
import assert from 'node:assert/strict';
import {assessPackagedScan,historyAssessment,listedAllergens,canonicalAllergies} from '../dist/packaged-assessment.js';

const snack={kind:"Barcode",title:"Chocolate Chip Soft-Baked Energy Snack Bar",text:"Barcode: 012345678905\nOrganic oat blend (organic rolled oats, organic oat flour, organic oat fiber), organic tapioca syrup, organic chocolate chips (organic dried cane syrup, organic unsweetened chocolate, organic cocoa butter, organic soy lecithin, organic vanilla extract), organic fig paste, organic soy butter (organic roasted soybeans, organic soybean oil, salt), organic milled flaxseed.\nDatabase allergen tags: soybeans",profile:[],matches:[],missing:false};
test('reported CLIF ZBAR evidence rechecks a previously empty profile and flags nested soy ingredients without modifying history',()=>{
 const original=structuredClone(snack);
 const {assessment,changed,previous}=assessPackagedScan(snack,['Soy']);
 assert.deepEqual(previous,[]);assert.equal(changed,true);
 assert.equal(assessment.matches[0].allergen,'Soy');assert.equal(assessment.matches[0].type,'match');
 assert.ok(assessment.matches[0].evidence.some(x=>x.source==='Database allergen tag'&&x.term==='soybeans'));
 assert.ok(assessment.ingredientsData.ingredients.filter(x=>x.listed.includes('Soy')).length>=2);
 assert.deepEqual(snack,original);
 assert.equal(historyAssessment(snack,['Soy']).matches[0].type,'match');
});
test('no profile is not permission to eat; show listed allergens, never personalize by assumption',()=>{
 assert.deepEqual(assessPackagedScan(snack,[]).assessment.matches,[]);
 assert.ok(listedAllergens(snack).includes('Soy'));
 assert.deepEqual(assessPackagedScan(snack,['Peanut']).assessment.matches,[]);
});
test('soybeans, soya and case variants resolve to canonical major allergen; synonyms do not affect unrelated custom entries',()=>{
 assert.deepEqual(canonicalAllergies(['soybeans','SOYA','Soy','soyabeans','Peanut','milk','my custom ingredient']),['Soy','Peanut','Milk','my custom ingredient']);
 for(const term of ['soybean','soybeans','soyabeans','soya','soy lecithin','tofu','edamame']){
  const r=assessPackagedScan({...snack,text:'Barcode: 123\nSugar, '+term+'.'},['Soy']).assessment;
  assert.equal(r.matches[0].type,'match',term);
 }
});
test('database trace-only and label advisory-only soy never promote to an ingredient',()=>{
 for(const r of [{...snack,text:'Barcode: 123\nSugar, cocoa.\nDatabase trace tags: soybeans'},{...snack,kind:'Label',source:'On-device OCR',text:'Ingredients: sugar, cocoa.\nMay also contain soya.'}]){
  const a=assessPackagedScan(r,['Soy']).assessment;
  assert.equal(a.matches[0].type,'possible');
  assert.ok(!a.ingredientsData.ingredients.some(i=>i.listed.includes('Soy')));
  assert.deepEqual(listedAllergens(r),[]);
 }
});
test('explicit allergen tag still triggers an avoid warning when ingredient list is missing',()=>{
 const a=assessPackagedScan({...snack,missing:true,text:'Barcode: 123\nIngredient list not available.\nDatabase allergen tags: soybeans'},['Soy']).assessment;
 assert.equal(a.matches[0].type,'match');assert.equal(a.missing,true);
 assert.equal(a.ingredientsData.ingredients.length,0);
});
test('OCR label and entered ingredient text use same match logic; uncertain/no-match remains unverified',()=>{
 for(const [source,text] of [['On-device OCR','Ingredients: soy flour, sugar.'],['Entered label text','Soya, sugar.'],['Amazon Nova fallback','Ingredients: soybeans, [illegible].']]){
  assert.equal(assessPackagedScan({...snack,kind:'Label',source,text},['Soy']).assessment.matches[0].type,'match');
 }
 const a=assessPackagedScan({...snack,kind:'Label',source:'On-device OCR',text:'Ingredients: rice, salt.'},['Soy']).assessment;
 assert.deepEqual(a.matches,[]);
});
test('Evidence Check reassesses the two sources independently; database-only soy remains visible',()=>{
 const r={...snack,kind:'Label',source:'On-device OCR + product database',text:'Ingredients: sugar, cocoa.',comparison:{databaseText:snack.text,databaseIncomplete:false,labelIncomplete:false,rows:[],differences:0}};
 const a=assessPackagedScan(r,['Soy']).assessment;
 assert.equal(a.comparison.rows[0].database,'listed');
 assert.equal(a.comparison.rows[0].label,'unknown');
 assert.equal(a.matches[0].type,'match');
 assert.ok(!a.ingredientsData.ingredients.some(x=>x.listed.length));
});

test('chip label differing OCR reading does not create a fake advisory or duplicate primary ingredient, but preserves actual alternate warnings',async()=>{
 const {readLabelPhoto}=await import('../dist/label-scanner.js');
 const primary='Ingredients: Potatoes, Vegetable Oil (Contains One or More of the Following: Sunflower, Corn, or Canola Oil), Sea Salt.';
 const local='Ingredients: Potatoes, Vegetable Oil, Sea Salt.\nContains One or More of the Follow : - Sunflower, Corn, or Canola ify, Sea Salt: a , pread.\nMay contain: peanuts.';
 const read=await readLabelPhoto({local:async()=>({text:local,confidence:55}),cloud:async()=>({text:primary})});
 const input={kind:'Label',source:'Device and Nova reading',text:read.text,labelPrimaryLength:read.primaryText.length,missing:read.incomplete,profile:[],matches:[]};
 const a=assessPackagedScan(input,['Tree nuts','Peanut','Soy','Crustacean shellfish']).assessment;
 assert.deepEqual(a.ingredientsData.ingredients.map(x=>x.name),['Potatoes','Vegetable Oil (Contains One or More of the Following: Sunflower, Corn, or Canola Oil)','Sea Salt']);
 assert.deepEqual(a.ingredientsData.advisories,[]);
 assert.deepEqual(a.ingredientsData.alternateAdvisories,['May contain: peanuts.']);
 assert.deepEqual(a.matches.map(x=>[x.allergen,x.type]),[['Peanut','possible']]);
 assert.equal(a.ingredientsData.alternateReading,true);
 assert.equal(a.missing,true);
 assert.match(a.text,/Canola ify/);
});
