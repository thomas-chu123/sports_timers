importScripts('./src/js/version.js');
const PREFIX='hiit-timer:'+self.registration.scope+':';
const CACHE=PREFIX+'v'+globalThis.HIIT_VERSION;
const files=['./','./index.html','./src/css/style.css','./src/js/app.mjs','./src/js/i18n.mjs','./src/js/version.js','./src/js/timer.mjs','./src/js/stats.mjs','./manifest.webmanifest','./images/icon.svg','./images/apple-180.png','./images/icon-192.png','./images/icon-512.png','./images/maskable-512.png','./sounds/one.mp3','./sounds/two.mp3','./sounds/three.mp3','./sounds/four.mp3','./sounds/five.mp3','./sounds/go.mp3','./sounds/rest.mp3','./sounds/female/one.mp3','./sounds/female/two.mp3','./sounds/female/three.mp3','./sounds/female/four.mp3','./sounds/female/five.mp3','./sounds/female/go.mp3','./sounds/female/rest.mp3','./sounds/completed.mp3','./sounds/female/completed.mp3'];
const urls=new Set(files.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(files.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'}))))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
self.addEventListener('message',event=>{if(event.data?.type==='HIIT_SKIP_WAITING')event.waitUntil(self.skipWaiting());
 if(event.data?.type==='HIIT_GET_VERSION')event.ports[0]?.postMessage({version:globalThis.HIIT_VERSION});});
self.addEventListener('fetch',event=>{const r=event.request;if(r.method!=='GET')return;
 const url=new URL(r.url),scope=new URL(self.registration.scope);
 if(url.origin!==scope.origin)return;
 const appPage=r.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL('./index.html',scope).pathname);
 const asset=urls.has(url.href);if(!appPage&&!asset)return;
 event.respondWith(caches.open(CACHE).then(async c=>(await c.match(appPage?new URL('./index.html',scope):r))??fetch(r)));});

