import test from 'node:test';
import assert from 'node:assert/strict';
import {parseMenuPhoto,readMenuPhoto} from '../dist/menu-scanner.js';
import {assessMenu} from '../dist/dining.js';
const menu='Lunch menu\nStarters\nHummus — chickpeas, tahini, lemon\nChicken satay — chicken and peanut sauce\nRoasted carrots — olive oil\nDesserts\nMenu advisory: shared fryer may contain milk.\nService charge: 15%';
test('clean local menu separates dishes, descriptions and menu-wide advisories',()=>{
 const r=parseMenuPhoto(menu,97);
 assert.equal(r.reliable,true);assert.equal(r.items.length,3);
 assert.deepEqual(r.advisories,['shared fryer may contain milk.']);
 assert.doesNotMatch(r.text,/Lunch menu|Starters|Desserts|Service charge/);
 const a=assessMenu(r.text,['Sesame','Milk','Peanut']);
 assert.equal(a.items.length,3);assert.equal(a.items[0].state,'listed');assert.equal(a.items[1].state,'listed');assert.equal(a.items[2].state,'possible');
 assert.equal(a.items[2].matches.find(x=>x.allergen==='Milk').type,'possible');
 assert.deepEqual(a.advisories,['shared fryer may contain milk.']);
});
test('priced dish and an unambiguous description stay together',()=>{
 const r=parseMenuPhoto('Menu\nPasta $12.00\ncream, parmesan, basil\nGreen salad $10\nlettuce, tomato, lemon',95);
 assert.equal(r.reliable,true);assert.deepEqual(r.items,['Pasta — cream, parmesan, basil','Green salad — lettuce, tomato, lemon']);
});
test('multicolumn, absent headings, low confidence and unreadable scans are not reliable',()=>{
 for(const r of [parseMenuPhoto('Pizza $12 Burger $15',98),parseMenuPhoto('Pasta\nCream and parmesan\nSalad\nTomato',98),parseMenuPhoto(menu,55),parseMenuPhoto('Pasta — [illegible]',95)])assert.equal(r.reliable,false);
});
test('reliable device scan makes no paid cloud calls',async()=>{
 let calls=0;const r=await readMenuPhoto({local:async()=>({text:menu,confidence:97}),cloud:async()=>{calls++;return {text:menu}}});
 assert.equal(r.source,'device');assert.equal(calls,0);
});
test('complex menu or failed device OCR triggers one cloud request with structured result',async()=>{
 for(const local of [async()=>({text:'Pasta\ncream and parmesan',confidence:97}),async()=>{throw Error('timeout')}]){let calls=0;const r=await readMenuPhoto({local,cloud:async()=>{calls++;return {text:'Pasta — cream and parmesan\nSalad —'}}});
  assert.equal(calls,1);assert.equal(r.source,'nova');assert.equal(assessMenu(r.text,['Milk']).items[0].state,'listed');assert.equal(assessMenu(r.text,['Milk']).items.length,2);
 }
});
test('unassigned notes are not manufactured into dishes or direct ingredient claims',()=>{
 const r=parseMenuPhoto('Pasta — tomato\nUnassigned text: peanut sauce\nMenu advisory: milk',null,{structured:true});
 assert.equal(r.items.length,1);assert.ok(r.partial);
 const a=assessMenu(r.text,['Milk','Peanut']);
 assert.equal(a.items.length,1);assert.equal(a.items[0].state,'possible');assert.ok(a.items[0].matches.every(x=>x.type==='possible'));
});
test('fallback preserves a device warning omitted by cloud',async()=>{
 const r=await readMenuPhoto({local:async()=>({text:'Pasta — cream\nMay contain peanuts.',confidence:60}),cloud:async()=>({text:'Pasta — cream'})});
 assert.match(r.text,/Menu advisory: May contain peanuts/);assert.equal(r.partial,true);
 assert.equal(assessMenu(r.text,['Peanut']).items[0].state,'possible');
});
test('failed fallback returns partial findings without a fabricated row or a second request',async()=>{
 let calls=0;const r=await readMenuPhoto({local:async()=>({text:'Pasta — milk\nUnclear other dish',confidence:65}),cloud:async()=>{calls++;throw Error('quota')}});
 assert.equal(calls,1);assert.equal(r.partial,true);assert.ok(r.cloudFailed);assert.equal(assessMenu(r.text,['Milk']).items.length,1);
});
test('local-only preference and stale requests never send photo to cloud',async()=>{
 let calls=0;const cloud=async()=>{calls++;return {text:menu}};
 let allowed=true;const r=await readMenuPhoto({local:async()=>{allowed=false;return {text:'Unreadable',confidence:50}},cloud,allowCloud:()=>allowed});
 assert.equal(r.partial,true);assert.equal(calls,0);
 assert.equal(await readMenuPhoto({local:async()=>({text:menu,confidence:50}),cloud,isCurrent:()=>false}),null);assert.equal(calls,0);
});
test('a low-confidence line triggers fallback even with high document confidence',async()=>{
 let calls=0;const r=await readMenuPhoto({local:async()=>({text:menu,confidence:97,lines:[{text:'Chicken satay',confidence:45}]}),cloud:async()=>{calls++;return {text:menu}}});
 assert.equal(r.source,'nova');assert.equal(calls,1);
});
