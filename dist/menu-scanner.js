// Photo transcription is unverified. Only group text with explicit item boundaries;
// ambiguous text stays visible but is never silently assigned to a dish.
const heading=/^(?:(?:breakfast|brunch|lunch|dinner|kids?|drink|dessert|food|tasting)\s+menu|menu|appeti[sz]ers|starters|main(?:s| courses)?|entr[ée]es|desserts?|sides?|salads?|soups?|beverages?|drinks?|sandwiches|pizza|pasta|aperitivos|entradas|pratos principais|sobremesas|bebidas|postres|platos principales|entr[ée]es|plats principaux|boissons|nachspeisen|vorspeisen|hauptgerichte|antipasti|primi|secondi|dolci)\s*[:.]?$/iu;
const advisory=/^(?:menu advisory\s*:|allerg(?:en|y)(?:s| information| advice| notice| warning)?\s*:|(?:please )?(?:inform|tell|notify|ask) (?:your |the )?(?:server|staff|waiter|us|kitchen)|may contain\b|contains?\s*:|(?:prepared|cooked|made|processed) (?:in|on|with) (?:a )?shared|shared (?:fryer|equipment|kitchen)|cross[- ]contact|pode conter\b|puede contener\b|peut contenir\b)/iu;
const nonFood=/^(?:\d+\s*%\s*(?:service|gratuity)|(?:tax|service charge|gratuity)\b|(?:https?:\/\/|www\.)|(?:tel|phone|hours|follow us|visit us)\s*:|[\p{Sc}\s\d.,]+$)/iu;
const price=/\s*(?:\p{Sc}\s*\d+(?:[.,]\d{1,2})?|\d+[.,]\d{2}|\d+\s*(?:USD|EUR|GBP|BRL))\s*$/iu;
const sep=/\s+[—–-]\s*|\s*:\s+/u;
const unclear=/\[(?:illegible|unreadable|cropped|unclear)\]|\uFFFD|\?{2,}|…|\.{3}/iu;
const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const clean=s=>String(s||'').trim().replace(/[ \t]+/g,' ');
export function parseMenuPhoto(raw,confidence=null,{structured=false}={}){
 const full=String(raw??'').replace(/\r\n?/g,'\n');
 const lines=full.slice(0,12000).split('\n').map(clean).filter(Boolean);
 const items=[],advisories=[],unassigned=[];let last=null,partial=full.length>12000;
 for(const rawLine of lines){
  const line=rawLine.replace(/^[•●]\s*/u,'');
  if(/^Unassigned text:\s*/i.test(line)){unassigned.push(line.replace(/^Unassigned text:\s*/i,''));last=null;continue}
  if(advisory.test(line)){advisories.push(line.replace(/^menu advisory\s*:\s*/i,''));last=null;continue}
  if(heading.test(line)||nonFood.test(line)){last=null;continue}
  // A clearly separated or priced dish can be parsed without using a food model.
  const stripped=line.replace(price,'').trim(),priced=stripped!==line;
  if(/\p{Sc}\s*\d|\d+[.,]\d{2}\s+\p{L}/u.test(stripped)||/^(?:add|extra|substitute|upgrade)\b/i.test(stripped)){unassigned.push(line);last=null;continue}
  const parts=stripped.split(sep),name=clean(parts.shift()),desc=clean(parts.join(' — '));
  if((parts.length||priced)&&name.length>1&&name.length<=120&&!unclear.test(name)){
   last={name,desc,priced};items.push(last);continue
  }
  // Only attach an unpriced continuation to a priced item if it looks like
  // descriptive prose; capitalized bare items in multi-column layouts are ambiguous.
  if(last?.priced&&line.length<=320&&(/^[\p{Ll}]/u.test(line)||/,/.test(line))&&!price.test(line)){
   last.desc=[last.desc,line].filter(Boolean).join(' ');continue
  }
  // Nova is asked for one explicit name — description line per dish. If it
  // cannot comply, don't mistake headings or loose text for verified dishes.
  unassigned.push(line);last=null;
 }
 const rows=items.map(i=>i.name+(i.desc?' — '+i.desc:''));
 const uniq=a=>[...new Set(a.filter(Boolean))];
 const itemLines=uniq(rows).slice(0,40);
 partial=partial||unassigned.length>0||rows.length>40||unclear.test(full)||!itemLines.length;
 const text=[...itemLines,...uniq(advisories).map(s=>'Menu advisory: '+s),...uniq(unassigned).map(s=>'Unassigned text: '+s)].join('\n').slice(0,12000);
 return {text,items:itemLines,advisories:uniq(advisories),unassigned:uniq(unassigned),partial,reliable:!partial&&(structured||Number.isFinite(confidence)&&confidence>=85)};
}
export async function readMenuPhoto({local,cloud,allowCloud=true,isCurrent=()=>true,onProgress=()=>{}}){
 let device=parseMenuPhoto('');
 try{
  onProgress('Reading the menu on your device…');const r=await local();
  const lines=Array.isArray(r?.lines)?r.lines.filter(x=>x?.text&&Number.isFinite(x.confidence)):[];
  const confidence=lines.length?Math.min(r.confidence,...lines.map(x=>x.confidence)):r?.confidence;
  device=parseMenuPhoto(r?.text,confidence);
 }catch{}
 if(!isCurrent())return null;
 if(device.reliable)return {...device,source:'device',fallback:false};
 if((typeof allowCloud==='function'?allowCloud():allowCloud)&&cloud){
  try{
   onProgress('Menu layout is unclear. Trying Amazon Nova…');
   const r=await cloud();if(!isCurrent())return null;
   const model=parseMenuPhoto(r?.text,null,{structured:true});
   if(model.items.length){
    // Keep unmatched local warning text and OCR evidence visible. Never
    // silently discard a conflicting allergen or attach it to the wrong dish.
    const modelText=norm(model.text);
    const extraAdvisory=device.advisories.filter(s=>!modelText.includes(norm(s)));
    const other=[...device.items,...device.unassigned].filter(s=>norm(s)&&!modelText.includes(norm(s)));
    const text=[model.text,...extraAdvisory.map(s=>'Menu advisory: '+s),...other.map(s=>'Unassigned text: '+s)].join('\n').slice(0,12000);
    return {...model,text,partial:model.partial||extraAdvisory.length>0||other.length>0,source:'nova',fallback:true};
   }
  }catch{}
  if(!isCurrent())return null;
  return {...device,source:'device',fallback:true,partial:true,cloudFailed:true};
 }
 return {...device,source:'device',fallback:false,partial:true};
}
