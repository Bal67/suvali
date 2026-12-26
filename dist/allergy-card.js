// Presentation and sharing only. Evidence and the stored allergy profile are never modified.
const translations={
 en:{title:"Food allergy card",intro:"I need to avoid these ingredients.",check:"Please ask the kitchen",ingredients:"Do any of these ingredients appear in the dish, sauces or garnishes?",equipment:"Are utensils, cooking equipment or preparation surfaces shared?",thanks:"Thank you for helping me check.",empty:"No allergens selected",emptyHelp:"Add the ingredients you need to avoid before sharing this card.",name:"Name",language:"English",untranslated:"Original wording",review:"",terms:{},examples:{"Tree nuts":"e.g. almonds, pecans, walnuts","Crustacean shellfish":"e.g. shrimp, crab, lobster"}},
 pt:{title:"Cartão de alergias alimentares",intro:"Preciso evitar os seguintes ingredientes.",check:"Por favor, confirme com a cozinha",ingredients:"Este prato, incluindo molhos e guarnições, contém algum desses ingredientes?",equipment:"São utilizados utensílios, equipamentos ou superfícies de preparo compartilhados?",thanks:"Agradeço a ajuda.",empty:"Nenhum alergênico selecionado",emptyHelp:"Adicione os ingredientes que precisa evitar antes de compartilhar este cartão.",name:"Nome",language:"Português (Brasil)",untranslated:"Texto original",review:"Tradução não revisada por profissionais. Confirme o texto com uma pessoa fluente.",terms:{"Milk":"leite","Egg":"ovo","Peanut":"amendoim","Tree nuts":"castanhas e nozes (frutos de casca rija)","Crustacean shellfish":"crustáceos","Fish":"peixe","Wheat":"trigo","Soy":"soja","Sesame":"gergelim"},examples:{"Tree nuts":"ex.: amêndoas, pecãs, nozes","Crustacean shellfish":"ex.: camarão, caranguejo, lagosta"}},
 es:{title:"Tarjeta de alergias alimentarias",intro:"Necesito evitar los siguientes ingredientes.",check:"Por favor, confirme con la cocina",ingredients:"¿Este plato, incluidas las salsas y guarniciones, contiene alguno de estos ingredientes?",equipment:"¿Se comparten los utensilios, los equipos o las superficies de preparación?",thanks:"Gracias por ayudarme a verificar.",empty:"Ningún alérgeno seleccionado",emptyHelp:"Añade los ingredientes que necesitas evitar antes de compartir esta tarjeta.",name:"Nombre",language:"Español",untranslated:"Texto original",review:"Traducción sin revisión profesional. Confirme el texto con una persona que domine el idioma.",terms:{"Milk":"leche","Egg":"huevo","Peanut":"cacahuate (maní)","Tree nuts":"frutos de cáscara (nueces)","Crustacean shellfish":"crustáceos","Fish":"pescado","Wheat":"trigo","Soy":"soja","Sesame":"sésamo"},examples:{"Tree nuts":"p. ej., almendras, pacanas, nueces","Crustacean shellfish":"p. ej., camarones, cangrejos, langostas"}}
};
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function allergyCardData(profile={},language="en",profileName=""){
 const lang=Object.hasOwn(translations,language)?language:"en",tr=translations[lang];
 const rows=[...(profile.selected||[]).map(name=>({name,custom:false})),...(profile.custom||[]).map(name=>({name,custom:true}))].map(({name,custom})=>{
   name=String(name);const translated=!custom&&Object.hasOwn(tr.terms,name);
   return {label:translated?tr.terms[name]:name,example:!custom&&Object.hasOwn(tr.examples,name)?tr.examples[name]:"",original:lang!=="en"&&!translated};
 });
 return {lang,tr,rows,profileName:String(profileName||"")};
}
export function allergyCardText({tr,rows,profileName}){
 if(!rows.length)return "";
 return [tr.title,...(profileName?[tr.name+": "+profileName]:[]),tr.intro,...rows.map(r=>"- "+r.label+(r.example?" ("+r.example+")":"")+(r.original?" ["+tr.untranslated+"]":"")),"",tr.check,tr.ingredients,tr.equipment,"",tr.thanks,...(tr.review?["",tr.review]:[])].join("\n");
}
export function allergyCardHTML({lang,tr,rows,profileName},options={}){
 const empty=!rows.length;
 return `<article class="passport-card${rows.length>8?" passport-card-many":""}" lang="${esc(lang)}" aria-label="${esc(tr.title)}">
 <header class="passport-top"><div class="passport-top-copy"><span class="passport-logo">AllerWise<span>.</span></span><h2>${esc(tr.title)}</h2>${profileName?`<span class="passport-name">${esc(tr.name)}: <strong>${esc(profileName)}</strong></span>`:""}</div><span class="passport-illustration" aria-hidden="true"><span class="passport-plate"><span class="passport-heart">♥</span></span><span class="passport-fork"></span><span class="passport-knife"></span></span></header>
 <div class="passport-body">
 ${empty?`<div class="passport-empty"><strong>${esc(tr.empty)}</strong><p>${esc(tr.emptyHelp)}</p>${options.edit===false?"":'<button class="secondary" data-page="profile">Set up allergies</button>'}</div>`:`<section class="passport-avoid"><h3>${esc(tr.intro)}</h3><ul class="passport-allergens">${rows.map(r=>`<li class="passport-allergen"><span class="passport-alert" aria-hidden="true">!</span><div><strong>${esc(r.label)}</strong>${r.example?`<small>${esc(r.example)}</small>`:""}${r.original?`<small class="passport-original">${esc(tr.untranslated)}</small>`:""}</div></li>`).join("")}</ul></section>
 <section class="passport-check"><h3><span aria-hidden="true" class="icon icon-menu"></span>${esc(tr.check)}</h3><ul><li>${esc(tr.ingredients)}</li><li>${esc(tr.equipment)}</li></ul></section>
 <div class="passport-end"><p>${esc(tr.thanks)}</p><span class="passport-love" aria-hidden="true">♥</span></div>`}${tr.review?`<p class="passport-translation-review">${esc(tr.review)}</p>`:""}
 </div></article>`;
}
