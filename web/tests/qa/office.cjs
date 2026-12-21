require('./common.cjs')('office',async({p,log,mode,raster,sim,print})=>{
 await mode(4)
 await sim()
 const done=()=>p.waitForFunction(()=>!document.querySelector('#file').disabled,null,{timeout:620000})
 for(const name of ['bad.docx','bad.xlsx']){
  await p.setInputFiles('#file',name)
  await done()
  log(!(await print()).length,'reject '+name)
 }
 await p.setInputFiles('#file','excel.xlsx')
 await p.getByText('Отменить загрузку',{exact:true}).click()
 await done()
 log((await p.innerText('#result')).includes('отменена'),'cancel')
 for(const name of ['one.pdf','word.docx','excel.xlsx','word.docx']){
  await p.setInputFiles('#file',name)
  await done()
  const pages=await raster()
  const count=name==='one.pdf'?1:2
  log(pages.length===count&&pages.every(c=>c.ink)&&new Set(pages.map(c=>c.hash)).size===count&&
      (await print()).length===count,name,[await p.innerText('#result'),pages.map(c=>c.ink)])
 }
 if(new URL(p.url()).port!=='8765'){
  await p.context().setOffline(true)
  await p.reload()
  await mode(4)
  await p.setInputFiles('#file','word.docx')
  await done()
  const pages=await raster()
  log(pages.length===2&&pages.every(c=>c.ink),'offline Word after reload',await p.innerText('#result'))
 }
})
