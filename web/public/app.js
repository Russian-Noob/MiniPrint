import {sortable} from './sortable.js'
import {modules} from './modules.js'
import {Printer,raster} from './printer.js'
const $=id=>document.getElementById(id)
document.querySelectorAll('i').forEach(i=>i.outerHTML='<svg><use href="icons.svg#'+i.textContent+'"/></svg>')
const msg=t=>$('message').textContent=t
let mode=0, offset=0, sizes=[40,36], bold=[false,false], pages=[], valid=false, copies=1, busy=false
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
function mono(g,dither=false,brightness=0,contrast=1,negative=false){
 const a=g.getImageData(0,0,384,g.canvas.height), b=a.data
 const v=new Float32Array(b.length/4)
 for(let i=0;i<v.length;i++){
  const gray=.299*b[i*4]+.587*b[i*4+1]+.114*b[i*4+2]
  const adjusted=(gray-127.5)*contrast+127.5+brightness
  v[i]=negative?255-adjusted:adjusted
 }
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
function wrap(g,s,maxLines){
 const lines=[]
 for(const para of s.split('\n',maxLines+1)){
  if(lines.length===maxLines)return null
  const chars=Array.from(para)
  let start=0
  while(start<chars.length){
   let end=start+1
   while(end<chars.length&&g.measureText(chars.slice(start,end+1).join('')).width<=368)end++
   if(end===chars.length)break
   let space=end
   while(space>start&&chars[space]!==' ')space--
   if(space>start)end=space+1
   lines.push(chars.slice(start,end).join('').trimEnd())
   start=end
   if(start===chars.length)break
   if(lines.length===maxLines)return null
  }
  if(start<chars.length||!chars.length)lines.push(chars.slice(start).join(''))
 }
 return lines
}
function fitsLabel(rows,b){
 const g=canvas(1)
 g.font=(b?'bold ':'')+'16px Arial'
 return rows.every((s,i)=>s.length<=96 && (g.measureText(s.trim()).width<=368 ||
  (i===1&&!rows[2].trim()&&Array.from(s).some((_,j,a)=>
    g.measureText(a.slice(0,j).join('').trim()).width<=368&&g.measureText(a.slice(j).join('').trim()).width<=368))))
}
let labelMm=15
$('labelFormat').onclick=()=>{
 labelMm=labelMm===15?30:15
 sizes[0]=Math.min(sizes[0],labelMm*8/3)
 select(0)
}
function label(){
 const rowHeight=labelMm*8/3
 const g=canvas(rowHeight*3)
 if(offset!==null)$('first').value=date(offset)
 const rows=fields.map(f=>f.value.trim())
 if(!rows.some(Boolean))valid=false
 const font=n=>(bold[0]?'bold ':'')+n+'px Arial'
 let n=sizes[0]
 g.font=font(n)
 if(!rows[2] && g.measureText(rows[1]).width>368){
  const chars=Array.from(rows[1])
  const min=canvas(1);min.font=font(16)
  let best=Infinity
  for(let i=1;i<chars.length;i++){
   const a=chars.slice(0,i).join('').trim(),b=chars.slice(i).join('').trim()
   const width=Math.max(g.measureText(a).width,g.measureText(b).width)
   if(min.measureText(a).width>368||min.measureText(b).width>368)continue
   const score=width+(chars[i]===' '||chars[i-1]===' '?0:120)
   if(score<best){best=score;rows[1]=a;rows[2]=b}
  }
 }
 for(;n>16;n--){
  g.font=font(n)
  if(rows.every(s=>g.measureText(s).width<=368))break
 }
 g.font=font(n)
 if(rows.some(s=>g.measureText(s).width>368)){
  valid=false;msg('Текст не помещается при размере 16. Сократите строку.')
  return g.canvas
 }
 $('points').textContent=n
 g.textAlign='center'
 rows.forEach((s,i)=>{
  const m=g.measureText(s)
  g.fillText(s,192,rowHeight*(i+.5)+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2,368)
 })
 return mono(g)
}
const note=$('note')
const maxTextRows=8000 // 8 dots/mm, one metre
function text(){
 const n=sizes[1],s=note.value,step=Math.ceil(n*1.22)
 const font=(bold[1]?'bold ':'')+n+'px '+$('family').value
 const tmp=canvas(1);tmp.font=font
 const lines=wrap(tmp,s,Math.floor(maxTextRows/step))
 note.setAttribute('aria-invalid',!lines)
 if(!lines){
  valid=false
  $('count').textContent='Больше 1 м'
  if(!busy)msg('Текст длиннее 1 м. Уменьшите шрифт или сократите текст. Текст сохранён в поле ввода.')
  return canvas(120).canvas
 }
 if(!s.trim())valid=false
 const height=Math.min(maxTextRows,lines.length*step+16)
 const margin=Math.floor((height-lines.length*step)/2)
 $('count').textContent=(s.trim()?(height/8).toLocaleString('ru-RU',{maximumFractionDigits:1}):0)+' / 1 000 мм'
 const g=canvas(height)
 g.font=font;g.textAlign=$('align').value;g.textBaseline='middle'
 const x={center:192,left:8,right:376}[g.textAlign]
 lines.forEach((line,i)=>g.fillText(line,x,margin+step*(i+.5),368))
 const page=mono(g)
 // Keep every printer job within 1024 dots and split only between lines.
 page.cuts=[]
 for(let start=0;height-start>1024;){
  start=margin+Math.floor((start+1024-margin)/step)*step
  page.cuts.push(start)
 }
 return page
}
function photoSize({photo,angle}){
 return angle%2?[photo.height,photo.width]:[photo.width,photo.height]
}
function drawRegion(g,r,item,turn=0,mirror=false){
 const {photo,angle}=item
 const [w,h]=photoSize(item)
 const scale=turn%2?Math.min(g.canvas.height/(w*r.w),g.canvas.width/(h*r.h)):
  Math.min(g.canvas.width/(w*r.w),g.canvas.height/(h*r.h))
 g.save()
 g.translate(g.canvas.width/2,g.canvas.height/2)
 g.scale(mirror?-scale:scale,scale)
 g.rotate(turn*Math.PI/2)
 g.beginPath();g.rect(-w*r.w/2,-h*r.h/2,w*r.w,h*r.h);g.clip()
 g.translate(w*(.5-r.x-r.w/2),h*(.5-r.y-r.h/2))
 g.rotate(angle*Math.PI/2)
 g.drawImage(photo,-photo.width/2,-photo.height/2)
 g.restore()
}
function pictures(){
 if(!album.length||loadingPhotos){valid=false;return [canvas(120).canvas]}
 const entries=album.flatMap((item,i)=>item.regions.map((r,j)=>({item,r,i,j})))
 if(customOrder){
  customOrder=customOrder.filter(r=>entries.some(e=>e.r===r))
  for(const {r} of entries)if(!customOrder.includes(r))customOrder.push(r)
  entries.sort((a,b)=>customOrder.indexOf(a.r)-customOrder.indexOf(b.r))
 }
 const pages=entries.map(({item,r,i,j})=>{
  const [w,h]=photoSize(item)
  const local=r.effects||neutral
  const key=[r.x,r.y,r.w,r.h,item.angle,item.light,item.contrast,item.mirror,item.negative,
   local.angle,local.light,local.contrast,local.mirror,local.negative].join(',')
  if(!r.page||r.key!==key){
   const ratio=h*r.h/(w*r.w)
   const g=canvas(Math.min(8192,Math.ceil(384*(local.angle%2?1/ratio:ratio))))
   drawRegion(g,r,item,local.angle,item.mirror!==local.mirror)
   r.page=mono(g,true,item.light+local.light,item.contrast*local.contrast/10000,item.negative!==local.negative)
   r.key=key
   r.preview=r.page.toDataURL()
  }
  if(valid&&!r.page.hasInk){
   valid=false
   if(!busy)msg('Фото '+(i+1)+', участок '+(j+1)+' пуст. Измените рамку или яркость.')
  }
  return r.page
 })
 showQueue(entries)
 return pages
}
function boundaries(c){
 return c.cuts??Array.from({length:Math.ceil(c.height/1024)-1},(_,i)=>(i+1)*1024)
}
function markParts(){
 const marks=[]
 let count=0
 for(const c of $('paper').children){
  count+=boundaries(c).length+1
  for(const row of boundaries(c)){
   const line=document.createElement('span')
   line.style.top=(c.offsetTop+$('paper').offsetTop+c.clientHeight*row/c.height)+'px'
   marks.push(line)
  }
 }
 $('cuts').replaceChildren(...marks)
 $('partsInfo').textContent=count>1?'Заданий на копию: '+count+'. '+(marks.length?'Пунктир показывает границы частей. ':'')+'Возможны зазоры.':''
}
new ResizeObserver(markParts).observe($('paper'))
function percent(input,output,value=+$(input).value){
 const label=String(value).replace('.',',')+'%'
 if($(output).value===label&&$(input).hasAttribute('aria-valuetext'))return
 $(output).value=label
 $(input).setAttribute('aria-valuetext',label)
}
function render(){
 valid=true
 if(!busy){
  if(!$('job').hidden)feedback=''
  msg('');$('job').hidden=true
 }
 $('points').textContent=sizes[mode]
 updateDensity()
 percent('contrast','contrastValue')
 percent('light','lightValue',(+$('light').value+100)/2)
 const p=$('paper')
 if(mode===3&&!pages.length){
  valid=false
  if(!busy&&!$('file').disabled&&$('result').textContent)msg($('result').textContent)
 }
 if(!busy&&mode===2&&!loadingPhotos&&!$('photoStatus').hidden)msg($('photoStatus').textContent)
 if(mode===4){
  const {page,error}=drawModules()
  if(error){valid=false;if(!busy)msg(error)}
  p.replaceChildren(page)
 }else p.replaceChildren(...(mode===3?pages:mode===2?pictures():[[label,text][mode]()]))
 if(valid&&!Array.from(p.children).some(c=>c.hasInk)){
  valid=false
  if(!busy)msg('На ленте нет чёрных точек. Проверьте содержимое.')
 }
 const rows=Array.from(p.children).reduce((sum,c)=>sum+c.height,0)
 const length=(rows/8).toLocaleString('ru-RU',{maximumFractionDigits:1})
 $('dimensions').hidden=!valid
 $('heightDots').textContent=rows
 $('heightMm').textContent='≈ '+length+' мм'
 $('dimensions').setAttribute('aria-label','Ширина 384 точки, высота '+rows+' точек, примерно '+length+' мм')
 const caption=mode===0?$('labelFormat').textContent:!valid?'Нет данных для печати':mode===3?pages.length+' стр.':''
 $('measure').textContent=caption
 $('measure').hidden=!caption
 markParts()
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
 const format=$('labelFormat')
 format.textContent='50 × '+labelMm+' мм'
 format.title='Переключить на 50 × '+(labelMm===15?30:15)+' мм'
 format.setAttribute('aria-label',format.textContent+'. '+format.title)
 $('size').max=i===1?96:labelMm*8/3;$('size').value=sizes[i]||40
 $('bold').setAttribute('aria-pressed',!!bold[i])
 render()
}
document.querySelectorAll('nav button').forEach((b,i)=>b.onclick=()=>select(i))
fields.forEach(f=>{
 f.maxLength=96
 let start=0
 f.addEventListener('beforeinput',()=>{start=f.selectionStart})
 f.addEventListener('input',e=>{
  if(!e.inputType?.startsWith('insert'))return
  const end=f.selectionEnd,tail=f.value.slice(end)
  const head=Array.from(f.value.slice(0,end))
  const initial=head.length
  while(head.length&&!fitsLabel(fields.map(x=>x.value),bold[0])&&head.join('').length>start){
   head.pop();f.value=head.join('')+tail
   f.setSelectionRange(f.value.length-tail.length,f.value.length-tail.length)
  }
  if(head.length<initial)queueMicrotask(()=>msg('Достигнут предел строки при размере 16.'))
 })
})
$('first').oninput=()=>offset=null
$('size').oninput=e=>sizes[mode]=+e.target.value
$('bold').onclick=()=>{bold[mode]=!bold[mode];select(mode)}
$('editor').oninput=e=>{if(e.target.type!=='file')render()}
function updateDensity(){
 percent('density','power')
 // Keep white at 255. Only the printer applies the hardware density to the binary raster.
 const d=+$('density').value/100
 document.documentElement.style.setProperty('--ink-preview',d===1?'none':`contrast(${d}) brightness(${1/d})`)
}
$('density').oninput=updateDensity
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
function storageWarning(message='Нет доступа к хранилищу. Изменения действуют до перезагрузки. Экспортируйте шаблоны.'){
 $('storageWarning').hidden=false
 $('storageWarning').textContent=message
}
function getSetting(k){
 try{return localStorage[k]}catch{storageWarning()}
}
function saveSetting(k,v){
 try{if(v===undefined)delete localStorage[k];else localStorage[k]=v}
 catch{storageWarning()}
}
function checkTemplate(k,a){
 if(typeof k!=='string'||!k.trim()||k.length>96||!Array.isArray(a)||(a.length!==6&&(a.length!==7||![15,30].includes(a[6])))||
    !a.slice(0,3).every(s=>typeof s==='string'&&s.length<=96)||
    !Number.isInteger(a[3])||a[3]<16||a[3]>(a[6]===30?80:40)||typeof a[4]!=='boolean'||
    !Number.isInteger(a[5])||Math.abs(a[5])>3650&&a[5]!==-2147483648)throw Error()
}
const templates=new Map()
try{
 const items=JSON.parse(getSetting('templates')||'[]')
 if(!Array.isArray(items))throw Error()
 for(const pair of items){
  try{
   if(!Array.isArray(pair)||pair.length!==2)throw Error()
   checkTemplate(...pair);templates.set(...pair)
  }catch{storageWarning('Повреждённые шаблоны пропущены.')}
 }
}catch{storageWarning('Не удалось прочитать шаблоны. Доступны стандартные настройки.')}
function refresh(write=true){
 if(write)saveSetting('templates',JSON.stringify([...templates]))
 $('templates').replaceChildren(new Option('Мои шаблоны',''),...[...templates.keys()].map(k=>new Option(k,k)))
}
$('save').onclick=()=>{
 const name=prompt('Название шаблона',$('templates').value)?.trim()
 if(!name||templates.has(name)&&!confirm('Заменить шаблон?'))return
 const entry=[...fields.map(f=>f.value),sizes[0],bold[0],offset??-2147483648,labelMm]
 try{checkTemplate(name,entry)}catch{return msg('Проверьте шаблон. Название и строки — до 96 символов.')}
 if(!valid)return msg('Добавьте текст, который помещается на этикетке.')
 templates.set(name,entry)
 refresh();$('templates').value=name
}
$('templates').onchange=e=>{
 const a=templates.get(e.target.value)
 if(!a)return
 fields.forEach((f,i)=>f.value=a[i])
 labelMm=a[6]??15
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
  for(const pair of data){
   if(!Array.isArray(pair)||pair.length!==2)throw Error()
   checkTemplate(...pair)
  }
  if(data.some(([k])=>templates.has(k))&&!confirm('Заменить совпадающие шаблоны?'))return
  data.forEach(([k,a])=>templates.set(k,a));refresh();msg('Шаблоны загружены')
 }catch{msg('Не удалось импортировать шаблоны.')}
 finally{e.target.value=''}
}
const paper=$('paper'), source=$('cropSource')
const whole=()=>({x:0,y:0,w:1,h:1})
const clamp=(v,max=1)=>Math.max(0,Math.min(max,v))
let album=[],current,loadingPhotos=false,drag=null
const neutral={angle:0,light:0,contrast:100,mirror:false,negative:false}
let customOrder=null,partMode=false
const queue=$('queue')
const queueSort=sortable(queue,'Участок',(from,to)=>{
 const order=Array.from(queue.children,b=>b.region)
 order.splice(to,0,...order.splice(from,1))
 customOrder=order
 render()
 queue.children[to].querySelector('button').focus({preventScroll:true})
})
function showQueue(entries){
 const active=current.regions[current.active]
 $('queueBox').hidden=entries.length<2
 $('groupPhotos').hidden=!customOrder
 $('reorderTip').textContent=customOrder?'Перестановка фото вернёт группировку по снимкам.':'Перетащите миниатюру, чтобы изменить порядок печати.'
 entries.forEach(({item,r,i,j},index)=>{
  let card=queue.children[index]
  if(!card){
   card=document.createElement('div')
   card.className='queueEntry';card.dataset.sortRow=''
   card.innerHTML='<span class="rowGrip"></span><button><img alt=""><span></span></button>'
   queue.append(card)
  }
  card.region=r
  card.classList.toggle('selected',r===active)
  card.firstChild.textContent=index+1
  const button=card.querySelector('button'),img=button.firstChild
  button.lastChild.textContent='Фото '+(i+1)+' · участок '+(j+1)
  button.setAttribute('aria-pressed',r===active)
  if(img.getAttribute('src')!==r.preview)img.src=r.preview
  button.onclick=()=>{
   item.active=j;partMode=true;choosePhoto(item)
   source.scrollIntoView({block:'center'})
  }
  button.onkeydown=e=>{
   if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return
   e.preventDefault()
   queueSort.move(index,clamp(index+(e.key==='ArrowDown'?1:-1),entries.length-1))
  }
 })
 while(queue.children.length>entries.length)queue.lastChild.remove()
 if($('proofImage').getAttribute('src')!==active.preview)$('proofImage').src=active.preview
 $('proofTitle').value='Фото '+(album.indexOf(current)+1)+' · участок '+(current.active+1)+' · № '+(entries.findIndex(e=>e.r===active)+1)
}
$('groupPhotos').onclick=()=>{customOrder=null;render()}
function target(){
 if(!partMode)return current
 return current.regions[current.active].effects??={...neutral}
}
function syncTools(){
 const t=target()
 $('light').value=t.light
 $('contrast').value=t.contrast
 $('mirror').setAttribute('aria-pressed',t.mirror)
 $('negative').setAttribute('aria-pressed',t.negative)
 $('editPhoto').setAttribute('aria-pressed',!partMode)
 $('editPart').setAttribute('aria-pressed',partMode)
}
$('editPhoto').onclick=()=>{partMode=false;syncTools();render()}
$('editPart').onclick=()=>{partMode=true;syncTools();render()}
$('contrast').oninput=e=>target().contrast=+e.target.value
for(const key of ['mirror','negative'])$(key).onclick=()=>{
 const t=target();t[key]=!t[key];syncTools();render()
}
$('resetEdits').onclick=()=>{
 const t=target()
 if(!partMode)while(current.angle)rotatePhoto()
 Object.assign(t,neutral)
 choosePhoto(current)
}
function sourceImage(item){
 const [w,h]=photoSize(item)
 const scale=Math.min(1,1400/Math.max(w,h))
 const c=document.createElement('canvas')
 c.width=Math.max(1,Math.round(w*scale));c.height=Math.max(1,Math.round(h*scale))
 drawRegion(c.getContext('2d'),whole(),item)
 return c.toDataURL('image/webp',.94)
}
function enableReordering(button,item,from){
 const gallery=$('gallery')
 let gesture=null
 const positions=()=>Array.from(gallery.children,b=>b.getBoundingClientRect())
 const motion={duration:230,easing:'cubic-bezier(.2,.8,.25,1)'}
 function move(to,before=positions()){
  if(!button.isConnected)return
  if(to!==from){
   before.splice(to,0,...before.splice(from,1))
   customOrder=null
   album.splice(from,1)
   album.splice(to,0,item)
   choosePhoto(item)
   gallery.children[to].focus({preventScroll:true})
  }
  if(reducedMotion.matches)return
  const after=positions()
  Array.from(gallery.children).forEach((b,i)=>{
   const x=before[i].left-after[i].left,y=before[i].top-after[i].top
   if(Math.abs(x)+Math.abs(y)>.5)b.animate([
    {transform:`translate(${x}px,${y}px)`},{transform:'none'}
   ],motion)
  })
 }
 button.onkeydown=e=>{
  if(!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return
  e.preventDefault()
  move(Math.max(0,Math.min(album.length-1,from+(e.key==='ArrowRight'?1:-1))))
 }
 button.setAttribute('aria-keyshortcuts','Alt+ArrowLeft Alt+ArrowRight')
 button.onpointerdown=e=>{
  if(!e.isPrimary||e.button!==0||album.length<2)return
  for(const b of gallery.children)for(const animation of b.getAnimations())animation.cancel()
  gesture={id:e.pointerId,x:e.clientX,to:from,boxes:positions()}
  window.addEventListener('keydown',escape)
  window.addEventListener('blur',cancel)
  button.setPointerCapture(e.pointerId)
 }
 button.onpointermove=e=>{
  if(!gesture||gesture.id!==e.pointerId)return
  const dx=e.clientX-gesture.x
  if(!gesture.moved&&Math.abs(dx)<6)return
  gesture.moved=true
  const boxes=gesture.boxes
  const shift=Math.max(boxes[0].left-boxes[from].left,Math.min(dx,boxes.at(-1).left-boxes[from].left))
  gallery.classList.add('sorting')
  button.classList.add('moving')
  button.style.transform='translateX('+shift+'px) translateY(-6px)'
  const left=boxes[from].left+shift
  gesture.to=boxes.reduce((best,b,i)=>Math.abs(b.left-left)<Math.abs(boxes[best].left-left)?i:best,0)
  // The target follows the original slots, independent of the animated positions.
  const to=gesture.to
  Array.from(gallery.children).forEach((b,i)=>{
   if(i===from)return
   const target=i>=to&&i<from?i+1:i<=to&&i>from?i-1:i
   b.style.transform=target===i?'':`translateX(${boxes[target].left-boxes[i].left}px)`
  })
 }
 function escape(e){if(e.key==='Escape')cancel()}
 function cancel(){if(gesture)finish({pointerId:gesture.id,type:'cancel'})}
 function finish(e){
  if(!gesture||gesture.id!==e.pointerId)return
  const {to,moved}=gesture
  gesture=null
  window.removeEventListener('keydown',escape)
  window.removeEventListener('blur',cancel)
  if(button.hasPointerCapture(e.pointerId))button.releasePointerCapture(e.pointerId)
  if(!moved)return
  const before=positions()
  gallery.classList.remove('sorting')
  button.classList.remove('moving')
  for(const b of gallery.children)b.style.transform=''
  move(e.type==='pointerup'?to:from,before)
 }
 button.onpointerup=button.onpointercancel=button.onlostpointercapture=finish
}
function choosePhoto(item){
 $('reorderTip').hidden=album.length<2
 current=item
 drag=null
 $('effects').hidden=!item
 $('cropTools').hidden=!item
 if(!item){queue.replaceChildren();customOrder=null;$('gallery').replaceChildren();$('original').removeAttribute('src');render();return}
 $('gallery').replaceChildren(...album.map((entry,i)=>{
  const button=document.createElement('button'),img=new Image(),number=document.createElement('b')
  img.src=entry.thumb;img.alt=entry.name
  number.textContent=i+1
  img.draggable=false
  button.append(img,number)
  enableReordering(button,entry,i)
  button.setAttribute('aria-pressed',entry===item)
  button.onclick=()=>{partMode=false;choosePhoto(entry)}
  return button
 }))
 $('appendPhoto').disabled=album.length>=5
 $('original').src=item.thumb
 const [w,h]=photoSize(item)
 source.style.width='min(calc(100% - 32px), max(88px, '+(52*w/h)+'vh))'
 $('light').value=item.light
 selectRegion(item.active)
}
function photoMessage(value){
 $('photoStatus').hidden=!value
 $('photoStatus').textContent=value
 if(mode===2&&!loadingPhotos)msg(value)
}
async function loadPhotos(input,append){
 const files=Array.from(input.files)
 input.value=''
 if(!files.length||loadingPhotos)return
 if(files.length+(append?album.length:0)>5){
  photoMessage('До 5 фотографий за раз. Выберите меньше файлов.')
  return
 }
 loadingPhotos=true
 $('effects').hidden=true
 $('photo').disabled=true
 $('cropTools').hidden=true
 if(!append){
  for(const item of album)item.photo.close()
  album=[];current=null;customOrder=null;queue.replaceChildren()
 }
 render()
 const added=[]
 try{
  for(const file of files){
   photoMessage('Открываю фото '+(added.length+1)+' из '+files.length+'…')
   const item={photo:await createImageBitmap(file),name:file.name,...neutral,active:0,regions:[whole()]}
   added.push(item)
   item.thumb=sourceImage(item)
  }
  album.push(...added)
  current=added[0];partMode=false
  photoMessage('')
 }catch{
  for(const item of added)item.photo.close()
  photoMessage('Не удалось открыть фото. Проверьте выбранные файлы.')
 }finally{
  loadingPhotos=false
  $('photo').disabled=false
  choosePhoto(current)
 }
}
$('photo').onchange=e=>loadPhotos(e.target,false)
$('appendPhoto').onclick=()=>$('morePhotos').click()
$('morePhotos').onchange=e=>loadPhotos(e.target,true)
$('deletePhoto').onclick=()=>{
 const index=album.indexOf(current)
 current.photo.close()
 album.splice(index,1)
 photoMessage('')
 choosePhoto(album[Math.min(index,album.length-1)])
}
$('light').oninput=()=>{if(current)target().light=+$('light').value}
function positionFrame(){
 const {x,y,w,h}=current.regions[current.active]
 Object.assign($('frame').style,{left:x*100+'%',top:y*100+'%',width:w*100+'%',height:h*100+'%'})
 const [pw,ph]=photoSize(current)
 $('cropSize').value=Math.round(w*pw)+' × '+Math.round(h*ph)+' px'
 const l=x*100+'%',t=y*100+'%',right=(x+w)*100+'%',bottom=(y+h)*100+'%'
 source.style.setProperty('--mask',`polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,
  ${l} ${t},${right} ${t},${right} ${bottom},${l} ${bottom},${l} ${t})`)
}
function selectRegion(i){
 current.active=i
 syncTools()
 $('regions').replaceChildren(...current.regions.map((r,j)=>{
  const button=document.createElement('button')
  button.textContent=j+1
  button.setAttribute('aria-pressed',j===i)
  button.onclick=()=>selectRegion(j)
  return button
 }))
 $('removeRegion').disabled=current.regions.length===1
 $('addRegion').disabled=current.regions.length>=12
 positionFrame()
 render()
}
function rotatePhoto(){
 current.angle=(current.angle+1)%4
 for(const r of current.regions){
  const {x,y,w,h}=r
  Object.assign(r,{x:1-y-h,y:x,w:h,h:w})
 }
 current.thumb=sourceImage(current)
}
$('rotate').onclick=()=>{
 if(partMode){
  const t=target();t.angle=(t.angle+1)%4
 }else rotatePhoto()
 choosePhoto(current)
}
$('fit').onclick=()=>{Object.assign(current.regions[current.active],whole());selectRegion(current.active)}
$('addRegion').onclick=()=>{
 current.regions.push({x:.25,y:.25,w:.5,h:.5})
 selectRegion(current.regions.length-1)
}
$('removeRegion').onclick=()=>{
 current.regions.splice(current.active,1)
 selectRegion(Math.min(current.active,current.regions.length-1))
}
function pointer(e){
 const b=source.getBoundingClientRect()
 return [clamp((e.clientX-b.left)/b.width),clamp((e.clientY-b.top)/b.height)]
}
source.onpointerdown=e=>{
 if(!e.isPrimary||e.button!==0)return
 const r=current.regions[current.active]
 const edge=e.target.dataset.edge
 const move=e.target===$('frame')&&(r.w<1||r.h<1)
 const [x,y]=pointer(e)
 drag={id:e.pointerId,x,y,r:{x:r.x,y:r.y,w:r.w,h:r.h},move,edge}
 source.setPointerCapture(e.pointerId)
}
source.onlostpointercapture=()=>drag=null
function updateRegion(r){
 Object.assign(current.regions[current.active],r)
 positionFrame()
 render()
}
source.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const [x,y]=pointer(e),{r,move,edge}=drag
 if(move)return updateRegion({...r,page:null,x:clamp(r.x+x-drag.x,1-r.w),y:clamp(r.y+y-drag.y,1-r.h)})
 const ax=edge?r.x+(edge.includes('w')?r.w:0):drag.x
 const ay=edge?r.y+(edge.includes('n')?r.h:0):drag.y
 const w=Math.abs(x-ax),h=Math.abs(y-ay)
 if(w<.025||h<.025)return
 updateRegion({x:Math.min(ax,x),y:Math.min(ay,y),w,h})
}
source.onkeydown=e=>{
 if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return
 e.preventDefault()
 let {x,y,w,h}=current.regions[current.active]
 const dx=e.key==='ArrowLeft'?-.01:e.key==='ArrowRight' ? .01:0
 const dy=e.key==='ArrowUp'?-.01:e.key==='ArrowDown' ? .01:0
 if(e.shiftKey){w=Math.max(.025,clamp(w+dx,1-x));h=Math.max(.025,clamp(h+dy,1-y))}
 else{x=clamp(x+dx,1-w);y=clamp(y+dy,1-h)}
 updateRegion({x,y,w,h})
}
const cancelFile=document.createElement('button')
let originals=[]
function documentPage(img,trim){
 const src=document.createElement('canvas')
 src.width=img.width;src.height=img.height
 const ctx=src.getContext('2d',{willReadFrequently:true})
 ctx.fillStyle='white';ctx.fillRect(0,0,img.width,img.height)
 ctx.drawImage(img,0,0)
 let x=0,y=0,w=src.width,h=src.height
 if(trim){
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
// Keep only packed, printer-width variants, not decoded source pages.
function packPage(img,trim){
 const c=documentPage(img,trim)
 const bytes=raster(c)
 c.width=0
 return bytes
}
function showPages(){
 for(const c of pages)c.width=0
 pages=originals.map(pair=>{
  const bits=pair[Number($('trim').checked)]
  const g=canvas(bits.length/48)
  const image=g.createImageData(384,g.canvas.height)
  image.data.fill(255)
  let ink=false
  for(let i=0;i<bits.length*8;i++){
   if(!(bits[i>>3]&(1<<(i%8))))continue
   image.data.fill(0,i*4,i*4+3)
   ink=true
  }
  g.putImageData(image,0,0)
  g.canvas.hasInk=ink
  return g.canvas
 })
}
$('trim').onchange=()=>{
 showPages()
 render()
}
cancelFile.hidden=true
cancelFile.textContent='Отменить загрузку'
$('result').after(cancelFile)
$('file').onchange=async e=>{
 const file=e.target.files[0]
 if(!file)return
 originals=[];showPages();e.target.disabled=true;render();$('result').textContent='Подготовка страниц…'
 const controller=new AbortController(),{signal}=controller
 const timeout=setTimeout(()=>controller.abort(new DOMException('Таймаут','TimeoutError')),600000)
 cancelFile.hidden=false
 cancelFile.onclick=()=>controller.abort()
 try{
  const ext=file.name.split('.').pop().toLowerCase()
  if(!['docx','xlsx','pdf'].includes(ext)||file.size>2e7)throw Error()
  const ready=[]
  const collect=img=>ready.push([packPage(img,false),packPage(img,true)])
  if(hosted){
   const {readPages}=await import('./documents.js')
   await readPages(file,ext,t=>$('result').textContent=t,signal,collect)
  }else{
   const r=await fetch('./convert/'+ext,{method:'POST',headers:{'X-MiniPrint':'1'},body:file,signal})
   if(!r.ok)throw Error()
   for(const url of await r.json()){
    signal.throwIfAborted()
    const img=new Image();img.src=url;await img.decode()
    collect(img)
   }
  }
  signal.throwIfAborted()
  originals=ready
  showPages()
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
 $(id).checked=getSetting(id)!=='false'
 $(id).onchange=()=>saveSetting(id,$(id).checked)
}
let installer
window.onbeforeinstallprompt=e=>{e.preventDefault();installer=e}
$('install').onclick=()=>installer?installer.prompt():alert('В Chrome откройте меню ⋮ и выберите «Добавить на главный экран».')
const hosted=location.origin!=='http://127.0.0.1:8765'&&location.origin!=='http://localhost:8765'
if(hosted)$('privacy').textContent='Обработка на вашем устройстве. Для Word и Excel при первом открытии загружается LibreOffice (до 250 МБ). Браузер сохранит библиотеку для повторного открытия, если хватит места. Для экономии трафика используйте PDF.'
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js').then(async registration=>{
  if(!hosted||crossOriginIsolated)return
  try{if(sessionStorage.isolationTried)return}catch{return}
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
 $('lowCharge').hidden=value===null||value>20
 $('lowCharge').textContent=$('lowCharge').hidden?'':'Заряд принтера '+value+'%. Подключите питание.'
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
  ['Заполните этикетку.','Введите текст.','Выберите фотографию.','Выберите PDF, Word или Excel.','Заполните строки.'][mode])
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
const drawModules=modules({canvas,mono,date,render,select,getSetting,saveSetting,msg})
refresh(false);select(0)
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
 else $('noticeSlot').before($('copyControls'))
 dockPrintBar()
}
if(bluetooth){
 // Reserve space when the notices follow the floating controls.
 new ResizeObserver(()=>{
  const height=$('printNotices').offsetHeight
  document.documentElement.style.setProperty('--notice-height',height+'px')
 }).observe($('printNotices'))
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
  printer=link;saveSetting('device',device.id)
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
 printer=null;d.gatt.disconnect();saveSetting('device')
 status('Не подключён')
}
if($('auto').checked&&getSetting('device')&&navigator.bluetooth?.getDevices){
 navigator.bluetooth.getDevices().then(list=>{
  const d=list.find(d=>d.id===getSetting('device'))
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
  let start=0
  for(const end of [...boundaries(c),c.height]){
   parts.push(bytes.subarray(48*start,48*end))
   start=end
  }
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
