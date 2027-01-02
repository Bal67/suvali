// Recheck saved package evidence locally against the active profile without
// mutating the stored scan or confusing a trace warning with a listed ingredient.
import {ALLERGENS,readLabel} from './engine.v230.js';
import {isolateLabel} from './label-scanner.v230.js';
import {registerIngredients} from './ingredient-register.v230.js';
import {compareProductEvidence} from './evidence-check.js';

export const isPackaged=r=>r?.kind==="Barcode"||r?.kind==="Label";
export function canonicalAllergies(values){
 const keys=Object.keys(ALLERGENS);
 return [...new Set((Array.isArray(values)?values:[]).filter(v=>typeof v==="string"&&v.trim()).map(v=>{
  const name=v.trim(),lower=name.toLowerCase();
  if(/^(?:soy|soya|soya?beans?|soja)$/.test(lower))return "Soy";
  return keys.find(k=>k.toLowerCase()===lower)||name;
 }))];
}
export function barcodeEvidence(raw){
 const ingredients=[],tags=[],traceTags=[];
 for(const line of String(raw||"").split(/\r?\n/)){
  if(/^\s*Barcode:\s*/i.test(line)||/^\s*Ingredient list not available\.?\s*$/i.test(line))continue;
  const metadata=line.match(/^\s*Database (allergen|trace) tags:\s*(.*)$/i);
  if(metadata){(metadata[1].toLowerCase()==="allergen"?tags:traceTags).push(...metadata[2].split(",").map(t=>t.trim()).filter(Boolean));continue}
  ingredients.push(line);
 }
 return {text:ingredients.join("\n").trim(),tags,traceTags};
}
function sourceMatches(r,profile){
 if(r.kind==="Barcode"){
  const {text,tags,traceTags}=barcodeEvidence(r.text);
  return readLabel(text,profile,[],tags,traceTags);
 }
 const parsed=isolateLabel(r.text);
 // An explicitly entered list need not have a printed heading. For OCR, only
 // analyze the extracted ingredient/advisory sections, not marketing copy.
 const manual=r.demo||r.source?.includes("Entered label text")||r.source?.includes("Synthetic label");
 return readLabel(manual?r.text:parsed.text,profile,[]);
}
function combine(matches,previous,profile){
 const result=[...matches];
 for(const old of previous||[]){
  const allergen=canonicalAllergies([old.allergen])[0];
  if(!profile.includes(allergen)||!["match","possible"].includes(old.type))continue;
  const i=result.findIndex(m=>m.allergen===allergen);
  if(i<0){result.push({...old,allergen});continue}
  const m=result[i], direct=m.type==="match"||old.type==="match";
  const evidence=[...(m.evidence||[]),...(old.evidence||[])].filter((e,i,a)=>a.findIndex(x=>x.source===e.source&&x.term===e.term&&x.excerpt===e.excerpt&&x.type===e.type)===i);
  result[i]={...m,type:direct?"match":"possible",detail:direct?"A selected term appears in supplied ingredient or allergen evidence.":m.detail,terms:[...new Set([...(m.terms||[]),...(old.terms||[])])],evidence};
 }
 return result;
}
export function assessPackagedScan(r,values){
 if(!isPackaged(r))return r;
 const profile=canonicalAllergies(values),previous=canonicalAllergies(r.profile),changed=profile.length!==previous.length||profile.some(a=>!previous.includes(a));
 let matches=sourceMatches(r,profile),comparison=r.comparison;
 if(comparison){
  const db={kind:"Barcode",text:comparison.databaseText||"",missing:!!comparison.databaseIncomplete||!comparison.databaseText||comparison.databaseText.length>=4000};
  db.matches=sourceMatches(db,profile);
  const label={...r,matches,missing:!!comparison.labelIncomplete};
  const c=compareProductEvidence(db,label,profile);
  matches=c.matches;
  comparison={...comparison,rows:c.rows,differences:c.differences,databaseIncomplete:c.databaseIncomplete,labelIncomplete:c.labelIncomplete};
 }
 matches=combine(matches,r.matches,profile);
 // The full merged text continues to drive safety matching. A distinct
 // lower-confidence transcription is displayed separately, not merged into
 // the primary ingredient list or silently presented as a printed warning.
 const split=r.labelPrimaryLength,raw=String(r.text||"");
 const separated=r.kind==="Label"&&Number.isInteger(split)&&split>0&&split<raw.length-1&&raw[split]==="\n";
 const ingredientsData=registerIngredients(separated?raw.slice(0,split):r.text,{kind:r.kind,profile,missing:r.missing||separated,allowUnheaded:r.demo||r.source?.includes("Entered label text"),matches});
 if(separated){
  const extra=registerIngredients(raw.slice(split+1),{kind:r.kind,profile,missing:true,matches});
  ingredientsData.alternateAdvisories=extra.advisories.filter(t=>!ingredientsData.advisories.includes(t));
  ingredientsData.alternateReading=true;
 }
 const assessment={...r,profile,matches,ingredientsData,missing:!!r.missing||ingredientsData.incomplete,...(comparison?{comparison}:{})};
 // Display-only fields. The original profile and evidence remain intact in storage.
 return {assessment,changed,previous};
}
export function historyAssessment(r,values){
 return isPackaged(r)?assessPackagedScan(r,values).assessment:r;
}
export function listedAllergens(r){
 if(!isPackaged(r))return [];
 const checked=Object.keys(ALLERGENS);
 return assessPackagedScan(r,checked).assessment.matches.filter(m=>m.type==="match").map(m=>m.allergen);
}
