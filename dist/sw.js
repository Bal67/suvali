const CACHE="allerlens-static-suvali-v183-allergen-warning";
const ASSETS=["./","./index.html","./app.js","./app.v181.js","./app.v182.js","./app.v183.js","./engine.v183.js","./ingredient-register.v183.js","./dining.v183.js","./nova-evidence.v183.js","./table-mode.v183.js","./packaged-assessment.v183.js","./packaged-assessment.js","./culinary.v183.css","./engine.v182.js","./ingredient-register.v182.js","./dining.v182.js","./nova-evidence.v182.js","./table-mode.v182.js","./ingredient-register.js","./evidence-check.js","./table-mode.js","./allergy-card.js","./dining.js","./dining.js?v=179","./account-ui.js","./profile-prefs.js","./auth-flow.js","./cloud-store.js","./cloud-config.js","./vendor/cloud-sdk.mjs","./engine.js","./recipe-catalog.js","./barcode-utils.js","./label-scanner.js","./label-scanner.v181.js","./menu-scanner.js","./product-lookup.js","./local-ai.js","./nova-ai.js","./places.js","./places.js?v=179","./nova-evidence.js","./nova-config.js","./vendor/zxing.mjs","./style.css","./culinary.css","./culinary.v181.css","./samples/barcode.png","./samples/label.png","./manifest.webmanifest","./assets/salad-bowl.jpg","./samples/pizza.jpg","./assets/suvali-icon-192.png","./assets/suvali-icon-512.png","./assets/DMSans_400Regular.ttf","./assets/DMSans_700Bold.ttf","./assets/Fraunces_400Regular.ttf","./assets/Fraunces_700Bold.ttf"];
self.addEventListener("install",e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())));
self.addEventListener("activate",e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith("allerlens-static-")&&k!==CACHE).map(k=>caches.delete(k))))));
self.addEventListener("fetch",e=>{
 // Never cache non-static, third-party or user data requests.
 if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;
 const allowed=ASSETS.some(a=>new URL(a,location.href).href===e.request.url);
 if(!allowed)return;
 e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)));
});
