import {Printer,raster} from './printer.js'
const $=id=>document.getElementById(id)
document.querySelectorAll('i').forEach(i=>i.outerHTML='<svg><use href="icons.svg#'+i.textContent+'"/></svg>')
const msg=t=>$('message').textContent=t
let mode=0, offset=0, sizes=[40,36], bold=[false,false], pages=[], photo, angle=0, dx=0, dy=0, valid=false, copies=1, busy=false
const fields=['first','second','third'].map($)
function date(n){
 const d=new Date()
 d.setDate(d.getDate()+n)
 return d.toLocaleDateString('ru-RU')
}
function canvas(h){
 const c=document.createElement('canvas')
 c.width=384;c.height=h
 const g=c.getContext('2d',{willReadFrequently:true})
 g.fillStyle='white';g.fillRect(0,0,384,h);g.fillStyle='black'
 return g
}
function mono(g,dither=false,brightness=0){
 const a=g.getImageData(0,0,384,g.canvas.height), b=a.data
 const v=new Float32Array(b.length/4)
 for(let i=0;i<v.length;i++)v[i]=.299*b[i*4]+.587*b[i*4+1]+.114*b[i*4+2]+brightness
 let ink=false
 for(let i=0;i<v.length;i++){
  const p=v[i]<128?0:255
  if(!p)ink=true
  b[i*4]=b[i*4+1]=b[i*4+2]=p
  if(dither){
   const e=(Math.min(255,Math.max(0,v[i]))-p)/16
   if(i%384!==383){v[i+1]+=7*e;v[i+385]+=e}
   if(i%384)v[i+383]+=3*e
   v[i+384]+=5*e
  }
 }
 g.putImageData(a,0,0)
 g.canvas.hasInk=ink
 return g.canvas
}
function wrap(g,s){
 const lines=[]
 for(const para of s.split('\n')){
  let rest=Array.from(para)
  while(rest.length && g.measureText(rest.join('')).width>368){
   let n=1
   while(n<rest.length && g.measureText(rest.slice(0,n+1).join('')).width<=368)n++
   const space=rest.lastIndexOf(' ',n)
   lines.push(rest.splice(0,space>0?space+1:n).join('').trimEnd())
  }
  lines.push(rest.join(''))
 }
 return lines
}
function label(){
 const g=canvas(120)
 if(offset!==null)$('first').value=date(offset)
 const rows=fields.map(f=>f.value.trim())
 if(!rows.some(Boolean))valid=false
 const font=n=>(bold[0]?'bold ':'')+n+'px Arial'
 let n=sizes[0]
 g.font=font(n)
 if(!rows[2] && g.measureText(rows[1]).width>368){
  const chars=Array.from(rows[1])
  let best=Infinity
  for(let i=1;i<chars.length;i++){
   const a=chars.slice(0,i).join('').trim(),b=chars.slice(i).join('').trim()
   const width=Math.max(g.measureText(a).width,g.measureText(b).width)
   const score=width+(chars[i]===' '||chars[i-1]===' '?0:120)
   if(score<best){best=score;rows[1]=a;rows[2]=b}
  }
 }
 for(;n>1;n--){
  g.font=font(n)
  if(rows.every(s=>g.measureText(s).width<=368))break
 }
 g.font=font(n)
 g.textAlign='center'
 rows.forEach((s,i)=>{
  const m=g.measureText(s)
  g.fillText(s,192,20+40*i+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,368)
 })
 return mono(g)
}
const textLimit=size=>Math.round(4992/size)
const note=$('note')
const lengthOf=s=>Array.from(s).length
note.addEventListener('beforeinput',e=>{
 if(e.inputType.startsWith('insert')&&note.selectionStart===note.selectionEnd&&
    lengthOf(note.value)>=textLimit(sizes[1])&&!e.isComposing)e.preventDefault()
})
note.addEventListener('input',()=>{
 // Remove only excess inserted characters, preserving text after the caret.
 const end=note.selectionEnd
 const suffix=note.value.slice(end)
 const room=Math.max(0,textLimit(sizes[1])-lengthOf(suffix))
 const prefix=Array.from(note.value.slice(0,end))
 if(prefix.length>room)note.setRangeText('',prefix.slice(0,room).join('').length,end,'end')
})
function text(){
 const n=sizes[1], max=textLimit(n), s=note.value,len=lengthOf(s)
 $('count').textContent=len+' / '+max
 if(len>max){valid=false;msg('Уменьшите шрифт или удалите лишние символы.');return canvas(120).canvas}
 if(!s.trim())valid=false
 const font=(bold[1]?'bold ':'')+n+'px '+$('family').value
 const tmp=canvas(1);tmp.font=font
 const lines=wrap(tmp,s),step=Math.ceil(n*1.22),g=canvas(lines.length*step+16)
 g.font=font;g.textAlign=$('align').value;g.textBaseline='middle'
 lines.forEach((s,i)=>g.fillText(s,({center:192,left:8,right:376})[g.textAlign],8+step*(i+.5),368))
 return mono(g)
}
function picture(){
 if(!photo){valid=false;return canvas(120).canvas}
 const [w,t]=angle%2?[photo.height,photo.width]:[photo.width,photo.height]
 const h=autoFrame?Math.min(8192,Math.ceil(384*t/w)):+$('crop').value*8
 const g=canvas(h)
 const fit=autoFrame?Math.min:Math.max
 const k=fit(384/w,h/t)*$('zoom').value/100
 const bound=(x,m)=>m<=0?0:Math.min(m,Math.max(-m,x))
 dx=bound(dx,(w*k-384)/2);dy=bound(dy,(t*k-h)/2)
 g.translate(192+dx,h/2+dy);g.rotate(angle*Math.PI/2);g.scale(k,k)
 g.drawImage(photo,-photo.width/2,-photo.height/2)
 return mono(g,true,+$('light').value)
}
function render(){
 valid=true
 if(!busy){
  if(!$('job').hidden)feedback=''
  msg('');$('job').hidden=true
 }
 $('points').textContent=sizes[mode]
 $('power').textContent=$('density').value
 const p=$('paper')
 if(mode===3&&!pages.length)valid=false
 p.replaceChildren(...(mode===3?pages:[ [label,text,picture][mode]() ]))
 if(valid&&!Array.from(p.children).some(c=>c.hasInk)){
  valid=false
  if(!busy)msg('На ленте нет чёрных точек. Проверьте содержимое.')
 }
 p.style.touchAction=mode===2?'none':'auto'
 const rows=Array.from(p.children).reduce((sum,c)=>sum+c.height,0)
 const length=(rows/8).toLocaleString('ru-RU',{maximumFractionDigits:1})
 $('measure').textContent=mode===0?'50 × 15 мм':
  !valid?'Нет данных для печати':(mode===3?pages.length+' стр. · ':'')+'384 × '+rows+' точек · ≈ '+length+' мм'
 if(!busy)hint()
}
function select(i){
 mode=i
 document.querySelectorAll('nav button').forEach((b,j)=>{
  b.classList.toggle('active',i===j)
  b.setAttribute('aria-pressed',String(i===j))
 })
 document.querySelectorAll('article').forEach((a,j)=>a.hidden=i!==j)
 $('transfer').hidden=i!==0;$('font').hidden=i>1
 $('size').max=i?96:40;$('size').value=sizes[i]||40
 $('bold').setAttribute('aria-pressed',!!bold[i])
 render()
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>select(i))
fields.forEach(f=>f.maxLength=96)
$('first').oninput=()=>offset=null
$('size').oninput=e=>{
 let size=+e.target.value
 if(mode===1){
  const len=lengthOf(note.value)
  while(size>+e.target.min&&textLimit(size)<len)size--
  if(size!==+e.target.value){
   e.target.value=size
   e.stopPropagation()
   sizes[1]=size
   render()
   msg('Чтобы увеличить шрифт, сократите текст.')
   return
  }
 }
 sizes[mode]=size
}
$('bold').onclick=()=>{bold[mode]=!bold[mode];select(mode)}
$('editor').oninput=e=>{if(e.target.type!=='file')render()}
$('density').oninput=render
$('calendar').onclick=()=>{
 $('days').value=offset??0
 $('date').value=date(offset??0).split('.').reverse().join('-')
 $('dates').showModal()
}
$('fixed').onclick=()=>{
 if(!$('date').value)return
 offset=null;$('first').value=$('date').value.split('-').reverse().join('.')
 $('dates').close();render()
}
$('today').onclick=()=>{
 if(!$('days').checkValidity())return
 offset=+$('days').value;$('dates').close();render()
}
const templates=new Map(JSON.parse(localStorage.templates||'[]'))
function refresh(){
 localStorage.templates=JSON.stringify([...templates])
 $('templates').replaceChildren(new Option('Мои шаблоны',''),...[...templates.keys()].map(k=>new Option(k,k)))
}
$('save').onclick=()=>{
 const name=prompt('Название шаблона',$('templates').value)?.trim()
 if(!name||templates.has(name)&&!confirm('Заменить шаблон?'))return
 templates.set(name,[...fields.map(f=>f.value),sizes[0],bold[0],offset??-2147483648])
 refresh();$('templates').value=name
}
$('templates').onchange=e=>{
 const a=templates.get(e.target.value)
 if(!a)return
 fields.forEach((f,i)=>f.value=a[i])
 sizes[0]=a[3];bold[0]=a[4];offset=a[5]===-2147483648?null:a[5]
 select(0)
}
$('del').onclick=()=>{if($('templates').value&&confirm('Удалить шаблон?')){templates.delete($('templates').value);refresh()}}
$('export').onclick=()=>{
 if(!templates.size)return msg('Сначала сохраните шаблон.')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify([...templates])],{type:'application/json'}))
 a.download='MiniPrint.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
$('load').onclick=()=>$('json').click()
$('json').onchange=async e=>{
 try{
  const file=e.target.files[0]
  if(file.size>1000000)throw Error()
  const data=JSON.parse(await file.text())
  if(!Array.isArray(data)||!data.length)throw Error()
  for(const [k,a] of data){
   if(typeof k!=='string'||!k.trim()||!Array.isArray(a)||a.length!==6||
    !a.slice(0,3).every(s=>typeof s==='string'&&s.length<=96)||
    !Number.isInteger(a[3])||a[3]<16||a[3]>40||typeof a[4]!=='boolean'||
    !Number.isInteger(a[5])||Math.abs(a[5])>3650&&a[5]!==-2147483648)throw Error()
  }
  if(data.some(([k])=>templates.has(k))&&!confirm('Заменить совпадающие шаблоны?'))return
  data.forEach(([k,a])=>templates.set(k,a));refresh();msg('Шаблоны загружены')
 }catch{msg('Не удалось импортировать шаблоны.')}
 finally{e.target.value=''}
}
let photoVersion=0,autoFrame=true
function fitPhoto(){
 const ratio=angle%2?photo.width/photo.height:photo.height/photo.width
 $('crop').max=Math.min(1024,Math.max(128,Math.ceil(48*ratio)))
 $('crop').value=Math.round(48*ratio)
 autoFrame=true
 dx=dy=0
 $('zoom').value=100
 render()
}
$('crop').oninput=()=>autoFrame=false
$('photo').onchange=async e=>{
 const version=++photoVersion,file=e.target.files[0]
 photo?.close()
 photo=null
 render()
 if(!file)return
 try{
  const image=await createImageBitmap(file)
  if(version!==photoVersion){image.close();return}
  photo=image
  angle=0;$('light').value=0
  fitPhoto()
 }catch{
  if(version===photoVersion){photo=null;render();if(mode===2)msg('Не удалось открыть фото')}
 }
}
$('rotate').onclick=()=>{if(photo){angle=(angle+1)%4;fitPhoto()}}
$('fit').onclick=()=>{if(photo)fitPhoto()}
const paper=$('paper')
let drag
paper.onpointerdown=e=>{
 if(mode!==2)return
 paper.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,dx,dy]
}
paper.onlostpointercapture=()=>drag=null
paper.onpointermove=e=>{
 if(!drag)return
 dx=drag[2]+(e.clientX-drag[0])*384/paper.clientWidth
 dy=drag[3]+(e.clientY-drag[1])*384/paper.clientWidth
 render()
}
const cancelFile=document.createElement('button')
let originals=[]
function documentPage(img){
 const src=document.createElement('canvas')
 src.width=img.width;src.height=img.height
 const ctx=src.getContext('2d',{willReadFrequently:true})
 ctx.fillStyle='white';ctx.fillRect(0,0,img.width,img.height)
 ctx.drawImage(img,0,0)
 let x=0,y=0,w=src.width,h=src.height
 if($('trim').checked){
  const data=ctx.getImageData(0,0,w,h).data
  let left=w,right=-1,top=h,bottom=-1
  for(let i=0;i<data.length;i+=4){
   if(data[i]>=250&&data[i+1]>=250&&data[i+2]>=250)continue
   const col=(i/4)%w,row=Math.floor(i/4/w)
   left=Math.min(left,col);right=Math.max(right,col)
   top=Math.min(top,row);bottom=row
  }
  if(right>=0){
   x=Math.max(0,left-6);y=Math.max(0,top-6)
   w=Math.min(src.width,right+7)-x;h=Math.min(src.height,bottom+7)-y
  }
 }
 // Removing side margins alone must not turn a short page into many jobs.
 const rowLimit=Math.max(1024,Math.ceil(384*src.height/src.width))
 const scale=Math.min(384/w,rowLimit/h)
 const g=canvas(Math.ceil(h*scale))
 g.imageSmoothingQuality='high'
 g.drawImage(src,x,y,w,h,(384-w*scale)/2,0,w*scale,h*scale)
 src.width=0
 return mono(g,true)
}
$('trim').onchange=()=>{
 pages=originals.map(documentPage)
 render()
}
cancelFile.hidden=true
cancelFile.textContent='Отменить загрузку'
$('result').after(cancelFile)
$('file').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 originals=[];pages=[];e.target.disabled=true;render();$('result').textContent='Подготовка страниц…'
 const controller=new AbortController(),{signal}=controller
 const timeout=setTimeout(()=>controller.abort(new DOMException('Таймаут','TimeoutError')),600000)
 cancelFile.hidden=false
 cancelFile.onclick=()=>controller.abort()
 try{
  const ext=file.name.split('.').pop().toLowerCase()
  if(!['docx','xlsx','pdf'].includes(ext)||file.size>2e7)throw Error()
  let list
  if(hosted){
   const {readPages}=await import('./documents.js')
   list=await readPages(file,ext,t=>$('result').textContent=t,signal)
  }else{
   const r=await fetch('./convert/'+ext,{method:'POST',headers:{'X-MiniPrint':'1'},body:file,signal})
   if(!r.ok)throw Error()
   list=await r.json()
  }
  const ready=await Promise.all(list.map(async url=>{
   const img=new Image();img.src=url;await img.decode()
   return img
  }))
  signal.throwIfAborted()
  pages=ready.map(documentPage)
  originals=ready
  $('result').textContent='Готово страниц — '+pages.length
 }catch(err){
  const reason=signal.reason||err
  $('result').textContent=reason.name==='AbortError'?'Загрузка отменена':
   reason.name==='TimeoutError'?'Обработка заняла слишком много времени. Попробуйте PDF.':
   !navigator.onLine?'Модуль недоступен без сети. Откройте сайт онлайн и дождитесь загрузки.':
   hosted?'Не удалось открыть документ. Проверьте размер и формат. Для Word и Excel попробуйте сохранить файл в PDF и открыть его здесь.':'Ошибка обработки. Проверьте формат, размер файла и доступность конвертера на ПК.'
 }finally{
  clearTimeout(timeout);cancelFile.hidden=true;cancelFile.onclick=null
  e.target.disabled=false;e.target.value='';render()
 }
}
$('expand').onclick=()=>{
 $('full').querySelector('div').replaceChildren(...Array.from(paper.children,c=>{
  const img=new Image();img.src=c.toDataURL();return img
 }))
 $('full').showModal()
}
$('minus').onclick=()=>$('copies').textContent=copies=Math.max(1,copies-1)
$('plus').onclick=()=>$('copies').textContent=copies=Math.min(99,copies+1)
$('settings').onclick=()=>$('prefs').showModal()
for(const id of ['auto','retry']){
 $(id).checked=localStorage[id]!=='false'
 $(id).onchange=()=>localStorage[id]=$(id).checked
}
let installer
window.onbeforeinstallprompt=e=>{e.preventDefault();installer=e}
$('install').onclick=()=>installer?installer.prompt():alert('В Chrome откройте меню ⋮ и выберите «Добавить на главный экран».')
const hosted=location.origin!=='http://127.0.0.1:8765'&&location.origin!=='http://localhost:8765'
if(hosted)$('privacy').textContent='Обработка на вашем устройстве. Для Word и Excel при первом открытии загружается LibreOffice (до 250 МБ). На телефоне лучше использовать PDF.'
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(async registration=>{
  if(!hosted||crossOriginIsolated||sessionStorage.isolationTried)return
  await navigator.serviceWorker.ready
  if(!navigator.serviceWorker.controller)await new Promise(r=>navigator.serviceWorker.addEventListener('controllerchange',r,{once:true}))
  sessionStorage.isolationTried='1'
  location.reload()
 })
}
$('system').onclick=()=>{render();if(valid)window.print();else msg('Добавьте содержимое для печати.')}
$('png').onclick=()=>{
 render()
 if(!valid)return msg('Добавьте содержимое для сохранения.')
 const index=paper.children.length===1?1:Number(prompt('Номер страницы от 1 до '+paper.children.length,'1'))
 const c=paper.children[index-1]
 if(!c)return
 const a=document.createElement('a')
 a.download='MiniPrint-'+index+'.png';a.href=c.toDataURL();a.click()
}
const bluetooth=!!navigator.bluetooth
let printer, connecting=false, cancelled=false,checking=false
let feedback='',batteryLevel=null,retryTimer
function battery(value){
 batteryLevel=value
 $('charge').textContent=value===null?'—':value+'%'
 $('battery').style.setProperty('--charge',(value??0)+'%')
 $('battery').classList.toggle('unknown',value===null)
 $('battery').classList.toggle('low',value!==null&&value<=20)
 $('battery').title='Заряд принтера · '+(value===null?'нет данных':value+'%')+(printer?' · Обновить':'')
 $('battery').setAttribute('aria-label',$('battery').title)
}
function controls(){
 document.body.classList.toggle('sending',busy)
 $('action').textContent=connecting?'Поиск…':printer?'Отключить':bluetooth?'Подключить':'Подробнее'
 $('connect').disabled=busy||connecting||checking
 $('battery').disabled=!printer||busy||connecting||checking
 $('print').disabled=connecting||checking||(busy&&cancelled)
 $('print').querySelector('b').textContent=busy?(cancelled?'Остановка…':'Остановить'):printer?'Печать':'Подключить принтер'
 $('line').hidden=!busy
}
function hint(){
 const low=batteryLevel!==null&&batteryLevel<=20
 const loading=mode===3&&$('file').disabled
 $('hint').textContent=feedback||(!bluetooth?'Доступны сохранение PNG и печать через ОС.':
  !printer?'Включите принтер и выберите MXW01 в списке Bluetooth.':
  loading?'Готовим документ. Дождитесь появления страниц.':
  low?'Низкий заряд. Подключите принтер к питанию.':
  valid?'Готов к печати. Проверьте макет и нажмите «Печать».':
  ['Заполните этикетку.','Введите текст.','Выберите фотографию.','Выберите PDF, Word или Excel.'][mode])
}
function status(title,detail='',type=''){
 $('state').textContent=title
 $('state').className=type||(printer?'online':'')
 document.body.classList.toggle('online',!!printer)
 feedback=detail
 battery(printer?batteryLevel:null)
 controls()
 hint()
}
function explain(error){
 if(error.name==='NotFoundError')return 'Принтер не выбран. Включите MXW01 и повторите поиск.'
 if(error.name==='NetworkError'||/GATT/.test(error.message))return 'Проверьте Bluetooth и отключите MXW01 от других устройств.'
 return error.message
}
if(!bluetooth){
 $('help').open=true
 $('state').textContent='Без Bluetooth'
 $('support').textContent='Этот браузер не поддерживает Web Bluetooth. Для прямой печати на MXW01 откройте сайт в Chrome на Android, Windows, macOS или ChromeOS. На iPhone и iPad можно сохранить PNG или выбрать системный принтер.'
 $('print').hidden=true
 $('density').parentElement.hidden=true
 $('copies').parentElement.hidden=true
}
refresh();select(0)
status(bluetooth?'Не подключён':'Без Bluetooth')
const mobile=matchMedia('screen and (max-width:800px)')
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
let barMotion
function dockPrintBar(animate=false){
 // Measure the in-flow placeholder, never the floating controls themselves.
 const slot=$('printSlot'),bar=$('printBar')
 const floating=mobile.matches&&slot.getBoundingClientRect().bottom>innerHeight
 if(floating===slot.classList.contains('floating'))return
 const before=bar.getBoundingClientRect()
 barMotion?.cancel()
 slot.classList.toggle('floating',floating)
 if(!animate||reducedMotion.matches||!mobile.matches||!before.width)return
 const after=bar.getBoundingClientRect()
 const dy=Math.max(-10,Math.min(16,before.top-after.top))
 barMotion=bar.animate([
  {transform:'translateY('+dy+'px) scaleX('+before.width/after.width+')'},
  {transform:'none'}
 ],{duration:280,easing:'cubic-bezier(.22,1,.36,1)'})
}
function layoutPrintBar(){
 barMotion?.cancel()
 if(mobile.matches)$('printBar').prepend($('copyControls'))
 else $('job').before($('copyControls'))
 dockPrintBar()
}
if(bluetooth){
 layoutPrintBar()
 mobile.addEventListener('change',layoutPrintBar)
 window.addEventListener('scroll',()=>dockPrintBar(true),{passive:true})
 window.addEventListener('resize',()=>dockPrintBar())
 new ResizeObserver(()=>dockPrintBar()).observe(document.querySelector('main'))
}
$('battery').onclick=async()=>{
 if(!printer||connecting||busy||checking)return
 const link=printer
 checking=true
 status('Подключён','Обновляем данные принтера…')
 try{
  await link.check()
  if(printer===link)status('Подключён')
 }catch(e){
  if(printer===link){battery(null);status('Подключён',explain(e),'problem')}
 }finally{checking=false;controls()}
}
function retry(device,attempt){
 clearTimeout(retryTimer)
 if(!attempt||attempt>3||!$('retry').checked)return
 retryTimer=setTimeout(()=>{
  if(!printer&&$('retry').checked)connect(device,attempt)
 },1000*2**(attempt-1))
}
async function connect(device,attempt=0){
 if(connecting||busy)return
 if(!navigator.bluetooth)return alert($('support').textContent)
 clearTimeout(retryTimer)
 connecting=true
 status(attempt?'Повтор '+attempt+' из 3':'Поиск…',device?'Восстанавливаем соединение с MXW01…':'Выберите MXW01 в окне Bluetooth.','waiting')
 const link=new Printer()
 link.onBattery=value=>{
  if(printer===link||connecting&&!printer){
   battery(value)
   if(!busy&&!checking)hint()
  }
 }
 link.onPause=()=>{
  if(busy&&!cancelled&&printer===link){
   $('hint').textContent='Принтер запросил паузу. Ждём возобновления…'
   $('jobTitle').textContent='Пауза принтера'
  }
 }
 try{
  device??=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'MXW01'}],optionalServices:[0xae30]})
  status('Подключение…','Проверяем состояние принтера…','waiting')
  await link.open(device,()=>{
   if(printer!==link)return
   printer=null
   status('Связь потеряна',$('retry').checked?'Попробуем подключиться снова.':'Включите принтер и нажмите «Подключить».','problem')
   retry(device,1)
  })
  printer=link;localStorage.device=device.id
  status('Подключён');msg('')
 }catch(e){
  device?.gatt.disconnect()
  status('Не подключён',explain(e),'problem')
  if(attempt)retry(device,attempt+1)
 }finally{connecting=false;controls()}
}
$('connect').onclick=()=>{
 if(busy)return
 if(!printer)return connect()
 const d=printer.device
 printer=null;d.gatt.disconnect();delete localStorage.device
 status('Не подключён')
}
if($('auto').checked&&localStorage.device&&navigator.bluetooth?.getDevices){
 navigator.bluetooth.getDevices().then(list=>{
  const d=list.find(d=>d.id===localStorage.device)
  if(d&&!printer)connect(d,1)
 }).catch(()=>msg('Выберите принтер вручную'))
}
function job(state,title,detail){
 const initial=$('job').hidden
 $('job').hidden=false
 $('job').className=state
 $('jobTitle').textContent=title
 $('jobDetail').textContent=detail
 $('progress').hidden=state!=='printing'
 feedback=title+' · '+detail
 hint()
 controls()
 if(initial&&!mobile.matches)$('print').scrollIntoView({block:'nearest'})
}
$('print').onclick=async()=>{
 if(busy){
  if(cancelled)return
  cancelled=true
  job('printing','Остановка…','Ожидаем ответ принтера')
  await printer?.stop().catch(()=>{})
  return
 }
 render()
 if(!valid)return msg($('message').textContent||'Добавьте содержимое для печати.')
 if(!printer){await connect();return}
 const link=printer,total=copies,density=+$('density').value
 const parts=[]
 for(const c of paper.children){
  const bytes=raster(c)
  for(let i=0;i<bytes.length;i+=48*1024)parts.push(bytes.subarray(i,i+48*1024))
 }
 if(parts.length>1&&!confirm('Заданий на копию — '+parts.length+'. Между частями возможны разрывы. Продолжить?'))return
 busy=true;cancelled=false
 let wake
 navigator.wakeLock?.request('screen').then(lock=>{
  if(busy&&!cancelled)wake=lock
  else lock.release().catch(()=>{})
 }).catch(()=>{})
 const bytesPerCopy=parts.reduce((sum,p)=>sum+p.length,0)
 let sent=0
 $('progress').value=0
 $('line').style.setProperty('--percent','0%')
 $('print').querySelector('b').textContent='Остановить'
 let done=0
 try{
  for(;done<total;done++)for(const [i,part] of parts.entries()){
   if(cancelled||printer!==link)throw Error('Печать прервана')
   const detail='Копия '+(done+1)+' из '+total+(parts.length>1?' · часть '+(i+1)+' из '+parts.length:'')
   job('printing','Идёт печать',detail+' · Проверка MXW01')
   let last=-1
   await link.send(part,density,count=>{
    if(cancelled)return
    const percent=Math.floor(100*(sent+count)/(total*bytesPerCopy))
    if(last===percent&&count!==part.length)return
    last=percent
    $('progress').value=percent
    $('line').style.setProperty('--percent',percent+'%')
    $('jobTitle').textContent=count===part.length?'Ожидаем завершения':'Идёт передача'
    $('jobDetail').textContent=detail+(count===part.length?' · Ждём подтверждения MXW01':' · Передано '+percent+'%')
    $('hint').textContent=$('jobDetail').textContent
   })
   sent+=part.length
  }
  job('complete','Печать завершена','MXW01 подтвердил '+done+' из '+total)
 }catch(e){
  await link.stop().catch(()=>{})
  job('failed',cancelled?'Печать остановлена':'Ошибка печати',explain(e)+' · полных копий '+done+' из '+total+'. Проверьте ленту.')
 }finally{busy=false;wake?.release().catch(()=>{});controls()}
}
