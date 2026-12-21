from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import urljoin,urlsplit
import requests,json,subprocess,uuid,datetime,hashlib
out=Path('tmp/privacy-handler-source');fixture=json.loads((out/'private-fixture.json').read_text());base='http://127.0.0.1:8193/';node=str(Path('../node-runtime/node-v22.12.0.exe').resolve());run=uuid.uuid4().hex[:8];results=[];forms=[]
def query(sql,params=[]):
 r=subprocess.run([node,str((out/'query.cjs').resolve())],input=json.dumps({'sql':sql,'params':params}),text=True,capture_output=True);assert r.returncode==0,r.stderr;return json.loads(r.stdout)
def fields(form):
 data=[]
 for el in form.find_all(['input','select','textarea']):
  name=el.get('name');typ=el.get('type','')
  if not name or el.has_attr('disabled') or typ in ['submit','button','reset','file'] or (typ in ['radio','checkbox']and not el.has_attr('checked')):continue
  if el.name=='select':
   opts=el.find_all('option',selected=True) or el.find_all('option')[:1]
   data += [(name,o.get('value',o.get_text()))for o in opts]
  else:data.append((name,el.get_text()if el.name=='textarea'else el.get('value','')))
 return data
def login(user):
 s=requests.Session();s.headers.update({'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0','Accept-Language':'en-US'})
 r=s.get(base+'admin.php',params={'target_url':'index.php','action':'login'},timeout=25);f=next(f for f in BeautifulSoup(r.text,'html.parser').find_all('form')if f.find('input',{'name':'username'}));data=dict(fields(f));data.update(username=user['name'],password=user['password']);r=s.post(urljoin(base,f['action']),data=data,timeout=25);assert r.status_code==200 and user['name']in r.text and 'fatal error'not in r.text.lower();return s
for user in fixture['users'][:2]:
 s=login(user)
 for case in fixture['cases']:
  for index,submitted in enumerate([0,1,None]):
   date=datetime.date(2030,3,18)+datetime.timedelta(days=index+(0 if user['level']==1 else 7))
   r=s.get(base+'edit_entry.php',params={'area':case['area'],'room':case['room'],'year':date.year,'month':date.month,'day':date.day,'hour':9,'minute':0},timeout=25);b=BeautifulSoup(r.text,'html.parser');f=next((f for f in b.find_all('form')if 'edit_entry_handler' in f.get('action','')),None);assert f is not None,b.get_text(' ',strip=True)[-250:]
   radios=f.find_all('input',{'name':'private'});form_info={'role':user['level'],'case':case['label'],'submitted':submitted,'privacyInputs':len(radios),'privacyDisabled':bool(radios)and all(x.has_attr('disabled')for x in radios),'checked':[x.get('value')for x in radios if x.has_attr('checked')]};forms.append(form_info)
   assert len(radios)==(2 if case['enabled']else 0)
   if radios:assert form_info['privacyDisabled']==bool(case['mandatory']and user['level']!=2)
   title=f'HTTP {run} {case["label"]} {user["level"]} {submitted}'
   data=[(k,v)for k,v in fields(f)if k not in ['private','name','description']];data += [('name',title),('description','Synthetic authenticated handler comparison'),('save_button','Save')]
   if submitted is not None:data.append(('private',str(submitted)))
   response=s.post(urljoin(base,f['action']),data=data,timeout=35)
   rows=query('SELECT id,name,status,create_by,room_id FROM mrbs_entry WHERE name=?',[title]);assert len(rows)==1,{'title':title,'status':response.status_code,'response':BeautifulSoup(response.text,'html.parser').get_text(' ',strip=True)[-600:]}
   row=rows[0];actual=bool(row['status']&1)
   expected=bool(case['default'])if case['mandatory']and(not case['enabled']or user['level']!=2)else bool(submitted)if case['enabled']else False
   assert actual==expected,{'case':case,'role':user['level'],'submitted':submitted,'actual':actual,'expected':expected}
   assert row['create_by']==user['name']and row['room_id']==case['room']
   results.append({'case':case,'role':'admin'if user['level']==2 else 'employee','submitted':submitted,'entryId':row['id'],'expectedPrivate':expected,'storedPrivate':actual,'status':row['status'],'handlerStatus':response.history[0].status_code if response.history else response.status_code,'finalPath':urlsplit(response.url).path,'confirmedDatabaseWrite':True})
   (out/'handler-results.json').write_text(json.dumps({'run':run,'sourcePin':'87e8b90a77554915cf0386fae1abd343e01969b3','authenticatedLogin':True,'csrfExtractedFromRealForm':True,'mockedSourceFunctions':0,'results':results,'forms':forms},indent=2),encoding='utf-8')
   print('PASS',case['label'],'admin'if user['level']==2 else 'employee','submitted',submitted,'stored',actual,flush=True)
print('Authenticated full-handler truth table:',len(results),'passed',flush=True)
