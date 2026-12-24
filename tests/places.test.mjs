import {test} from 'node:test';
import assert from 'node:assert/strict';
import {suggestRestaurants} from '../dist/places.js';
const endpoint='https://example.invalid/analyze';
const payload={kind:'places',provider:'Amazon Location Service',items:[{name:'Little V',address:'2640 E League City Pkwy, League City, TX'}]};
test('place suggestions send restaurant search only and do not share allergy data',async()=>{
 let request;const items=await suggestRestaurants({query:'Little V',area:'League City',endpoint,fetcher:async(url,opts)=>{request=opts;return new Response(JSON.stringify(payload))}});
 assert.deepEqual(items,payload.items);assert.deepEqual(JSON.parse(request.body),{kind:'places',query:'Little V',area:'League City'});assert.equal(request.headers.Authorization,undefined);assert.equal(request.cache,'no-store');
});
test('signed-in quota uses the verified session; bias is optional',async()=>{
 let request;const client={auth:{getSession:async()=>({data:{session:{user:{emailVerified:true},access_token:'test-session'}}})}};
 await suggestRestaurants({query:'Starbucks',bias:[-95.4,29.7],client,endpoint,fetcher:async(url,opts)=>{request=opts;return new Response(JSON.stringify(payload))}});
 assert.equal(request.headers.Authorization,'Bearer test-session');assert.deepEqual(JSON.parse(request.body).bias,[-95.4,29.7]);
});
test('short inputs and invalid queries do not send any requests',async()=>{
 for(const q of ['ab','a\n b','x'.repeat(101)])assert.deepEqual(await suggestRestaurants({query:q,endpoint,fetcher:()=>{throw Error('must not call')}}),[])
});
test('rate limit and malformed provider response fail gracefully',async()=>{
 await assert.rejects(suggestRestaurants({query:'Little V',endpoint,fetcher:async()=>new Response('{}',{status:429})}),/limit reached/);
 await assert.rejects(suggestRestaurants({query:'Little V',endpoint,fetcher:async()=>new Response('{}')}),/unavailable/);
});
test('malformed or oversize entries are dropped and results bounded',async()=>{
 const items=await suggestRestaurants({query:'Little V',endpoint,fetcher:async()=>new Response(JSON.stringify({...payload,items:[null,{}, {name:'x',address:'x'.repeat(101)},...Array.from({length:10},(_,i)=>({name:'Restaurant '+i,address:'Address '+i}))]}))});assert.equal(items.length,6);assert.equal(items[0].name,'Restaurant 0');
});
