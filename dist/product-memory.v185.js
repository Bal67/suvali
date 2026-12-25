// Barcode identities and verbatim label observations, never AI-inferred ingredient lists.
import {validGTIN} from './barcode-utils.js';
import {isolateLabel} from './label-scanner.v185.js';
import {readLabel} from './engine.v185.js';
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
