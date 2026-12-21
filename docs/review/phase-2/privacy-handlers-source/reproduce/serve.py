from pathlib import Path
import subprocess
root=Path.cwd();out=root/'tmp/privacy-handler-source';php=(root.parent/'calendar-print/tmp/privacy-source-readonly/php-runtime').resolve()
args=[str(php/'php.exe'),'-n','-d','extension_dir="'+str(php/'ext')+'"']
for ext in ['mbstring','intl','mysqli','pdo_mysql','openssl','fileinfo']:args+=['-d','extension='+ext]
args+=['-d','session.save_path="'+str((out/'sessions').resolve())+'"','-d','display_errors=0','-d','log_errors=1','-d','error_log="'+str((out/'php-error.log').resolve())+'"','-S','127.0.0.1:8193','-t',str(out/'runtime/web')]
raise SystemExit(subprocess.run(args).returncode)
