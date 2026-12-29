import {test} from 'node:test';
import assert from 'node:assert/strict';
import {locales,matches,chooseLanguage,localLanguage} from '../dist/card-languages.js';
import {allergyCardData,allergyCardHTML,allergyCardText} from '../dist/allergy-card.js';
import {ALLERGENS} from '../dist/engine.js';
const selected=Object.keys(ALLERGENS);
test('all locale packs preserve the full original allergen set in print, restaurant and shared text',()=>{
 assert.equal(Object.keys(locales).length,75);
 for(const lang of Object.keys(locales)){
  const data=allergyCardData({selected,custom:['<abc>']},lang,'<guest>');
  assert.equal(data.lang,lang);
  assert.equal(data.rows.length,16);
  const html=allergyCardHTML(data),shared=allergyCardText(data);
  for(const key of selected){
   assert.ok(html.includes(key),lang+' '+key);
   assert.ok(shared.includes(key));
   if(lang!=='en')assert.ok(data.tr.terms[key]);
  }
  if(lang!=='en'){
   assert.ok(data.rows.at(-1).original);
   assert.ok(shared.includes(data.tr.review));
   assert.ok(html.includes('Verify with a fluent speaker'));
  }
  assert.ok(!html.includes('<abc>')&&!html.includes('<guest>'));
  assert.equal(html.includes('dir="rtl"'),['ar','ps','he','fa','fa-AF','ur'].includes(lang));
  assert.equal(allergyCardText(allergyCardData({},lang)),'');
 }
});
test('language search and device preferences stay separate per profile',()=>{
 assert.ok(matches('ja','日本語'));assert.ok(matches('pt','portugues'));assert.ok(matches('fa-AF','Dari'));
 const map=new Map();globalThis.localStorage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)};
 try{
 const alex={id:'a',card_language:'pt'},sam={id:'s',card_language:'es'};
 chooseLanguage(alex,'ja');chooseLanguage(sam,'ar');chooseLanguage(null,'fr');
 assert.equal(localLanguage(alex),'ja');assert.equal(localLanguage(sam),'ar');assert.equal(localLanguage(null),'fr');
 chooseLanguage(sam,'__proto__');assert.equal(localLanguage(sam),'ar');
 } finally{delete globalThis.localStorage}
});
