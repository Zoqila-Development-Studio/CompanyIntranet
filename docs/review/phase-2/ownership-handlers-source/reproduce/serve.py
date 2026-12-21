from pathlib import Path
import subprocess
root=Path.cwd();out=root/'tmp/phase-review/ownership-handler-baseline/tmp/ownership-source';php=root/'tmp/phase-review/calendar-print/tmp/privacy-source-readonly/php-runtime'
args=[str(php/'php.exe'),'-n','-d','extension_dir="'+str(php/'ext')+'"']
for ext in ['mbstring','intl','mysqli','pdo_mysql','openssl','fileinfo']:args+=['-d','extension='+ext]
args+=['-d','session.save_path="'+str(out/'sessions')+'"','-d','display_errors=0','-d','log_errors=1','-d','error_log="'+str(out/'php-error.log')+'"','-S','127.0.0.1:8196','-t',str(out/'runtime/web')]
with(out/'php-server.log').open('ab')as log:raise SystemExit(subprocess.run(args,stdout=log,stderr=log).returncode)
