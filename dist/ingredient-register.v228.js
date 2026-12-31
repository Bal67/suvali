// Structure the observed wording; do not create, translate or infer ingredients.
// Matching is done locally against the already selected allergy profile.
import {isolateLabel} from './label-scanner.v228.js';
import {readLabel} from './engine.v228.js';

const MAX_ITEMS=160;
const HEADING=/^\s*(?:ingredientes?|ingrédients?|ingredients?|zutaten|ingredienti)(?=\s|[:：]|$)\s*[:：]?\s*/iu;
const NO_LIST=/^ingredient list not available\.?$/iu;
const STOP=/^(?:nutrition(?:al)?\s+(?:facts|information|values)|serving\s+size|use\s+by|best\s+before|directions|storage\s+instructions|net\s+weight)\b/iu;
const trim=s=>s.trim().replace(/\s+/g,' ').replace(/[.;]\s*$/u,'').trim();
// Only split clear list separators. Keep nested subingredients and decimal commas together.
// Avoid guessing whether a conjunction is an ingredient name or a compound phrase.
export function splitIngredients(value){
 const text=String(value??'');const entries=[];let start=0,stack=[],malformed=false;
 const close={')':'(',']':'[','}':'{'};
 function commit(end){const item=trim(text.slice(start,end));if(item)entries.push(item)}
 for(let i=0;i<text.length;i++){
  const ch=text[i];
  if('([{'.includes(ch))stack.push(ch);
  else if(')]}'.includes(ch)){if(stack.at(-1)===close[ch])stack.pop();else malformed=true}
  else if(!stack.length&&(ch===','||ch===';')){
   if(ch===','&&/\d/.test(text[i-1]||'')&&/\d/.test(text[i+1]||''))continue;
   commit(i);start=i+1;
  }
 }
 commit(text.length);
 const unique=[...new Set(entries)];
 return {entries:unique.slice(0,MAX_ITEMS),incomplete:malformed||stack.length>0||unique.length>MAX_ITEMS||/[,;]\s*$/u.test(text)||/\[\s*(?:illegible|unreadable|cropped|unclear)\s*\]|\uFFFD|…|\.{3}/iu.test(text)};
}

export function registerIngredients(text,{kind="Label",profile=[],missing=false,allowUnheaded=false,matches=[]}={}){
 const raw=String(text??'').slice(0,16000),checked=Array.isArray(profile)?profile:[];
 let input=raw,metadata=[];
 if(kind==="Barcode"){
  const list=[];
  for(const line of raw.split('\n')){
   if(/^Barcode:\s*/i.test(line))continue;
   if(/^Database (?:allergen|trace) tags:\s*/i.test(line)){metadata.push(line.trim());continue}
   if(!NO_LIST.test(line.trim()))list.push(line);
  }
  input=list.join('\n').trim();
  // Product API returns the ingredient field separately, so no printed heading is required.
  if(input&&!HEADING.test(input))input='Ingredients: '+input;
 }else if(allowUnheaded&&input&&!HEADING.test(input)){
  const parsed=isolateLabel(input);
  // A clearly supplied bare list (manual input or historic demo) can be registered.
  // Never treat an advisory-only read as an ingredient.
  const first=parsed.sections?.[0];
  const startsWithAdvisory=['advisory','unclear'].includes(first?.kind)&&input.trim().replace(/\s+/g,' ').startsWith(first.text);
  if(!parsed.hasIngredients&&!startsWithAdvisory)input='Ingredients: '+input;
 }
 const parsed=isolateLabel(input);
 const allMatches=Array.isArray(matches)?matches:[];
 let rows=[],partial=!!missing||(!parsed.hasIngredients);
 // Product database fields need not have punctuation at the end; the API can still supply an ingredient list.
 if(kind!=="Barcode")partial=partial||parsed.incomplete;
 const seen=new Set();
 for(const section of parsed.sections||[]){
  if(section.kind!=="ingredients")continue;
  const body=section.text.replace(HEADING,'').trim();
  if(!body||STOP.test(body)||NO_LIST.test(body))continue;
  const split=splitIngredients(body);partial=partial||split.incomplete;
  for(const name of split.entries){
   if(/^(?:may\s+contain|possibly\s+contains?|contains?|shared\s+equipment|pode\s+conter|puede\s+contener|peut\s+contenir)\b/iu.test(name)){partial=true;metadata.push(name);continue}
   if(seen.has(name.toLocaleLowerCase()))continue;
   seen.add(name.toLocaleLowerCase());
   const local=readLabel(name,checked,[]).filter(m=>allMatches.some(a=>a.allergen===m.allergen));
   const direct=local.filter(m=>m.type==='match'&&allMatches.some(a=>a.allergen===m.allergen&&a.type==='match'));
   const possible=local.filter(m=>!direct.some(d=>d.allergen===m.allergen));
   rows.push({name,listed:direct.map(m=>m.allergen),possible:possible.map(m=>m.allergen)});
  }
 }
 if(rows.length>MAX_ITEMS){rows=rows.slice(0,MAX_ITEMS);partial=true}
 const advisories=[...new Set([...(parsed.sections||[]).filter(s=>s.kind==='advisory').map(s=>s.text),...metadata])];
 const unclear=(parsed.sections||[]).filter(s=>s.kind==='unclear').map(s=>s.text);
 // Keep original clauses for explicit contains, trace and shared-facility warnings:
 // no inference from a missing warning, and no promotion of advisory to an ingredient.
 return {ingredients:rows,advisories,unclear,incomplete:partial||!rows.length||unclear.length>0};
}
