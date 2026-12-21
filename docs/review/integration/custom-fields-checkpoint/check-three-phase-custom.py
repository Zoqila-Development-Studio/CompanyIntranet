from pathlib import Path
import json,hashlib,subprocess
root=Path.cwd();tree=root/'tmp/phase-review/three-phase-custom';out=tree/'tmp/combined-custom-checks';out.mkdir(parents=True,exist_ok=True);node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe'
settings={}
for line in (root/'tmp/phase-review/privacy-search-acceptance.env').read_text().splitlines():
 if '=' in line and not line.startswith('#'):k,v=line.split('=',1);settings[k]=v
assert settings['DB_HOST']=='127.0.0.1' and settings['DB_PORT']=='3317';settings['DB_NAME']='company_intranet_three_phase_custom_review';settings['NODE_ENV']='test'
private=out/'test.env';private.write_text('\n'.join(k+'='+v for k,v in settings.items())+'\n')
setup=out/'create.cjs';setup.write_text("const m=require('../../backend/node_modules/mariadb');(async()=>{if(process.env.DB_NAME!=='company_intranet_three_phase_custom_review'||process.env.DB_HOST!=='127.0.0.1'||process.env.DB_PORT!=='3317')throw Error('Wrong owned DB');const c=await m.createConnection({host:process.env.DB_HOST,port:3317,user:process.env.DB_USER,password:process.env.DB_PASSWORD});await c.query('CREATE DATABASE IF NOT EXISTS company_intranet_three_phase_custom_review');await c.end();})();")
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()
files=subprocess.check_output(['git','ls-files','backend/src','backend/test','backend/package.json','backend/package-lock.json','src','package.json'],cwd=tree,text=True).splitlines()
def fingerprints():return {p:hashlib.sha256((tree/p).read_bytes()).hexdigest() for p in files}
before=fingerprints();checks=[]
def run(name,args,cwd=tree,envfile=True):
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()==head and fingerprints()==before
 with (out/(name+'.txt')).open('w',encoding='utf-8') as f:r=subprocess.run([str(node),*(['--env-file='+str(private)] if envfile else []),*args],cwd=cwd,stdout=f,stderr=subprocess.STDOUT)
 checks.append({'name':name,'args':args,'cwd':str(cwd.relative_to(root)),'exit':r.returncode});print(name,r.returncode,flush=True)
 (out/'results.json').write_text(json.dumps({'commit':head,'checks':checks,'database':settings['DB_NAME'],'dbPort':3317,'fingerprintsBefore':before,'fingerprintsAfter':fingerprints()},indent=2)+'\n')
 if r.returncode:raise SystemExit(r.returncode)
run('database',[str(setup)])
for name,path in [('native','database'),('booking','booking'),('whiteboards','whiteboards')]:run('migrate-'+name,['backend/src/'+path+'/migrate.js'])
backend=json.loads((tree/'backend/package.json').read_text())
for name,key in [('booking','test:booking'),('auth','test:auth'),('whiteboards','test:whiteboards')]:run(name,backend['scripts'][key].split()[1:],tree/'backend')
run('models',json.loads((tree/'package.json').read_text())['scripts']['test:booking-models'].split()[1:],envfile=False)
run('report-core',['scripts/review/sync-report-table.mjs','--check'],envfile=False)
run('typescript',[str(root/'node_modules/typescript/bin/tsc'),'--noEmit'],envfile=False)
