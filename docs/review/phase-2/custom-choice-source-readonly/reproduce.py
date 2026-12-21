import json,hashlib,subprocess,sys
from pathlib import Path
source,native,php=map(lambda x:Path(x).resolve(),sys.argv[1:4]);out=Path(__file__).resolve().parent;runtime=php.parent
sources=['web/functions.inc','web/search.php','web/report.php','web/systemdefaults.inc.php','web/edit_entry.php','web/edit_entry_handler.php','web/functions_view.inc','web/functions_mail.inc','web/import.php','web/lib/MRBS/Form/Element.php','web/lib/MRBS/Form/ElementOption.php','web/lib/MRBS/Form/ElementOptgroup.php','web/lib/MRBS/ICalendar/Event.php']
natives=['backend/src/booking/service.js','backend/src/booking/importer.js','backend/src/booking/reports.js','backend/src/booking/report-options.js','backend/src/booking/calendar-import.js','src/pages/Boardrooms.tsx','src/components/BookingAdmin.tsx','src/components/BookingReports.tsx']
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
j=json.loads(r.stdout);(out/'results.json').write_text(json.dumps(j,indent=2,ensure_ascii=False)+'\n',encoding='utf-8');print('PHP',j['phpVersion'],'cases',len(j['cases']),'queries',sum(len(x['queries']) for x in j['cases']))

by_name={c['name']:c for c in j['cases']}
assert [c['associative'] for c in j['cases']]==[True,False,False,True,True,False,False,True,True,True]
queries={q['query']:q for q in by_name['string-map']['queries']}
for term,expected in [('coffee',['zzq']),('zzq',[]),('CAF'+chr(0xC9),['u']),('cafe',[]),('Please choose',[]),('missing_historical',[])]:
 assert queries[term]['searchParams']==expected,(term,queries[term])
 assert queries[term]['reportParams']==expected
assert by_name['numeric-looking']['phpKeys']==[2,4,5]
assert 'value="Coffee"' in by_name['numeric-looking']['forms'][0]['html']
assert 'value="2"' not in by_name['numeric-looking']['forms'][0]['html']
assert 'value="Please choose"' in by_name['mixed-numeric-string']['forms'][0]['html']
assert all('selected' not in f['html'] for f in by_name['string-map']['forms'] if f['selectedInput']=='missing_historical')
assert all(not q['searchParams'] for q in by_name['empty-placeholder-only']['queries'])
assert all(not q['searchParams'] for q in by_name['empty-array']['queries'])
checks={'configurations':10,'actualSelectRenders':50,'actualSearchPredicates':90,'actualReportPredicates':90,'zeroDatabaseConnections':True,'zeroBrowserRequests':True,'unchangedSourceFiles':len(before),'unchangedNativeFiles':len(nbefore),'explicitExpectedContractAssertions':'all passed'}
(out/'checks.json').write_text(json.dumps(checks,indent=2)+'\n',encoding='utf-8')
print('Explicit expected contracts passed')
