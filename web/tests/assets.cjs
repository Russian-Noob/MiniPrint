const l=require('lucide'),fs=require('fs')
let svg='<svg xmlns="http://www.w3.org/2000/svg">'
for(const id of 'Printer Tag Type Image FileText Bluetooth Settings Expand Download Upload Bookmark Plus Minus CalendarDays Trash2 RotateCw X'.split(' ')){
 svg+='<symbol viewBox="0 0 24 24" id="'+id+'">'+l[id].map(([tag,props])=>'<'+tag+' '+Object.entries(props).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</symbol>'
}
fs.writeFileSync('web/public/icons.svg',svg+'</svg>')
for(const n of [192,512]){
 const mark=fs.readFileSync('web/public/mark.svg','utf8')
  .replace('viewBox="0 0 48 48"','width="512" height="512" viewBox="-5 -5 58 58"')
  .replace('<g transform','<rect x="-5" y="-5" width="58" height="58" rx="13" fill="#fcf8f0" stroke="none"/><g transform')
 require('sharp')(Buffer.from(mark)).resize(n).png().toFile('web/public/'+n+'.png')
}
