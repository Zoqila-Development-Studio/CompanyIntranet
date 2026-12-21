from pathlib import Path
import pymupdf as fitz,json
from PIL import Image,ImageOps,ImageDraw
root=Path('tmp/calendar-print');summary=[];thumbs=[]
for path in root.glob('*.pdf'):
 d=fitz.open(path);text='\n'.join(p.get_text() for p in d)
 assert 'SECRET' not in text and 'FORBIDDEN' not in text,path
 assert 'Reserved times' in text,path
 if 'month-dense' in path.stem:
  assert 'Dense 18' in ' '.join(text.split()),path
 for i,p in enumerate(d):
  pix=p.get_pixmap(matrix=fitz.Matrix(1,1),colorspace=fitz.csGRAY);target=root/f'{path.stem}-page-{i+1}.png';pix.save(target)
  img=Image.open(target).convert('RGB');img.thumbnail((600,440));tile=Image.new('RGB',(620,470),'white');tile.paste(img,((620-img.width)//2,25));ImageDraw.Draw(tile).text((10,5),f'{path.stem} - {i+1}/{len(d)}',fill='black');thumbs.append(tile)
 summary.append({'file':path.name,'pages':len(d),'textCharacters':len(text),'privateAndForbiddenAbsent':True})
for batch in range(0,len(thumbs),6):
 sheet=Image.new('RGB',(1240,470*min(3,(len(thumbs)-batch+1)//2)),(200,200,200))
 for i,tile in enumerate(thumbs[batch:batch+6]):sheet.paste(tile,((i%2)*620,(i//2)*470))
 sheet.save(root/f'contact-{batch//6+1}.png')
(root/'pdf-results.json').write_text(json.dumps(summary,indent=2));print(json.dumps(summary,indent=2))
