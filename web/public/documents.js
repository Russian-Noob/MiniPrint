const path=name=>new URL('./vendor/'+name,import.meta.url).href
let office
async function convert(bytes,name,progress){
 if(!crossOriginIsolated)throw Error('SharedArrayBuffer недоступен')
 const {WorkerBrowserConverter,createWasmPaths}=await import('./vendor/browser.js')
 if(!office){
  progress('Загрузка LibreOffice…')
  const paths=createWasmPaths(path(''))
  const urls=[]
  let loaded=0
  try{
   // Start the worker's initialization timeout only after both large downloads.
   for(const key of ['sofficeWasm','sofficeData']){
    const response=await fetch(paths[key])
    if(!response.ok)throw Error('LibreOffice '+response.status)
    const stream=response.body.pipeThrough(new TransformStream({
     transform(chunk,controller){
      loaded+=chunk.byteLength
      progress('Загрузка LibreOffice · '+Math.floor(loaded/1e6)+' из 247 МБ')
      controller.enqueue(chunk)
     }
    }))
    const type=key==='sofficeWasm'?'application/wasm':'application/octet-stream'
    const blob=await new Response(stream,{headers:{'Content-Type':type}}).blob()
    paths[key]=URL.createObjectURL(blob)
    urls.push(paths[key])
   }
   progress('Запуск LibreOffice…')
   office=new WorkerBrowserConverter({...paths,browserWorkerJs:path('browser.worker.global.js')})
   await office.initialize()
  }catch(e){office=null;throw e}
  finally{urls.forEach(url=>URL.revokeObjectURL(url))}
 }
 progress('Подготовка печатных страниц…')
 return (await office.convert(bytes,{outputFormat:'pdf'},name)).data
}
export async function readPages(file,ext,progress){
 let data=new Uint8Array(await file.arrayBuffer())
 if(ext!=='pdf')data=await convert(data,file.name,progress)
 const pdf=await import('./vendor/pdf.min.mjs')
 pdf.GlobalWorkerOptions.workerSrc=path('pdf.worker.min.mjs')
 const task=pdf.getDocument({data,isEvalSupported:false,useSystemFonts:true,standardFontDataUrl:path('standard_fonts/'),cMapUrl:path('cmaps/'),cMapPacked:true,wasmUrl:path('wasm/')})
 try{
  const doc=await task.promise
  if(doc.numPages>40)throw Error('Слишком много страниц')
  const pages=[]
  for(let i=1;i<=doc.numPages;i++){
   progress('Страница '+i+' из '+doc.numPages)
   const page=await doc.getPage(i)
   const viewport=page.getViewport({scale:960/page.getViewport({scale:1}).width})
   if(viewport.height>4800||viewport.height<96)throw Error('Размер страницы')
   const c=document.createElement('canvas')
   c.width=960;c.height=Math.ceil(viewport.height)
   await page.render({canvasContext:c.getContext('2d'),viewport}).promise
   pages.push(c.toDataURL());page.cleanup()
  }
  return pages
 }finally{await task.destroy()}
}
