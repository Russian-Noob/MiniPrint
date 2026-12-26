require('./common.cjs')('preview',async({p,mode,log})=>{
 for(let i=1;i<=4;i++){
  await mode(i)
  if(i===2)await p.fill('#note','MiniPrint'.repeat(14))
  if(i===3){
   await p.setInputFiles('#photo','sample.png')
   await p.waitForSelector('#cropTools')
  }
  if(i===4)await p.fill('.moduleRow input:not([type=range])','MiniPrint')
  for(const width of [320,390,768,820,1280]){
   await p.setViewportSize({width,height:820})
   await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
   const result=await p.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    const stage=rect('#stage'),paper=rect('#paper'),arrow=rect('.along'),badge=rect('.paperSize')
    const ok=document.documentElement.scrollWidth<=innerWidth&&
     ['.printer','#paper','.paperSize', ...Array.from(document.querySelectorAll('#paper canvas'),(_,i)=>'#paper canvas:nth-child('+(i+1)+')')]
     .every(s=>Math.abs(rect(s).left+rect(s).right-stage.left-stage.right)<2)&&
     arrow.width===1&&rect('.across').height===arrow.width&&
     arrow.left-paper.right>=18&&arrow.right+8<=stage.right&&badge.top>paper.bottom&&
     Math.abs(arrow.height-paper.height)<2&&Math.abs(rect('.across').width-paper.width)<2
    return {ok,stage,paper,arrow,badge,across:rect('.across'),printer:rect('.printer'),
      canvas:rect('#paper canvas'),scrollWidth:document.documentElement.scrollWidth}
   })
   log(result.ok,'centred preview '+i+' at '+width,result.ok?'':result)
   if((i===2&&width===1280)||(i===4&&width===320))await p.locator('#stage').screenshot({path:'preview'+width+'.png'})
  }
 }
})
