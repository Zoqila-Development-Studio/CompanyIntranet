from pathlib import Path
import urllib.request,urllib.parse,urllib.error,json,hashlib,re,subprocess,html
root=Path.cwd();out=root/'tmp/phase-review/calendar-url-readonly';out.mkdir(parents=True,exist_ok=True);source=root/'tmp/phase-review/mrbs';pin='87e8b90a77554915cf0386fae1abd343e01969b3';assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=source,text=True).strip()==pin
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php'])
base={'view':'week','area':1,'room':1,'year':2030,'month':1,'day':14,'view_all':0}
cases=[]
def add(name,query,**meta):cases.append(dict(name=name,query=query,**meta))
def patch(name,**kw):q=base.copy();q.update(kw);add(name,q)
add('default-context',{});add('date-components-only',{'year':2030,'month':1,'day':14});patch('explicit-date')
patch('page-date-wins',page_date='2030-02-16');patch('empty-page-date-keeps-trio',page_date='');patch('malformed-page-date-keeps-trio',page_date='not-a-date');patch('partial-page-date-keeps-trio',page_date='2030-02');patch('overflow-page-date-normalizes',page_date='2030-02-31');patch('unpadded-page-date-accepted',page_date='2030-2-3')
for name,q in [('partial-day',{'day':14}),('partial-month-year',{'month':1,'year':2030}),('zero-day',{'year':2030,'month':1,'day':0}),('zero-year',{'year':0,'month':1,'day':14})]:add(name,q)
patch('overflow-trio-normalizes',year=2030,month=13,day=33);patch('valid-page-date-no-trio',page_date='2031-03-04',year='',month='',day='')
patch('negative-room-all',room=-1);patch('explicit-all',view_all=1);patch('nonbinary-all',view_all=2);patch('negative-all',view_all=-1);patch('text-all-coerces-zero',view_all='true');patch('numeric-prefix-room',room='1xyz');patch('zero-area-room-fall-back',area=0,room=0)
patch('room-without-area-keeps-default-area',area='',room=1);patch('mismatched-area-room',area=2,room=1);patch('one-room-suppresses-all',area=2,room=3,view_all=1);patch('negative-room-after-one-room-suppression',area=2,room=-3,view_all=0)
patch('unknown-room',room=999999);patch('unknown-area',area=999999,room=1);patch('negative-area',area=-1,room=1);patch('day-ignores-selected-room',view='day',room=3);patch('year-direct',view='year');patch('invalid-view',view='fortnight');patch('empty-view',view='');patch('wrong-case-view',view='Day')
patch('kiosk-present-overrides-date-view',view='month',page_date='2030-02-16',kiosk='room')
results=[]
for c in cases:
 q=dict(c['query'],refresh=1);url='http://127.0.0.1:8187/index.php?'+urllib.parse.urlencode(q);req=urllib.request.Request(url,headers={'Accept-Language':'en-US'})
 try:
  response=urllib.request.urlopen(req,timeout=25);status=response.status;body=response.read().decode('utf-8');header_date=response.headers.get('Date')
 except urllib.error.HTTPError as error:status=error.code;body=error.read().decode('utf-8',errors='replace');header_date=error.headers.get('Date')
 try:data=json.loads(body)
 except json.JSONDecodeError:data=None
 if data:
  inner=data.get('inner_html','');r={'name':c['name'],'query':c['query'],'status':status,'context':data.get('context'),'heading':html.unescape(re.sub('<[^>]+>','',data.get('date_heading',''))),'emptySchedule':'data-empty=1'in inner,'roomLabels':[s for s in ['Room A','Room B','Room C','Room D']if s in inner],'knownPublicBookings':[s for s in ['Team Standup','Board Meeting','Training']if s in inner],'innerSha256':hashlib.sha256(inner.encode()).hexdigest()}
 else:r={'name':c['name'],'query':c['query'],'status':status,'context':None,'json':False,'invalidDateNotice':"Invalid page_date"in body,'invalidViewError':bool(re.search('Invalid view|Unknown view',body)),'responseSha256':hashlib.sha256(body.encode()).hexdigest(),'responseBytes':len(body.encode())}
 r['serverDate']=header_date;results.append(r)
(out/'raw-http-results.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf-8')
by={r['name']:r for r in results};ctx=lambda name:by[name]['context']
assert ctx('explicit-date')['pageDate']=='2030-01-14'
assert ctx('page-date-wins')['pageDate']=='2030-02-16'and ctx('empty-page-date-keeps-trio')['pageDate']=='2030-01-14'
assert ctx('overflow-page-date-normalizes')['pageDate']=='2030-03-03'and ctx('unpadded-page-date-accepted')['pageDate']=='2030-02-03'
today=ctx('default-context')['pageDate'];assert all(ctx(name)['pageDate']==today for name in ['partial-day','partial-month-year','zero-day','zero-year'])
assert ctx('overflow-trio-normalizes')['pageDate']=='2031-02-02'and ctx('valid-page-date-no-trio')['pageDate']=='2031-03-04'
assert ctx('negative-room-all')['room']==1 and ctx('negative-room-all')['view_all']==1
assert ctx('one-room-suppresses-all')['view_all']==0 and ctx('negative-room-after-one-room-suppression')['view_all']==1
assert ctx('mismatched-area-room')['area']==2 and ctx('mismatched-area-room')['room']==1
assert ctx('room-without-area-keeps-default-area')['area']==ctx('default-context')['area'] and ctx('room-without-area-keeps-default-area')['room']==1
assert ctx('text-all-coerces-zero')['view_all']==0 and ctx('nonbinary-all')['view_all']==2 and ctx('negative-all')['view_all']==-1 and ctx('numeric-prefix-room')['room']==1
assert ctx('unknown-room')['room']==999999 and by['unknown-room']['emptySchedule']
assert all(by[name]['context']is None for name in ['invalid-view','empty-view','wrong-case-view'])
assert ctx('kiosk-present-overrides-date-view')['view']=='day'and ctx('kiosk-present-overrides-date-view')['pageDate']!= '2030-02-16'
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
(out/'http-results.json').write_text(json.dumps({'sourceCommit':pin,'scope':'Actual anonymous read-only HTTP GET refresh contexts; no browser or source/native record/settings writes','caseCount':len(results),'configurationSha256':hashlib.sha256(before).hexdigest(),'sourceConfigurationUnchanged':True,'cases':results},indent=2)+'\n',encoding='utf-8');print(json.dumps({'httpCases':len(results),'sourceConfigurationUnchanged':True}))
