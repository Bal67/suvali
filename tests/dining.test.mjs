import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assessMenu,restaurantQuery,publicMenuURL,structuredMenuItems,importPublicMenu} from '../dist/dining.js';
test('restaurant lookup requires name and location and sends no allergy data',()=>{
 assert.throws(()=>restaurantQuery('Cafe',''),/location/);
 const url=new URL(restaurantQuery('Jo & Co','Houston, TX'));
 assert.equal(url.hostname,'www.google.com');
 assert.equal(url.searchParams.get('q'),'Jo & Co Houston, TX official restaurant menu');
});
test('listed terms, uncertain recipe conflicts and no listed matches never assert safety',()=>{
 const a=assessMenu('Pasta — cream and parmesan\nHummus\nRoasted carrots',['Milk','Sesame']);
 assert.equal(a.items[0].state,'listed');assert.ok(a.items[0].matches.some(m=>m.type==='match'&&m.allergen==='Milk'));
 assert.equal(a.items[1].state,'possible');
 assert.equal(a.items[2].state,'unconfirmed');
 assert.deepEqual(a.counts,{listed:1,possible:1,unconfirmed:1,noProfile:0});
 assert.ok(a.items.every(x=>x.questions.some(q=>q.includes('cross-contact'))));
 assert.equal(assessMenu('Pasta — cream',[]).items[0].state,'noProfile');
 assert.equal(assessMenu('Vegan milk substitute',['Milk']).items[0].state,'possible');
});
test('menu limit, advisory and custom allergen detection',()=>{
 assert.equal(assessMenu('May contain peanuts',['Peanut']).items[0].state,'possible');
 assert.equal(assessMenu('Kiwi sorbet',['Kiwi']).items[0].state,'listed');
 const a=assessMenu(Array.from({length:50},(_,i)=>'Dish '+i).join('\n'),['Milk']);
 assert.equal(a.items.length,40);assert.ok(a.truncated);
});
test('only public HTTPS menu source links, removing query and fragment',()=>{
 assert.equal(publicMenuURL('https://restaurant.example.com/menu?token=abc#dishes'),'https://restaurant.example.com/menu');
 for(const url of ['javascript:alert(1)','http://restaurant.example.com/menu','https://192.168.1.1/','https://localhost/','https://router.local/','https://user:pw@restaurant.example.com/','https://[::1]/'])assert.throws(()=>publicMenuURL(url));
});
test('structured extraction reads MenuItem name and description but ignores metadata and nav',()=>{
 const data={'@graph':[{'@type':'Restaurant','name':'Fake Venue','description':'Milk'}, {'@type':'Menu','hasMenuSection':{'@type':'MenuSection','hasMenuItem':[{'@type':'MenuItem',name:'Pasta',description:'Tomato and parmesan'},{'@type':'MenuItem',name:'Salad'},{'@type':'MenuItem',name:'Pasta',description:'Tomato and parmesan'}]}}]};
 assert.deepEqual(structuredMenuItems(data),['Pasta — Tomato and parmesan','Salad']);
});
test('direct menu import does not include credentials, cookies, referrer or profile',async()=>{
 let seen;
 const data={'@type':'MenuItem','name':'Soup','description':'Tomato'};
 const out=await importPublicMenu('https://restaurant.example.com/menu',{fetcher:async(url,opts)=>{seen={url,opts};return new Response(JSON.stringify(data),{headers:{'content-type':'application/ld+json'}})}});
 assert.equal(out.text,'Soup — Tomato');
 assert.equal(seen.opts.credentials,'omit');assert.equal(seen.opts.referrerPolicy,'no-referrer');assert.equal(seen.opts.redirect,'error');
 assert.equal(seen.url,'https://restaurant.example.com/menu');assert.equal(seen.opts.body,undefined);
});
test('failed, unstructured and oversized sources never invent items',async()=>{
 for(const [body,contentType] of [['generic page','application/pdf'],['{"@type":"Restaurant","name":"Fake Venue"}','application/json']]){
  await assert.rejects(importPublicMenu('https://restaurant.example.com/menu',{fetcher:async()=>new Response(body,{headers:{'content-type':contentType}})}));
 }
 await assert.rejects(importPublicMenu('https://restaurant.example.com/menu',{fetcher:async()=>new Response('a'.repeat(600001),{headers:{'content-type':'text/plain'}})}),/limit/);
 await assert.rejects(importPublicMenu('https://restaurant.example.com/menu',{fetcher:async()=>{throw Error('CORS denied')}}),/CORS denied/);
});

import {normalizeLookup,citationURL} from '../dist/dining.js';
import {lookupRestaurant} from '../dist/nova-ai.js';
const publicLookup={provider:'Amazon Nova 2 Lite',kind:'restaurant',found:true,restaurant:'Example Restaurant',location:'Example City, TX',scope:'location',sources:['https://example.com/menu?section=dinner'],items:[{name:'Pasta',description:'Cream and parmesan'},{name:'Carrots',description:'Roasted'}]};
test('live menu lookup sends only venue and location, returns actual evidence, no profile data',async()=>{
 let request;
 const result=await lookupRestaurant({endpoint:'https://example.invalid/analyze',name:'Example Restaurant',location:'Example City, TX',fetcher:async(url,opts)=>{request=opts;return new Response(JSON.stringify(publicLookup),{status:200})}});
 assert.deepEqual(JSON.parse(request.body),{kind:'restaurant',restaurantName:'Example Restaurant',location:'Example City, TX'});
 assert.equal(request.headers.Authorization,undefined);
 const menu=normalizeLookup(result);
 assert.equal(menu.text,'Pasta — Cream and parmesan\nCarrots — Roasted');
 assert.equal(menu.sources[0],'https://example.com/menu?section=dinner');
 assert.equal(assessMenu(menu.text,['Milk']).items[0].state,'listed');
 assert.equal(assessMenu(menu.text,['Milk']).items[1].state,'unconfirmed');
});
test('missing, invalid or fabricated-only sources and malformed scope fail closed',()=>{
 for(const data of [{...publicLookup,sources:[]},{...publicLookup,sources:['javascript:alert(1)']},{...publicLookup,sources:['https://192.168.0.1/menu']},{...publicLookup,scope:'safe'},{...publicLookup,items:[]},{found:false}])assert.equal(normalizeLookup(data),null);
 assert.equal(normalizeLookup({...publicLookup,scope:'chain-wide'}).scope,'chain-wide');
 assert.equal(citationURL('https://user:password@example.com/menu'),'');
});
test('quota and auth errors do not silently retry or downgrade signed-in users',async()=>{
 let calls=0;
 await assert.rejects(lookupRestaurant({endpoint:'https://example.invalid/analyze',name:'Example',location:'TX',fetcher:async()=>{calls++;return new Response('{}',{status:429})}}),/limit reached/);
 assert.equal(calls,1);
 await assert.rejects(lookupRestaurant({endpoint:'https://example.invalid/analyze',name:'Example',location:'TX',client:{auth:{getSession:async()=>({data:{session:null}})}},fetcher:async()=>{calls++;}}),/Sign in again/);
 assert.equal(calls,1);
});

test('cached menus preserve provenance and reject stale or malformed freshness',()=>{
 const now=1800000000;
 const cached={...publicLookup,cacheStatus:'hit',retrievedAt:now-120,expiresAt:now+21600-120};
 const menu=normalizeLookup(cached,now);
 assert.equal(menu.cacheStatus,'hit');assert.equal(menu.retrievedAt,now-120);
 assert.deepEqual(menu.sources,publicLookup.sources);
 for(const data of [{...cached,expiresAt:now},{...cached,retrievedAt:now+1000},{...cached,expiresAt:now+999999},{...cached,cacheStatus:'verified'},{...cached,retrievedAt:'today'}])assert.equal(normalizeLookup(data,now),null);
 assert.equal(assessMenu(menu.text,['Milk']).items[0].state,'listed');
 assert.equal(assessMenu(menu.text,['Peanut']).items[0].state,'unconfirmed');
});
test('an in-flight menu request gives retry guidance without an automatic second request',async()=>{
 let calls=0;
 await assert.rejects(lookupRestaurant({endpoint:'https://example.invalid/analyze',name:'Example',location:'TX',fetcher:async()=>{calls++;return new Response('{}',{status:409})}}),/already checking/);
 assert.equal(calls,1);
});
