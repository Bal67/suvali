import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {canContributeLabel,communityEvidence} from '../dist/product-memory.js';

const gtin='00036000291452',soy='Ingredients: sugar, soy lecithin.\nMay contain: peanuts.';
test('contribution eligibility and public response are fail-closed',()=>{
 const row={gtin,reading_source:'device',language:'en',captured_at:new Date().toISOString(),label_text:soy};
 assert(canContributeLabel(row));
 assert(!canContributeLabel({...row,reading_source:'entered'}));
 assert(!canContributeLabel({...row,label_text:'Ingredients: ...'}));
 assert(!canContributeLabel({...row,label_text:'Ingredients: flour.\nMay contain: foo@example.com.'}));
 assert(!canContributeLabel({...row,captured_at:new Date(Date.now()-91*86400000).toISOString()}));
 const data={gtin,report_count:1,state:'pending',label_text:soy,language:'en',owner_id:'DO NOT LEAK'};
 assert.deepEqual(communityEvidence(data,gtin),{gtin,report_count:1,state:'pending',last_observed_on:undefined});
 assert(!communityEvidence({...data,gtin:'00036000291453'},gtin));
 assert(!communityEvidence({...data,state:'verified'},gtin));
 assert.equal(communityEvidence({...data,state:'corroborated'},gtin).state,'pending');
 assert.equal(communityEvidence({...data,state:'corroborated',report_count:2},gtin).label_text,soy);
 assert.equal(communityEvidence({...data,state:'conflict',report_count:2},gtin).label_text,undefined);
});
test('Postgres corroboration, privacy, exact GTIN, conflicts, expiry, withdrawal and privilege boundaries',async()=>{
 const db=new PGlite();
 try {
 await db.exec(`create role anon; create role authenticated; create schema auth; create table auth."user"(id text primary key, "emailVerified" boolean not null default true);
 insert into auth."user" values ('alpha',true),('beta',true),('gamma',true),('delta',false);
 create function auth.uid() returns text language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')$$;
 grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;`);
 for(const file of (await readdir(new URL('../migrations/',import.meta.url))).sort())await db.exec(await readFile(new URL('../migrations/'+file,import.meta.url),'utf8'));
 const q=async(s,p=[]) => (await db.query(s,p)).rows;
 async function user(id){await db.exec('reset role');await q("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')}
 async function guest(){await db.exec('reset role');await q("select set_config('request.jwt.claim.sub','',false)");await db.exec('set role anon')}
 const save=async(text=soy,source='device',code=gtin,language='en')=>(await q("insert into suvali_product_labels(gtin,product_name,label_text,language,reading_source) values($1,'Private product name',$2,$3,$4) returning id",[code,text,language,source]))[0].id;
 const share=id=>q("insert into suvali_community_contributions(label_id) values($1) returning label_id,gtin,expires_at",[id]);
 const get=async(code=gtin)=>(await q("select * from suvali_community_product($1)",[code]))[0];
 await user('alpha');const a=await save();
 await guest();assert.equal(await get(),undefined);
 await assert.rejects(share(a),/permission denied/);
 await user('beta');assert.equal((await q("select label_id from suvali_community_contributions")).length,0);
 await assert.rejects(share(a),/own saved label/);
 await user('delta');const d=await save();await assert.rejects(share(d),/Verify your email/);
 await user('alpha');await share(a);const second=await save('Ingredients: soy.');
 await assert.rejects(share(second),/duplicate key/);
 await assert.rejects(q("insert into suvali_community_contributions(label_id,owner_id) values($1,'beta')",[second]),/permission denied/);
 await assert.rejects(q("update suvali_community_contributions set gtin='00000000000000'"),/permission denied/);
 await assert.rejects(q("select owner_id from suvali_community_contributions"),/permission denied/);
 await guest();let result=await get();assert.equal(result.state,'pending');assert.equal(result.report_count,1);assert.equal(result.label_text,null);
 assert.deepEqual(Object.keys(result).sort(),['gtin','report_count','state','label_text','language','last_observed_on'].sort());
 assert.equal(await get('04006381333931'),undefined);
 await assert.rejects(q('select label_id from suvali_community_contributions'),/permission denied/);
 await assert.rejects(q('select allerlens_private.admit_community_contribution()'),/permission denied/);
 await user('beta');const b=await save('INGREDIENTS: sugar, soy lecithin.\nMay contain: peanuts.');
 await share(b);await guest();result=await get();assert.equal(result.state,'corroborated');assert.equal(result.report_count,2);assert.match(result.label_text,/soy lecithin/i);
 assert(!JSON.stringify(result).includes('Private product name'));
 // A private, unshared conflicting label must not influence public results.
 await user('gamma');const c=await save('Ingredients: sugar, milk.');await guest();assert.equal((await get()).state,'corroborated');
 await user('gamma');await share(c);await guest();result=await get();assert.equal(result.state,'conflict');assert.equal(result.label_text,null);
 await user('beta');assert.equal((await q("delete from suvali_community_contributions where label_id=$1 returning label_id",[c])).length,0);
 await user('gamma');await q("delete from suvali_community_contributions where label_id=$1",[c]);
 await guest();assert.equal((await get()).state,'corroborated');
 // Withdrawal / private label deletion immediately reverses publication.
 await user('beta');await q("delete from suvali_product_labels where id=$1",[b]);await guest();assert.equal((await get()).state,'pending');
 await user('beta');const manual=await save('Ingredients: water.','entered','04006381333931');await assert.rejects(share(manual),/recent complete optical/);
 const bad=await save('Ingredients: ...','device','04006381333931');await assert.rejects(share(bad),/recent complete optical/);
 const email=await save('Ingredients: foo@example.com.','device','04006381333931');await assert.rejects(share(email),/recent complete optical/);
 const e=await save('Ingredients: soy.','device','04006381333931');await share(e);
 // Force simulated time expiry as DB owner; no data cleanup runs on a read.
 await db.exec('reset role');await q("update suvali_community_contributions set expires_at=now()-interval '1 day' where label_id=$1",[a]);
 await guest();assert.equal(await get(),undefined);
 // Expired consent metadata is reclaimed on new submissions; private label persists.
 await user('alpha');await share(second);assert.equal((await q("select label_id from suvali_community_contributions")).length,1);
 assert.equal((await q("select id from suvali_product_labels where id=$1",[a])).length,1);
 await guest();assert.equal((await get()).state,'pending');
 await db.exec('reset role');await q("update auth.\"user\" set \"emailVerified\"=false where id='alpha'");await guest();assert.equal(await get(),undefined);
 } finally{await db.close()}
});
