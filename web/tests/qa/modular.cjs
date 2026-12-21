require('./common.cjs')('modular',async({p,log,mode,sim,print,raster,set})=>{
 await mode(5);await sim()
 const rows=p.locator('.moduleRow')
 const row=i=>rows.nth(i)
 const type=(i,t)=>row(i).locator('select').first().selectOption(t)
 const add=()=>p.click('#addModule')
 log(await p.innerText('#moduleCount')==='1 / 32'&&await rows.count()===1&&await row(0).locator('button').nth(2).isDisabled()&&!(await print()).length,'one empty row')
 await row(0).locator('input:not([type=range])').fill('Лосось')
 await set('moduleScale0',68)
 await row(0).locator('.moduleFormat select').selectOption('left')
 const left=(await raster())[0]
 await row(0).locator('.moduleFormat button').click()
 const heavy=(await raster())[0]
 log(left.h===68&&left.min<15&&heavy.ink>left.ink,'large bold left')
 await set('moduleScale0',36)
 await add();await type(1,'date')
 await row(1).locator('input:not([type=range])').fill('2')
 const auto=(await raster())[0]
 await row(1).locator('select').nth(1).selectOption('fixed')
 await row(1).locator('input:not([type=range])').fill('2026-08-18')
 log(auto.h===80&&auto.hash!==(await raster())[0].hash,'auto and fixed date')
 await row(1).locator('.moduleFormat select').selectOption('right')
 await set('moduleScale1',96)
 log(await row(1).locator('.fitNote').isVisible(),'date shrink notice')
 await set('moduleScale1',24)
 log((await raster())[0].max>368&&await p.inputValue('#moduleScale0')==='36'&&
  await row(1).locator('.moduleFormat button').getAttribute('aria-pressed')==='false','independent date formatting')
 await add();await type(2,'photo')
 log(!(await print()).length,'missing photo')
 await row(2).locator('input:not([type=range])').setInputFiles('sample.png')
 await p.waitForSelector('.moduleRow img:visible')
 await set('moduleScale2',50)
 log((await raster())[0].h===208,'half size photo')
 await add();await type(3,'qr')
 const url='https://example.org/print?item=123'
 await row(3).locator('textarea').fill(url)
 await add();await type(4,'qr')
 await row(4).locator('textarea').fill('Привет, мир! 🐟')
 const normal=(await raster())[0]
 await set('moduleScale3',3)
 log((await raster())[0].h<normal.h&&await p.inputValue('#moduleScale4')==='6','independent QR size')
 for(const w of [320,390,800,1024,1280]){
  await p.setViewportSize({width:w,height:820})
  log(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'layout '+w)
 }
 await p.locator('#modular').screenshot({path:'modular.png'})
 const orig=(await raster())[0]
 await p.click('#modSave')
 await row(0).locator('button').nth(1).click()
 log((await raster())[0].hash!==orig.hash,'reorder')
 await row(0).locator('button').nth(2).click()
 log(await rows.count()===4,'remove')
 await p.selectOption('#modSaved','')
 await p.selectOption('#modSaved','1')
 log((await raster())[0].hash===orig.hash,'restore mixed template')
 const download=p.waitForEvent('download');await p.click('#modExport')
 const file=await (await download).path()
 await p.click('#modDelete')
 await p.setInputFiles('#modJson',file)
 await p.waitForFunction(()=>document.querySelector('#modSaved').options.length===2)
 await p.selectOption('#modSaved','1')
 log((await raster())[0].hash===orig.hash,'import export')
 await row(4).locator('textarea').fill('Я'.repeat(257))
 log(!(await print()).length,'oversize QR blocked')
 await row(4).locator('textarea').fill('Привет, мир! 🐟')
 await p.evaluate(async()=>{
  const {Printer}=await import('./printer.js')
  const send=Printer.prototype.send
  window.parts=[]
  Printer.prototype.send=function(bytes,...rest){
   parts.push(Array.from(bytes))
   return send.call(this,bytes,...rest)
  }
  for(let n=5;n<32;n++)document.querySelector('#addModule').click()
 })
 await row(31).locator('input:not([type=range])').fill('Конец')
 const jobs=await print()
 log(await p.innerText('#moduleCount')==='32 / 32'&&await rows.count()===32&&await p.isDisabled('#addModule')&&jobs.length>1&&jobs.every(j=>j[0]<=1024)&&
     jobs.reduce((n,j)=>n+j[0],0)===(await raster())[0].h,'32 rows and print',jobs)
 const parts=await p.evaluate(()=>window.parts)
 parts.forEach((v,i)=>require('fs').writeFileSync('module-part-'+i+'.bin',Buffer.from(v)))
 await p.context().setOffline(true);await p.reload();await mode(5)
 await p.setInputFiles('#modJson',{name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(
  [['old',{size:27,bold:true,rows:[{type:'text',text:'Old',photo:'',qr:'',days:0,fixed:''}]}]]))})
 await p.selectOption('#modSaved','old')
 log(await p.inputValue('#moduleScale0')==='27'&&await row(0).locator('.moduleFormat button').getAttribute('aria-pressed')==='true','legacy template')
 await type(0,'qr');await row(0).locator('textarea').fill(url)
 log((await raster())[0].ink>0,'offline QR')
})
