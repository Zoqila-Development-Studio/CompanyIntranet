from pathlib import Path
import subprocess,os,json
p=Path('.').resolve();out=p/'quota-independent-results-8ec83c9';out.mkdir(exist_ok=True);env=os.environ.copy();env.update(CANDIDATE_ROOT=str(p/'quota-parity'),CANDIDATE_COMMIT='8ec83c94c280792944b68a0cdb8bb1aebf11c097',QUOTA_ACCEPTANCE_OUTPUT=str(out/'manifest.json'))
cmd=[str(p/'node-runtime/node-v22.12.0.exe'),'--env-file='+str(p/'quota-independent.env'),'--test','--test-concurrency=1','scripts/review/quota-acceptance.cjs']
with(out/'acceptance.txt').open('w',encoding='utf-8')as f:r=subprocess.run(cmd,cwd=p/'phase2-parity',env=env,stdout=f,stderr=subprocess.STDOUT)
(out/'exit.json').write_text(json.dumps({'commit':env['CANDIDATE_COMMIT'],'command':cmd,'exitCode':r.returncode},indent=2));print((out/'acceptance.txt').read_text());print('QUOTA INDEPENDENT EXIT',r.returncode)
