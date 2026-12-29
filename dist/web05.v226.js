const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const modes=[['label','Food label','Label'],['barcode','Barcode','Barcode'],['photo','Meal photo','Meal'],['menu','Restaurant menu','Menu']];
const shot=(src)=>`assets/${src}Photo.webp?v=224`;
const jump=(page,s)=>`<button type="button" class="aw-link" data-page="${page}">${s}</button>`;
export function dashboard({person,allergies,checks,signed,available,remember}) {
 const selected=allergies.slice(0,3).join(', ')+(allergies.length>3?` +${allergies.length-3}`:'');
 const recent=checks.slice(0,2).map(r=>{
  const src=modes.find(m=>m[2]===r.kind)?.[2]||'Label';
  const direct=r.matches.find(m=>m.type==='match');
  const state=direct?'Match · '+(direct.allergen||'allergen'):r.matches.length?'Possible match':!r.profile?.length?'No profile':r.missing?'Incomplete':'Review details';
  return `<button class="aw-row" data-history="${esc(r.id)}"><img src="${shot(src)}" alt=""><span class="aw-copy"><strong>${esc(r.title.replace(/^Evidence Check · /,'Package label · '))}</strong><small>${esc(r.kind)} · ${esc(new Date(r.timestamp).toLocaleDateString())}</small></span><span class="aw-pill ${direct?'aw-red':r.matches.length?'aw-amber':''}">${esc(state)}</span><span>›</span></button>`;
 }).join('');
 return `<div class="aw-home"><section class="aw-hero"><div class="aw-width">
 <h1>Spot allergens<br><em>before you eat.</em></h1>
 <div class="aw-switch"><button class="aw-person" data-page="${signed?'account':'profile'}"><span class="icon icon-profile"></span><span>${esc(person)} · ${esc(selected||'Set up allergies')}</span><span aria-hidden="true">⌄</span></button>${jump('profile',selected?'Edit allergies':'Choose allergies')}</div>
 </div></section><div class="aw-width"><div class="aw-tiles">${modes.map(([mode,name,src])=>`<button data-mode="${mode}" class="aw-tile"><picture><source media="(max-width:900px)" srcset="assets/shortcut-${mode}.svg"><img src="${shot(src)}" alt=""></picture><span>${mode==='menu'?'<span class="aw-wide-only">Restaurant menu</span><span class="aw-phone-only">Menu</span>':name}</span><b aria-hidden="true">↗</b></button>`).join('')}</div>
 <div class="aw-columns"><section><div class="aw-between"><h2><span class="aw-wide-only">Recent checks</span><span class="aw-phone-only">Latest check</span></h2>${jump('history','<span class="aw-wide-only">View history</span><span class="aw-phone-only">History</span> ↗')}</div>
 ${recent||`<div class="aw-empty"><p>${remember?'No checks yet. Your saved checks will appear here.':'Scan history is off for this profile.'}</p><div class="aw-tools"><button class="aw-link" data-action="guided-label">Try a sample label ↗</button><button class="aw-link" data-action="guided-menu">Try a sample menu ↗</button>${!remember?jump('profile','Manage history'):''}</div></div>`}
 </section><section class="aw-box aw-quick-scan"><div class="aw-between"><h2>Quick scan</h2>${jump('choose','Scan ↗')}</div><p>Point your camera at a barcode to check the product against your allergies.</p><button type="button" class="aw-btn" data-action="quick-camera">Open camera<span class="icon icon-camera" aria-hidden="true"></span></button></section></div>
 <div class="aw-shortcuts">${jump('menus','Saved menus ↗')}${jump('products','Product memory ↗')}${!signed&&available?'<button class="aw-link" data-action="begin-signup">Create an account ↗</button>':''}${jump('privacy','Data &amp; privacy ↗')}</div>
 </div></div>`
}

// Only an explicit data deletion may remove records from older app versions.
export async function clearLegacyRecords(profileId) {
 if (typeof indexedDB === 'undefined') return;
 const scope = profileId ? 'profile:' + profileId : 'guest';
 await new Promise((resolve,reject) => {
  const request = indexedDB.open('allerwise-meals');
  let absent = false;
  request.onupgradeneeded = () => {
   absent = true;
   request.transaction.abort(); // Don't create a database on a new device.
  };
  request.onerror = () => absent ? resolve() : reject(request.error);
  request.onsuccess = () => {
   const db = request.result;
   try {
    if (!db.objectStoreNames.contains('meals')) return resolve();
    const tx = db.transaction('meals','readwrite');
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    const records = tx.objectStore('meals');
    const scan = records.index('scope').openKeyCursor(scope);
    scan.onsuccess = () => {
     const cursor = scan.result;
     if (cursor) { records.delete(cursor.primaryKey); cursor.continue(); }
    };
   } catch (error) { reject(error); }
   finally { db.close(); }
  };
 });
}
