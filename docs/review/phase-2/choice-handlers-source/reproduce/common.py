from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import urljoin,urlsplit,parse_qs
import requests,json,subprocess,datetime,uuid,hashlib
root=Path.cwd();out=root/'tmp/phase-review/privacy-search-fix-acceptance/tmp/choice-handler-source';scripts=root/'tmp/phase-review/phase2-parity/docs/review/phase-2/choice-handlers-source/reproduce';fixture=json.loads((out/'private-fixture.json').read_text());base=fixture['base'];node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe';assert base=='http://127.0.0.1:8195/'
def query(sql,params=[]):
 r=subprocess.run([str(node),str(scripts/'query.cjs')],input=json.dumps({'sql':sql,'params':params}),text=True,encoding="utf-8",capture_output=True);assert r.returncode==0,r.stderr;return json.loads(r.stdout)
def fields(form):
 result=[]
 for e in form.find_all(['input','select','textarea']):
  n=e.get('name');t=e.get('type','')
  if not n or e.has_attr('disabled')or t in ['submit','button','reset','file']or(t in ['checkbox','radio']and not e.has_attr('checked')):continue
  if e.name=='select':result.extend((n,x.get('value',x.get_text()))for x in(e.find_all('option',selected=True)or e.find_all('option')[:1]))
  else:result.append((n,e.get_text()if e.name=='textarea'else e.get('value','on'if t in ['radio','checkbox']else'')))
 return result
def login(role):
 user=next(x for x in fixture['users']if x['role']==role);s=requests.Session();s.headers.update({'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0','Accept-Language':'en-US'});r=s.get(base+'admin.php?target_url=index.php&action=login',timeout=25);form=next((f for f in BeautifulSoup(r.text,'html.parser').find_all('form')if f.find('input',{'name':'username'})),None);assert form is not None,BeautifulSoup(r.text,'html.parser').get_text(' ',strip=True)[-500:];data=dict(fields(form));data.update(username=user['name'],password=user['password']);r=s.post(urljoin(base,form['action']),data=data,timeout=25);assert user['name']in r.text and r.status_code==200;return s
if __name__=='__main__':
 s=login('employee');r=s.get(base+'edit_entry.php',params={'area':fixture['area'],'room':fixture['room'],'year':2030,'month':4,'day':1,'hour':9},timeout=25);b=BeautifulSoup(r.text,'html.parser');f=next((f for f in b.find_all('form')if'edit_entry_handler'in f.get('action','')),None);assert f is not None,b.get_text(' ',strip=True)[-500:];(out/'private-initial-form.html').write_text(r.text,encoding='utf-8');print(json.dumps([{'tag':e.name,'name':e.get('name'),'type':e.get('type'),'value':e.get('value'),'list':e.get('list'),'options':[{'value':x.get('value'),'text':x.get_text(),'selected':x.has_attr('selected')}for x in e.find_all('option')]}for e in f.find_all(['input','select','textarea'])if any(k in e.get('name','')for k in fixture['columns'])],indent=2))
