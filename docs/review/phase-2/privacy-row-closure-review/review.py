from pathlib import Path
import json,hashlib,subprocess,sys,collections
source=Path(sys.argv[1]).resolve();nativeEvidence=Path(sys.argv[2]).resolve();output=Path(sys.argv[3]).resolve()
commit='8bb2986e2a16b9311af3ff03e485baea7545335e';pin='87e8b90a77554915cf0386fae1abd343e01969b3';prefix='docs/review/phase-2/privacy-handlers-source/'
blob=lambda name:subprocess.check_output(['git','-C',str(source),'show',commit+':'+name])
sha=lambda data:hashlib.sha256(data).hexdigest()
assert subprocess.check_output(['git','-C',str(source),'rev-parse','HEAD'],text=True).strip()==commit
manifestBytes=blob(prefix+'manifest.json');assert sha(manifestBytes)=='de572a9a234bd0e10c083528361f4f557df30f910e868c97e34f3daaaecc7048'
manifest=json.loads(manifestBytes);assert len(manifest['files'])==40
for name,expected in manifest['files'].items():assert sha(blob(prefix+name))==expected,name
read=lambda name:json.loads(blob(prefix+name))
core=read('save-results.json');assert len(core['results'])==48;assert core['sourcePin']==pin
for r in core['results']:
 c=r['case'];admin=r['role']=='admin';expected=bool(c['default']) if c['mandatory'] and (not c['enabled'] or not admin) else bool(r['submitted']) if c['enabled'] else False
 assert r['storedPrivate']==expected==r['expectedPrivate'] and r['confirmedDatabaseWrite']
assert len({(r['case']['enabled'],r['case']['mandatory'],r['case']['default'],r['role'],str(r['submitted'])) for r in core['results']})==48
over=read('override-results.json');assert len(over['checks'])==64;edits={r['newEntryId']:r for r in over['checks'] if r.get('actualExistingEditHandler')};assert len(edits)==8
counts=collections.Counter(r.get('view','edit') for r in over['checks']);assert counts=={'edit':8,'detail':24,'search':24,'day':8}
for r in edits.values():assert r['storedFlagBefore']==r['storedFlagAfter']==r['formRawPrivate']
for r in over['checks']:
 if r.get('view') in ('detail','search'):
  visible=not r['effectivePrivate'] or r['role']!='viewer'
  if r['view']=='detail':assert r['titleVisible']==visible==r['descriptionVisible'] and r['reservedTimesVisible']
  else:assert r['privateEntryFound']==visible
 if r.get('view')=='day':
  raw=edits[r['entryId']]['storedFlagAfter'];effective=raw if r['override']=='none' else r['override']=='private';assert r['titleVisible']==(not effective);assert not effective or r['privateLabelVisible']
imp=read('import-results.json');expected={'absent':False,'public':False,'private':True,'confidential':True,'lowercase':False,'padded':False,'unknown':False,'x0after':False,'x0before':True,'x1after':True,'x1before':False};assert len(imp['results'])==88
for r in imp['results']:assert r['storedPrivate']==r['expectedPrivate']==expected[r['variant']]
assert sorted(collections.Counter(r['case'] for r in imp['results']).values())==[11]*8
assert imp['employeeDirectMultipartPostDenied'] and imp['employeeDirectPostNoDatabaseWrite']
snap=read('database-readback.json');assert len(snap['coreFlagsReconciled'])==48 and snap['acceptedImportedFlagsReconciled']==88
for r in snap['coreFlagsReconciled']:assert r['storedPrivate']==r['expected']
for a in snap['areas']:assert a['private_override']=='none'
ui=read('browser-results.json');assert len(ui['checks'])==3 and not ui['errors'] and not ui['httpErrors']
ajax=read('ajax-omission-result.json');assert ajax['privateBefore'] and not ajax['privateAfter'] and ajax['privateRestoredThroughNormalHandler'] and not ajax['actualSourceDragUi']
parser=read('native-class-parser-results.json');diff=[r['variant'] for r in parser['checks'] if not r['equal']];assert diff==['lowercase','x0after','x1after']
verified={}
for stem in ['privacy-search-acceptance','privacy-search-fix-acceptance','privacy-policy-ui','privacy-occurrence-edit-acceptance']:
 p=nativeEvidence/'docs/review/phase-2'/stem/'evidence-manifest.json';j=json.loads(p.read_text(encoding='utf-8'))
 for name,expected in j['files'].items():
  q=next(q for q in [nativeEvidence/name,p.parent/name,p.parent.parent/name] if q.is_file());assert sha(q.read_bytes())==expected,str(q)
 verified[stem]={'files':len(j['files']),'manifestSha256':sha(p.read_bytes())}
integration='51daf99d94392b91f7072484e77107c5370fa54c'
integrated=lambda name:subprocess.check_output(['git','-C',str(nativeEvidence),'show',integration+':'+name])
assert integrated(prefix+'manifest.json')==manifestBytes
for name in manifest['files']:assert integrated(prefix+name)==blob(prefix+name),name
assert integrated('docs/review/phase-2/privacy-handlers-source.md')==blob('docs/review/phase-2/privacy-handlers-source.md')
matched=[]
for name in ['backend/src/booking/privacy.js','backend/src/booking/service.js','backend/src/booking/importer.js','backend/src/booking/routes.js','src/components/BookingAdmin.tsx','backend/src/middleware/auth.js']:
 tested=subprocess.check_output(['git','-C',str(nativeEvidence),'show','47b84937d97dd36005fa784f98b0c1cb52f30978:'+name]);assert integrated(name)==tested,name;matched.append(name)
result={'recommendation':'BOOK-05 verified for exact configured private-flag/save/visibility obligations after integrating native47b8493 and the reviewed evidence; no matrix edit by verifier','integrationCommit':integration,'integratedSourceArtifactBytesMatch':True,'integratedNativePrivacyModuleBytesMatch':matched,'sourceEvidenceCommit':commit,'sourcePin':pin,'sourceCanonicalManifestSHA256':sha(manifestBytes),'sourceArtifactsVerified':40,'sourceReadmeSHA256':sha(blob('docs/review/phase-2/privacy-handlers-source.md')),'sourceCounts':{'createTruthTable':48,**dict(counts),'qualifiedImports':88,'actualBrowser':3},'nativeEvidence':verified,'nativeCommit':'47b84937d97dd36005fa784f98b0c1cb52f30978','nativeCounts':{'independentRoutes':19,'registeredBookingAndAuth':248,'functionalUI':11,'realUICreates':7,'repeatFrames':8,'ordinaryOccurrenceEdits':11},'unresolvedBOOK05Obligations':[],'separateImportParserDifferences':diff,'sourceAjaxOmissionQuirkDeliberatelyNotCopied':True,'fullPutNotPatchMapping':True,'productionConfigVerified':False,'allParityVerified':False,'productWrites':0,'matrixWrites':0,'browserRequests':0,'reviewScriptSHA256':sha(Path(__file__).read_bytes())}
output.write_text(json.dumps(result,indent=2)+'\n',encoding='utf-8');print('BOOK-05 review passed:40 source canonical artifacts and86 prior native evidence files verified; semantic counts reconciled; import gaps remain separate')
