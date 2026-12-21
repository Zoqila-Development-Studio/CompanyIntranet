from pathlib import Path
import datetime,hashlib,json,os,re,shlex,subprocess,sys
base=Path(__file__).resolve().parent;tree=base/'privacy-search-fix-acceptance';private=base/'privacy-search-fix-acceptance.env';node=base/'node-runtime/node-v22.12.0.exe';script=base/'phase2-parity/scripts/review/privacy-search-fix-acceptance.cjs'
if len(sys.argv)!=2 or not re.fullmatch('[a-f0-9]{40}',sys.argv[1]):raise SystemExit('Exact immutable candidate commit required')
commit=sys.argv[1]
def git(*args):return subprocess.check_output(['git',*args],cwd=tree,text=True).strip()
def unchanged():
    if git('rev-parse','HEAD')!=commit:raise RuntimeError('Candidate commit changed')
    if git('diff','--name-only','HEAD','--','backend/src','backend/test','backend/package.json'):raise RuntimeError('Candidate tracked backend is dirty')
unchanged();settings=dict(line.split('=',1)for line in private.read_text(encoding='utf-8').splitlines()if '='in line and not line.startswith('#'))
if(settings.get('DB_HOST'),settings.get('DB_PORT'),settings.get('DB_NAME'),settings.get('NODE_ENV'))!=('127.0.0.1','3317','company_intranet_privacy_fix_acceptance_test','test'):raise SystemExit('Only the owned guarded local test database is permitted')
parent=base/'privacy-search-fix-acceptance-results';parent.mkdir(exist_ok=True);out=parent/commit[:12]
if out.exists():raise SystemExit('Preserve existing evidence; choose a new reviewed candidate or archive that run first')
out.mkdir();start=datetime.datetime.now(datetime.timezone.utc).isoformat();version=subprocess.check_output([str(node),'--version'],text=True).strip()
if version!='v22.12.0':raise RuntimeError('Expected Node 22.12.0')
tracked=git('ls-files','backend/src','backend/test','backend/package.json','backend/package-lock.json').splitlines()
def fingerprints():return{name:hashlib.sha256((tree/name).read_bytes()).hexdigest()for name in tracked}
before=fingerprints();frozenScript=hashlib.sha256(script.read_bytes()).hexdigest();manifest={'commit':commit,'node':version,'nodeSha256':hashlib.sha256(node.read_bytes()).hexdigest(),'scriptSha256':frozenScript,'startedUtc':start,'migrations':[],'registered':[],'sourceSha256Before':before,'productionRequests':0}
def save():(out/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
for name,source in [('native','backend/src/database/migrate.js'),('booking','backend/src/booking/migrate.js')]:
    unchanged();command=[str(node),'--env-file='+str(private),source];log=out/('migration-'+name+'.txt')
    with log.open('w',encoding='utf-8')as stream:r=subprocess.run(command,cwd=tree,stdout=stream,stderr=subprocess.STDOUT)
    manifest['migrations'].append({'name':name,'command':command,'exitCode':r.returncode,'log':log.name});save();print(name,r.returncode,flush=True)
    if r.returncode:raise SystemExit(r.returncode)
unchanged();command=[str(node),'--env-file='+str(private),'--test','--test-concurrency=1',str(script)];log=out/'acceptance.txt';environment={**os.environ,'CANDIDATE_ROOT':str(tree),'CANDIDATE_COMMIT':commit,'PRIVACY_ACCEPTANCE_OUTPUT':str(out/'source-cleanup-manifest.json')}
with log.open('w',encoding='utf-8')as stream:r=subprocess.run(command,cwd=tree,env=environment,stdout=stream,stderr=subprocess.STDOUT)
text=log.read_text(encoding='utf-8');metrics={key:int(re.findall('^# '+key+r' (\d+)$',text,re.M)[-1])if re.findall('^# '+key+r' (\d+)$',text,re.M)else None for key in ['tests','pass','fail','skipped','cancelled','todo']}
unchanged()
if hashlib.sha256(script.read_bytes()).hexdigest()!=frozenScript:raise RuntimeError('Independent harness bytes changed during acceptance')
manifest.update(command=command,exitCode=r.returncode,metrics=metrics);save();print('PRIVACY FIX ACCEPTANCE',r.returncode,metrics,flush=True)
if r.returncode or metrics['fail']!=0 or metrics['skipped']!=0 or metrics['cancelled']!=0 or metrics['todo']!=0:raise SystemExit(r.returncode or 1)
package=json.loads((tree/'backend/package.json').read_text(encoding='utf-8'))
for suite in ['test:booking','test:auth']:
    files=[token for token in shlex.split(package['scripts'][suite])if token.startswith('test/')and token.endswith('.test.js')]
    if not files or any(not re.fullmatch(r'test/[a-zA-Z0-9-]+\.test\.js',name)for name in files):raise RuntimeError('Unexpected registered test file')
    for name in files:
        unchanged();command=[str(node),'--env-file='+str(private),'--test','--test-concurrency=1','backend/'+name];log=out/(name.split('/')[-1]+'.txt')
        with log.open('w',encoding='utf-8')as stream:r=subprocess.run(command,cwd=tree,stdout=stream,stderr=subprocess.STDOUT)
        text=log.read_text(encoding='utf-8');metrics={key:int(re.findall('^# '+key+r' (\d+)$',text,re.M)[-1])if re.findall('^# '+key+r' (\d+)$',text,re.M)else None for key in ['tests','pass','fail','skipped','cancelled','todo']}
        manifest['registered'].append({'suite':suite,'file':name,'command':command,'exitCode':r.returncode,**metrics,'log':log.name});save();print(suite,name,r.returncode,metrics,flush=True)
        if r.returncode or metrics['fail']!=0 or metrics['skipped']!=0 or metrics['cancelled']!=0 or metrics['todo']!=0 or not metrics['tests']:raise SystemExit(r.returncode or 1)
unchanged();after=fingerprints()
if before!=after:raise RuntimeError('Tracked backend source/test/package bytes changed during acceptance')
if hashlib.sha256(script.read_bytes()).hexdigest()!=frozenScript:raise RuntimeError('Independent harness bytes changed during registered regression')
manifest.update(completedUtc=datetime.datetime.now(datetime.timezone.utc).isoformat(),sourceSha256After=after,registeredTotals={key:sum(row[key]for row in manifest['registered'])for key in ['tests','pass','fail','skipped','cancelled','todo']});save();print('REGISTERED ACCEPTANCE',manifest['registeredTotals'],flush=True)
