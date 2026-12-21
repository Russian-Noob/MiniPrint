const path=name=>new URL('./vendor/'+name,import.meta.url).href
let office,assets
function resetOffice(){
 // A stuck conversion cannot process the library's graceful destroy message.
 office?.worker?.terminate()
 office=null
}
async function bounded(run,signal,ms){
 signal.throwIfAborted()
 let timer,abort
 const stop=new Promise((_,reject)=>{
  abort=()=>reject(signal.reason)
  signal.addEventListener('abort',abort,{once:true})
  timer=setTimeout(()=>reject(new DOMException('Время ожидания истекло','TimeoutError')),ms)
 })
 try{return await Promise.race([run(),stop])}
 finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
}
async function convert(bytes,name,progress,signal){
 if(bytes[0]!==80||bytes[1]!==75)throw Error('Неверный формат Office')
 if(!crossOriginIsolated)throw Error('SharedArrayBuffer недоступен')
 const {WorkerBrowserConverter,createWasmPaths}=await import('./vendor/browser.js')
 if(!assets){
  progress('Загрузка LibreOffice…')
  const paths=createWasmPaths(path(''))
  const urls=[]
  let loaded=0,reported=-1
  try{
   // Start the worker's initialization timeout only after both large downloads.
   for(const key of ['sofficeWasm','sofficeData']){
    const response=await fetch(paths[key],{signal})
    if(!response.ok)throw Error('LibreOffice '+response.status)
    const cached=response.headers.get('X-MiniPrint-Cache')==='hit'
    const stream=response.body.pipeThrough(new TransformStream({
     transform(chunk,controller){
      loaded+=chunk.byteLength
      const mb=Math.floor(loaded/1e6)
      if(mb!==reported){
       reported=mb
       progress((cached?'Чтение из кеша':'Загрузка')+' LibreOffice · '+mb+' из 247 МБ')
      }
      controller.enqueue(chunk)
     }
    }))
    const type=key==='sofficeWasm'?'application/wasm':'application/octet-stream'
    const blob=await new Response(stream,{headers:{'Content-Type':type}}).blob()
    paths[key]=URL.createObjectURL(blob)
    urls.push(paths[key])
   }
   assets=paths
  }catch(e){urls.forEach(url=>URL.revokeObjectURL(url));throw e}
 }
 for(let attempt=0;attempt<2;attempt++){
  try{
   signal.throwIfAborted()
   if(!office){
    progress(attempt?'Повторный запуск LibreOffice…':'Запуск LibreOffice…')
    office=new WorkerBrowserConverter({...assets,browserWorkerJs:path('browser.worker.global.js')})
    await bounded(()=>office.initialize(),signal,30000)
   }
   progress('Подготовка печатных страниц…')
   const result=await bounded(()=>office.convert(bytes.slice(),{outputFormat:'pdf'},name),signal,attempt?60000:30000)
   return result.data
  }catch(e){
   resetOffice()
   if(signal.aborted||attempt||e.name!=='TimeoutError')throw e
  }
 }
}
export async function readPages(file,ext,progress,signal,onPage){
 let data=new Uint8Array(await file.arrayBuffer())
 if(ext==='docx'||ext==='xlsx')data=await convert(data,file.name,progress,signal)
 else if(ext!=='pdf')throw Error('Неизвестный формат')
 signal.throwIfAborted()
 const pdf=await import('./vendor/pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc=path('pdf.worker.min.mjs')
 const task=pdf.getDocument({data,isEvalSupported:false,useSystemFonts:true,standardFontDataUrl:path('standard_fonts/'),cMapUrl:path('cmaps/'),cMapPacked:true,wasmUrl:path('wasm/')})
 const cancel=()=>task.destroy().catch(()=>{})
 signal.addEventListener('abort',cancel,{once:true})
 try{
  signal.throwIfAborted()
  const doc=await task.promise
  if(doc.numPages>40)throw Error('Слишком много страниц')

  for(let i=1;i<=doc.numPages;i++){
   progress('Страница '+i+' из '+doc.numPages)
   const page=await doc.getPage(i)
   const viewport=page.getViewport({scale:960/page.getViewport({scale:1}).width})
   if(viewport.height>4800||viewport.height<96)throw Error('Размер страницы')
   const c=document.createElement('canvas')
   c.width=960;c.height=Math.ceil(viewport.height)
   await page.render({canvasContext:c.getContext('2d'),viewport}).promise
   signal.throwIfAborted()
   onPage(c)
   c.width=0
   page.cleanup()
  }

 }finally{
  signal.removeEventListener('abort',cancel)
  if(!signal.aborted)await task.destroy()
 }
}
