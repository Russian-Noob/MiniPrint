require('./common.cjs')('recovery',async({p,log,mode,raster})=>{
 await mode(4)
 // Exercise the real timeout path without waiting for or downloading Office.
 await p.evaluate(async()=>{
  const {WorkerBrowserConverter}=await import('./vendor/browser.js')
  const fetchOriginal=window.fetch
  window.fetch=(url,...args)=>String(url).includes('/vendor/soffice.')?Promise.resolve(new Response('test')):fetchOriginal(url,...args)
  WorkerBrowserConverter.prototype.initialize=async function(){
   this.worker={terminate(){window.stops++}}
  }
  WorkerBrowserConverter.prototype.convert=()=>new Promise(()=>{})
  window.stops=0
  const timer=window.setTimeout
  window.setTimeout=(fn,ms,...a)=>timer(fn,[30000,60000].includes(ms)?150:ms,...a)
 })
 await p.setInputFiles('#file','word.docx')
 await p.waitForFunction(()=>!document.querySelector('#file').disabled)
 log(await p.evaluate(()=>stops===2)&&
     (await p.innerText('#result')).includes('слишком много времени'),'two hung workers terminated')
 await p.setInputFiles('#file','one.pdf')
 await p.waitForFunction(()=>!document.querySelector('#file').disabled)
 log((await raster()).length===1,'PDF after timeout')
})
