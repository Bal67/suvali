// Keep OCR evidence verbatim, except for whitespace. Never infer missing ingredients.
const INGREDIENT = 'ingredients?|ingredientes?|ingrédients?|zutaten|ingredienti';
const ADVISORY = 'may\\s+(?:also\\s+)?(?:contain|include)(?:\\s+traces\\s+of)?|possibly\\s+contains?|contains?|allergen(?:s|\\s+(?:information|advice|statement))?|allergy\\s+(?:information|advice|warning)|(?:this\\s+product\\s+is\\s+)?(?:manufactured|produced|made|processed|packed)\\s+(?:in|on|using|with)|(?:uses?|shares?)\\s+(?:shared\\s+)?(?:equipment|facilit(?:y|ies))|shared\\s+(?:equipment|facility|production line)|pode\\s+conter|contém|alérgicos|puede\\s+contener|contiene|alérgenos|peut\\s+contenir|contient|allergènes|kann\\s+spuren\\s+von|kann(?=\\s+[^.!?\\n]{0,200}\\benthalten\\b)|enthält|pu[òo]\\s+contenere|contiene';
const OTHER = 'nutrition(?:al)?\\s+(?:facts|information|values)|serving\\s+size|(?:use|sell|best)\\s+by|best\\s+before|expiry|expiration|directions|storage(?:\\s+instructions)?|(?:keep|store)\\s+(?:refrigerated|in\\s+a)|net\\s+(?:weight|wt)|(?:distributed|imported)\\s+by|informação\\s+nutricional|información\\s+nutricional|valeurs\\s+nutritionnelles|nährwert(?:angaben)?|valori\\s+nutrizionali';
const ingredientHeading=new RegExp('(?:^|[\\s.;])('+INGREDIENT+')\\s*[:：]', 'iu');
const ingredientLine=new RegExp('^\\s*('+INGREDIENT+')\\s*(?:[:：]|$)', 'iu');
const advisoryLine=new RegExp('^\\s*(?:'+ADVISORY+')(?=\\s|[:：.]|$)', 'iu');
const otherLine=new RegExp('^\\s*(?:'+OTHER+')(?=\\s|[:：.]|$)', 'iu');
const inlineBoundary=new RegExp('([.!;]\\s+)((?:'+ADVISORY+'|'+OTHER+')(?=\\s|[:：.]|$))', 'giu');
const inlineHeading=new RegExp('([ \t]+)((?:may\\s+(?:also\\s+)?contain|contains|allergy\\s+advice|allergen\\s+information|pode\\s+conter|puede\\s+contener|peut\\s+contenir|pu[òo]\\s+contenere|kann\\s+spuren\\s+von)\\s*[:：])','giu');
const uncertain=/\[illegible\]|\[unreadable\]|\[cropped\]|\[unclear\]|\uFFFD|\.{3}|…|\?{2,}/iu;
const ended=s=>/[.!?]\s*$/.test(s);
const trimLine=s=>s.replace(/\s+/g,' ').trim();
export function isolateLabel(raw, confidence=null) {
 const text=String(raw??'').replace(/\r\n?/g,'\n').slice(0,16000);
 const lines=text.replace(inlineBoundary,'$1\n$2').replace(inlineHeading,'\n$2').split('\n').map(trimLine);
 const sections=[];let current=null;
 const finish=(closed=false)=>{if(current){current.closed=closed;current.text=current.parts.join(' ').trim();sections.push(current);current=null}};
 const start=(kind,part)=>{finish(true);current={kind,parts:[part],text:''}};
 for(const line of lines){
  if(!line)continue;
  const marker=line.match(ingredientHeading);
  if(marker){const offset=marker.index+marker[0].indexOf(marker[1]);start('ingredients',line.slice(offset));continue}
  if(ingredientLine.test(line)){start('ingredients',line);continue}
  if(advisoryLine.test(line)){start('advisory',line);continue}
  if(otherLine.test(line)){finish(true);continue}
  if(!current)continue;
  // A completed, punctuated statement followed by an unlabeled line is outside the section.
  // Subsequent explicit allergen/advisory headings are still picked up.
  if(ended(current.parts.at(-1))){finish();continue}
  current.parts.push(line);
 }
 finish();
 const ingredients=sections.filter(s=>s.kind==='ingredients');
 const advisory=sections.filter(s=>s.kind==='advisory');
 const isolated=sections.map(s=>s.text).join('\n');
 const hasIngredients=ingredients.some(s=>s.text.replace(ingredientLine,'').trim().length>=3);
 // A section that ends with a dangling comma, an open delimiter, or no clear end
 // is not enough to rule out a missed ingredient. Keep any positive evidence.
 const complete=hasIngredients&&ingredients.every(s=>{
  const body=s.text.replace(ingredientLine,'').trim();
  return body.length>=3&&!/[,;:–-]$/.test(body)&&
   (body.match(/\(/g)||[]).length===(body.match(/\)/g)||[]).length&&
   (ended(s.text)||s.closed||sections.indexOf(s)<sections.length-1);
 });
 const incomplete=!complete||uncertain.test(isolated)||advisory.some(s=>/[,;:–-]$/.test(s.text))||text.length>=16000;
 const reliable=Number.isFinite(confidence)&&confidence>=85&&!incomplete;
 return {text:isolated,hasIngredients,hasAdvisory:advisory.length>0,incomplete,reliable,confidence,sections:sections.map(({kind,text})=>({kind,text}))};
}
// Local OCR always runs first. At most one fallback, and only for an inadequate
// local read. If cloud fails, return partial local evidence, never a clean bill.
export async function readLabelPhoto({local,cloud,allowCloud=true,isCurrent=()=>true,onProgress=()=>{}}){
 let device=isolateLabel('',null),cloudResult=null;
 try{onProgress('Reading ingredients on your device…');const out=await local();device=isolateLabel(out?.text,out?.confidence);
  const relevant=(Array.isArray(out?.lines)?out.lines:[]).filter(l=>l?.text&&device.text.replace(/\s+/g,' ').includes(trimLine(l.text))&&Number.isFinite(l.confidence));
  if(relevant.length)device=isolateLabel(out?.text,Math.min(out.confidence,...relevant.map(l=>l.confidence)))}catch{}
 if(!isCurrent())return null;
 if(device.reliable)return {...device,source:'device',fallback:false};
 if((typeof allowCloud==="function"?allowCloud():allowCloud)&&cloud){
  try{
   onProgress('Local text was unclear. Trying Amazon Nova…');
   const out=await cloud();
   if(!isCurrent())return null;
   cloudResult=isolateLabel(out?.text,null);
   if(cloudResult.text){
    // Preserve distinct readable advisory evidence from either transcription;
    // disagreements are explicitly unverified. Never silently lose positive warnings.
    const additions=device.text.split('\n').filter(l=>l&&!cloudResult.text.toLowerCase().includes(l.toLowerCase()));
    const merged=[cloudResult.text,...additions].join('\n');
    if(!cloudResult.hasIngredients&&device.hasIngredients)return {...device,text:[device.text,...cloudResult.text.split('\n').filter(l=>l&&!device.text.includes(l))].join('\n'),source:'device+nova',fallback:true,incomplete:true};
    return {...cloudResult,text:merged,source:additions.length?'device+nova':'nova',fallback:true,incomplete:cloudResult.incomplete||additions.length>0};
   }
  }catch{}
  if(!isCurrent())return null;
  return {...device,source:'device',fallback:true,incomplete:true,cloudFailed:true};
 }
 return {...device,source:'device',fallback:false,incomplete:true};
}
