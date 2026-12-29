import {test} from 'node:test';
import assert from 'node:assert/strict';
import {allergyCardData,allergyCardText,allergyCardHTML} from '../dist/allergy-card.js';
const fixture={selected:['Tree nuts','Crustacean shellfish'],custom:['<img src=x onerror=alert(1)>']};
test('English card shows explicit allergen names, examples, kitchen questions and optional profile name',()=>{
 const data=allergyCardData(fixture,'en','Guest <3');
 const html=allergyCardHTML(data),text=allergyCardText(data);
 for(const term of ['Tree nuts','Crustacean shellfish','almonds','shrimp','sauces or garnishes','surfaces shared']){assert.ok(html.includes(term),term);assert.ok(text.includes(term),term);}
 assert.match(html,/Guest &lt;3/);assert.doesNotMatch(html,/<img src=x/);assert.match(html,/&lt;img src=x/);
 assert.doesNotMatch(allergyCardHTML(allergyCardData(fixture,'en')),/Guest/);
 assert.match(text,/Name: Guest <3/);
});
test('Portuguese and Spanish translations include additional allergens and preserve custom terms',()=>{
 for(const [lang,word,customWord] of [['pt','crustáceos','Texto original'],['es','crustáceos','Texto original']]){
  const data=allergyCardData({selected:['Peanut','Crustacean shellfish','Mustard'],custom:['kiwi']},lang);
  assert.equal(data.rows[1].label,word);
  assert.equal(data.rows[2].label,lang==='es'?'mostaza':'mostarda');assert.ok(!data.rows[2].original);assert.ok(data.rows[3].original);
  assert.ok(!data.rows[0].original);
  assert.match(allergyCardText(data),new RegExp(customWord));
  assert.match(allergyCardHTML(data),new RegExp('lang="'+lang+'"'));
  assert.ok(allergyCardText(data).includes(data.tr.review));
 }
});
test('empty card cannot produce share text or imply a safety determination',()=>{
 const data=allergyCardData({},'en');
 assert.equal(allergyCardText(data),'');assert.match(allergyCardHTML(data),/No allergens selected/);
 assert.doesNotMatch(allergyCardHTML(data,{edit:false}),/data-page=/);
});
test('large lists remain complete and custom terms are not silently replaced',()=>{
 const p={selected:['Milk'],custom:Array.from({length:30},(_,i)=>'Ingredient '+i)};
 const data=allergyCardData(p,'pt');assert.equal(data.rows.length,31);
 const html=allergyCardHTML(data);assert.match(html,/passport-card-many/);assert.match(html,/Ingredient 29/);
 assert.equal(allergyCardData({selected:['Milk'],custom:[]},'toString').lang,'en');
});
