// Compare selected-allergen evidence, not product safety or recipe equivalence.
// Absence of a match is NOT negative evidence. Retain positive and advisory
// findings from BOTH sources, even when one source is incomplete.
const strength={unknown:0,possible:1,listed:2};
function state(matches,allergen){
 const m=(Array.isArray(matches)?matches:[]).filter(x=>x?.allergen===allergen);
 return m.some(x=>x.type==="match")?"listed":m.some(x=>x.type==="possible")?"possible":"unknown";
}
export const EVIDENCE_STATES={
 listed:"Term listed",
 possible:"Possible / advisory",
 unknown:"No listed match",
 incomplete:"Incomplete · unknown"
};
export function compareProductEvidence(database,label,allergies=[]){
 if(database?.kind!=="Barcode"||label?.kind!=="Label")throw new Error("A product record and label are required.");
 const checked=[...new Set(allergies.filter(x=>typeof x==="string"&&x.trim()))];
 const rows=checked.map(allergen=>{
  const db=state(database.matches,allergen),pkg=state(label.matches,allergen);
  return {allergen,database:db==="unknown"&&database.missing?"incomplete":db,label:pkg==="unknown"&&label.missing?"incomplete":pkg,
   differs:db!==pkg&&(strength[db]>0||strength[pkg]>0)};
 });
 const matches=[];
 for(const row of rows){
  const combined=[];
  for(const [source,result] of [["Product database",database],["Current package text",label]]){
   for(const m of (result.matches||[]).filter(x=>x.allergen===row.allergen)){
    const evidence=(m.evidence||[]).slice(0,24).map(e=>({...e,source:source+" · "+String(e.source||"Term evidence"),excerpt:String(e.excerpt||"").slice(0,500)}));
    combined.push({type:m.type,terms:m.terms||[],evidence});
   }
  }
  if(combined.length){
   const direct=combined.some(m=>m.type==="match");
   matches.push({allergen:row.allergen,type:direct?"match":"possible",detail:direct?"A selected term is listed in at least one source. Review both sources and the current packaging.":"Advisory, ambiguous or cross-contact wording in at least one source.",terms:[...new Set(combined.flatMap(m=>m.terms))],evidence:combined.flatMap(m=>m.evidence)});
  }
 }
 return {rows,matches,differences:rows.filter(r=>r.differs).length,databaseIncomplete:!!database.missing,labelIncomplete:!!label.missing};
}
