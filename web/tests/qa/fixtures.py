from PIL import Image,ImageDraw
import os
from pathlib import Path
folder=Path(__file__).resolve().parents[3]/'build/qa'
folder.mkdir(parents=True,exist_ok=True)
os.chdir(folder)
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
for ext in ['png','txt']:
 open('bad.'+ext,'wb').write(b'not a file')
