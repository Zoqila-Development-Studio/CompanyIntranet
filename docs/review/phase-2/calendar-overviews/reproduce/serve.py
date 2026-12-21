from pathlib import Path
import json,os,subprocess
r=Path.cwd();out=r/'tmp/calendar-overviews';env=json.loads((out/'private-env.json').read_text());assert env['PORT']=='3222'and env['DB_NAME']=='company_intranet_calendar_overviews_review'
with (out/'api.log').open('ab') as log:raise SystemExit(subprocess.run([str(r/'../node-runtime/node-v22.12.0.exe'),'src/index.js'],cwd=r/'backend',env={**os.environ,**env},stdout=log,stderr=log).returncode)
