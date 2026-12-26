import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountView} from '../dist/account-ui.js';
import {preferencesOf,cardLanguage,avatarTheme,initials,relationship} from '../dist/profile-prefs.js';
import {cloudStore} from '../dist/cloud-store.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=n=>'<i class="'+n+'"></i>';
const profiles=[
{id:'me',name:'Britt <script>',is_self:true,selected:['Milk'],custom:['Kiwi'],remember_history:false,avatar_theme:'rose',card_language:'pt'},
{id:'family',name:'Alex',is_self:false,selected:['Peanut'],custom:[],remember_history:true,avatar_theme:'sage',relationship:'child',card_language:'es'}
];
const state={user:{email:'test@example.test'},profiles,activeId:'me',status:'signedIn',available:true,historyCount:3,flaggedCount:1,recentScans:[{id:'scan',title:'Apple <img>',kind:'Meal',timestamp:'2026-12-23T00:00:00Z'}]};
test('personalized dashboard shows actual data, active identity, preferences, and escaped history',()=>{
 const html=accountView(state,esc,icon);
 assert.match(html,/Your AllerWise./);assert.match(html,/Britt &lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.match(html,/theme-rose identity-avatar/);assert.match(html,/<strong>2<\/strong><small>Allergens tracked/);
 assert.match(html,/<strong>3<\/strong><small>Saved scans/);assert.match(html,/<strong>1<\/strong><small>Flagged checks/);
 assert.match(html,/id="account-remember-history" aria-label="Save scan history">/);
 assert.match(html,/data-cloud-profile="me"[^>]*aria-pressed="true"/);
 assert.match(html,/data-cloud-profile="family"[^>]*aria-pressed="false"/);
 assert.match(html,/Apple &lt;img&gt;/);assert.doesNotMatch(html,/<img>/);
 assert.match(html,/data-history="scan"/);assert.match(html,/Português \(Brasil\)/);
 assert.doesNotMatch(html,/data-delete-profile="me"/);
 assert.match(html,/id="personalize-form"/);assert.match(html,/id="family-form"/);
 assert.match(html,/value="rose" checked/);assert.match(html,/value="pt" selected/);
 assert.match(html,/data-page="history"/);assert.match(html,/data-page="passport"/);
 assert.match(html,/data-action="cloud-delete-data"/);assert.doesNotMatch(html,/class="chip">Peanut/);
});
test('switching profiles updates card language, relationship, themes and history independently',()=>{
 const html=accountView({...state,activeId:'family',historyCount:0,flaggedCount:0,recentScans:[]},esc,icon);
 assert.match(html,/Alex’s space/);assert.match(html,/theme-sage identity-avatar/);
 assert.match(html,/<strong>1<\/strong><small>Allergens tracked/);
 assert.match(html,/id="account-remember-history" aria-label="Save scan history" checked/);
 assert.match(html,/class="chip">Peanut/);assert.doesNotMatch(html,/class="chip">Milk/);
 assert.match(html,/value="child" selected/);assert.match(html,/value="es" selected/);
 assert.match(html,/data-delete-profile="family"/);
 assert.doesNotMatch(html,/Apple &lt;img&gt;/);
 const empty=accountView({...state,profiles:[{...profiles[0],selected:[],custom:[]}]},esc,icon);
 assert.match(empty,/An empty profile does not mean someone has no allergies/);
 const unavailable=accountView({...state,activeId:null,status:'error'},esc,icon);
 assert.match(unavailable,/Profile unavailable/);assert.doesNotMatch(unavailable,/identity-avatar/);
});
test('eight-profile limit, busy controls and guest sign in remain intact',()=>{
 const full=accountView({...state,profiles:[profiles[0],...Array.from({length:7},(_,i)=>({...profiles[1],id:'f'+i}))],busy:true},esc,icon);
 assert.doesNotMatch(full,/id="family-form"/);
 assert.match(full,/data-page="profile" disabled/);
 assert.match(full,/data-action="cloud-signout" disabled/);
 const guest=accountView({...state,user:null,authMode:'signin',email:''},esc,icon);
 assert.match(guest,/Welcome back/);assert.match(guest,/id="account-form"/);
});
test('preference values are bounded and old rows get safe defaults',()=>{
 assert.deepEqual(preferencesOf({avatar_theme:'<style>',relationship:'constructor',card_language:'fr'}),{avatar_theme:'peach',relationship:'family',card_language:'en'});
 assert.equal(avatarTheme({}),'peach');assert.equal(cardLanguage({}),'en');assert.equal(relationship({is_self:true,relationship:'child'}),'Personal profile');
 assert.equal(initials('Mary Jane'),'MJ');assert.equal(initials(' '),'?');
});
test('personalization writes only intended profile fields, not allergens or history',async()=>{
 let captured;
 const client={from(table){return {update(patch){captured={table,patch};return this},eq(key,id){Object.assign(captured,{key,id});return this},select(){return this},single(){return Promise.resolve({data:{id:captured.id,...captured.patch}})}}}};
 const store=cloudStore(client);
 const saved=await store.personalize('family',' Alex ',{avatar_theme:'sage',relationship:'child',card_language:'es'});
 assert.equal(saved.name,'Alex');
 assert.deepEqual(captured,{table:'allerlens_profiles',patch:{name:'Alex',avatar_theme:'sage',relationship:'child',card_language:'es'},key:'id',id:'family'});
});
