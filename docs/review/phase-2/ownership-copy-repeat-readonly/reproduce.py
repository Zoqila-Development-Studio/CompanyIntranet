import json,hashlib,subprocess,sys
from pathlib import Path
source,native,php=map(lambda x:Path(x).resolve(),sys.argv[1:4]);out=Path(__file__).resolve().parent;runtime=php.parent
sources=['web/systemdefaults.inc.php','web/edit_entry.php','web/edit_entry_handler.php','web/view_entry.php','web/mrbs_auth.inc','web/mrbs_sql.inc','web/lib/MRBS/DateTime.php','web/lib/MRBS/RepeatRule.php']
natives=['backend/src/booking/service.js','backend/src/booking/importer.js','src/pages/Boardrooms.tsx']
hash=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
git=lambda t,*a:subprocess.check_output(['git','-C',str(t),*a],text=True).strip()
assert git(source,'rev-parse','HEAD')=='87e8b90a77554915cf0386fae1abd343e01969b3';assert git(native,'rev-parse','HEAD')=='47b84937d97dd36005fa784f98b0c1cb52f30978'
before={n:hash(source/n) for n in sources};nbefore={n:hash(native/n) for n in natives};status=git(source,'status','--porcelain')
command=[str(php),'-n','-d','extension_dir="'+str(runtime/'ext')+'"','-d','extension=mbstring',str(out/'probe.php'),str(source)]
r=subprocess.run(command,capture_output=True,text=True,encoding='utf-8');(out/'probe-stderr.txt').write_text(r.stderr,encoding='utf-8');(out/'probe-stdout.txt').write_text(r.stdout,encoding='utf-8')
assert before=={n:hash(source/n) for n in sources};assert nbefore=={n:hash(native/n) for n in natives};assert status==git(source,'status','--porcelain')
manifest={'referenceCommit':git(source,'rev-parse','HEAD'),'nativeCommit':git(native,'rev-parse','HEAD'),'command':command,'exitCode':r.returncode,'sourceFilesBefore':before,'sourceFilesAfter':before,'nativeFilesBefore':nbefore,'nativeFilesAfter':nbefore,'sourceGitStatusBefore':status,'sourceGitStatusAfter':status,'phpSHA256':hash(php),'mbstringSHA256':hash(runtime/'ext/php_mbstring.dll'),'probeSHA256':hash(out/'probe.php'),'runnerSHA256':hash(Path(__file__)),'databaseConnections':0,'browserRequests':0,'productWrites':0}
(out/'execution.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
assert r.returncode==0,(r.stdout,r.stderr);assert not r.stderr,r.stderr

j=json.loads(r.stdout);(out/'results.json').write_text(json.dumps(j,indent=2)+'\n',encoding='utf-8')
assert len(j['owners'])==32
for c in j['owners']:
 admin=c['role'] in ('administrator','two-room-manager')
 expected='actor' if (not admin or (not c['existing'] and c['selfOnly'])) else c['submitted']
 assert c['resolved']==expected,c
for c in j['writable']:
 expected=c['creator']=='actor' or c['role'] in ('administrator','two-room-manager') or (c['role']=='one-room-manager' and (c['rooms']==[1] or not c['all']))
 assert c['allowed']==expected,c
for c in j['copy']:
 allowed=not c['restricted'] or c['writable']
 assert len(c['buttons'])==(1+int(c['repeatsAllowed']) if allowed else 0),c
for c in j['repeatLimits']:
 expected_size=min(c['sentinel'],c['requested'])
 assert c['expanded']==expected_size,c
 assert c['result']['valid_booking']==(c['administrator'] or expected_size<c['sentinel']),c
 assert len(c['result']['violations']['notices'])==int(c['administrator'] and expected_size>=c['sentinel']),c
 assert len(c['result']['violations']['errors'])==int(not c['administrator'] and expected_size>=c['sentinel']),c
 assert c['freeChecks']==(expected_size if expected_size<c['sentinel'] else 0),c
checks={'ownerNormalisations':len(j['owners']),'actualWritableChecks':len(j['writable']),'copyButtonContexts':len(j['copy']),'actualRepeatAndJustCheckContexts':len(j['repeatLimits']),'unchangedSourceFiles':len(before),'unchangedNativeFiles':len(nbefore),'explicitExpectedAssertions':'all passed','databaseConnections':0,'browserRequests':0,'productWrites':0}
(out/'checks.json').write_text(json.dumps(checks,indent=2)+'\n',encoding='utf-8');print(checks)
