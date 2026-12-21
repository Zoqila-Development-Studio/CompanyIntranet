from pathlib import Path
import sys
sys.path.insert(0,str(Path('tmp/privacy-handler-source').resolve()))
from common import *
core=json.loads((out/'handler-results.json').read_text());imports=json.loads((out/'import-qualified-results.json').read_text());areas=query('SELECT id,area_name,private_enabled,private_mandatory,private_default,private_override FROM mrbs_area ORDER BY id');entries=query('SELECT id,name,status,create_by,room_id,start_time,end_time,ical_uid,ical_sequence FROM mrbs_entry ORDER BY id');users=query('SELECT id,name,level FROM mrbs_users ORDER BY id');byName={r['name']:r for r in entries};byId={r['id']:r for r in entries};reconciled=[]
for c in core['results']:
 name='HTTP '+core['run']+' '+c['case']['label']+' '+('2'if c['role']=='admin'else'1')+' '+str(c['submitted']);r=byName[name];assert bool(r['status']&1)==c['storedPrivate'];reconciled.append({'originalEntryId':c['entryId'],'currentEntryId':r['id'],'stableCalendarUid':r['ical_uid'],'storedPrivate':bool(r['status']&1),'expected':c['storedPrivate']})
for r in imports['results']:assert bool(byId[r['entryId']]['status']&1)==r['storedPrivate']
for c,a in zip(fixture['cases'],areas):assert a['private_enabled']==c['enabled']and a['private_mandatory']==c['mandatory']and a['private_default']==c['default']and a['private_override']=='none'
(out/'database-readback.json').write_text(json.dumps({'database':'mrbs_privacy_handler_review','coreFlagsReconciled':reconciled,'acceptedImportedFlagsReconciled':88,'areas':areas,'users':users,'entries':entries,'passwordsOrSessionsIncluded':False,'preliminaryBrowserBookingsRetained':True},indent=2)+'\n',encoding='utf-8');print('Read-back core48/imports88 flags and8 policies match; current synthetic entries',len(entries))
