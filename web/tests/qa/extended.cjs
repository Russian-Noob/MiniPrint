require('./common.cjs')('extended',async({p,log,mode,sim,print,raster})=>{
 await mode(2)
 await sim()
 await p.fill('#lengthMm','1000')
 await p.focus('#note');await p.keyboard.press('Control+a');await p.keyboard.insertText('Тест\n'.repeat(180))
 const [page]=await raster()
 const jobs=await print()
 log(page.w===384&&page.h===8000&&page.ink>0&&jobs.length===8&&jobs.every(j=>j[2])&&
     jobs.reduce((n,j)=>n+j[0],0)===8000,'one metre',jobs)
 log(await p.locator('#cuts span').count()===7,'seven guides')
 await p.fill('#lengthMm','1001')
 log(await p.inputValue('#lengthMm')==='1000','clamp')
 await p.focus('#note');await p.keyboard.press('Control+a');await p.keyboard.insertText('a\n'.repeat(200))
 log(!(await print()).length,'overflow not printed')
 await mode(1)
 await p.fill('#second','Ш'.repeat(96))
 log((await p.inputValue('#second')).length<96&&+await p.innerText('#points')>=16&&
     (await raster())[0].h===120,'label minimum')
 await p.evaluate(()=>localStorage.templates='{')
 await p.reload()
 await p.waitForSelector('#paper canvas')
 log(await p.isVisible('#storageWarning')&&await p.evaluate(()=>!!document.querySelector('#print').onclick),'corrupt storage')
 await p.addInitScript(()=>Object.defineProperty(window,'localStorage',{value:new Proxy({},{
  set(){throw new DOMException('quota','QuotaExceededError')}
 })}))
 await p.reload()
 await p.click('#save')
 log(await p.isVisible('#storageWarning')&&await p.locator('#templates option').count()===2,'quota fallback')
 await p.setInputFiles('#json',{name:'test.json',mimeType:'application/json',
  buffer:Buffer.from(JSON.stringify([['x'.repeat(97),['a','b','c',40,false,0]]]))})
 await p.waitForFunction(()=>document.querySelector('#message').textContent.includes('импортировать'))
 log(await p.locator('#templates option').count()===2,'reject invalid name')
})
