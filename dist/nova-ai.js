import {novaEndpoint} from "./nova-config.js";
export const novaEnabled=()=>Boolean(novaEndpoint);
export async function analyzeNova({url,kind,client,hint="",onProgress=()=>{}}){
  if(!novaEnabled())throw Error("Cloud AI is not configured.");
  const headers={"Content-Type":"application/json"};
  if(client){
    const session=(await client.auth.getSession())?.data?.session;
    if(!session?.user?.emailVerified||!session.access_token)throw Error("Your sign-in session has expired. Sign in again, or sign out to scan as a guest.");
    headers.Authorization="Bearer "+session.access_token;
  }
  onProgress("Preparing your photo for Amazon Nova…");
  const img=new Image();img.src=url;await img.decode();
  const scale=Math.min(1,1400/Math.max(img.naturalWidth,img.naturalHeight));
  const canvas=document.createElement("canvas");
  canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Image conversion unavailable.");
  ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
  let data;
  for(const quality of [.85,.72,.55,.4]){
    data=canvas.toDataURL("image/jpeg",quality).split(",")[1];
    if(data.length<=1_000_000)break;
  }
  if(!data||data.length>1_000_000)throw Error("Photo is too large; crop it and try again.");
  onProgress("Analyzing with Amazon Nova 2 Lite…");
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
    const body={kind,image:data};if(kind==="food"&&hint.trim())body.hint=hint.trim().slice(0,120);
    const r=await fetch(novaEndpoint,{method:"POST",headers,
      body:JSON.stringify(body),signal:controller.signal,cache:"no-store"});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw Error(r.status===429?"Cloud AI is busy or the daily scan limit was reached. Try again later.":r.status===401?"Cloud AI could not validate this request.":"Cloud AI is unavailable.");
    if(out.provider!=="Amazon Nova 2 Lite"||out.kind!==kind)throw Error("Unexpected AI response.");
    if(kind==="food"&&!Array.isArray(out.candidates))throw Error("Invalid dish suggestions.");
    if(kind!=="food"&&typeof out.text!=="string")throw Error("Invalid transcription.");
    return out;
  }finally{clearTimeout(timer)}
}

// Only the restaurant name and requested location are sent. The allergy
// comparison is local, after the user reviews the retrieved menu and sources.
export async function lookupRestaurant({name,location,client,fetcher=fetch,endpoint=novaEndpoint}){
  name=String(name||"").trim();location=String(location||"").trim();
  if(name.length<2||location.length<2||name.length>100||location.length>100||/[\x00-\x1f\x7f]/.test(name+location))throw Error("Enter a restaurant name and specific city or branch.");
  if(!endpoint)throw Error("Live restaurant lookup is not configured.");
  const headers={"Content-Type":"application/json"};
  if(client){
    const session=(await client.auth.getSession())?.data?.session;
    if(!session?.user?.emailVerified||!session.access_token)throw Error("Sign in again to use your account's lookup quota.");
    headers.Authorization="Bearer "+session.access_token;
  }
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
  try{
    const r=await fetcher(endpoint,{method:"POST",headers,body:JSON.stringify({kind:"restaurant",restaurantName:name,location}),signal:controller.signal,cache:"no-store"});
    const out=await r.json().catch(()=>({}));
    if(!r.ok)throw Error(r.status===429?"Restaurant lookup limit reached. Recently cached menus may still be available; you can also scan or paste a menu.":r.status===409?"Someone is already checking this menu. Try again shortly.":r.status===401?"Could not validate your session.":"Live lookup is unavailable. Try the menu link or paste dishes.");
    if(out.provider!=="Amazon Nova 2 Lite"||out.kind!=="restaurant"||typeof out.found!=="boolean")throw Error("Unexpected menu response.");
    return out;
  }finally{clearTimeout(timer)}
}
