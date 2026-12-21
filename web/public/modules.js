import qrcode from './qrcode.js'
import {raster} from './printer.js'

const $=id=>document.getElementById(id)
const types={text:'Текст',date:'Дата',photo:'Фото',qr:'QR-код'}
const encoder=new TextEncoder()
qrcode.stringToBytes=s=>Array.from(encoder.encode(s))
const defaults={size:40,bold:false,align:'center',photoSize:100,qrScale:6}
const empty=()=>({...defaults,type:'text',text:'',days:0,fixed:'',qr:'',photo:''})
const pictures=new WeakMap()
const codes=new WeakMap()

function codeFor(row){
 if(codes.get(row)?.value===row.qr)return codes.get(row).qr
 const qr=qrcode(0,'M')
 qr.addData(row.qr,'Byte')
 qr.make()
 codes.set(row,{value:row.qr,qr})
 return qr
}

function checkTemplate(pair){
 if(!Array.isArray(pair)||pair.length!==2)throw Error()
 const [name,t]=pair
 if(typeof name!=='string'||!name.trim()||name.length>96||!t||
    !Number.isInteger(t.size)||t.size<16||t.size>40||typeof t.bold!=='boolean'||
    !Array.isArray(t.rows)||!t.rows.length||t.rows.length>32)throw Error()
 for(const r of t.rows){
  if(!r||typeof r.type!=='string'||!Object.hasOwn(types,r.type)||
     !Number.isInteger(r.days)||Math.abs(r.days)>3650||
     !['text','fixed','photo','qr'].every(k=>typeof r[k]==='string')||
     r.text.length>96||encoder.encode(r.qr).length>512||
     (r.fixed&&(!/^\d{4}-\d\d-\d\d$/.test(r.fixed)||new Date(r.fixed).toISOString().slice(0,10)!==r.fixed)))throw Error()
  // Legacy templates stored a single font size and weight.
  for(const [key,value] of Object.entries({...defaults,size:t.size,bold:t.bold}))
   if(r[key]===undefined)r[key]=value
  if(!Number.isInteger(r.size)||r.size<16||r.size>96||typeof r.bold!=='boolean'||
     !['left','center','right'].includes(r.align)||
     !Number.isInteger(r.photoSize)||r.photoSize<10||r.photoSize>100||
     !Number.isInteger(r.qrScale)||r.qrScale<3||r.qrScale>13)throw Error()
  if(r.photo){
   if(r.photo.length>24576)throw Error()
   const bytes=atob(r.photo)
   if(!bytes.length||bytes.length%48)throw Error()
  }
 }
}

function qrMetrics(r){
 const qr=r.qr.trim()&&encoder.encode(r.qr).length<=512?codeFor(r):null
 const cells=qr?qr.getModuleCount()+8:29
 const max=Math.floor(384/cells)
 const scale=Math.min(r.qrScale,max)
 return {qr,max,scale,height:cells*scale}
}

function formatControls(r,index,render){
 const bar=document.createElement('div')
 bar.className='moduleFormat'
 const isText=r.type==='text'||r.type==='date'
 const key=isText?'size':r.type==='photo'?'photoSize':'qrScale'
 const title=isText?'Шрифт':r.type==='photo'?'Размер фото':'Размер QR'
 const slider=document.createElement('input'),out=document.createElement('output')
 slider.type='range'
 slider.className=key
 slider.id='moduleScale'+index
 slider.setAttribute('aria-label',title+' · строка '+(index+1))
 out.htmlFor.add(slider.id)
 const label=document.createElement('label')
 label.htmlFor=slider.id;label.textContent=title
 const line=document.createElement('div')
 line.className='row'
 line.append(label,slider,out)
 bar.append(line)
 function update(){
  const metrics=key==='qrScale'?qrMetrics(r):null
  slider.min=isText?16:metrics?3:10
  slider.max=isText?96:metrics?metrics.max:100
  slider.value=r[key]
  out.value=metrics?(metrics.height/8).toLocaleString('ru-RU',{maximumFractionDigits:1})+' мм':
   r[key]+(isText?'':'%')
  slider.setAttribute('aria-valuetext',out.value)
 }
 slider.oninput=()=>{r[key]=+slider.value;update()}
 update()
 if(isText){
  const tools=document.createElement('div')
  tools.className='row'
  const weight=document.createElement('button')
  weight.textContent='Ж'
  weight.setAttribute('aria-label','Жирный шрифт')
  weight.setAttribute('aria-pressed',r.bold)
  weight.onclick=()=>{
   r.bold=!r.bold
   weight.setAttribute('aria-pressed',r.bold)
   render()
  }
  const align=document.createElement('select')
  align.setAttribute('aria-label','Выравнивание строки '+(index+1))
  for(const [key,name] of [['left','По левому краю'],['center','По центру'],['right','По правому краю']])
   align.add(new Option(name,key))
  align.value=r.align
  align.oninput=()=>r.align=align.value
  tools.append(weight,align)
  const fit=document.createElement('p')
  fit.className='fitNote'
  fit.hidden=true
  bar.append(tools,fit)
 }
 return {bar,update}
}

export function modules({canvas,mono,date,render,select,getSetting,saveSetting,msg}){
 let rows=[empty()]
 const saved=new Map()
 function refresh(){
  $('modSaved').replaceChildren(new Option('Шаблоны',''),...[...saved.keys()].map(k=>new Option(k,k)))
 }
 try{
  for(const entry of JSON.parse(getSetting('modularTemplates')||'[]')){
   checkTemplate(entry)
   saved.set(...entry)
  }
 }catch{msg('Не удалось прочитать модульные шаблоны.')}
 refresh()
 function persist(){
  saveSetting('modularTemplates',JSON.stringify([...saved]))
  refresh()
 }
 const list=$('moduleRows')
 let drag=null
 const reduced=matchMedia('(prefers-reduced-motion: reduce)')
 const motion={duration:230,easing:'cubic-bezier(.2,.8,.25,1)'}
 function positions(){
  return Array.from(list.children,box=>box.getBoundingClientRect().top)
 }
 function settle(before){
  if(reduced.matches)return
  const after=positions()
  Array.from(list.children).forEach((box,i)=>{
   const dy=before[i]-after[i]
   if(Math.abs(dy)>.5)box.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],motion)
  })
 }
 function move(from,to,before=positions()){
  if(from!==to){
   before.splice(to,0,...before.splice(from,1))
   rows.splice(to,0,...rows.splice(from,1))
   redraw();render()
   list.children[to].querySelector('select').focus({preventScroll:true})
  }
  settle(before)
 }
 // Hit-test the original slots so moving a neighbour cannot change the drop target.
 function destination(y){
  const local=y-list.getBoundingClientRect().top
  const i=drag.ends.findIndex(end=>local<end)
  return i<0?rows.length-1:i
 }
 function track(){
  const d=drag
  const top=document.querySelector('header').getBoundingClientRect().bottom
  const bottom=$('printSlot').classList.contains('floating')?$('printBar').getBoundingClientRect().top:innerHeight
  const speed=d.y<top+40?d.y-top-40:Math.max(0,d.y-bottom+40)
  if(speed)window.scrollBy(0,Math.max(-18,Math.min(18,speed/3)))
  const to=destination(d.y)
  const offset=d.y-d.start+window.scrollY-d.scroll
  d.box.style.transform='translateY('+offset+'px)'
  d.badge.style.top=Math.max(top,Math.min(bottom-40,d.y-18))+'px'
  if(to!==d.to){
   d.to=to
   d.badge.textContent='Строка '+(d.from+1)+' → '+(to+1)
   Array.from(list.children).forEach((box,i)=>{
    if(i===d.from)return
    const down=i>=to&&i<d.from,up=i<=to&&i>d.from
    box.style.transform=down||up?'translateY('+(down?d.space:-d.space)+'px)':''
   })
  }
  d.frame=requestAnimationFrame(track)
 }
 function stopDrag(restore=true){
  if(!drag)return
  const d=drag
  const before=restore&&d.badge?positions():null
  drag=null
  cancelAnimationFrame(d.frame)
  d.badge?.remove()
  list.classList.remove('reordering')
  d.box.classList.remove('dragging')
  for(const box of list.children)box.style.transform=''
  if(before)settle(before)
  if(list.hasPointerCapture(d.id))list.releasePointerCapture(d.id)
 }
 list.onpointerdown=e=>{
  const handle=e.target.closest('.rowGrip')
  if(!handle||rows.length<2||!e.isPrimary||e.button!==0||drag)return
  const box=handle.closest('.moduleRow')
  for(const child of list.children)for(const animation of child.getAnimations())animation.cancel()
  const gap=parseFloat(getComputedStyle(list).rowGap)
  const origin=list.getBoundingClientRect().top
  const ends=Array.from(list.children,b=>b.getBoundingClientRect().bottom-origin+gap/2)
  drag={ends,space:box.getBoundingClientRect().height+gap,scroll:window.scrollY,id:e.pointerId,from:Array.from(list.children).indexOf(box),start:e.clientY,box}
  list.setPointerCapture(e.pointerId)
 }
 list.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return
  drag.y=e.clientY
  if(drag.badge||Math.abs(drag.start-drag.y)<5)return
  list.classList.add('reordering')
  drag.box.classList.add('dragging')
  drag.badge=document.createElement('div')
  drag.badge.className='dragBadge'
  drag.badge.style.left=(list.getBoundingClientRect().right-142)+'px'
  document.body.append(drag.badge)
  track()
 }
 list.onpointerup=e=>{
  if(!drag||drag.id!==e.pointerId)return
  const from=drag.from,to=drag.badge?destination(e.clientY):from
  const before=positions()
  stopDrag(false)
  move(from,to,before)
 }
 list.onpointercancel=list.onlostpointercapture=e=>{if(drag?.id===e.pointerId)stopDrag()}
 window.addEventListener('blur',stopDrag)
 window.addEventListener('keydown',e=>{if(e.key==='Escape')stopDrag()})
 function redraw(){
  stopDrag()
  $('reorderRows').hidden=rows.length<2
  $('moduleCount').textContent=rows.length+' / 32'
  $('addModule').disabled=rows.length===32
  $('moduleRows').replaceChildren(...rows.map((r,i)=>{
   const box=document.createElement('div')
   box.className='moduleRow'
   box.innerHTML=`<div class="row"><span class="rowGrip" title="Перетащите строку">${i+1}</span><select aria-label="Тип строки ${i+1}"></select>
    <button aria-label="Выше" title="Выше">↑</button><button aria-label="Ниже" title="Ниже">↓</button>
    <button aria-label="Удалить строку ${i+1}" title="Удалить">×</button></div><div class="value"></div>`
   const type=box.querySelector('select')
   for(const [key,title] of Object.entries(types))type.add(new Option(title,key))
   type.value=r.type
   type.oninput=()=>{r.type=type.value;editor()}
   const [up,down,del]=box.querySelectorAll('button')
   up.disabled=i===0;down.disabled=i===rows.length-1;del.disabled=rows.length===1
   up.onclick=()=>move(i,i-1);down.onclick=()=>move(i,i+1)
   del.onclick=()=>{rows.splice(i,1);redraw();render()}
   const value=box.querySelector('.value')
   function editor(){
    value.replaceChildren()
    const field=document.createElement(r.type==='qr'?'textarea':'input')
    field.setAttribute('aria-label',types[r.type]+' · строка '+(i+1))
    value.append(field)
    const format=formatControls(r,i,render)
    if(r.type==='date'){
     const choice=document.createElement('select')
     choice.setAttribute('aria-label','Режим даты')
     choice.add(new Option('Автодата','auto'));choice.add(new Option('Конкретная дата','fixed'))
     choice.value=r.fixed!==''?'fixed':'auto'
     const caption=document.createElement('label')
     value.prepend(choice)
     value.append(caption)
     function display(){
      const fixed=choice.value==='fixed'
      caption.textContent=fixed?'Дата':'Дней от сегодня (0 — сегодня)'
      field.type=fixed?'date':'number'
      field.min=fixed?'0001-01-01':'-3650';field.max=fixed?'9999-12-31':'3650'
      field.value=fixed?(r.fixed||''):(Number.isFinite(r.days)?r.days:'')
      caption.append(field)
     }
     choice.oninput=()=>{
      if(!Number.isInteger(r.days)||Math.abs(r.days)>3650)r.days=0
      r.fixed=choice.value==='fixed'?date(r.days).split('.').reverse().join('-'):''
      display()
     }
     field.oninput=()=>{
      if(choice.value==='fixed')r.fixed=field.value||null
      else r.days=field.value===''?NaN:+field.value
     }
     display()
    }else if(r.type==='photo'){
     field.type='file';field.accept='image/*'
     const thumb=document.createElement('img')
     thumb.alt='Фото для печати';thumb.hidden=!r.photo
     if(r.photo)thumb.src=photoPage(r).toDataURL()
     value.append(thumb)
     field.onchange=async()=>{
      const file=field.files[0]
      if(!file)return
      field.disabled=true;r.photo='';thumb.hidden=true;render()
      let image
      try{
       image=await createImageBitmap(file)
       const h=Math.max(1,Math.min(384,Math.ceil(384*image.height/image.width)))
       const g=canvas(h),w=Math.min(384,h*image.width/image.height)
       g.drawImage(image,(384-w)/2,0,w,h)
       const c=mono(g,true)
       if(!c.hasInk)throw Error()
       r.photo=btoa(String.fromCharCode(...raster(c)))
       pictures.set(r,c)
       thumb.src=c.toDataURL();thumb.hidden=false
      }catch{field.value=''}
      finally{image?.close();field.disabled=false;render()}
     }
    }else{
     const key=r.type
     field.placeholder=key==='qr'?'Ссылка или текст для QR-кода':'Введите текст'
     field.maxLength=key==='qr'?512:96
     field.value=r[key]
     field.oninput=()=>{r[key]=field.value;format.update()}
     if(key==='qr'){
      const hint=document.createElement('p')
      hint.textContent='Код появится в предпросмотре. До 512 байт, кириллица занимает больше одного байта.'
      value.append(hint)
     }
    }
    value.append(format.bar)
   }
   editor()
   return box
  }))
 }
 $('addModule').onclick=()=>{
  if(rows.length>=32)return
  rows.push(empty());redraw();render()
  $('moduleRows').lastChild.querySelector('select').focus()
 }
 function photoPage(r){
  if(pictures.has(r))return pictures.get(r)
  const data=atob(r.photo),g=canvas(data.length/48)
  let ink=false
  for(let i=0;i<data.length;i++){
   const byte=data.charCodeAt(i)
   if(byte)ink=true
   for(let bit=0;bit<8;bit++)if(byte&(1<<bit))g.fillRect(i%48*8+bit,Math.floor(i/48),1,1)
  }
  g.canvas.hasInk=ink
  pictures.set(r,g.canvas)
  return g.canvas
 }
 function draw(){
  let height=0,start=0,error=''
  const cuts=[]
  const layout=rows.map((r,i)=>{
   const fail=text=>{error||='Строка '+(i+1)+'. '+text}
   let h=40,image,qr,scale,text=''
   if(r.type==='photo'){
    if(r.photo)image=photoPage(r)
    if(!image?.hasInk)fail('Выберите фото с видимым содержимым.')
    if(image){
     h=Math.max(1,Math.round(image.height*r.photoSize/100))
     if(r.photoSize!==100){
      const resized=canvas(h),width=Math.round(384*r.photoSize/100)
      resized.imageSmoothingQuality='high'
      resized.drawImage(image,Math.floor((384-width)/2),0,width,h)
      image=mono(resized,true)
      if(!image.hasInk)fail('Увеличьте размер фото.')
     }
    }
   }else if(r.type==='qr'){
    if(!r.qr.trim())fail('Введите ссылку или текст для QR-кода.')
    else if(encoder.encode(r.qr).length>512)fail('Сократите QR-код до 512 байт.')
    else{
     const metrics=qrMetrics(r)
     qr=metrics.qr;scale=metrics.scale;h=metrics.height
    }
   }else if(r.type==='date'){
    if(r.fixed===null||!Number.isInteger(r.days)||Math.abs(r.days)>3650)fail('Проверьте дату.')
    else text=r.fixed?r.fixed.split('-').reverse().join('.'):date(r.days)
   }else text=r.text.trim()
   if(r.type==='text'||r.type==='date')h=Math.max(40,r.size)
   if(height-start+h>1024){cuts.push(height);start=height}
   const y=height; height+=h
   return g=>{
    if(image)g.drawImage(image,0,y)
    if(qr){
     const n=qr.getModuleCount(),left=Math.floor((384-n*scale)/2)
     for(let a=0;a<n;a++)for(let b=0;b<n;b++)
      if(qr.isDark(a,b))g.fillRect(left+b*scale,y+(4+a)*scale,scale,scale)
    }
    const fit=$('moduleRows').children[i].querySelector('.fitNote')
    if(fit)fit.hidden=true
    if(!text)return
    for(let n=r.size;n>=16;n--){
     g.font=(r.bold?'bold ':'')+n+'px Arial'
     const m=g.measureText(text)
     if(m.width>368||m.actualBoundingBoxAscent+m.actualBoundingBoxDescent>h-2)continue
     if(n<r.size){
      fit.textContent='Чтобы строка поместилась, размер уменьшен до '+n+'.'
      fit.hidden=false
     }
     g.textAlign=r.align
     const x={left:8,center:192,right:376}[r.align]
     g.fillText(text,x,y+h/2+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)
     return
    }
    fail('Сократите текст, чтобы он поместился в строку.')
   }
  })
  const g=canvas(height)
  for(const paint of layout)paint(g)
  const page=mono(g)
  page.cuts=cuts
  if(!page.hasInk)error||='Добавьте содержимое в строку.'
  return {page,error}
 }
 $('modSave').onclick=()=>{
  const {error}=draw()
  if(error)return msg(error)
  const name=prompt('Название шаблона',$('modSaved').value)?.trim()
  if(!name||saved.has(name)&&!confirm('Заменить шаблон?'))return
  if(name.length>96)return msg('Название — до 96 символов.')
  // Save only the visible type, never hidden content from an earlier choice.
  const snapshot=rows.map(r=>{
   const copy={...empty(),type:r.type,size:r.size,bold:r.bold,align:r.align,
    photoSize:r.photoSize,qrScale:r.qrScale}
   if(r.type==='date'){copy.days=r.fixed?0:r.days;copy.fixed=r.fixed}
   else copy[r.type]=r[r.type]
   return copy
  })
  saved.set(name,{size:40,bold:false,rows:snapshot})
  persist();$('modSaved').value=name
 }
 $('modSaved').onchange=e=>{
  const t=saved.get(e.target.value)
  if(!t)return
  rows=t.rows.map(r=>({...r}))
  redraw();select(4)
 }
 $('modDelete').onclick=()=>{
  if($('modSaved').value&&confirm('Удалить шаблон?')){saved.delete($('modSaved').value);persist()}
 }
 $('modExport').onclick=()=>{
  if(!saved.size)return msg('Сначала сохраните модульный шаблон.')
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([JSON.stringify([...saved])],{type:'application/json'}))
  a.download='MiniPrint-modular.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
 }
 $('modImport').onclick=()=>$('modJson').click()
 $('modJson').onchange=async e=>{
  try{
   const file=e.target.files[0]
   if(file.size>10000000)throw Error()
   const data=JSON.parse(await file.text())
   if(!Array.isArray(data)||!data.length)throw Error()
   data.forEach(checkTemplate)
   if(data.some(([k])=>saved.has(k))&&!confirm('Заменить совпадающие шаблоны?'))return
   for(const [k,t] of data)saved.set(k,t)
   persist();msg('Модульные шаблоны загружены.')
  }catch{msg('Не удалось импортировать модульные шаблоны.')}
  finally{e.target.value=''}
 }
 redraw()
 return draw
}
