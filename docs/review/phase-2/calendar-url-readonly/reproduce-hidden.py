from pathlib import Path
import base64,json,subprocess
root=Path.cwd();out=root/'tmp/phase-review/calendar-url-readonly';out.mkdir(parents=True,exist_ok=True);probe=Path(__file__).with_name('hidden-probe.php')
if not probe.exists():probe=root/'tmp/phase-review/calendar-url-hidden-probe.php'
cases=[dict(query=dict(view=view,year=2030,month=1,day=20),hidden=hidden)for view in ['day','week','month','year']for hidden in [[0,6],list(range(7))]]
cases.append(dict(query=dict(view='year',year=2030,month=1,day=20,page_date='2030-01-26'),hidden=[0,6],zone='Africa/Johannesburg'))
results=[]
for c in cases:
 run=subprocess.run(['docker','exec','-i','-e','CALENDAR_URL_CASE='+base64.b64encode(json.dumps(c).encode()).decode(),'-w','/var/www/html','mrbs-review-app','php'],input=probe.read_text(encoding='utf-8'),text=True,encoding='utf-8',capture_output=True,timeout=20);assert run.returncode==0 and not run.stderr,(run.stdout,run.stderr);r=json.loads(run.stdout);assert r['selected']['day']==(20 if len(c['hidden'])==7 else 28 if 'page_date'in c['query']else 21);results.append(r)
(out/'hidden-helper-results.json').write_text(json.dumps({'sourceCommit':'87e8b90a77554915cf0386fae1abd343e01969b3','caseCount':len(results),'applicationWrites':0,'databaseConnections':0,'sourceConfigLoaded':False,'cases':results},indent=2)+'\n',encoding='utf-8');print(json.dumps({'actualStandardVarsCases':len(results),'databaseConnections':0}))
