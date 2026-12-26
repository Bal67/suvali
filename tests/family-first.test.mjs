import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSavedMenus,saveMenuSnapshot,SAVED_MENU_LIMIT} from '../dist/saved-menus.js';
import {compareTableMenu} from '../dist/table-mode.js';
import {readLabel,DEMO_LABEL} from '../dist/engine.js';

test('sample label matches selected terms and distinguishes advisory exposures',()=>{
 let m=readLabel(DEMO_LABEL,['Milk','Soy','Peanut']);
 assert.deepEqual(m.map(r=>[r.allergen,r.type]),[['Milk','match'],['Soy','match'],['Peanut','possible']]);
 assert.equal(readLabel(DEMO_LABEL,[]).length,0);
 assert.equal(readLabel(DEMO_LABEL,['Fish']).length,0);
});
test('gluten-containing grain tracking identifies listed terms, not absence',()=>{
 assert.equal(readLabel('Ingredients: barley malt, rice.', ['Gluten-containing grains'])[0].type,'match');
 assert.equal(readLabel('Ingredients: rice, salt.', ['Gluten-containing grains']).length,0);
});
test('device-only menu snapshots retain original date, strip private state and unsafe URL',()=>{
 const r={kind:'Menu',title:'Example restaurant',text:'Soup — milk',source:'Supplied menu',sourceUrl:'https://example.com/menu?secret=abc#foo',timestamp:'2026-12-26T10:00:00Z',profile:['Milk'],matches:[{allergen:'Milk'}],id:'private-id',image:'private-image'};
 const rows=saveMenuSnapshot([],r,new Date('2026-12-26T11:00:00Z'));
 assert.equal(rows[0].sourceUrl,'https://example.com/menu');
 assert.deepEqual(Object.keys(rows[0]).sort(),['capturedAt','id','source','sourceUrl','text','title']);
 assert.equal(rows[0].capturedAt,'2026-12-26T10:00:00.000Z');
 assert.equal(saveMenuSnapshot(rows,r,new Date('2026-12-27T11:00:00Z')).length,1);
 assert.equal(normalizeSavedMenus([{...rows[0],sourceUrl:'javascript:alert(1)',profile:['Peanut']}])[0].sourceUrl,'');
 assert.throws(()=>saveMenuSnapshot([],{...r,demo:true}));
 assert.equal(normalizeSavedMenus(Array.from({length:30},()=>rows[0])).length,SAVED_MENU_LIMIT);
});
test('table group never treats an unconfigured diner as clear',()=>{
 const t=compareTableMenu('Soup — milk\nRice — rice, salt',[{id:'a',name:'A',allergies:['Milk']},{id:'b',name:'B',allergies:[]}]);
 assert.equal(t.items[0].state,'listed');
 assert.equal(t.items[1].state,'noProfile');
 assert.equal(t.items[1].checks[1].state,'noProfile');
});
