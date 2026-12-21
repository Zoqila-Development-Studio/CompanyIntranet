from pathlib import Path
import json,subprocess,hashlib
root=Path.cwd();tree=root/'tmp/phase-review/booking-search';out=tree/'tmp/global-search-labels-models';out.mkdir(parents=True,exist_ok=True);node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe';head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()
files=subprocess.check_output(['git','ls-files','src','scripts/review','backend/src'],cwd=tree,text=True).splitlines()
def hashes():return {p:hashlib.sha256((tree/p).read_bytes()).hexdigest() for p in files}
before=hashes();checks=[]
for name,args in [('models',json.loads((tree/'package.json').read_text())['scripts']['test:booking-models'].split()[1:]),('report-core',['scripts/review/sync-report-table.mjs','--check']),('typescript',[str(root/'node_modules/typescript/bin/tsc'),'--noEmit'])]:
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()==head and hashes()==before
 with (out/(name+'.txt')).open('w',encoding='utf-8') as f:r=subprocess.run([str(node),*args],cwd=tree,stdout=f,stderr=subprocess.STDOUT)
 checks.append({'name':name,'args':args,'exit':r.returncode});print(name,r.returncode,flush=True)
 (out/'results.json').write_text(json.dumps({'commit':head,'checks':checks,'fingerprintsBefore':before,'fingerprintsAfter':hashes()},indent=2)+'\n')
 if r.returncode:raise SystemExit(r.returncode)
