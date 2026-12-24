// OFF is a product database, not a source of verified actual package ingredients.
import {validGTIN} from './barcode-utils.js';
export function equivalentGTINs(code){
 if(!validGTIN(code))return [];
 const result=[code];
 // Equivalent representations of UPC-A / EAN-13 / GTIN-14 have zero prefixes.
 // Never guess a different code or change an actual GTIN-14 packaging indicator.
 if(code.length===14&&code.startsWith('0'))result.push(code.slice(1));
 if(code.length===13&&code.startsWith('0'))result.push(code.slice(1));
 if(code.length===12)result.push('0'+code);
 return [...new Set(result)].filter(validGTIN);
}
export async function lookupProduct(code,{fetcher=fetch,timeoutMs=12000}={}){
 const codes=equivalentGTINs(code);if(!codes.length)throw Error('Invalid barcode');
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),timeoutMs);
 try{
  for(const candidate of codes){
   const response=await fetcher('https://world.openfoodfacts.org/api/v2/product/'+candidate+'.json?fields=code,product_name,brands,ingredients_text,allergens_tags,traces_tags',{signal:controller.signal});
   if(response.status===404)continue;
   if(!response.ok)throw Error(response.status===429?'Product lookup temporarily rate limited.':'Product database unavailable.');
   const data=await response.json();
   if(data.status===0)continue;
   if(data.status!==1||!data.product||typeof data.product!=='object')throw Error('Unexpected product database response.');
   const p=data.product;
   if(p.code&&String(p.code).padStart(14,'0')!==code.padStart(14,'0'))throw Error('Product identifier mismatch.');
   const clean=(s,max)=>typeof s==='string'?s.trim().slice(0,max):'';
   const tags=a=>Array.isArray(a)?a.filter(t=>typeof t==='string'&&t.trim()).slice(0,100):[];
   const ingredient=clean(p.ingredients_text,16000);
   return {code:candidate,name:clean(p.product_name,150),brand:clean(p.brands,150),ingredient,tags:tags(p.allergens_tags),traces:tags(p.traces_tags),missing:!ingredient};
  }
  return null;
 }finally{clearTimeout(timer)}
}
