require('./common.cjs')('jobs',async({p,log,mode,print,sim,set})=>{
 await mode(2);await sim()
 await p.evaluate(()=>{for(let i=0;i<105;i++)document.querySelector('#plus').click()})
 log((await print()).length===99,'copies max 99')
 await p.evaluate(()=>{for(let i=0;i<105;i++)document.querySelector('#minus').click()})
 log((await print()).length===1,'copies min 1')
 await p.click('#plus');await p.click('#plus')
 await p.evaluate(async()=>{
  const {Printer}=await import('./printer.js')
  Printer.prototype.send=async(bytes)=>{window.jobs.push(bytes.length);if(jobs.length===2)throw Error('Связь потеряна')}
  Printer.prototype.stop=async()=>{}
 })
 const jobs=await print()
 log(jobs.length===2&&/1 из 3/.test(await p.innerText('#jobDetail')),'no retry after failure',await p.innerText('#jobDetail'))
 await mode(3);await p.setInputFiles('#photo','sample.png')
 await p.waitForFunction(()=>document.querySelector('canvas').height===256)
 const initial=await p.locator('#paper canvas').evaluate(c=>c.toDataURL())
 await p.click('#rotate')
 await p.click('#rotate')
 await p.click('#rotate')
 await p.click('#rotate')
 log(await p.locator('#paper canvas').evaluate((c,d)=>c.toDataURL()===d,initial),'four rotations identical')
})
