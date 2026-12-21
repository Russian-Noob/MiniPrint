const cache='miniprint-site-v2'
const shell=['./','index.html','app.js','modules.js','decor.js','sortable.js','qrcode.js','printer.js','style.css','icons.svg','mark.svg','192.png','512.png','manifest.webmanifest']
const pdfAssets=[] // filled by build_site.py
self.oninstall=e=>e.waitUntil(caches.open(cache).then(c=>c.addAll([...shell,...pdfAssets])).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('miniprint-site-')&&key!==cache)await caches.delete(key)
 await self.clients.claim()
})())
self.onfetch=e=>{
 if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return
 e.respondWith((async()=>{
  const store=await caches.open(cache)
  const saved=await store.match(e.request)
  const response=saved||await fetch(e.request)
  const file=e.request.url.slice(self.registration.scope.length)
  if(!saved&&response.status===200&&/^vendor\/(browser|soffice)[.]/.test(file)){
   // Cache only requested Office dependencies. Quota errors must not block opening.
   e.waitUntil(store.put(e.request,response.clone()).catch(()=>{}))
  }
  if((e.request.mode!=='navigate'&&e.request.destination!=='worker')||!response.ok)return response
  const headers=new Headers(response.headers)
  headers.set('Cross-Origin-Opener-Policy','same-origin')
  headers.set('Cross-Origin-Embedder-Policy','require-corp')
  return new Response(response.body,{headers,status:response.status})
 })())
}
