const PREFIX='hiit-timer:'+self.registration.scope+':';
const CACHE=PREFIX+'v1.1.0';
const files=['./','./index.html','./style.css','./app.mjs','./timer.mjs','./manifest.webmanifest','./icon.svg','./apple-180.png','./icon-192.png','./icon-512.png','./maskable-512.png','./one.mp3','./two.mp3','./three.mp3','./four.mp3','./five.mp3','./go.mp3','./rest.mp3'];
const urls=new Set(files.map(path=>new URL(path,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(files.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'}))))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if(name.startsWith(PREFIX)&&name!==CACHE)await caches.delete(name);await self.clients.claim();})()));
self.addEventListener('message',event=>{if(event.data?.type==='HIIT_SKIP_WAITING')event.waitUntil(self.skipWaiting());});
self.addEventListener('fetch',event=>{const r=event.request;if(r.method!=='GET')return;
 const url=new URL(r.url),scope=new URL(self.registration.scope);
 if(url.origin!==scope.origin)return;
 const appPage=r.mode==='navigate'&&(url.pathname===scope.pathname||url.pathname===new URL('./index.html',scope).pathname);
 const asset=urls.has(url.href);if(!appPage&&!asset)return;
 event.respondWith(caches.open(CACHE).then(async c=>(await c.match(appPage?new URL('./index.html',scope):r))??fetch(r)));});

