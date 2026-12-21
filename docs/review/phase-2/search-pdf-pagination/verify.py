from pathlib import Path
import json,re
import pymupdf
from pypdf import PdfReader

directory=Path(__file__).parent
results=[]
for variant in ['before','after']:
 for filename in sorted((directory/variant).glob('*.pdf')):
  pdf=pymupdf.open(filename)
  independent=PdfReader(filename)
  page_rows={}
  current=None
  text=''
  origins=[]
  for page_number,page in enumerate(pdf):
   text+=page.get_text()
   last_y=None
   for block in page.get_text('dict')['blocks']:
    for line in block.get('lines',[]):
     content=''.join(span['text'] for span in line['spans'])
     marker=re.search(r'PaginationRow(\d+)',content)
     if marker: current=int(marker[1])
     if current is not None: page_rows.setdefault(current,set()).add(page_number+1)
     for span in line['spans']:
      x,y=span['origin'];origins.append([page_number+1,x,y,span['size']])
      assert x>=39 and span['bbox'][2]<=page.rect.width-39,(filename,'horizontal clip',span)
      assert y>=39 and y<=page.rect.height-39,(filename,'vertical clip',span)
      if last_y is not None: assert y-last_y>=9.9,(filename,'overlapping line baseline',last_y,y)
      last_y=y
  count=3 if filename.stem=='long-description' else 0 if filename.stem=='empty' else 40
  assert set(page_rows)==set(range(1,count+1)),(filename,'missing rows',page_rows)
  independent_text='\n'.join(page.extract_text() for page in independent.pages)
  for i in range(1,count+1):
   needle=f'PaginationRow{i:02}'
   assert text.count(needle)==1 and independent_text.count(needle)==1,(filename,'duplicate/missing',needle)
  split={str(row):sorted(pages) for row,pages in page_rows.items() if len(pages)>1}
  if variant=='after' and filename.stem!='long-description': assert not split,(filename,'split row',split)
  if filename.stem=='long-description':
   assert len(pdf)>=3 and re.sub(r'\s+',' ',text).count('Long reservation description.')==2200
   assert re.sub(r'\s+',' ',independent_text).count('Long reservation description.')==2200
   assert set(split)=={'2'},(filename,'only oversized row may split',split)
  result={'variant':variant,'file':filename.name,'pages':len(pdf),'rows':count,'splitRows':split,'bothParsersComplete':True,'noLineBaselineOverlapOrMarginClip':True}
  results.append(result)
assert any(row['splitRows'] for row in results if row['variant']=='before' and row['rows']==40),'Negative control must expose old split-row bug'
(directory/'verification.json').write_text(json.dumps({'cases':results,'checksPassed':True},indent=2)+'\n')
print(json.dumps({'cases':len(results),'checksPassed':True,'baselineSplitFiles':[r['file'] for r in results if r['variant']=='before' and r['rows']==40 and r['splitRows']]}))
