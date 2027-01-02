// The local phrase pack covers the AWS text language list, including regional variants.
export const locales = {
 "af": [
  "Afrikaans",
  "Afrikaans"
 ],
 "sq": [
  "Albanian",
  "Shqip"
 ],
 "am": [
  "Amharic",
  "አማርኛ"
 ],
 "ar": [
  "Arabic",
  "العربية"
 ],
 "hy": [
  "Armenian",
  "Հայերեն"
 ],
 "az": [
  "Azerbaijani",
  "azərbaycan"
 ],
 "bn": [
  "Bengali",
  "বাংলা"
 ],
 "bs": [
  "Bosnian",
  "bosanski"
 ],
 "bg": [
  "Bulgarian",
  "български"
 ],
 "ca": [
  "Catalan",
  "català"
 ],
 "zh": [
  "Chinese (Simplified)",
  "简体中文"
 ],
 "zh-TW": [
  "Chinese (Traditional)",
  "繁體中文"
 ],
 "hr": [
  "Croatian",
  "hrvatski"
 ],
 "cs": [
  "Czech",
  "čeština"
 ],
 "da": [
  "Danish",
  "dansk"
 ],
 "fa-AF": [
  "Dari",
  "دری"
 ],
 "nl": [
  "Dutch",
  "Nederlands"
 ],
 "en": [
  "English",
  "English"
 ],
 "et": [
  "Estonian",
  "eesti"
 ],
 "fa": [
  "Farsi (Persian)",
  "فارسی"
 ],
 "tl": [
  "Filipino, Tagalog",
  "Filipino"
 ],
 "fi": [
  "Finnish",
  "suomi"
 ],
 "fr": [
  "French",
  "Français"
 ],
 "fr-CA": [
  "French (Canada)",
  "Français (Canada)"
 ],
 "ka": [
  "Georgian",
  "ქართული"
 ],
 "de": [
  "German",
  "Deutsch"
 ],
 "el": [
  "Greek",
  "Ελληνικά"
 ],
 "gu": [
  "Gujarati",
  "ગુજરાતી"
 ],
 "ht": [
  "Haitian Creole",
  "Kreyòl ayisyen"
 ],
 "ha": [
  "Hausa",
  "Hausa"
 ],
 "he": [
  "Hebrew",
  "עברית"
 ],
 "hi": [
  "Hindi",
  "हिन्दी"
 ],
 "hu": [
  "Hungarian",
  "magyar"
 ],
 "is": [
  "Icelandic",
  "Íslenska"
 ],
 "id": [
  "Indonesian",
  "Bahasa Indonesia"
 ],
 "ga": [
  "Irish",
  "Gaeilge"
 ],
 "it": [
  "Italian",
  "italiano"
 ],
 "ja": [
  "Japanese",
  "日本語"
 ],
 "kn": [
  "Kannada",
  "ಕನ್ನಡ"
 ],
 "kk": [
  "Kazakh",
  "қазақ тілі"
 ],
 "ko": [
  "Korean",
  "한국어"
 ],
 "lv": [
  "Latvian",
  "latviešu"
 ],
 "lt": [
  "Lithuanian",
  "lietuvių"
 ],
 "mk": [
  "Macedonian",
  "Македонски"
 ],
 "ms": [
  "Malay",
  "Melayu"
 ],
 "ml": [
  "Malayalam",
  "മലയാളം"
 ],
 "mt": [
  "Maltese",
  "Malti"
 ],
 "mr": [
  "Marathi",
  "मराठी"
 ],
 "mn": [
  "Mongolian",
  "Монгол"
 ],
 "no": [
  "Norwegian (Bokmål)",
  "Norsk bokmål"
 ],
 "ps": [
  "Pashto",
  "پښتو"
 ],
 "pl": [
  "Polish",
  "polski"
 ],
 "pt": [
  "Portuguese (Brazil)",
  "Português (Brasil)"
 ],
 "pt-PT": [
  "Portuguese (Portugal)",
  "Português (Portugal)"
 ],
 "pa": [
  "Punjabi",
  "ਪੰਜਾਬੀ"
 ],
 "ro": [
  "Romanian",
  "română"
 ],
 "ru": [
  "Russian",
  "русский"
 ],
 "sr": [
  "Serbian",
  "српски"
 ],
 "si": [
  "Sinhala",
  "සිංහල"
 ],
 "sk": [
  "Slovak",
  "slovenčina"
 ],
 "sl": [
  "Slovenian",
  "slovenščina"
 ],
 "so": [
  "Somali",
  "Soomaali"
 ],
 "es": [
  "Spanish",
  "Español"
 ],
 "es-MX": [
  "Spanish (Mexico)",
  "Español (México)"
 ],
 "sw": [
  "Swahili",
  "Kiswahili"
 ],
 "sv": [
  "Swedish",
  "svenska"
 ],
 "ta": [
  "Tamil",
  "தமிழ்"
 ],
 "te": [
  "Telugu",
  "తెలుగు"
 ],
 "th": [
  "Thai",
  "ไทย"
 ],
 "tr": [
  "Turkish",
  "Türkçe"
 ],
 "uk": [
  "Ukrainian",
  "українська"
 ],
 "ur": [
  "Urdu",
  "اردو"
 ],
 "uz": [
  "Uzbek",
  "o‘zbek"
 ],
 "vi": [
  "Vietnamese",
  "Tiếng Việt"
 ],
 "cy": [
  "Welsh",
  "Cymraeg"
 ]
};
export const labels = Object.freeze(Object.fromEntries(Object.entries(locales).map(([code,[en,local]])=>[code,en===local?en:local+' · '+en])));
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
export function matches(code,query){
 return normalize(code+' '+locales[code].join(' ')).includes(normalize(query));
}
const key=id=>'allerwise.card.locale.'+(id||'guest');
export function localLanguage(row){
 try {
  const lang=localStorage.getItem(key(row?.id));
  if(Object.hasOwn(locales,lang))return lang;
 }catch{}
 return Object.hasOwn(locales,row?.card_language)?row.card_language:'en';
}
export function chooseLanguage(row,lang){
 if(!Object.hasOwn(locales,lang))return;
 try{localStorage.setItem(key(row?.id),lang)}catch{}
}
export function bindLanguages(row){
 const select=document.querySelector('#language'),dialog=document.querySelector('#find-language');
 if(!select||!dialog)return;
 const search=dialog.querySelector('input'),list=dialog.querySelector('.language-list');
 const buttons=Array.from(list.querySelectorAll('button'));
 function filter(){
  let count=0;
  for(const button of buttons){
   button.hidden=!matches(button.value,search.value);
   button.setAttribute('aria-pressed',String(button.value===select.value));
   if(!button.hidden)count++;
  }
  dialog.querySelector('[role=status]').textContent=count?'':'No matches. Try the English name or language code.';
 }
 document.querySelector('#search-languages').onclick=()=>{
  search.value='';filter();dialog.showModal();list.scrollTop=0;search.focus();
 };
 dialog.querySelector('.other-language').onclick=()=>{
  select.value='und';dialog.close();select.dispatchEvent(new Event('change',{bubbles:true}));select.focus();
 };
 dialog.querySelector('.close-language').onclick=()=>dialog.close();
 search.oninput=filter;
 list.onclick=e=>{
  const hit=e.target.closest('button');
  if(!hit)return;
  select.value=hit.value;dialog.close();
  select.dispatchEvent(new Event('change',{bubbles:true}));select.focus();
 };
 select.addEventListener('change',()=>chooseLanguage(row,select.value));
}
