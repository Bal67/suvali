import {novaEndpoint} from "./nova-config.js";
export const placesEnabled=()=>Boolean(novaEndpoint);
export async function suggestRestaurants({query,area="",bias=null,client=null,signal,fetcher=fetch,endpoint=novaEndpoint}){
  query=String(query||"").trim();area=String(area||"").trim();
  if(!endpoint||query.length<3||query.length>100||area.length>100||/[\x00-\x1f\x7f]/.test(query+area))return [];
  const headers={"Content-Type":"application/json"};
  if(client){
    const session=(await client.auth.getSession())?.data?.session;
    if(!session?.user?.emailVerified||!session.access_token)throw Error("Sign in again or enter the location manually.");
    headers.Authorization="Bearer "+session.access_token;
  }
  if(signal?.aborted)throw new DOMException("Aborted","AbortError");
  const body={kind:"places",query,area};if(bias)body.bias=bias;
  let r;try{r=await fetcher(endpoint,{method:"POST",headers,body:JSON.stringify(body),signal,cache:"no-store"})}catch(e){if(e?.name==="AbortError")throw e;throw Error("Suggestions are temporarily unavailable. Enter the location manually.")}
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(r.status===429?"Suggestion limit reached — you can still enter the location manually.":"Suggestions are temporarily unavailable. Enter the location manually.");
  if(data.provider!=="Amazon Location Service"||data.kind!=="places"||!Array.isArray(data.items))throw Error("Suggestions unavailable. Enter the location manually.");
  return data.items.filter(x=>x&&typeof x.name==="string"&&typeof x.address==="string"&&x.name.trim()&&x.address.trim()&&x.name.length<=100&&x.address.length<=100).slice(0,6);
}
export function mountRestaurantSuggestions(form,{client=null,fetcher=suggestRestaurants,geolocation=navigator.geolocation,onSelect=()=>{}}={}){
  if(!form||!placesEnabled())return ()=>{};
  const input=form.querySelector("#restaurant-name"),area=form.querySelector("#restaurant-location"),list=form.querySelector("#restaurant-options"),status=form.querySelector("#places-status"),near=form.querySelector("#restaurant-near"),picked=form.querySelector("#restaurant-selected");
  if(!input||!area||!list||!status||!near||!picked)return ()=>{};
  let timer,controller,sequence=0,choices=[],active=-1,bias=null,selected=false,disposed=false,geoSequence=0,lastQuery="";
  const live=()=>!disposed&&form.isConnected;
  const setStatus=v=>{if(live())status.textContent=v};
  const close=()=>{choices=[];active=-1;list.replaceChildren();list.hidden=true;input.setAttribute("aria-expanded","false");input.removeAttribute("aria-activedescendant")};
  const cancel=()=>{clearTimeout(timer);controller?.abort();sequence++;close()};
  const choose=i=>{
    const choice=choices[i];if(!choice)return;
    cancel();selected=true;input.value=choice.name;area.value=choice.address;
    // Existing menu invalidation logic must see a branch change.
    input.dispatchEvent(new Event("input",{bubbles:true}));area.dispatchEvent(new Event("input",{bubbles:true}));
    picked.hidden=false;picked.textContent="Selected location · "+choice.address;
    setStatus("Location filled in. Confirm the branch, then find its menu.");
    onSelect(choice);input.focus({preventScroll:true});
  };
  const highlight=idx=>{
    if(!choices.length)return;
    active=(idx+choices.length)%choices.length;
    [...list.children].forEach((el,i)=>el.setAttribute("aria-selected",String(i===active)));
    input.setAttribute("aria-activedescendant","restaurant-option-"+active);
    list.children[active]?.scrollIntoView({block:"nearest"});
  };
  const display=items=>{
    close();choices=items;if(!items.length){setStatus("No matching places. Try adding a city, or enter the address manually.");return}
    for(const [i,choice] of items.entries()){
      const el=document.createElement("div");el.id="restaurant-option-"+i;el.className="restaurant-option";el.setAttribute("role","option");el.setAttribute("aria-selected","false");
      const pin=document.createElement("span");pin.className="restaurant-pin";pin.setAttribute("aria-hidden","true");pin.textContent="⌖";
      const wrap=document.createElement("span"),name=document.createElement("strong"),address=document.createElement("small");name.textContent=choice.name;address.textContent=choice.address;wrap.append(name,address);el.append(pin,wrap);
      el.addEventListener("pointerdown",e=>e.preventDefault());el.addEventListener("click",()=>choose(i));list.append(el);
    }
    list.hidden=false;input.setAttribute("aria-expanded","true");setStatus("Choose a location from "+items.length+" suggestions.");
  };
  const schedule=()=>{
    cancel();if(!live()||selected)return;
    const query=input.value.trim(),where=area.value.trim();
    if(query.length<3){setStatus("Type at least 3 characters to find a restaurant.");return}
    const key=JSON.stringify([query,where,bias]);
    if(key===lastQuery){setStatus("Continue typing or enter the location manually.");return}
    const seq=sequence;
    timer=setTimeout(async()=>{
      if(!live()||seq!==sequence)return;
      lastQuery=key;controller=new AbortController();const request=controller;
      setStatus("Finding matching restaurants…");
      const timeout=setTimeout(()=>request.abort(),8000);
      try{const items=await fetcher({query,area:where,bias,client,signal:request.signal});if(live()&&seq===sequence&&!request.signal.aborted)display(items)}
      catch(e){if(live()&&seq===sequence){setStatus(e?.name==="AbortError"?"Search timed out. Enter the location manually.":e.message||"Suggestions unavailable.");lastQuery=""}}
      finally{clearTimeout(timeout);if(controller===request)controller=null}
    },550);
  };
  const change=e=>{
    if(selected&&e.isTrusted){selected=false;picked.hidden=true;if(e.target===input)area.value="";lastQuery="";}
    if(!selected)schedule();
  };
  input.addEventListener("input",change);area.addEventListener("input",change);
  input.addEventListener("keydown",e=>{
    if(e.key==="ArrowDown"&&choices.length){e.preventDefault();highlight(active+1)}
    else if(e.key==="ArrowUp"&&choices.length){e.preventDefault();highlight(active<0?choices.length-1:active-1)}
    else if(e.key==="Enter"&&active>=0&&choices.length){e.preventDefault();choose(active)}
    else if(e.key==="Escape"){e.preventDefault();cancel();lastQuery="";setStatus("Suggestions closed. Enter a location manually.")}
  });
  form.addEventListener("focusout",()=>setTimeout(()=>{if(live()&&!form.contains(document.activeElement)){cancel();lastQuery="";}},0));
  form.addEventListener("submit",()=>{cancel();lastQuery=""});
  near.addEventListener("click",()=>{
    if(bias){bias=null;near.textContent="Search near me";selected=false;picked.hidden=true;lastQuery="";schedule();return}
    if(!geolocation){setStatus("Location unavailable. Add a city instead.");return}
    const id=++geoSequence;near.disabled=true;setStatus("Waiting for location permission…");
    geolocation.getCurrentPosition(pos=>{
      if(!live()||id!==geoSequence)return;
      bias=[Number(pos.coords.longitude.toFixed(1)),Number(pos.coords.latitude.toFixed(1))];
      near.disabled=false;near.textContent="Nearby search on · turn off";selected=false;picked.hidden=true;lastQuery="";schedule();
    },()=>{if(live()&&id===geoSequence){near.disabled=false;setStatus("Location not shared. Add a city to narrow the search.");}},{enableHighAccuracy:false,timeout:10000,maximumAge:300000});
  });
  return ()=>{disposed=true;geoSequence++;cancel()};
}
