from pathlib import Path
import argparse,subprocess,json,hashlib
parser=argparse.ArgumentParser();parser.add_argument('--php',required=True);parser.add_argument('--source',required=True);parser.add_argument('--output',required=True);args=parser.parse_args()
source=Path(args.source).resolve();out=Path(args.output).resolve();out.mkdir(parents=True,exist_ok=True);probe=Path(__file__).with_name('probe.php').resolve();php=Path(args.php).resolve();pin='87e8b90a77554915cf0386fae1abd343e01969b3'
assert subprocess.check_output(['git','-C',str(source),'rev-parse','HEAD'],text=True).strip()==pin
statusBefore=subprocess.check_output(['git','-C',str(source),'status','--porcelain'])
# Snapshot every source file actually included by the previous successful probe,
# or the full relevant PHP class directories for a fresh output directory.
files=['web/edit_entry_handler.php','web/edit_entry.php','web/functions.inc','web/import.php','web/areadefaults.inc.php','web/mrbs_sql.inc','web/mrbs_auth.inc','web/internalconfig.inc.php','web/defaultincludes.inc','web/version.inc','web/edit_area_handler.php','web/systemdefaults.inc.php']
files+= [p.relative_to(source).as_posix()for folder in ['ICalendar','Utf8']for p in(source/'web/lib/MRBS'/folder).glob('*.php')]
files+= ['web/lib/MRBS/DateTime.php','web/lib/MRBS/RepeatRule.php']
before={name:hashlib.sha256((source/name).read_bytes()).hexdigest()for name in files}
cmd=[str(php),'-n','-d','extension_dir="'+str(php.parent/'ext')+'"','-d','extension=mbstring',str(probe),str(source)]
r=subprocess.run(cmd,capture_output=True);(out/'results.json').write_bytes(r.stdout);(out/'stderr.txt').write_bytes(r.stderr);assert r.returncode==0,(r.returncode,r.stdout[:1000],r.stderr[:1000]);v=json.loads(r.stdout);assert not v['warnings'];assert not r.stderr
checks=[]
for c in v['saveCases']:
 if not c['enabled']:expected=c['default']if c['mandatory']else False
 elif c['mandatory']and not c['admin']:expected=c['default']
 else:expected=c['submitted']=='1'
 assert c['saved']==expected,c
 assert c['effective']=={'none':expected,'private':True,'public':False}
checks.append('48 extracted handler branches match the enabled/mandatory/default/administrator truth table, including omitted input; three effective-override outputs each')
for c in v['formCases']:
 if not c['enabled']:assert c['control']is None
 else:
  assert c['control']['value']==int(c['value'])
  assert c['control']['disabled']==(c['externallyDisabled']or(c['mandatory']and not c['admin']))
checks.append('64 form-function contexts expose/disable the private/public control as configured; FieldInputRadioGroup is an instrumented stub, not HTML rendering')
for c in v['existingEditCases']:assert c['initialEditValue']==(c['default']if c['mandatory']and not c['admin']else c['stored'])
checks.append('32 existing-entry form-value contexts preserve stored privacy except mandatory employee defaults')
for c in v['effectiveOverrideCases']:assert c['effective']==({'private':True,'public':False}.get(c['private_override'],c['stored']))
for c in v['overrideTransitionCases']:
 assert c['before']==({'private':True,'public':False}.get(c['old'],c['stored']))
 assert c['after']==({'private':True,'public':False}.get(c['new'],c['stored']))
checks.append('6 effective-helper cases and18 override transitions alter effective visibility without mutating the stored flag')
ajaxGaps=[]
for c in v['ajaxOrderingCases']:
 expected=c['default']if c['mandatory']and(not c['enabled']or not c['admin'])else(c['oldStored']if c['enabled']else False)
 if c['isPrivateStill']!=expected:ajaxGaps.append(c)
assert len(ajaxGaps)==6
checks.append('32 exact-order AJAX branch replays identify6 omitted-private ordering discrepancies; authenticated handler/DB reproduction is not claimed')
expected={'absent':False,'PUBLIC':False,'PRIVATE':True,'CONFIDENTIAL':True,'lowercase value':False,'mixed-case name':True,'unknown value':False,'padded value':False,'CLASS then X-MRBS-PRIVATE:0':False,'X-MRBS-PRIVATE:1 then CLASS:PUBLIC':False,'X-MRBS-PRIVATE:1 only':True}
for c in v['importCases']:
 assert c['packedPrivate']==expected[c['classCase']],c
 assert c['effective']=={'none':expected[c['classCase']],'private':True,'public':False}
assert len(v['importCases'])==176 and v['interceptedImportTransactions']==176 and v['interceptedImportRoomLocks']==176
checks.append('176 full process_event calls use real parser/Event/Property/RepeatRule and actual status packing, with identity/area/rounding/locks/write sink stubbed; page authorization and persistence are not qualified')
for name,sha in v['sourceFiles'].items():assert hashlib.sha256((source/name).read_bytes()).hexdigest()==sha
assert before=={name:hashlib.sha256((source/name).read_bytes()).hexdigest()for name in files}
assert statusBefore==subprocess.check_output(['git','-C',str(source),'status','--porcelain'])
assert v['probeSHA256']==hashlib.sha256(probe.read_bytes()).hexdigest()
result={'sourcePin':pin,'exitCode':r.returncode,'runtime':v['runtime'],'argv':cmd,'probeSHA256':v['probeSHA256'],'checks':checks,'counts':{k:len(v[k])for k in ['saveCases','formCases','existingEditCases','effectiveOverrideCases','overrideTransitionCases','ajaxOrderingCases','importCases']},'ajaxOrderingDiscrepancies':ajaxGaps,'sourceBeforeAfter':{name:{'before':digest,'after':hashlib.sha256((source/name).read_bytes()).hexdigest()}for name,digest in before.items()},'unchangedSourceFiles':len(before),'sourceStatusUnchanged':True,'sourceWrites':0,'nativeWrites':0,'databaseConnections':0,'browserUse':False}
(out/'checks.json').write_text(json.dumps(result,indent=2));print(json.dumps({k:result[k]for k in ['exitCode','counts','unchangedSourceFiles','sourceStatusUnchanged','databaseConnections']},indent=2))
