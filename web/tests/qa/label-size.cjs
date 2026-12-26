require('./common.cjs')('label-size',async({p,mode,log,sim,print,set,raster})=>{
 await sim()
 const toggle=()=>p.click('#labelFormat')
 const check=async mm=>{
  const [c]=await raster()
  const caption='50 × '+mm+' мм'
  log(c.w===384&&c.h===mm*8&&c.ink>0&&await p.textContent('#labelFormat')===caption&&await p.textContent('#measure')===caption,caption,c)
 }
 await check(15)
 await toggle()
 await check(30)
 await set('size',80)
 await p.fill('#first','А')
 await p.fill('#second','Б')
 await p.fill('#third','В')
 const centers=await p.locator('#paper canvas').evaluate(c=>{
  const ctx=c.getContext('2d')
  return [0,80,160].map(y=>{
   const d=ctx.getImageData(0,y,384,80).data
   const rows=[]
   for(let i=0;i<80;i++)if(d.subarray(i*1536,(i+1)*1536).includes(0))rows.push(i)
   return rows[0]>0&&rows.at(-1)<79&&Math.abs(rows[0]+rows.at(-1)-79)<=3
  })
 })
 log(centers.every(Boolean),'Three centered rows',centers)
 await p.click('#save')
 const download=p.waitForEvent('download')
 await p.click('#export')
 const file=await download
 log(file.suggestedFilename()==='MiniPrint.json' &&
  JSON.parse(require('node:fs').readFileSync(await file.path(),'utf8'))[0][0]==='1','Export JSON')
 await mode(2);await mode(1)
 await check(30)
 log((await print())[0][0]===240,'Print 240 rows')
 await toggle()
 await check(15)
 log(await p.inputValue('#size')==='40'&&await p.inputValue('#second')==='Б','Small label retains text')
 log((await print())[0][0]===120,'Print 120 rows')
 await p.reload()
 await p.selectOption('#templates','1')
 await check(30)
 log(await p.inputValue('#size')==='80','Tall template font restored')
 await p.setInputFiles('#json',{name:'old.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([['old',['date','food','20',36,false,-2147483648]]]))})
 await p.selectOption('#templates','old')
 await check(15)
})
