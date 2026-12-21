from pathlib import Path
import requests,json,hashlib,re
from bs4 import BeautifulSoup
from urllib.parse import urljoin,urlsplit,parse_qs
out=Path('tmp/calendar-overviews-source');f=json.loads((out/'private-fixture.json').read_text());base=f['base'];config=out/'runtime/web/config.inc.php';initial=config.read_bytes();checks=[];responses=[]
def login(role):
 s=requests.Session();s.headers['User-Agent']='Mozilla/5.0 Edge/159.0';u=next(x for x in f['users']if x['role']==role);r=s.get(base+'admin.php?target_url=index.php&action=login',timeout=30);form=next(x for x in BeautifulSoup(r.text,'html.parser').find_all('form')if x.find('input',{'name':'username'}));data={x['name']:x.get('value','')for x in form.find_all('input')if x.get('name')};data.update(username=u['name'],password=u['password']);r=s.post(urljoin(base,form['action']),data=data,timeout=30);assert u['name']in r.text;return s
viewer=login('viewer');admin=login('admin')
def calendar(session,a,view,force=False):
 r=session.get(base+'index.php',params={'view':view,'view_all':1,'page_date':'2030-01-07','area':a['id'],'room':a['rooms'][0]},timeout=30);assert r.status_code==200;b=BeautifulSoup(r.text,'html.parser');t=b.select_one('table.all_rooms');assert t is not None,b.get_text(' ',strip=True)[-300:];heads=t.select('thead tr')[0].select('th[data-date]');dates=[x['data-date']for x in heads];assert dates and all(__import__('datetime').date.fromisoformat(d).weekday()<5 for d in dates);assert len(dates)==(5 if view=='week' else 23);rows=t.select('tbody > tr');assert len(rows)==2;assert t.tfoot and len(t.tfoot.select('tr'))==2;vals=[]
 for ri,tr in enumerate(rows):
  labels=tr.find_all('th',recursive=False);assert len(labels)==2
  for lab in labels:
   q=parse_qs(urlsplit(lab.a['href']).query);assert q['view']==[view]and q['view_all']==['0']
  cells=tr.find_all('td',recursive=False);assert len(cells)==len(dates)
  for date,td in zip(dates,cells):
   anchors=td.find_all('a',recursive=False);assert len(anchors)==1;link=anchors[0];q=parse_qs(urlsplit(link['href']).query);runs=[{'units':int(re.match(r'flex:\s*(\d+)',x['style'])[1]),'text':x.get_text(),'classes':x.get('class',[])}for x in link.find_all('div',recursive=False)];assert runs
   single=a['name']in ['Clock single','Period single'];occupied=ri==0 and date=='2030-01-07';expected='index.php'if force or not single else 'view_entry.php'if occupied else'edit_entry.php';assert urlsplit(link['href']).path==expected,(a['name'],view,date,link['href']);
   if expected=='index.php':assert q['view']==['day']and q['view_all']==['1']
   assert all('Private overview'not in x['text']for x in runs)if session is viewer else True
   if date=='2030-01-07':vals.append({'room':a['rooms'][ri],'date':date,'href':link['href'],'runs':runs})
 responses.append({'area':a['id'],'name':a['name'],'view':view,'forcedDay':force,'role':'viewer'if session is viewer else'admin','dates':dates,'mondayCells':vals,'timelineSlots':json.loads(t.thead.get('data-slots','null'))});return vals
try:
 for a in f['areas']:
  for view in ['week','month']:
   vals=calendar(viewer,a,view);counts={'Clock four':4,'Clock single':1,'Period three':3,'Period single':1,'Overnight four':4,'Fractional second':3};assert sum(x['units']for x in vals[0]['runs'])==counts[a['name']];assert any(x['text']for x in vals[0]['runs']) and all(not x['text']for x in vals[1]['runs'])
   checks.append(a['name']+' '+view+': room/date occupancy, normal scheduling runs, hidden days, repeated labels, room-view retention, exact cell destination, private redaction')
 for a in [f['areas'][0],f['areas'][2]]:
  vals=calendar(admin,a,'week');assert vals[0]['runs'][0]['text']=='Private overview '+str(a['id']);checks.append(a['name']+': owner/admin permitted private title in actual calendar')
 config.write_bytes(initial.replace(b'$view_all_always_go_to_day_view=false;',b'$view_all_always_go_to_day_view=true;'))
 for a in [f['areas'][1],f['areas'][3]]:
  for view in ['week','month']:calendar(viewer,a,view,True);checks.append(a['name']+' '+view+': forced Day supersedes single-slot direct create/details')
finally:
 config.write_bytes(initial)
 assert hashlib.sha256(config.read_bytes()).hexdigest()==f['configHash']
 (out/'http-results.json').write_text(json.dumps({'sourcePin':'87e8b90a77554915cf0386fae1abd343e01969b3','checks':checks,'count':len(checks),'responses':responses,'configRestored':True,'productModified':False,'productionRequests':0},indent=2),encoding='utf8')
print(json.dumps({'passed':len(checks),'responses':len(responses),'configRestored':True}))
