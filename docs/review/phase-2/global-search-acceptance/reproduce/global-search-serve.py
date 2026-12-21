from pathlib import Path
import json,os,subprocess
r=Path.cwd();tree=r/'tmp/phase-review/global-search-acceptance-v2';out=tree/'tmp/global-search-acceptance';env=json.loads((out/'private-env.json').read_text());assert env['PORT']=='3219'and env['DB_NAME']=='company_intranet_global_search_acceptance_v2_review';env={**os.environ,**env}
with (out/'api.log').open('ab')as log:raise SystemExit(subprocess.run([str(r/'tmp/phase-review/node-runtime/node-v22.12.0.exe'),'src/index.js'],cwd=tree/'backend',env=env,stdout=log,stderr=log).returncode)
