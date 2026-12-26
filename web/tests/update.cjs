// Exercise real worker upgrades against successive releases on loopback.
const {chromium}=require('playwright')
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const root=path.resolve(__dirname,'../../build/public-site')
let release=1
const server=http.createServer((req,res)=>{
 const file=path.basename(new URL(req.url,'http://localhost').pathname)||'index.html'
 const target=path.join(root,file)
 if(!fs.existsSync(target)||!fs.statSync(target).isFile()){res.writeHead(404);res.end();return}
 const type={js:'application/javascript',css:'text/css',html:'text/html',svg:'image/svg+xml',png:'image/png'}
 res.setHeader('Content-Type',type[file.split('.').pop()]||'application/json')
 res.setHeader('Cache-Control','max-age=3600')
 let data=fs.readFileSync(target)
 if(['index.html','sw.js'].includes(file))data=data.toString().replace(/miniprint-site-[a-f0-9]+/g,'miniprint-site-'+release)
 res.end(data)
})
;(async()=>{
 const b=await chromium.launch({channel:process.env.MINIPRINT_BROWSER || 'msedge'})
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const p=await b.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(15000)
  await p.goto('http://127.0.0.1:'+server.address().port+'/?test')
  await p.waitForFunction(()=>navigator.serviceWorker.controller)
  const version=n=>p.waitForFunction(n=>document.documentElement.dataset.version==='miniprint-site-'+n&&document.querySelector('#paper canvas'),n)
  const upgrade=async()=>{
   release++
   await p.evaluate(()=>window.dispatchEvent(new Event('online')))
  }
  await version(1)
  await upgrade()
  await version(2)
  await p.fill('#second','Сохранить текст')
  await upgrade()
  await p.waitForSelector('#updateNotice')
  assert.equal(await p.inputValue('#second'),'Сохранить текст')
  await p.click('#applyUpdate')
  await version(3)
  await p.context().setOffline(true)
  await p.reload()
  await version(3)
  assert.deepEqual(errors,[])
  console.log('PASS automatic upgrade, protected edits, manual upgrade and offline reload')
 }finally{server.close();await b.close()}
})()
