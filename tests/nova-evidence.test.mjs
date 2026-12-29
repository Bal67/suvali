import test from 'node:test';
import assert from 'node:assert/strict';
import {investigateNovaDish} from '../dist/nova-evidence.js';
test('Nova typical ingredients create possible matches, never direct claims',()=>{
  const r=investigateNovaDish('Koshari',{label:'Koshari',typicalIngredients:['pasta','wheat','peanut oil','lentils']},['Wheat','Peanut'],[]);
  assert.equal(r.results.length,2);assert(r.results.every(x=>x.type==='possible'&&x.evidence.every(e=>e.type==='possible')));
  assert(r.dishes.some(x=>x.region==='AI-inferred recipe hypothesis'));
});
test('Unconfirmed or edited dish cannot inherit mixed-up AI ingredients',()=>{
  const r=investigateNovaDish('Unknown dish',{label:'Koshari',typicalIngredients:['peanut']},['Peanut'],[]);
  assert.equal(r.results.length,0);
});
test('AI hypotheses augment the existing catalog without duplicate allergen rows',()=>{
  const r=investigateNovaDish('Pizza',{label:'Pizza',typicalIngredients:['wheat','milk','cheese']},['Wheat','Milk'],[]);
  assert.equal(new Set(r.results.map(x=>x.allergen)).size,r.results.length);
  assert(r.results.every(x=>x.type==='possible'));
});

import {investigateMealComponents} from '../dist/nova-evidence.js';
test('independent foods are reviewed together; corrected names drop the wrong model recipe',()=>{
 const a=investigateMealComponents([
  {label:'Spanish rice',candidate:{label:'Taco Rice Bowl',typicalIngredients:['milk','wheat']}},
  {label:'Refried beans',candidate:{label:'Refried beans',typicalIngredients:['soy oil']}}
 ],['Milk','Wheat','Soy'],[]);
 assert(a.results.every(m=>m.type==='possible'));
 assert(!a.dishes.some(d=>d.name.includes('Taco Rice Bowl')));
 assert(!a.results.some(m=>m.evidence.some(e=>e.source.includes('AI')&&e.source.includes('Spanish rice'))));
 assert(a.questions.length>0);
});
