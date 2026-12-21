from pathlib import Path
from bs4 import BeautifulSoup
from urllib.parse import urljoin,urlsplit,parse_qs
import json,requests,subprocess,datetime,hashlib,collections
main=Path.cwd();packet=main/'tmp/phase-review/phase2-parity/docs/review/phase-2/search-ui-readonly';out=main/'tmp/phase-review/privacy-search-fix-acceptance/tmp/search-ui-readonly';fixture=json.loads((out/'private-fixture.json').read_text(encoding='utf-8'));node=main/'tmp/phase-review/node-runtime/node-v22.12.0.exe';base='http://127.0.0.1:8193/'
assert fixture['base']==base
checks=[];observations=[]
def query(sql,params=[]):
 r=subprocess.run([str(node),str(packet/'query-readonly.cjs')],input=json.dumps({'sql':sql,'params':params}),capture_output=True,text=True);assert r.returncode==0,r.stderr;return json.loads(r.stdout)
def fields(form):
 result=[]
 for el in form.find_all(['input','select','textarea']):
  name=el.get('name');typ=el.get('type','')
  if not name or el.has_attr('disabled')or typ in ['submit','button','reset','file']or(typ in ['radio','checkbox']and not el.has_attr('checked')):continue
  if el.name=='select':result.extend((name,o.get('value',o.get_text()))for o in(el.find_all('option',selected=True)or el.find_all('option')[:1]))
  else:result.append((name,el.get_text()if el.name=='textarea'else el.get('value','on'if typ in ['checkbox','radio']else'')))
 return result
def ids(body):
 result=[]
 table=body.find('table',id='search_results')
 if table:
  for row in table.select('tbody tr'):
   a=next((a for a in row.find_all('a')if'view_entry.php'in a.get('href','')),None)
   if a:result.append(int(parse_qs(urlsplit(urljoin(base,a['href'])).query)['id'][0]))
 return result
session=requests.Session();session.headers.update({'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36 Edg/159.0.0.0','Accept-Language':'en-US'})
r=session.get(base+'admin.php?target_url=index.php&action=login',timeout=20);form=next(f for f in BeautifulSoup(r.text,'html.parser').find_all('form')if f.find('input',{'name':'username'}));data=dict(fields(form));data.update(username=fixture['user']['name'],password=fixture['user']['password']);r=session.post(urljoin(base,form['action']),data=data,timeout=20);assert r.status_code==200 and fixture['user']['name']in r.text
r=session.get(base+'search.php',timeout=20);body=BeautifulSoup(r.text,'html.parser');form=body.find('form',id='search_form');assert form is not None
controls=[{'name':e.get('name'),'type':e.get('type'), 'label':e.get('aria-label')}for e in form.find_all(['input','select'])if e.get('name')not in ['csrf_token']];names={c['name']for c in controls};assert 'search_str'in names and'from_date'in names and'owner'not in names and'type'not in names
checks.append('Actual authenticated Search form has free text and optional From date, with no dedicated creator/type field')
core=json.loads((main/'tmp/phase-review/phase2-parity/docs/review/phase-2/privacy-handlers-source/save-results.json').read_text(encoding='utf-8'));term='HTTP '+core['run'];allRows=query('SELECT e.id,e.name,e.description,e.create_by,e.type,e.start_time,e.end_time,e.status,e.room_id,a.id area_id,a.private_override FROM mrbs_entry e JOIN mrbs_room r ON r.id=e.room_id JOIN mrbs_area a ON a.id=r.area_id WHERE e.name LIKE ? ORDER BY e.start_time,e.id',[term+'%']);assert len(allRows)==48;expected=[x for x in allRows if not(x['status']&1)]
assert len(expected)>20;expectedIds={x['id']for x in expected};token=dict(fields(form));searchData={**token,'search_str':term,'from_date':''}
seen=[]
for pos in range(0,len(expected),20):
 r=session.post(base+'search.php',data={**searchData,'search_pos':pos},timeout=25);b=BeautifulSoup(r.text,'html.parser');actual=ids(b);assert len(actual)==min(20,len(expected)-pos);assert set(actual)<=expectedIds;seen.extend(actual);observations.append({'mode':'legacy','offset':pos,'count':len(actual),'entryIds':actual,'httpStatus':r.status_code,'responseSha256':hashlib.sha256(r.content).hexdigest(),'navigationText':b.find(id='record_numbers').get_text(' ',strip=True)if b.find(id='record_numbers')else None})
assert len(set(seen))==len(expected) and set(seen)==expectedIds
checks.append('Actual non-Ajax pages use20 records and enumerate every currently permitted match without private records')
r=session.post(base+'search.php?area=1&room=1',data={**searchData,'datatable':1},headers={'X-Requested-With':'XMLHttpRequest'},timeout=25);ajax=r.json();assert len(ajax['aaData'])==len(expected)
ajaxIds=[]
for cells in ajax['aaData']:
 assert len(cells)==4;a=BeautifulSoup(cells[0],'html.parser').find('a');ajaxIds.append(int(parse_qs(urlsplit(urljoin(base,a['href'])).query)['id'][0]))
assert set(ajaxIds)==expectedIds;assert len({x['room_id']for x in expected})==7
checks.append('Actual Ajax returns all filtered matches across seven permitted rooms (the eighth contains only private matches), ignoring selected calendar area/room and legacy pagination')
for fromDate in ['2030-03-19','2035-01-01','2030-02-30']:
 r=session.post(base+'search.php',data={**searchData,'from_date':fromDate,'datatable':1},headers={'X-Requested-With':'XMLHttpRequest'},timeout=25);rows=r.json()['aaData'];actual={int(parse_qs(urlsplit(urljoin(base,BeautifulSoup(c[0],'html.parser').find('a')['href'])).query)['id'][0])for c in rows}
 try:threshold=datetime.datetime.combine(datetime.date.fromisoformat(fromDate),datetime.time.min,tzinfo=datetime.timezone(datetime.timedelta(hours=2))).timestamp();wanted={x['id']for x in expected if x['end_time']>threshold}
 except ValueError:wanted=expectedIds
 assert actual==wanted,(fromDate,actual,wanted);observations.append({'fromDate':fromDate,'matches':len(actual),'endStrictlyAfterLocalMidnight':True,'invalidDateIgnored':fromDate=='2030-02-30','httpStatus':r.status_code})
checks.append('Actual From filter uses end strictly after area-default local midnight; omitted/invalid date removes the lower bound and future date returns zero')
for q in ['reviewemployee','External']:
 r=session.post(base+'search.php',data={**searchData,'search_str':q,'datatable':1},headers={'X-Requested-With':'XMLHttpRequest'},timeout=25);rows=r.json()['aaData'];expectedAll=query('SELECT name,description,create_by,status FROM mrbs_entry');wanted=[x for x in expectedAll if not(x['status']&1)and any(q.lower()in str(x[k]or'').lower()for k in ['name','description','create_by'])];assert len(rows)==len(wanted);observations.append({'query':q,'sourceMatches':len(rows),'expectedFromActualNameDescriptionCreator':len(wanted)})
checks.append('Actual creator-username text search works; the type display label is not an independent source Search criterion')
r=session.post(base+'search.php',data={**searchData,'ics':1},timeout=25);ics=r.text;assert r.status_code==200 and'BEGIN:VCALENDAR'in ics;assert ics.count('BEGIN:VEVENT')==len(expected);assert'attachment'in r.headers.get('Content-Disposition','');assert'CLASS:PRIVATE'not in ics;publicNames={x['name']for x in expected}
for x in allRows:
 escaped=x['name'].replace('\\','\\\\').replace(',','\\,').replace(';','\\;');assert(escaped in ics)==(x['name']in publicNames)
(out/'search-public.ics').write_text(ics,encoding='utf-8');checks.append('Actual source Search ICS exports the entire authorised result set rather than one page, with private entries excluded')
# Deliberately direct read-only Ajax/ICS empty requests qualify an endpoint quirk,
# separately from the required ordinary UI field.
allPublic=query("SELECT e.id FROM mrbs_entry e JOIN mrbs_room r ON r.id=e.room_id JOIN mrbs_area a ON a.id=r.area_id WHERE a.private_override='public' OR (a.private_override='none' AND e.status&1=0)")
r=session.post(base+'search.php',data={**searchData,'search_str':'','datatable':1},headers={'X-Requested-With':'XMLHttpRequest'},timeout=25);emptyRows=r.json()['aaData'];assert len(emptyRows)==len(allPublic)
r=session.post(base+'search.php',data={**searchData,'search_str':'','ics':1},timeout=25);assert r.text.count('BEGIN:VEVENT')==len(allPublic)
observations.append({'mode':'direct-empty-Ajax-and-ICS','matches':len(allPublic),'ordinaryUIRequiresNonemptyKeyword':True,'endpointQuirkNotRecommendedNativeRequirement':True})
checks.append('Direct empty Ajax and ICS requests return every privacy-permitted entry although ordinary Search UI requires a keyword')
result={'sourcePin':core['sourcePin'],'accountId':fixture['user']['id'],'accountUsage':'new level1 fixture; search/read/export only','checks':checks,'observations':observations,'controls':controls,'query':term,'matchingPublicRecords':len(expected),'matchingPrivateExcluded':len(allRows)-len(expected),'matchingAreaCount':len({x['area_id']for x in expected}),'sourceRecordsWritten':0,'sourceConfigChanges':0,'productionRequests':0};(out/'http-results.json').write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8');print('Source Search HTTP',len(checks),'groups pass; public',len(expected),'private excluded',len(allRows)-len(expected))
