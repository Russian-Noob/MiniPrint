require('./common.cjs')('photo',async({p,log,mode,raster,set,sim,print})=>{
 await mode(3);await sim()
 log(!(await print()).length,'no photo')
 const load=async file=>{
  await p.evaluate(()=>{window.changed=0;new MutationObserver((m,o)=>{if(++window.changed===2)o.disconnect()}).observe(document.querySelector('#paper'),{childList:true})})
  await p.setInputFiles('#photo',file)
  await p.waitForFunction(()=>window.changed===2)
 }
 for(const file of ['sample.jpg','sample.webp','sample.bmp','sample.gif','alpha.png','large.png','tiny.png','portrait.png','exif.jpg','wide.png','tall.png','white.png','bad.png','sample.png']){
  await load(file)
  const [c]=await raster(),jobs=await print()
  log(file==='bad.png'||file==='white.png'?!jobs.length:
   jobs.length===Math.ceil(c.h/1024)&&c.ink&&c.w===384&&jobs.reduce((sum,j)=>sum+j[0],0)===c.h,file,c)
  if(file==='tall.png')log(c.h>1024,'tall photo grows beyond one job')
 }
 const snap=async()=>(await raster())[0]
 const base=await snap()
 await p.click('#rotate');const rotated=await snap()
 log(rotated.h===576,'rotated full frame',rotated)
 for(let i=0;i<3;i++)await p.click('#rotate')
 log((await snap()).hash===base.hash,'rotate 360')
 await set('zoom',400);const zoom=await snap();log(zoom.hash!==base.hash,'zoom')
 await p.locator('#paper').scrollIntoViewIfNeeded();const box=await p.locator('#paper').boundingBox()
 await p.mouse.move(box.x+50,box.y+55);await p.mouse.down();await p.mouse.move(box.x+130,box.y+90);await p.mouse.up()
 log((await snap()).hash!==zoom.hash,'drag',box)
 await set('zoom',100);await set('light',-100);const dark=await snap();await set('light',100)
 log(dark.ink>(await snap()).ink,'brightness')
 for(const h of [10,128]){await set('crop',h);log((await snap()).h===8*h,'crop '+h)}
 const saved=await snap();await mode(2);await mode(3)
 log((await snap()).hash===saved.hash,'retain edits')
 await p.click('#fit')
 log((await snap()).h===base.h,'restore full photo')
 await p.click('#expand');log(await p.locator('#full img').count()===1,'zoom preview');await p.keyboard.press('Escape')
 const download=p.waitForEvent('download');await p.click('#png');log((await download).suggestedFilename().endsWith('.png'),'PNG export')
})
