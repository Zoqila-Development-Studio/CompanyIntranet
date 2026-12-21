from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import urljoin
import requests,json,subprocess,datetime,hashlib
root=Path.cwd();out=root/'tmp/phase-review/mail-handler-baseline/tmp/mail-source';scripts=root/'tmp/phase-review/mail-handler-baseline/docs/review/phase-2/mail-handlers-source/reproduce';fixture=json.loads((out/'private-fixture.json').read_text());base=fixture['base'];node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe';assert base=='http://127.0.0.1:8198/'
secrets=[u['password']for u in fixture['users']];events=json.loads((out/'http-events.json').read_text())if(out/'http-events.json').exists()else[]
def db(request):
 result=subprocess.run([str(node),str(scripts/'db.cjs')],input=json.dumps(request),text=True,encoding='utf-8',capture_output=True);assert result.returncode==0,result.stderr;return json.loads(result.stdout)if result.stdout else None
def query(sql,params=[]):return db({'sql':sql,'params':params})
def fields(form):
 result=[]
 for element in form.find_all(['input','select','textarea']):
  name=element.get('name');kind=element.get('type','')
  if not name or element.has_attr('disabled')or kind in ['submit','button','reset','file']or(kind in ['checkbox','radio']and not element.has_attr('checked')):continue
  if element.name=='select':result.extend((name,item.get('value',item.get_text()))for item in(element.find_all('option',selected=True)or element.find_all('option')[:1]))
  else:result.append((name,element.get_text()if element.name=='textarea'else element.get('value','on'if kind in ['radio','checkbox']else'')))
  if 'token'in name.lower()or'csrf'in name.lower():secrets.extend(v for n,v in result if n==name)
 return result
def sanitized(text):
 for secret in sorted(set(secrets),key=len,reverse=True):
  if len(secret)>8:text=text.replace(secret,'[REDACTED-CREDENTIAL]')
 return text
def capture(label,response,data=None):
 for cookie in response.cookies:secrets.append(cookie.value)
 body=sanitized(response.text);name=f'{len(events)+1:02d}-{label}';(out/'evidence'/f'{name}.html').write_bytes(body.encode('utf-8'));event={'case':label,'requestMethod':response.request.method,'url':response.url,'status':response.status_code,'redirects':[{'status':r.status_code,'location':r.headers.get('Location')}for r in response.history],'sentFields':{k:('[REDACTED-CREDENTIAL]'if'token'in k.lower()or'csrf'in k.lower()else v)for k,v in(data or {}).items()},'responseFile':name+'.html','responseSha256':hashlib.sha256(body.encode()).hexdigest()};events.append(event);(out/'http-events.json').write_text(json.dumps(events,indent=2)+'\n',encoding='utf-8');return event
def login(role):
 user=next(u for u in fixture['users']if u['role']==role);session=requests.Session();session.headers.update({'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0','Accept-Language':'en-US'});response=session.get(base+'admin.php?target_url=index.php&action=login',timeout=25);form=next(f for f in BeautifulSoup(response.text,'html.parser').find_all('form')if f.find('input',{'name':'username'}));data=dict(fields(form));data.update(username=user['name'],password=user['password']);response=session.post(urljoin(base,form['action']),data=data,timeout=25);assert user['name']in response.text and response.status_code==200
 for cookie in session.cookies:secrets.append(cookie.value)
 return session
settings={'admin_on_bookings':True,'area_admin_on_bookings':True,'room_admin_on_bookings':True,'booker':True,'book_admin_on_approval':True,'on_new':True,'on_change':True,'on_delete':True,'disabled':False,'details':True,'html':True,'icalendar':True,'allow_no_mail':False,'allow_admins_no_mail':False,'no_mail_default':False,'use_from_for_all_mail':False,'treat_cc_as_to':False,'cc':''}
def configure(**changes):
 settings.update(changes);text='<?php\n'+''.join("$mail_settings['"+key+"']="+('true'if value is True else'false'if value is False else"'"+str(value).replace("'","\\'")+"'")+';\n'for key,value in settings.items());(out/'runtime/web/mail-review.inc.php').write_text(text,encoding='utf-8');return dict(settings)
def booking_form(session,date='2031-01-01',hour=9,**params):
 date=datetime.date.fromisoformat(date);arguments={'area':fixture['area'],'room':fixture['rooms'][0],'year':date.year,'month':date.month,'day':date.day,'hour':hour,'minute':0,**params};response=session.get(base+'edit_entry.php',params=arguments,timeout=25);form=next((f for f in BeautifulSoup(response.text,'html.parser').find_all('form')if'edit_entry_handler'in f.get('action','')),None);assert form is not None,BeautifulSoup(response.text,'html.parser').get_text(' ',strip=True)[-800:];data=dict(fields(form));return response,form,data
def submit(session,label,data,ajax=False):
 response=session.post(base+'edit_entry_handler.php',data=data,headers={'X-Requested-With':'XMLHttpRequest'}if ajax else{},timeout=40);capture(label,response,data);return response
def rows(title):return query('SELECT * FROM mrbs_entry WHERE name=? ORDER BY id',[title])
