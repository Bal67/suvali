import test from 'node:test';
import assert from 'node:assert/strict';
import {readLabel} from '../dist/engine.js';
import {compareProductEvidence} from '../dist/evidence-check.js';
import {compareTableMenu} from '../dist/table-mode.js';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const allergies=['Milk','Peanut','Crustacean shellfish'];
const product=(kind,text,missing=false)=>({kind,title:'Test product',text,missing,matches:readLabel(text,allergies)});
test('Evidence Check detects direct and advisory differences and keeps both sources',()=>{
 const c=compareProductEvidence(product('Barcode','Ingredients: milk, sugar. May contain peanut.'),product('Label','Ingredients: sugar, shrimp. Contains: shrimp.'),allergies);
 assert.equal(c.differences,3);
 assert.deepEqual(c.rows.map(r=>[r.database,r.label]),[['listed','unknown'],['possible','unknown'],['unknown','listed']]);
 assert.equal(c.matches.length,3);assert.equal(c.matches[1].type,'possible');
 assert.ok(c.matches[0].evidence.every(e=>e.source.startsWith('Product database')));
 assert.ok(c.matches[2].evidence.every(e=>e.source.startsWith('Current package text')));
});
test('Missing sources remain unknown; no evidence is never a safety finding',()=>{
 const c=compareProductEvidence(product('Barcode','',true),product('Label','Ingredients: sugar.'),allergies);
 assert.equal(c.differences,0);assert.equal(c.matches.length,0);
 assert.ok(c.rows.every(r=>r.database==='incomplete'&&r.label==='unknown'));
 assert.equal(compareProductEvidence(product('Barcode','milk'),product('Label','milk'),[]).rows.length,0);
 assert.throws(()=>compareProductEvidence(product('Label','milk'),product('Label','milk'),allergies));
});
test('Evidence Check does not discard a database match when package text fails',()=>{
 const c=compareProductEvidence(product('Barcode','milk'),product('Label','',true),['Milk']);
 assert.equal(c.rows[0].label,'incomplete');assert.equal(c.matches[0].type,'match');
});
test('Table Mode keeps separate diner findings and no-profile status',()=>{
 const diners=[{id:'1',name:'A',allergies:['Milk']},{id:'2',name:'B',allergies:['Peanut']},{id:'3',name:'C',allergies:[]}];
 const original=JSON.stringify(diners);
 const t=compareTableMenu('Soup — cream\nSatay — peanut sauce\nSalad — greens',diners);
 assert.equal(t.items.length,3);assert.equal(t.items[0].checks[0].state,'listed');
 assert.equal(t.items[0].checks[1].state,'unconfirmed');assert.equal(t.items[1].checks[1].state,'listed');
 assert.equal(t.items[0].checks[2].state,'noProfile');assert.equal(t.items[2].checks[0].state,'unconfirmed');
 assert.equal(JSON.stringify(diners),original);
});
test('Table Mode handles advisory, unknown, custom terms, menu caps, and diner caps',()=>{
 const t=compareTableMenu('Soup — mustard\nMenu advisory: may contain peanut\nUnassigned text: milk',[
 {id:'one',name:'A',allergies:['mustard']},{id:'two',name:'B',allergies:['Peanut']},{id:'three',name:'C',allergies:['Milk']}
 ]);
 assert.deepEqual(t.items[0].checks.map(c=>c.state),['listed','possible','possible']);
 assert.equal(t.advisories.length,1);assert.equal(t.unassigned.length,1);
 assert.equal(compareTableMenu('Soup',[]).items[0].state,'noProfile');
 assert.equal(compareTableMenu(Array.from({length:45},(_,i)=>'Dish '+i).join('\n'),Array.from({length:10},(_,i)=>({id:''+i,name:'Person '+i,allergies:['Milk']}))).people.length,8);
 assert.equal(compareTableMenu(Array.from({length:45},(_,i)=>'Dish '+i).join('\n'),[]).truncated,true);
});
test('UI renders source-labelled differences and group evidence without profile writes or network calls',async()=>{
 const src=readFileSync('dist/app.js','utf8'),temp=mkdtempSync(join(tmpdir(),'suvali-evidence-')),file=join(temp,'view.mjs');
 writeFileSync(file,src.slice(0,src.indexOf('document.addEventListener("click"')).replace(/from '\.\/(.*?)'/g,(_,name)=>'from '+JSON.stringify(pathToFileURL(join(resolve('dist'),name.split('?')[0])).href))+
 '\nexport {analyzeLabel,analyzeMenu,scanForm,homeView,tableControls,tableResult,privateReset}; export function link(db){profile={selected:["Milk","Peanut"],custom:[],rememberHistory:false};page="scan";home=false;mode="label";evidenceLink=db;}export function setTable(){resetMedia();page="scan";home=false;mode="menu";profile={selected:["Milk"],custom:[],rememberHistory:true};tableMode=true;tableSelected=new Set(["guest","guest:1"]);tableGuests=[{id:"guest:1",name:"<script>alert(1)</script>",allergies:["Peanut"]}];}export function groupState(){return {tableMode,selected:tableSelected.size,guests:tableGuests.length,history:history.length,evidenceLink}}');
 const result={innerHTML:'',replaceChildren(){this.innerHTML=''},scrollIntoView(){}};
 globalThis.document={querySelector(id){return id==='#result'?result:null},querySelectorAll(){return []},addEventListener(){}};
 globalThis.localStorage={getItem(){return null},setItem(){throw Error('Group write prohibited')}};
 const oldFetch=globalThis.fetch;globalThis.fetch=async()=>{throw Error('Unexpected network call')};
 try{
  const mod=await import(pathToFileURL(file));
  assert.match(mod.homeView(),/Evidence Check/);assert.match(mod.homeView(),/Table Mode/);
  mod.link(product('Barcode','Ingredients: sugar.'));
  assert.match(mod.scanForm(),/this exact package/);assert.doesNotMatch(mod.scanForm(),/Read sample label photo/);
  mod.analyzeLabel('Ingredients: sugar, milk. May contain peanut.');
  assert.match(result.innerHTML,/2 selected allergen signals differ/);assert.match(result.innerHTML,/Product database/);assert.match(result.innerHTML,/Package text/);
  mod.setTable();assert.match(mod.tableControls(),/2 of 8 diners selected/);
  mod.analyzeMenu('Soup — milk\nSatay — peanut sauce');
  assert.match(result.innerHTML,/Table Mode · 2 diners/);assert.match(result.innerHTML,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(result.innerHTML,/<script>/);assert.match(result.innerHTML,/saved to anyone/);assert.equal(mod.groupState().history,0);
  mod.privateReset();assert.deepEqual(mod.groupState(),{tableMode:false,selected:0,guests:0,history:0,evidenceLink:null});
 }finally{globalThis.fetch=oldFetch;delete globalThis.document;delete globalThis.localStorage;rmSync(temp,{force:true,recursive:true})}
});
