const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:process.env.MINIPRINT_BROWSER || 'msedge'})
 try{
  const page=await browser.newPage({viewport:{width:1250,height:940}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:{
   requestDevice:async()=>({id:'sim',gatt:{disconnect(){}}})
  }}))
  await page.goto(process.argv[2]||'http://127.0.0.1:8788/')
  await page.waitForFunction(()=>navigator.serviceWorker.controller,null,{timeout:120000})
  await page.waitForSelector('canvas')
  const text=id=>page.innerText('#'+id)
  assert.equal(await text('state'),'Не подключён')
  assert.equal(await text('charge'),'—')
  await page.evaluate(async()=>{
   const {Printer}=await import('./printer.js')
   window.level=84
   Printer.prototype.open=async function(device,lost){
    this.device=device;window.lost=lost
    this.cmd={writeValueWithoutResponse:async()=>{
     this.receive(Uint8Array.of(34,33,161,0,7,0,0,0,0,window.level,24,0,0))
    }}
    await this.check()
   }
  })
  await page.click('#connect')
  assert.equal(await text('state'),'Подключён')
  assert.equal(await text('charge'),'84%')
  await page.screenshot({path:'build/dashboard.png'})
  for(const width of [320,360,390,768,820]){
   await page.setViewportSize({width,height:820})
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
   if(width===390)await page.screenshot({path:'build/dashboard-mobile.png'})
  }
  for(const value of [0,15,255,100]){
   await page.evaluate(n=>window.level=n,value)
   await page.click('#battery')
   assert.equal(await text('charge'),value===255?'—':value+'%')
   assert.equal(await page.isVisible('#lowCharge'),value<=20)
   if(value<=20)assert.match(await text('hint'),/Низкий заряд/)
  }
  await page.evaluate(()=>window.lost())
  assert.equal(await text('charge'),'—')
  assert.equal(await text('state'),'Связь потеряна')
  await page.waitForFunction(()=>document.querySelector('#state').textContent==='Подключён')
  assert.equal(await text('charge'),'100%')
  await page.click('#connect')
  assert.equal(await text('state'),'Не подключён')
  assert.deepEqual(errors,[])
  console.log('PASS status, charge, reconnect and layout')
 }finally{await browser.close()}
})()
