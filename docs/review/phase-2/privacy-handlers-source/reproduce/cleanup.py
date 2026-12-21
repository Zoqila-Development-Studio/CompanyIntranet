from pathlib import Path
import sys,secrets
sys.path.insert(0,str(Path('tmp/privacy-handler-source').resolve()))
from common import *
admin=login(fixture['users'][0]);before=query('SELECT id,password_hash FROM mrbs_users ORDER BY id');php=(Path('../calendar-print/tmp/privacy-source-readonly/php-runtime/php.exe')).resolve();code='echo password_hash(bin2hex(random_bytes(32)), PASSWORD_DEFAULT);';newHash=subprocess.check_output([str(php),'-n','-r',code],text=True).strip();assert newHash.startswith('$2y$')
for user in fixture['users']:query('UPDATE mrbs_users SET password_hash=? WHERE id=?',[newHash,user['id']])
sessions=(out/'sessions').resolve();archive=(out/('retired-sessions-'+uuid.uuid4().hex[:8])).resolve();assert sessions.parent==out.resolve()and archive.parent==out.resolve();archive.mkdir();moved=[]
for p in sessions.iterdir():
 assert p.is_file()and not p.is_symlink()and p.name.startswith('sess_');p.rename(archive/p.name);moved.append(p.name)
r=admin.get(base+'edit_entry.php',params={'area':1,'room':1,'year':2030,'month':4,'day':22,'hour':9},timeout=25);body=BeautifulSoup(r.text,'html.parser');assert not any('edit_entry_handler'in f.get('action','')for f in body.find_all('form'))
after=query('SELECT id,password_hash FROM mrbs_users ORDER BY id');assert len(after)==3 and all(a['password_hash']!=b['password_hash']for a,b in zip(after,before));count=query('SELECT COUNT(*) AS n FROM mrbs_entry')[0]['n'];assert count==151
(out/'cleanup.json').write_text(json.dumps({'database':'mrbs_privacy_handler_review','ownedLocalDatabaseOnly':True,'syntheticUserPasswordsRotated':3,'activeSessionFilesArchived':len(moved),'sessionsRetainedUnderOwnedTmp':True,'oldAuthenticatedSessionCannotOpenBookingEditor':True,'bookingHistoryRetained':count,'sourceGlobalSettingsOrOriginalConfigChanged':False,'productionRequests':0,'serviceStops':0,'rateCapChanges':0},indent=2)+'\n',encoding='utf-8');print('Owned source fixture cleanup verified: passwords rotated, sessions archived, old session no booking editor;151 entries retained')
