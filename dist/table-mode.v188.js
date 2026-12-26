import {assessMenu} from "./dining.v188.js";
export const MAX_DINERS=8;
export const TABLE_STATES={
 listed:{label:"Term listed",tone:"danger"},
 possible:{label:"Ask about",tone:"warning"},
 unconfirmed:{label:"No listed match",tone:"neutral"},
 noProfile:{label:"Profile needed",tone:"neutral"}
};
// Only the already retrieved/transcribed menu is used. No network, model
// invocation, profile mutation, or persistence occurs in a table comparison.
export function compareTableMenu(text,diners){
 const people=(Array.isArray(diners)?diners:[]).filter(d=>d&&typeof d.id==="string"&&typeof d.name==="string").slice(0,MAX_DINERS)
 .map(d=>({id:d.id,name:d.name.slice(0,60),allergies:[...new Set((Array.isArray(d.allergies)?d.allergies:[]).filter(a=>typeof a==="string"&&a.trim()))]}));
 const base=assessMenu(text,[]);
 const results=people.map(p=>assessMenu(text,p.allergies));
 const items=base.items.map((item,i)=>{
  const checks=people.map((p,j)=>{
   const a=results[j].items[i];
   if(!a||a.item!==item.item)return {id:p.id,name:p.name,state:"noProfile",allergens:[],questions:[]};
   return {id:p.id,name:p.name,state:a.state,allergens:[...new Set(a.matches.map(m=>m.allergen))],questions:a.questions.slice()};
  });
  const allergens=[...new Set(checks.flatMap(c=>c.allergens))];
  const state=checks.some(c=>c.state==="listed")?"listed":checks.some(c=>c.state==="possible")?"possible":checks.length&&checks.every(c=>c.state==="unconfirmed")?"unconfirmed":"noProfile";
  return {item:item.item,state,checks,allergens,question:allergens.length?"Can you confirm whether this dish, including sauces and garnishes, contains "+allergens.join(", ")+"?":"Can you confirm the full ingredient list, including sauces and garnishes?"};
 });
 return {people,items,advisories:base.advisories,unassigned:base.unassigned,truncated:base.truncated};
}
