from pathlib import Path
import base64,hashlib,json,subprocess
root=Path.cwd();out=root/'tmp/phase-review/quota-source-differential';out.mkdir(parents=True,exist_ok=True);p2=root/'tmp/phase-review/phase2-parity';source=root/'tmp/phase-review/mrbs';candidate=root/'tmp/phase-review/quota-parity';pin='87e8b90a77554915cf0386fae1abd343e01969b3';native='5637d171d087311857f9206fa642c4809e712974'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=source,text=True).strip()==pin
native_execution_head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=candidate,text=True).strip()
module=candidate/'backend/src/booking/quota-intervals.js';blob=subprocess.check_output(['git','show',native+':backend/src/booking/quota-intervals.js'],cwd=candidate);assert module.read_bytes().replace(b'\r\n',b'\n')==blob.replace(b'\r\n',b'\n')
base=json.loads((p2/'docs/review/phase-2/policy-quota-readonly/cases.json').read_text());cases=[c.copy()for c in base if c['kind']=='quota']
for c in cases:c['name']='original-'+c['name']
def add(name,interval,bookings,**kw):cases.append(dict(name=name,kind='quota',interval=interval,limit=10000000000,owner='quota-readonly-no-account',bookings=bookings,**kw))
def b(start,end,**kw):return dict(start=start,end=end,**kw)
for zone,start,end in [('Europe/London','2030-10-27 00:00','2030-10-28 00:00'),('Australia/Lord_Howe','2030-10-06 00:00','2030-10-07 00:00'),('Australia/Lord_Howe','2030-04-07 00:00','2030-04-08 00:00'),('Africa/Johannesburg','2030-12-31 23:00','2031-01-02 00:00')]:
 for interval in ['day','week','month','year']:add('civil-'+zone.replace('/','-')+'-'+interval,interval,[b(start,end)],zone=zone,seconds=True)
for week in range(7):add('all-seven-weekstarts-'+str(week),'week',[b('2030-01-20 23:59:59','2030-01-28 00:00')],zone='Africa/Johannesburg',weekstarts=week,seconds=False)
for seconds in [False,True]:
 add('existing-ongoing-future-'+str(seconds),'future',[b('2030-02-15 15:00','2030-02-15 16:00')],seconds=seconds,now='2030-02-15T12:00:00Z');cases[-1]['owner']='admin'
 add('history-only-future-'+str(seconds),'future',[b('2030-02-14 09:00','2030-02-15 12:00')],seconds=seconds,now='2030-02-15T12:00:00Z')
for seconds in [False,True]:
 for zone in ['UTC','Africa/Johannesburg','America/New_York']:
  add('global-owner-mixed-area-'+zone.replace('/','-')+'-'+str(seconds),'month',[b('2030-01-20 09:00','2030-01-20 10:00')],zone=zone,seconds=seconds);cases[-1]['owner']='bob'
 add('ignore-existing-entry-'+str(seconds),'day',[b('2030-01-14 16:00','2030-01-14 17:00')],ignoreEntry=1,seconds=seconds);cases[-1]['owner']='alice'
 add('independent-existing-exemptions-'+str(seconds),'day',[b('2030-01-14 16:00','2030-01-14 17:00')],ignoreNumberTypes=['E'],ignoreLengthTypes=['I'],seconds=seconds);cases[-1]['owner']='alice'
add('series-multiday-prefix','day',[b('2030-01-30 22:00','2030-02-01 01:00'),b('2030-01-31 23:00','2030-02-02 00:00',room=2)],seconds=True)
add('second-exact-adjacent','day',[b('2030-01-14 23:59:59','2030-01-15 00:00:00'),b('2030-01-15 00:00:00','2030-01-15 00:00:01')],seconds=True)
add('period-clock-duration-intentional-difference','day',[b('2030-01-15 12:01','2030-01-15 12:02',room=4)],seconds=True,periods=True);cases[-1]['limit']=0;cases[-1]['expectedDifference']='Native excludes named-period proposal coordinates from clock-duration quotas; source helper adds raw ordinal seconds despite clock-only UI'
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);probe=Path(__file__).with_name('source-probe.php')
if not probe.exists():probe=root/'tmp/phase-review/quota-differential-probe.php'
results=[]
for c in cases:
 data=base64.b64encode(json.dumps(c).encode()).decode();run=subprocess.run(['docker','exec','-i','-e','QUOTA_DIFFERENTIAL_CASE='+data,'-w','/var/www/html','mrbs-review-app','php'],input=probe.read_text(encoding='utf-8'),text=True,encoding='utf-8',capture_output=True,timeout=25);assert run.returncode==0 and not run.stderr,(c['name'],run.stdout,run.stderr);result=json.loads(run.stdout);assert result['applicationWrites']==0 and result['transactionRolledBack'];results.append(result)
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
runtime_files=[]
for source_path in ['web/mrbs_sql.inc','web/functions.inc']:
 expected=subprocess.check_output(['git','show',pin+':'+source_path],cwd=source);actual=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/'+source_path.removeprefix('web/')]);assert actual.replace(b'\r\n',b'\n')==expected.replace(b'\r\n',b'\n');runtime_files.append({'path':source_path,'pinnedSha256':hashlib.sha256(expected).hexdigest(),'runtimeMatchesPinned':True})
payload={'sourceCommit':pin,'nativeCommit':native,'nativeExecutionHead':native_execution_head,'nativeModuleSha256':hashlib.sha256(blob).hexdigest(),'nativeModuleMatchesFrozenBlob':True,'runtimeSourceFiles':runtime_files,'sourceConfigurationSha256':hashlib.sha256(before).hexdigest(),'sourceConfigurationUnchanged':True,'clock':'Explicit process-local fixed time() stub; native receives the same instant','sourceHelper':'Actual check_interval/get_entry_times_by_user with SELECT-only PDO READ ONLY transaction, rolled back','cases':results}
(out/'source-results.json').write_text(json.dumps(payload,indent=2)+'\n',encoding='utf-8');(out/'cases.json').write_text(json.dumps(cases,indent=2)+'\n',encoding='utf-8');print(json.dumps({'actualSourceCases':len(results),'sourceConfigurationUnchanged':True,'nativeCommit':native}))
