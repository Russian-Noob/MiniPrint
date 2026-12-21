require('./common.cjs')('text',async({p,log,mode,raster,set,sim,print})=>{
 await mode(2);await sim()
 const fill=s=>p.fill('#note',s)
 for(let n=16;n<=96;n++){
  await fill('');await set('size',n)
  const input='Я'.repeat(Math.round(4992/n)+5)
  await fill(input)
  const h=await p.locator('#paper canvas').evaluate(c=>c.height)
  log(await p.inputValue('#note')===input&&h>120&&h<=8000&&
   (await p.innerText('#count')).endsWith('/ 1 000 мм'),'auto height '+n,h)
 }
 for(const s of ['','   ','\n\t','\u200b','Я','😀','Лосось 20','HELLO 123','中文测试','مرحبا','е\u0301','1\n\n2','Д'.repeat(52),'1\n'.repeat(26)]){
  await fill(s)
  const [c]=await raster(),jobs=await print()
  log(c.ink?jobs.reduce((a,j)=>a+j[0],0)===c.h:jobs.length===0,'text '+s.slice(0,8).replace(/\s/g,'_'),[c.ink,c.h,jobs.length])
 }
 await fill('Ab12');await set('size',36)
 for(const family of ['Arial','Georgia','monospace']){
  await p.selectOption('#family',family)
  for(const a of ['left','center','right']){
   await p.selectOption('#align',a)
   const [c]=await raster()
   await p.click('#bold')
   const [d]=await raster()
   log(d.ink>c.ink&&(a==='left'?c.min<18:a==='right'?c.max>366:Math.abs(c.min+c.max-384)<10),family+' '+a,[c.min,c.max])
   await p.click('#bold')
  }
 }
 await fill('Тест');await p.click('#plus');await set('density',50)
 const jobs=await print()
 log(jobs.length===2&&jobs.every(j=>j[1]===50&&j[2]),'copies density')
 await p.click('#minus')
 await mode(1);await mode(2);log((await p.inputValue('#note'))==='Тест','retain text')
 await fill('');await set('size',16);await fill('A\n'.repeat(156))
 const [c]=await raster()
 log(c.h>1024&&(await print()).length===Math.ceil(c.h/1024),'multiline split',c)
 await mode(1);await p.fill('#first','');await p.fill('#second','');await p.fill('#third','')
 log(!(await print()).length,'empty label')
 await p.fill('#second','Длинное название продукта')
 const bottom=()=>p.locator('#paper canvas').evaluate(c=>c.getContext('2d').getImageData(0,80,384,40).data.some(x=>x===0))
 log(await bottom(),'wrap label')
 await p.fill('#third','20')
 log(await bottom()&&(await raster())[0].h===120,'label fixed height')
})
