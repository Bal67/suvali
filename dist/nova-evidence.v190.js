import {readLabel,investigateDish} from "./engine.v190.js";
// AI suggestions can only contribute possible exposures. They are not direct evidence.
export function investigateNovaDish(name,candidate,selected,custom){
  const base=investigateDish(name,selected,custom);
  if(!candidate||candidate.label.trim().toLowerCase()!==name.trim().toLowerCase())return base;
  const ingredients=(candidate.typicalIngredients||[]).filter(x=>typeof x==="string").slice(0,10).join(", ");
  const infer=readLabel(ingredients,selected,custom).map(m=>({...m,type:"possible",detail:"AI-inferred typical ingredients for "+name+"; not verified for this meal.",evidence:m.evidence.map(e=>({...e,type:"possible",source:"Amazon Nova 2 Lite · typical recipe hypothesis"}))}));
  const results=new Map(base.results.map(m=>[m.allergen,m]));
  for(const m of infer){
    const old=results.get(m.allergen);
    results.set(m.allergen,old?{...old,terms:[...new Set([...old.terms,...m.terms])],evidence:[...old.evidence,...m.evidence]}:m);
  }
  const dishes=base.dishes.slice();
  if(ingredients)dishes.push({name,region:"AI-inferred recipe hypothesis",ingredients,questions:["Can you confirm the actual ingredients, including sauces and garnishes?","Was this made with shared equipment or utensils?"]});
  return {dishes,results:[...results.values()]};
}
