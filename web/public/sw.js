const cache='miniprint-site-v3'
const shell=['./','index.html','app.js','modules.js','decor.js','sortable.js','qrcode.js','printer.js','style.css','icons.svg','mark.svg','192.png','512.png','manifest.webmanifest']
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll(shell)).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
 for(const key of await caches.keys()){
  if(key.startsWith('miniprint-office-')||(key.startsWith('miniprint-site-')&&key!==cache))await caches.delete(key)
 }
 await self.clients.claim()
})())
self.onfetch=e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 e.respondWith(caches.match(e.request,{cacheName:cache}).catch(()=>null).then(saved=>saved||fetch(e.request)))
}
