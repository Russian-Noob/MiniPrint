require('./common.cjs')('layout',async({p,mode,log})=>{
 const issues={}
 for(let i=1;i<=4;i++){
 await mode(i);if(i===1)await p.click('#labelFormat')
 if(i===3){await p.setInputFiles('#photo',['sample.png','portrait.png']);await p.waitForSelector('#cropTools')}
 if(i===4){await p.selectOption('.moduleRow select:first-of-type >> nth=0','icon');await p.click('#moduleFrame summary')}
 for(const width of [320,345,360,390,480,600,601,768,800,801,820,900,1024,1280]){
 await p.setViewportSize({width,height:800})
 await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
 const result=await p.evaluate(()=>{
 const errors=[]
 const copies=document.querySelector('#copyControls').getBoundingClientRect()
 const print=document.querySelector('#print').getBoundingClientRect()
 if(innerWidth>800&&print.height&&print.top-copies.bottom<8)errors.push('print spacing')
 if(document.documentElement.scrollWidth>innerWidth)errors.push('horizontal overflow')
 for(const el of document.querySelectorAll('button,strong,h2,.row,section,nav,article,output,small,.choices,select,.brand,.deviceLine')){
 const r=el.getBoundingClientRect()
 if(!r.width)continue
 if(el.scrollWidth>el.clientWidth+2||r.right>innerWidth+1||r.left<0)errors.push((el.id||el.className||el.innerText.slice(0,20))+' clip')
 if(el.tagName==='SELECT'){
 const ctx=document.createElement('canvas').getContext('2d'),css=getComputedStyle(el)
 ctx.font=css.font
 const options=el.id==='family'||el.id==='align'?el.options:el.selectedOptions
 const widest=Math.max(...Array.from(options,option=>ctx.measureText(option.textContent).width))
 if(widest+parseFloat(css.paddingLeft)+parseFloat(css.paddingRight)+17>el.clientWidth)errors.push((el.id||el.value)+' label')
 }
 if(el.tagName==='SELECT'&&el.clientWidth<84)errors.push((el.id||el.value)+' narrow')
 }
 return errors})
 for(const k of result)(issues[i+' '+k]??=new Set()).add(width)
 }
 }
 log(!Object.keys(issues).length,'4 editors at 14 widths',Object.entries(issues).map(([k,v])=>[k,...v]))
})
