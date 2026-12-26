require('./common.cjs')('photo',async({p,log,mode,raster,set,sim,print})=>{
 await mode(3);await sim()
 const check=async(id,value)=>p.evaluate(([id,value])=>
  document.querySelector('output[for="'+id+'"]').value===value&&
  document.getElementById(id).getAttribute('aria-valuetext')===value,[id,value])
 for(const width of [320,1280]){
  await p.setViewportSize({width,height:800})
  for(const [id,n,label] of [['light',-100,'0%'],['light',1,'50,5%'],['light',100,'100%'],['density',50,'50%'],['density',100,'100%']]){
   await set(id,n)
   log(await check(id,label)&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' '+id+' '+label)
  }
 }
 await p.setViewportSize({width:360,height:800})
 log(!(await print()).length,'no photo')
 const load=async file=>{
  await p.evaluate(()=>{window.changed=0;new MutationObserver((m,o)=>{if(++window.changed===2)o.disconnect()}).observe(document.querySelector('#paper'),{childList:true})})
  await p.setInputFiles('#photo',file)
  await p.waitForFunction(()=>window.changed===2)
 }
 for(const file of ['sample.jpg','sample.webp','sample.bmp','sample.gif','alpha.png','large.png','tiny.png','portrait.png','exif.jpg','wide.png','tall.png','white.png','sample.png']){
  await load(file)
  if(file==='sample.jpg')log(await check('light','50%'),'photo reset')
  const [c]=await raster(),jobs=await print()
  log(file==='white.png'?!jobs.length:
   jobs.length===Math.ceil(c.h/1024)&&c.ink&&c.w===384&&jobs.reduce((sum,j)=>sum+j[0],0)===c.h,file,c)
  if(file==='tall.png')log(c.h>1024,'tall photo grows beyond one job')
 }
 const snap=async()=>(await raster())[0]
 const base=await snap()
 await load('bad.png')
 log((await snap()).hash===base.hash&&await p.isVisible('#photoStatus'),'invalid replacement preserves photo')
 await p.click('#rotate');const rotated=await snap()
 log(rotated.h===576,'rotated full frame',rotated)
 for(let i=0;i<3;i++)await p.click('#rotate')
 log((await snap()).hash===base.hash,'rotate 360')
 const drag=async(x,y,u,v)=>{
  await p.locator('#cropSource').scrollIntoViewIfNeeded()
  const b=await p.locator('#cropSource').boundingBox()
  await p.mouse.move(b.x+x*b.width,b.y+y*b.height)
  await p.mouse.down();await p.mouse.move(b.x+u*b.width,b.y+v*b.height,{steps:4});await p.mouse.up()
 }
 await drag(.1,.1,.7,.5)
 const crop=await snap()
 log(crop.hash!==base.hash&&Math.abs(crop.h-171)<3,'draw crop',crop)
 await drag(.4,.3,.6,.6)
 log((await snap()).hash!==crop.hash,'move crop')
 await drag(.9,.8,.82,.92)
 const first=await snap()
 log(first.h>crop.h,'resize corner')
 await p.click('#addRegion')
 const pair=await raster()
 log(pair.length===2&&pair[0].hash===first.hash&&pair[1].hash!==first.hash,'two independent crops',pair)
 const jobs=await print()
 log(jobs.length===2&&jobs.every((job,i)=>job[0]===pair[i].h),'print both crops',jobs)
 await p.click('#regions button:first-child')
 await p.click('#removeRegion')
 log((await snap()).hash===pair[1].hash,'delete selected crop')
 await p.click('#fit')
 await set('light',-100);const dark=await snap();await set('light',100)
 log(dark.ink>(await snap()).ink,'brightness')
 const saved=await snap();await mode(2);await mode(3)
 log((await snap()).hash===saved.hash,'retain edits')
 await p.click('#fit')
 log((await snap()).h===base.h,'restore full photo')
 await p.click('#expand');log(await p.locator('#full img').count()===1,'zoom preview');await p.keyboard.press('Escape')
 const download=p.waitForEvent('download');await p.click('#png');log((await download).suggestedFilename().endsWith('.png'),'PNG export')
})
