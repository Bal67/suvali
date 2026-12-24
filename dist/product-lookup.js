// Exact GTIN matching; no inferred ingredients or product-name substitutions.
import {validGTIN} from './barcode-utils.js';
export const supportedLanguages=['en','es','pt','fr','de','it'];
const langs=[...supportedLanguages,'nl','pl','sv','da','fi','no','cs','sk','ro','el','tr','ar','he','hi','ta','ja','ko','zh','th','id','vi','ru','uk','hu','bg','hr','sl','et','lv','lt','is','ms','fa','bn','ur'];
const clean=(s,max)=>typeof s==='string'?s.trim().slice(0,max):'';
const tags=a=>Array.isArray(a)?a.filter(t=>typeof t==='string'&&t.trim()).slice(0,100):[];
export function equivalentGTINs(code){
 if(!validGTIN(code))return [];
 const result=[code];
 if(code.length===14&&code.startsWith('0')){result.push(code.slice(1));if(code.startsWith('00'))result.push(code.slice(2));}
 if(code.length===13&&code.startsWith('0'))result.push(code.slice(1));
 if(code.length===12)result.push('0'+code);
 return [...new Set(result)].filter(validGTIN);
}
export function selectProductEvidence(p){
 const lang=clean(p.lang||p.lc,10).toLowerCase().split(/[-_]/)[0];
 const alternate=[lang,...langs].filter(Boolean).find(l=>clean(p['ingredients_text_'+l],16000));
 const original=clean(p.ingredients_text,16000);
 // Prefer the default record if present, otherwise its actual localized text.
 const language=original?(lang||''):alternate||lang||'';
 const ingredient=original||clean(p['ingredients_text_'+alternate],16000);
 // Structured field entries are not guaranteed to represent a complete label.
 const structured=!ingredient&&Array.isArray(p.ingredients)?p.ingredients.map(i=>clean(i?.text,500)).filter(Boolean).join(', ').slice(0,16000):'';
 const limitedLanguage=!!language&&!supportedLanguages.includes(language);
 const images=p.selected_images?.ingredients?.display||{};
 const image=images[language]||images[lang]||images.en||p.image_ingredients_url||'';
 return {ingredient:ingredient||structured,language,limitedLanguage,structuredOnly:!!structured,missing:!ingredient||limitedLanguage||ingredient.length>=16000,ingredientImage:validIngredientImage(image)?image:''};
}
export function validIngredientImage(value){
 try{const u=new URL(value);return u.protocol==='https:'&&['images.openfoodfacts.org','static.openfoodfacts.org'].includes(u.hostname)&&!u.username&&!u.password&&u.pathname.startsWith('/images/products/')}catch{return false}
}
export async function lookupProduct(code,{fetcher=fetch,timeoutMs=12000}={}){
 const codes=equivalentGTINs(code);if(!codes.length)throw Error('Invalid barcode');
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);
 const fields=['code','product_name','brands','lang','lc','ingredients_text','ingredients','allergens_tags','traces_tags','selected_images','image_ingredients_url',...langs.map(l=>'ingredients_text_'+l)].join(',');
 try{
  for(const candidate of codes){
   const response=await fetcher('https://world.openfoodfacts.org/api/v2/product/'+candidate+'.json?fields='+fields,{signal:controller.signal});
   if(response.status===404)continue;
   if(!response.ok)throw Error(response.status===429?'Product lookup temporarily rate limited.':'Product database unavailable.');
   const data=await response.json();
   if(data.status===0)continue;
   if(data.status!==1||!data.product||typeof data.product!=='object')throw Error('Unexpected product database response.');
   const p=data.product;
   if(p.code&&String(p.code).padStart(14,'0')!==code.padStart(14,'0'))throw Error('Product identifier mismatch.');
   return {code:candidate,name:clean(p.product_name,150),brand:clean(p.brands,150),...selectProductEvidence(p),tags:tags(p.allergens_tags),traces:tags(p.traces_tags)};
  }
  return null;
 }finally{clearTimeout(timer)}
}
