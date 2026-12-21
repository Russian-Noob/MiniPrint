require('./common.cjs')('extra',async({p,log,mode,sim,print,raster,set})=>{
 await sim()
 for(const width of [320,375,768,820,1280]){
  await p.setViewportSize({width,height:760})
  for(const i of [1,2,3,4]){
   await mode(i)
   const size=await p.evaluate(()=>document.documentElement.scrollWidth)
   log(size===width,'width '+width+' mode '+i,size)
  }
 }
 await mode(3)
 await p.setInputFiles('#photo','sample.png')
 await p.waitForFunction(()=>document.querySelector('canvas').height===256)
 const old=(await raster())[0].hash
 await p.evaluate(()=>{
  const original=window.createImageBitmap
  window.createImageBitmap=async f=>{await new Promise(r=>window.finishPhoto=r);return original(f)}
 })
 await p.setInputFiles('#photo','portrait.png')
 const jobs=await print()
 log(!jobs.length,'old photo blocked while new photo decoding',jobs)
 await p.evaluate(()=>window.finishPhoto())
 await p.waitForFunction(()=>document.querySelector('canvas').height===576)
 log((await raster())[0].hash!==old,'photo replaced')
 await mode(2)
 await set('size',96)
 await p.fill('#note','A'.repeat(52))
 await p.locator('#note').press('Home')
 await p.locator('#note').press('Enter')
 log((await p.inputValue('#note')).length===53,'enter beyond old limit')
 await p.context().setOffline(true);await p.reload()
 await mode(2);await p.fill('#note','Офлайн')
 log((await raster())[0].ink>0,'offline text')
 await mode(3);await p.setInputFiles('#photo','sample.png')
 await p.waitForFunction(()=>document.querySelector('canvas').height===256)
 log((await raster())[0].ink>0,'offline photo')
 await mode(4);await p.setInputFiles('#file','one.pdf')
 await p.waitForFunction(()=>!document.querySelector('#file').disabled)
 log((await raster()).length===1,'offline PDF cold cache',await p.innerText('#result'))
})
