import {EXTRA_DISHES} from "./recipe-catalog.js";
// Deliberately conservative rule-based prototype. Incomplete dictionary, not a safety clearance.
export const ALLERGENS = {
 "Milk": ["milk","casein","caseinate","whey","buttermilk","milk powder","cheese","cream","butter","yogurt","ghee","lactalbumin","lactoglobulin","milk solids","skim milk","leite","queijo","manteiga","leche","queso","lait","fromage","beurre","latte","lattosio","siero di latte","milch","milchpulver","magermilchpulver","molke","molkenpulver","kasein","käse","sahne"],
 "Egg": ["egg","eggs","egg white","egg yolk","albumen","mayonnaise","meringue","ovo","ovos","maionese","huevo","huevos","oeuf","oeufs","uovo","uova","albume","tuorlo","eier","ei","eiklar","eigelb"],
 "Peanut": ["peanut","peanuts","groundnut","groundnuts","arachis","amendoim","cacahuate","cacahuetes","mani","arachide","arachidi","erdnuss","erdnüsse","erdnüssen","erdnussöl","erdnussmehl"],
 "Tree nuts": ["tree nut","tree nuts","almond","almonds","cashew","cashews","walnut","walnuts","pecan","pecans","pistachio","pistachios","hazelnut","hazelnuts","macadamia","brazil nut","brazil nuts","pine nut","pine nuts","pignoli","castanha de caju","noz","nozes","amendoa","amendoas","almendra","almendras","nuez","nueces","noix","amande","nocciola","nocciole","mandorla","mandorle","noci","pistacchi","anacardi","frutta a guscio","haselnuss","haselnüsse","haselnüssen","haselnussmasse","haselnusspaste","mandeln","walnüsse","schalenfrüchte","pistazien","cashewkerne"],
 "Crustacean shellfish": ["crustacean","crustaceans","shellfish","shrimp","shrimps","prawn","prawns","crab","lobster","crayfish","crawfish","camarao","caranguejo","lagosta","camaron","camarones","cangrejo","langosta","crevette","crabe","homard","crostacei","gamberi","gamberetti","granchio","krebstiere","garnelen","krabben","hummer"],
 "Fish": ["fish","anchovy","anchovies","salmon","tuna","cod","tilapia","sardine","sardines","fish sauce","peixe","atum","salmao","pescado","atun","poisson","saumon","pesce","acciughe","salmone","tonno","fisch","sardellen","lachs","thunfisch"],
 "Wheat": ["wheat","wheat flour","semolina","durum","spelt","farina","trigo","farinha de trigo","harina de trigo","ble","farine de ble","grano","frumento","farina di frumento","weizen","weizenmehl","dinkel","hartweizen"],
 "Soy": ["soy","soya","soybean","soybeans","soyabean","soyabeans","tofu","tempeh","miso","edamame","soy sauce","soja","soya","soja sauce","soia","lecitina di soia","sojabohnen","sojalecithin","sojalecithine","sojabohnenöl","sojamehl","sojaöl"],
 "Sesame": ["sesame","tahini","benne","gingelly","sesame seed","gergelim","sesamo","ajonjoli","sesame","sesamo","sesam","sesamsamen","sesamöl"],
 "Mollusks": ["mollusk","mollusks","mollusc","molluscs","clam","clams","oyster","oysters","mussel","mussels","scallop","scallops","squid","octopus","calamari","molluschi","cozze","vongole","weich tiere","weichtiere","muscheln","austern","tintenfisch"],
 "Mustard": ["mustard","mustard seed","mostarda","mostaza","moutarde","senape","senf","senfsamen"],
 "Celery": ["celery","celeriac","celery seed","aipo","apio","celeri","sedano","sellerie"],
 "Lupin": ["lupin","lupine","lupini","tremoço","lupini","lupinen","lupinenmehl"],
 "Gluten-containing grains": ["gluten","wheat","wheat flour","barley","rye","spelt","triticale","semolina","durum","malt","malt extract","trigo","cevada","centeio","cebada","centeno","orge","seigle","gerste","roggen"],
 "Sulfites": ["sulfite","sulfites","sulphite","sulphites","sulfur dioxide","sulphur dioxide","sodium metabisulfite","potassium metabisulfite","solfiti","anidride solforosa","sulfite","schwefeldioxid"]
};
export const MAJOR=Object.keys(ALLERGENS).slice(0,9);
export const ADDITIONAL=Object.keys(ALLERGENS).slice(9);
export const DISHES = [
 {name:"Acarajé",aliases:["acaraje"],region:"Brazil · Bahia",ingredients:"Black-eyed peas, onion, palm oil; fillings may include vatapá and dried shrimp.",possibles:["shrimp","peanuts","cashews","wheat","fish"],questions:["Does the batter or filling contain shrimp or other seafood?","What ingredients are in the vatapá?","Are the fryer and utensils shared with seafood or other allergens?"],source:""},
 {name:"Pad Thai",aliases:["pad thai","phad thai"],region:"Thailand",ingredients:"Rice noodles, tamarind, egg, fish sauce, tofu, peanuts; some recipes include shrimp.",possibles:["egg","fish sauce","tofu","peanuts","shrimp"],questions:["Does the sauce contain fish, soy or shellfish?","Are peanuts or peanut products used as toppings or in the sauce?","Are the wok and utensils shared with other dishes?"]},
 {name:"Hummus",aliases:["hummus","houmous"],region:"Middle East",ingredients:"Chickpeas, tahini (sesame paste), lemon, garlic, olive oil.",possibles:["tahini"],questions:["Does this hummus contain tahini or sesame oil?","Is the blender shared with other ingredients?"]},
 {name:"Pesto pasta",aliases:["pesto pasta","pasta pesto","pesto"],region:"Italy",ingredients:"Pasta, basil, olive oil, cheese; pesto may contain pine nuts or other nuts.",possibles:["wheat","cheese","pine nuts","cashews","walnuts","almonds"],questions:["What type of nuts, if any, are in the pesto?","Does the pasta or sauce contain wheat, egg or dairy?"]},
 {name:"Chicken satay",aliases:["chicken satay","satay"],region:"Southeast Asia",ingredients:"Chicken skewers, spices and marinade; sometimes served with peanut sauce.",possibles:["peanuts","soy sauce","fish sauce","sesame"],questions:["What is in the marinade and dipping sauce?","Is peanut sauce served with this dish?"]},
 {name:"Baklava",aliases:["baklava"],region:"Middle East · Eastern Mediterranean",ingredients:"Layered pastry, nuts, butter or oil, honey or syrup.",possibles:["wheat","walnuts","pistachios","butter"],questions:["Which nuts are in the pastry?","Does the pastry contain dairy or other allergens?"]},
 {name:"Caesar salad",aliases:["caesar salad","caesar"],region:"Mexico · international",ingredients:"Romaine, croutons, Parmesan; dressing often includes egg and anchovy.",possibles:["wheat","cheese","egg","anchovy"],questions:["Does the dressing contain anchovy, egg or cheese?","Are the croutons or preparation surfaces shared?"]},
 {"name": "Pizza", "aliases": ["pizza"], "region": "Italy · international", "ingredients": "Dough, tomato sauce and often cheese; toppings and dough vary.", "possibles": ["wheat", "cheese", "soy", "egg"], "questions": ["Does the dough contain wheat, milk or egg?", "Is the pizza made on shared surfaces?"]},
 {"name": "Ramen", "aliases": ["ramen"], "region": "Japan", "ingredients": "Noodles, broth, seasonings and toppings; recipes may use egg, soy, fish or shellfish.", "possibles": ["wheat", "egg", "soy sauce", "fish", "shrimp", "sesame"], "questions": ["What is in the broth, tare and toppings?", "Are noodles cooked in shared water?"]},
 {"name": "Sushi", "aliases": ["sushi"], "region": "Japan", "ingredients": "Rice, seaweed, fish or vegetables; sauces and toppings vary.", "possibles": ["fish", "shrimp", "crab", "soy sauce", "sesame", "egg"], "questions": ["Which fish or shellfish are used?", "Does the sauce or topping contain soy, sesame or egg?"]},
 {"name": "Spaghetti carbonara", "aliases": ["spaghetti carbonara", "carbonara"], "region": "Italy", "ingredients": "Pasta, egg, cured meat and cheese are common in traditional versions.", "possibles": ["wheat", "egg", "cheese"], "questions": ["Does the pasta contain egg or wheat?", "Does the sauce contain dairy?"]},
 {"name": "Macarons", "aliases": ["macarons", "macaron"], "region": "France", "ingredients": "Macaron shells often contain almond flour and egg whites; fillings vary.", "possibles": ["almond", "egg", "butter", "milk"], "questions": ["What nuts are used in the shell or filling?", "Is dairy present in the filling?"]},
 {"name": "Tiramisu", "aliases": ["tiramisu"], "region": "Italy", "ingredients": "Ladyfinger biscuits, coffee, mascarpone and egg are typical; recipes vary.", "possibles": ["wheat", "egg", "milk"], "questions": ["Does the dessert contain dairy, wheat or egg?"]},
 {"name": "Falafel", "aliases": ["falafel"], "region": "Middle East", "ingredients": "Ground chickpeas or fava beans, seasonings; may be served with tahini and bread.", "possibles": ["tahini", "wheat", "sesame"], "questions": ["Is tahini added or served alongside?", "Is the fryer shared?"]},
 {"name": "Spring rolls", "aliases": ["spring rolls", "spring roll"], "region": "Asia · variations", "ingredients": "Wrapper, vegetables, sauces and sometimes meat or seafood.", "possibles": ["wheat", "shrimp", "egg", "soy sauce", "sesame", "peanut"], "questions": ["Which wrapper, fillings and sauces are used?", "Is the fryer shared?"]},
 {"name": "Fried rice", "aliases": ["fried rice"], "region": "East & Southeast Asia", "ingredients": "Rice, vegetables, seasonings, often egg; protein and sauces vary.", "possibles": ["egg", "soy sauce", "shrimp", "fish sauce", "sesame"], "questions": ["What is in the seasoning and protein?", "Is the wok shared with seafood?"]},
 {"name": "Pancakes", "aliases": ["pancakes", "pancake"], "region": "International", "ingredients": "Flour, milk and eggs are common in conventional recipes; substitutions vary.", "possibles": ["wheat", "milk", "egg", "butter"], "questions": ["What is in the batter and toppings?"]},
 {"name": "Cheesecake", "aliases": ["cheesecake"], "region": "International", "ingredients": "Often dairy cheese, eggs and a biscuit crust; toppings and substitutions vary.", "possibles": ["milk", "cheese", "egg", "wheat", "tree nuts"], "questions": ["What is in the crust and filling?", "Are nuts used in a topping or crust?"]},
 {"name": "Fish and chips", "aliases": ["fish and chips"], "region": "United Kingdom", "ingredients": "Fish, batter and potatoes; batter and fry oil vary.", "possibles": ["fish", "wheat", "egg", "milk"], "questions": ["Which fish and batter are used?", "Is the fryer shared with shellfish?"]},
 {"name": "Dumplings", "aliases": ["dumplings"], "region": "Asia · variations", "ingredients": "Wrappers and fillings vary; sauces may contain soy or sesame.", "possibles": ["wheat", "egg", "shrimp", "soy sauce", "sesame"], "questions": ["What ingredients are in the wrapper, filling and sauce?"]},
 {"name": "French toast", "aliases": ["french toast"], "region": "International", "ingredients": "Bread dipped in egg mixture, often cooked with milk and butter.", "possibles": ["wheat", "egg", "milk", "butter"], "questions": ["What bread, liquid and fat are used?"]},
 {"name": "Ice cream", "aliases": ["ice cream"], "region": "International", "ingredients": "Many traditional ice creams contain milk; ingredients, flavors and toppings vary.", "possibles": ["milk", "egg", "tree nuts", "peanuts", "soy"], "questions": ["What is the base and flavoring?", "Are scoops shared across flavors?"]},
 {"name": "Clam chowder", "aliases": ["clam chowder"], "region": "United States", "ingredients": "Clam-based soup; New England-style varieties often contain dairy and flour.", "possibles": ["milk", "wheat", "clams", "fish"], "questions": ["What seafood and stock are used?", "Is dairy or wheat present?"]},
 {"name": "Hamburger", "aliases": ["hamburger", "cheeseburger"], "region": "International", "ingredients": "Bun, patty, sauces and toppings; exact ingredients differ.", "possibles": ["wheat", "sesame", "egg", "milk", "soy"], "questions": ["What is in the bun, patty and sauces?", "Are grill surfaces shared?"]},
 {"name": "Omelette", "aliases": ["omelette", "omelet"], "region": "International", "ingredients": "Eggs, cooking fat and optional fillings such as cheese.", "possibles": ["egg", "milk", "butter", "cheese"], "questions": ["What cooking fat and fillings are used?"]},
 {"name": "Miso soup", "aliases": ["miso soup"], "region": "Japan", "ingredients": "Miso paste and broth; many stocks use fish, others do not.", "possibles": ["soy", "fish", "wheat"], "questions": ["Is this broth fish-based?", "Does the miso contain wheat or soy?"]},
 {"name": "Waffles", "aliases": ["waffles", "waffle"], "region": "International", "ingredients": "Flour, eggs and milk are common in conventional batter; toppings vary.", "possibles": ["wheat", "egg", "milk", "butter"], "questions": ["What is in the batter and toppings?"]}
,...EXTRA_DISHES
];
export const DEMO_LABEL="Wheat flour, sugar, vegetable oil, cocoa, whey powder (milk), soy lecithin. Contains: wheat, milk, soy. May contain peanuts, tree nuts.";
const norm = str => String(str||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
const escReg = str => str.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function includesTerm(text, term) {const t=norm(term);return t && new RegExp("(^| )"+escReg(t)+"( |$)").test(norm(text));}
// A term match is evidence in a source, not a claim about allergen protein or safety.
const advisory = /\b(?:may (?:also )?contain|may (?:also )?include|possibly contains?|manufactured (?:in|on)|processed (?:in|on)|made (?:in|on)|produced (?:in|on)|shared equipment|shared facility|shared production line|packed (?:in|on)|pode conter|puede contener|peut contenir|kann(?: auch)?(?=\s+[^.!?\n]{0,200}\benthalten\b)|kann spuren von|pu[òo] contenere)\b/i;
const marker = /\b(?:may (?:also )?contain|may (?:also )?include|possibly contains?|manufactured (?:in|on)|processed (?:in|on)|made (?:in|on)|produced (?:in|on)|shared equipment|shared facility|shared production line|packed (?:in|on)|pode conter|puede contener|peut contenir|kann(?: auch)?(?=\s+[^.!?\n]{0,200}\benthalten\b)|kann spuren von|pu[òo] contenere|contains(?=\s*:)|ingredients(?=\s*:)|contém(?=\s*:)|contiene(?=\s*:)|contient(?=\s*:))\b/gi;
function segments(raw) {
  // Split at explicit headings/advisories even on a single line, keep advisory commas together.
  const text=String(raw||"").replace(/([.!?\n]+)\s*/g,"$1\n").replace(marker,(m,offset,whole)=>offset>0&&!/^(?:may|possibly|pode|puede|peut)\s*$/i.test(whole.slice(Math.max(0,offset-12),offset).trim())?"\n"+m:m);
  return text.split(/\n+/).map(t=>t.trim()).filter(Boolean);
}
function classifyTerm(clause,term,allergen) {
 const t=norm(term),n=norm(clause);
 if(advisory.test(clause))return "possible";
 if(allergen==="Crustacean shellfish"&&t==="shellfish")return "possible";
 // Scope negation and ambiguous substitutes to the mention rather than the whole label.
 const regex=new RegExp("(^| )"+escReg(t)+"(?= |$)","g"); let match, direct=false;
 while((match=regex.exec(n))) {
   const i=match.index+match[1].length, before=n.slice(0,i).trim(), after=n.slice(i+t.length).trim();
   const negated=/(?:^| )(?:no|without|free from|does not contain|doesn t contain|sem|sin|sans|senza|ohne)$/.test(before)||/^(?:free|less)(?: |$)/.test(after);
   const ambiguous=allergen==="Milk"&&((["milk","butter","cream","cheese","yogurt"].includes(t)&&/(?:^| )(?:cocoa|peanut|almond|cashew|coconut|oat|soy|rice|plant based|vegan|non dairy|dairy free)$/.test(before))||(t==="cream"&&after.startsWith("of tartar"))||(["manteiga","beurre"].includes(t)&&/^de (?:cacau|cacao)(?: |$)/.test(after)));
   if(!negated&&!ambiguous)direct=true;
 }
 return direct?"match":"possible";
}
export function readLabel(raw, selected=[], custom=[], tags=[], traceTags=[]) {
 const results=[], clauses=segments(raw);
 for (const allergen of [...new Set([...selected,...custom])]) {
  const terms=ALLERGENS[allergen]||[allergen], evidence=[];
  for(const clause of clauses)for(const term of terms)if(includesTerm(clause,term)){
    // Comma-separated ingredient entries isolate "no milk" from later direct mentions.
    const chunk = advisory.test(clause)?clause:clause.split(/,\s*/).filter(c=>includesTerm(c,term));
    const parts = Array.isArray(chunk)?chunk:[chunk];
    for(const part of parts)evidence.push({term,type:classifyTerm(part,term,allergen),source:advisory.test(part)?"Advisory statement":"Ingredient / label text",excerpt:part});
  }
  for(const tag of tags)for(const term of terms)if(includesTerm(tag,term))evidence.push({term,type:classifyTerm(tag,term,allergen),source:"Database allergen tag",excerpt:String(tag)});
  for(const tag of traceTags)for(const term of terms)if(includesTerm(tag,term))evidence.push({term,type:"possible",source:"Database trace tag",excerpt:String(tag)});
  const unique=evidence.filter((e,i)=>evidence.findIndex(x=>x.term===e.term&&x.excerpt===e.excerpt&&x.source===e.source)===i);
  if(unique.length){const direct=unique.some(x=>x.type==="match");results.push({allergen,type:direct?"match":"possible",terms:[...new Set(unique.map(x=>x.term))],detail:direct?"A term appears in supplied ingredient text or database allergen metadata.":"Advisory, ambiguous wording, negation or cross-contact metadata.",evidence:unique});}
 }
 return results;
}
export function investigateDish(name,selected=[],custom=[]) {
 const exact=DISHES.filter(d=>d.aliases.some(a=>norm(name)===norm(a)));
 const dishes=exact.length?exact:DISHES.filter(d=>d.aliases.some(a=>includesTerm(name,a))), results=[];
 for (const d of dishes)for(const allergen of [...new Set([...selected,...custom])]){
   const matched=(ALLERGENS[allergen]||[allergen]).filter(t=>d.possibles.some(p=>includesTerm(p,t)));
   if(matched.length)results.push({allergen,type:"possible",terms:[...new Set(matched)],detail:"Typical recipe possibility for "+d.name+" — not verified for this meal.",evidence:matched.map(term=>({term,type:"possible",source:"Illustrative recipe reference",excerpt:d.name+": "+d.ingredients}))});
 }
 return {dishes,results};
}
export function investigateMenu(raw,selected=[],custom=[]) {
 return String(raw||"").split(/\n+/).map(line=>line.trim()).filter(Boolean).slice(0,40).map(item=>{
  const known=investigateDish(item,selected,custom);
  const matches=readLabel(item,selected,custom).map(m=>({...m,type:"possible",detail:"Mention in menu text; actual recipe unverified.",evidence:m.evidence.map(e=>({...e,type:"possible",source:"Menu description"}))}));
  return {item,dishes:known.dishes,matches:[...matches,...known.results],questions:[...new Set(known.dishes.flatMap(d=>d.questions))]};
 });
}
