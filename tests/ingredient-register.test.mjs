import test from 'node:test';
import assert from 'node:assert/strict';
import {registerIngredients,splitIngredients} from '../dist/ingredient-register.js';
import {readLabel} from '../dist/engine.js';
import {readLabelPhoto} from '../dist/label-scanner.js';

function register(text,profile=['Milk','Peanut','Fish','Soy'],opts={}){
 return registerIngredients(text,{profile,matches:readLabel(text,profile),...opts});
}

test('Chilli Club label: ingredients automatically registered, warnings separate, marketing ignored',()=>{
 const r=register('Chilli Club\nPerfect for cooking or dipping\nIngredients: Sugar, Chilli, Vinegar, Tomato Puree, Stabilisor, Salt, Garlic and Ginger.\nMay Contain: Crustacean, Fish, Soya, Molluscs.\nGood food, Good life.\nUSE BY: see cap.');
 assert.deepEqual(r.ingredients.map(x=>x.name),['Sugar','Chilli','Vinegar','Tomato Puree','Stabilisor','Salt','Garlic and Ginger']);
 assert.deepEqual(r.advisories,['May Contain: Crustacean, Fish, Soya, Molluscs.']);
 assert.equal(r.incomplete,false);
 assert.ok(!r.ingredients.some(x=>/Fish|Soya/.test(x.name)));
});
test('nested ingredients, percentages and decimal commas do not split compound ingredients',()=>{
 assert.deepEqual(splitIngredients('Sugar, chocolate (cocoa, milk powder), soy lecithin, salt (0,5%), oil [sunflower, rapeseed].').entries,['Sugar','chocolate (cocoa, milk powder)','soy lecithin','salt (0,5%)','oil [sunflower, rapeseed]']);
 const r=register('Ingredients: sugar, chocolate (cocoa, milk powder), soy lecithin, oil.');
 assert.deepEqual(r.ingredients[1].listed,['Milk']);
 assert.deepEqual(r.ingredients[2].listed,['Soy']);
 assert.deepEqual(r.ingredients[0].listed,[]);
});
test('advisory only never generates a registered ingredient',()=>{
 for(const text of ['May contain: peanuts.','Made in a facility using peanuts.','Pode conter: amendoim.','Shared equipment: milk.']){
  const r=register(text,undefined,{allowUnheaded:true});
  assert.equal(r.ingredients.length,0,text);assert.equal(r.incomplete,true,text);assert.ok(r.advisories.length,text);
 }
});
test('unreadable fragments and truncated ingredient lists marked incomplete; retain matches',()=>{
 for(const text of ['Ingredients: milk, [illegible].','Ingredients: milk, sugar (cocoa,','Ingredients: milk, salt,','Ingredients: milk.\nMay contain: peanut,']){
  const r=register(text);assert.equal(r.incomplete,true,text);assert.ok(r.ingredients.some(x=>x.listed.includes('Milk')),text);
 }
});
test('barcode source retains database warnings outside the ingredient list and no-list records',()=>{
 const text='Barcode: 12345\nMilk, cocoa, sugar\nDatabase allergen tags: milk\nDatabase trace tags: peanuts';
 let r=registerIngredients(text,{kind:'Barcode',profile:['Milk','Peanut'],matches:readLabel('Milk, cocoa, sugar',['Milk','Peanut'],[],['en:milk'],['en:peanuts'])});
 assert.deepEqual(r.ingredients.map(x=>x.name),['Milk','cocoa','sugar']);
 assert.deepEqual(r.ingredients[0].listed,['Milk']);
 assert.deepEqual(r.advisories,['Database allergen tags: milk','Database trace tags: peanuts']);
 assert.equal(r.incomplete,false);
 r=register('Barcode: 12345\nIngredient list not available.\nDatabase trace tags: milk',[],{kind:'Barcode',missing:true});
 assert.equal(r.ingredients.length,0);assert.ok(r.incomplete);assert.equal(r.advisories.length,1);
});
test('manual input and original languages supported without guessing synonyms',()=>{
 const r=register('Ingredientes: leite, açúcar, chocolate (cacau, soja).\nPode conter: amendoim.',['Milk','Soy','Peanut']);
 assert.deepEqual(r.ingredients.map(x=>x.name),['leite','açúcar','chocolate (cacau, soja)']);
 assert.deepEqual(r.ingredients[0].listed,['Milk']);
 assert.equal(r.advisories[0],'Pode conter: amendoim.');
 const manual=register('milk, sugar, oil. May contain: peanuts.',undefined,{allowUnheaded:true});
 assert.deepEqual(manual.ingredients.map(x=>x.name),['milk','sugar','oil']);
 assert.equal(manual.advisories.length,1);
});
test('uncertain or ambiguous wording is never reclassified as direct match',()=>{
 const r=register('Ingredients: cocoa butter, almond milk, milk powder. May contain: peanuts.');
 assert.deepEqual(r.ingredients[0].possible,['Milk']);assert.deepEqual(r.ingredients[0].listed,[]);
 assert.deepEqual(r.ingredients[1].listed,[]);
 assert.deepEqual(r.ingredients[2].listed,['Milk']);
});
test('device-first reliable read registers ingredients with zero cloud requests; fallback preserves disagreements',async()=>{
 let calls=0;
 let result=await readLabelPhoto({local:async()=>({text:'Ingredients: sugar, milk.',confidence:96}),cloud:async()=>{calls++;return {text:'Ingredients: sugar, cocoa.'}}});
 assert.equal(calls,0);assert.deepEqual(register(result.text).ingredients.map(x=>x.name),['sugar','milk']);
 result=await readLabelPhoto({local:async()=>({text:'Ingredients: sugar, milk.',confidence:40}),cloud:async()=>{calls++;return {text:'Ingredients: sugar, cocoa.'}}});
 assert.equal(calls,1);
 const registered=register(result.text,undefined,{missing:result.incomplete});
 assert.equal(registered.incomplete,true);
 assert.ok(registered.ingredients.some(x=>x.name==='milk'));assert.ok(registered.ingredients.some(x=>x.name==='cocoa'));
});

test('Portuguese and French cocoa butter wording is not a confirmed milk ingredient; separate milk stays direct',()=>{
 for(const text of ['Ingredientes: cacau (massa de cacau, manteiga de cacau), açúcar.\nPode conter: leite.','Ingrédients: cacao, beurre de cacao, sucre.\nPeut contenir: lait.']){
  const r=register(text,['Milk']);
  const cocoa=r.ingredients.find(x=>/manteiga|beurre/.test(x.name));
  assert.deepEqual(cocoa.listed,[]);assert.deepEqual(cocoa.possible,['Milk']);
  assert.equal(readLabel(text,['Milk'])[0].type,'possible');
 }
 for(const text of ['Ingredientes: manteiga, leite, açúcar.','Ingrédients: beurre, lait, sucre.']){
  assert.equal(readLabel(text,['Milk'])[0].type,'match');
 }
});
