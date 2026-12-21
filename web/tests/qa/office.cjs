require('./common.cjs')('office',async({p,log,mode,raster,sim,print})=>{
 const hosted=new URL(p.url()).port!=='8765'
 const requests=[]
 p.context().on('request',r=>{
  if(/\/vendor\/(browser|soffice)\./.test(r.url())&&r.serviceWorker())requests.push(r.url())
 })
 if(hosted){
  const files=await p.evaluate(async()=>Promise.all((await caches.keys()).map(async key=>
   (await (await caches.open(key)).keys()).map(r=>r.url))))
  log(!files.flat().some(url=>/\/vendor\/(browser|soffice)\./.test(url)),'No Office precache')
  await mode(2);await mode(3);await mode(5)
 }
 await mode(4)
 await sim()
 const done=()=>p.waitForFunction(()=>!document.querySelector('#file').disabled,null,{timeout:620000})
 for(const name of ['bad.docx','bad.xlsx']){
  await p.setInputFiles('#file',name)
  await done()
  log(!(await print()).length,'reject '+name)
 }
 if(hosted){
  await p.setInputFiles('#file','one.pdf')
  await done()
  log(!requests.length,'No Office downloads for editors, invalid files or PDF',requests)
 }
 await p.setInputFiles('#file','excel.xlsx')
 await p.getByText('Отменить загрузку',{exact:true}).click()
 await done()
 log((await p.innerText('#result')).includes('отменена'),'cancel')
 requests.length=0
 for(const name of ['one.pdf','word.docx','excel.xlsx','word.docx']){
  await p.setInputFiles('#file',name)
  await done()
  const pages=await raster()
  const count=name==='one.pdf'?1:2
  log(pages.length===count&&pages.every(c=>c.ink)&&new Set(pages.map(c=>c.hash)).size===count&&
      (await print()).length===count,name,[await p.innerText('#result'),pages.map(c=>c.ink)])
 }
 if(hosted){
  const files=await p.evaluate(async()=>{
   const key=(await caches.keys()).find(k=>k.startsWith('miniprint-office-'))
   return key?(await (await caches.open(key)).keys()).map(r=>r.url.split('/').pop()):[]
  })
  log(['soffice.data','soffice.wasm'].every(f=>files.includes(f)&&requests.filter(u=>u.endsWith(f)).length<=1),'Separate Office cache and no duplicate downloads',files)
  requests.length=0
  await p.context().setOffline(true)
  await p.reload()
  await mode(4)
  await p.setInputFiles('#file','word.docx')
  await done()
  const pages=await raster()
  log(!requests.length,'No Office network requests after offline reload',requests)
  log(pages.length===2&&pages.every(c=>c.ink),'offline Word after reload',await p.innerText('#result'))
 }
})
