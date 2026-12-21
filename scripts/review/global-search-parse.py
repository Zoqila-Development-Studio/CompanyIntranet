from pathlib import Path
import sys,json,csv,io
from bs4 import BeautifulSoup
mode=sys.argv[1];p=Path(sys.argv[2]);root=Path.cwd()/'tmp/phase-review/global-search-acceptance-v2/tmp/global-search-acceptance';assert p.resolve().is_relative_to(root.resolve())
if mode=='csv':result={'rows':list(csv.reader(io.StringIO(p.read_text(encoding='utf-8-sig'))))}
elif mode=='html':
 b=BeautifulSoup(p.read_text(encoding='utf-8'),'html.parser');result={'rows':[[x.get_text()for x in tr.find_all(['th','td'])]for tr in b.select('table tr')],'scriptTags':len(b.find_all('script')),'text':b.get_text(' ',strip=True)}
elif mode=='pdf':
 from pypdf import PdfReader
 import pymupdf as fitz
 reader=PdfReader(p);text='\n'.join(x.extract_text()or''for x in reader.pages);doc=fitz.open(p);screens=[]
 for i,page in enumerate(doc):
  target=p.with_name(p.stem+'-page'+str(i+1)+'.png');page.get_pixmap(matrix=fitz.Matrix(1.4,1.4)).save(target);screens.append(target.name)
 result={'pageCount':len(reader.pages),'text':text,'renderedPages':screens}
else:raise ValueError('Unknown format')
p.with_suffix(p.suffix+'.parsed.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8');print(json.dumps(result))
