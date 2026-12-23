// One-shot preview build test. No personal emails/images, no test credentials in frontend.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createClient} from '@aws-amplifygen3/backend-client-js';
import {createServerAdmin} from '@aws-amplifygen3/auth-js/server';
import {writeFile} from 'node:fs/promises';
const base=process.env.AMPLIFY_BACKEND_URL,key=process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
if(!base||!key)throw new Error('No cloud backend injected');
const admin=createServerAdmin({baseUrl:base+'/auth',region:process.env.AWS_REGION||'us-east-2'});
const make=()=>createClient(base,key,{auth:{authMode:'token',sessionStore:'memory'}});
const run=randomUUID().slice(0,12),pw='QA-'+randomUUID()+'!aB7', emails=['alpha','beta','unverified'].map(x=>'allerlens-'+x+'-'+run+'@example.com');
const created=[],checks=[];function ok(r,label){if(r.error)throw new Error(label+' failed: '+(r.error.code||r.error.status||'unknown error'));return r.data}
function pass(label){checks.push(label);console.log('PASS '+label)}
async function profile(c,name,save=true){return ok(await c.from('allerlens_profiles').insert({name,is_self:true,remember_history:save}).select().single(),'create profile')}
try{
 const anon=make();
 const denied=await anon.from('allerlens_profiles').select('id');assert(denied.error,'Anonymous profiles must be denied');assert((await anon.from('allerlens_scans').select('id')).error);pass('anonymous data access refused');
 // Create verified, disposable identities through the existing scoped build role.
 for(const [i,email] of emails.entries()){
  const {user}=ok(await admin.createUser({email,password:pw,name:'Synthetic test '+i}),'admin create user');
  assert(user?.id);created.push(user.id);
  if(i<2)ok(await admin.updateUser({userId:user.id,data:{emailVerified:true}}),'verify synthetic user');
 }
 const unverified=make(), deniedLogin=await unverified.auth.signIn.email({email:emails[2],password:pw});
 assert(deniedLogin.error?.code==='EMAIL_NOT_VERIFIED','Unverified sign-in must be blocked');pass('unverified sign-in rejected');
 const [a,b]=[make(),make()];
 for(const [i,c] of [a,b].entries()){
  const login=ok(await c.auth.signIn.email({email:emails[i],password:pw}),'verified login');assert(login.session?.user?.emailVerified);assert.equal(login.session.user.id,created[i]);
 }
 pass('two distinct verified accounts sign in');
 const ap=await profile(a,'Alpha'),bp=await profile(b,'Beta',false);
 const family=ok(await a.from('allerlens_profiles').insert({name:'Family',remember_history:true}).select().single(),'family');
 const row=ok(await a.from('allerlens_scans').insert({profile_id:family.id,result:{title:'Synthetic test only'}}).select().single(),'save scan');
 assert.equal(ok(await a.from('allerlens_profiles').select('id'),'Alpha read').length,2);
 assert.deepEqual(ok(await b.from('allerlens_profiles').select('id'),'Beta read').map(x=>x.id),[bp.id]);
 assert.equal(ok(await b.from('allerlens_scans').select('id'),'Beta scans').length,0);
 assert.equal(ok(await b.from('allerlens_profiles').update({name:'Forbid'}).eq('id',ap.id).select(),'foreign update').length,0);
 assert.equal(ok(await b.from('allerlens_profiles').delete().eq('id',family.id).select(),'foreign delete').length,0);
 assert.equal(ok(await b.from('allerlens_scans').delete().eq('id',row.id).select(),'foreign scan delete').length,0);
 assert((await b.from('allerlens_scans').insert({profile_id:family.id,result:{}})).error);
 assert((await b.from('allerlens_scans').insert({profile_id:bp.id,result:{}})).error);
 assert((await b.from('allerlens_profiles').insert({name:'spoof',owner_id:created[0]})).error);
 pass('cross-account read, overwrite, delete and forged ownership refused; history opt-out enforced');
 ok(await a.from('allerlens_profiles').update({selected:['Milk']}).eq('id',ap.id).select().single(),'allergy update');
 assert.deepEqual(ok(await a.from('allerlens_profiles').select('selected').eq('id',ap.id).single(),'read updated profile').selected,['Milk']);
 ok(await a.from('allerlens_profiles').delete().eq('id',family.id).select().single(),'delete family');
 assert.equal(ok(await a.from('allerlens_scans').select('id'),'cascade check').length,0);pass('profile edits persist; family deletion cascades to history');
 ok(await a.auth.signOut(),'sign out');assert((await a.from('allerlens_profiles').select('id')).error);ok(await b.auth.signOut(),'second sign out');pass('sign-out revokes data access');
}finally{
 let failed=false;for(const id of created){const r=await admin.deleteUser({userId:id});if(r.error){console.error('Temporary test user cleanup failed: '+(r.error.code||'unknown'));failed=true}}
 if(failed)throw new Error('Cloud test cleanup incomplete');
}
pass('all disposable test accounts and dependent rows removed');
await writeFile('dist/cloud-test-status.json',JSON.stringify({checks,passed:true},null,2));
