const cache='miniprint-site-v3'
const shell=['index.html','app.js','modules.js','decor.js','sortable.js','qrcode.js','printer.js','style.css','icons.svg','mark.svg','192.png','512.png','manifest.webmanifest']
self.oninstall=e=>e.waitUntil((async()=>{
 const store=await caches.open(cache)
 // Bypass the HTTP cache and activate only after the entire release is ready.
 await store.addAll(shell.map(file=>new Request(file,{cache:'reload'})))
 const html=await (await store.match('index.html')).text()
 if(!html.includes('data-version="'+cache+'"'))throw Error('Release mismatch')
 await self.skipWaiting()
})())
self.onmessage=e=>{
 if(e.data==='version')e.source?.postMessage({miniPrintVersion:cache})
}
self.onactivate=e=>e.waitUntil((async()=>{
 for(const key of await caches.keys()){
  if(key.startsWith('miniprint-office-')||(key.startsWith('miniprint-site-')&&key!==cache))await caches.delete(key)
 }
 await self.clients.claim()
})())
self.onfetch=e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 const key=e.request.mode==='navigate'?'index.html':e.request
 e.respondWith(caches.match(key,{cacheName:cache}).catch(()=>null).then(saved=>saved||fetch(e.request)))
}
