from reportlab.pdfgen.canvas import Canvas
from reportlab.lib.pdfencrypt import StandardEncryption
from PIL import Image,ImageDraw
from docx import Document
from openpyxl import Workbook
import os
from pathlib import Path
folder=Path(__file__).resolve().parents[3]/'build/qa'
folder.mkdir(parents=True,exist_ok=True)
os.chdir(folder)
for name,n,w,h in [('one',1,595,842),('multi',3,842,595),('forty',40,300,200),('over',41,300,200),('thin',1,100,600),('long',1,100,400),('blank',1,500,700),('lock',1,500,700)]:
 c=Canvas(name+'.pdf',pagesize=(w,h),encrypt=StandardEncryption('abc') if name=='lock' else None)
 for i in range(n):
  if name!='blank':
   c.setFont('Helvetica',22)
   c.drawString(10,h-32,'Page '+str(i+1))
   c.rect(8,10,10+i,20,fill=1)
  c.showPage()
 c.save()
for name,w,h in [('sample',480,320),('portrait',320,480),('wide',3000,100),('tall',100,3000),('large',4032,3024),('white',300,300),('tiny',1,1)]:
 im=Image.new('RGB',(w,h),'white')
 if name!='white':
  d=ImageDraw.Draw(im)
  d.rectangle((0,0,w//3,h//2),fill='black')
  d.ellipse((w//3,h//3,w,h),fill='#777777')
 im.save(name+'.png')
 if name=='sample':
  for ext in ['jpg','webp','gif','bmp']:im.save('sample.'+ext)
  exif=Image.Exif();exif[274]=6;im.save('exif.jpg',exif=exif)
  im.putalpha(128);im.save('alpha.png')
doc=Document()
doc.add_heading('Привет MiniPrint',1)
t=doc.add_table(rows=2,cols=2)
t.cell(0,0).text='Лосось'
doc.add_picture('sample.png')
doc.add_page_break()
doc.add_paragraph('Вторая страница 123')
doc.save('word.docx')
w=Workbook()
for i,s in enumerate([w.active,w.create_sheet('Второй')]):
 s['A1']='Продукт '+str(i)
 s['A2']=345+i
 s['B2']='=A2*2'
 s.merge_cells('A3:C3')
 s['A3']='Тест печати'
w.save('excel.xlsx')
for ext in ['png','pdf','docx','xlsx','txt']:
 open('bad.'+ext,'wb').write(b'not a file')
open('big.pdf','wb').truncate(20000001)
