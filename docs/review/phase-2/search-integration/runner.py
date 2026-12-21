from pathlib import Path
import subprocess,json,hashlib
root=Path.cwd();tree=root/'tmp/phase-review/phase2-parity';out=tree/'tmp/search-integration';out.mkdir(parents=True,exist_ok=True);node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe'
head=subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip();files=subprocess.check_output(['git','ls-files','src','backend/src','backend/test','package.json','backend/package.json'],cwd=tree,text=True).splitlines()
def fingerprints():return {p:hashlib.sha256((tree/p).read_bytes()).hexdigest() for p in files}
before=fingerprints();checks=[]
for name,args in [('models',json.loads((tree/'package.json').read_text())['scripts']['test:booking-models'].split()[1:]),('report-core',['scripts/review/sync-report-table.mjs','--check']),('typescript',[str(root/'node_modules/typescript/bin/tsc'),'--noEmit'])]:
 assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()==head and fingerprints()==before
 with (out/(name+'.txt')).open('w',encoding='utf-8') as stream:r=subprocess.run([str(node),*args],cwd=tree,stdout=stream,stderr=subprocess.STDOUT)
 checks.append({'name':name,'args':args,'exit':r.returncode});print(name,r.returncode,flush=True)
 (out/'checks.json').write_text(json.dumps({'commit':head,'checks':checks,'fingerprintsBefore':before,'fingerprintsAfter':fingerprints(),'backendSourceTree':subprocess.check_output(['git','rev-parse','HEAD:backend/src'],cwd=tree,text=True).strip(),'backendTestsTree':subprocess.check_output(['git','rev-parse','HEAD:backend/test'],cwd=tree,text=True).strip()},indent=2)+'\n')
 if r.returncode:raise SystemExit(r.returncode)
