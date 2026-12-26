// Menu evidence is descriptive, never a food-safety score. No profile information
// is sent to restaurants or web search. Restaurant statements are unverified
// until a future authorized partner publishing system supplies a provenance record.
import {investigateMenu,readLabel} from './engine.v187.js';
export const MAX_MENU_LINES=40;
export const MAX_MENU_CHARS=12000;
export const MENU_STATES={
 listed:{label:'Allergen listed',note:'A selected allergen is explicitly mentioned in the supplied menu description; verify with staff.'},
 possible:{label:'Potential conflict',note:'A term is ambiguous, advisory, or suggested by a typical recipe. Ask about the actual ingredients.'},
 unconfirmed:{label:'No listed match',note:'No selected term was detected in the supplied text. Ingredients and cross-contact remain unknown.'},
 noProfile:{label:'Profile needed',note:'Choose allergies to personalize menu checks. Ingredients remain unverified.'}
};
export const BASE_QUESTIONS=[
 'Can the kitchen confirm the full ingredient list, including marinades, sauces, dressings and garnishes?',
 'Are shared utensils, surfaces, grills or fryers used, and how does the kitchen prevent cross-contact?'
];
export function restaurantQuery(name,location){
 const n=String(name||'').trim().slice(0,100),l=String(location||'').trim().slice(0,100);
 if(!n)throw Error('Enter a restaurant name.');
 if(!l)throw Error('Enter a city, neighborhood or restaurant location.');
 return 'https://www.google.com/search?q='+encodeURIComponent(n+' '+l+' official restaurant menu');
}
export function publicMenuURL(input){
 if(!String(input||'').trim())return '';
 let u;try{u=new URL(String(input).trim())}catch{throw Error('Use a complete public HTTPS menu URL.')}
 const h=u.hostname.toLowerCase();
 if(u.protocol!=='https:'||u.username||u.password||u.port||!h.includes('.')||/^(?:\d+\.){3}\d+$/.test(h)||h.includes(':')||/\.(?:local|localhost|internal|test|invalid|lan|home|onion)$/.test(h))throw Error('Use a public HTTPS restaurant website, not a private network or account link.');
 // Store only the public origin and path: remove tracking/possible tokens.
 u.search='';u.hash='';
 return u.href;
}
export function assessMenu(raw,allergies=[]){
 const input=String(raw||'').trim().slice(0,MAX_MENU_CHARS);
 const checked=[...new Set(allergies.filter(x=>typeof x==='string'&&x.trim()))];
 const lines=input.split(/\n+/).filter(x=>x.trim());
 const general=lines.filter(x=>/^Menu advisory:\s*/i.test(x)).map(x=>x.replace(/^Menu advisory:\s*/i,''));
 const unassigned=lines.filter(x=>/^Unassigned text:\s*/i.test(x)).map(x=>x.replace(/^Unassigned text:\s*/i,''));
 const uncertain=readLabel([...general,...unassigned].join('\n'),checked,[]).map(m=>({...m,type:'possible',detail:'Menu-wide or unassigned text mentions this allergen; confirm with the kitchen.',evidence:(m.evidence||[]).map(e=>({...e,type:'possible',source:'Menu advisory / unassigned text'}))}));
 const dishText=lines.filter(x=>! /^(?:Menu advisory|Unassigned text):\s*/i.test(x)).join('\n');
 const items=investigateMenu(dishText,checked,[]).map(row=>{
  const direct=readLabel(row.item,checked,[]).filter(m=>m.type==='match');
  const state=!checked.length?'noProfile':direct.length?'listed':row.matches.length||uncertain.length?'possible':'unconfirmed';
  const matches=[...direct.map(m=>({...m,detail:'Term listed in menu text; actual recipe unverified.',evidence:(m.evidence||[]).map(e=>({...e,source:'Menu description'}))})),...row.matches.filter(m=>!direct.some(d=>d.allergen===m.allergen)),...uncertain.filter(m=>!direct.some(d=>d.allergen===m.allergen)&&!row.matches.some(d=>d.allergen===m.allergen))];
  const names=[...new Set(matches.map(m=>m.allergen))];
  const qs=[...row.questions,...(names.length?['Can the chef confirm whether this dish or any sauce contains '+names.join(', ')+'?']:[]),...BASE_QUESTIONS];
  return {...row,matches,state,listed:direct.map(x=>x.allergen),questions:[...new Set(qs)]};
 });
 const counts={listed:0,possible:0,unconfirmed:0,noProfile:0};
 for(const item of items)counts[item.state]++;
 return {items,counts,checked,advisories:general,unassigned,truncated:String(raw||'').length>MAX_MENU_CHARS||String(raw||'').split(/\n+/).filter(x=>x.trim()).length>MAX_MENU_LINES};
}
// Read only structured schema.org MenuItem data, never execute external code or
// treat generic site navigation as menu ingredients.
export function structuredMenuItems(value){
 const out=[],seen=new Set();
 function visit(v,depth=0){
  if(depth>20||!v||typeof v!=='object'||out.length>=MAX_MENU_LINES)return;
  if(Array.isArray(v)){for(const child of v)visit(child,depth+1);return}
  const types=Array.isArray(v['@type'])?v['@type']:[v['@type']];
  if(types.some(t=>typeof t==='string'&&/(?:^|\/)MenuItem$/.test(t))&&typeof v.name==='string'){
   const name=v.name.trim().replace(/\s+/g,' ').slice(0,120),description=typeof v.description==='string'?v.description.trim().replace(/\s+/g,' ').slice(0,260):'';
   const line=name+(description?' — '+description:'');
   if(name&&!seen.has(line)){seen.add(line);out.push(line);}
  }
  for(const k of ['@graph','hasMenu','hasMenuSection','hasMenuItem','menu','mainEntity','itemListElement','item'])visit(v[k],depth+1);
 }
 visit(value);
 return out;
}
export async function importPublicMenu(input,{fetcher=fetch,parseHTML=html=>new DOMParser().parseFromString(html,'text/html')}={}){
 const url=publicMenuURL(input);if(!url)throw Error('Paste the official menu URL first.');
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
 try{
  const response=await fetcher(url,{method:'GET',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',mode:'cors',signal:controller.signal});
  if(!response.ok)throw Error('The restaurant site did not return a menu.');
  const ct=response.headers.get('content-type')||'';
  if(!/^(text\/html|application\/(?:ld\+json|json)|text\/plain)(?:;|$)/i.test(ct))throw Error('This source is not structured menu text. Copy its dishes or photograph the menu.');
  if(Number(response.headers.get('content-length'))>600000)throw Error('Menu page exceeds the import limit.');
  if(!response.body?.getReader)throw Error('This browser cannot stream the menu source.');
  const reader=response.body.getReader(),decoder=new TextDecoder();let bytes=0,body='';
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>600000){await reader.cancel();throw Error('Menu page exceeds the import limit.');}body+=decoder.decode(value,{stream:true});}
  body+=decoder.decode();
  let lines=[];
  if(/^text\/plain/i.test(ct))lines=body.split(/\n+/).map(x=>x.trim()).filter(Boolean).slice(0,MAX_MENU_LINES);
  else if(/json/i.test(ct))lines=structuredMenuItems(JSON.parse(body));
  else{const doc=parseHTML(body);for(const script of doc.querySelectorAll('script[type="application/ld+json"]')){try{lines.push(...structuredMenuItems(JSON.parse(script.textContent)))}catch{}}}
  lines=[...new Set(lines)].slice(0,MAX_MENU_LINES);
  if(!lines.length)throw Error('No structured menu items were found. Open the menu and paste the actual dish descriptions.');
  return {url,text:lines.join('\n').slice(0,MAX_MENU_CHARS)};
 }finally{clearTimeout(timer)}
}

// Grounding links are issued by Bedrock, rather than invented by the model.
// Keep exact public citation URLs (including menu query parameters).
export function citationURL(input){
 if(typeof input!=='string'||input.length>1000)return '';
 try{publicMenuURL(input);return new URL(input).href}catch{return ''}
}
export function normalizeLookup(out,now=Math.floor(Date.now()/1000)){
 if(!out?.found)return null;
 if(!Array.isArray(out.sources)||!Array.isArray(out.items)||!['location','chain-wide'].includes(out.scope))return null;
 const sources=[...new Set(out.sources.slice(0,8).map(citationURL).filter(Boolean))];
 const clean=(v,n)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,n):'';
 const restaurant=clean(out.restaurant,100),location=clean(out.location,140);
 const lines=[...new Set(out.items.slice(0,12).map(i=>{const name=clean(i?.name,100),d=clean(i?.description,220);return name?name+(d?' — '+d:''):''}).filter(Boolean))];
 if(!restaurant||!location||!sources.length||!lines.length)return null;
 const hasFreshness=out.retrievedAt!==undefined||out.expiresAt!==undefined||out.cacheStatus!==undefined;
 if(hasFreshness&&(!Number.isInteger(out.retrievedAt)||!Number.isInteger(out.expiresAt)||!['hit','miss'].includes(out.cacheStatus)||out.retrievedAt>now+120||out.expiresAt<=now||out.expiresAt-out.retrievedAt>21600||out.expiresAt<=out.retrievedAt))return null;
 return {restaurant,location,scope:out.scope,sources,text:lines.join('\n'),count:lines.length,...(hasFreshness?{cacheStatus:out.cacheStatus,retrievedAt:out.retrievedAt,expiresAt:out.expiresAt}:{})};
}
