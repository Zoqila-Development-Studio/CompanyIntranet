from pathlib import Path
import subprocess,json,hashlib
root=Path.cwd();tree=root/'tmp/phase-review/three-phase-custom';out=tree/'tmp/combined-custom-checks';node=root/'tmp/phase-review/node-runtime/node-v22.12.0.exe';p=out/'results.json';data=json.loads(p.read_text());before=data['fingerprintsBefore']
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()==data['commit']
assert {n:hashlib.sha256((tree/n).read_bytes()).hexdigest() for n in before}==before
for name,args in [('assets-whiteboards',['scripts/sync-excalidraw-assets.mjs']),('vite',['--no-experimental-require-module',str(root/'node_modules/vite/bin/vite.js'),'build'])]:
 with (out/(name+'.txt')).open('w',encoding='utf-8') as log:r=subprocess.run([str(node),*args],cwd=tree,stdout=log,stderr=subprocess.STDOUT)
 data['checks'].append({'name':name,'args':args,'cwd':str(tree.relative_to(root)),'exit':r.returncode});data['fingerprintsAfter']={n:hashlib.sha256((tree/n).read_bytes()).hexdigest() for n in before};assert data['fingerprintsAfter']==before
 p.write_text(json.dumps(data,indent=2)+'\n');print(name,r.returncode,flush=True)
 if r.returncode:raise SystemExit(r.returncode)
