import {ALLERGENS,MAJOR,ADDITIONAL,DISHES,DEMO_LABEL,readLabel,investigateDish,investigateMenu} from './engine.js';
import {classifyFood,extractText,decodeBarcodeFrame,decodeBarcodeImage} from './local-ai.js';
import {validGTIN,expandUPCE} from './barcode-utils.js';
import {readLabelPhoto,isolateLabel} from './label-scanner.js';
import {readMenuPhoto} from './menu-scanner.js';
import {lookupProduct} from './product-lookup.js';
import {connectCloud,cloudStore,profileOf,unwrap} from './cloud-store.js';
import {accountView} from './account-ui.js';
import {avatarTheme,cardLanguage,initials} from './profile-prefs.js';
import {accountCallback,accountLanding,sessionStatus,verificationReturnMessage,authErrorMessage} from './auth-flow.js';
import {analyzeNova,novaEnabled,lookupRestaurant} from './nova-ai.js';
import {placesEnabled,mountRestaurantSuggestions} from './places.js';
import {investigateNovaDish} from './nova-evidence.js';
import {assessMenu,MENU_STATES,restaurantQuery,publicMenuURL,importPublicMenu,BASE_QUESTIONS,normalizeLookup,citationURL} from './dining.js?v=178';
import {allergyCardData,allergyCardText,allergyCardHTML} from './allergy-card.js';
const $=x=>document.querySelector(x);
const escapeHTML=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const localSave=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{toast("Browser storage unavailable; changes may not be saved.")}};
let profile=read("allerlens-profile",{selected:[],custom:[],rememberHistory:true});
let history=read("allerlens-history",[]);
let novaCandidates=[],selectedNova=null;
let menuSource="camera", groundedMenu=null, disposePlaces=()=>{};
let page="scan",mode="barcode",home=true,last=null,photoURL=null,scanRequest=0,stream=null,cameraTimer=null,cameraSession=0,aiRequest=0,ocrNeedsReview=false,mediaExample=false,ocrTextFromPhoto=false;
const DEMO_PROFILE=["Peanut","Milk","Crustacean shellfish","Sesame"];
const SAMPLE_MENU="Pad Thai — rice noodles, tamarind, egg, tofu\nHummus — chickpeas, tahini, lemon\nChicken satay — grilled chicken with peanut sauce\nHouse special — ask server about ingredients";
function resetMedia(){groundedMenu=null;novaCandidates=[];selectedNova=null;aiRequest++;scanRequest++;ocrNeedsReview=false;mediaExample=false;ocrTextFromPhoto=false;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;closeCamera()}
const names={choose:"Scan food",welcome:"Welcome",account:"Account & profiles",scan:"Scan food",profile:"My allergies",history:"Scan history",passport:"Allergy card",about:"About"};
const modes=[["barcode","barcode","Barcode","Packaged food"],["photo","camera","Meal photo","Food on a plate"],["label","label","Label","Food labels"],["menu","menu","Menu","Eating out"]];
const icon=(name)=>'<span class="icon icon-'+name+'" aria-hidden="true"></span>';
const total=()=>profile.selected.length+profile.custom.length;
const all=()=>[...profile.selected,...profile.custom];
const chips=(arr,cls="")=>arr.map(a=>'<span class="chip '+cls+'">'+escapeHTML(a)+'</span>').join("");
const toast=t=>{let el=$("#toast");el.textContent=t;el.classList.add("show");clearTimeout(toast.id);toast.id=setTimeout(()=>el.classList.remove("show"),3000)};
// Account state is memory-only; guest storage is never imported implicitly.
const cloud={available:false,status:"loading",user:null,profiles:[],activeId:null,busy:false,authMode:"signin",message:"",email:"",resetToken:null};
let client=null,store=null,epoch=0,pendingWrites=Promise.resolve(),profileWritePending=false;
const emptyProfile=()=>({selected:[],custom:[],rememberHistory:false});
const activeRow=()=>cloud.profiles.find(p=>p.id===cloud.activeId);
const callbackURL=(kind="verification")=>accountCallback(location.href,kind);
function privateReset(){epoch++;profileWritePending=false;resetMedia();last=null;home=true;history=[];profile=emptyProfile();document.querySelector("#result")?.replaceChildren()}
function guest(message=""){privateReset();cloud.user=null;cloud.profiles=[];cloud.activeId=null;cloud.status="guest";cloud.busy=false;cloud.message=message;cloud.authMode="signin";profile=read("allerlens-profile",{selected:[],custom:[],rememberHistory:true});history=read("allerlens-history",[]);}

function availableCloud(){return cloud.status==="signedIn"&&!!cloud.activeId&&!cloud.busy}
function syncNotice(message,failed=false){const t=document.querySelector("#sync-status");if(t){t.textContent=message;t.classList.toggle("sync-failure",failed)}if(failed)toast(message)}
function serialize(work){const task=pendingWrites.then(work);pendingWrites=task.catch(()=>{});return task}
async function loadAccount(user,preferred=null){
 privateReset();cloud.user=user;cloud.status="loading";cloud.busy=true;cloud.message="";render();const generation=epoch;
 try{
  let rows=await store.profiles();if(generation!==epoch)return;
  if(!rows.some(r=>r.is_self)){try{await store.create(user.name?.trim()||"Me",true)}catch(e){if(e.code!=="WRITE_CONFLICT"&&e.code!=="23505")throw e}rows=await store.profiles();}
  if(generation!==epoch)return;
  cloud.profiles=rows;const row=rows.find(p=>p.id===preferred)||rows.find(p=>p.is_self)||rows[0];if(!row)throw new Error("No profile");
  const records=await store.history(row.id);if(generation!==epoch)return;
  cloud.activeId=row.id;profile=profileOf(row);history=records;cloud.status="signedIn";cloud.busy=false;render();
 }catch(e){if(generation!==epoch)return;cloud.status="error";cloud.busy=false;cloud.activeId=null;cloud.message="Could not load your private profile. Retry or sign out; guest data has not been mixed with your account.";render()}
}
async function initCloud(){
 const landing=accountLanding(location.href);
 if(landing.kind!=="normal"){
  page="account";home=true;
  if(landing.kind==="reset"){cloud.resetToken=landing.token;cloud.authMode="reset";}
  // Remove only reset credentials; AWS SDK must consume its own exchange parameters.
  if(landing.kind==="reset"){const u=new URL(location.href);u.searchParams.delete("token");window.history.replaceState(null,"",u)}
  render();
 }
 try{
  client=await connectCloud();cloud.available=!!client;
  if(!client){cloud.status="guest";render();return}
  store=cloudStore(client);
  // Subscribe before reading the session, but avoid treating an in-progress callback as signed out.
  client.auth.$store.subscribe(state=>{if(!state.isPending&&!state.isRefetching&&!state.error&&!state.data&&cloud.user&&!cloud.busy){guest("Your session ended. Sign in again to access your cloud profiles.");go("account")}});
  const {session}=unwrap(await client.auth.getSession());
  const state=sessionStatus(session);
  // A password reset link should always open the reset form, even with another stored session.
  if(landing.kind==="reset"){
   cloud.status="guest";cloud.message="Choose a new password to finish resetting your account.";page="account";render();return;
  }
  if(state==="verified"){
   if(landing.kind!=="normal"){page="account";const u=new URL(location.href);u.searchParams.delete("auth");u.hash="account";window.history.replaceState(null,"",u)}
   await loadAccount(session.user);
   if(landing.kind==="verification"&&cloud.status==="signedIn"){cloud.message="You’re signed in. Your private profile is ready.";render();}
   return;
  }
  if(state==="unverified"){
   await client.auth.signOut();guest("Your email has not been verified yet. Request a fresh link if needed.");cloud.email=session.user.email||"";cloud.authMode="verify";go("account");return;
  }
  cloud.status="guest";
  if(landing.kind!=="normal"){
   page="account";cloud.authMode="signin";
   cloud.message=landing.kind==="reset-expired"?"This reset link has no token. Request a new password-reset email.":landing.kind==="error"?authErrorMessage({code:landing.error}):verificationReturnMessage;
   const u=new URL(location.href);u.searchParams.delete("auth");u.searchParams.delete("error");u.hash="account";window.history.replaceState(null,"",u);
  }else if(state==="unknown"){
   page="account";cloud.message="AWS did not confirm your verification status. Sign in again to access your private account.";
  }
  render();
 }catch(e){guest();cloud.message=landing.kind!=="normal"?"We couldn’t finish restoring your session from the link. Sign in below or request a new verification email.":"Account service is temporarily unavailable. Guest scanning is still available.";if(landing.kind!=="normal"){page="account";cloud.available=!!client;render();}else render()}
}
async function accountSubmit(){
 if(!client||cloud.busy)return;
 const name=$("#account-name")?.value.trim(), email=$("#account-email")?.value.trim(), password=$("#account-password")?.value;
 const mode=cloud.authMode;cloud.email=email||cloud.email;cloud.message="";cloud.busy=true;render();
 try{
  if(mode==="signup"){unwrap(await client.auth.signUp.email({name,email,password,callbackURL:callbackURL()}));cloud.authMode="verify";cloud.message="Check your inbox (including spam) for a verification email. Open the link, then sign in on the Suvali account screen. If you already have an account, use Back to sign in."}
  else if(mode==="signin"){
   const data=unwrap(await client.auth.signIn.email({email,password}));
   // Use the SDK's authenticated session read if the password response has no complete user.
   let session=data?.session;
   if(sessionStatus(session)==="missing"||sessionStatus(session)==="unknown")session=unwrap(await client.auth.getSession()).session;
   const state=sessionStatus(session);
   if(state==="verified"){await loadAccount(session.user);go("account");return}
   if(state==="unverified"){await client.auth.signOut();cloud.authMode="verify";cloud.message="Your email is still unverified. Open the latest verification email and sign in again."}
   else{cloud.authMode="signin";cloud.message="AWS did not establish a verified session. Please try signing in again, or use Forgot password."}
  }
  else if(mode==="verify"){unwrap(await client.auth.resendVerificationEmail({email,callbackURL:callbackURL()}));cloud.message="If this address needs verification, an email will arrive. Check spam and wait at least 60 seconds before resending. If you have already verified, go back and sign in."}
  else if(mode==="forgot"){unwrap(await client.auth.requestPasswordReset({email,redirectTo:callbackURL("reset")}));cloud.message="If an account exists, a password reset email will arrive. Check your inbox."}
  else if(mode==="reset"){if(!cloud.resetToken)throw new Error("No reset link");unwrap(await client.auth.resetPassword({token:cloud.resetToken,newPassword:password}));cloud.resetToken=null;await client.auth.signOut();cloud.authMode="signin";cloud.message="Password updated. Sign in with your new password."}
 }catch(e){cloud.message=authErrorMessage(e);if(e.code==="EMAIL_NOT_VERIFIED")cloud.authMode="verify"}
 finally{cloud.busy=false;render()}
}
async function cloudAction(action,value){
 if(!client||!cloud.user||cloud.busy)return;
 const user=cloud.user,selected=cloud.activeId;
 if(action==="delete-profile"&&!confirm("Delete this family profile and all its cloud history? This cannot be undone."))return;
 if(action==="delete-data"&&!confirm("Delete ALL synced allergy profiles and scan history for this account? This cannot be undone. Your sign-in account remains."))return;
 if(action==="clear-history"&&!confirm("Delete all cloud scans for this profile?"))return;
 if(action==="signout"){cloud.busy=true;await pendingWrites;privateReset();render();const {error}=await client.auth.signOut();guest(error?"Signed out on this device. The remote session may not have been revoked; reconnect to sign in again.":"Signed out. Cloud data stays in your account.");go("account");return}
 cloud.busy=true;cloud.message="";resetMedia();last=null;render();const generation=epoch;
 try{
  await pendingWrites;if(generation!==epoch)return;
  if(action==="switch"||action==="refresh"){await loadAccount(user,action==="switch"?value:selected);return}
  if(action==="add"){if(cloud.profiles.length>=8)throw new Error("Profile limit");const row=await store.create(value.name||value,false,value.prefs||null);await loadAccount(user,row.id);return}
  if(action==="delete-profile"){const row=cloud.profiles.find(p=>p.id===value);if(!row||row.is_self)throw new Error("Cannot remove personal profile");await store.deleteProfile(value);await loadAccount(user,selected===value?null:selected);return}
  if(action==="delete-data"){const rows=await store.profiles();for(const row of rows)await store.deleteProfile(row.id);await loadAccount(user);if(cloud.status==="signedIn")cloud.message="All previous synced profiles and scans were deleted. A blank personal profile is ready.";return}
  if(action==="clear-history"){await store.clearHistory(selected);if(generation!==epoch)return;history=[];toast("Cloud history cleared");return}
  if(action==="personalize"){if(!selected||!value.name.trim())throw new Error("Missing name");const row=await store.personalize(selected,value.name,value.prefs);if(generation!==epoch)return;cloud.profiles=cloud.profiles.map(p=>p.id===row.id?row:p);profile=profileOf(row);cloud.message="Your profile was updated.";toast("Profile updated");return}
  if(action==="history-setting"){if(!selected)throw new Error("No active profile");const row=await store.save(selected,{...profile,rememberHistory:value===true});if(generation!==epoch)return;cloud.profiles=cloud.profiles.map(p=>p.id===row.id?row:p);profile=profileOf(row);toast(value?"Scan history is now on.":"Scan history is now off.");return}
 }catch(e){if(generation===epoch){cloud.message="The cloud change could not be confirmed. Refresh your account and try again.";toast(cloud.message)}}
 finally{cloud.busy=false;render()}
}
function save(k,v){
 if(!cloud.user){localSave(k,v);return}
 if(k!=="allerlens-profile"||!availableCloud())return;
 const id=cloud.activeId,generation=epoch,snapshot=structuredClone(v);profileWritePending=true;
 serialize(async()=>{
  if(generation!==epoch)return;
  try{const row=await store.save(id,snapshot);if(generation!==epoch)return;cloud.profiles=cloud.profiles.map(p=>p.id===id?row:p);profileWritePending=false;if(page==="account")render();syncNotice("Saved to your account.")}
  catch(e){if(generation===epoch){const row=activeRow();if(row)profile=profileOf(row);profileWritePending=false;render();syncNotice("Cloud save failed. Your change was not confirmed. Refresh to retry.",true)}}
  finally{profileWritePending=false}
 });
}
function recordScan(r){
 if(!cloud.user){history.unshift(r);history=history.slice(0,40);localSave("allerlens-history",history);return}
 if(!availableCloud())return;
 const generation=epoch,id=cloud.activeId;
 serialize(async()=>{if(generation!==epoch)return;try{const row=await store.addScan(id,r);if(generation!==epoch)return;history=[{...r,id:row.id,timestamp:row.created_at},...history].slice(0,40);if(page==="account")render();else refreshRecent();toast("Scan saved to your profile.")}catch(e){if(generation===epoch)syncNotice("Scan not saved to cloud. Results remain visible; retry when connected.",true)}})
}
function accountBanner(){if(!cloud.user)return "";const row=activeRow();if(!row)return "";return `<div class="cloud-banner"><span>${icon("lock")} Scanning for <strong>${escapeHTML(row.name)}</strong> · cloud profile</span><button class="text-link" data-page="account">Switch profile →</button></div>`}
function profileAccount(){if(!cloud.available)return "";const row=activeRow();return `<section class="panel profile-account"><div><h2>${row?escapeHTML(row.name):"Keep your profile with you"}</h2><p>${row?"Private, synced allergy profile":"Sign in to sync your allergies and manage family profiles. Guest data stays here."}</p><div class="sync-status" id="sync-status" role="status">${row?(profileWritePending?"Saving changes…":"Synced to your account"):""}</div></div><button class="secondary" data-page="account">${row?"Account & family →":"Sign in / create account →"}</button></section>`}
function go(p,preserve=false){if(!names[p])p="scan";resetMedia();page=p;if(p==="scan"&&!preserve){home=true;last=null;}location.hash=p;render();window.scrollTo({top:0,behavior:"instant"})}
function render(){disposePlaces();disposePlaces=()=>{};document.querySelectorAll("[data-page]").forEach(b=>{const selected=(b.dataset.page===page&&!(page==="scan"&&!home))||(b.dataset.page==="choose"&&page==="scan"&&!home)||(page==="account"&&b.matches("nav [data-page=profile]"))||(page==="profile"&&b.matches(".profile-btn"));b.classList.toggle("selected",selected);if(b.closest("nav")){if(selected)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")}});$("#crumb").textContent=names[page];$("#profileHeader").textContent=total()?total()+" allergen"+(total()===1?"":"s"):"Set up allergies";
 const headerAvatar=$("#profileAvatar");if(headerAvatar){const p=activeRow();headerAvatar.className=p&&cloud.user?"avatar personal-avatar theme-"+avatarTheme(p):"avatar";headerAvatar.innerHTML=p&&cloud.user?escapeHTML(initials(p.name)):icon("profile")}
 const accountLabel=$("#accountHeader");if(accountLabel)accountLabel.textContent=cloud.user?(activeRow()?.name||"Account"):cloud.available?"Sign in":"Guest";const c=$("#content");if(cloud.status==="loading"){c.innerHTML='<section class="panel"><h2>Connecting Suvali…</h2><p>Restoring your profile.</p></section>';return}if(cloud.user&&(cloud.status==="error"||!cloud.activeId)&&page!=="account"){c.innerHTML=accountView({...cloud,historyCount:history.length,recentScans:history,flaggedCount:history.filter(r=>r.matches.length).length},escapeHTML,icon);return}if(page==="account")c.innerHTML=accountView({...cloud,historyCount:history.length,recentScans:history,flaggedCount:history.filter(r=>r.matches.length).length},escapeHTML,icon);if(page==="welcome")c.innerHTML=welcomeView();if(page==="choose")c.innerHTML=chooseView();if(page==="scan")c.innerHTML=scanView();if(page==="profile")c.innerHTML=profileAccount()+profileView();if(page==="history")c.innerHTML=accountBanner()+historyView();if(page==="passport")c.innerHTML=accountBanner()+passportView();if(page==="about")c.innerHTML=aboutView();if(page==="scan"&&!home&&last)showResult(last,false);if(page==="scan"&&!home&&mode==="menu"&&menuSource==="restaurant"){disposePlaces=mountRestaurantSuggestions($("#restaurant-search"),{client:cloud.user?client:null});}if(page==="passport"){updatePassport();$("#passport-present-dialog")?.addEventListener("close",()=>$("#passport-present-output")?.replaceChildren());}
}
function recentView(){return `<section class="panel recent-panel"><div class="side-head"><h2>Recent scans</h2><button class="text-link" data-page="history">View all →</button></div>${history.length?'<div class="mini-history">'+history.slice(0,3).map(r=>`<button class="mini-row" data-history="${r.id}"><span class="mini-icon">${icon(r.kind==="Meal"?"camera":r.kind==="Barcode"?"barcode":r.kind==="Menu"?"menu":"label")}</span><span class="mini-copy"><strong>${escapeHTML(r.title)}</strong><small>${escapeHTML(r.kind)} · ${new Date(r.timestamp).toLocaleDateString()}</small></span><span class="mini-state ${r.matches.some(x=>x.type==="match")?"danger":r.matches.length?"warning":"neutral"}" aria-label="${r.matches.some(x=>x.type==="match")?"Ingredient match":r.matches.length?"Possible exposure":"Unverified"}"></span><span aria-hidden="true">›</span></button>`).join("")+'</div>':'<div class="empty-recent"><span class="mini-icon">'+icon("history")+'</span><span><strong>No scans yet</strong><small>Your checks will appear here.</small></span></div>'}</section>`}
function profileCard(){const row=activeRow();return `<section class="panel profile-panel culinary-person"><div class="culinary-person-head"><span class="profile-orb${row?" personal-avatar theme-"+avatarTheme(row):""}">${row?escapeHTML(initials(row.name)):icon("profile")}</span><div><h2>${row?"Checking for "+escapeHTML(row.name):"Make it personal"}</h2><p>${row?"Private, synced profile":"Your personal allergy profile"}</p></div>${row?'<button class="text-link" data-page="account">Switch</button>':""}</div><div class="hr"></div><h3>${total()?"Your tracked allergens":"Set up your allergies"}</h3>${total()?'<div class="chips profile-chips">'+chips(all())+'</div>':'<p>Tell Suvali which ingredients you need to avoid.</p>'}<button class="secondary wide-action" data-page="profile">${total()?"Manage allergy preferences":"Choose your allergens"}</button>${cloud.available&&!cloud.user?'<button class="text-link" data-page="account">Create an account or sign in →</button>':""}<div class="privacy-foot">${icon("lock")} ${cloud.user?"Private AWS profile":"Stored on this device"}</div></section>`}
function demoLinks(){return `<div class="demo-strip"><span>Try an example</span><button class="text-link" data-action="guided-label">Demo label</button><button class="text-link" data-action="guided-menu">Demo menu</button></div>`}
const scanChoices=[["barcode","barcode","Barcode","Packaged products"],["photo","camera","Meal photo","Identify possible dishes"],["label","label","Ingredient label","Read the fine print"],["menu","menu","Dining Explorer","Scan or find a menu"]];
function homeView(){const row=activeRow();return `<div class="home-grid culinary-home"><section class="home-intro"><h1>What's on your plate?</h1><p>${row?"Hello, "+escapeHTML(row.name.split(/\s+/)[0])+". Let’s take a closer look at your food.":"Know your food. Know your allergens."}</p></section>
<section class="culinary-hero"><div class="culinary-hero-copy"><h2>Check before<br>you take a bite.</h2><p>Look up ingredients. Explore what might be in your meal.</p><button class="primary hero-action" data-page="choose">${icon("scan")} Scan your food</button></div><img src="assets/salad-bowl.jpg" alt="Fresh salad on a plate"></section>
<div class="culinary-home-profile">${profileCard()}</div>
<section class="culinary-shortcuts"><h2>Choose how to scan</h2><div class="culinary-tiles">${scanChoices.map(([key,ic,title,desc])=>`<button class="culinary-tile" data-mode="${key}"><span class="tile-symbol">${icon(ic)}</span><span class="tile-arrow" aria-hidden="true">→</span><strong>${title}</strong><small>${desc}</small></button>`).join("")}</div></section>
<div class="culinary-recent">${recentView()}</div>
<button class="culinary-travel" data-page="passport"><span class="travel-icon">${icon("passport")}</span><span><strong>Your allergy card</strong><small>Share your needs with the people preparing your food.</small></span><span class="travel-cta">Show allergy card →</span></button>
</div>${demoLinks()}<div id="result" class="result" aria-live="polite"></div>`}
function welcomeView(){return `<div class="welcome-culinary"><section class="welcome-photo"><img src="assets/salad-bowl.jpg" alt="Fresh salad"><h1>Good food.<br>Better awareness.</h1></section><section class="welcome-message"><h2>Eat with more information.</h2><p>Scan food and compare available ingredients with your allergy profile.</p>${cloud.available?'<button class="primary wide-action" data-action="begin-signup">Get started →</button>':""}<button class="secondary wide-action" data-page="scan">Continue as guest</button>${cloud.available?'<button class="text-link" data-page="account">Already have an account? Sign in</button>':""}<p class="hint">A scan is never a guarantee of safety.</p></section></div>`}
function chooseView(){return `<div class="choose-page"><div class="page-title"><h1>What are you checking?</h1><p>Choose the source you have in front of you.</p></div><div class="choose-grid">${scanChoices.map(([key,ic,title,desc])=>`<button class="choose-card" data-mode="${key}"><span class="tile-symbol">${icon(ic)}</span><span><strong>${title}</strong><small>${desc}</small></span><span aria-hidden="true">→</span></button>`).join("")}</div><button class="back-link" data-page="scan">← Back to home</button></div>`}
const taskInfo={barcode:["Check the package.","Look up a barcode and compare available ingredients with your profile.","Check the current label","Product databases may be incomplete or outdated. Compare these results with the package in your hands."],photo:["Take a closer look.","Identify a possible dish, then explore its typical ingredients.","What photos can tell us","Amazon Nova can suggest a dish and typical ingredients. A photo cannot confirm the actual recipe, hidden allergens or cross-contact."],label:["Read the fine print.","Photograph the ingredients and allergen statements for an instant check.","Check the original label","Compare extracted text with the original label, including contains and may-contain statements."],menu:["Dining Explorer.","Explore a menu before you order, whether you are dining out or planning ahead.","Ask about preparation","Menu descriptions may omit allergens and shared equipment. Confirm ingredient details with the food preparer."]};
function scanView(){if(home)return homeView();const info=taskInfo[mode]||taskInfo.barcode;return `<div class="task-layout culinary-task"><div class="task-return"><button class="back-link" data-page="choose">← Scan food</button></div><div class="task-title"><h1>${info[0]}</h1><p>${info[1]}</p></div><nav class="task-tabs" aria-label="Choose scan type">${modes.map(([k,i,t])=>`<button class="task-tab ${mode===k?"active":""}" data-mode="${k}" aria-pressed="${mode===k}">${icon(i)}<span>${t}</span></button>`).join("")}</nav><div class="task-body"><section class="panel scanner-panel" id="scanner">${scanForm()}</section><aside class="task-side"><section class="panel guidance-card"><span class="tile-symbol">${icon("info")}</span><h2>${info[2]}</h2><p>${info[3]}</p></section>${profileCard()}</aside><div id="result" class="result" aria-live="polite"></div></div>${demoLinks()}</div>`}
function captureArea(kind){
 const isMeal=kind==="photo",isMenu=kind==="menu",stem=isMeal?"food":isMenu?"menu":"label",what=isMeal?"meal":isMenu?"menu":"label",title=isMeal?"Take a meal photo":isMenu?"Take menu photo":"Take label photo";
 return `<div class="capture-card ${isMeal?"meal-capture":""}">${isMeal?'<img src="samples/pizza.jpg" alt="Example meal photo" class="capture-photo">':isMenu?'<div class="capture-illustration menu-example" aria-label="Illustrative menu"><div><h3>Lunch menu</h3><strong>Margherita pizza</strong><small>Tomato, mozzarella, basil</small><strong>Garden salad</strong><small>Greens, dressing, seeds</small><strong>Pasta primavera</strong><small>Seasonal vegetables, sauce</small></div></div>':'<div class="capture-illustration label-example"><img src="samples/label.png" alt="Illustrative synthetic ingredient label"></div>'}<div class="capture-content"><label class="capture-primary file-button" for="${stem}-capture">${icon("camera")} ${title}<input class="overlay-input" id="${stem}-capture" type="file" accept="image/*" capture="environment" aria-label="${title}"></label><label class="capture-upload file-button" for="${stem}-upload">${icon("upload")} Choose from photos<input class="overlay-input" id="${stem}-upload" type="file" accept="image/*" aria-label="Upload ${isMeal?'meal photo':isMenu?'menu photo':'ingredient label'}"></label></div></div><div class="capture-meta"><span>${icon("lock")} ${kind==="label"||kind==="menu"?"Device-first reading":novaEnabled()?"Cloud AI sends a resized photo to AWS; local mode stays on-device":"On-device processing"}</span>${isMeal?'<button class="text-link" data-action="sample-food">Analyze sample photo</button>':isMenu?'':'<button class="text-link" data-action="sample-ocr">Read sample label photo</button>'}</div>`;
}
function menuCapture(){
 return `<p class="hint">Photograph the whole menu page so names, descriptions and allergy notes are readable.</p><details class="label-settings"><summary>Reading options</summary><div class="field"><label for="ocr-language">Menu language</label><select id="ocr-language"><option value="eng">English</option><option value="por">Português</option><option value="spa">Español</option><option value="fra">Français</option><option value="deu">Deutsch</option><option value="ita">Italiano</option></select></div></details>${novaEnabled()?'<label class="label-fallback"><input id="menu-cloud-fallback" type="checkbox" checked><span><strong>Improve unclear menus with Nova</strong><small>Only sends a resized menu photo to AWS if device reading is insufficient. Turn off to keep photos on this device.</small></span></label>':'<p class="hint">Photos are read on this device.</p>'}${captureArea("menu")}<div id="previewArea"></div><div id="ocrTools" class="hidden label-processing"><div id="aiStatus" role="status" aria-live="polite"></div><button type="button" class="text-link" data-action="retry-menu">Read again</button></div>`;
}
function scanForm(){
 if(mode==="barcode")return `<div class="scanner-heading"><h2>Find a product</h2><p>Center the packaged food barcode in the camera view.</p></div><div class="barcode-stage"><div class="barcode-art" aria-hidden="true"><span class="scan-corner tl"></span><span class="scan-corner tr"></span><span class="scan-corner bl"></span><span class="scan-corner br"></span><div class="barcode-lines"></div><div class="scan-line"></div></div><button class="capture-primary" data-action="camera">${icon("camera")} Open camera</button><label class="capture-upload file-button" for="barcode-upload">${icon("upload")} Upload barcode photo<input class="overlay-input" id="barcode-upload" type="file" accept="image/*" aria-label="Upload barcode photo"></label></div><div class="divider-label"><span></span> Or enter the barcode number <span></span></div><form id="barcode-form" class="barcode-entry"><div class="field"><label class="sr-only" for="barcode">UPC / EAN barcode</label><input id="barcode" type="text" inputmode="numeric" pattern="[0-9]{8}|[0-9]{12,14}" placeholder="UPC / EAN / GTIN digits" required maxlength="14"></div><button class="primary" type="submit">Look up product</button></form><div class="scanner-foot"><span>Product data: Open Food Facts. Verify the current label.</span><button class="text-link" data-action="sample-barcode">Decode sample barcode photo</button></div>`;
 if(mode==="photo")return `<div class="scanner-heading"><h2>Tell us what you’re eating.</h2><p>Identify possible dishes, then check typical ingredients.</p></div>${captureArea("photo")}<div id="previewArea"></div><div id="photoTools" class="hidden processing-card">${novaEnabled()?'<div class="field"><label for="meal-hint">Food context (optional)</label><input id="meal-hint" maxlength="120" placeholder="e.g. sweet, savory, cooking method or cuisine" autocomplete="off" aria-describedby="meal-hint-help"><small id="meal-hint-help">Food details only; do not include personal information or allergy history.</small></div>':""}<button class="primary" data-action="recognize-food">${novaEnabled()?"Identify with Amazon Nova":"Identify possible dishes"}</button>${novaEnabled()?'<button class="secondary" data-action="recognize-local">Recognize on this device instead</button>':""}<div class="hint">${novaEnabled()?"Amazon Nova 2 Lite suggests dishes and typical ingredients, not verified ingredients. A resized photo is sent to AWS only when you choose cloud analysis. Guest scans have a shared daily limit; sign in for an individual quota.":"On-device Food-101 downloads a model on first use and can only suggest from 101 categories."}</div><div id="aiStatus" role="status"></div><div id="candidates" aria-live="polite"></div></div><div class="divider-label"><span></span> Or enter a dish name <span></span></div><form id="dish-form" class="dish-entry"><div class="field"><label for="dish" class="sr-only">Dish name or description</label><input id="dish" required type="text" placeholder="e.g. Pad Thai or acarajé"></div><button class="primary" type="submit">Investigate dish</button></form><div class="examples"><span class="hint">Try:</span>${DISHES.slice(0,3).map(d=>`<button class="example" data-dish="${escapeHTML(d.name)}">${escapeHTML(d.name)}</button>`).join("")}</div><p class="small-note">A photo cannot confirm actual ingredients or cross-contact. Confirm a dish name and verify ingredients with the preparer.</p>`;
 if(mode==="label")return `<div class="scanner-heading"><h2>Check ingredients</h2><p>Include the full ingredients list and any “contains” or “may contain” warnings in your photo.</p></div><details class="label-settings"><summary>Reading options</summary><div class="field"><label for="ocr-language">Label language</label><select id="ocr-language"><option value="eng">English</option><option value="por">Português</option><option value="spa">Español</option><option value="fra">Français</option><option value="deu">Deutsch</option><option value="ita">Italiano</option></select></div></details>${novaEnabled()?'<label class="label-fallback"><input id="label-cloud-fallback" type="checkbox" checked><span><strong>Improve unclear reads with Nova</strong><small>A resized photo is sent to AWS only if device reading is insufficient. Turn off to keep photos on this device.</small></span></label>':'<p class="hint">Photos are read on this device.</p>'}${captureArea("label")}<div id="previewArea"></div><div id="ocrTools" class="hidden label-processing"><div id="aiStatus" role="status" aria-live="polite"></div><button type="button" class="text-link" data-action="retry-label">Read again</button></div><details class="label-edit" id="label-edit"><summary>Enter or correct ingredients</summary><form id="label-form"><div class="field"><label for="ingredients">Ingredients &amp; allergen statements</label><textarea id="ingredients" required maxlength="16000" placeholder="Ingredients: … Contains: … May contain: …"></textarea></div><button class="primary wide-action" type="submit">Check ingredient text</button></form></details><div class="scanner-foot"><span>Always verify the original packaging.</span><button class="text-link" data-action="sample-label">Use sample label</button></div>`;
 const restaurant=menuSource==="restaurant";
 return `<div class="dining-entry"><div class="scanner-heading"><h2>What are you in the mood for?</h2><p>Review dishes against your active allergy profile.</p></div><div class="dining-source-switch" role="group" aria-label="Menu source"><button class="dining-source ${!restaurant?"active":""}" data-menu-source="camera" aria-pressed="${!restaurant}">${icon("camera")}<span><strong>Scan a menu</strong><small>At the restaurant</small></span></button><button class="dining-source ${restaurant?"active":""}" data-menu-source="restaurant" aria-pressed="${restaurant}">${icon("menu")}<span><strong>Find a restaurant</strong><small>Plan your meal</small></span></button></div>
 ${restaurant?`<div class="dining-find"><h3>Find the restaurant’s current menu</h3><form id="restaurant-search"><div class="field restaurant-autocomplete"><label for="restaurant-name">Restaurant name</label><div class="restaurant-search-input">${icon("search")}<input id="restaurant-name" maxlength="100" placeholder="Search for a restaurant" required autocomplete="off" ${placesEnabled()?'role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="restaurant-options" aria-describedby="places-status"':""}></div>${placesEnabled()?'<div id="restaurant-options" class="restaurant-options" role="listbox" aria-label="Restaurant locations" hidden></div><div class="restaurant-near-row"><button type="button" class="restaurant-near" id="restaurant-near">⌖ Search near me</button><a href="https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html" target="_blank" rel="noopener noreferrer">Amazon Location · data sources</a></div><p id="places-status" class="restaurant-status" role="status">Type a name to see suggestions. Add a city to narrow the search.</p>':""}</div><div class="field restaurant-location"><label for="restaurant-location">City or location <span class="restaurant-field-note">· fills automatically</span></label><input id="restaurant-location" maxlength="100" placeholder="City or branch address" required autocomplete="off"><div id="restaurant-selected" class="restaurant-selected" hidden></div></div><button type="submit" class="primary wide-action">Find menu online</button></form><p class="hint">Searches public menus with Amazon Nova. Results appear automatically. Confirm the branch, current ingredients and cross-contact with the restaurant. Allergy profiles stay out of searches. Nearby search shares an approximate location only if you opt in.</p><div id="restaurant-search-status" role="status" aria-live="polite"></div><button class="text-link" type="button" data-action="external-menu-search">Search the web manually ↗</button></div>`:`${menuCapture()}`}
 <details class="menu-manual" id="menu-edit"><summary>${restaurant?"Use or edit a menu manually":"Enter or correct menu text"}</summary><form id="menu-form">${restaurant?`<div class="field"><label for="dining-source-url">Official menu link (optional)</label><input id="dining-source-url" type="url" maxlength="500" placeholder="https://restaurant.example/menu"><button type="button" class="secondary" data-action="import-menu">Import menu text</button><p class="hint">Imports structured menu data when the website allows browser access. For PDFs or blocked sites, paste dishes below.</p><div id="dining-import-status" role="status"></div></div>`:""}<div class="field"><label for="ingredients">Menu items & descriptions</label><textarea id="ingredients" required maxlength="12000" placeholder="One dish per line, including sauces and ingredients…"></textarea></div><button class="primary wide-action" type="submit">${restaurant?"Update menu results":"Check menu text"}</button></form></details><div class="scanner-foot"><span>Menu findings are not a safety rating.</span><button class="text-link" data-action="sample-menu">Try sample menu</button></div></div>`;

}
function makeResult({title,source,kind,text="",matches=[],dishes=[],sourceUrl="",sourceRefs=[],questions=[],missing=false,demo=false,checked=all(),items=[]}){return {id:Date.now()+Math.random(),timestamp:new Date().toISOString(),title,source,kind,text,matches,dishes,sourceUrl,sourceRefs,questions,missing,demo,profile:checked,items}}
function showResult(r,record=true){last=r;if(record&&!r.demo&&profile.rememberHistory!==false){recordScan(r)}const target=$("#result");if(!target)return;
 const compact=r.kind==="Label"||r.kind==="Barcode";
 const direct=r.matches.filter(m=>m.type==="match"),poss=r.matches.filter(m=>m.type==="possible");
 const status=direct.length?"danger":poss.length||r.missing||!r.profile?.length?"warning":"neutral";
 const msg=direct.length?"Ingredient match found":poss.length?"Possible allergen exposure":!r.profile?.length?"Select an allergy profile to personalize results":r.missing?"Insufficient evidence":"No selected terms matched · safety unknown";
 const q=r.questions.length?r.questions:compact?["Does the current package list every ingredient, including any sub-ingredients?","Does the manufacturer disclose possible cross-contact with my allergens?"]:["Can you confirm all ingredients, including sauces, seasonings and garnishes?","Are equipment, utensils, fryers or preparation surfaces shared with my allergens?"];
 const coverage=(r.profile||[]).map(a=>{const m=r.matches.filter(x=>x.allergen===a);const label=m.some(x=>x.type==="match")?"Term match":m.length?"Possible":"Not established";return `<span class="coverage-chip ${m.some(x=>x.type==="match")?"danger":m.length?"warning":"neutral"}"><b>${escapeHTML(a)}</b> · ${label}</span>`}).join("");
 const evidenceRows=r.matches.map(m=>`<details class="evidence-detail"><summary><div><b>${escapeHTML(m.allergen)}</b><small>${escapeHTML(m.detail)}</small></div><span class="chip ${m.type==="match"?"danger":"warning"}">${m.type==="match"?"Match":"Possible"}</span></summary><div class="evidence-quotes">${(m.evidence||[]).map(e=>`<div><small>${escapeHTML(e.source)} · ${e.type==="match"?"Term match":"Possible"}</small><blockquote>${escapeHTML(e.excerpt)}</blockquote><span class="hint">Matched term: ${escapeHTML(e.term)}</span></div>`).join("")||escapeHTML(m.terms.join(", "))}</div></details>`).join("");
 const menuAssessment=r.kind==="Menu"?assessMenu(r.text,r.profile||[]):null;
 const menuItems=menuAssessment?.items||r.items||[];
 const menuCounts=menuAssessment?.counts;
 const menuWarnings=menuAssessment?.advisories?.length?'<div class="note menu-photo-warnings"><strong>Menu-wide allergy notes</strong><ul class="questions">'+menuAssessment.advisories.map(t=>'<li>'+escapeHTML(t)+'</li>').join("")+'</ul></div>':"";
 const menuUnassigned=menuAssessment?.unassigned?.length?'<details class="scanner-more"><summary>Text not matched to a dish · review</summary><p>These lines could not be confidently associated with one dish. Ask the kitchen about any flagged terms.</p><div class="ingredient">'+escapeHTML(menuAssessment.unassigned.join("\n"))+'</div></details>':"";

 const menuOverview=menuCounts?`<div class="dining-overview${!r.profile?.length?" no-profile":""}" aria-label="Menu evidence overview">${r.profile?.length?`<div class="dining-stat listed"><strong>${menuCounts.listed}</strong><span>Allergen listed</span></div><div class="dining-stat possible"><strong>${menuCounts.possible}</strong><span>Potential conflict</span></div><div class="dining-stat unconfirmed"><strong>${menuCounts.unconfirmed}</strong><span>No listed match</span></div>`:`<div class="dining-stat"><strong>${menuCounts.noProfile}</strong><span>Dishes awaiting your allergy profile</span></div>`}</div><p class="menu-evidence-note">These indicators describe available menu text, not food safety. Hidden ingredients and cross-contact may be unknown.</p>${menuAssessment.truncated?'<p class="note">Only the first 40 nonempty menu lines or 12,000 characters were checked. Analyze remaining pages separately.</p>':""}`:"";
 const itemRows=menuItems.map(item=>{
  const split=item.item.indexOf(" — "),name=split<0?item.item:item.item.slice(0,split),description=split<0?"":item.item.slice(split+3);
  const flagged=[...new Set(item.matches.map(m=>m.allergen))];
  const question=flagged.length?"Can the kitchen confirm whether this dish or its sauces contain "+flagged.join(", ")+"?":"Can the kitchen confirm the full ingredients, including sauces and garnishes?";
  return `<article class="menu-item" data-menu-state="${item.state||"unconfirmed"}"><div class="result-head"><div><h3>${escapeHTML(name)}</h3>${description?'<p class="menu-description">'+escapeHTML(description)+'</p>':""}</div><span class="chip ${item.state==="listed"?"danger":item.state==="possible"?"warning":"neutral"}">${escapeHTML(MENU_STATES[item.state]?.label||"Unknown")}</span></div><p class="menu-indicator-note">${escapeHTML(MENU_STATES[item.state]?.note||"Recipe not established; ask the restaurant.")}</p>${flagged.length?'<div class="chips">'+chips(flagged,item.state==="listed"?"danger":"warning")+'</div>':""}<div class="menu-ask"><strong>Ask the kitchen</strong><p>${escapeHTML(question)}</p></div>${item.questions.length?`<details><summary>More questions, including cross-contact</summary><ul class="questions">${item.questions.map(q=>"<li>"+escapeHTML(q)+"</li>").join("")}</ul></details>`:""}</article>`;
 }).join("");
 target.innerHTML=`<section class="panel culinary-result">${record&&r.kind==="Meal"&&photoURL?'<img class="result-meal-image" src="'+escapeHTML(photoURL)+'" alt="Photo submitted for this meal estimate">':""}<div class="result-head"><div><h2>${escapeHTML(r.title)}</h2><p>${escapeHTML(r.source)}</p></div><div class="result-meta"><span class="chip neutral">${r.demo?"Example":escapeHTML(r.kind)}</span><button class="text-link" data-action="new-scan">New scan</button></div></div><div class="status ${status}">${r.kind==="Menu"?r.profile?.length?"Menu findings · verify with restaurant":"Set up an allergy profile":msg}</div>${compact&&r.missing?'<p class="note scanner-inline-warning">Ingredient evidence is incomplete. Matches below may be useful, but missing information is not evidence of absence.</p>':""}${menuOverview}${r.kind==="Menu"&&r.source.includes("Partial reading")?'<div class="note scanner-inline-warning">Some menu text could not be read or grouped reliably. The findings cover only the extracted dishes. Check the original menu.</div>':""}${menuWarnings}${menuUnassigned}${r.kind==="Menu"&&Array.isArray(r.sourceRefs)&&r.sourceRefs.length?menuSourceLinks(r.sourceRefs):""}${r.kind==="Menu"&&!r.sourceRefs?.length&&safeMenuLink(r.sourceUrl)?'<p><a target="_blank" rel="noopener noreferrer" href="'+escapeHTML(safeMenuLink(r.sourceUrl))+'">Review the supplied menu source ↗</a></p>':""}<div class="result-summary" ${r.kind==="Menu"||compact?'hidden':""}><div><strong>${new Set(direct.map(m=>m.allergen)).size}</strong><span>Matched allergens</span></div><div><strong>${new Set(poss.map(m=>m.allergen)).size}</strong><span>Possible exposures</span></div><div><strong>${r.profile?.length||0}</strong><span>Allergens checked</span></div></div><div class="hint">Profile checked: ${r.profile?.length?escapeHTML(r.profile.join(", ")):"No allergens selected"}</div><div class="coverage">${coverage}</div>${!r.profile?.length?'<button class="primary" data-page="profile">Set up my allergies</button>':""}${itemRows?'<div class="hr"></div><h3>Menu · ' + menuItems.length + ' dishes</h3><p>Each dish includes its allergen indicator and a question for the kitchen.</p><div class="dining-filters" role="group" aria-label="Filter menu items"'+(!r.profile?.length?' hidden':'')+'><button class="secondary active" data-dining-filter="all" aria-pressed="true">All dishes</button><button class="secondary" data-dining-filter="unconfirmed" aria-pressed="false">No listed match</button><button class="secondary" data-dining-filter="possible" aria-pressed="false">Potential</button><button class="secondary" data-dining-filter="listed" aria-pressed="false">Listed</button></div><div id="menu-filter-empty" class="hint hidden" role="status">No menu items match this filter.</div><div class="menu-items">'+itemRows+'</div>':""}${evidenceRows?(compact?'<details class="scanner-more"><summary>Why these allergens were flagged</summary>'+evidenceRows+'</details>':'<div class="section-head"><h3>Why these terms were flagged</h3></div>'+evidenceRows):""}
 ${r.dishes.map(d=>`<div class="hr"></div><h3>${escapeHTML(d.name)}</h3><p>${escapeHTML(d.region)} · Typical recipe, not this meal's confirmed recipe</p><div class="ingredient">${escapeHTML(d.ingredients)}</div>`).join("")}
 ${r.text?(r.kind==="Menu"?'<details class="menu-raw"><summary>Show retrieved menu text</summary><div class="ingredient">'+escapeHTML(r.text)+'</div></details>':'<div class="hr"></div><h3>' +(r.kind==="Label"?"Ingredients & allergen statements":r.kind==="Barcode"?"Product ingredients & allergen data":"Source text")+'</h3><div class="ingredient">'+escapeHTML(r.text)+'</div>'):""}
 ${r.sourceUrl&&/^https:\/\/[^/]*openfoodfacts\.org\//i.test(r.sourceUrl)?'<p style="margin-top:12px"><a target="_blank" rel="noopener noreferrer" href="'+escapeHTML(r.sourceUrl)+'">Open product database record</a></p>':""}
 ${r.kind==="Label"?'<div class="scanner-result-actions"><button class="secondary" data-action="edit-label">Correct extracted text</button><p class="hint">Compare the full ingredient list and warnings on the package. Automatic reading can miss words.</p></div>':r.kind==="Barcode"?'<div class="scanner-result-actions"><button class="'+(r.missing?'primary':'secondary')+'" data-mode="label">Scan the actual ingredient label</button><p class="hint">Database records can be incomplete or outdated.</p></div>':r.kind==="Menu"&&menuSource==="camera"?'<div class="scanner-result-actions"><button class="secondary" data-action="edit-menu">Correct menu text</button></div>':""}${compact?'<details class="scanner-more"><summary>Verification questions and report</summary>':'<div class="hr"></div><h3>Questions to verify</h3>'}<ul class="questions">${q.map(s=>'<li>'+escapeHTML(s)+'</li>').join("")}</ul><div class="actions"><button class="secondary" data-action="copy-questions">Copy questions</button><button class="secondary" data-action="copy-report">Copy evidence report</button></div>${compact?"</details>":""}<div class="note"><strong>Do not use this result as a safety determination.</strong> Ingredient lists may be incomplete, food preparation varies and cross-contact cannot be determined by these tools. Verify the current packaging or ask the manufacturer/preparer. If unsure, do not eat the food. <a href="https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label" target="_blank" rel="noopener">FDA guidance</a>.</div></section>`;
 if(record){target.scrollIntoView({behavior:"smooth",block:"start"});refreshRecent();}
}
function refreshRecent(){const holder=document.querySelector(".recent-panel");if(!holder)return;const fresh=document.createElement("div");fresh.innerHTML=recentView();const updated=fresh.querySelector(".recent-panel");if(updated)holder.replaceWith(updated)}
function analyzeLabel(raw,demo=false,automatic=null){
 const parsed=automatic?null:isolateLabel(raw);
 const filtered=automatic?raw:parsed.hasIngredients?parsed.text:raw.trim();
 const r=makeResult({title:demo?"Sample ingredient label":"Ingredient label check",source:demo?"Synthetic label · not a real product":automatic?(automatic.source==="nova"?"Amazon Nova fallback":automatic.source==="device+nova"?"Device and Nova reading":"On-device OCR")+" · provisional text": "Entered label text · not independently verified",kind:"Label",text:filtered,matches:readLabel(filtered,profile.selected,profile.custom),missing:automatic?automatic.incomplete:!filtered.trim()||(!parsed.hasIngredients&&parsed.hasAdvisory&&parsed.text===filtered),demo});showResult(r);
}
async function runLabelScan({local=extractText,fallback=analyzeNova,enabled=novaEnabled}={}){
 if(!photoURL||mode!=="label"||!$("#aiStatus"))return;
 const request=++aiRequest,url=photoURL,lang=$("#ocr-language")?.value||"eng",allowCloud=()=>enabled()&&!!$("#label-cloud-fallback")?.checked;
 const active=()=>request===aiRequest&&page==="scan"&&mode==="label"&&!!$("#aiStatus");
 const update=t=>{if(active())$("#aiStatus").textContent=t};
 const retry=document.querySelector('[data-action="retry-label"]');if(retry)retry.disabled=true;
 last=null;$("#result").replaceChildren();$("#ingredients").value="";
 try{
  const read=await readLabelPhoto({local:()=>local(url,lang,update,{timeoutMs:25000}),cloud:()=>fallback({url,kind:"label",client:cloud.user?client:null,onProgress:update}),allowCloud,isCurrent:active,onProgress:update});
  if(!read||!active())return;
  $("#ingredients").value=read.text;ocrTextFromPhoto=!!read.text;
  update(!read.text?"Could not isolate ingredients. Retake a close-up or enter the label text.":read.incomplete?"Partial or unclear reading. Review the original label and correct any missing text.":read.source==="nova"?"Read with Nova after an unclear device scan. Check against the package.":"Read on your device. Check against the package.");
  if(read.cloudFailed)update("Cloud fallback unavailable. "+$("#aiStatus").textContent);
  if(read.text)analyzeLabel(read.text,mediaExample,read);
  else{$("#label-edit").open=true;$("#result").innerHTML='<section class="panel"><h3>Ingredients not readable</h3><div class="status warning">Insufficient evidence</div><p>No ingredient conclusion was made. Retake a close photo showing the ingredients and allergen warnings, or enter them manually.</p></section>'}
 }finally{if(retry?.isConnected)retry.disabled=false}
}
async function runMenuScan({local=extractText,fallback=analyzeNova,enabled=novaEnabled}={}){
 if(!photoURL||mode!=="menu"||menuSource!=="camera"||!$("#aiStatus"))return;
 const request=++aiRequest,url=photoURL,lang=$("#ocr-language")?.value||"eng",allowCloud=()=>enabled()&&!!$("#menu-cloud-fallback")?.checked;
 const active=()=>request===aiRequest&&page==="scan"&&mode==="menu"&&menuSource==="camera"&&!!$("#aiStatus");
 const update=t=>{if(active())$("#aiStatus").textContent=t};
 const retry=document.querySelector('[data-action="retry-menu"]');if(retry)retry.disabled=true;
 last=null;$("#result").replaceChildren();$("#ingredients").value="";
 try{
  const r=await readMenuPhoto({local:()=>local(url,lang,update,{timeoutMs:25000}),cloud:()=>fallback({url,kind:"menu",client:cloud.user?client:null,onProgress:update}),allowCloud,isCurrent:active,onProgress:update});
  if(!r||!active())return;
  $("#ingredients").value=r.text;ocrTextFromPhoto=!!r.text;
  update(!r.items.length?"Could not separate the menu dishes. Retake a clear photo or enter the dish names and descriptions.":r.partial?"Partial reading. Compare with the original menu; some dishes or text may be missing.":r.source==="nova"?"Read with Nova after an unclear device scan. Check the original menu.":"Read on your device. Check the original menu.");
  if(r.cloudFailed)update("Cloud fallback unavailable. "+$("#aiStatus").textContent);
  if(r.items.length)analyzeMenu(r.text,mediaExample,all(),r);
  else{$("#menu-edit").open=true;$("#result").innerHTML='<section class="panel"><h3>Menu items not readable</h3><div class="status warning">Insufficient evidence</div><p>No dish conclusion was made. Try a closer photo of one menu column, or enter each dish and its description on a separate line.</p></section>'}
 }finally{if(retry?.isConnected)retry.disabled=false}
}
function analyzeDish(raw,demo=false){const a=investigateNovaDish(raw,selectedNova,profile.selected,profile.custom);const hasNova=selectedNova&&selectedNova.label.trim().toLowerCase()===raw.trim().toLowerCase();const r=makeResult({title:a.dishes.length===1?a.dishes[0].name:"Prepared meal review",source:hasNova?"Amazon Nova 2 Lite · user-confirmed dish name · typical ingredients are unverified":a.dishes.length?"Illustrative recipe reference · actual ingredients unverified":"No supported recipe match · actual ingredients unknown",kind:"Meal",text:raw,matches:a.results,dishes:a.dishes,questions:[...new Set(a.dishes.flatMap(d=>d.questions))],missing:true,demo});showResult(r)}
function safeMenuLink(url){try{return publicMenuURL(url)}catch{return ""}}
 function analyzeMenu(raw,demo=false,checked=all(),automatic=null){
  const a=assessMenu(raw,checked),items=a.items;
  if(!items.length){toast("Enter a menu item.");return}
  const isRestaurant=!demo&&menuSource==="restaurant";
  const sourceUrl=isRestaurant?safeMenuLink($("#dining-source-url")?.value):"";
  if(isRestaurant&&$("#dining-source-url")?.value&&!sourceUrl){toast("Enter a public HTTPS menu link or clear the link.");return}
  const name=isRestaurant?($("#restaurant-name")?.value||"").trim().slice(0,100):"";
  const loc=isRestaurant?($("#restaurant-location")?.value||"").trim().slice(0,100):"";
  // Places Label results are for single-use display; do not save the selected listing in scan history.
  const selectedListing=isRestaurant&&$("#restaurant-selected")?.hidden===false;
  const title=groundedMenu?.restaurant||(selectedListing?"Restaurant menu investigation":name?name+(loc?" · "+loc:""):"Menu investigation");
  showResult(makeResult({title,source:demo?"Illustrative menu · not a real restaurant":isRestaurant?groundedMenu?("Web-retrieved menu"+(raw!==groundedMenu.text?" · edited descriptions":"")+" · "+groundedMenu.location+" · "+(groundedMenu.scope==="chain-wide"?"Chain-wide menu; branch not verified":"Suggested location; confirm branch")+" · Recipes unverified"+(menuRetrievedLabel(groundedMenu)?" · "+menuRetrievedLabel(groundedMenu):"")):"Supplied restaurant menu · source and recipes unverified":automatic?(automatic.source==="nova"?"Amazon Nova after device read":"On-device menu OCR")+(automatic.partial?" · Partial reading":"")+" · Verify original menu":"User-supplied menu · actual recipes unverified",sourceUrl,sourceRefs:isRestaurant&&groundedMenu?groundedMenu.sources:[],kind:"Menu",text:String(raw).slice(0,12000),matches:items.flatMap(i=>i.matches),items,questions:[...new Set(items.flatMap(i=>i.questions))],missing:true,demo,checked}))
 }
 function menuRetrievedLabel(menu){
  if(!Number.isInteger(menu?.retrievedAt))return "";
  const stamp=new Date(menu.retrievedAt*1000).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"});
  return (menu.cacheStatus==="hit"?"Recently retrieved menu · ":"Retrieved · ")+stamp;
 }
 function menuSourceLinks(sources){
  const links=sources.map(citationURL).filter(Boolean).map(url=>'<a href="'+escapeHTML(url)+'" target="_blank" rel="noopener noreferrer">'+escapeHTML(new URL(url).hostname)+' · View source ↗</a>');
  if(!links.length)return "";
  return '<div class="dining-citations"><strong>Menu sources ('+links.length+')</strong>'+links[0]+(links.length>1?'<details><summary>Other cited sources</summary>'+links.slice(1).join("")+'</details>':"")+'</div>';
 }
 async function findRestaurantMenu(form,{lookup=lookupRestaurant}={}){
  const button=form.querySelector('button[type="submit"]'),status=$("#restaurant-search-status"),name=$("#restaurant-name").value.trim(),loc=$("#restaurant-location").value.trim();
  if(button.disabled)return;
  const request=++scanRequest;
  groundedMenu=null;$("#ingredients").value="";$("#dining-source-url").value="";$("#dining-import-status").textContent="";last=null;$("#result").innerHTML="";
  button.disabled=true;status.textContent="Finding a public menu with Amazon Nova…";
  try{
   const result=normalizeLookup(await lookup({name,location:loc,client:cloud.user?client:null}));
   if(request!==scanRequest||!button.isConnected)return;
   if(!result){status.textContent="No cited menu was found for this location. Try a more specific branch, search manually, or photograph the menu.";return}
   groundedMenu=result;
   $("#ingredients").value=result.text;
   status.textContent=result.count+" dishes retrieved · results below.";
   // One search action: show evidence immediately without marking it verified.
   analyzeMenu(result.text);
  }catch(e){if(request===scanRequest&&button.isConnected)status.textContent=e?.message||"Live lookup failed. Try manual menu entry."}
  finally{if(button.isConnected)button.disabled=false}
 }
 function clearMenuProvenance(){
   const hadMenu=!!groundedMenu||!!last;
   groundedMenu=null;last=null;$("#result")?.replaceChildren();
   if(hadMenu){$("#restaurant-search-status").textContent="Search details changed. Find the new menu.";$("#ingredients").value="";$("#dining-source-url").value="";}
 }
 async function importRestaurantMenu(button){
  const field=$("#dining-source-url"),status=$("#dining-import-status");
  if(!field||!status)return;
  const request=++scanRequest;groundedMenu=null;last=null;$("#result")?.replaceChildren();$("#ingredients").value="";$("#restaurant-search-status").textContent="";button.disabled=true;status.textContent="Checking the public menu for structured dish descriptions…";
  try{const imported=await importPublicMenu(field.value);if(request!==scanRequest||!button.isConnected)return;field.value=imported.url;$("#ingredients").value=imported.text;status.textContent="Menu descriptions imported · results below.";analyzeMenu(imported.text)}
  catch(e){if(request===scanRequest&&button.isConnected)status.textContent="Could not import automatically. Open the official menu in your browser and paste the dish descriptions here. "+(e?.message||"")}
  finally{if(button.isConnected)button.disabled=false}
 }
function guidedDemo(kind){menuSource="camera";resetMedia();page="scan";location.hash="scan";home=false;mode=kind;last=null;render();const raw=kind==="menu"?SAMPLE_MENU:DEMO_LABEL;$("#ingredients").value=raw;if(kind==="menu")analyzeMenu(raw,true,DEMO_PROFILE);else showResult(makeResult({title:"Sample chocolate snack",source:"Fictional label · sample profile · not a real product",kind:"Label",text:raw,matches:readLabel(raw,DEMO_PROFILE),demo:true,checked:DEMO_PROFILE}));}
function canUseOCR(){if(ocrNeedsReview&&!$("#ocr-confirm")?.checked){toast("Review and confirm the extracted text first.");$("#ocr-confirm")?.focus();return false}return true}
async function barcodePhoto(file,demo=false){
 if(!validImage(file))return;
 const req=++scanRequest;last=null;const url=URL.createObjectURL(file);
 $("#result").innerHTML='<section class="panel"><h3>Reading barcode photo…</h3><p>Decoding on this device. Your image is not uploaded.</p></section>';
 try{
  const code=await decodeBarcodeImage(url);
  if(req!==scanRequest||mode!=="barcode"||page!=="scan")return;
  $("#barcode").value=code;barcode(code,demo,"Photo decoded · ");
 }catch(e){
  if(req===scanRequest&&page==="scan"&&mode==="barcode")$("#result").innerHTML='<section class="panel"><h3>Barcode could not be read</h3><div class="status warning">No product identified</div><p>'+escapeHTML(e.message==="Multiple barcodes found"?"More than one code was found. Crop the image to one package barcode.":"Try a clear, well-lit, tightly framed UPC or EAN barcode, or enter the printed digits manually.")+'</p><button class="secondary" data-action="camera">Try live camera</button></section>';
 }finally{URL.revokeObjectURL(url)}
}
function validImage(file){
 if(!file||(!file.type.startsWith("image/")&&!/\.(jpe?g|png|webp|heic|heif|avif|gif)$/i.test(file.name||""))){toast("Choose a photo (JPEG, PNG or WebP).");return false}
 if(file.size>20*1024*1024){toast("Choose an image under 20 MB.");return false}
 return true;
}
async function sampleMedia(type,button){
 const paths={barcode:"barcode.png",food:"pizza.jpg",ocr:"label.png"};
 const request=++aiRequest,originalMode=mode;
 button.disabled=true;
 try{
  const response=await fetch("./samples/"+paths[type]);if(!response.ok)throw Error("Sample unavailable");
  const blob=await response.blob();
  if(request!==aiRequest||mode!==originalMode||page!=="scan")return;
  const file=new File([blob],paths[type],{type:blob.type});
  if(type==="barcode")await barcodePhoto(file,true);
  else{const uploaded=await upload(file,type==="ocr",true);if(uploaded&&type!=="ocr"&&page==="scan"&&mode===originalMode){const btn=document.querySelector(type==="food"?'[data-action=recognize-food]':'[data-action=extract-text]');if(btn&&!btn.disabled&&photoURL)await runLocalAI(type==="food"?"food":"ocr",btn)}}
 }catch(e){toast("Sample unavailable. Choose your own photo instead.")}
 finally{if(button.isConnected)button.disabled=false}
}
function reportText(r){return ["Suvali evidence report — NOT a safety determination",r.title,r.source,"Profile checked: "+(r.profile||[]).join(", "), "Date: "+r.timestamp,...r.matches.map(m=>m.allergen+": "+m.type+" | "+m.detail+" | "+(m.evidence||[]).map(e=>e.source+": "+e.excerpt).join("; ")), "Always verify current ingredients and cross-contact with the manufacturer or preparer."].join("\n")}

async function barcode(code,demo=false,prefix=""){
 code=String(code).trim();if(!validGTIN(code)){const expanded=expandUPCE(code);if(expanded){$("#barcode").value=expanded;code=expanded;prefix="UPC-E expanded · "}else{scanRequest++;last=null;$("#result").innerHTML='<section class="panel"><h3>Check the barcode digits</h3><div class="status warning">Invalid product barcode</div><p>Enter a valid UPC, EAN or GTIN printed on the package. Check for missing digits or scan the barcode again.</p></section>';return}}
 const request=++scanRequest;last=null;const out=$("#result");out.innerHTML='<section class="panel"><h3>Searching product database…</h3><p>Looking up barcode '+escapeHTML(code)+'</p></section>';
 const active=()=>request===scanRequest&&page==="scan"&&mode==="barcode";
 try{
  const p=await lookupProduct(code);if(!active())return;
  if(!p){out.innerHTML='<section class="panel"><h3>Product not found</h3><div class="status warning">Insufficient evidence</div><p>No matching product record was returned. Scan the ingredients on the real package instead.</p><button class="primary" data-mode="label">Scan ingredient label</button></section>';return}
  const displayTags=tags=>tags.map(t=>t.replace(/^[a-z]{2}:/i,"").replaceAll("-"," ")).join(", ");
  const r=makeResult({title:p.name||"Product "+code,source:prefix+(p.brand?p.brand+" · ":"")+"Open Food Facts · crowdsourced product data",kind:"Barcode",demo,text:["Barcode: "+code,p.ingredient||"Ingredient list not available.",p.tags.length?"Database allergen tags: "+displayTags(p.tags):"",p.traces.length?"Database trace tags: "+displayTags(p.traces):""].filter(Boolean).join("\n"),matches:readLabel(p.ingredient,profile.selected,profile.custom,p.tags,p.traces),sourceUrl:"https://world.openfoodfacts.org/product/"+p.code,missing:p.missing});
  showResult(r);
 }catch(e){if(!active())return;out.innerHTML='<section class="panel"><h3>Lookup unavailable</h3><div class="status warning">Could not verify product data</div><p>The database request failed or timed out. No ingredient conclusion was made.</p><div class="actions"><button class="secondary" data-action="retry-barcode">Try again</button><button class="primary" data-mode="label">Scan ingredient label</button></div></section>'}
}
function profileView(){return `<div class="page-title"><h1>What do you avoid?</h1><p>Choose the allergens Suvali should check for. ${cloud.user?"Your selections sync to your private cloud profile.":"Your selections stay on this device."}</p></div><section class="panel"><h3>U.S. major food allergens</h3><p>Choose all that apply. This is a tracking preference, not a diagnosis.</p><div class="selected-count" aria-live="polite">${total()} selected</div><div class="allergen-grid">${MAJOR.map(a=>`<button class="allergen-toggle" data-allergen="${escapeHTML(a)}" aria-pressed="${profile.selected.includes(a)}">${escapeHTML(a)} <span>${profile.selected.includes(a)?"✓":"+"}</span></button>`).join("")}</div><div class="hr"></div><h3>Additional ingredient groups</h3><p>Optional tracking; not part of the nine U.S. major allergen groups.</p><div class="allergen-grid">${ADDITIONAL.map(a=>`<button class="allergen-toggle" data-allergen="${escapeHTML(a)}" aria-pressed="${profile.selected.includes(a)}">${escapeHTML(a)} <span>${profile.selected.includes(a)?"✓":"+"}</span></button>`).join("")}</div><div class="hr"></div><h3>Other allergies</h3><p>Add a specific ingredient. Custom entries use exact term matching and may miss synonyms.</p><form id="custom-form"><div class="field"><label for="custom">Ingredient name</label><input type="text" id="custom" required maxlength="60" placeholder="e.g. mustard"></div><button class="secondary" type="submit">Add ingredient</button></form><div class="chips">${profile.custom.map(a=>`<button class="chip" data-remove="${escapeHTML(a)}" style="border:0">${escapeHTML(a)} ×</button>`).join("")}</div><div class="hr"></div><label class="review-check"><input type="checkbox" id="remember-history" ${profile.rememberHistory!==false?"checked":""}> ${cloud.user?"Save investigations to this cloud profile":"Save investigations on this device"}</label><p class="hint">History can contain sensitive information. Turning this off prevents new history entries; clear old entries separately.</p><div class="actions"><button data-page="scan" class="primary">Done · back to scan</button><button class="danger" data-action="clear-profile">Reset profile</button></div></section>`}
function historyView(){const matches=history.filter(r=>r.matches.some(x=>x.type==="match")).length;const possible=history.filter(r=>!r.matches.some(x=>x.type==="match")&&r.matches.length).length;return `<div class="page-title"><h1>Your food diary.</h1><p>Review past evidence for this profile. Findings reflect the information available at scan time.</p></div><section class="panel history-panel"><div class="history-metrics"><div><strong>${history.length}</strong><span>Total saved</span></div><div><strong>${matches}</strong><span>Ingredient matches</span></div><div><strong>${possible}</strong><span>Possible exposures</span></div></div><div class="result-head"><h3>Saved investigations</h3>${history.length?'<button class="text-link" data-action="clear-history">Clear history</button>':""}</div>${history.length?`<div class="history-tools"><div class="field"><label for="history-search">Search history</label><input id="history-search" type="text" placeholder="Search food or allergens"></div><div class="field"><label for="history-filter">Filter results</label><select id="history-filter"><option value="all">All results</option><option value="match">Ingredient matches</option><option value="possible">Possible exposure</option><option value="unknown">Not verified</option><option value="kind:Barcode">Barcode</option><option value="kind:Meal">Meal photo</option><option value="kind:Label">Ingredient label</option><option value="kind:Menu">Menu</option></select></div></div>`:""}<div class="table-list">${history.length?'<div class="history-table-head" aria-hidden="true"><span>Food / scan</span><span>Source</span><span>Result</span><span>Checked</span></div>':""}${history.length?history.map(r=>{const state=r.matches.some(x=>x.type==="match")?"match":r.matches.length?"possible":"unknown";return `<button class="history-row" data-history="${r.id}" data-history-state="${state}" data-kind="${escapeHTML(r.kind)}" data-search="${escapeHTML([r.title,r.kind,...(r.profile||[]),...r.matches.map(m=>m.allergen)].join(" ").toLowerCase())}"><span class="history-type">${icon(r.kind==="Meal"?"camera":r.kind==="Barcode"?"barcode":r.kind==="Menu"?"menu":"label")}</span><span class="history-name"><b>${escapeHTML(r.title)}</b><small>${escapeHTML(r.kind)} · ${new Date(r.timestamp).toLocaleDateString()}</small></span><span class="history-source">${escapeHTML(r.kind)}</span><span class="chip ${state==="match"?"danger":state==="possible"?"warning":"neutral"}">${state==="match"?"Listed match":state==="possible"?"Possible":"Not verified"}</span><span class="history-date">${escapeHTML(new Date(r.timestamp).toLocaleDateString())}</span><span aria-hidden="true">›</span></button>`}).join(""):'<div class="empty"><span class="empty-icon">'+icon("history")+'</span><h3>No scans yet</h3><p>Your saved ingredient checks will appear here.</p><button class="primary" data-page="scan">Scan your first food →</button></div>'}</div><p id="history-no-match" class="empty hidden">No scans match these filters.</p><div id="history-result" class="result"></div></section>`}
function filterHistory(){const query=($("#history-search")?.value||"").trim().toLowerCase(),state=$("#history-filter")?.value||"all";let count=0;document.querySelectorAll(".history-row").forEach(row=>{const visible=(state==="all"||row.dataset.historyState===state||(state.startsWith("kind:")&&row.dataset.kind===state.slice(5)))&&(!query||row.dataset.search.includes(query));row.classList.toggle("hidden",!visible);if(visible)count++});$("#history-no-match")?.classList.toggle("hidden",count>0||!history.length)}
document.addEventListener("input",e=>{if((mode==="label"||mode==="menu"&&menuSource==="camera")&&e.target.id==="ingredients"){aiRequest++;last=null;$("#result")?.replaceChildren();if($("#aiStatus"))$("#aiStatus").textContent="Text edited; check this text to update the findings."}if(mode==="barcode"&&e.target.id==="barcode"){scanRequest++;last=null;$("#result")?.replaceChildren()}if(mode==="menu"&&menuSource==="restaurant"&&["restaurant-name","restaurant-location","dining-source-url","ingredients"].includes(e.target.id)){
 scanRequest++;if(["restaurant-name","restaurant-location"].includes(e.target.id)){clearMenuProvenance();if($("#restaurant-search-status")?.textContent.startsWith("Finding"))$("#restaurant-search-status").textContent="Search changed; submit again.";}
 if(e.target.id==="dining-source-url"&&groundedMenu){groundedMenu=null;$("#restaurant-search-status").textContent="Source changed. Review the new source and descriptions.";}if(["dining-source-url","ingredients"].includes(e.target.id)&&last){last=null;$("#result")?.replaceChildren();$("#restaurant-search-status").textContent="Menu details changed. Update menu results to check the edited text.";}
 }if(e.target.id==="history-search")filterHistory();if(e.target.id==="rename-profile"){document.querySelectorAll(".avatar-choice-label .personal-avatar").forEach(a=>a.textContent=initials(e.target.value))}});document.addEventListener("change",e=>{if(e.target.id==="history-filter")filterHistory()});
function passportView(){const row=activeRow(),lang=cardLanguage(row);return `<div class="page-title passport-page-title"><h1>Your dining card.</h1><p>A simple way to communicate your food allergies to the person preparing your meal.</p></div><div class="culinary-passport"><section class="passport-preview" aria-label="Allergy card preview"><div id="passport-output"></div></section><section class="panel passport-controls"><h2>Make it yours</h2><p class="passport-control-intro">Choose a language, then show or share your card at the table.</p><div class="field"><label for="language">Card language</label><select id="language"><option value="en" ${lang==="en"?"selected":""}>English</option><option value="pt" ${lang==="pt"?"selected":""}>Português (Brasil)</option><option value="es" ${lang==="es"?"selected":""}>Español</option></select></div>${row?`<label class="passport-name-toggle"><input id="passport-name-toggle" type="checkbox" checked><span><strong>Include profile name</strong><small>Turn off for a more private card.</small></span></label>`:""}<div class="actions passport-actions"><button class="primary" data-action="present-card"><span class="icon icon-passport" aria-hidden="true"></span> Show to restaurant</button><div class="passport-share-row"><button class="secondary" data-action="copy-card">Copy card text</button><button class="secondary" data-action="print-card">Print / save PDF</button></div><button class="text-link passport-edit" data-page="profile">Edit allergens →</button></div><p class="passport-control-note"><span class="icon icon-info" aria-hidden="true"></span><span>Translations are not professionally reviewed. Untranslated items retain their original wording. Verify the text with a fluent speaker before sharing.</span></p></section></div><dialog id="passport-present-dialog" class="passport-present-dialog" aria-label="Present allergy card"><div class="passport-dialog-bar"><strong>Show to restaurant</strong><button class="secondary passport-close" aria-label="Close allergy card" data-action="close-card">×</button></div><div id="passport-present-output"></div></dialog>`}
function selectedCard(){return allergyCardData(profile,$("#language")?.value||"en",$("#passport-name-toggle")?.checked?activeRow()?.name:"")}
function cardText(){return allergyCardText(selectedCard())}
function updatePassport(){const data=selectedCard(),output=$("#passport-output");if(!output)return;output.innerHTML=allergyCardHTML(data);for(const b of document.querySelectorAll("[data-action=present-card],[data-action=copy-card],[data-action=print-card]"))b.disabled=!data.rows.length;}
function presentPassport(){if(!total())return;const dialog=$("#passport-present-dialog");if(!dialog||dialog.open)return;$("#passport-present-output").innerHTML=allergyCardHTML(selectedCard(),{edit:false});dialog.showModal();}
function closePassport(){const d=$("#passport-present-dialog");if(d?.open)d.close();$("#passport-present-output")?.replaceChildren();}
function aboutView(){return `<div class="page-title"><h1>About Suvali</h1><p>Explore food information without confusing missing evidence with safety.</p></div><section class="panel"><h3>What Suvali can do</h3><button class="text-link" data-page="welcome">Explore the welcome screen →</button><ul class="source-list"><li>Find restaurant locations with <a href="https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html" target="_blank" rel="noopener">Amazon Location Service</a>. Your search text and, only if you choose nearby search, coarse location are sent to AWS. Suggestions are used in the current form, not stored in a permanent places directory. Review the exact restaurant and branch before using its menu.</li><li>Retrieve available product details by barcode from <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener">Open Food Facts</a>.</li><li>Match selected allergens against label terms and advisory warnings using a limited dictionary.</li><li>Suggest possible dishes and typical ingredients with Amazon Nova 2 Lite for guests and signed-in accounts, subject to usage limits; on-device Food-101 remains a fallback. Label photos are read on-device first; if enabled, only inadequate reads use Nova. Menu photos also use device-first reading with optional Nova fallback. Review the actual text and confirm dish names.</li><li>Store guest selections and optional scan history in local browser storage, or sync individual and family profiles to AWS after verified sign-in. New cloud profiles have history disabled by default. No food photos are saved to the cloud database. Choosing Amazon Nova or enabling label fallback sends a resized photo to AWS Bedrock for analysis when needed; no photo is deliberately stored by Suvali, and the allergy profile stays out of the model request. Optional food context is sent with the image. Guest limits use a daily pseudonymous network identifier; raw network addresses are not stored by Suvali in the usage table. On-device mode never uploads the photo. Barcode numbers are sent to Open Food Facts; third-party model and OCR assets are downloaded from external providers. Local storage is not encrypted by this app.</li></ul><h3>What it cannot do</h3><ul class="source-list"><li>Verify the actual ingredients of a prepared meal, cross-contact, product changes or manufacturing conditions.</li><li>Verify a meal from a photograph. Nova can misidentify food, misread text and invent typical ingredients; Food-101 is limited to 101 categories. Neither establishes actual ingredients or allergen absence. Illustrative recipe references are not exhaustive or clinically reviewed.</li><li>Guarantee that barcode or OCR recognition succeeds. Always compare extracted text with the original label. The dictionary is incomplete and not clinically validated.</li><li>Provide a food safety clearance or replace clinician guidance.</li></ul><h3>Sources and tools</h3><ul class="source-list"><li><a href="https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label" target="_blank" rel="noopener">FDA: Have Food Allergies? Read the Label</a></li><li><a href="https://aws.amazon.com/bedrock/nova/" target="_blank" rel="noopener">Amazon Nova 2 Lite</a> · cloud photo and text understanding; results must be verified.</li><li><a href="https://huggingface.co/onnx-community/swin-finetuned-food101-ONNX" target="_blank" rel="noopener">Food-101 classification model</a> · Apache-2.0, limited to trained categories.</li><li><a href="https://github.com/naptha/tesseract.js" target="_blank" rel="noopener">Tesseract.js OCR</a> · image processing in the browser.</li><li><a href="https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/products/get-product-by-code/" target="_blank" rel="noopener">Open Food Facts product API documentation</a></li></ul><div class="hr"></div><button class="danger" data-action="clear-data">${cloud.user?"Manage synced data":"Clear local data"}</button></section>`}
async function camera(){
 closeCamera();
 if(!navigator.mediaDevices?.getUserMedia){toast("Camera is unavailable. Upload a barcode photo or enter its digits.");return}
 const session=++cameraSession,dialog=$("#cameraDialog"),video=$("#camera");
 const active=()=>session===cameraSession&&dialog.open&&page==="scan"&&mode==="barcode";
 dialog.showModal();$("#cameraStatus").textContent="Requesting camera access…";$("#cameraTorch").classList.add("hidden");
 try{
  const media=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:false});
  if(!active()){media.getTracks().forEach(t=>t.stop());return}
  stream=media;video.srcObject=media;await video.play();
  if(!active())return;
  const track=stream.getVideoTracks()[0];if(track?.getCapabilities?.().torch)$("#cameraTorch").classList.remove("hidden");
  $("#cameraStatus").textContent="Align one barcode in the frame. Hold the phone still in good light.";
  const loop=async()=>{
   if(!active())return;
   try{
    const code=await decodeBarcodeFrame(video);
    if(!active())return;
    if(code){closeCamera();if($("#barcode")){$("#barcode").value=code;barcode(code,false,"Camera decoded · ")}return}
   }catch(e){if(active())$("#cameraStatus").textContent="Unable to read this frame. Reposition the barcode or upload a photo."}
   if(active())cameraTimer=setTimeout(loop,250);
  };
  loop();
 }catch(e){if(active()){closeCamera();toast(e.name==="NotAllowedError"?"Camera access denied. Choose Upload barcode photo or enter the digits.":"Camera unavailable. Upload a barcode photo or enter its digits.")}}
}
function closeCamera(){
 cameraSession++;clearTimeout(cameraTimer);cameraTimer=null;stream?.getTracks().forEach(t=>t.stop());stream=null;
 const video=$("#camera");if(video){video.pause();video.srcObject=null}
 if($("#cameraDialog")?.open)$("#cameraDialog").close();
 if($("#cameraTorch")){$("#cameraTorch").classList.add("hidden");$("#cameraTorch").textContent="Turn on light"}
}
async function toggleTorch(){
 const track=stream?.getVideoTracks()[0];if(!track?.getCapabilities?.().torch)return;
 try{const on=!track.getSettings().torch;await track.applyConstraints({advanced:[{torch:on}]});$("#cameraTorch").textContent=on?"Turn off light":"Turn on light"}catch{toast("Camera light not available on this device.")}
}
async function upload(file,isLabel,demo=false){
 if(!validImage(file))return false;
 novaCandidates=[];selectedNova=null;if($("#meal-hint"))$("#meal-hint").value="";
 const request=++aiRequest;mediaExample=demo;last=null;$("#result").replaceChildren();
 if(ocrTextFromPhoto&&$("#ingredients"))$("#ingredients").value="";
 ocrTextFromPhoto=false;ocrNeedsReview=false;$("#ocr-review")?.classList.add("hidden");if($("#ocr-confirm"))$("#ocr-confirm").checked=false;
 if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;
 const url=URL.createObjectURL(file),area=$("#previewArea"),img=document.createElement("img");img.src=url;img.alt=mode==="menu"?"Menu photo preview":isLabel?"Ingredient label preview":"Meal photo preview";img.className="preview";
 try{
  await img.decode();if(request!==aiRequest||page!=="scan"){URL.revokeObjectURL(url);return false}
  photoURL=url;area.replaceChildren(img);
  if(demo){const note=document.createElement("p");note.className="hint";note.textContent=isLabel?"Synthetic test label · not a real product":"Sample pizza photograph · SIG SG 510, Wikimedia Commons (CC0)";area.append(note)}
  $(isLabel?"#ocrTools":"#photoTools")?.classList.remove("hidden");if($("#aiStatus"))$("#aiStatus").textContent="Ready to analyze.";if($("#candidates"))$("#candidates").replaceChildren();if(mode==="label"&&isLabel)await runLabelScan();else if(mode==="menu"&&isLabel)await runMenuScan();return true;
 }catch(e){
  URL.revokeObjectURL(url);if(request===aiRequest){area.innerHTML='<div class="note">This file could not be decoded. Try a JPEG or PNG photo. You can also enter the dish or label text manually.</div>';$("#photoTools")?.classList.add("hidden");$("#ocrTools")?.classList.add("hidden")}return false;
 }
}
async function runLocalAI(type,button,forceLocal=false){
 if(mode==="label"&&type==="ocr"){await runLabelScan();return}
 if(mode==="menu"&&type==="ocr"){await runMenuScan();return}
 if(!photoURL||!$("#aiStatus"))return;
 const request=++aiRequest,which=mode,url=photoURL;
 const active=()=>request===aiRequest&&page==="scan"&&which===mode&&$("#aiStatus");
 const update=t=>{if(active())$("#aiStatus").textContent=t;};
 const activeButtons=Array.from(document.querySelectorAll(type==="food"?'[data-action="recognize-food"],[data-action="recognize-local"]':'[data-action="extract-text"],[data-action="extract-local"]'));activeButtons.forEach(b=>b.disabled=true);update("Preparing recognition tool…");if(type==="food"){$("#candidates").replaceChildren();novaCandidates=[];selectedNova=null;}
 const useNova=!forceLocal&&novaEnabled();
 try{
  if(useNova){
    const r=await analyzeNova({url,kind:type==="food"?"food":which==="menu"?"menu":"label",client:cloud.user?client:null,hint:type==="food"?($("#meal-hint")?.value||""):"",onProgress:update});
    if(!active())return;
    if(type==="food"){
      novaCandidates=r.candidates.filter(c=>c&&typeof c.label==="string"&&Array.isArray(c.typicalIngredients)).slice(0,4);
      update(novaCandidates.length?"Amazon Nova 2 Lite: select a dish to investigate typical ingredients. Suggestions are not confirmed ingredients.":"Amazon Nova could not identify a food. Enter a dish manually.");
      $("#candidates").innerHTML=novaCandidates.map((x,i)=>`<button class="candidate" aria-pressed="false" data-nova-candidate="${i}" data-candidate="${escapeHTML(x.label)}"><span><strong>${escapeHTML(x.label)}</strong><small>${Array.isArray(x.visualClues)&&x.visualClues.length?escapeHTML("Visual cues: "+x.visualClues.join("; "))+" · ":""}${escapeHTML("Typical ingredients (unverified): "+(x.typicalIngredients.join(", ")||"Unknown"))}</small></span><span class="model-score">AI suggestion</span></button>`).join("");
    }else{
      $("#ingredients").value=r.text.trim();ocrTextFromPhoto=true;ocrNeedsReview=!!r.text.trim();$("#ocr-review")?.classList.toggle("hidden",!ocrNeedsReview);if($("#ocr-confirm"))$("#ocr-confirm").checked=false;
      update(r.text.trim()?"Amazon Nova transcription. Review and correct the entire text against the original image before checking.":"No text found. Transcribe the entire label or menu manually.");
    }
    return;
  }
  if(type==="food"){
   const results=await classifyFood(url,update);if(!active())return;
   if(results.length&&results[0].score<.45){update("The on-device model cannot recognize this food reliably. Enter the dish name manually or try cloud recognition if available.");$("#candidates").replaceChildren();return;}
   update(results.length?(results[0].score<.45?"Low model confidence. Enter the dish manually if none of these suggestions fit.":"Confirm which suggestion matches the meal, or enter your own dish name.")+" Scores measure category fit, never ingredient certainty.":"No dish candidates returned. Enter a dish name manually.");
   $("#candidates").innerHTML=results.map(x=>`<button class="candidate" aria-pressed="false" data-candidate="${escapeHTML(x.label)}"><span><strong>${escapeHTML(x.label)}</strong><small>Candidate · visually inferred</small></span><span class="model-score">${x.score>=.995?"99%+":x.score<.005?"<1%":Math.round(x.score*100)+"%"} model score</span></button>`).join("");
 }else{
   const r=await extractText(url,$("#ocr-language")?.value||"eng",update);if(!active())return;
   $("#ingredients").value=r.text.trim();ocrTextFromPhoto=true;ocrNeedsReview=!!r.text.trim();$("#ocr-review")?.classList.toggle("hidden",!ocrNeedsReview);if($("#ocr-confirm"))$("#ocr-confirm").checked=false;
   update(r.text.trim()?"Text extracted. Review every ingredient, contains statement and advisory against the original image before checking.":"No text found. Transcribe the entire label manually.");
 }
 }catch(e){update(useNova?(e.message||"Cloud AI unavailable.")+" Choose the on-device option or enter information manually.":type==="food"?"Food recognition could not complete. Retry on Wi-Fi, or enter the dish name manually.":"OCR could not complete. Retry with a clear image and correct language, or transcribe the text manually.")}
 finally{activeButtons.forEach(b=>{if(b.isConnected)b.disabled=false})}
}
async function copyText(text){try{await navigator.clipboard.writeText(text);toast("Copied to clipboard")}catch{toast("Clipboard unavailable; select and copy text manually.")}}
document.addEventListener("click",e=>{const b=e.target.closest("button,[data-page]");if(!b)return;if(b.dataset.authMode){if(cloud.busy)return;cloud.authMode=b.dataset.authMode;cloud.message="";render();return}if(b.dataset.cloudProfile){if(b.dataset.cloudProfile!==cloud.activeId)cloudAction("switch",b.dataset.cloudProfile);return}if(b.dataset.deleteProfile){cloudAction("delete-profile",b.dataset.deleteProfile);return}if(b.dataset.page){e.preventDefault();if(cloud.busy)return;go(cloud.user&&b.dataset.page==="profile"&&b.closest("nav")?"account":b.dataset.page);return}if(cloud.user&&(!availableCloud()||cloud.busy)&&!b.dataset.action?.startsWith("cloud-"))return;if(b.dataset.menuSource){if(!["camera","restaurant"].includes(b.dataset.menuSource))return;resetMedia();menuSource=b.dataset.menuSource;last=null;render();return}if(b.dataset.diningFilter){const v=b.dataset.diningFilter;document.querySelectorAll("[data-dining-filter]").forEach(n=>{n.classList.toggle("active",n===b);n.setAttribute("aria-pressed",String(n===b))});let count=0;document.querySelectorAll("[data-menu-state]").forEach(n=>{const show=v==="all"||n.dataset.menuState===v;n.classList.toggle("hidden",!show);if(show)count++});$("#menu-filter-empty")?.classList.toggle("hidden",count>0);return}if(b.dataset.mode){menuSource="camera";resetMedia();page="scan";location.hash="scan";home=false;mode=b.dataset.mode;last=null;render();window.scrollTo({top:0,behavior:"instant"});return}
 if(b.dataset.allergen){if(profileWritePending){toast("Please wait for the current change to save.");return}let a=b.dataset.allergen;profile.selected=profile.selected.includes(a)?profile.selected.filter(x=>x!==a):[...profile.selected,a];save("allerlens-profile",profile);last=null;render();document.querySelectorAll("[data-allergen]").forEach(btn=>{if(btn.dataset.allergen===a)btn.focus({preventScroll:true})});return}if(b.dataset.remove){if(profileWritePending){toast("Please wait for the current change to save.");return}profile.custom=profile.custom.filter(x=>x!==b.dataset.remove);save("allerlens-profile",profile);last=null;render();return}
 if(b.dataset.candidate){selectedNova=b.dataset.novaCandidate!==undefined?novaCandidates[Number(b.dataset.novaCandidate)]||null:null;document.querySelectorAll(".candidate").forEach(c=>{c.classList.toggle("chosen",c===b);c.setAttribute("aria-pressed",String(c===b))});$("#dish").value=b.dataset.candidate;$("#dish").focus();toast("Confirm the dish name, then investigate typical ingredients.");return}if(b.dataset.dish){$("#dish").value=b.dataset.dish;analyzeDish(b.dataset.dish,true);return}
 if(b.dataset.history){let r=history.find(x=>String(x.id)===b.dataset.history);if(r){mode=r.kind==="Meal"?"photo":r.kind==="Menu"?"menu":r.kind==="Barcode"?"barcode":"label";last=r;home=false;go("scan",true);requestAnimationFrame(()=>$("#result")?.scrollIntoView({behavior:"smooth",block:"start"}))}return}
 switch(b.dataset.action){case"external-menu-search":try{window.open(restaurantQuery($("#restaurant-name").value,$("#restaurant-location").value),"_blank","noopener,noreferrer")}catch(e){toast(e.message)}break;case"import-menu":importRestaurantMenu(b);break;case"begin-signup":cloud.authMode="signup";cloud.message="";go("account");break;case"open-profile-editor":$("#profile-editor")?.showModal();break;case"close-profile-editor":$("#profile-editor")?.close();break;case"cloud-signout":cloudAction("signout");break;case"cloud-refresh":cloudAction("refresh");break;case"cloud-delete-data":cloudAction("delete-data");break;case"sample-barcode":sampleMedia("barcode",b);break;case"sample-food":sampleMedia("food",b);break;case"sample-ocr":sampleMedia("ocr",b);break;case"recognize-food":runLocalAI("food",b);break;case"recognize-local":runLocalAI("food",b,true);break;case"extract-text":runLocalAI("ocr",b);break;case"extract-local":runLocalAI("ocr",b,true);break;case"guided-label":guidedDemo("label");break;case"guided-menu":guidedDemo("menu");break;
 case"sample-label":guidedDemo("label");break;
 case"sample-menu":guidedDemo("menu");break;
 case"retry-label":runLabelScan();break;case"retry-menu":runMenuScan();break;case"edit-menu":if($("#menu-edit")){$("#menu-edit").open=true;if(last?.kind==="Menu")$("#ingredients").value=last.text;$("#ingredients").focus();$("#menu-edit").scrollIntoView({behavior:"smooth",block:"center"})}break;case"edit-label":if($("#label-edit")){$("#label-edit").open=true;$("#ingredients").focus();$("#label-edit").scrollIntoView({behavior:"smooth",block:"center"})}break;case"retry-barcode":barcode($("#barcode").value);break;case"camera":camera();break;case"copy-questions":copyText((last?.questions?.length?last.questions:["Can you confirm all ingredients, including sauces, seasonings and garnishes?","Are equipment, utensils, fryers or preparation surfaces shared with my allergens?"]).join("\n"));break;
 case"copy-report":if(last)copyText(reportText(last));break;case"new-scan":go("scan");break;
 case"clear-profile":if(profileWritePending)break;if(confirm(cloud.user?"Reset allergies for this synced profile?":"Reset your local allergy profile?")){profile={selected:[],custom:[],rememberHistory:profile.rememberHistory};last=null;save("allerlens-profile",profile);render()}break;
 case"clear-history":if(cloud.user){cloudAction("clear-history");break}if(confirm("Clear scan history stored in this browser?")){history=[];last=null;save("allerlens-history",history);render()}break;
 case"clear-data":if(cloud.user){go("account");break}if(confirm("Delete your local allergy profile and scan history?")){history=[];profile={selected:[],custom:[]};last=null;save("allerlens-profile",profile);save("allerlens-history",history);go("scan");toast("Local data cleared")}break;
 case"copy-card":if(!total())toast("Set up your allergy profile first.");else copyText(cardText());break;case"present-card":presentPassport();break;case"close-card":closePassport();break;case"print-card":if(total())window.print();break;
 }});
document.addEventListener("submit",e=>{e.preventDefault();if(e.target.id==="account-form"){accountSubmit();return}if(e.target.id==="family-form"){const name=$("#family-name").value.trim();if(!name){toast("Enter a name or nickname.");return}cloudAction("add",{name,prefs:{relationship:$("#family-relationship")?.value||"family",avatar_theme:["peach","lavender","rose","sage","sand","plum"][cloud.profiles.length%6],card_language:"en"}});return}if(e.target.id==="personalize-form"){const f=new FormData(e.target),name=String(f.get("name")||"").trim();if(!name){toast("Enter a profile name.");return}cloudAction("personalize",{name,prefs:{avatar_theme:f.get("avatar_theme"),relationship:f.get("relationship")||"family",card_language:f.get("card_language")}});return}if(cloud.user&&!availableCloud())return;switch(e.target.id){case"restaurant-search":findRestaurantMenu(e.target);break;case"barcode-form":barcode($("#barcode").value);break;case"label-form":aiRequest++;analyzeLabel($("#ingredients").value,mediaExample);break;case"dish-form":analyzeDish($("#dish").value,mediaExample);break;case"menu-form":aiRequest++;analyzeMenu($("#ingredients").value,mediaExample);break;case"custom-form":if(profileWritePending){toast("Please wait for the current change to save.");break}if(profile.custom.length>=30){toast("You can add up to 30 custom ingredients.");break}let a=$("#custom").value.trim();if(a&&!all().some(x=>x.toLowerCase()===a.toLowerCase())){profile.custom.push(a);save("allerlens-profile",profile);last=null;render()}else toast("Enter a new ingredient name.");break}});
document.addEventListener("change",e=>{if(["food-upload","food-capture","label-upload","label-capture","menu-upload","menu-capture"].includes(e.target.id)){const file=e.target.files[0];e.target.value="";if(file)upload(file,!e.target.id.startsWith("food"))};if(e.target.id==="language"||e.target.id==="passport-name-toggle")updatePassport();if(e.target.id==="barcode-upload"){const file=e.target.files[0];e.target.value="";if(file)barcodePhoto(file)};if(e.target.id==="account-remember-history"){cloudAction("history-setting",e.target.checked);return}if(e.target.id==="remember-history"){if(profileWritePending||cloud.user&&!availableCloud()){e.target.checked=profile.rememberHistory!==false;return}profile.rememberHistory=e.target.checked;save("allerlens-profile",profile)}});
$("#cameraClose").onclick=closeCamera;$("#cameraCancel").onclick=closeCamera;$("#cameraDialog").addEventListener("cancel",e=>{e.preventDefault();closeCamera()});$("#cameraTorch").onclick=toggleTorch;window.addEventListener("pagehide",closeCamera);document.addEventListener("visibilitychange",()=>{if(document.hidden)closeCamera()});
window.addEventListener("hashchange",()=>{const p=location.hash.slice(1);if(names[p]&&p!==page){resetMedia();page=p;if(p==="scan"){home=true;last=null;}render()}});
page=names[location.hash.slice(1)]?location.hash.slice(1):"scan";render();initCloud();

if("serviceWorker" in navigator && location.protocol==="https:") navigator.serviceWorker.register("./sw.js").catch(()=>{});
