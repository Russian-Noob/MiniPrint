const assert=require('node:assert/strict')
const {chromium}=require('playwright')
;(async()=>{
 const b=await chromium.launch({channel:process.env.MINIPRINT_BROWSER || 'msedge'})
 try{
  const p=await b.newPage()
  await p.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async()=>({id:'mock'})}}))
  await p.goto(process.argv[2]||'http://127.0.0.1:8765/')
  await p.waitForFunction(()=>navigator.serviceWorker.controller)
  await p.click('nav button:nth-child(2)')
  await p.locator('#size').press('End')
  for(const width of [1280,360]){
   await p.setViewportSize({width,height:760})
   await p.fill('#note','Ж')
   const before=await p.locator('canvas').boundingBox()
   await p.fill('#note','Ж'.repeat(52))
   const after=await p.locator('canvas').boundingBox()
   assert.equal(before.width,after.width)
   assert.ok(after.height>440)
   assert.ok(await p.locator('#stage').evaluate(s=>s.clientHeight>=s.scrollHeight))
  }
  await p.click('nav button:first-child')
  await p.evaluate(async()=>{
   const {Printer}=await import('./printer.js')
   Printer.prototype.open=async()=>{}
   Printer.prototype.send=async(bytes,density,progress)=>{
    progress(bytes.length/2)
    await new Promise(resolve=>window.finishData=resolve)
    progress(bytes.length)
    await new Promise(resolve=>window.ack=resolve)
   }
  })
  await p.click('#connect')
  await p.click('#print')
  assert.equal(await p.locator('#progress').evaluate(el=>el.value),50)
  assert.match(await p.innerText('#hint'),/50%/)
  assert.ok(await p.isDisabled('#battery'))
  await p.evaluate(()=>window.finishData())
  assert.match(await p.innerText('#jobDetail'),/Ждём подтверждения/)
  await p.evaluate(()=>window.ack())
  await p.waitForSelector('#job.complete')
  assert.match(await p.innerText('#hint'),/Печать завершена/)
  await p.evaluate(async()=>{
   const {Printer}=await import('./printer.js')
   Printer.prototype.send=()=>new Promise((resolve,reject)=>window.abortJob=reject)
   Printer.prototype.stop=async()=>window.abortJob(Error('Остановлено'))
  })
  await p.click('#print')
  await p.click('#print')
  await p.waitForSelector('#job.failed')
  assert.match(await p.innerText('#jobTitle'),/остановлена/)
  console.log('PASS',p.url())
 }finally{await b.close()}
})()
