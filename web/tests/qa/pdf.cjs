require('./common.cjs')('pdf',async({p,log,mode,raster,sim,print})=>{
 await mode(4);await sim()
 log(!(await print()).length,'empty')
 for(const [file,n] of Object.entries({'one.pdf':1,'multi.pdf':3,'long.pdf':1,'forty.pdf':40,'over.pdf':0,'thin.pdf':0,'bad.pdf':0,'bad.txt':0,'big.pdf':0,'lock.pdf':0,'blank.pdf':1,'one.pdf ':1})){
  await p.setInputFiles('#file',file.trim())
  await p.waitForFunction(()=>!document.querySelector('#file').disabled,null,{timeout:600000})
  const cs=await raster(),jobs=await print()
  log(cs.length===n&&cs.every(c=>c.w===384)&&jobs.reduce((a,j)=>a+j[0],0)===(file==='blank.pdf'?0:cs.reduce((a,c)=>a+c.h,0))&&jobs.every(j=>j[0]<=1024),file,[cs.length,jobs.length,cs[0]])
  if(n>1)log(new Set(cs.map(c=>c.hash)).size===n&&cs.every(c=>c.ink),'distinct '+file)
  if(file==='one.pdf'){
   await p.uncheck('#trim')
   const [original]=await raster()
   log(original.h===544&&original.ink<cs[0].ink,'fit content vs full page')
   await p.check('#trim')
  }
  if(!n)log(!jobs.length&&!!(await p.innerText('#result')),'reject '+file)
  if(file==='blank.pdf')log(!jobs.length,'blank page guard')
  if(file==='multi.pdf'){
   await mode(2);await mode(4)
   log((await raster()).length===3,'keep pages')
   await p.click('#expand');log(await p.locator('#full img').count()===3,'expand all')
   await p.keyboard.press('Escape')
   const download=p.waitForEvent('download');await p.click('#png')
   log((await download).suggestedFilename()==='MiniPrint-1.png','page export')
  }
 }
})
