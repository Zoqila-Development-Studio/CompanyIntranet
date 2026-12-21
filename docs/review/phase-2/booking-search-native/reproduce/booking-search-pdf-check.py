from pathlib import Path
from pypdf import PdfReader
import pymupdf,json
out=Path('tmp/booking-search-pdf-after');results=[]
for p in out.glob('*.pdf'):
 reader=PdfReader(p);pages=[page.extract_text() or '' for page in reader.pages];text='\n'.join(pages);p.with_suffix('.txt').write_text(text,encoding='utf-8');assert 'hidden private' not in text and 'Synthetic private/detail sentinel' not in text
 count=16 if p.stem.startswith('search16') else 33 if p.stem=='search33-portrait' else None
 if count:
  for n in range(1,count+1):
   title='Brief description: NeedleAlpha '+str(n).zfill(2);note='Description: Description '+str(n).zfill(2)
   titlePages=[i for i,page in enumerate(pages) if title in page];notePages=[i for i,page in enumerate(pages) if note in page];assert len(titlePages)==1 and titlePages==notePages,(p.name,n,titlePages,notePages)
  assert all(h in text for h in ['Brief description:','Created by:','Start time:','Description:'])
 if p.stem=='availability-private-report':assert 'Busy' in text and 'Other organiser' not in text
 if p.stem=='private-search-empty':assert 'NeedleAlpha' not in text
 if p.stem=='ordinary-report':assert 'title: NeedleAlpha' in text and 'Brief description:' not in text
 doc=pymupdf.open(p);spans=[]
 for i,page in enumerate(doc):
  page.get_pixmap(matrix=pymupdf.Matrix(1.2,1.2)).save(out/(p.stem+'-page-'+str(i+1)+'.png'))
  for block in page.get_text('dict')['blocks']:
   for line in block.get('lines',[]):
    for span in line['spans']:spans.append({'page':i+1,'text':span['text'],'bbox':span['bbox']})
 results.append({'file':p.name,'pages':len(pages),'rowsQualifiedWhole':count,'privateSentinelsAbsent':True,'ordinaryRawLabelsPreserved':p.stem=='ordinary-report'})
 (out/(p.stem+'-spans.json')).write_text(json.dumps(spans,indent=2),encoding='utf-8')
(out/'layout-results.json').write_text(json.dumps(results,indent=2),encoding='utf-8');print(json.dumps(results))
