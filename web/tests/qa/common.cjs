const {chromium}=require('playwright'),fs=require('fs')
process.chdir(require('path').resolve(__dirname,'../../../build/qa'))
module.exports=async(name,fn)=>{
 if(process.argv[2]?.includes('127.0.0.1'))name+='-local'
 const b=await chromium.launch({channel:process.env.MINIPRINT_BROWSER || 'msedge'})
 const log=(ok,t,details='')=>{
  const line=(ok?'PASS ':'FAIL ')+t+' '+JSON.stringify(details)
  if(!ok){process.exitCode=1;console.error(name,line)}
  fs.appendFileSync(name+'.log',line+'\n')
 }
 fs.writeFileSync(name+'.log','')
 try{
 const p=await b.newPage({viewport:{width:360,height:800},hasTouch:true})
 p.setDefaultTimeout(10000);p.setDefaultNavigationTimeout(90000)
 p.on('pageerror',e=>log(false,'JS',e.message))
 p.on('dialog',d=>d.accept(d.type()==='prompt'?'1':undefined))
 await p.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async()=>({id:'sim'})}}))
 await p.goto(process.argv[2]||'https://russian-noob.github.io/MiniPrint/')
 await p.waitForFunction(()=>navigator.serviceWorker.controller,null,{timeout:120000})
 await p.waitForSelector('canvas')
 const mode=i=>p.click('nav button:nth-child('+i+')')
 const raster=()=>p.locator('#paper canvas').evaluateAll(cs=>cs.map(c=>{
  const data=c.getContext('2d').getImageData(0,0,c.width,c.height).data
  let ink=0,min=384,max=0,hash=0
  for(let i=0;i<data.length;i+=4)if(data[i]===0){ink++;min=Math.min(min,(i/4)%384);max=Math.max(max,(i/4)%384);hash=(hash*31+i)|0}
  return {w:c.width,h:c.height,ink,min,max,hash}
 }))
 const set=(id,v)=>p.locator('#'+id).evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},v)
 const sim=async()=>{
  await p.evaluate(async()=>{
   const {Printer}=await import('./printer.js')
   window.jobs=[]
   Printer.prototype.open=async()=>{}
   Printer.prototype.send=async(bytes,density,progress)=>{jobs.push([bytes.length/48,density,bytes.some(Boolean)]);progress(bytes.length)}
  })
  await p.click('#connect')
 }
 const print=async()=>{
  await p.evaluate(()=>window.jobs=[])
  await p.click('#print')
  return p.evaluate(()=>jobs)
 }
 await fn({p,log,mode,raster,set,sim,print})
 }catch(e){log(false,'exception',String(e).slice(0,400));process.exitCode=1}
 finally{await b.close()}
}
