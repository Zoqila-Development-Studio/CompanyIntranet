from pathlib import Path
import hashlib,json,subprocess
root=Path.cwd();src=root/'tmp/phase-review/mrbs';out=root/'tmp/phase-review/accessibility-locale-readonly';pin='87e8b90a77554915cf0386fae1abd343e01969b3';old='38d51e05f4a0ab39820f3830ca5dcae5f34d8546';rows=[]
paths=['LANGUAGE.md','web/systemdefaults.inc.php','web/functions.inc','web/lib/MRBS/Language.php','web/lib/MRBS/Intl/Locale.php','web/lib/MRBS/Intl/LocaleEmulator.php','web/lib/MRBS/DateTime.php','web/style.inc','web/css/mrbs-print.css.php','web/css/mrbs-rtl.css.php','web/js/datepicker.js.php','web/lib/MRBS/Calendar/CalendarMultislot.php','web/lib/MRBS/Calendar/CalendarMonthOneRoom.php']
for path in paths:
 a=subprocess.check_output(['git','show',pin+':'+path],cwd=src);p=subprocess.run(['git','show',old+':'+path],cwd=src,capture_output=True);b=p.stdout if p.returncode==0 else None
 row={'path':path,'pinnedSha256':hashlib.sha256(a).hexdigest(),'reportedTagSha256':hashlib.sha256(b).hexdigest()if b else None,'identicalAcrossTags':a==b}
 if path.startswith('web/'):
  actual=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/'+path.removeprefix('web/')]);row['actualRuntimeMatchesPinned']=actual.replace(b'\r\n',b'\n')==a.replace(b'\r\n',b'\n');assert row['actualRuntimeMatchesPinned']
 rows.append(row)
def function_block(rev,name):
 t=subprocess.check_output(['git','show',rev+':web/functions.inc'],cwd=src).decode();start=t.index('function '+name+'(');end=t.index('\n}',start)+2;return t[start:end]
functions=[{'name':name,'identicalAcrossTags':function_block(pin,name)==function_block(old,name)}for name in ['datetime_format','is_ampm','hour_min','is_invalid_datetime','cross_dst','get_loc_field_name']]
(out/'source-digest.json').write_text(json.dumps({'pinnedCommit':pin,'reportedProductionTagCommit':old,'nativeInspectionCommit':'b608b85cf7dfdc4e33439e98b6bdedec92c0da72','files':rows,'functions':functions,'note':'Tag comparison is static, not an older runtime or present production verification'},indent=2)+'\n',encoding='utf-8')
print(json.dumps({'staticFiles':len(rows),'runtimeFileChecks':sum('actualRuntimeMatchesPinned'in r for r in rows),'functions':functions}))
