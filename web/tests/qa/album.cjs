require('./common.cjs')('album',async({p,mode,log,raster,sim,print,set})=>{
 await sim()
 async function density(name){
  const c=p.locator('#paper canvas').first()
  await set('density',100)
  const before=await c.screenshot(),bits=await raster()
  await set('density',50)
  const after=await c.screenshot()
  const changed=!before.equals(after)
  await p.click('#expand')
  const filter=await p.locator('#full img').first().evaluate(i=>getComputedStyle(i).filter)
  await p.keyboard.press('Escape')
  const jobs=await print()
  log(changed&&filter!=='none'&&JSON.stringify(await raster())===JSON.stringify(bits)&&
   jobs.length>0&&jobs.every(j=>j[1]===50),name+' density',[changed,filter,jobs.length])
  await set('density',100)
 }
 await density('label')
 await mode(2);await density('text')
 await mode(3)
 const files=['sample.png','portrait.png','sample.jpg','sample.webp','sample.bmp']
 async function load(id,files){
  await p.setInputFiles(id,files)
  await p.waitForFunction(()=>!document.querySelector('#photo').disabled)
 }
 await load('#photo',files)
 const initial=await raster()
 log(initial.length===5&&initial[0].h===256&&initial[1].h===576&&await p.isDisabled('#appendPhoto'),'five photos')
 await density('photo')
 await p.click('#addRegion')
 await set('light',-20)
 await p.click('#gallery button:nth-child(2)')
 log(await p.inputValue('#light')==='0','independent brightness')
 await p.click('#rotate')
 await p.click('#gallery button:first-child')
 const edited=await raster()
 log(edited.length===6&&edited[2].h===256&&edited[3].hash===initial[2].hash&&await p.inputValue('#light')==='-20','independent regions and rotation')
 const gallery=p.locator('#gallery button')
 await p.locator('#gallery').scrollIntoViewIfNeeded()
 const center=async i=>{
  const b=await gallery.nth(i).boundingBox()
  return {x:b.x+b.width/2,y:b.y+b.height/2}
 }
 const a=await center(0),b=await center(2),c=await center(1)
 await p.mouse.move(a.x,a.y);await p.mouse.down()
 const settle=()=>p.evaluate(()=>Promise.all(document.querySelector('#gallery').getAnimations({subtree:true}).map(a=>a.finished)))
 await p.mouse.move(b.x-6,b.y,{steps:8})
 log(await gallery.evaluateAll(nodes=>nodes[0].classList.contains('moving')&&
  nodes.slice(1,3).every(n=>n.style.transform&&parseFloat(getComputedStyle(n).transitionDuration)>0)&&
  !nodes[3].style.transform),'lift and slide neighbours')
 await p.mouse.up()
 log(await gallery.nth(2).evaluate(n=>n.getAnimations().length>0),'animated drop')
 await settle()
 const order=async indexes=>JSON.stringify(await raster())===JSON.stringify(indexes.map(i=>edited[i]))
 log(await order([2,3,0,1,4,5]),'mouse reorders complete photo')
 await p.emulateMedia({reducedMotion:'reduce'})
 const session=await p.context().newCDPSession(p)
 for(const [type,touchPoints] of [['touchStart',[b]],['touchMove',[c]],['touchEnd',[]]])
  await session.send('Input.dispatchTouchEvent',{type,touchPoints})
 await p.waitForFunction(()=>document.querySelector('#gallery button:nth-child(2)').getAttribute('aria-pressed')==='true')
 log(await order([2,0,1,3,4,5])&&await p.inputValue('#light')==='-20','touch retains crop and brightness')
 log(await gallery.evaluateAll(nodes=>nodes.every(n=>!n.getAnimations().length)),'reduced motion')
 await p.emulateMedia({reducedMotion:'no-preference'})
 await gallery.nth(1).press('Alt+ArrowRight')
 await settle()
 await p.mouse.move(a.x,a.y);await p.mouse.down()
 await p.mouse.move(b.x,b.y,{steps:5});await p.keyboard.press('Escape');await p.mouse.up()
 await settle()
 log(await order([2,3,0,1,4,5])&&!await p.locator('#gallery.sorting').count(),'cancel drag')
 log(await order([2,3,0,1,4,5]),'keyboard reorder')
 const reordered=await raster()
 await p.evaluate(async()=>{
  const {Printer,raster}=await import('./printer.js')
  const expected=Array.from(document.querySelectorAll('#paper canvas'),raster)
  const send=Printer.prototype.send
  let index=0
  window.ordered=true
  Printer.prototype.send=function(bytes,...args){
   const page=expected[index++%expected.length]
   window.ordered&&=bytes.length===page.length&&bytes.every((b,i)=>b===page[i])
   return send.call(this,bytes,...args)
  }
 })
 await p.click('#plus')
 const jobs=await print()
 log(jobs.length===12&&await p.evaluate(()=>window.ordered)&&jobs.every((job,i)=>job[0]===reordered[i%6].h),'two copies in order',jobs)
 await p.click('#minus')
 await load('#photo',[...files,'sample.png'])
 log((await raster()).length===6&&await p.isVisible('#photoStatus'),'six rejected without loss')
 await p.click('#deletePhoto')
 log((await raster()).length===4,'remove photo and regions')
 await load('#morePhotos','bad.png')
 log((await raster()).length===4&&await p.isVisible('#photoStatus'),'invalid append')
 await load('#morePhotos','sample.png')
 log((await raster()).length===5&&await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'append and layout')
})
