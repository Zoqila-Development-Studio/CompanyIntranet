from pathlib import Path
import datetime,hashlib,json,re,shlex,subprocess,sys
temp=Path(__file__).parent;tree=temp/'integration';node=temp/'node-runtime/node-v22.12.0.exe';private=temp/'year-rounding-acceptance.env';out=temp/'year-rounding-acceptance-results'
if len(sys.argv)!=2 or not re.fullmatch('[0-9a-f]{40}',sys.argv[1]):raise SystemExit('Pass the exact approved final combined commit; no test is run without it')
expected=sys.argv[1]
def git(*args):return subprocess.check_output(['git',*args],cwd=tree,text=True).strip()
def unchanged():
    if git('rev-parse','HEAD')!=expected:raise RuntimeError('Combined commit changed during acceptance')
    if git('diff','--name-only','HEAD','--','backend/src','backend/test','backend/package.json'):raise RuntimeError('Combined backend has uncommitted changes; acceptance halted')
def fingerprints():
    names=git('ls-files','backend/src','backend/test','backend/package.json','backend/package-lock.json').splitlines()
    return{name:hashlib.sha256((tree/name).read_bytes()).hexdigest()for name in names if(tree/name).is_file()}
unchanged();out.mkdir(exist_ok=True)
settings=dict(line.split('=',1)for line in private.read_text(encoding='utf-8').splitlines()if'='in line and not line.startswith('#'))
if(settings.get('DB_HOST'),settings.get('DB_PORT'),settings.get('DB_NAME'))!=('127.0.0.1','3317','company_intranet_year_rounding_acceptance_test'):raise SystemExit('Only the owned loopback parallel acceptance database is allowed')
package=json.loads((tree/'backend/package.json').read_text(encoding='utf-8'));before=fingerprints()
version=subprocess.check_output([str(node),'--version'],text=True).strip()
if version!='v22.12.0':raise RuntimeError('Unexpected Node runtime version')
manifest={'commit':expected,'startedUtc':datetime.datetime.now(datetime.timezone.utc).isoformat(),'database':'company_intranet_year_rounding_acceptance_test','databasePort':3317,'node':version,'nodeSha256':hashlib.sha256(node.read_bytes()).hexdigest(),'migrations':[],'suites':[],'files':[],'productionRequests':0}
def save(): (out/'manifest.json').write_text(json.dumps(manifest,indent=2),encoding='utf-8')
for name,source in [('native','backend/src/database/migrate.js'),('booking','backend/src/booking/migrate.js'),('whiteboards','backend/src/whiteboards/migrate.js')]:
    unchanged();log=out/('migration-'+name+'.txt');command=[str(node),'--env-file='+str(private),source]
    with log.open('w',encoding='utf-8')as stream:r=subprocess.run(command,cwd=tree,stdout=stream,stderr=subprocess.STDOUT)
    manifest['migrations'].append({'name':name,'command':command,'exitCode':r.returncode,'log':log.name});save();print('migration',name,r.returncode,flush=True)
    if r.returncode:raise SystemExit(r.returncode)
for suite in ['test:booking','test:whiteboards','test:auth']:
    script=package['scripts'][suite];files=[token for token in shlex.split(script)if token.startswith('test/')and token.endswith('.test.js')]
    if not files or any(not re.fullmatch(r'test/[a-zA-Z0-9-]+\.test\.js',name)for name in files):raise RuntimeError('Unexpected registered test file')
    names=[]
    for relative in files:
        unchanged();log=out/(relative.split('/')[-1]+'.txt');command=[str(node),'--env-file='+str(private),'--test','--test-concurrency=1','backend/'+relative]
        with log.open('w',encoding='utf-8')as stream:r=subprocess.run(command,cwd=tree,stdout=stream,stderr=subprocess.STDOUT)
        text=log.read_text(encoding='utf-8');metrics={key:int(re.findall(r'^# '+key+r' (\d+)$',text,re.M)[-1])if re.findall(r'^# '+key+r' (\d+)$',text,re.M)else None for key in['tests','pass','fail','skipped','cancelled','todo']}
        row={'suite':suite,'file':relative,'command':command,'exitCode':r.returncode,**metrics,'log':log.name};manifest['files'].append(row);names.append(relative);save();print(suite,relative,r.returncode,metrics,flush=True)
        if r.returncode or metrics['fail']!=0 or metrics['skipped']!=0 or metrics['cancelled']!=0 or metrics['todo']!=0 or not metrics['tests']:raise SystemExit(r.returncode or 1)
    rows=[item for item in manifest['files']if item['suite']==suite];manifest['suites'].append({'name':suite,'registeredScript':script,'files':names,**{key:sum(row[key]for row in rows)for key in['tests','pass','fail','skipped','cancelled','todo']}});save()
unchanged();after=fingerprints()
if before!=after:raise RuntimeError('Tracked runtime or test file bytes changed during acceptance')
manifest.update(completedUtc=datetime.datetime.now(datetime.timezone.utc).isoformat(),sourceSha256=after,exitCode=0,totals={key:sum(row[key]for row in manifest['files'])for key in['tests','pass','fail','skipped','cancelled','todo']});save();print('ACCEPTANCE',manifest['totals'],flush=True)
