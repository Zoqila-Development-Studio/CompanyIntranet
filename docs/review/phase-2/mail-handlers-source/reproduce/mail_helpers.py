from common import *
import uuid,time,email,email.policy,email.utils,re,os
previous=json.loads((out/'workflow-results.json').read_text())if(out/'workflow-results.json').exists()else None
run=previous['run']if previous else uuid.uuid4().hex[:8];checks=previous['results']if previous else[];sessions={role:login(role)for role in ['admin','employee','viewer']};actors={u['role']:u['name']for u in fixture['users']};date0=datetime.date(2033,1,1)+datetime.timedelta(days=query('SELECT COUNT(*) n FROM mrbs_entry')[0]['n']*5);configure()
if previous:date0=datetime.datetime.fromtimestamp(previous['results'][0]['row']['start_time'],datetime.timezone(datetime.timedelta(hours=2))).date()
def snapshot():return {'entries':query('SELECT * FROM mrbs_entry ORDER BY id'),'repeats':query('SELECT * FROM mrbs_repeat ORDER BY id')}
def count():return len(list((out/'smtp').glob('message-*.eml')))
def inspect(path):
 message=email.message_from_bytes(path.read_bytes(),policy=email.policy.default);plain=[];html=[];calendars=[];types=[]
 for part in message.walk():
  kind=part.get_content_type();types.append(kind)
  if part.is_multipart():continue
  payload=part.get_payload(decode=True)or b'';text=payload.decode(part.get_content_charset()or'utf-8','replace')
  if kind=='text/plain':plain.append(text)
  if kind=='text/html':html.append(text)
  if kind in ['text/calendar','application/ics']:
   unfolded=re.sub(r'\r?\n[ \t]','',text);calendars.append({'type':kind,'methodParameter':part.get_param('method'),'filename':part.get_filename(),'content':unfolded,'sha256':hashlib.sha256(payload).hexdigest()})
 return {'message':path.name,'from':email.utils.getaddresses(message.get_all('From',[])),'to':email.utils.getaddresses(message.get_all('To',[])),'cc':email.utils.getaddresses(message.get_all('Cc',[])),'replyTo':email.utils.getaddresses(message.get_all('Reply-To',[])),'subject':str(message.get('Subject','')),'autoSubmitted':str(message.get('Auto-Submitted','')),'types':types,'plain':'\n'.join(plain),'html':'\n'.join(html),'calendars':calendars}
def received(before,expected=1):
 for _ in range(35):
  if count()>=before+expected:break
  time.sleep(.1)
 if expected==0:time.sleep(.25)
 files=sorted((out/'smtp').glob('message-*.eml'))[before:];assert len(files)==expected,('mail count',expected,len(files));return[inspect(path)for path in files]
def request_calendar(message,method='REQUEST'):
 assert message['autoSubmitted']=='auto-generated';assert {part['type']for part in message['calendars']}=={'text/calendar','application/ics'}
 for part in message['calendars']:assert 'METHOD:'+method in part['content']
 return message['calendars'][0]['content']
def record(case,**details):
 checks.append({'case':case,'settings':dict(settings),**details});(out/'workflow-results.json').write_text(json.dumps({'pin':fixture['pin'],'run':run,'actualAuthenticatedHandlers':True,'actualPhpMailerSmtp':True,'transportStub':False,'results':checks},indent=2)+'\n',encoding='utf-8');print('PASS',case,flush=True)
def create(key,day,role='employee',expected=1,**changes):
 sessions[role]=login(role)
 response,form,data=booking_form(sessions[role],str(date0+datetime.timedelta(days=day)));data.update(name=f'MailRun {run} {key}',description='Original mail description',save_button='Save');data.update(changes);capture(key+'-form',response,data);existing=rows(data['name']);before=count();response=None if existing else submit(sessions[role],key,data);messages=([inspect(path)for path in sorted((out/'smtp').glob('message-*.eml'))if inspect(path)['subject']==data['name']][-1:]if expected else[])if existing else received(before,expected);saved=existing or rows(data['name']);assert len(saved)>=1,(key,response.status_code,BeautifulSoup(response.text,'html.parser').get_text(' ',strip=True)[-700:]);return saved,messages,form
def view_form(role,row,action,handler=None):
 response=sessions[role].get(base+'view_entry.php',params={'id':row['id']},timeout=25);soup=BeautifulSoup(response.text,'html.parser')
 if action in ['more_info','reject']:
  button=next(form for form in soup.find_all('form')if form.find('input',{'name':'action','value':action}));data=dict(fields(button));capture(action+'-button',response,data);response=sessions[role].post(urljoin(base,button['action']),data=data,timeout=30);soup=BeautifulSoup(response.text,'html.parser')
 forms=[form for form in soup.find_all('form')if(handler is None or handler in form.get('action',''))and((form.find('input',{'name':'action','value':action}))or(action=='delete'and'del_entry'in form.get('action','')))];capture(action+'-form-response',response);assert forms,(action,soup.get_text(' ',strip=True)[-800:]);form=forms[0];data=dict(fields(form));capture(action+'-form',response,data);return form,data
def action(role,row,key,action,note='',expected=1):
 form,data=view_form(role,row,action,'del_entry'if action in ['delete','reject']else'approve_entry_handler');data['note']=note;before=count();response=sessions[role].post(urljoin(base,form['action']),data=data,timeout=40);capture(key,response,data);return received(before,expected)
