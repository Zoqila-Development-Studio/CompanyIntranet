from pathlib import Path
import subprocess,json,base64,hashlib
root=Path.cwd();out=root/'tmp/phase-review/policy-quota-readonly';out.mkdir(parents=True,exist_ok=True);pin='87e8b90a77554915cf0386fae1abd343e01969b3'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'tmp/phase-review/mrbs',text=True).strip()==pin
probe=Path(__file__).with_name('helper-probe.php')
if not probe.exists():probe=root/'tmp/phase-review/policy-quota-probe.php'
php=probe.read_text();cases=[]
def q(name,interval,limit,bookings,expect,**kw):cases.append(dict(name=name,kind='quota',interval=interval,limit=limit,bookings=bookings,expect=expect,owner='quota-readonly-no-account',**kw))
def p(name,start,end,settings,errors=0,notices=0,**kw):
 c=dict(name=name,kind='policy',settings=settings,expectErrors=errors,expectNotices=notices,**kw)
 c.update(dict(startOffset=start,endOffset=end)if isinstance(start,int) else dict(start=start,end=end));cases.append(c)
b=lambda start,end,**kw:dict(start=start,end=end,**kw)
for limit,expected in [(75600,[False]),(72000,[True])]:
 c=dict(name='existing-overnight-clipped-'+str(limit),kind='quota',interval='day',limit=limit,seconds=True,owner='admin',bookings=[b('2030-02-16 11:00','2030-02-16 12:00')],expect=expected);cases.append(c)
for limit,expected in [(3,[False]),(2,[True])]:cases.append(dict(name='existing-overnight-count-'+str(limit),kind='quota',interval='day',limit=limit,owner='admin',areaOnly=True,bookings=[b('2030-02-16 11:00','2030-02-16 12:00')],expect=expected))
q('proposed-month-duration-exact','month',3600,[b('2030-01-31 23:00','2030-02-01 01:00')],[False],seconds=True)
q('proposed-month-duration-over','month',3599,[b('2030-01-31 23:00','2030-02-01 01:00')],[True],seconds=True)
q('proposed-year-duration-exact','year',3600,[b('2030-12-31 23:00','2031-01-01 01:00')],[False],seconds=True)
q('proposed-series-count-accumulates','month',1,[b('2030-01-31 22:00','2030-02-01 00:00'),b('2030-01-31 23:00','2030-02-01 01:00',room=2)],[False,True])
q('spring-day-23h-exact','day',23*3600,[b('2030-03-31 00:00','2030-04-01 00:00')],[False],seconds=True,zone='Europe/London')
q('spring-day-23h-over','day',23*3600-1,[b('2030-03-31 00:00','2030-04-01 00:00')],[True],seconds=True,zone='Europe/London')
q('future-ongoing-proposal-clipped','future',3600,[dict(startOffset=-3600,endOffset=3600)],[False],seconds=True)
q('future-ongoing-proposal-over','future',3590,[dict(startOffset=-3600,endOffset=3600)],[True],seconds=True)
for start,expected in [(0,[False]),(1,[True])]:cases.append(dict(name='weekstarts-'+str(start),kind='quota',owner='alice',interval='week',limit=1,weekstarts=start,bookings=[b('2030-01-20 09:00','2030-01-20 10:00')],expect=expected))
cases.append(dict(name='existing-periods-excluded-from-time',kind='quota',owner='alice',interval='day',seconds=True,limit=3600,bookings=[b('2030-01-15 13:00','2030-01-15 14:00')],expect=[False]))
cases.append(dict(name='existing-periods-included-in-count',kind='quota',owner='alice',interval='day',limit=1,bookings=[b('2030-01-15 13:00','2030-01-15 14:00')],expect=[True]))
cases.append(dict(name='midnight-adjacent-excluded',kind='quota',owner='alice',interval='day',limit=1,bookings=[b('2030-02-14 00:00','2030-02-14 01:00')],expect=[False]))
cases.append(dict(name='existing-type-exemption',kind='quota',owner='alice',interval='day',limit=1,ignoreTypes=['E'],bookings=[b('2030-01-14 15:00','2030-01-14 16:00')],expect=[False]))
q('proposed-type-exemption','day',0,[b('2030-01-14 15:00','2030-01-14 16:00',type='E')],[False],ignoreTypes=['E'])
cases.append(dict(name='actual-query-exclude-periods',kind='query',owner='alice',start='2030-01-15',end='2030-01-16',excludePeriods=True,expectRows=0))
cases.append(dict(name='actual-query-include-periods',kind='query',owner='alice',start='2030-01-15',end='2030-01-16',excludePeriods=False,expectRows=1))
cases.append(dict(name='actual-query-ignore-entry',kind='query',owner='alice',start='2030-01-14',end='2030-01-15',ignoreEntry=1,expectRows=1))
cases.append(dict(name='period-adjust-signed',kind='adjust',periods=True))
p('min-create-exact',60,120,{'min_create_ahead_enabled':True,'min_create_ahead_secs':60})
p('min-create-one-second-short',59,120,{'min_create_ahead_enabled':True,'min_create_ahead_secs':60},errors=1)
p('min-create-negative-exact',-300,60,{'min_create_ahead_enabled':True,'min_create_ahead_secs':-300})
p('min-create-negative-over',-301,60,{'min_create_ahead_enabled':True,'min_create_ahead_secs':-300},errors=1)
p('max-create-default-end',3599,3601,{'max_create_ahead_enabled':True,'max_create_ahead_secs':3600},errors=1)
p('max-create-start-option',3599,3601,{'max_create_ahead_enabled':True,'max_create_ahead_secs':3600,'measure_max_to_start_time':True})
p('min-delete-negative-exact',-300,60,{'min_delete_ahead_enabled':True,'min_delete_ahead_secs':-300},delete=True)
p('min-delete-negative-over',-301,60,{'min_delete_ahead_enabled':True,'min_delete_ahead_secs':-300},errors=1,delete=True)
p('max-delete-default-end',3599,3601,{'max_delete_ahead_enabled':True,'max_delete_ahead_secs':3600},errors=1,delete=True)
p('max-delete-start-option',3599,3601,{'max_delete_ahead_enabled':True,'max_delete_ahead_secs':3600,'measure_max_to_start_time':True},delete=True)
p('admin-policy-notice',59,120,{'min_create_ahead_enabled':True,'min_create_ahead_secs':60},notices=1,admin=True)
p('admin-obeys-policy-error',59,120,{'min_create_ahead_enabled':True,'min_create_ahead_secs':60},errors=1,admin=True,adminObeys=True)
p('approved-change-refused',3600,7200,{'approval_enabled':True,'approved_bookings_cannot_be_changed':True},errors=1,delete=True)
p('pending-change-permitted',3600,7200,{'approval_enabled':True,'approved_bookings_cannot_be_changed':True},delete=True,pending=True)
p('duration-exact','2030-01-01 09:00','2030-01-01 10:00',{'max_duration_enabled':True,'max_duration_secs':3600})
p('duration-one-second-over','2030-01-01 09:00','2030-01-01 10:00:01',{'max_duration_enabled':True,'max_duration_secs':3600},errors=1)
p('duration-type-exempt','2030-01-01 09:00','2030-01-01 10:00:01',{'max_duration_enabled':True,'max_duration_secs':3600,'exempt_types':{'max_duration_secs':['E']}},type='E')
p('period-duration-overnight-exact','2030-01-01 12:07','2030-01-02 12:01',{'max_duration_enabled':True,'max_duration_periods':2},periods=True)
p('period-duration-overnight-over','2030-01-01 12:07','2030-01-02 12:02',{'max_duration_enabled':True,'max_duration_periods':2},errors=1,periods=True)
p('absolute-date-min-exact','2030-01-01 00:00','2030-01-01 01:00',{'min_booking_date_enabled':True,'min_booking_date':'2030-01-01'})
p('absolute-date-min-before','2029-12-31 23:59:59','2030-01-01 01:00',{'min_booking_date_enabled':True,'min_booking_date':'2030-01-01'},errors=1)
p('absolute-date-max-exact','2030-01-01 23:00','2030-01-02 00:00',{'max_booking_date_enabled':True,'max_booking_date':'2030-01-01'})
p('absolute-date-max-after','2030-01-01 23:00','2030-01-02 00:00:01',{'max_booking_date_enabled':True,'max_booking_date':'2030-01-01'},errors=1)
p('fixed-opening-already-open',0,60,{'max_create_ahead_enabled':True,'max_create_ahead_secs':172800},openingOffsetMinutes=-2)
p('fixed-opening-not-yet-open',0,60,{'max_create_ahead_enabled':True,'max_create_ahead_secs':172800},errors=1,openingOffsetMinutes=2)
for area_only,expected in [(False,[True]),(True,[False])]:cases.append(dict(name='area-global-distinction-'+str(area_only),kind='quota',owner='bob',interval='month',limit=2,areaOnly=area_only,bookings=[b('2030-01-20 09:00','2030-01-20 10:00')],expect=expected))
q('zero-count-is-real-limit','day',0,[b('2030-01-20 09:00','2030-01-20 10:00')],[True])
q('zero-duration-is-real-limit','day',0,[b('2030-01-20 09:00','2030-01-20 10:00')],[True],seconds=True)
q('number-exemption-does-not-exempt-duration','day',0,[b('2030-01-20 09:00','2030-01-20 10:00',type='E')],[True],seconds=True,ignoreNumberTypes=['E'])
q('duration-exemption-does-not-exempt-count','day',0,[b('2030-01-20 09:00','2030-01-20 10:00',type='E')],[True],ignoreLengthTypes=['E'])
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);results=[]
for c in cases:
 for attempt in range(3):
  run=subprocess.run(['docker','exec','-i','-e','POLICY_QUOTA_CASE='+base64.b64encode(json.dumps(c).encode()).decode(),'-w','/var/www/html','mrbs-review-app','php'],input=php,text=True,capture_output=True,timeout=25)
  assert run.returncode==0,(c['name'],run.stdout,run.stderr);d=json.loads(run.stdout)
  if d.get('sameSecond',True):break
 else:raise AssertionError('Boundary clock crossed seconds repeatedly')
 assert not run.stderr,(c['name'],run.stderr)
 if c['kind']=='quota':assert [x['violation'] is not None for x in d['decisions']]==c['expect'],(c,d)
 elif c['kind']=='query':assert len(d['rows'])==c['expectRows'],(c,d)
 elif c['kind']=='adjust':assert [x['actual'] for x in d['values']]==[86400,0,0,0,0,-86400]
 else:assert (len(d['result']['errors']),len(d['result']['notices']))==(c['expectErrors'],c['expectNotices']),(c,d)
 results.append({'case':c,'actual':d,'pass':True});print('PASS '+c['name'],flush=True)
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
payload={'sourceCommit':pin,'scope':'Actual pinned policy/query helper execution with process-local settings, read-only PDO transaction/SELECT-only adapter and explicit is_book_admin role stub; no HTTP role, handler-write, concurrent-write or native qualification','configurationSha256':hashlib.sha256(before).hexdigest(),'applicationDataWrites':0,'count':len(results),'results':results}
(out/'results.json').write_text(json.dumps(payload,indent=2)+'\n',encoding='utf-8');(out/'cases.json').write_text(json.dumps(cases,indent=2)+'\n',encoding='utf-8');print('Completed '+str(len(results))+' cases')

