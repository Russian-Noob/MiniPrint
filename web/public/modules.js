import qrcode from './qrcode.js'
import {raster} from './printer.js'

const $=id=>document.getElementById(id)
const types={text:'Текст',date:'Дата',photo:'Фото',qr:'QR-код'}
const encoder=new TextEncoder()
qrcode.stringToBytes=s=>Array.from(encoder.encode(s))
const empty=()=>({type:'text',text:'',days:0,fixed:'',qr:'',photo:''})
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
  if(r.photo){
   if(r.photo.length>24576)throw Error()
   const bytes=atob(r.photo)
   if(!bytes.length||bytes.length%48)throw Error()
  }
 }
}

export function modules({canvas,mono,date,render,select,sizes,bold,getSetting,saveSetting,msg}){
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
 function redraw(){
  $('moduleCount').textContent=rows.length+' / 32'
  $('addModule').disabled=rows.length===32
  $('moduleRows').replaceChildren(...rows.map((r,i)=>{
   const box=document.createElement('div')
   box.className='moduleRow'
   box.innerHTML=`<div class="row"><output>${i+1}</output><select aria-label="Тип строки ${i+1}"></select>
    <button aria-label="Выше" title="Выше">↑</button><button aria-label="Ниже" title="Ниже">↓</button>
    <button aria-label="Удалить строку ${i+1}" title="Удалить">×</button></div><div class="value"></div>`
   const type=box.querySelector('select')
   for(const [key,title] of Object.entries(types))type.add(new Option(title,key))
   type.value=r.type
   type.oninput=()=>{r.type=type.value;editor()}
   const [up,down,del]=box.querySelectorAll('button')
   up.disabled=i===0;down.disabled=i===rows.length-1;del.disabled=rows.length===1
   const move=j=>{
    rows.splice(j,0,...rows.splice(i,1))
    redraw();render()
    $('moduleRows').children[j].querySelector('select').focus()
   }
   up.onclick=()=>move(i-1);down.onclick=()=>move(i+1)
   del.onclick=()=>{rows.splice(i,1);redraw();render()}
   const value=box.querySelector('.value')
   function editor(){
    value.replaceChildren()
    const field=document.createElement(r.type==='qr'?'textarea':'input')
    field.setAttribute('aria-label',types[r.type]+' · строка '+(i+1))
    value.append(field)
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
     field.oninput=()=>r[key]=field.value
     if(key==='qr'){
      const hint=document.createElement('p')
      hint.textContent='Код появится в предпросмотре. До 512 байт, кириллица занимает больше одного байта.'
      value.append(hint)
     }
    }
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
    if(image)h=image.height
   }else if(r.type==='qr'){
    if(!r.qr.trim())fail('Введите ссылку или текст для QR-кода.')
    else if(encoder.encode(r.qr).length>512)fail('Сократите QR-код до 512 байт.')
    else{
     qr=codeFor(r)
     const cells=qr.getModuleCount()+8
     scale=Math.min(6,Math.floor(384/cells))
     h=cells*scale
    }
   }else if(r.type==='date'){
    if(r.fixed===null||!Number.isInteger(r.days)||Math.abs(r.days)>3650)fail('Проверьте дату.')
    else text=r.fixed?r.fixed.split('-').reverse().join('.'):date(r.days)
   }else text=r.text.trim()
   if(height-start+h>1024){cuts.push(height);start=height}
   const y=height; height+=h
   return g=>{
    if(image)g.drawImage(image,0,y)
    if(qr){
     const n=qr.getModuleCount(),left=Math.floor((384-n*scale)/2)
     for(let a=0;a<n;a++)for(let b=0;b<n;b++)
      if(qr.isDark(a,b))g.fillRect(left+b*scale,y+(4+a)*scale,scale,scale)
    }
    if(!text)return
    for(let n=sizes[4];n>=16;n--){
     g.font=(bold[4]?'bold ':'')+n+'px Arial'
     const m=g.measureText(text)
     if(m.width>368||m.actualBoundingBoxAscent+m.actualBoundingBoxDescent>38)continue
     g.textAlign='center'
     g.fillText(text,192,y+20+(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)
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
   const copy={...empty(),type:r.type}
   if(r.type==='date'){copy.days=r.fixed?0:r.days;copy.fixed=r.fixed}
   else copy[r.type]=r[r.type]
   return copy
  })
  saved.set(name,{size:sizes[4],bold:bold[4],rows:snapshot})
  persist();$('modSaved').value=name
 }
 $('modSaved').onchange=e=>{
  const t=saved.get(e.target.value)
  if(!t)return
  rows=t.rows.map(r=>({...r}))
  sizes[4]=t.size;bold[4]=t.bold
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
