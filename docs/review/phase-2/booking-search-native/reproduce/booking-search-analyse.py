from pathlib import Path
from PIL import Image,ImageChops,ImageDraw
import json
r=[]
for run in sorted(Path('tmp/screenshot-loop').iterdir()):
 if not (run/'summary.json').exists():continue
 s=json.loads((run/'summary.json').read_text());frames=[]
 for engine in ['playwright','puppeteer']:
  a=Image.open(run/(engine+'-loop-01.png')).convert('RGB');b=Image.open(run/(engine+'-loop-02.png')).convert('RGB');diff=ImageChops.difference(a,b);diff.save(run/(engine+'-diff.png'));count=sum(any(v) for v in diff.getdata());maximum=max(v for px in diff.getdata() for v in px);r.append({'run':run.name,'engine':engine,'viewport':s['viewport'],'changedPixels':count,'maxChannelDelta':maximum})
  for index in [1,2]:
   im=Image.open(run/(engine+'-loop-0'+str(index)+'.png')).convert('RGB');im.thumbnail((420,520));canvas=Image.new('RGB',(440,550),'#aaa');canvas.paste(im,(10,25));ImageDraw.Draw(canvas).text((10,5),engine+' '+str(index),fill='black');frames.append(canvas)
 sheet=Image.new('RGB',(880,1100),'white')
 for i,im in enumerate(frames):sheet.paste(im,((i%2)*440,(i//2)*550))
 sheet.save(run/'contact-sheet.png')
 for line in (run/'console.jsonl').read_text(encoding='utf-8').splitlines():assert json.loads(line)['type'] not in ['error','pageerror']
 assert not (run/'http-errors.jsonl').exists()
Path('tmp/booking-search-loop-analysis.json').write_text(json.dumps(r,indent=2));assert len(r)==6;print(json.dumps(r))
