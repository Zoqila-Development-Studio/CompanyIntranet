from pathlib import Path
import subprocess
r=Path.cwd();out=r/'tmp/phase-review/privacy-search-fix-acceptance/tmp/choice-handler-source';php=r/'tmp/phase-review/calendar-print/tmp/privacy-source-readonly/php-runtime';args=[str(php/'php.exe'),'-n','-d','extension_dir="'+str(php/'ext')+'"']
for ext in ['mbstring','intl','mysqli','pdo_mysql','openssl','fileinfo']:args+=['-d','extension='+ext]
args+=['-d','session.save_path="'+str(out/'sessions')+'"','-d','display_errors=0','-d','log_errors=1','-d','error_log="'+str(out/'php-error.log')+'"','-S','127.0.0.1:8195','-t',str(out/'runtime/web')]
with (out/'php-server.log').open('ab')as log:raise SystemExit(subprocess.run(args,stdout=log,stderr=log).returncode)
