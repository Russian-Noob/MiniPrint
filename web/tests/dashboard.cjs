const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')

async function safariGuide(browser,url){
 const iphone='Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'
 const ipad='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
 for(const [userAgent,standalone] of [[iphone,false],[ipad,false],[iphone,true]]){
  const page=await browser.newPage({userAgent,hasTouch:true,viewport:{width:390,height:844}})
  page.setDefaultTimeout(10000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(standalone=>{
   Object.defineProperties(navigator,{
    platform:{value:navigator.userAgent.includes('iPhone')?'iPhone':'MacIntel'},
    maxTouchPoints:{value:5},standalone:{value:standalone},
    bluetooth:{value:{},configurable:true}
   })
  },standalone)
  await page.goto(url)
  await page.waitForSelector('#paper canvas')
  const guide=page.locator('#safariGuide')
  assert.equal(await guide.isVisible(),true)
  assert.equal(await page.isVisible('#safariPwa'),standalone)
  assert.equal(await page.isVisible('#print'),false)
  assert.equal(await page.isVisible('#png'),true)
  assert.equal(await page.isVisible('#system'),true)
  assert.equal(page.url(),url)
  await page.click('#connect')
  assert.equal(await guide.evaluate(el=>el===document.activeElement),true)
  if(standalone){
   await page.evaluate(()=>{
    navigator.bluetooth.requestDevice=async()=>{}
    window.dispatchEvent(new Event('pageshow'))
   })
   assert.equal(await guide.isVisible(),false)
   assert.equal(await page.innerText('#action'),'Подключить')
   assert.deepEqual(errors,[])
   await page.close()
   continue
  }
  assert.deepEqual(await guide.locator('a').evaluateAll(links=>links.map(a=>a.href)),[
   'https://apps.apple.com/app/beacio/id6761301368','https://beacio.com/setup',
   'https://apps.apple.com/app/bluefy-web-ble-browser/id1492822055'
  ])
  for(const width of userAgent===iphone?[320,375,390,430]:[768,820,1024]){
   await page.setViewportSize({width,height:844})
   assert.ok(await guide.evaluate(el=>document.documentElement.scrollWidth===innerWidth &&
    el.scrollWidth<=el.clientWidth && [...el.querySelectorAll('a')].every(a=>{
     const box=a.getBoundingClientRect()
     return box.height>=44 && box.left>=0 && box.right<=innerWidth
    })), 'Safari guide at '+width)
  }
  await page.evaluate(()=>{
   window.print=()=>window.systemPrint=true
   HTMLAnchorElement.prototype.click=function(){window.png=this.href}
  })
  await page.click('#png')
  await page.click('#system')
  assert.ok(await page.evaluate(()=>window.systemPrint && window.png.startsWith('data:image/png')))
  await page.reload()
  await guide.waitFor()
  await page.evaluate(async()=>{
   const {Printer}=await import('./printer.js')
   window.opens=window.jobs=0
   Printer.prototype.open=async function(device){this.device=device;window.opens++}
   Printer.prototype.send=()=>new Promise(resolve=>{window.jobs++;window.finish=resolve})
   Printer.prototype.stop=async()=>window.finish()
   navigator.bluetooth.requestDevice=async()=>{
    if(!window.allowed)throw new DOMException('Denied','NotAllowedError')
    return {id:'sim',gatt:{disconnect(){}}}
   }
  })
  if(userAgent===iphone) await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  else await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  assert.equal(await guide.isVisible(),false)
  assert.equal(await page.innerText('#action'),'Подключить')
  await page.click('#connect')
  assert.match(await page.innerText('#hint'),/beacio.*сайту.*Bluetooth/)
  await page.evaluate(()=>window.allowed=true)
  await page.click('#connect')
  assert.equal(await page.innerText('#state'),'Подключён')
  await page.click('#print')
  await page.waitForFunction(()=>window.jobs===1)
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await page.click('#print')
  await page.waitForFunction(()=>document.querySelector('#jobTitle').textContent==='Печать остановлена')
  assert.deepEqual(await page.evaluate(()=>[window.opens,window.jobs]),[1,1])
  await page.click('#connect')
  await page.evaluate(()=>{
   delete navigator.bluetooth.requestDevice
   window.dispatchEvent(new Event('pageshow'))
  })
  assert.equal(await guide.isVisible(),true)
  assert.equal(await page.isVisible('#print'),false)
  assert.deepEqual(errors,[])
  await page.close()
 }
 console.log('PASS Safari, iPadOS desktop, PWA, permissions, PNG, system print and cancellation')
}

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
  assert.equal(await page.isVisible('#safariGuide'),false)
  assert.equal(await page.innerText('#action'),'Подключить')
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
  const hasWebkit=require('node:fs').existsSync(webkit.executablePath())
  const safari=hasWebkit?await webkit.launch():browser
  try{
   await safariGuide(safari,page.url())
  }finally{if(hasWebkit)await safari.close()}
 }finally{await browser.close()}
})()
