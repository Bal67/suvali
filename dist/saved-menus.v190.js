// Saved menu snapshots contain public/supplied menu text only, never profiles,
// match outcomes, photos, location coordinates or account identifiers.
import {publicMenuURL} from './dining.v190.js';
export const SAVED_MENU_KEY='allerlens-saved-menus';
export const SAVED_MENU_LIMIT=20;
const str=(value,limit)=>typeof value==='string'?value.trim().slice(0,limit):'';
const cleanURL=value=>{try{return publicMenuURL(value)}catch{return ''}};
export function normalizeSavedMenus(value){
 if(!Array.isArray(value))return [];
 return value.slice(0,SAVED_MENU_LIMIT).flatMap(r=>{
  if(!r||!str(r.id,100)||!str(r.text,12000)||!Number.isFinite(Date.parse(r.capturedAt)))return [];
  return [{id:str(r.id,100),title:str(r.title,220)||'Menu',text:str(r.text,12000),source:str(r.source,600)||'Saved menu text',sourceUrl:cleanURL(r.sourceUrl),capturedAt:new Date(r.capturedAt).toISOString()}];
 });
}
export function saveMenuSnapshot(existing,result,now=new Date()){
 if(result?.kind!=='Menu'||result.demo||!str(result.text,12000))throw Error('Only actual menu text can be saved.');
 const title=str(result.title,220)||'Menu', text=str(result.text,12000);
 const rows=normalizeSavedMenus(existing);
 const previous=rows.find(r=>r.title===title&&r.text===text);
 const date=previous?.capturedAt||new Date(result.timestamp||now).toISOString();
 const item={id:previous?.id||String(now.getTime())+'-'+Math.random().toString(36).slice(2,10),title,text,source:str(result.source,600)||'Supplied menu',sourceUrl:cleanURL(result.sourceUrl||result.sourceRefs?.[0]?.url),capturedAt:date};
 return [item,...rows.filter(r=>r.id!==item.id)].slice(0,SAVED_MENU_LIMIT);
}
