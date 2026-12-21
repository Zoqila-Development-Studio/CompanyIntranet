from pathlib import Path
import json,hashlib,subprocess,os
root=Path.cwd();tree=root/'tmp/phase-review/integration';out=tree/'tmp/three-phase-quick-acceptance';out.mkdir(parents=True,exist_ok=True);node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe'
settings={}
for line in (root/'tmp/phase-review/privacy-search-acceptance.env').read_text().splitlines():
 if '=' in line and not line.startswith('#'):k,v=line.split('=',1);settings[k]=v
assert settings['DB_HOST']=='127.0.0.1' and settings['DB_PORT']=='3317';settings['DB_NAME']='company_intranet_three_phase_quick_review';settings['NODE_ENV']='test'
private=out/'test.env';private.write_text('\n'.join(k+'='+v for k,v in settings.items())+'\n')
setup=out/'create.cjs';setup.write_text('''const m=require('../../backend/node_modules/mariadb');(async()=>{if(process.env.DB_NAME!=='company_intranet_three_phase_quick_review'||process.env.DB_HOST!=='127.0.0.1'||process.env.DB_PORT!=='3317')throw Error('Wrong ownedDB');const c=await m.createConnection({host:process.env.DB_HOST,port:Number(process.env.DB_PORT),user:process.env.DB_USER,password:process.env.DB_PASSWORD});await c.query('CREATE DATABASE IF NOT EXISTS company_intranet_three_phase_quick_review');await c.end();})();''')
def fingerprints():
 paths=subprocess.check_output(['git','ls-files','backend/src','backend/test','backend/package.json','backend/package-lock.json','package.json','src'],cwd=tree,text=True).splitlines()
 return {p:hashlib.sha256((tree/p).read_bytes()).hexdigest() for p in paths}
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip();before=fingerprints();checks=[]
def run(name,args,cwd=tree,envfile=True):
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()==head;assert fingerprints()==before
 command=[str(node),*(['--env-file='+str(private)] if envfile else []),*args]
 with (out/(name+'.txt')).open('w',encoding='utf-8') as stream:r=subprocess.run(command,cwd=cwd,stdout=stream,stderr=subprocess.STDOUT)
 checks.append({'name':name,'exit':r.returncode,'command':command,'cwd':str(cwd)});print(name,r.returncode,flush=True)
 (out/'manifest.json').write_text(json.dumps({'commit':head,'checks':checks,'fingerprintsBefore':before,'fingerprintsAfter':fingerprints(),'database':settings['DB_NAME'],'dbPort':3317},indent=2)+'\n')
 if r.returncode:raise SystemExit(r.returncode)
run('database',[str(setup)])
for name,source in [('native','database'),('booking','booking'),('whiteboards','whiteboards')]:run('migrate-'+name,['backend/src/'+source+'/migrate.js'])
backend=json.loads((tree/'backend/package.json').read_text())
for suite in ['test:booking','test:whiteboards','test:auth']:run(suite.replace(':','-'),backend['scripts'][suite].split()[1:],tree/'backend')
frontend=json.loads((tree/'package.json').read_text());run('booking-models',frontend['scripts']['test:booking-models'].split()[1:],envfile=False)
run('quick-models',['--experimental-strip-types','--test','scripts/review/quick-access.test.ts'],envfile=False)
run('report-core',['scripts/review/sync-report-table.mjs','--check'],envfile=False)
run('typescript',[str(root/'node_modules/typescript/bin/tsc'),'--noEmit'],envfile=False)
run('vite',['--no-experimental-require-module',str(root/'node_modules/vite/bin/vite.js'),'build'],envfile=False)
print('All combined checks passed with unchanged source',flush=True)
