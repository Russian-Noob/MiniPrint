require('./common.cjs')('preview',async({p,mode,log})=>{
 for(let i=1;i<=5;i++){
  await mode(i)
  if(i===2)await p.fill('#note','MiniPrint'.repeat(14))
  if(i===3){
   await p.setInputFiles('#photo','sample.png')
   await p.waitForSelector('#cropTools')
  }
  if(i===4){
   await p.setInputFiles('#file','multi.pdf')
   await p.waitForSelector('#paper canvas')
  }
  if(i===5)await p.fill('.moduleRow input:not([type=range])','MiniPrint')
  for(const width of [320,390,768,820,1280]){
   await p.setViewportSize({width,height:820})
   const ok=await p.evaluate(()=>{
    const rect=s=>document.querySelector(s).getBoundingClientRect()
    const stage=rect('#stage'),paper=rect('#paper'),arrow=rect('.along'),badge=rect('.paperSize')
    return document.documentElement.scrollWidth<=innerWidth&&
     ['.printer','#paper','.paperSize', ...Array.from(document.querySelectorAll('#paper canvas'),(_,i)=>'#paper canvas:nth-child('+(i+1)+')')]
     .every(s=>Math.abs(rect(s).left+rect(s).right-stage.left-stage.right)<2)&&
     arrow.left-paper.right>=18&&arrow.right+8<=stage.right&&badge.top>paper.bottom&&
     Math.abs(arrow.height-paper.height)<2&&Math.abs(rect('.across').width-paper.width)<2
   })
   log(ok,'centred preview '+i+' at '+width)
   if((i===2&&width===1280)||(i===5&&width===320))await p.locator('#stage').screenshot({path:'preview'+width+'.png'})
  }
 }
})
