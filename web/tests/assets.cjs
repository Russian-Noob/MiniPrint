const l=require('lucide'),fs=require('fs')
let svg='<svg xmlns="http://www.w3.org/2000/svg">'
for(const id of 'Printer Tag Type Image FileText Bluetooth Settings Expand Download Upload Bookmark Plus Minus CalendarDays Trash2 RotateCw X'.split(' ')){
 svg+='<symbol viewBox="0 0 24 24" id="'+id+'">'+l[id].map(([tag,props])=>'<'+tag+' '+Object.entries(props).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')+'</symbol>'
}
fs.writeFileSync('web/public/icons.svg',svg+'</svg>')
for(const n of [192,512])require('sharp')(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#6246eb"/><g transform="translate(4 4)" stroke="white" fill="none" stroke-width="2" stroke-linejoin="round">'+svg.split('Printer">')[1].split('</symbol>')[0]+'</g></svg>')).resize(n).png().toFile('web/public/'+n+'.png')
