import {aboutView} from './about.v230.js';
import {dashboard,clearLegacyRecords} from './web05.v230.js';
const desktop=()=>typeof window!=='undefined' && window.matchMedia?.('(min-width: 901px)').matches;
import {ALLERGENS,MAJOR,ADDITIONAL,DISHES,DEMO_LABEL,readLabel,investigateDish,investigateMenu} from './engine.v230.js';
import {classifyFood,extractText,decodeBarcodeFrame,decodeBarcodeImage} from './local-ai.js';
import {validGTIN,expandUPCE} from './barcode-utils.js';
import {readLabelPhoto,isolateLabel} from './label-scanner.v230.js';
import {readMenuPhoto} from './menu-scanner.js';
import {lookupProduct,validIngredientImage} from './product-lookup.v230.js';
import {swipeDirection,removeScan} from './history-actions.v230.js';
import {connectCloud,cloudStore,profileOf,unwrap} from './cloud-store.v230.js';
import {accountView} from './account-ui.v230.js';
import {labels,localLanguage,chooseLanguage,bindLanguages,locales} from './card-languages.v230.js';
import {avatarTheme,initials} from './profile-prefs.js';
import {accountCallback,accountLanding,sessionStatus,verificationReturnMessage,authErrorMessage} from './auth-flow.js';
import {analyzeNova,novaEnabled,lookupRestaurant,reviewMeal} from './nova-ai.v230.js';
import {placesEnabled,mountRestaurantSuggestions} from './places.js';
import {investigateNovaDish,investigateMealComponents} from './nova-evidence.v230.js';
import {assessMenu,MENU_STATES,restaurantQuery,publicMenuURL,importPublicMenu,normalizeLookup,citationURL} from './dining.v230.js';
import {normalizedGTIN,labelObservation,memoryFindings,evidenceConflict,MEMORY_LIMIT,canContributeLabel} from './product-memory.v230.js';
import {registerIngredients} from './ingredient-register.v230.js';
import {assessPackagedScan,historyAssessment,isPackaged,listedAllergens,canonicalAllergies} from './packaged-assessment.v230.js';
import {compareProductEvidence,EVIDENCE_STATES} from './evidence-check.js';
import {SAVED_MENU_KEY,normalizeSavedMenus,saveMenuSnapshot} from './saved-menus.v230.js';
import {allergyCardData,allergyCardText,allergyCardHTML} from './allergy-card.v230.js';
const $=x=>document.querySelector(x);
const escapeHTML=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const read=(k,f)=>{try{return JSON.parse(localStorage.getItem(k))??f}catch{return f}};
const localSave=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{toast("Browser storage unavailable; changes may not be saved.")}};
let profile=read("allerlens-profile",{selected:[],custom:[],rememberHistory:true});
let history=read("allerlens-history",[]);
let novaCandidates=[],selectedNova=null,mealReceipt="",mealReviewed=false;
let menuSource="camera", groundedMenu=null, disposePlaces=()=>{};
let page="scan",mode="barcode",home=true,last=null,photoURL=null,scanRequest=0,stream=null,cameraTimer=null,cameraSession=0,aiRequest=0,mediaExample=false,ocrTextFromPhoto=false;
let pendingProductLabel=null,rememberLinked=false,productRecall=null,productSavePending=false,productMemoryRows=[],productMemoryStatus="",memoryLoading=false,productContributions=null,productSharePending=false;
let pendingDelete=null,historyGesture=null,swipeClickUntil=0;
let evidenceLink=null;
let demoAllergens=new Set(["Milk","Soy","Peanut"]);
let savedMenus=normalizeSavedMenus(read(SAVED_MENU_KEY,[]));
const DEMO_PROFILE=["Peanut","Milk","Crustacean shellfish","Sesame"];
const SAMPLE_MENU="Pad Thai — rice noodles, tamarind, egg, tofu\nHummus — chickpeas, tahini, lemon\nChicken satay — grilled chicken with peanut sauce\nHouse special — ask server about ingredients";
function resetMedia(){pendingProductLabel=null;rememberLinked=false;productRecall=null;evidenceLink=null;groundedMenu=null;novaCandidates=[];selectedNova=null;mealReceipt="";mealReviewed=false;aiRequest++;scanRequest++;mediaExample=false;ocrTextFromPhoto=false;if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;closeCamera()}
const names={menus:"Saved menus",choose:"Scan food",welcome:"Welcome",account:"Account & profiles",scan:"Scan food",profile:"My allergies",history:"Scan history",products:"Product memory",passport:"Allergy card",faq:"FAQ",privacy:"Data & privacy"};
const modes=[["barcode","barcode","Barcode","Packaged food"],["photo","camera","Meal photo","Food on a plate"],["label","label","Label","Food labels"],["menu","menu","Menu","Eating out"]];
const icon=(name)=>'<span class="icon icon-'+name+'" aria-hidden="true"></span>';
const total=()=>profile.selected.length+profile.custom.length;
const all=()=>canonicalAllergies([...profile.selected,...profile.custom]);
const assessedHistory=()=>history.map(r=>historyAssessment(r,all()));
const chips=(arr,cls="")=>arr.map(a=>'<span class="chip '+cls+'">'+escapeHTML(a)+'</span>').join("");
const toast=t=>{let el=$("#toast");el.textContent=t;el.classList.add("show");clearTimeout(toast.id);toast.id=setTimeout(()=>el.classList.remove("show"),3000)};
// Account state is memory-only; guest storage is never imported implicitly.
const cloud={available:false,status:"loading",user:null,profiles:[],activeId:null,busy:false,authMode:"signin",message:"",email:"",resetToken:null};
let client=null,store=null,epoch=0,pendingWrites=Promise.resolve(),profileWritePending=false;
const emptyProfile=()=>({selected:[],custom:[],rememberHistory:false});
const activeRow=()=>cloud.profiles.find(p=>p.id===cloud.activeId);
const callbackURL=(kind="verification")=>accountCallback(location.href,kind);
function privateReset(){productContributions=null;productSharePending=false;productMemoryRows=[];productMemoryStatus="";memoryLoading=false;productSavePending=false;epoch++;profileWritePending=false;resetMedia();last=null;home=true;history=[];profile=emptyProfile();document.querySelector("#result")?.replaceChildren()}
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
 if(typeof navigator!=="undefined"&&navigator.onLine===false&&landing.kind==="normal"){cloud.status="guest";cloud.available=false;render();return}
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
  if(mode==="signup"){unwrap(await client.auth.signUp.email({name,email,password,callbackURL:callbackURL()}));cloud.authMode="verify";cloud.message="Check your inbox (including spam) for a verification email. Open the link, then sign in on the AllerWise account screen. If you already have an account, use Back to sign in."}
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
 if(action==="delete-profile"&&!confirm("Delete this family profile and its scan history, including associated local records? This cannot be undone."))return;
 if(action==="delete-data"&&!confirm("Delete ALL synced allergy profiles and scan history for this account, including associated records in this browser? This cannot be undone. Your sign-in account remains."))return;
 if(action==="clear-history"&&!confirm("Delete all cloud scans for this profile?"))return;
 if(action==="signout"){cloud.busy=true;await pendingWrites;privateReset();render();const {error}=await client.auth.signOut();guest(error?"Signed out on this device. The remote session may not have been revoked; reconnect to sign in again.":"Signed out. Cloud data stays in your account.");go("account");return}
 cloud.busy=true;cloud.message="";resetMedia();last=null;render();const generation=epoch;
 try{
  await pendingWrites;if(generation!==epoch)return;
  if(action==="switch"||action==="refresh"){await loadAccount(user,action==="switch"?value:selected);return}
  if(action==="add"){if(cloud.profiles.length>=8)throw new Error("Profile limit");const row=await store.create(value.name||value,false,value.prefs||null);await loadAccount(user,row.id);return}
  if(action==="delete-profile"){const row=cloud.profiles.find(p=>p.id===value);if(!row||row.is_self)throw new Error("Cannot remove personal profile");await store.deleteProfile(value);await clearLegacyRecords(value).catch(()=>toast("Some older local records could not be cleared. Check browser storage."));await loadAccount(user,selected===value?null:selected);return}
  if(action==="delete-data"){const rows=await store.profiles();for(const row of rows){await store.deleteProfile(row.id);await clearLegacyRecords(row.id).catch(()=>toast("Some older local records could not be cleared. Check browser storage."))}await loadAccount(user);if(cloud.status==="signedIn")cloud.message="All previous synced profiles and scans were deleted. A blank personal profile is ready.";return}
  if(action==="clear-history"){await store.clearHistory(selected);if(generation!==epoch)return;history=[];toast("Cloud history cleared");return}
  if(action==="personalize"){if(!selected||!value.name.trim())throw new Error("Missing name");const chosen=value.prefs.card_language;
  const synced=['en','pt','es'].includes(chosen)?chosen:activeRow()?.card_language||'en';
  const row=await store.personalize(selected,value.name,{...value.prefs,card_language:synced});if(generation!==epoch)return;
  chooseLanguage(row,chosen);cloud.profiles=cloud.profiles.map(p=>p.id===row.id?row:p);profile=profileOf(row);cloud.message="Your profile was updated.";toast("Profile updated");return}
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
function go(p,preserve=false){if(!names[p])p="scan";resetMedia();page=p;if(!preserve)last=null;if(p==="choose"){page="scan";home=false;mode="barcode";menuSource="camera";last=null;p="scan";}else if(p==="scan"&&!preserve){home=true;}location.hash=p;render();window.scrollTo({top:0,behavior:"instant"})}
function render(){
 const wide=desktop();
 document.body.dataset.webpage=page==="scan"&&home?"home":page;
 document.body.dataset.check=mode;
 disposePlaces();disposePlaces=()=>{};document.querySelectorAll("[data-page]").forEach(b=>{const selected=(b.dataset.page===page&&!(page==="scan"&&!home))||(b.dataset.page==="choose"&&page==="scan"&&!home)||(page==="account"&&b.matches("nav [data-page=profile]"))||(page==="profile"&&b.matches(".profile-btn"));b.classList.toggle("selected",selected);if(b.closest("nav")){if(selected)b.setAttribute("aria-current","page");else b.removeAttribute("aria-current")}});$("#crumb").textContent=names[page];$("#profileHeader").textContent=total()?total()+" allergen"+(total()===1?"":"s"):"Set up allergies";
 const headerAvatar=$("#profileAvatar");if(headerAvatar){const p=activeRow();headerAvatar.className=p&&cloud.user?"avatar personal-avatar theme-"+avatarTheme(p):"avatar";headerAvatar.innerHTML=p&&cloud.user?escapeHTML(initials(p.name)):icon("profile")}
 const accountLabel=$("#accountHeader");if(accountLabel)accountLabel.textContent=cloud.user?(activeRow()?.name||"Account"):cloud.available?"Sign in":"Guest";const c=$("#content");if(cloud.status==="loading"){c.innerHTML='<section class="panel"><h2>Connecting AllerWise…</h2><p>Restoring your profile.</p></section>';return}if(cloud.user&&(cloud.status==="error"||!cloud.activeId)&&page!=="account"){c.innerHTML=accountView({...cloud,historyCount:history.length,recentScans:assessedHistory(),flaggedCount:assessedHistory().filter(r=>r.matches.length).length},escapeHTML,icon);return}
 if(page==="account")c.innerHTML=accountView({...cloud,historyCount:history.length,recentScans:assessedHistory(),flaggedCount:assessedHistory().filter(r=>r.matches.length).length},escapeHTML,icon);if(page==="welcome")c.innerHTML=welcomeView();if(page==="choose")c.innerHTML=chooseView();if(page==="scan"){
  if(home){
   const helpers=document.createElement("template");
   helpers.innerHTML=homeView();
   c.innerHTML=dashboard({person:activeRow()?.name||"Guest",allergies:all(),checks:assessedHistory(),signed:!!cloud.user,available:cloud.available,remember:profile.rememberHistory!==false});
   const examples=document.createElement('details');
   examples.className="aw-examples";
   examples.innerHTML='<summary>Explore a sample allergy profile</summary>';
   examples.append(helpers.content.querySelector('.instant-card'));
   c.querySelector('.aw-shortcuts').after(examples);
  }else c.innerHTML=scanView()
 }if(page==="profile")c.innerHTML=profileAccount()+profileView();if(page==="menus")c.innerHTML=savedMenusView();if(page==="history")c.innerHTML=accountBanner()+historyView();if(page==="products"){c.innerHTML=productMemoryView();if(availableCloud()&&!productMemoryStatus&&!memoryLoading)refreshProductMemory()}if(page==="passport")c.innerHTML=accountBanner()+passportView();if(page==="faq")c.innerHTML=aboutView();if(page==="privacy")c.innerHTML=privacyView();
 if(page==="scan"&&!home){
  const title=c.querySelector(".task-title h1");
  if(title&&!pendingProductLabel&&!evidenceLink)title.textContent={barcode:"Look up a barcode",menu:"Check a restaurant menu",photo:"Check a meal photo",label:"Check a food label"}[mode];
 }
 if(page==="account"&&c.querySelector(".personal-identity")){
  if(wide){
  c.querySelector(".personal-intro h1").textContent="My profile";
  c.querySelector(".personal-circle h2").textContent="Family profiles";
  c.querySelector(".personal-security h2").textContent="Data & privacy";
  }
 }
 if(page==="scan"&&!home&&last)showResult(last,false);if(page==="scan"&&!home&&mode==="menu"&&menuSource==="restaurant"){disposePlaces=mountRestaurantSuggestions($("#restaurant-search"),{client:cloud.user?client:null});}if(page==="passport"){bindLanguages(activeRow());updatePassport();$("#passport-present-dialog")?.addEventListener("close",()=>$("#passport-present-output")?.replaceChildren());}
}
function recentView(){return `<section class="panel recent-panel"><div class="side-head"><h2>Recent scans</h2><button class="text-link" data-page="history">View all →</button></div>${history.length?'<div class="mini-history">'+assessedHistory().slice(0,3).map(r=>`<button class="mini-row" data-history="${r.id}"><span class="mini-icon">${icon(r.kind==="Meal"?"camera":r.kind==="Barcode"?"barcode":r.kind==="Menu"?"menu":"label")}</span><span class="mini-copy"><strong>${escapeHTML(String(r.title).replace(/^Evidence Check · /,"Package label · "))}</strong><small>${escapeHTML(r.kind)} · ${new Date(r.timestamp).toLocaleDateString()}</small></span><span class="mini-state ${r.matches.some(x=>x.type==="match")?"danger":r.matches.length?"warning":"neutral"}" aria-label="${r.matches.some(x=>x.type==="match")?"Ingredient match":r.matches.length?"Possible exposure":"Unverified"}"></span><span aria-hidden="true">›</span></button>`).join("")+'</div>':'<div class="empty-recent"><span class="mini-icon">'+icon("history")+'</span><span><strong>No scans yet</strong><small>Your checks will appear here.</small></span></div>'}</section>`}
function profileCard(){const row=activeRow();return `<section class="panel profile-panel culinary-person"><div class="culinary-person-head"><span class="profile-orb${row?" personal-avatar theme-"+avatarTheme(row):""}">${row?escapeHTML(initials(row.name)):icon("profile")}</span><div><h2>${row?"Checking for "+escapeHTML(row.name):"Make it personal"}</h2><p>${row?"Private, synced profile":"Your personal allergy profile"}</p></div>${row?'<button class="text-link" data-page="account">Switch</button>':""}</div><div class="hr"></div><h3>${total()?"Your tracked allergens":"Set up your allergies"}</h3>${total()?'<div class="chips profile-chips">'+chips(all())+'</div>':'<p>Choose the ingredients you or your family need to avoid.</p>'}<button class="secondary wide-action" data-page="profile">${total()?"Manage allergy preferences":"Choose your allergens"}</button>${cloud.available&&!cloud.user?'<button class="text-link" data-page="account">Create an account or sign in →</button>':""}<div class="privacy-foot">${icon("lock")} ${cloud.user?"Private AWS profile":"Stored on this device"}</div></section>`}
function evidenceContext(){if(!evidenceLink)return "";return `<section class="feature-context"><div class="feature-heading"><span class="tile-symbol">${icon("label")}</span><div><h3>Package label details</h3><p>${escapeHTML(evidenceLink.title)}</p></div></div><p>Photograph the ingredients and allergen warnings on this exact package and size. We'll compare the database and package text.</p>${rememberLinked?'<p class="hint">A readable ingredient list will also be saved privately with this barcode. No photo or allergy profile is saved to Product Memory.</p>':""}<button class="text-link" data-action="cancel-evidence">Cancel comparison</button></section>`}
function evidencePanel(r){const c=r.comparison;if(!c)return "";const tone=s=>s==="listed"?"danger":s==="possible"||s==="incomplete"?"warning":"neutral";return `<section class="evidence-comparison"><div class="feature-heading"><span class="tile-symbol">${icon("label")}</span><div><h3>Package label details</h3><p>Product database vs. package text</p></div></div><div class="status ${c.differences?"warning":"neutral"}">${c.differences?c.differences+" selected allergen signal"+(c.differences===1?" differs":"s differ"):c.rows.length?"No differences detected in selected signals":"No allergens selected"}</div><p>Compare each source separately. A missing match is not proof of absence; extracted text may miss words.</p>${c.databaseIncomplete||c.labelIncomplete?'<p class="note">One or both sources are incomplete. Check the original package.</p>':""}<div class="evidence-grid">${c.rows.map(row=>`<article class="evidence-row"><div class="evidence-row-title"><strong>${escapeHTML(row.allergen)}</strong>${row.differs?'<span class="chip warning">Different signals</span>':""}</div><div class="evidence-source-pair"><div><small>Product database</small><span class="chip ${tone(row.database)}">${escapeHTML(EVIDENCE_STATES[row.database]||"Unknown")}</span></div><div><small>Package text</small><span class="chip ${tone(row.label)}">${escapeHTML(EVIDENCE_STATES[row.label]||"Unknown")}</span></div></div></article>`).join("")}</div><details class="scanner-more"><summary>View product database text</summary><p>${escapeHTML(c.databaseSource)}</p><div class="ingredient">${escapeHTML(c.databaseText)}</div></details></section>`}
function beginEvidence(remember=false){
 if(last?.kind!=="Barcode"||last.demo||page!=="scan"||home)return;
 const db=last;resetMedia();evidenceLink=db;rememberLinked=remember&&availableCloud();mode="label";home=false;last=null;render();window.scrollTo({top:0,behavior:"instant"});
}
function demoLinks(){return `<div class="demo-strip"><span>Try an example</span><button class="text-link" data-action="guided-label">Demo label</button><button class="text-link" data-action="guided-menu">Demo menu</button></div>`}
const scanChoices=[["barcode","barcode","Barcode","Packaged products"],["photo","camera","Meal photo","Identify possible dishes"],["label","label","Ingredient label","Read the fine print"],["menu","menu","Dining Explorer","Scan or find a menu"]];
function demoPreview(){
 const selected=[...demoAllergens], findings=readLabel(DEMO_LABEL,selected),direct=findings.filter(m=>m.type==="match"),possible=findings.filter(m=>m.type==="possible");
 return `<div class="instant-preview" id="instant-preview" aria-live="polite"><div class="preview-product"><span class="preview-icon">${icon("label")}</span><div><strong>Chocolate crunch bites</strong><small>Fictional sample label</small></div><span class="chip neutral">Demo</span></div><div class="preview-verdict ${direct.length?"danger":possible.length?"warning":"neutral"}"><strong>${direct.length?"Avoid · "+escapeHTML(direct.map(m=>m.allergen).join(", "))+" listed":possible.length?"Check · "+escapeHTML(possible.map(m=>m.allergen).join(", ")):"No selected terms matched"}</strong><small>${direct.length?"Listed in the sample ingredients":possible.length?"Possible exposure in the sample":"Ingredients and cross-contact still need confirmation."}</small></div>${findings.length?'<div class="preview-evidence">'+findings.map(m=>'<div><b>'+escapeHTML(m.allergen)+'</b><span>'+escapeHTML((m.evidence||[]).find(e=>e.type===m.type)?.excerpt||m.terms.join(", "))+'</span></div>').join("")+'</div>':'<p class="hint">Choose an allergen to see how matching works.</p>'}<button class="text-link" data-action="guided-label">See full demo result →</button></div>`
}
function savedMenusView(){
 return `<div class="page-title"><h1>Saved menus.</h1><p>Recheck menus you've kept on this device with your current allergy profile. Menus may change; verify the current version with the restaurant.</p><button class="text-link" data-page="scan">← Home</button></div><section class="panel saved-menus-panel">${savedMenus.length?savedMenus.map(m=>`<article class="saved-menu-row"><div><h3>${escapeHTML(m.title)}</h3><small>Saved evidence · ${escapeHTML(new Date(m.capturedAt).toLocaleDateString())}</small></div><div class="actions"><button class="secondary" data-open-menu="${escapeHTML(m.id)}">Recheck menu</button><button class="text-link" data-delete-menu="${escapeHTML(m.id)}" aria-label="Delete ${escapeHTML(m.title)}">Delete</button></div></article>`).join(""):'<div class="empty"><h3>No menus saved yet</h3><p>Save a menu after checking it, then revisit it even without a connection.</p><button class="primary" data-mode="menu">Find or scan a menu</button></div>'}<p class="hint">Only menu text, source and date are stored here, not your allergy profile or results. Device-only; not synced to your account or other devices. Anyone with access to this browser can see saved menus.</p></section>`
}
function persistMenus(next){try{localStorage.setItem(SAVED_MENU_KEY,JSON.stringify(next));savedMenus=next;return true}catch{toast("Could not save menus on this device.");return false}}
function openSavedMenu(id){
 const m=savedMenus.find(x=>x.id===id);if(!m)return;
 resetMedia();page="scan";mode="menu";menuSource="camera";home=false;location.hash="scan";last=null;
 render();const a=assessMenu(m.text,all());
 showResult(makeResult({title:m.title,source:"Saved menu snapshot · "+new Date(m.capturedAt).toLocaleDateString()+" · verify current menu",kind:"Menu",text:m.text,sourceUrl:m.sourceUrl,items:a.items,matches:a.items.flatMap(i=>i.matches),missing:true}),false);
 $("#result")?.scrollIntoView({behavior:"smooth",block:"start"});
}
function menuSaveAction(r,saved=false){return !saved&&r.kind==="Menu"&&!r.demo&&!r.source.startsWith("Saved menu snapshot")?`<button class="secondary" data-action="save-menu">Save menu on this device</button>`:""}
function homeView(){const row=activeRow();return `<div class="family-home">
<section class="family-hero"><div class="family-hero-copy"><h1>Food allergies.<br>For you and the people you love.</h1><p>From your child's lunchbox to your own dinner out, check ingredient evidence and know what to ask before eating.</p><button class="primary hero-action" data-page="choose">${icon("scan")} Start a food check</button><button class="text-link" data-action="scroll-demo">Try an instant example ↓</button></div><div class="family-hero-image"><img src="assets/salad-bowl.jpg" alt="A fresh salad ready to share"></div></section>
<section class="instant-card" id="see-it-work"><div class="instant-heading"><h2>See it work in seconds.</h2><p>Try a fictional ingredient label. No account required.</p></div><div class="instant-copy"><div class="instant-steps"><span>1 · Pick</span><span>2 · Read</span><span>3 · Check</span></div><div class="demo-allergens" role="group" aria-label="Sample allergens">${["Milk","Peanut","Soy","Wheat","Tree nuts","Egg","Sesame"].map(a=>`<button class="demo-allergen" aria-pressed="${demoAllergens.has(a)}" data-demo-allergen="${escapeHTML(a)}">${escapeHTML(a)} <span aria-hidden="true">${demoAllergens.has(a)?"✓":"+"}</span></button>`).join("")}</div><button class="secondary" data-action="use-demo-profile" ${demoAllergens.size?"":"disabled"}>Add these to my allergy profile →</button><p class="hint">The sample does not change your profile or history unless you choose to add these allergens.</p></div>${demoPreview()}<div class="demo-actions" aria-label="Explore two demonstrations"><button data-action="guided-label">${icon("label")} Demo label</button><button data-action="guided-menu">${icon("menu")} Demo menu</button></div></section>
<section class="home-jobs"><div class="section-head"><h2>How can we help today?</h2></div><div class="job-grid">
<article class="job-card"><span class="job-icon">${icon("barcode")}</span><h3>Check packaged food</h3><p>Find the product or read the actual ingredient label.</p><div class="job-actions"><button class="primary" data-mode="barcode">Scan barcode →</button><button class="text-link" data-mode="label">Read a label</button></div></article>
<article class="job-card"><span class="job-icon">${icon("menu")}</span><h3>Plan a meal out</h3><p>Explore a menu for the active allergy profile.</p><div class="job-actions"><button class="primary" data-mode="menu">Check a menu →</button><button class="text-link" data-page="menus">Saved menus${savedMenus.length?" ("+savedMenus.length+")":""}</button></div></article>
<article class="job-card"><span class="job-icon">${icon("passport")}</span><h3>Tell the kitchen</h3><p>Choose a language and show your allergy card to the kitchen.</p><div class="job-actions"><button class="primary" data-page="passport">Open allergy card →</button><button class="text-link" data-mode="photo">Identify a meal photo</button></div></article>
</div></section>
<section class="family-account">${profileCard()}<div class="family-benefits"><h2>One account. Your whole family.</h2><p>Keep the right allergy profile close, wherever you're eating.</p><ul><li>${icon("profile")} Separate profiles for children, adults and family members</li><li>${icon("lock")} Private allergy preferences synced on your devices</li><li>${icon("history")} Optional scan history and personal product memory</li><li>${icon("passport")} Personalized allergy cards to show or copy</li></ul>${cloud.available&&!cloud.user?'<button class="primary" data-action="begin-signup">Create a free account →</button>':cloud.user?'<button class="primary" data-page="account">Manage family profiles →</button>':""}<small>Keep scanning as a guest if you prefer. Saved menus stay on this device.</small></div></section>
${history.length?recentView():""}
<div class="home-trust"><span>${icon("lock")} Device-first label reading</span><span>${icon("label")} Exact ingredient evidence</span><span>${icon("menu")} Uncertainty stays visible</span></div></div><div id="result" class="result" aria-live="polite"></div>`}
function welcomeView(){return `<div class="welcome-culinary"><section class="welcome-photo"><img src="assets/salad-bowl.jpg" alt="Fresh salad"><h1>Good food.<br>Better awareness.</h1></section><section class="welcome-message"><h2>Eat with more information.</h2><p>Scan food and compare available ingredients with your allergy profile.</p>${cloud.available?'<button class="primary wide-action" data-action="begin-signup">Get started →</button>':""}<button class="secondary wide-action" data-page="scan">Continue as guest</button>${cloud.available?'<button class="text-link" data-page="account">Already have an account? Sign in</button>':""}<p class="hint">A scan is never a guarantee of safety.</p></section></div>`}
function chooseView(){return `<div class="choose-page"><div class="page-title"><h1>What are you checking?</h1><p>Choose what you want to check.</p></div><div class="choose-grid">${scanChoices.map(([key,ic,title,desc])=>`<button class="choose-card" data-mode="${key}"><span class="tile-symbol">${icon(ic)}</span><span><strong>${title}</strong><small>${desc}</small></span><span aria-hidden="true">→</span></button>`).join("")}</div><button class="back-link" data-page="scan">← Back to home</button>${demoLinks()}</div>`}
// One scanner workspace across all four modes: input first, optional controls below.
const scanGuide={
 barcode:["barcode","Align the barcode inside the frame"],
 photo:["camera","Frame your meal"],
 label:["label","Frame ingredients and allergy warnings"],
 menu:["menu","Frame a menu page with descriptions"]
};
function scanProfileQuick(){
 const tracked=all(),person=activeRow(),summary=tracked.length?tracked.slice(0,2).join(", ")+(tracked.length>2?" +"+(tracked.length-2)+" more":""):"No allergens selected";
 const description=(person?person.name+" · ":"")+summary;
 return `<div class="scan-profile-quick"><span class="scan-profile-icon">${icon("profile")}</span><span class="scan-profile-copy"><small>${person?"Checking for "+escapeHTML(person.name):tracked.length?"Checking for":"Allergy profile"}</small><strong title="${escapeHTML(tracked.join(", "))}">${escapeHTML(summary)}</strong></span><button class="text-link" data-page="profile" aria-label="${escapeHTML(description+" — change allergy preferences")}">${tracked.length?"Change":"Set up"} →</button></div>`;
}
function scanView(){
 if(home)return homeView();
 const title=pendingProductLabel?"Link this label.":evidenceLink?"Check the label.":"Scan your food.";
 return `<div class="task-layout culinary-task camera-first" data-scan-kind="${escapeHTML(mode)}"><div class="scan-header"><div class="task-title"><h1>${title}</h1></div>${scanProfileQuick()}<nav class="task-tabs" aria-label="Choose scan type">${modes.map(([k,i,t])=>`<button class="task-tab ${mode===k?"active":""}" data-mode="${k}" aria-pressed="${mode===k}">${icon(i)}<span>${k==="photo"?"Meal":t}</span></button>`).join("")}</nav></div><div class="task-body"><section class="panel scanner-panel" id="scanner">${scanForm()}</section><div id="result" class="result" aria-live="polite"></div></div></div>`;
}
function captureGuide(kind){
 const [ic,tip]=scanGuide[kind]||scanGuide.label;
 return `<div class="capture-guide capture-guide-${kind}"><div class="capture-guide-frame" aria-hidden="true"><span class="guide-corner guide-tl"></span><span class="guide-corner guide-tr"></span><span class="guide-corner guide-bl"></span><span class="guide-corner guide-br"></span>${kind==="barcode"?'<div class="guide-barcode"></div><span class="guide-scan-line"></span>':`<span class="guide-subject">${icon(ic)}</span>`}</div><p>${tip}</p></div>`;
}
function captureArea(kind,privacy=""){
 const isMeal=kind==="photo",isMenu=kind==="menu",stem=isMeal?"food":isMenu?"menu":"label",title=isMeal?"Take a meal photo":isMenu?"Take menu photo":"Take label photo";
 return `<div class="capture-card scan-capture ${isMeal?"meal-capture":""}">${captureGuide(kind)}<div id="previewArea"></div>${privacy}<div class="capture-content"><label class="capture-primary file-button" for="${stem}-capture">${icon("camera")} ${title}<input class="overlay-input" id="${stem}-capture" type="file" accept="image/*" capture="environment" aria-label="${title}"></label><label class="capture-upload file-button" for="${stem}-upload">${icon("upload")} Upload photo<input class="overlay-input" id="${stem}-upload" type="file" accept="image/*" aria-label="Upload ${isMeal?'meal photo':isMenu?'menu photo':'ingredient label'}"></label></div></div>`;
}
function photoPrivacy(kind){
 if(kind==="photo")return novaEnabled()?'<div class="scan-privacy">'+icon("lock")+' <span>Meal photos use cloud AI by default. A resized photo and detail views are sent to AWS.</span></div>':'<div class="scan-privacy">'+icon("lock")+' <span>On-device recognition · limited to 101 food categories.</span></div>';
 return '<div class="scan-privacy">'+icon("lock")+' <span>'+(novaEnabled()?"Device-first. Unclear photos may be sent to AWS.":"Photos are read on this device.")+'</span></div>';
}
function scanHelp(note,example="",action=""){
 return `<div class="scanner-foot"><span>${note}</span>${action?`<details class="scan-examples"><summary>Try an example</summary><button class="text-link" data-action="${action}">${example}</button></details>`:""}</div>`;
}
function readingSettings(kind){
 const menu=kind==="menu",cloudId=menu?"menu-cloud-fallback":"label-cloud-fallback";
 return `<details class="label-settings"><summary>Reading options</summary><div class="field"><label for="ocr-language">${menu?"Menu":"Label"} language</label><select id="ocr-language"><option value="eng">English</option><option value="por">Português</option><option value="spa">Español</option><option value="fra">Français</option><option value="deu">Deutsch</option><option value="ita">Italiano</option></select></div>${novaEnabled()?'<label class="label-fallback"><input id="'+cloudId+'" type="checkbox" checked><span><strong>Use cloud AI for unclear photos</strong><small>A resized image is sent to AWS only if device reading is insufficient. Turn off to keep photos on this device.</small></span></label>':""}</details>`;
}
// Optional restaurant context is a standalone, discoverable control before the photo.
function mealRestaurantCard(){
 return `<details class="meal-restaurant-card" id="meal-restaurant-card"><summary><span class="meal-restaurant-symbol" aria-hidden="true"><span class="meal-location-pin"></span></span><span class="meal-restaurant-copy"><strong id="meal-context-name">Add restaurant</strong><small id="meal-context-note">Optional · Help identify restaurant dishes</small></span><span class="meal-restaurant-toggle" aria-hidden="true"></span></summary><div class="meal-restaurant-fields"><div class="field"><label for="meal-restaurant">Restaurant name</label><input id="meal-restaurant" maxlength="100" placeholder="e.g. Jimmy Changas" autocomplete="off"></div><div class="field"><label for="meal-location">City or specific branch</label><input id="meal-location" maxlength="100" placeholder="e.g. Houston, TX" autocomplete="off"><small>Use both fields for restaurant-specific recognition. Do not enter a home address.</small></div><p id="meal-context-error" class="meal-context-error" role="status" hidden>Enter both the restaurant name and city/branch, or leave both blank.</p><button class="secondary meal-context-done" type="button" data-action="meal-context-done">Done</button></div></details>`;
}
function mealContextValues(){
 return {restaurantName:$("#meal-restaurant")?.value?.trim()||"",restaurantLocation:$("#meal-location")?.value?.trim()||""};
}
function updateMealContext(){
 const {restaurantName,restaurantLocation}=mealContextValues(),name=$("#meal-context-name"),note=$("#meal-context-note"),error=$("#meal-context-error");
 if(!name||!note)return;
 const complete=!!(restaurantName&&restaurantLocation),partial=!!(restaurantName||restaurantLocation)&&!complete;
 name.textContent=complete?restaurantName:partial?"Complete restaurant details":"Add restaurant";
 note.textContent=$("#meal-cloud")&&!$("#meal-cloud").checked?"Restaurant context requires cloud recognition":complete?restaurantLocation+" · Restaurant added":partial?"Restaurant name and city/branch needed":"Optional · Help identify restaurant dishes";
 if(error)error.hidden=true;
}
function finishMealContext(){
 const card=$("#meal-restaurant-card"),{restaurantName,restaurantLocation}=mealContextValues();
 if(!card)return;
 if(Boolean(restaurantName)!==Boolean(restaurantLocation)){
  card.open=true;const error=$("#meal-context-error");if(error)error.hidden=false;
  $(restaurantName?"#meal-location":"#meal-restaurant")?.focus();return;
 }
 updateMealContext();card.open=false;card.querySelector("summary")?.focus({preventScroll:true});
}
function menuCapture(){
 return `${captureArea("menu",photoPrivacy("menu"))}${readingSettings("menu")}<div id="ocrTools" class="hidden label-processing"><div id="aiStatus" role="status" aria-live="polite"></div><button type="button" class="text-link" data-action="retry-menu">Read again</button></div>`;
}
function scanForm(){
 if(mode==="barcode")return `${pendingProductLabel?'<p class="scan-link-context">Scan the barcode on the exact same package to save this ingredient reading.</p>':""}<div class="barcode-stage">${captureGuide("barcode")}<button class="capture-primary" data-action="camera">${icon("camera")} Open camera</button></div><div class="barcode-alternatives"><label class="capture-upload file-button" for="barcode-upload">${icon("upload")} Upload photo<input class="overlay-input" id="barcode-upload" type="file" accept="image/*" aria-label="Upload barcode photo"></label><details class="label-edit" id="barcode-edit"><summary>Enter barcode</summary><form id="barcode-form" class="barcode-entry"><div class="field"><label class="sr-only" for="barcode">UPC / EAN barcode</label><input id="barcode" type="text" inputmode="numeric" pattern="[0-9]{8}|[0-9]{12,14}" placeholder="UPC / EAN / GTIN digits" required maxlength="14"></div><button class="primary" type="submit">Look up product</button></form></details></div>${scanHelp("Product data may be incomplete. Verify the current label.","Decode sample barcode photo","sample-barcode")}`;
 if(mode==="photo")return `${novaEnabled()?mealRestaurantCard():""}${captureArea("photo",photoPrivacy("photo"))}${novaEnabled()?'<details class="label-settings"><summary>Recognition options</summary><label class="label-fallback"><input id="meal-cloud" type="checkbox" checked><span><strong>Use cloud recognition</strong><small>Turn off for on-device recognition (limited to 101 food categories).</small></span></label><div class="field"><label for="meal-hint">Food context (optional)</label><input id="meal-hint" maxlength="120" placeholder="e.g. sweet, savory, cooking method or cuisine" autocomplete="off" aria-describedby="meal-hint-help"><small id="meal-hint-help">Food details only; do not include personal information or allergy history.</small></div></details>' :''}<div id="photoTools" class="hidden processing-card"><div id="aiStatus" role="status" aria-live="polite"></div><div id="candidates" aria-live="polite"></div><div class="meal-retry"><button class="text-link" data-action="recognize-food">Identify again</button>${novaEnabled()?'<button class="text-link" data-action="recognize-local">Use device instead</button>':""}</div></div><details class="label-edit" id="dish-edit"><summary>Enter dish name manually</summary><form id="dish-form" class="dish-entry"><div class="field"><label for="dish">Dish name or description</label><input id="dish" required type="text" placeholder="e.g. Pad Thai or acarajé"></div><button class="primary" type="submit">Check dish</button></form></details>${scanHelp("Photos cannot verify ingredients or cross-contact. Confirm or correct each detected food.","Try sample photo","sample-food")}`;
 if(mode==="label")return `${evidenceContext()}${captureArea("label",photoPrivacy("label"))}${readingSettings("label")}<div id="ocrTools" class="hidden label-processing"><div id="aiStatus" role="status" aria-live="polite"></div><button type="button" class="text-link" data-action="retry-label">Read again</button></div><details class="label-edit" id="label-edit"><summary>Need to enter ingredients by hand?</summary><form id="label-form"><div class="field"><label for="ingredients">Ingredients and warnings on the package</label><textarea id="ingredients" required maxlength="16000" placeholder="Ingredients: … Contains: … May contain: …"></textarea></div><button class="primary wide-action" type="submit">Check ingredients</button></form></details>${scanHelp("Always verify the original packaging.", "Read sample label photo",evidenceLink?"":"sample-ocr")}`;
 const restaurant=menuSource==="restaurant";
 return `<div class="dining-entry"><div class="dining-source-switch" role="group" aria-label="Menu source"><button class="dining-source ${!restaurant?"active":""}" data-menu-source="camera" aria-pressed="${!restaurant}">${icon("camera")}<span><strong>Scan menu</strong></span></button><button class="dining-source ${restaurant?"active":""}" data-menu-source="restaurant" aria-pressed="${restaurant}">${icon("search")}<span><strong>Find restaurant</strong></span></button></div>
 
 ${restaurant?`<div class="dining-find"><form id="restaurant-search"><div class="field restaurant-autocomplete"><label for="restaurant-name">Restaurant name</label><div class="restaurant-search-input">${icon("search")}<input id="restaurant-name" maxlength="100" placeholder="Search for a restaurant" required autocomplete="off" ${placesEnabled()?'role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="restaurant-options" aria-describedby="places-status"':""}></div>${placesEnabled()?'<div id="restaurant-options" class="restaurant-options" role="listbox" aria-label="Restaurant locations" hidden></div><div class="restaurant-near-row"><button type="button" class="restaurant-near" id="restaurant-near">⌖ Search near me</button><a href="https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html" target="_blank" rel="noopener noreferrer">Amazon Location · data sources</a></div><p id="places-status" class="restaurant-status" role="status">Type a name to see suggestions. Add a city to narrow the search.</p>':""}</div><div class="field restaurant-location"><label for="restaurant-location">City or location <span class="restaurant-field-note">· fills automatically</span></label><input id="restaurant-location" maxlength="100" placeholder="City or branch address" required autocomplete="off"><div id="restaurant-selected" class="restaurant-selected" hidden></div></div><button type="submit" class="primary wide-action">Find menu online</button></form><p class="hint">Results appear automatically. Check the branch and confirm ingredients with the restaurant. Searches use Nova without your allergy profile. Nearby search shares approximate location only if you opt in.</p><div id="restaurant-search-status" role="status" aria-live="polite"></div><button class="text-link" type="button" data-action="external-menu-search">Search the web manually ↗</button></div>`:`${menuCapture()}`}
 <details class="menu-manual" id="menu-edit"><summary>${restaurant?"Use or edit a menu manually":"Enter or correct menu text"}</summary><form id="menu-form">${restaurant?`<div class="field"><label for="dining-source-url">Official menu link (optional)</label><input id="dining-source-url" type="url" maxlength="500" placeholder="https://restaurant.example/menu"><button type="button" class="secondary" data-action="import-menu">Import menu text</button><p class="hint">Imports structured menu data when the website allows browser access. For PDFs or blocked sites, paste dishes below.</p><div id="dining-import-status" role="status"></div></div>`:""}<div class="field"><label for="ingredients">Menu items & descriptions</label><textarea id="ingredients" required maxlength="12000" placeholder="One dish per line, including sauces and ingredients…"></textarea></div><button class="primary wide-action" type="submit">${restaurant?"Update menu results":"Check menu text"}</button></form></details>${scanHelp("Menu findings are not a safety rating.","Try sample menu","sample-menu")}</div>`;

}
function makeResult({title,source,kind,text="",matches=[],dishes=[],sourceUrl="",sourceRefs=[],questions=[],missing=false,demo=false,checked=all(),items=[]}){return {id:Date.now()+Math.random(),timestamp:new Date().toISOString(),title,source,kind,text,matches,dishes,sourceUrl,sourceRefs,questions,missing,demo,profile:checked,items}}
function registerScanIngredients(r,allowUnheaded=false){
 if(!["Label","Barcode"].includes(r.kind))return;
 if(!r.ingredientsData)r.ingredientsData=registerIngredients(r.text,{kind:r.kind,profile:r.profile||[],missing:r.missing,allowUnheaded:allowUnheaded||r.demo||r.source?.includes("Entered label text"),matches:r.matches||[]});
 if(r.ingredientsData.incomplete)r.missing=true;
}
function ingredientsView(r,saved){
 const data=r.ingredientsData;if(!data)return "";
 const entries=Array.isArray(data.ingredients)?data.ingredients:[],warnings=Array.isArray(data.advisories)?data.advisories:[];
 const alternateWarnings=Array.isArray(data.alternateAdvisories)?data.alternateAdvisories:[],unclear=Array.isArray(data.unclear)?data.unclear:[];
 const tile=entry=>{const listed=entry.listed||[],possible=entry.possible||[];return '<li class="ingredient-token '+(listed.length?"has-match":possible.length?"has-advisory":"")+'"><span>'+escapeHTML(entry.name)+'</span>'+(listed.length||possible.length?'<small>'+escapeHTML([...listed,...possible].join(", "))+' · '+(listed.length?"Listed term":"Check term")+'</small>':'')+'</li>'};
 const warningsBlock=(heading,items,cls="")=>items.length?'<div class="ingredient-warnings '+cls+'"><h4>'+heading+'</h4><ul>'+items.map(w=>'<li>'+escapeHTML(w)+'</li>').join("")+'</ul></div>':"";
 const heading=r.comparison?"Ingredients on package":r.kind==="Barcode"?"Ingredients from database":"Recognized ingredients";
 const count=entries.length?entries.length+" ingredient entr"+(entries.length===1?"y":"ies")+" read":"No readable ingredient list";
 return '<section class="ingredient-register" aria-label="Recognized ingredients"><div class="feature-heading"><span class="tile-symbol">'+icon("label")+'</span><div><h3>'+heading+'</h3><p>'+count+'</p></div></div>'+
  (entries.length?'<ul class="ingredient-tokens">'+entries.map(tile).join("")+'</ul>':'<p class="hint">Retake a close photo of the complete ingredient list and allergen statements.</p>')+
  warningsBlock("Allergen statements &amp; advisories",warnings)+warningsBlock("Additional warning text — verify on package",alternateWarnings,"alternate-warnings")+warningsBlock("Unclear label text — verify on package",unclear,"unclear-warnings")+
  (data.alternateReading?'<details class="scanner-more alternate-reading"><summary>Compare differing readings</summary><p class="hint">The two readings differ. Allergen terms from both readings are checked; verify the wording on the package.</p><div class="ingredient">'+escapeHTML(String(r.text||"").slice(r.labelPrimaryLength+1))+'</div></details>':'')+
  '<details class="scanner-more ingredient-source"><summary>View original evidence</summary><p class="hint">Source wording is retained for comparison with the packaging. It is not independently verified.</p><div class="ingredient">'+escapeHTML(r.text||"No source text available.")+'</div>'+(!saved&&r.kind==="Label"&&!(r.demo&&r.comparison)?'<button class="text-link" data-action="edit-label">Correct ingredient reading</button>':'')+'</details></section>';
}

function showResult(r,record=true,saved=false){
 let originalProfile=null;
 if(isPackaged(r)){
  const checked=r.demo?r.profile:all();
  const rechecked=assessPackagedScan(r,checked);
  if(saved&&rechecked.changed)originalProfile=rechecked.previous;
  r=rechecked.assessment;
  if(originalProfile!==null)r={...r,originalProfile};
 }else registerScanIngredients(r);
 last=r;if(record&&!r.demo&&profile.rememberHistory!==false){recordScan(r)}const target=$(saved?"#history-result":"#result");if(!target)return;
 const compact=r.kind==="Label"||r.kind==="Barcode";
 const isMenu=r.kind==="Menu",isMeal=r.kind==="Meal";
 const direct=r.matches.filter(m=>m.type==="match"),poss=r.matches.filter(m=>m.type==="possible");
 const status=direct.length?"danger":poss.length||r.missing||!r.profile?.length?"warning":"neutral";
 const readable=compact&&!!r.ingredientsData?.ingredients?.length;
 const msg=direct.length?"Ingredient match found":poss.length?"Possible allergen exposure":!r.profile?.length?"Select an allergy profile to personalize results":readable?"No selected allergen terms found":r.missing?"Insufficient evidence":"No selected terms matched · safety unknown";
 const readNote=compact&&readable?(r.missing?"Partial or differing reading. Verify the full package and allergen warnings.":"Based on the scanned text only. Verify the package and cross-contact."):"";
 const statusCopy=readNote&&!direct.length&&!poss.length?'<div class="scan-status-copy"><strong>'+msg+'</strong><small>'+readNote+'</small></div>':msg;
 const declared=!r.profile?.length&&compact?listedAllergens(r):[];
 const directNames=[...new Set(direct.map(m=>m.allergen))];
 const possibleNames=[...new Set(poss.map(m=>m.allergen))];
 const matchAction=compact&&direct.length?'<div class="allergen-action"><span class="allergen-kicker">Ingredient match found</span><strong>Do not eat — '+escapeHTML(directNames.join(", "))+' listed</strong><span>'+escapeHTML(r.comparison?"At least one source lists ingredients matching your allergy profile.":r.kind==="Barcode"?"The product database lists ingredients matching your allergy profile.":"The extracted label text lists ingredients matching your allergy profile.")+' Verify the current package; do not eat if the match is confirmed or you are unsure.</span><div class="allergen-evidence">'+direct.map(m=>'<b>'+escapeHTML(m.allergen)+': </b>'+escapeHTML([...new Set((m.evidence||[]).filter(e=>e.type==="match").map(e=>e.term))].join(", ")||(m.terms||[]).join(", "))).join(" · ")+'</div></div>':compact&&poss.length?'<div class="allergen-action"><span class="allergen-kicker">Possible allergen exposure</span><strong>Check before eating — '+escapeHTML(possibleNames.join(", "))+'</strong><span>Possible, advisory or ambiguous evidence. Do not eat if you cannot confirm the ingredients and cross-contact.</span></div>':null;
 const q=r.questions.length?r.questions:compact?["Does the current package list every ingredient, including any sub-ingredients?","Does the manufacturer disclose possible cross-contact with my allergens?"]:["Can you confirm all ingredients, including sauces, seasonings and garnishes?","Are equipment, utensils, fryers or preparation surfaces shared with my allergens?"];
 const coverage=(r.profile||[]).map(a=>{const m=r.matches.filter(x=>x.allergen===a);const label=m.some(x=>x.type==="match")?"Term match":m.length?"Possible":readable?"Not found in readable text":"Not established";return `<span class="coverage-chip ${m.some(x=>x.type==="match")?"danger":m.length?"warning":"neutral"}"><b>${escapeHTML(a)}</b> · ${label}</span>`}).join("");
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
 target.innerHTML=`<section class="panel culinary-result${compact?" packaged-result":""}"><div class="result-head"><div><h2>${escapeHTML(String(r.title).replace(/^Evidence Check · /,"Package label · "))}</h2><p>${escapeHTML(r.source)}</p></div><div class="result-meta"><span class="chip neutral">${r.demo?"Example":saved?"Saved · "+escapeHTML(new Date(r.timestamp).toLocaleDateString()):escapeHTML(r.kind)}</span>${saved?'<button class="text-link" data-action="close-history-result">Close details</button><button class="text-link history-detail-delete" data-delete-scan="'+escapeHTML(r.id)+'">Delete scan</button>':'<button class="text-link" data-action="new-scan">New scan</button>'}</div></div><div class="status ${status}" role="status">${matchAction||(r.kind==="Menu"?r.profile?.length?"Menu findings · verify with restaurant":"Set up an allergy profile":statusCopy)}</div>${declared.length?'<div class="note scanner-inline-warning"><strong>Listed allergens in this source: '+escapeHTML(declared.join(", "))+'.</strong> Select your allergy profile for a personal warning; verify the current package.</div>':""}${compact?ingredientsView(r,saved):""}${compact&&!r.demo&&!saved&&direct.length?'<div class="alternative-next"><strong>Looking for another option?</strong><p>Compare the current label of a different product against your allergens. We cannot recommend a product as allergy-free.</p><button class="secondary" data-mode="barcode">Check another product</button> <button class="text-link" data-mode="label">Read another label</button></div>':""}${compact&&r.missing&&(direct.length||poss.length||!readable)?'<p class="hint package-read-note">The reading may be incomplete. Verify the full package; missing terms do not establish absence.</p>':""}${!saved&&r.kind==="Barcode"&&r.missing&&!r.demo?'<div class="barcode-next"><strong>'+(r.productFound===false?'Product ingredients unavailable':'Product found — ingredient evidence incomplete')+'</strong><p>'+(r.limitedLanguage?'This ingredient language has limited matching coverage. ':'')+'Read the actual package to check your allergies. A product name alone cannot establish ingredients.</p><button class="primary" data-action="compare-evidence">Scan ingredient label →</button></div>':""}${!saved&&r.kind==="Barcode"&&!r.demo?(memoryEvidencePanel(r)||linkedLabelNotice(r)):""}${evidencePanel(r)}${menuOverview}${isMenu&&!saved&&!r.demo?'<div class="menu-result-actions">'+menuSaveAction(r)+'</div>':""}${r.kind==="Menu"&&r.source.includes("Partial reading")?'<div class="note scanner-inline-warning">Some menu text could not be read or grouped reliably. The findings cover only the extracted dishes. Check the original menu.</div>':""}${menuWarnings}${menuUnassigned}${r.kind==="Menu"&&Array.isArray(r.sourceRefs)&&r.sourceRefs.length?menuSourceLinks(r.sourceRefs):""}${r.kind==="Menu"&&!r.sourceRefs?.length&&safeMenuLink(r.sourceUrl)?'<p><a target="_blank" rel="noopener noreferrer" href="'+escapeHTML(safeMenuLink(r.sourceUrl))+'">Review the supplied menu source ↗</a></p>':""}<div class="result-summary" ${r.kind==="Menu"||compact?'hidden':""}><div><strong>${new Set(direct.map(m=>m.allergen)).size}</strong><span>Matched allergens</span></div><div><strong>${new Set(poss.map(m=>m.allergen)).size}</strong><span>Possible exposures</span></div><div><strong>${r.profile?.length||0}</strong><span>Allergens checked</span></div></div><div class="hint">Profile checked: ${r.profile?.length?escapeHTML(r.profile.join(", ")):"No allergens selected"}</div>${originalProfile!==null?'<p class="hint history-recheck"><strong>Rechecked with your current profile.</strong> At the original scan: '+escapeHTML(originalProfile.length?originalProfile.join(", "):"No allergens selected")+'. Original record unchanged.</p>':""}${isMenu||compact?'<details class="menu-profile-summary"><summary>Allergens checked</summary><div class="coverage">'+coverage+'</div></details>':'<div class="coverage">'+coverage+'</div>'}${!r.profile?.length?'<button class="primary" data-page="profile">Set up my allergies</button>':""}${itemRows?'<div class="hr"></div><h3>Menu · ' + menuItems.length + ' dishes</h3><p>Each dish includes its allergen indicator and a question for the kitchen.</p><div class="dining-filters" role="group" aria-label="Filter menu items"'+(!r.profile?.length?' hidden':'')+'><button class="secondary active" data-dining-filter="all" aria-pressed="true">All dishes</button><button class="secondary" data-dining-filter="unconfirmed" aria-pressed="false">No listed match</button><button class="secondary" data-dining-filter="possible" aria-pressed="false">Potential</button><button class="secondary" data-dining-filter="listed" aria-pressed="false">Listed</button></div><div id="menu-filter-empty" class="hint hidden" role="status">No menu items match this filter.</div><div class="menu-items">'+itemRows+'</div>':""}${evidenceRows?'<details class="scanner-more"><summary>Why these allergens were flagged</summary>'+evidenceRows+'</details>':""}${!saved?productMemoryAction(r):""}
 ${r.dishes.map(d=>`<div class="hr"></div><h3>Typical ingredients${r.dishes.length>1?" · "+escapeHTML(d.name):""}</h3><p>${escapeHTML(d.region)} · actual ingredients unverified</p><div class="ingredient">${escapeHTML(d.ingredients)}</div>`).join("")}
 ${r.text&&!isMeal&&!compact?(isMenu?'<details class="menu-raw"><summary>Show retrieved menu text</summary><div class="ingredient">'+escapeHTML(r.text)+'</div></details>':'<div class="hr"></div><h3>' +(r.kind==="Label"?"Ingredients & allergen statements":r.kind==="Barcode"?"Product ingredients & allergen data":"Source text")+'</h3><div class="ingredient">'+escapeHTML(r.text)+'</div>'):""}
 ${r.sourceUrl&&/^https:\/\/[^/]*openfoodfacts\.org\//i.test(r.sourceUrl)?'<p style="margin-top:12px"><a target="_blank" rel="noopener noreferrer" href="'+escapeHTML(r.sourceUrl)+'">Open product database record</a></p>':""}
 ${!saved&&r.kind==="Label"&&r.missing&&!(r.demo&&r.comparison)?'<div class="scanner-result-actions"><button class="secondary" data-action="edit-label">Correct ingredient reading</button></div>':!saved&&r.kind==="Menu"?'<div class="scanner-result-actions"><button class="secondary" data-action="edit-menu">Correct menu text</button></div>':""}${isMeal?'<div class="hr"></div><h3>Questions to verify</h3>':'<details class="scanner-more"><summary>Verification questions and report</summary>'}<ul class="questions">${q.map(s=>'<li>'+escapeHTML(s)+'</li>').join("")}</ul><div class="actions"><button class="secondary" data-action="copy-questions">Copy questions</button><button class="secondary" data-action="copy-report">Copy evidence report</button></div>${!isMeal?"</details>":""}<div class="note"><strong>Do not use this result as a safety determination.</strong> Ingredient lists may be incomplete, food preparation varies and cross-contact cannot be determined by these tools. Verify the current packaging or ask the manufacturer/preparer. If unsure, do not eat the food. <a href="https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label" target="_blank" rel="noopener">FDA guidance</a>.</div></section>`;
 if(desktop()&&!r.demo&&r.kind!=="Menu")target.insertAdjacentHTML("beforeend",'<div class="aw-result-log"><button class="aw-link" data-page="choose">Scan another product →</button></div>');
 if(record||saved){target.scrollIntoView({behavior:"smooth",block:"start"});if(record)refreshRecent();}
}
function refreshRecent(){const holder=document.querySelector(".recent-panel");if(!holder)return;const fresh=document.createElement("div");fresh.innerHTML=recentView();const updated=fresh.querySelector(".recent-panel");if(updated)holder.replaceWith(updated)}
function analyzeLabel(raw,demo=false,automatic=null){
 const parsed=automatic?null:isolateLabel(raw);
 const filtered=automatic?raw:parsed.hasIngredients?parsed.text:raw.trim();
 const checked=evidenceLink?.demo?evidenceLink.profile:all();
 const r=makeResult({title:demo?"Sample ingredient label":"Ingredient label check",source:demo?"Synthetic label · not a real product":automatic?(automatic.source==="nova"?"Amazon Nova fallback":automatic.source==="device+nova"?"Device and Nova reading":"On-device OCR")+" · provisional text": "Entered label text · not independently verified",kind:"Label",text:filtered,matches:readLabel(filtered,checked,[]),missing:automatic?automatic.incomplete:!filtered.trim()||(!parsed.hasIngredients&&parsed.hasAdvisory&&parsed.text===filtered),demo,checked});
 r.labelReadSource=automatic?.source||"entered";r.labelLanguage=automatic?.language||"unknown";r.labelIncomplete=automatic?!!automatic.incomplete:!!parsed.incomplete;
 if(automatic?.alternateText&&automatic.primaryText)r.labelPrimaryLength=automatic.primaryText.length;
 registerScanIngredients(r,!automatic);
 if(evidenceLink){const db=evidenceLink,c=compareProductEvidence(db,r,checked);r.title="Package label · "+db.title;r.source=db.demo?"Illustrative product and label · not real":db.source+" + "+r.source;r.demo=demo||db.demo;r.matches=c.matches;r.missing=db.missing||r.missing;r.sourceUrl=db.sourceUrl;r.barcode=db.barcode||db.text.match(/^Barcode: (\d+)$/m)?.[1]||null;r.productName=db.productFound===false?"Product "+r.barcode:db.title;r.comparison={rows:c.rows,differences:c.differences,databaseIncomplete:c.databaseIncomplete,labelIncomplete:c.labelIncomplete,databaseSource:db.source,databaseText:db.text.slice(0,4000)}}
 showResult(r);
 if(rememberLinked&&r.barcode&&automatic&&!r.demo)saveProductResult(r);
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
  update(!read.text?"Could not identify ingredients. Retake a close-up of the ingredient panel.":read.incomplete?"Partial ingredient reading. Check the original label for missing words.":read.source==="nova"?"Ingredients recognized with Nova after the device scan.":"Ingredients recognized on your device.");
  if(read.cloudFailed)update("Cloud fallback unavailable. "+$("#aiStatus").textContent);
  if(read.text)analyzeLabel(read.text,mediaExample,{...read,language:({eng:"en",spa:"es",por:"pt",fra:"fr",deu:"de",ita:"it"})[lang]||"unknown"});
  else{$("#result").innerHTML='<section class="panel"><h3>Ingredients not readable</h3><div class="status warning">Insufficient evidence</div><p>No ingredient conclusion was made. Retake a close photo showing the ingredients and allergen warnings, or enter them manually.</p>'+(evidenceLink?'<p class="note">No comparison was completed. Product database findings remain unverified: '+escapeHTML(evidenceLink.matches.length?evidenceLink.matches.map(m=>m.allergen+" ("+(m.type==="match"?"term listed":"possible")+")").join(", "):"No selected term matched; absence is not established.")+'</p>':"")+'<button class="secondary" data-action="edit-label">Enter ingredients</button></section>';$("#result").scrollIntoView({behavior:"smooth",block:"start"})}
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
  else{$("#result").innerHTML='<section class="panel"><h3>Menu items not readable</h3><div class="status warning">Insufficient evidence</div><p>No dish conclusion was made. Try a closer photo of one menu column, or enter each dish and its description on a separate line.</p><button class="secondary" data-action="edit-menu">Enter menu text</button></section>'}
 }finally{if(retry?.isConnected)retry.disabled=false}
}
function analyzeDish(raw,demo=false){const a=investigateNovaDish(raw,selectedNova,profile.selected,profile.custom);const hasNova=selectedNova&&selectedNova.label.trim().toLowerCase()===raw.trim().toLowerCase();const r=makeResult({title:a.dishes.length===1?a.dishes[0].name:raw.trim()||"Prepared meal review",source:hasNova?"Cloud AI · user-confirmed dish name · typical ingredients are unverified":a.dishes.length?"Illustrative recipe reference · actual ingredients unverified":"No supported recipe match · actual ingredients unknown",kind:"Meal",text:raw,matches:a.results,dishes:a.dishes,questions:[...new Set(a.dishes.flatMap(d=>d.questions))],missing:true,demo});showResult(r)}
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
function guidedDemo(kind){menuSource="camera";resetMedia();page="scan";location.hash="scan";home=false;mode=kind;last=null;render();mediaExample=true;const raw=kind==="menu"?SAMPLE_MENU:DEMO_LABEL;$("#ingredients").value=raw;if(kind==="menu")analyzeMenu(raw,true,DEMO_PROFILE);else showResult(makeResult({title:"Sample chocolate snack",source:"Fictional label · sample profile · not a real product",kind:"Label",text:raw,matches:readLabel(raw,[...demoAllergens]),demo:true,checked:[...demoAllergens]}));}
async function barcodePhoto(file,demo=false){
 if(!validImage(file))return;
 const req=++scanRequest;last=null;const url=URL.createObjectURL(file);
 $("#result").innerHTML='<section class="panel"><h3>Reading barcode photo…</h3><p>Decoding on this device. Your image is not uploaded.</p></section>';
 try{
  const code=await decodeBarcodeImage(url);
  if(req!==scanRequest||mode!=="barcode"||page!=="scan")return;
  $("#barcode").value=code;barcode(code,demo,"Photo decoded · ");
 }catch(e){
  if(req===scanRequest&&page==="scan"&&mode==="barcode")$("#result").innerHTML='<section class="panel"><h3>Barcode could not be read</h3><div class="status warning">No product identified</div><p>'+escapeHTML(e.message==="Multiple barcodes found"?"More than one code was found. Crop the image to one package barcode.":"Try a clear, well-lit, tightly framed UPC or EAN barcode, or enter the printed digits manually.")+'</p><div class="actions"><button class="secondary" data-action="camera">Try live camera</button><button class="secondary" data-action="edit-barcode">Enter barcode number</button></div></section>';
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
  else await upload(file,type==="ocr",true);
 }catch(e){toast("Sample unavailable. Choose your own photo instead.")}
 finally{if(button.isConnected)button.disabled=false}
}
function reportText(r){return ["AllerWise evidence report — NOT a safety determination",r.title,r.source,"Profile checked: "+(r.profile||[]).join(", "), "Date: "+r.timestamp,...(r.originalProfile?["Saved evidence rechecked with current profile. Original scan profile: "+(r.originalProfile.join(", ")||"No allergens selected")]:[]),...(r.comparison?.rows||[]).map(row=>row.allergen+" | Database: "+EVIDENCE_STATES[row.database]+" | Package: "+EVIDENCE_STATES[row.label]),...r.matches.map(m=>m.allergen+": "+m.type+" | "+m.detail+" | "+(m.evidence||[]).map(e=>e.source+": "+e.excerpt).join("; ")), "Always verify current ingredients and cross-contact with the manufacturer or preparer."].join("\n")}

function productMemoryAction(r){
 if(r.demo||!["Barcode","Label"].includes(r.kind))return "";
 if(!availableCloud())return cloud.available?'<aside class="product-memory-action"><h3>Remember this product</h3><p>Sign in to save barcode-linked labels and optionally help build the shared product catalog.</p><button class="secondary" data-page="account">Sign in</button></aside>':"";
 if(r.kind==="Barcode"&&normalizedGTIN(r.barcode))return '<aside class="product-memory-action"><h3>Remember this product</h3><p>Scan the ingredients on this exact package to add its label to your private product memory.</p><button class="secondary" data-action="remember-label">Scan &amp; remember label</button></aside>';
 if(r.kind==="Label"&&r.labelIncomplete===false&&r.labelReadSource){
  const code=r.barcode||"036000291452";
  const observation=labelObservation(r,code,r.productName);if(!observation)return "";
  const shareable=r.barcode&&canContributeLabel({...observation,captured_at:r.timestamp||new Date().toISOString()});
  return '<aside class="product-memory-action"><h3>Remember this product</h3><p>Keep this label in your private memory, or contribute its ingredients to the shared catalog. Your photo and allergies are never shared.</p><button class="secondary" data-action="'+(r.barcode?'save-product-label':'link-product-label')+'">'+(r.barcode?'Remember this label':'Link barcode &amp; remember')+'</button>'+(shareable?'<button class="primary community-share" data-action="share-scanned-label">Contribute label to AllerWise</button>':'')+'<p id="product-memory-status" class="hint" role="status"></p><button class="text-link" data-page="products">View product memory →</button></aside>';
 }
 return "";
}
function linkProductLabel(){
 if(!availableCloud()||last?.kind!=="Label"||!labelObservation(last,"036000291452","Product"))return;
 const reading=structuredClone(last);resetMedia();pendingProductLabel=reading;mode="barcode";home=false;last=null;render();window.scrollTo({top:0,behavior:"instant"});
}
function finishLabelLink(r,code,product){
 if(!availableCloud())return;
 r={...r,barcode:code,productName:product?.name||"Product "+code,title:"Label · "+(product?.name||code)};
 pendingProductLabel=null;mode="label";last=r;render();saveProductResult(r);
}
async function saveProductResult(r){
 const observation=labelObservation(r,r.barcode,r.productName);
 if(!availableCloud()||productSavePending)return;
 if(!observation){toast("A complete ingredient reading and valid barcode are needed.");return}
 const generation=epoch,scanId=r.id;productSavePending=true;
 const status=t=>{if(generation===epoch&&last?.id===scanId){const el=$("#product-memory-status");if(el)el.textContent=t;}};
 status("Saving your product label…");
 try{
  const result=await serialize(()=>generation===epoch?store.rememberProduct(observation):null);
  if(!result||generation!==epoch)return;
  status(result.duplicate?"Already remembered in your account.":"Remembered in your account.");
  productMemoryStatus="";productMemoryRows=[];productContributions=null;
  toast(result.duplicate?"Label already remembered.":"Product label remembered.");
 }catch(e){if(generation===epoch){status("Could not save. Check your connection or remove an older reading if your memory is full.");toast("Product label not saved.")}}
 finally{if(generation===epoch)productSavePending=false}
}
function consentForLabel(row){
 return confirm("Contribute this label for barcode "+row.gtin+"?\n\nCheck the barcode, ingredients and all allergen statements against the actual package. Share only if the full reading is accurate.\n\n"+row.label_text+"\n\nOnly the ingredient and advisory text may become visible to others when matching reports from two verified accounts agree. No photo, name or allergies are shared. Contribution expires after 90 days and can be withdrawn in Product memory.");
}
function shareError(e){
 if(e?.code==="42501")return "Verify your email and sign in again before contributing.";
 if(e?.code==="23505"||e?.code==="WRITE_CONFLICT")return "You already contributed another reading for this barcode. Withdraw it in Product memory before sharing a replacement.";
 return "Could not contribute this label. It may be incomplete, outdated, or the contribution limit may have been reached. Try Product memory.";
}
async function shareScannedLabel(r){
 if(!availableCloud()||productSharePending||productSavePending){toast("Wait for your label to finish saving, then try again.");return}
 const value=labelObservation(r,r.barcode,r.productName);
 if(!value||!canContributeLabel({...value,captured_at:r.timestamp||new Date().toISOString()})){toast("Scan a complete readable ingredient label first.");return}
 if(!consentForLabel(value))return;
 const generation=epoch,scanId=r.id;productSharePending=true;
 const status=t=>{if(generation===epoch&&last?.id===scanId){const el=$("#product-memory-status");if(el)el.textContent=t}};
 status("Submitting your label…");
 try{
  const result=await serialize(async()=>{if(generation!==epoch)return null;const saved=await store.rememberProduct(value);if(generation!==epoch)return null;if(!canContributeLabel(saved.row))throw Error("Scan a fresh label");return store.contributeProduct(saved.row.id)});
  if(!result||generation!==epoch)return;
  status("Contribution recorded. Shared ingredients require matching reports from two verified accounts.");
  toast("Thank you for contributing!");productMemoryRows=[];productMemoryStatus="";productContributions=null;
 }catch(e){if(generation===epoch){status(shareError(e));toast("Contribution not submitted.");productMemoryStatus=""}}
 finally{if(generation===epoch)productSharePending=false}
}
async function shareSavedLabel(id){
 const row=productMemoryRows.find(x=>String(x.id)===id);
 if(!row||!availableCloud()||productSharePending||!canContributeLabel(row)||!consentForLabel(row))return;
 const generation=epoch;productSharePending=true;
 try{await serialize(()=>generation===epoch?store.contributeProduct(id):null);if(generation===epoch){toast("Contribution recorded; matching reports are required.");await refreshProductMemory(true)}}
 catch(e){if(generation===epoch)toast(shareError(e))}
 finally{if(generation===epoch)productSharePending=false}
}
async function withdrawSharedLabel(id){
 if(!availableCloud()||productSharePending||!productContributions?.some(x=>String(x.label_id)===id)||!confirm("Withdraw this shared label? Your private saved label stays in your account. The shared catalog will be reassessed."))return;
 const generation=epoch;productSharePending=true;
 try{await serialize(()=>generation===epoch?store.withdrawContribution(id):null);if(generation===epoch){toast("Contribution withdrawn.");await refreshProductMemory(true)}}
 catch{if(generation===epoch)toast("Could not withdraw. Please retry.")}
 finally{if(generation===epoch)productSharePending=false}
}
async function recallProduct(code){
 if(!store||!normalizedGTIN(code))return null;
 const limited=async(task)=>{let timer;try{return await Promise.race([task,new Promise(resolve=>{timer=setTimeout(()=>resolve([]),3500)})])}catch{return []}finally{clearTimeout(timer)}};
 const [own,catalog,community]=await Promise.all([availableCloud()?limited(store.productLabels(code)):[],limited(store.catalogLabels(code)),store.communityProduct?limited(store.communityProduct(code)):null]);
 return {gtin:normalizedGTIN(code),own,catalog,community:Array.isArray(community)?null:community};
}
function memoryEvidencePanel(r){
 if(!productRecall||productRecall.gtin!==normalizedGTIN(r.barcode))return "";
 const {own,catalog,community}=productRecall,rows=[...own.map(x=>({...x,origin:"Your label",observed:x.captured_at})),...catalog.map(x=>({...x,origin:"Reviewed catalog",observed:x.label_observed_on}))];
 if(community?.state==="corroborated"&&community.label_text)rows.push({...community,product_name:r.title||"Product label",origin:"Community-corroborated · "+community.report_count+" matching accounts",observed:community.last_observed_on});
 if(!rows.length&&!community)return "";
 const communityNotice=community?.state==="pending"?'<div class="note"><strong>Community label awaiting confirmation</strong><p>One matching verified account is not enough to publish ingredients. Scan the current package to contribute an independent reading.</p></div>':community?.state==="conflict"?'<div class="note"><strong>Community labels disagree</strong><p>Shared ingredient text is withheld. Scan your current package; recipes or readings may differ.</p></div>':community?.state==="corroborated"?'<div class="community-note"><strong>Community-corroborated label</strong><p>'+escapeHTML(community.report_count)+' verified accounts submitted matching label text. Not manufacturer-verified; always check the current package.</p></div>':"";
 return `<section class="product-memory-panel"><div class="feature-heading"><span class="tile-symbol">${icon("label")}</span><div><h3>Remembered product labels</h3><p>Earlier package evidence · not a current verification</p></div></div>${communityNotice}${evidenceConflict(rows)?'<div class="note"><strong>Different ingredient readings found.</strong> Compare with the exact package in your hand before eating.</div>':""}${memoryFindings(rows,all()).map(x=>{const direct=x.matches.filter(m=>m.type==="match").map(m=>m.allergen),possible=x.matches.filter(m=>m.type==="possible").map(m=>m.allergen);return `<article class="product-memory-row"><div><strong>${escapeHTML(x.product_name)}</strong><small>${escapeHTML(x.origin)} · ${escapeHTML(new Date(x.observed).toLocaleDateString())}</small></div>${direct.length?'<div class="status danger"><strong>Previously listed: '+escapeHTML(direct.join(", "))+'</strong><p>Do not eat if the current label confirms the match or you cannot verify it.</p></div>':possible.length?'<div class="status warning">Previous possible exposure: '+escapeHTML(possible.join(", "))+'</div>':'<p class="hint">No selected terms identified in this earlier reading. Safety remains unknown.</p>'}<details class="scanner-more"><summary>View saved ingredient evidence</summary><div class="ingredient">${escapeHTML(x.label_text)}</div></details></article>`}).join("")}<p class="hint">Recipes, packaging and regional variants can change. Earlier readings may contain OCR mistakes. Check the current label every time.</p></section>`;
}
function productMemoryView(){
 const account=availableCloud();
 return `<div class="page-title"><h1>Product memory.</h1><p>Your saved ingredient readings and optional contributions to AllerWise’s shared product catalog.</p><button class="text-link" data-page="history">← Scan history</button></div><section class="panel product-memory-panel"><div class="result-head"><div><h2>Remembered labels</h2><p>${account?productMemoryRows.length+" of "+MEMORY_LIMIT+" saved label readings":"Sign in to keep your product labels across devices."}</p></div>${account?'<button class="secondary" data-action="refresh-product-memory">Refresh</button>':'<button class="primary" data-page="account">Sign in</button>'}</div><p class="hint">Saved labels are private by default. Contribute only after checking ingredients and advisories against the package. Two matching reports are required before the shared text appears. Earlier readings are not safety guarantees. Removing a label here is separate from removing a check from scan history.</p><div role="status">${productMemoryStatus==="Ready"?"":escapeHTML(productMemoryStatus)}</div>${account&&productMemoryRows.length?productMemoryRows.map(x=>`<article class="product-memory-row"><div class="result-head"><div><strong>${escapeHTML(x.product_name)}</strong><small>GTIN ${escapeHTML(x.gtin)} · ${escapeHTML(new Date(x.captured_at).toLocaleDateString())}</small></div><button class="secondary product-memory-delete" data-action="forget-product-label" data-product-label="${escapeHTML(x.id)}">Delete</button></div><details class="scanner-more"><summary>Ingredients from saved label</summary><div class="ingredient">${escapeHTML(x.label_text)}</div></details>${contributionControls(x)}</article>`).join(""):account&&productMemoryStatus==="Ready"?'<div class="empty"><h3>No remembered labels yet</h3><button class="primary" data-mode="barcode">Scan a barcode</button></div>':""}</section>`;
}
function contributionControls(row){
 if(productContributions===null)return '<p class="hint">Contribution status unavailable. Refresh to check.</p>';
 const shared=productContributions.find(x=>String(x.label_id)===String(row.id)),id=escapeHTML(row.id);
 if(shared)return '<div class="community-controls"><span class="hint">'+(Date.parse(shared.expires_at)>Date.now()?'Contributed · expires '+escapeHTML(new Date(shared.expires_at).toLocaleDateString()):'Contribution expired')+'</span><button class="text-link" data-action="withdraw-shared-label" data-product-label="'+id+'">Withdraw contribution</button></div>';
 return canContributeLabel(row)?'<div class="community-controls"><span class="hint">Private label</span><button class="secondary" data-action="share-saved-label" data-product-label="'+id+'">Contribute label</button></div>':'<p class="hint">Private label · a recent complete optical scan is required to contribute.</p>';
}
async function refreshProductMemory(force=false){
 if(!availableCloud()||memoryLoading)return;
 const generation=epoch;memoryLoading=true;productMemoryStatus="Loading saved labels…";
 if(force&&page==="products")render();
 try{const [rows,contributions]=await Promise.all([store.productLabels(),store.contributions?store.contributions().catch(()=>null):[]]);if(generation!==epoch)return;productMemoryRows=rows;productContributions=contributions;productMemoryStatus="Ready"}
 catch{if(generation===epoch)productMemoryStatus="Product memory could not be loaded. Try refreshing."}
 finally{if(generation===epoch){memoryLoading=false;if(page==="products")render()}}
}
async function forgetProductLabel(id){
 const row=productMemoryRows.find(x=>String(x.id)===id);if(!row||!availableCloud()||!confirm("Delete this remembered reading of "+row.product_name+"? This will also remove any shared contribution."))return;
 const generation=epoch;try{await serialize(()=>generation===epoch?store.forgetProduct(id):null);if(generation===epoch){productMemoryRows=productMemoryRows.filter(x=>String(x.id)!==id);if(productContributions)productContributions=productContributions.filter(x=>String(x.label_id)!==id);toast("Remembered label deleted.");if(page==="products")render()}}catch{if(generation===epoch)toast("Label could not be deleted. Please retry.")}
}
function linkedLabelNotice(r){
 const code=r.barcode||String(r.text||"").match(/^Barcode: (\d+)$/m)?.[1];
 if(!validGTIN(code))return "";
 const prior=history.find(item=>item.kind==="Label"&&item.comparison&&String(item.barcode||String(item.comparison.databaseText||"").match(/^Barcode: (\d+)$/m)?.[1]||"").padStart(14,"0")===code.padStart(14,"0"));
 if(!prior)return "";
 const checked=historyAssessment(prior,all()),hits=checked.matches.filter(m=>m.type==="match").map(m=>m.allergen);
 return '<div class="barcode-next"><strong>Previous package label · '+escapeHTML(new Date(prior.timestamp).toLocaleDateString())+'</strong><p>'+ (hits.length?'Previously listed: '+escapeHTML(hits.join(", "))+'. ':'')+'This is saved evidence for the same barcode, not verification of the current package.</p><button class="secondary" data-history="'+escapeHTML(prior.id)+'">View previous label</button></div>';
}
async function readPublicIngredientPanel(p,active){
 if(!validIngredientImage(p.ingredientImage)||p.limitedLanguage)return null;
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
 let url;
 try{
  const res=await fetch(p.ingredientImage,{signal:controller.signal,redirect:"error"});if(!res.ok||!active()||!/^image\//.test(res.headers.get("content-type")||"")||Number(res.headers.get("content-length"))>4000000)return null;
  const blob=await res.blob();if(blob.size>4000000||!active())return null;
  url=URL.createObjectURL(blob);
  const lang={en:"eng",es:"spa",pt:"por",fr:"fra",de:"deu",it:"ita"}[p.language]||"eng";
  const raw=await extractText(url,lang,()=>{},{timeoutMs:25000});if(!active())return null;
  const parsed=isolateLabel(raw?.text,raw?.confidence);
  return parsed.text?parsed:null;
 }catch{return null}finally{clearTimeout(timer);if(url)URL.revokeObjectURL(url)}
}
async function barcode(code,demo=false,prefix=""){
 code=String(code).trim();if(!validGTIN(code)){const expanded=expandUPCE(code);if(expanded){$("#barcode").value=expanded;code=expanded;prefix="UPC-E expanded · "}else{scanRequest++;last=null;$("#result").innerHTML='<section class="panel"><h3>Check the barcode digits</h3><div class="status warning">Invalid product barcode</div><p>Enter a valid UPC, EAN or GTIN printed on the package. Check for missing digits or scan the barcode again.</p><button class="secondary" data-action="edit-barcode">Edit barcode</button></section>';return}}
 const request=++scanRequest;last=null;productRecall=null;const linked=!demo?pendingProductLabel:null;const out=$("#result");out.innerHTML='<section class="panel"><h3>Searching product database…</h3><p>Looking up barcode '+escapeHTML(code)+'</p></section>';
 const active=()=>request===scanRequest&&page==="scan"&&mode==="barcode";
 try{
  const [p,recall]=await Promise.all([lookupProduct(code).catch(e=>({lookupError:true})),demo||linked?null:recallProduct(code)]);if(!active())return;
  productRecall=recall;
  if(linked){finishLabelLink(linked,code,p?.lookupError?null:p);return}
  if(p?.lookupError)throw Error("Lookup unavailable");
  if(!p){
   last={...makeResult({title:"Product not found",source:"Barcode · no matching database record",kind:"Barcode",text:"Barcode: "+code+"\nIngredient list not available.",missing:true,demo}),barcode:code,productFound:false};
   showResult(last,false);return
  }
  const displayTags=tags=>tags.map(t=>t.replace(/^[a-z]{2}:/i,"").replaceAll("-"," ")).join(", ");
  const build=(ingredient,photo=false)=>({...makeResult({title:p.name||"Product "+code,source:prefix+(p.brand?p.brand+" · ":"")+"Open Food Facts · "+(photo?"public ingredient photo, device OCR (provisional)":"crowdsourced product data")+(p.language?" · "+p.language.toUpperCase():"")+(p.structuredOnly&&!photo?" · partial structured ingredients":""),kind:"Barcode",demo,text:["Barcode: "+code,ingredient||"Ingredient list not available.",p.tags.length?"Database allergen tags: "+displayTags(p.tags):"",p.traces.length?"Database trace tags: "+displayTags(p.traces):""].filter(Boolean).join("\n"),matches:readLabel(ingredient,profile.selected,profile.custom,p.tags,p.traces),sourceUrl:"https://world.openfoodfacts.org/product/"+p.code,missing:p.missing||photo}),barcode:code,productFound:true,limitedLanguage:p.limitedLanguage});
  let r=build(p.ingredient);
  if(!p.ingredient&&p.ingredientImage&&!p.limitedLanguage&&!demo){
   // While OCR runs, the user may immediately choose their own label.
   showResult(r,false);
   out.insertAdjacentHTML("afterbegin",'<p class="note" role="status">Checking the public ingredient photo on your device…</p>');
   const photo=await readPublicIngredientPanel(p,active);if(!active())return;
   if(photo?.text)r=build(photo.text,true);
  }
  showResult(r);
 }catch(e){if(!active())return;last={...makeResult({title:"Lookup unavailable · "+code,source:"Barcode · database unavailable",kind:"Barcode",text:"Barcode: "+code+"\nIngredient list not available.",missing:true,demo}),barcode:code,productFound:false};showResult(last,false)}

}
function profileView(){return `<div class="page-title"><h1>What do you avoid?</h1><p>Choose the allergens AllerWise should check for. ${cloud.user?"Your selections sync to your private cloud profile.":"Your selections stay on this device."}</p></div><section class="panel"><h3>U.S. major food allergens</h3><p>Choose all that apply. This is a tracking preference, not a diagnosis.</p><div class="selected-count" aria-live="polite">${total()} selected</div><div class="allergen-grid">${MAJOR.map(a=>`<button class="allergen-toggle" data-allergen="${escapeHTML(a)}" aria-pressed="${profile.selected.includes(a)}">${escapeHTML(a)} <span>${profile.selected.includes(a)?"✓":"+"}</span></button>`).join("")}</div><div class="hr"></div><h3>Additional ingredient groups</h3><p>Track additional ingredients, including gluten-containing grains. Ingredient matching does not establish gluten-free status or suitability for celiac disease.</p><div class="allergen-grid">${ADDITIONAL.map(a=>`<button class="allergen-toggle" data-allergen="${escapeHTML(a)}" aria-pressed="${profile.selected.includes(a)}">${escapeHTML(a)} <span>${profile.selected.includes(a)?"✓":"+"}</span></button>`).join("")}</div><div class="hr"></div><h3>Other ingredients you avoid</h3><p>Track individual ingredients for other dietary needs. Custom entries use exact term matching and may miss synonyms. Halal certification and low-FODMAP suitability cannot be established by ingredient words alone.</p><form id="custom-form"><div class="field"><label for="custom">Ingredient name</label><input type="text" id="custom" required maxlength="60" placeholder="e.g. mustard"></div><button class="secondary" type="submit">Add ingredient</button></form><div class="chips">${profile.custom.map(a=>`<button class="chip" data-remove="${escapeHTML(a)}" style="border:0">${escapeHTML(a)} ×</button>`).join("")}</div><div class="hr"></div><label class="review-check"><input type="checkbox" id="remember-history" ${profile.rememberHistory!==false?"checked":""}> ${cloud.user?"Save investigations to this cloud profile":"Save investigations on this device"}</label><p class="hint">History can contain sensitive information. Turning this off prevents new history entries; clear old entries separately.</p><div class="actions"><button data-page="scan" class="primary">Done · back to home</button><button class="danger" data-action="clear-profile">Reset profile</button></div></section>`}
function historyView(){const reviewed=assessedHistory();const matches=reviewed.filter(r=>r.matches.some(x=>x.type==="match")).length;const possible=reviewed.filter(r=>!r.matches.some(x=>x.type==="match")&&r.matches.length).length;return `<div class="page-title"><h1>Scan history</h1><p>Review past evidence for this profile. Saved barcode and label evidence is rechecked with your current allergies. The original scan remains unchanged.</p><button class="secondary" data-page="products">Product memory →</button></div><section class="panel history-panel"><div class="history-metrics"><div><strong>${history.length}</strong><span>Total saved</span></div><div><strong>${matches}</strong><span>Ingredient matches</span></div><div><strong>${possible}</strong><span>Possible exposures</span></div></div><div class="result-head"><h3>Saved investigations</h3>${history.length?'<button class="text-link" data-action="clear-history">Clear history</button>':""}</div>${history.length?`<div class="history-tools"><div class="field"><label for="history-search">Search history</label><input id="history-search" type="text" placeholder="Search food or allergens"></div><div class="field"><label for="history-filter">Filter results</label><select id="history-filter"><option value="all">All results</option><option value="match">Ingredient matches</option><option value="possible">Possible exposure</option><option value="unknown">Not verified</option><option value="kind:Barcode">Barcode</option><option value="kind:Meal">Meal photo</option><option value="kind:Label">Ingredient label</option><option value="kind:Menu">Menu</option></select></div></div>`:""}<div class="table-list">${history.length?'<div class="history-table-head" aria-hidden="true"><span>Food / scan</span><span>Source</span><span>Result</span><span>Checked</span><span></span></div>':""}${history.length?reviewed.map(r=>{const state=r.matches.some(x=>x.type==="match")?"match":r.matches.length?"possible":"unknown";return `<div class="history-entry" data-history-entry="${escapeHTML(r.id)}"><button class="history-row" data-history="${escapeHTML(r.id)}" data-history-state="${state}" data-kind="${escapeHTML(r.kind)}" data-search="${escapeHTML([r.title,r.kind,...(r.profile||[]),...r.matches.map(m=>m.allergen)].join(" ").toLowerCase())}"><span class="history-type">${icon(r.kind==="Meal"?"camera":r.kind==="Barcode"?"barcode":r.kind==="Menu"?"menu":"label")}</span><span class="history-name"><b>${escapeHTML(String(r.title).replace(/^Evidence Check · /,"Package label · "))}</b><small>${escapeHTML(r.kind)} · ${new Date(r.timestamp).toLocaleDateString()}</small></span><span class="history-source">${escapeHTML(r.kind)}</span><span class="chip ${state==="match"?"danger":state==="possible"?"warning":"neutral"}">${state==="match"?(isPackaged(r)?"Avoid · "+r.matches.filter(m=>m.type==="match").map(m=>m.allergen).join(", "):"Listed match"):state==="possible"?"Possible":r.kind==="Barcode"&&r.missing?"Ingredients missing":"Not verified"}</span><span class="history-date">${escapeHTML(new Date(r.timestamp).toLocaleDateString())}</span><span aria-hidden="true">›</span></button><button class="history-delete" data-delete-scan="${escapeHTML(r.id)}" aria-label="Delete ${escapeHTML(String(r.title).replace(/^Evidence Check · /,"Package label · "))}"><span aria-hidden="true">✕</span> Delete</button></div>`}).join(""):'<div class="empty"><span class="empty-icon">'+icon("history")+'</span><h3>No scans yet</h3><p>${profile.rememberHistory===false?"History is off for this profile. Enable it to save future scans.":"Your saved ingredient checks will appear here."}</p><button class="primary" data-page="${profile.rememberHistory===false?"profile":"choose"}">${profile.rememberHistory===false?"Manage history settings":"Scan your first food →"}</button></div>'}</div><p id="history-no-match" class="empty hidden">No scans match these filters.</p><div id="history-result" class="result"></div><dialog id="delete-scan-dialog" class="history-delete-dialog" aria-labelledby="delete-scan-title"><div class="delete-dialog-icon" aria-hidden="true">✕</div><h2 id="delete-scan-title">Delete this scan?</h2><p id="delete-scan-name"></p><p>Only this saved scan will be removed from ${cloud.user?"your synced profile":"this device"}. This cannot be undone.</p><div class="actions"><button class="secondary" data-action="cancel-delete-scan" autofocus>Keep scan</button><button class="danger" data-action="confirm-delete-scan">Delete scan</button></div></dialog></section>`}
function openDeleteScan(id){
 const row=history.find(r=>String(r.id)===String(id));if(!row||cloud.busy)return;
 const dialog=$("#delete-scan-dialog");if(!dialog)return;
 pendingDelete={id:row.id,generation:epoch,profileId:cloud.activeId};
 $("#delete-scan-name").textContent=row.title;dialog.showModal();
}
async function deleteHistoryScan(){
 const pending=pendingDelete;pendingDelete=null;$("#delete-scan-dialog")?.close();
 if(!pending||pending.generation!==epoch||pending.profileId!==cloud.activeId||!history.some(r=>String(r.id)===String(pending.id))||cloud.busy)return;
 const query=$("#history-search")?.value||"",filter=$("#history-filter")?.value||"all";
 const selected=last&&String(last.id)!==String(pending.id)?last:null;
 try{
  if(cloud.user){
   if(!availableCloud())return;
   cloud.busy=true;
   await serialize(async()=>{if(pending.generation!==epoch||pending.profileId!==cloud.activeId)throw Error("Profile changed");const removed=await store.deleteScan(pending.profileId,pending.id);if(!removed||String(removed.id)!==String(pending.id))throw Error("Deletion not confirmed")});
   if(pending.generation!==epoch||pending.profileId!==cloud.activeId)return;
  }else{
   localStorage.setItem("allerlens-history",JSON.stringify(removeScan(history,pending.id)));
  }
  history=removeScan(history,pending.id);last=null;toast("Scan deleted.");
 }catch{toast("Could not confirm deletion. Please retry.");return}
 finally{if(pending.generation===epoch){cloud.busy=false;if(page==="history"){render();if($("#history-search"))$("#history-search").value=query;if($("#history-filter"))$("#history-filter").value=filter;filterHistory();if(selected&&history.some(r=>String(r.id)===String(selected.id)))showResult(selected,false,true);}}}
}
document.addEventListener("pointerdown",e=>{
 const row=e.target.closest?.(".history-row");if(!row||e.pointerType!=="touch")return;
 historyGesture={row,id:e.pointerId,x:e.clientX,y:e.clientY};
});
document.addEventListener("pointerup",e=>{
 const g=historyGesture;historyGesture=null;if(!g||g.id!==e.pointerId)return;
 const direction=swipeDirection(e.clientX-g.x,e.clientY-g.y);if(!direction)return;
 const entry=g.row.closest(".history-entry");document.querySelectorAll(".history-entry.swiped").forEach(n=>n.classList.remove("swiped"));
 if(direction==="left")entry?.classList.add("swiped");
 swipeClickUntil=Date.now()+450;
});
document.addEventListener("pointercancel",()=>{historyGesture=null});
function filterHistory(){const query=($("#history-search")?.value||"").trim().toLowerCase(),state=$("#history-filter")?.value||"all";let count=0;document.querySelectorAll(".history-row").forEach(row=>{const visible=(state==="all"||row.dataset.historyState===state||(state.startsWith("kind:")&&row.dataset.kind===state.slice(5)))&&(!query||row.dataset.search.includes(query));row.classList.toggle("hidden",!visible);row.closest(".history-entry")?.classList.toggle("hidden",!visible);if(visible)count++});$("#history-no-match")?.classList.toggle("hidden",count>0||!history.length)}
document.addEventListener("input",e=>{if(mode==="photo"&&e.target.matches?.("[data-food-label],[data-food-include]")){
 if(e.target.matches?.("[data-food-label]")){const c=novaCandidates[Number(e.target.dataset.originalIndex)],row=e.target.closest("[data-food-row]");const hypotheses=row?.querySelector("[data-food-hypotheses]");if(hypotheses)hypotheses.hidden=!(c&&c.label.trim().toLowerCase()===e.target.value.trim().toLowerCase())}
 aiRequest++;last=null;$("#result")?.replaceChildren();$("#food-references")?.replaceChildren();
 if($("#food-review-status"))$("#food-review-status").textContent="Food details changed. Check selected foods again.";
 }if(mode==="photo"&&["dish","meal-hint","meal-restaurant","meal-location"].includes(e.target.id)){if(["meal-restaurant","meal-location"].includes(e.target.id))updateMealContext();clearFoodRegions();aiRequest++;selectedNova=null;mealReceipt="";mealReviewed=false;last=null;$("#result")?.replaceChildren();$("#candidates")?.replaceChildren();if($("#aiStatus"))$("#aiStatus").textContent="Details changed. Check the entered dish or identify the photo again.";document.querySelectorAll('[data-action="recognize-food"],[data-action="recognize-local"]').forEach(b=>b.disabled=false)}if((mode==="label"||mode==="menu"&&menuSource==="camera")&&e.target.id==="ingredients"){aiRequest++;last=null;$("#result")?.replaceChildren();if($("#aiStatus"))$("#aiStatus").textContent="Text edited; check this text to update the findings."}if(mode==="barcode"&&e.target.id==="barcode"){scanRequest++;last=null;$("#result")?.replaceChildren()}if(mode==="menu"&&menuSource==="restaurant"&&["restaurant-name","restaurant-location","dining-source-url","ingredients"].includes(e.target.id)){
 scanRequest++;if(["restaurant-name","restaurant-location"].includes(e.target.id)){clearMenuProvenance();if($("#restaurant-search-status")?.textContent.startsWith("Finding"))$("#restaurant-search-status").textContent="Search changed; submit again.";}
 if(e.target.id==="dining-source-url"&&groundedMenu){groundedMenu=null;$("#restaurant-search-status").textContent="Source changed. Review the new source and descriptions.";}if(["dining-source-url","ingredients"].includes(e.target.id)&&last){last=null;$("#result")?.replaceChildren();$("#restaurant-search-status").textContent="Menu details changed. Update menu results to check the edited text.";}
 }if(e.target.id==="history-search")filterHistory();if(e.target.id==="rename-profile"){document.querySelectorAll(".avatar-choice-label .personal-avatar").forEach(a=>a.textContent=initials(e.target.value))}});document.addEventListener("change",e=>{if(e.target.id==="history-filter")filterHistory();if(e.target.id==="meal-cloud")updateMealContext()});
function personalCardEditor(){
 const fields=['Food allergy card','I must avoid these ingredients.',...profile.selected,...profile.custom,'Please ask the kitchen','Does this dish, including sauces and garnishes, contain any of these ingredients?','Are utensils, cooking equipment or preparation surfaces shared with these allergens?','Thank you for checking.'];
 return `<section id="personal-translation" hidden><h2>Use your own translation</h2><p>Ask a fluent speaker to provide each line. The originals stay visible. This wording is cleared when you leave the card.</p>
 ${fields.map((v,i)=>`<label><span dir="auto">${escapeHTML(v)}</span><textarea dir="auto" rows="2" maxlength="400" placeholder="Translated wording" data-word="${i}"></textarea></label>`).join('')}
 </section>`;
}
function passportView(){const row=activeRow(),lang=localLanguage(row);return `<div class="page-title passport-page-title"><h1>Your allergy card</h1></div><div class="culinary-passport"><section class="passport-preview" aria-label="Allergy card preview"><div class="card-language-bar">
 <label for="language">Card language</label>
 <button id="search-languages" type="button" aria-haspopup="dialog">Find a language</button>
 <select id="language">${Object.entries(labels).map(([code,label])=>`<option value="${code}" ${lang===code?'selected':''}>${escapeHTML(label)}</option>`).join('')}<option value="und">Other · Use my own translation</option></select>
 </div>
 ${personalCardEditor()}
 <dialog id="find-language" aria-labelledby="language-heading">
 <div class="language-heading"><h2 id="language-heading">Card language</h2><button type="button" class="close-language" aria-label="Close">×</button></div>
 <input type="search" placeholder="Search by name or code" aria-label="Search languages" autocomplete="off">
 <div role="status"></div>
 <button class="other-language" type="button">Use my own translation</button><div class="language-list">${Object.entries(locales).map(([code,[en,local]])=>`<button type="button" value="${code}"><span>${escapeHTML(en)}</span><bdi lang="${code}">${en===local?'':escapeHTML(local)}</bdi></button>`).join('')}</div>
 </dialog>
 <div id="passport-output"></div></section><section class="panel passport-controls"><h2>Share with the kitchen</h2><p class="passport-control-intro">Check each ingredient before you share.</p>${row?`<label class="passport-name-toggle"><input id="passport-name-toggle" type="checkbox" checked><span><strong>Include profile name</strong><small>Turn off for a more private card.</small></span></label>`:""}<div id="card-review" hidden>
 <strong>Translation draft</strong>
 <p>Check the wording with a fluent speaker. Original ingredient names stay visible.</p>
 <label><input type="checkbox" id="card-confirm"> <span>A fluent speaker has checked the ingredients and kitchen questions.</span></label>
 </div><div class="actions passport-actions"><button class="primary" data-action="present-card"><span class="icon icon-passport" aria-hidden="true"></span> Show to restaurant</button><div class="passport-share-row"><button class="secondary" data-action="copy-card">Copy card text</button><button class="secondary wide-action" data-action="share-card">Share card text</button><button class="secondary" data-action="print-card">Print / save PDF</button></div><button class="text-link passport-edit" data-page="profile">Edit allergens →</button></div><p class="passport-control-note"><span class="icon icon-info" aria-hidden="true"></span><span>Translations may contain errors. Confirm wording with a fluent speaker. Custom ingredients are never automatically translated. Standard phrases are stored on this device.</span></p></section></div><dialog id="passport-present-dialog" class="passport-present-dialog" aria-label="Present allergy card"><div class="passport-dialog-bar"><strong>Show to restaurant</strong><button class="secondary passport-close" aria-label="Close allergy card" data-action="close-card">×</button></div><div id="passport-present-output"></div></dialog>`}
function selectedCard(){
 const lang=$("#language")?.value||"en";
 const data=allergyCardData(profile,lang,$("#passport-name-toggle")?.checked?activeRow()?.name:"");
 if(lang!=="und")return data;
 const words=Array.from(document.querySelectorAll('#personal-translation textarea'),t=>t.value.trim());
 data.incomplete=words.length!==data.rows.length+6||words.some(w=>!w);
 data.lang="und";
 data.tr={...data.tr,review:"User-provided translation. Verify all wording before use."};
 const fields=["title","intro",...data.rows.map(()=>null),"check","ingredients","equipment","thanks"];
 fields.forEach((key,i)=>{
  if(!words[i])return;
  if(key)data.tr[key]=words[i]+" · "+data.tr[key];
  else{
   const row=data.rows[i-2];row.source=row.label;row.label=words[i];row.example="";
  }
 });
 return data;
}
function cardText(){return allergyCardText(selectedCard())}
function updatePassport(){
 const data=selectedCard(),output=$("#passport-output");if(!output)return;
 output.innerHTML=allergyCardHTML(data);
 const review=$("#card-review"),confirm=$("#card-confirm");
 const manual=$("#personal-translation");
 manual.hidden=data.lang!=="und"||!data.rows.length;
 manual.oninput=updatePassport;
 review.hidden=data.lang==="en"||!data.rows.length;
 confirm.checked=false;confirm.disabled=!!data.incomplete;
 function updateActions(){
  const blocked=!review.hidden&&(data.incomplete||!confirm.checked);
  output.classList.toggle('review-needed',blocked);
  for(const b of document.querySelectorAll("[data-action=present-card],[data-action=copy-card],[data-action=share-card],[data-action=print-card]"))b.disabled=!data.rows.length||blocked;
 }
 confirm.onchange=updateActions;
 updateActions();
}
function presentPassport(){if(!total())return;const dialog=$("#passport-present-dialog");if(!dialog||dialog.open)return;$("#passport-present-output").innerHTML=allergyCardHTML(selectedCard(),{edit:false});dialog.showModal();}
function closePassport(){const d=$("#passport-present-dialog");if(d?.open)d.close();$("#passport-present-output")?.replaceChildren();}
function privacyView(){return `<div class="page-title"><button class="text-link" data-page="faq">← FAQ</button><h1>Data &amp; privacy</h1><p>How AllerWise handles your information and where scan results come from.</p></div><section class="panel"><h3>What AllerWise can do</h3><button class="text-link" data-page="welcome">Explore the welcome screen →</button><ul class="source-list"><li>Find restaurant locations with <a href="https://docs.aws.amazon.com/location/latest/developerguide/data-attribution.html" target="_blank" rel="noopener">Amazon Location Service</a>. Your search text and, only if you choose nearby search, coarse location are sent to AWS. Suggestions are used in the current form, not stored in a permanent places directory. Review the exact restaurant and branch before using its menu.</li><li>Retrieve available product details by barcode from <a href="https://world.openfoodfacts.org/" target="_blank" rel="noopener">Open Food Facts</a>.</li><li>Match selected allergens against label terms and advisory warnings using a limited dictionary.</li><li>Suggest possible dishes and typical ingredients with the configured AWS Bedrock vision model (Amazon Nova 2 Lite or Qwen3 VL) for guests and signed-in accounts, subject to usage limits; on-device Food-101 remains a fallback. Label photos are read on-device first; if enabled, only inadequate reads use Nova. Menu photos also use device-first reading with optional Nova fallback. Review the actual text and confirm dish names.</li><li>Store guest selections and optional scan history in local browser storage, or sync individual and family profiles to AWS after verified sign-in. New cloud profiles have history disabled by default. No food photos are saved to the cloud database. Meal recognition uses the configured AWS Bedrock vision model unless you turn it off; label and menu fallback may send a resized photo to AWS Bedrock when the device cannot read it; no photo is deliberately stored by AllerWise, and the allergy profile stays out of the model request. Optional food context and restaurant/branch are sent with the image. Reviewed food names may be looked up in USDA FoodData Central; they are not verified recipe ingredients. Signed-in users may opt in to share food names for recognition improvement; corroborated names are retained with scoped pseudonymous vote identifiers for up to 180 days after the last update, not photos or allergy profiles. Guest limits use a daily pseudonymous network identifier; raw network addresses are not stored by AllerWise in the usage table. On-device mode never uploads the photo. Barcode numbers are sent to Open Food Facts; third-party model and OCR assets are downloaded from external providers. Local storage is not encrypted by this app.</li></ul><h3>What it cannot do</h3><ul class="source-list"><li>Verify the actual ingredients of a prepared meal, cross-contact, product changes or manufacturing conditions.</li><li>Verify a meal from a photograph. Cloud vision models can misidentify food, misread text and invent typical ingredients; Food-101 is limited to 101 categories. Neither establishes actual ingredients or allergen absence. Illustrative recipe references are not exhaustive or clinically reviewed.</li><li>Guarantee that barcode or OCR recognition succeeds. Always compare extracted text with the original label. The dictionary is incomplete and not clinically validated.</li><li>Provide a food safety clearance or replace clinician guidance.</li></ul><h3>Sources and tools</h3><ul class="source-list"><li><a href="https://www.fda.gov/consumers/consumer-updates/have-food-allergies-read-label" target="_blank" rel="noopener">FDA: Have Food Allergies? Read the Label</a></li><li><a href="https://aws.amazon.com/bedrock/nova/" target="_blank" rel="noopener">Amazon Nova 2 Lite</a> · cloud photo and text understanding; results must be verified.</li><li><a href="https://docs.aws.amazon.com/bedrock/latest/userguide/model-card-qwen-qwen3-vl-235b-a22b.html" target="_blank" rel="noopener">Qwen3 VL 235B</a> · optional configured vision model for meal photos only.</li><li><a href="https://huggingface.co/onnx-community/swin-finetuned-food101-ONNX" target="_blank" rel="noopener">Food-101 classification model</a> · Apache-2.0, limited to trained categories.</li><li><a href="https://github.com/naptha/tesseract.js" target="_blank" rel="noopener">Tesseract.js OCR</a> · image processing in the browser.</li><li><a href="https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/products/get-product-by-code/" target="_blank" rel="noopener">Open Food Facts product API documentation</a></li><li><a href="assets/ATTRIBUTION.txt?v=224" target="_blank" rel="noopener">Photo credits and licenses</a> · Food label by THE ORGANIC CRAVE Ⓡ on Unsplash, barcode scanner by iMin Technology on Pexels.</li></ul><div class="hr"></div><button class="danger" data-action="clear-data">${cloud.user?"Manage synced data":"Clear local data"}</button></section>`}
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
 novaCandidates=[];selectedNova=null;mealReceipt="";mealReviewed=false;if($("#dish"))$("#dish").value="";
 const request=++aiRequest;mediaExample=demo;last=null;$("#result").replaceChildren();
 if(ocrTextFromPhoto&&$("#ingredients"))$("#ingredients").value="";
 ocrTextFromPhoto=false;
 if(photoURL)URL.revokeObjectURL(photoURL);photoURL=null;
 const url=URL.createObjectURL(file),area=$("#previewArea"),img=document.createElement("img");img.src=url;img.alt=mode==="menu"?"Menu photo preview":isLabel?"Ingredient label preview":"Meal photo preview";img.className="preview";
 try{
  await img.decode();if(request!==aiRequest||page!=="scan"){URL.revokeObjectURL(url);return false}
  photoURL=url;area.replaceChildren(img);
  if(demo){const note=document.createElement("p");note.className="hint";note.textContent=isLabel?"Synthetic test label · not a real product":"Sample pizza photograph · SIG SG 510, Wikimedia Commons (CC0)";area.append(note)}
  $(isLabel?"#ocrTools":"#photoTools")?.classList.remove("hidden");if($("#aiStatus"))$("#aiStatus").textContent="Ready to analyze.";if($("#candidates"))$("#candidates").replaceChildren();if(mode==="label"&&isLabel)await runLabelScan();else if(mode==="menu"&&isLabel)await runMenuScan();else if(mode==="photo"&&!isLabel)await runLocalAI("food",null,!$("#meal-cloud")?.checked);return true;
 }catch(e){
  URL.revokeObjectURL(url);if(request===aiRequest){area.innerHTML='<div class="note">This file could not be decoded. Try a JPEG or PNG photo. You can also enter the dish or label text manually.</div>';$("#photoTools")?.classList.add("hidden");$("#ocrTools")?.classList.add("hidden")}return false;
 }
}
const MAX_MEAL_FOODS=8;
const foodNames=[...new Set([...DISHES.map(d=>d.name),"Spanish rice","Mexican rice","Refried beans","Black beans","Pinto beans","Steamed rice","Fried rice","Hainanese chicken rice","Nasi lemak","Nasi goreng","Roti prata","Roti canai","Laksa","Satay","Sambal","Cucumber","Boiled egg","Scrambled eggs","Fried egg","Breakfast sausage","Bacon","Toast","Baked beans","Hash browns","Mashed potatoes","Grilled fish","Grilled chicken","Roasted vegetables","Dipping sauce","Fresh fruit","Salad","Salsa","Guacamole","Arroz rojo","Frijoles refritos","Feijão","Farofa","Acarajé","Pão de queijo","Idli","Dosa","Sambar","Chutney","Biryani","Dal","Chana masala","Raita","Injera","Shiro","Jollof rice","Waakye","Fufu","Plantains","Arepa","Empanada","Ceviche","Kimchi","Bibimbap","Kimbap","Onigiri","Miso soup","Hummus","Falafel","Tabbouleh","Labneh","Shakshuka","Pita","Fried dumplings","Spring rolls","Pho","Bánh mì","Gado-gado"])].sort();
function validMealBox(b){return Array.isArray(b)&&b.length===4&&b.every(n=>Number.isInteger(n)&&n>=0&&n<=1000)&&b[2]>b[0]&&b[3]>b[1]}
function clearFoodRegions(){document.querySelector?.(".food-region-overlay")?.remove()}
function usefulMealBox(b,count){return validMealBox(b)&&(count===1||(b[2]-b[0])*(b[3]-b[1])<850000)}
function renderFoodRegions(candidates){
 clearFoodRegions();
 const preview=$("#previewArea"),img=preview?.querySelector?.("img.preview");
 if(!img||!candidates.some(c=>usefulMealBox(c.bbox,candidates.length)))return;
 let frame=img.closest(".food-region-preview");
 if(!frame){frame=document.createElement("div");frame.className="food-region-preview";img.replaceWith(frame);frame.append(img)}
 const overlay=document.createElement("div");overlay.className="food-region-overlay";overlay.setAttribute("aria-label","Approximate detected food regions");
 candidates.forEach((candidate,i)=>{
  if(!usefulMealBox(candidate.bbox,candidates.length))return;
  const [x,y,r,b]=candidate.bbox,mark=document.createElement("button");
  mark.type="button";mark.className="food-region-marker";mark.dataset.foodFocus=String(i);
  mark.style.left=x/10+"%";mark.style.top=y/10+"%";mark.style.width=(r-x)/10+"%";mark.style.height=(b-y)/10+"%";
  mark.setAttribute("aria-label","Review food "+(i+1)+": "+candidate.label);
  const num=document.createElement("span");num.textContent=String(i+1);mark.append(num);overlay.append(mark);
 });frame.append(overlay);
}
function mealQualityMessage(r){
 if(r.scene==="not_food")return "This does not look like a meal photo. Use the label or barcode scanner for packaging, or upload a food photo.";
 if(r.issue==="blur")return "Photo is blurry. Retake in focus or correct the food names.";
 if(r.issue==="low_light")return "Photo is dark. Try brighter lighting or correct the food names.";
 if(r.issue==="obstructed")return "Some foods are obscured. Check the detected items and add any missing food.";
 if(r.truncated)return "More foods may be visible. Check these items and scan additional portions separately.";
 return "";
}
async function runLocalAI(type,button,forceLocal=false,{nova=analyzeNova,local=classifyFood,enabled=novaEnabled}={}){
 if(type!=="food"||mode!=="photo"||!photoURL||!$("#aiStatus"))return;
 const request=++aiRequest,url=photoURL;
 const active=()=>request===aiRequest&&page==="scan"&&mode==="photo"&&!!$("#aiStatus");
 const update=t=>{if(active())$("#aiStatus").textContent=t;};
 const activeButtons=Array.from(document.querySelectorAll('[data-action="recognize-food"],[data-action="recognize-local"]'));activeButtons.forEach(b=>b.disabled=true);
 last=null;$("#result").replaceChildren();$("#candidates").replaceChildren();clearFoodRegions();novaCandidates=[];selectedNova=null;mealReceipt="";mealReviewed=false;
 update("Identifying your meal…");
 const useNova=!forceLocal&&enabled()&&!!$("#meal-cloud")?.checked;
 try{
  if(useNova){
    const {restaurantName,restaurantLocation}=mealContextValues();
    if(Boolean(restaurantName)!==Boolean(restaurantLocation)){update("Enter both restaurant and city/branch, or clear both and identify again.");finishMealContext();return;}
    const r=await nova({url,kind:"food",client:cloud.user?client:null,hint:$("#meal-hint")?.value||"",restaurantName,restaurantLocation,onProgress:update});
    if(!active())return;
    novaCandidates=r.candidates.filter(c=>c&&typeof c.label==="string"&&Array.isArray(c.typicalIngredients)).slice(0,MAX_MEAL_FOODS);
    if(r.recognitionMode==="components"){
      mealReceipt=typeof r.reviewReceipt==="string"?r.reviewReceipt:"";
      update(mealQualityMessage(r)||(novaCandidates.length?"Review the detected foods. Correct any wrong names or add missing items.":"No food identified reliably. Add foods you recognize or retake the photo."));
      renderFoodRegions(novaCandidates);
      renderFoodReview(novaCandidates,r);
      $("#photoTools")?.scrollIntoView({behavior:"smooth",block:"start"});
      return;
    }
    update(novaCandidates.length?"Which dish looks right? Select one to see typical ingredients.":"Could not identify a food. Enter a dish name manually.");
    $("#candidates").innerHTML=novaCandidates.map((x,i)=>`<button class="candidate" aria-pressed="false" data-nova-candidate="${i}" data-candidate="${escapeHTML(x.label)}"><span><strong>${escapeHTML(x.label)}</strong><small>${Array.isArray(x.visualClues)&&x.visualClues.length?escapeHTML(x.visualClues.join("; ")):"Visually inferred"}</small></span><span class="model-score">Select →</span></button>`).join("");
  }else{
    const results=await local(url,update);if(!active())return;
    if(!results.length||results[0].score<.45){update("The on-device model could not identify this reliably. Enter a dish manually or try cloud recognition if enabled.");return;}
    update("Select the dish that looks right. These scores reflect category fit, not ingredient certainty.");
    $("#candidates").innerHTML=results.map(x=>`<button class="candidate" aria-pressed="false" data-candidate="${escapeHTML(x.label)}"><span><strong>${escapeHTML(x.label)}</strong><small>Visually inferred</small></span><span class="model-score">${Math.round(x.score*100)}% model score</span></button>`).join("");
  }
 }catch(e){update(useNova?(e.message||"Cloud recognition unavailable.")+" Try the on-device option or enter the dish name.":"Recognition could not complete. Try again or enter the dish name.")}
 finally{if(active())activeButtons.forEach(b=>{if(b.isConnected)b.disabled=false})}
}
function foodReviewRow(label="",candidateIndex=-1,clue="",candidate=null){
 const alternatives=Array.isArray(candidate?.alternatives)?candidate.alternatives.filter(v=>typeof v==="string"&&v.trim()&&v!==label).slice(0,3):[];
 const hypothesis=Array.isArray(candidate?.typicalIngredients)?candidate.typicalIngredients.filter(v=>typeof v==="string").slice(0,5):[];
 const state=candidate?.identity==="unknown"?"Unidentified":candidate?.identity==="ambiguous"?"Needs confirmation":"Suggested match";
 const nameOptions=alternatives.length?'<div class="food-alternatives"><small>Other possible matches</small><div>'+alternatives.map(v=>'<button type="button" class="food-alt" data-food-alt="'+escapeHTML(v)+'">'+escapeHTML(v)+'</button>').join("")+'</div></div>':"";
 return `<div class="food-review-row" data-food-row data-region-index="${candidateIndex}"><label class="food-review-check"><input type="checkbox" data-food-include checked aria-label="Include this food"></label><div class="field">${candidateIndex>=0?'<div class="food-row-label"><span class="food-row-number">'+(candidateIndex+1)+'</span><span>'+state+'</span></div>':""}<label class="sr-only">Food name</label><input list="meal-food-names" data-food-label data-original-index="${candidateIndex}" aria-label="Food name" value="${escapeHTML(label)}" maxlength="80" placeholder="Name the food">${clue?'<small>'+escapeHTML(clue)+'</small>':""}${nameOptions}${hypothesis.length?'<div class="food-hypothesis" data-food-hypotheses><small>Possible recipe ingredients (unverified)</small><p>'+escapeHTML(hypothesis.join(", "))+'</p></div>':""}</div></div>`;
}
function renderFoodReview(candidates,meta={}){
 const box=$("#candidates");
 const rows=candidates.map((c,i)=>foodReviewRow(c.label,i,[c.region,...(c.visualClues||[])].filter(Boolean).join(" · "),c));
 if(!rows.length)rows.push(foodReviewRow());
 const sourceOptions=[...new Set([...candidates.flatMap(c=>[c.label,...(Array.isArray(c.alternatives)?c.alternatives:[])]),...foodNames])].slice(0,250);
 box.innerHTML=`<form id="food-review-form"><div class="food-review-heading"><div><h3>Foods detected</h3><p>${candidates.length?candidates.length+" food"+(candidates.length===1?"":"s")+" · visual suggestions":"Add the foods you recognize"}</p></div></div><datalist id="meal-food-names">${sourceOptions.map(v=>'<option value="'+escapeHTML(v)+'"></option>').join("")}</datalist><div id="food-review-rows">${rows.join("")}</div><button class="secondary food-add" type="button" data-action="add-meal-food">+ Add food</button>
 ${meta.menuHintCount?'<p class="hint">Recent restaurant menu names helped suggest food identities. They do not verify the recipe.</p>':""}
 ${mealReceipt&&!mediaExample?'<p class="hint">Reviewed food names (no photo or allergy profile) may be looked up in USDA FoodData Central. References are not the restaurant’s ingredient list.</p>':""}
 ${mealReceipt&&cloud.user&&!mediaExample?'<label class="label-fallback"><input id="food-share" type="checkbox"><span><strong>Share food-name corrections</strong><small>Help improve recognition for everyone. Only food names and pseudonymous repeat-vote identifiers are retained, not photos or allergy data.</small></span></label>':""}
 <button class="primary" type="submit">Check selected foods</button><p id="food-review-status" role="status" class="hint"></p><div id="food-references"></div></form>
 <details class="meal-fix"><summary>Fix recognition with a description</summary><label for="meal-redo-hint">What did the scan miss?</label><input id="meal-redo-hint" maxlength="120" placeholder="e.g. rice on left, mashed beans on right" autocomplete="off"><p class="hint">You can edit names above for free, or re-analyze the photo with this food-only context using another cloud scan.</p><button type="button" class="secondary" data-action="refine-meal">Re-analyze with context</button></details>`;
}
function addFoodReviewRow(){
 const list=$("#food-review-rows");
 if(!list)return;
 if(list.querySelectorAll("[data-food-row]").length>=MAX_MEAL_FOODS){toast("Up to eight food components per scan. Scan additional foods separately.");return;}
 list.insertAdjacentHTML("beforeend",foodReviewRow());
 list.querySelectorAll("[data-food-label]")[list.querySelectorAll("[data-food-label]").length-1]?.focus();
}
function readFoodReview(form){
 const seen=new Set(),items=[];
 for(const row of form.querySelectorAll("[data-food-row]")){
   if(!row.querySelector("[data-food-include]")?.checked)continue;
   const input=row.querySelector("[data-food-label]"),label=input.value.trim(),key=label.normalize("NFKC").toLowerCase().replace(/\s+/g," ");
   if(!label||seen.has(key))continue;seen.add(key);
   const candidate=novaCandidates[Number(input.dataset.originalIndex)];
   items.push({label,candidate:candidate&&candidate.label.trim().toLowerCase()===label.toLowerCase()?candidate:null});
 }
 return items.slice(0,MAX_MEAL_FOODS);
}
function showFoodReferences(target,references){
 if(!target)return;
 const entries=Object.entries(references||{}).filter(([,items])=>Array.isArray(items)&&items.length).slice(0,4);
 target.innerHTML=entries.length?`<details class="scanner-more"><summary>USDA food references (general)</summary><p>Search matches only. These do not verify this meal’s ingredients or safety.</p>${entries.map(([name,items])=>'<h4>'+escapeHTML(name)+'</h4><ul>'+items.filter(x=>Number.isSafeInteger(x.fdcId)&&x.fdcId>0&&typeof x.description==="string").slice(0,3).map(x=>'<li><a target="_blank" rel="noopener" href="https://fdc.nal.usda.gov/food-details/'+x.fdcId+'/nutrients">'+escapeHTML(x.description)+'</a></li>').join("")+'</ul>').join("")}</details>`:"";
}
async function checkFoodReview(form,{submit=reviewMeal}={}){
 const components=readFoodReview(form),status=$("#food-review-status");
 if(!components.length){if(status)status.textContent="Include at least one food, or enter a food name manually.";return;}
 const request=++aiRequest,receipt=mealReceipt,share=Boolean($("#food-share")?.checked&&cloud.user),reviewed=mealReviewed;
 const labels=components.map(c=>c.label);
 const a=investigateMealComponents(components,profile.selected,profile.custom);
 const r=makeResult({title:labels.join(" + "),source:"Reviewed food identities · recipe hypotheses only · actual ingredients unverified",kind:"Meal",text:labels.join("; "),matches:a.results,dishes:a.dishes,questions:a.questions,missing:true,demo:mediaExample});
 showResult(r);
 if(!receipt||mediaExample||reviewed){if(status)status.textContent="Food names checked locally. Ingredients are not verified.";return;}
 mealReviewed=true;
 const button=form.querySelector('button[type="submit"]');if(button)button.disabled=true;
 if(status)status.textContent="Checking general USDA food references…";
 try{
  const out=await submit({receipt,labels,share,client:cloud.user?client:null});
  if(request!==aiRequest||!form.isConnected)return;
  showFoodReferences($("#food-references"),out.references);
  if(status)status.textContent=(out.shared?"Food-name review shared for corroboration. ":"")+(Object.values(out.references).some(x=>Array.isArray(x)&&x.length)?"General USDA matches available.":"No USDA reference returned. Your meal review remains available.");
 }catch(e){if(request===aiRequest&&form.isConnected&&status)status.textContent=e.message||"Food references unavailable."}
 finally{if(button?.isConnected)button.disabled=false;}
}
function selectMealCandidate(b){
 aiRequest++;
 selectedNova=b.dataset.novaCandidate!==undefined?novaCandidates[Number(b.dataset.novaCandidate)]||null:null;
 document.querySelectorAll(".candidate").forEach(c=>{c.classList.toggle("chosen",c===b);c.setAttribute("aria-pressed",String(c===b))});
 $("#dish").value=b.dataset.candidate;
 analyzeDish(b.dataset.candidate,mediaExample);
}
async function copyText(text){try{await navigator.clipboard.writeText(text);toast("Copied to clipboard")}catch{toast("Clipboard unavailable; select and copy text manually.")}}
document.addEventListener("click",e=>{const b=e.target.closest("button,[data-page]");if(!b)return;if(b.dataset.authMode){if(cloud.busy)return;cloud.authMode=b.dataset.authMode;cloud.message="";render();return}if(b.dataset.cloudProfile){if(profileWritePending){toast("Saving your allergy selections. Please wait a moment.");return;}if(b.dataset.cloudProfile!==cloud.activeId)cloudAction("switch",b.dataset.cloudProfile);return}if(b.dataset.deleteProfile){cloudAction("delete-profile",b.dataset.deleteProfile);return}if(b.dataset.page){e.preventDefault();if(cloud.busy)return;if(profileWritePending){toast("Saving your allergy selections. Please wait a moment.");return;}go(cloud.user&&b.dataset.page==="profile"&&b.closest("nav")?"account":b.dataset.page);return}if(cloud.user&&(!availableCloud()||cloud.busy)&&!b.dataset.action?.startsWith("cloud-"))return;if(b.dataset.menuSource){if(!["camera","restaurant"].includes(b.dataset.menuSource))return;resetMedia();menuSource=b.dataset.menuSource;last=null;render();return}if(b.dataset.diningFilter){const v=b.dataset.diningFilter;document.querySelectorAll("[data-dining-filter]").forEach(n=>{n.classList.toggle("active",n===b);n.setAttribute("aria-pressed",String(n===b))});let count=0;document.querySelectorAll("[data-menu-state]").forEach(n=>{const show=v==="all"||n.dataset.menuState===v;n.classList.toggle("hidden",!show);if(show)count++});$("#menu-filter-empty")?.classList.toggle("hidden",count>0);return}if(b.dataset.mode){menuSource="camera";resetMedia();page="scan";location.hash="scan";home=false;mode=b.dataset.mode;last=null;render();window.scrollTo({top:0,behavior:"instant"});return}
 if(b.dataset.allergen){if(profileWritePending){toast("Please wait for the current change to save.");return}let a=b.dataset.allergen;profile.selected=profile.selected.includes(a)?profile.selected.filter(x=>x!==a):[...profile.selected,a];save("allerlens-profile",profile);last=null;render();document.querySelectorAll("[data-allergen]").forEach(btn=>{if(btn.dataset.allergen===a)btn.focus({preventScroll:true})});return}if(b.dataset.remove){if(profileWritePending){toast("Please wait for the current change to save.");return}profile.custom=profile.custom.filter(x=>x!==b.dataset.remove);save("allerlens-profile",profile);last=null;render();return}
 if(b.dataset.foodFocus!==undefined){const row=document.querySelector('[data-region-index="'+b.dataset.foodFocus+'"]');row?.scrollIntoView({behavior:"smooth",block:"center"});row?.querySelector("[data-food-label]")?.focus({preventScroll:true});return}
 if(b.dataset.foodAlt!==undefined){const field=b.closest("[data-food-row]")?.querySelector("[data-food-label]");if(field){field.value=b.dataset.foodAlt;field.dispatchEvent(new Event("input",{bubbles:true}));field.focus()}return}
 if(b.dataset.candidate){selectMealCandidate(b);return}if(b.dataset.dish){$("#dish").value=b.dataset.dish;selectedNova=null;aiRequest++;analyzeDish(b.dataset.dish,true);return}
 if(b.dataset.deleteScan){openDeleteScan(b.dataset.deleteScan);return}
 if(b.dataset.history){if(Date.now()<swipeClickUntil)return;const entry=b.closest(".history-entry");if(entry?.classList.contains("swiped")){entry.classList.remove("swiped");return}const r=history.find(x=>String(x.id)===b.dataset.history);if(r){if(page!=="history")go("history");showResult(r,false,true)}return}

 if(b.dataset.demoAllergen){const a=b.dataset.demoAllergen;if(demoAllergens.has(a))demoAllergens.delete(a);else demoAllergens.add(a);b.setAttribute("aria-pressed",String(demoAllergens.has(a)));b.querySelector("span").textContent=demoAllergens.has(a)?"✓":"+";const el=$("#instant-preview");if(el)el.outerHTML=demoPreview();const apply=$('[data-action="use-demo-profile"]');if(apply)apply.disabled=!demoAllergens.size;return}
 if(b.dataset.openMenu){openSavedMenu(b.dataset.openMenu);return}
 if(b.dataset.deleteMenu){if(confirm("Delete this menu snapshot from this device?")&&persistMenus(savedMenus.filter(x=>x.id!==b.dataset.deleteMenu))){render();toast("Saved menu deleted.")}return}
 switch(b.dataset.action){case"refine-meal":{const hint=$("#meal-redo-hint")?.value.trim();if(!hint){toast("Describe what needs to be corrected first.");break;}if($("#meal-hint"))$("#meal-hint").value=hint;if($("#meal-cloud"))$("#meal-cloud").checked=true;updateMealContext();runLocalAI("food",b,false);break;}case"meal-context-done":finishMealContext();break;case"scroll-demo":$("#see-it-work")?.scrollIntoView({behavior:"smooth",block:"start"});break;case"use-demo-profile":if(!demoAllergens.size||profileWritePending)break;profile.selected=[...new Set([...profile.selected,...demoAllergens])];save("allerlens-profile",profile);if(!cloud.user)go("profile");else{render();toast("Allergy selections are being saved. Review your profile.")}break;case"save-menu":if(last?.kind==="Menu"&&!last.demo){try{if(persistMenus(saveMenuSnapshot(savedMenus,last)))toast("Menu saved on this device.")}catch(e){toast(e.message)}}break;case"share-scanned-label":if(last?.kind==="Label")shareScannedLabel(last);break;case"share-saved-label":shareSavedLabel(b.dataset.productLabel);break;case"withdraw-shared-label":withdrawSharedLabel(b.dataset.productLabel);break;case"remember-label":beginEvidence(true);break;case"link-product-label":linkProductLabel();break;case"save-product-label":if(last?.kind==="Label")saveProductResult(last);break;case"refresh-product-memory":refreshProductMemory(true);break;case"forget-product-label":forgetProductLabel(b.dataset.productLabel);break;case"cancel-delete-scan":pendingDelete=null;$("#delete-scan-dialog")?.close();break;case"confirm-delete-scan":deleteHistoryScan();break;case"compare-evidence":beginEvidence();break;case"cancel-evidence":resetMedia();last=null;render();break;case"external-menu-search":try{window.open(restaurantQuery($("#restaurant-name").value,$("#restaurant-location").value),"_blank","noopener,noreferrer")}catch(e){toast(e.message)}break;case"import-menu":importRestaurantMenu(b);break;case"begin-signup":cloud.authMode="signup";cloud.message="";go("account");break;case"open-profile-editor":$("#profile-editor")?.showModal();break;case"close-profile-editor":$("#profile-editor")?.close();break;case"cloud-signout":cloudAction("signout");break;case"cloud-refresh":cloudAction("refresh");break;case"cloud-delete-data":cloudAction("delete-data");break;case"sample-barcode":sampleMedia("barcode",b);break;case"sample-food":sampleMedia("food",b);break;case"sample-ocr":sampleMedia("ocr",b);break;case"add-meal-food":addFoodReviewRow();break;case"recognize-food":runLocalAI("food",b);break;case"recognize-local":if($("#meal-cloud"))$("#meal-cloud").checked=false;runLocalAI("food",b,true);break;case"guided-label":guidedDemo("label");break;case"guided-menu":guidedDemo("menu");break;
 case"sample-label":guidedDemo("label");break;
 case"sample-menu":guidedDemo("menu");break;
 case"retry-label":runLabelScan();break;case"retry-menu":runMenuScan();break;case"edit-menu":if($("#menu-edit")){$("#menu-edit").open=true;if(last?.kind==="Menu")$("#ingredients").value=last.text;$("#ingredients").focus();$("#menu-edit").scrollIntoView({behavior:"smooth",block:"center"})}break;case"edit-label":if($("#label-edit")){$("#label-edit").open=true;if(last?.kind==="Label")$("#ingredients").value=last.text;$("#ingredients").focus();$("#label-edit").scrollIntoView({behavior:"smooth",block:"center"})}break;case"edit-barcode":if($("#barcode-edit")){$("#barcode-edit").open=true;$("#barcode").focus();}break;case"retry-barcode":barcode($("#barcode").value);break;case"quick-camera":
  if(profileWritePending){toast("Wait for your allergy changes to save.");break}
  go("choose");camera();break;
 case"camera":camera();break;case"copy-questions":copyText((last?.questions?.length?last.questions:["Can you confirm all ingredients, including sauces, seasonings and garnishes?","Are equipment, utensils, fryers or preparation surfaces shared with my allergens?"]).join("\n"));break;
 case"copy-report":if(last)copyText(reportText(last));break;case"close-history-result":last=null;$("#history-result")?.replaceChildren();$("#history-search")?.focus();break;case"new-scan":resetMedia();last=null;render();window.scrollTo({top:0,behavior:"instant"});break;
 case"clear-profile":if(profileWritePending)break;if(confirm(cloud.user?"Reset allergies for this synced profile?":"Reset your local allergy profile?")){profile={selected:[],custom:[],rememberHistory:profile.rememberHistory};last=null;save("allerlens-profile",profile);render()}break;
 case"clear-history":if(cloud.user){cloudAction("clear-history");break}if(confirm("Clear scan history stored in this browser?")){history=[];last=null;save("allerlens-history",history);render()}break;
 case"clear-data":if(cloud.user){go("account");break}if(confirm("Delete your local allergy profile, scan history, saved menus and other guest records?")){clearLegacyRecords().catch(()=>toast("Some older local records could not be cleared. Check browser storage."));persistMenus([]);history=[];profile={selected:[],custom:[]};last=null;save("allerlens-profile",profile);save("allerlens-history",history);go("scan");toast("Local data cleared")}break;
 case"share-card":if(!total()){toast("Set up your allergy profile first.");break}if(navigator.share){navigator.share({title:"My food allergy card",text:cardText()}).catch(e=>{if(e.name!=="AbortError")toast("Could not share. Use Copy card text instead.")})}else copyText(cardText());break;case"copy-card":if(!total())toast("Set up your allergy profile first.");else copyText(cardText());break;case"present-card":presentPassport();break;case"close-card":closePassport();break;case"print-card":if(total())window.print();break;
 }});
document.addEventListener("submit",e=>{e.preventDefault();if(e.target.id==="account-form"){accountSubmit();return}if(e.target.id==="family-form"){const name=$("#family-name").value.trim();if(!name){toast("Enter a name or nickname.");return}cloudAction("add",{name,prefs:{relationship:$("#family-relationship")?.value||"family",avatar_theme:["peach","lavender","rose","sage","sand","plum"][cloud.profiles.length%6],card_language:"en"}});return}if(e.target.id==="personalize-form"){const f=new FormData(e.target),name=String(f.get("name")||"").trim();if(!name){toast("Enter a profile name.");return}cloudAction("personalize",{name,prefs:{avatar_theme:f.get("avatar_theme"),relationship:f.get("relationship")||"family",card_language:f.get("card_language")}});return}if(cloud.user&&!availableCloud())return;switch(e.target.id){case"food-review-form":checkFoodReview(e.target);break;case"restaurant-search":findRestaurantMenu(e.target);break;case"barcode-form":barcode($("#barcode").value);break;case"label-form":aiRequest++;analyzeLabel($("#ingredients").value,mediaExample);break;case"dish-form":aiRequest++;selectedNova=null;document.querySelectorAll('[data-action="recognize-food"],[data-action="recognize-local"]').forEach(b=>b.disabled=false);analyzeDish($("#dish").value,mediaExample);break;case"menu-form":aiRequest++;analyzeMenu($("#ingredients").value,mediaExample);break;case"custom-form":if(profileWritePending){toast("Please wait for the current change to save.");break}if(profile.custom.length>=30){toast("You can add up to 30 custom ingredients.");break}let a=$("#custom").value.trim();if(a&&!all().some(x=>x.toLowerCase()===a.toLowerCase())){profile.custom.push(a);save("allerlens-profile",profile);last=null;render()}else toast("Enter a new ingredient name.");break}});
document.addEventListener("change",e=>{if(["food-upload","food-capture","label-upload","label-capture","menu-upload","menu-capture"].includes(e.target.id)){const file=e.target.files[0];e.target.value="";if(file)upload(file,!e.target.id.startsWith("food"))};if(e.target.id==="language"||e.target.id==="passport-name-toggle")updatePassport();if(e.target.id==="barcode-upload"){const file=e.target.files[0];e.target.value="";if(file)barcodePhoto(file)};if(e.target.id==="account-remember-history"){cloudAction("history-setting",e.target.checked);return}if(e.target.id==="remember-history"){if(profileWritePending||cloud.user&&!availableCloud()){e.target.checked=profile.rememberHistory!==false;return}profile.rememberHistory=e.target.checked;save("allerlens-profile",profile)}});
$("#cameraClose").onclick=closeCamera;$("#cameraCancel").onclick=closeCamera;$("#cameraDialog").addEventListener("cancel",e=>{e.preventDefault();closeCamera()});$("#cameraTorch").onclick=toggleTorch;window.addEventListener("pagehide",closeCamera);document.addEventListener("visibilitychange",()=>{if(document.hidden)closeCamera()});
function pageFromHash(){
 const route=location.hash.slice(1);
 if(route==="about"){window.history.replaceState(window.history.state,"","#faq");return "faq"}
 return route;
}
window.addEventListener("hashchange",()=>{const p=pageFromHash();if(names[p]&&p!==page){resetMedia();page=p;if(p==="choose"){page="scan";home=false;mode="barcode";menuSource="camera";last=null;}else if(p==="scan"){home=true;last=null;}render()}});
 window.matchMedia('(min-width: 901px)').addEventListener('change',()=>{if(page!=="scan"||home)render()});
 const initialRoute=pageFromHash();page=names[initialRoute]?initialRoute:"scan";if(page==="choose"){page="scan";home=false;mode="barcode";}render();initCloud();

function connectionNotice(){ $("#offline-notice")?.classList.toggle("hidden",navigator.onLine!==false); }
window.addEventListener("offline",connectionNotice);window.addEventListener("online",connectionNotice);connectionNotice();
if("serviceWorker" in navigator && window.isSecureContext) navigator.serviceWorker.register("./sw.js").catch(()=>{});
