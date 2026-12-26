const assert=require('node:assert/strict')
;(async()=>{
 const b=await require('playwright').chromium.launch({channel:process.env.MINIPRINT_BROWSER || 'msedge'})
 try{
 const p=await b.newPage({viewport:{width:1280,height:910}})
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto(process.argv[2]||'http://127.0.0.1:8765/')
 await p.waitForSelector('canvas')
 await p.waitForFunction(()=>navigator.serviceWorker.controller)
 await p.screenshot({path:'build/site.png'})
 assert.equal(await p.locator('canvas').evaluate(c=>c.height),120)
 await p.click('nav button:nth-child(2)')
 await p.locator('#size').press('End')
 assert.match(await p.innerText('#count'),/1 000 мм$/)
 await p.fill('#note','Ж'.repeat(52))
 assert.ok(await p.locator('canvas').evaluate(c=>c.height>120&&c.width===384))
 await p.setViewportSize({width:360,height:800})
 for(let i=1;i<=4;i++){
  await p.click('nav button:nth-child('+i+')')
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=360),'mobile '+i)
  if(i===3){
   await p.setInputFiles('#photo','web/public/192.png')
   await p.click('#rotate')
  }
 }
 await p.context().setOffline(true);await p.reload();await p.waitForSelector('canvas')
 assert.deepEqual(errors,[])
 console.log('PASS')
 }finally{await b.close()}
})()
