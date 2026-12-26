const {chromium}=require('playwright')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({channel:process.env.MINIPRINT_BROWSER || 'msedge'})
 try{
  const p=await browser.newPage({viewport:{width:390,height:820},hasTouch:true})
  await p.addInitScript(()=>Object.defineProperty(navigator,'bluetooth',{value:{requestDevice:async()=>({id:'sim'})}}))
  await p.goto(process.argv[2]||'http://127.0.0.1:8788/')
  await p.waitForFunction(()=>navigator.serviceWorker.controller&&document.querySelector('#printSlot.floating'),null,{timeout:90000})
  const atBottom=async floating=>{
   await p.waitForFunction(f=>document.querySelector('#printSlot').classList.contains('floating')===f,floating,{timeout:4000})
   await p.evaluate(()=>Promise.all(document.querySelector('#printBar').getAnimations().map(a=>a.finished)))
   const result=await p.evaluate(()=>{
    const rect=id=>document.getElementById(id).getBoundingClientRect()
    return {
     bottom:Math.round(innerHeight-rect('printBar').bottom),
     offset:rect('printBar').top-rect('printSlot').top,
     fits:document.documentElement.scrollWidth===innerWidth&&['minus','plus','copies','print'].every(id=>{
      const b=rect(id)
      return b.left>=0&&b.right<=innerWidth&&b.top>0&&b.bottom<=innerHeight
     })
    }
   })
   assert.ok(result.fits,JSON.stringify(result))
   assert.equal(floating?result.bottom:result.offset,0)
  }
  for(const width of [320,390,768,800]){
   await p.setViewportSize({width,height:820})
   await atBottom(true)
   await p.tap('#plus')
   assert.equal(await p.innerText('#copies'),'2')
   await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))
   await atBottom(false)
   await p.tap('#minus')
   assert.equal(await p.innerText('#copies'),'1')
   await p.evaluate(()=>scrollTo(0,0))
   await atBottom(true)
  }
  await p.click('nav button:nth-child(2)')
  await p.fill('#note','')
  await p.tap('#print')
  const above=async id=>p.waitForFunction(id=>{
   const warning=document.getElementById(id).getBoundingClientRect()
   const button=document.querySelector('#print').getBoundingClientRect()
   return warning.height>0&&warning.top>=0&&warning.bottom<=button.top&&button.top-warning.bottom<50
  },id,{timeout:4000})
  await above('message')
  await p.fill('#note','A')
  await p.fill('#note',Array(32).fill('A').join('\n'))
  await above('partsInfo')
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))
  await atBottom(false)
  await above('partsInfo')
  await p.setViewportSize({width:1100,height:820})
  assert.equal(await p.locator('#printBar').evaluate(e=>getComputedStyle(e).display),'contents')
  // The media-query change handler runs after the viewport resize.
  await p.waitForSelector('#preview > #copyControls',{timeout:4000})
  await p.locator('#print').scrollIntoViewIfNeeded()
  await above('partsInfo')
  console.log('PASS mobile print bar and desktop layout')
 }finally{await browser.close()}
})()
