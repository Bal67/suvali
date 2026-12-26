// Barcode identities and verbatim label observations, never AI-inferred ingredient lists.
import {validGTIN} from './barcode-utils.js';
import {isolateLabel} from './label-scanner.v187.js';
import {readLabel} from './engine.v187.js';
export const MEMORY_LIMIT=100;
export const VERSION_LIMIT=4;
export const MEMORY_FIELDS='id,gtin,product_name,label_text,language,reading_source,captured_at';
export const CATALOG_FIELDS='id,gtin,product_name,label_text,language,label_observed_on,reviewed_at,provenance,published_at';
export function normalizedGTIN(value){
 const code=String(value??'').trim();
 return validGTIN(code)&&!/^[0]+$/.test(code)?code.padStart(14,'0'):null;
}
export function labelObservation(result,code,name){
 if(!result||result.demo||result.kind!=='Label'||result.labelIncomplete!==false)return null;
 const gtin=normalizedGTIN(code);if(!gtin)return null;
 const parsed=isolateLabel(result.text);
 // No truncated, incomplete or unheaded labels get stored as product evidence.
 if(!parsed.hasIngredients||parsed.incomplete||!parsed.text||new TextEncoder().encode(parsed.text).length>6000)return null;
 const source=['device','nova','device+nova','entered'].includes(result.labelReadSource)?result.labelReadSource:null;
 if(!source)return null;
 const language=['en','es','pt','fr','de','it'].includes(result.labelLanguage)?result.labelLanguage:'unknown';
 return {gtin,product_name:String(name||'Product '+code).trim().slice(0,150)||'Product '+code,label_text:parsed.text,language,reading_source:source};
}
export function memoryFindings(rows,allergies){
 return (Array.isArray(rows)?rows:[]).map(row=>({...row,matches:readLabel(row.label_text,allergies,[])}));
}
export function evidenceConflict(rows){
 return new Set((rows||[]).map(r=>String(r.label_text).replace(/\s+/g,' ').trim().toLowerCase())).size>1;
}
export function sameObservation(row,value){return row?.gtin===value?.gtin&&row?.label_text===value?.label_text;}

// Community evidence remains provisional even if two accounts corroborate it.
// An optical scan with a recent, complete, known-language label is required.
export const COMMUNITY_LIMIT=30;
export const COMMUNITY_FIELDS='label_id,gtin,contributed_at,expires_at';
export function canContributeLabel(row,now=Date.now()){
 if(!row||!normalizedGTIN(row.gtin)||!['device','nova','device+nova'].includes(row.reading_source)||!['en','es','pt','fr','de','it'].includes(row.language))return false;
 const observed=Date.parse(row.captured_at);
 if(!Number.isFinite(observed)||observed>now+60000||observed<now-90*86400000)return false;
 const parsed=isolateLabel(row.label_text);
 return parsed.hasIngredients&&!parsed.incomplete&&parsed.text===row.label_text&&/[.!?]\s*$/u.test(parsed.text)&&!/(?:https?:\/\/|www\.|[\w.%+-]+@[\w.-]+\.[a-z]{2,})/iu.test(parsed.text);
}
export function communityEvidence(value,code){
 // Defensive response validation. Never surface a pending/conflicting record's text.
 const v=Array.isArray(value)?value[0]:value,gtin=normalizedGTIN(code);
 if(!v||v.gtin!==gtin||!gtin||!Number.isInteger(v.report_count)||v.report_count<1||v.report_count>20)return null;
 if(!['pending','conflict','corroborated'].includes(v.state))return null;
 const row={gtin,state:v.state,report_count:v.report_count,last_observed_on:v.last_observed_on};
 if(v.state!=='corroborated')return row;
 const parsed=isolateLabel(v.label_text);
 if(v.report_count<2||!parsed.hasIngredients||parsed.incomplete||parsed.text!==v.label_text||!['en','es','pt','fr','de','it'].includes(v.language))return {...row,state:'pending'};
 return {...row,label_text:parsed.text,language:v.language};
}
