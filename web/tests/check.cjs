const assert=require('node:assert/strict')
;(async()=>{
 const b=await require('playwright').chromium.launch({channel:'msedge'})
 try{
 const p=await b.newPage({viewport:{width:1280,height:910}})
 p.setDefaultTimeout(5000)
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 await p.goto('http://127.0.0.1:8765/')
 await p.waitForSelector('canvas')
 await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true))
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
 for(const ext of ['docx','xlsx']){
  await p.setInputFiles('#file','build/check.'+ext)
  await p.waitForFunction(()=>!document.querySelector('#file').disabled,null,{timeout:100000})
  assert.equal(await p.locator('canvas').count(),2,await p.innerText('#result'))
  console.log(ext,'2 pages')
 }
 await p.context().setOffline(true);await p.reload();await p.waitForSelector('canvas')
 assert.deepEqual(errors,[])
 console.log('PASS')
 }finally{await b.close()}
})()
