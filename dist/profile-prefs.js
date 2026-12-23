// Per-person preferences. No photo or additional identifying data is required.
export const AVATAR_THEMES=Object.freeze({peach:'Peach',lavender:'Lavender',plum:'Plum',rose:'Rose',sage:'Sage',sand:'Sand'});
export const RELATIONSHIPS=Object.freeze({family:'Family member',child:'Child',partner:'Partner',parent:'Parent',sibling:'Sibling',friend:'Friend',other:'Other'});
export const CARD_LANGUAGES=Object.freeze({en:'English',pt:'Português (Brasil)',es:'Español'});
const allowed=(obj,key,fallback)=>Object.hasOwn(obj,key)?key:fallback;
export const avatarTheme=row=>allowed(AVATAR_THEMES,row?.avatar_theme,'peach');
export const cardLanguage=row=>allowed(CARD_LANGUAGES,row?.card_language,'en');
export const relationship=row=>row?.is_self?'Personal profile':RELATIONSHIPS[allowed(RELATIONSHIPS,row?.relationship,'family')];
export function initials(name){return Array.from(String(name??'').trim().split(/\s+/).slice(0,2).map(n=>Array.from(n)[0]||'').join('').toUpperCase()).slice(0,2).join('')||'?'}
export function preferencesOf(input={}){return {avatar_theme:allowed(AVATAR_THEMES,input.avatar_theme,'peach'),relationship:allowed(RELATIONSHIPS,input.relationship,'family'),card_language:allowed(CARD_LANGUAGES,input.card_language,'en')}}
