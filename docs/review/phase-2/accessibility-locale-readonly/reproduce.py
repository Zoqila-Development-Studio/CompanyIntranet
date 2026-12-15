from pathlib import Path
import base64,hashlib,json,subprocess,urllib.request,re
root=Path.cwd();source=root/'tmp/phase-review/mrbs';out=root/'tmp/phase-review/accessibility-locale-readonly';out.mkdir(parents=True,exist_ok=True)
pin='87e8b90a77554915cf0386fae1abd343e01969b3';assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=source,text=True).strip()==pin
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);probe=Path(__file__).with_name('helper-probe.php')
if not probe.exists():probe=root/'tmp/phase-review/accessibility-locale-probe.php'
cases=[{'accept':s,'kind':'formats'}for s in ['en-US','en-GB','fr-FR','de-DE','he-IL','af-ZA','ar-SA']]
cases += [{'accept':'fr-FR,en-US;q=0.8','disableAutomatic':True,'default':'en'},{'accept':'fr-FR','override':'de-DE'},{'accept':'fr-FR','override':'de-DE','cli':'he'},{'accept':'zz-ZZ,fr-CA;q=0.8,en;q=0.1'},{'accept':'no-NO'},{'accept':'zh-TW'},{'accept':'en-US','kind':'formats','zone':'Africa/Johannesburg'},{'accept':'en-US','kind':'formats','zone':'Europe/London','instant':'2030-06-14T13:05:00Z'}]
cases += [{'accept':'en-GB','kind':'dst','zone':'Europe/London','start':'2030-03-30T12:00:00Z','end':'2030-03-31T11:00:00Z','local':[2030,3,31,1,30]},{'accept':'en-GB','kind':'dst','zone':'Europe/London','start':'2030-10-26T11:00:00Z','end':'2030-10-27T12:00:00Z','local':[2030,10,27,1,30]},{'accept':'en-GB','kind':'dst','zone':'Australia/Lord_Howe','start':'2030-10-05T01:30:00Z','end':'2030-10-06T01:00:00Z','local':[2030,10,6,2,15]}]
cases += [{'accept':'he-IL','default':'fr','kind':'defaultFallback'}]
language_tags=sorted(p.name.removeprefix('lang.')for p in(source/'web/lang').glob('lang.*'))
cases += [{'accept':tag,'kind':'languageInventory'}for tag in language_tags]
results=[]
for case in cases:
 data=base64.b64encode(json.dumps(case).encode()).decode();run=subprocess.run(['docker','exec','-i','-e','LOCALE_PROBE_CASE='+data,'-w','/var/www/html','mrbs-review-app','php','-d','disable_functions=mail,fsockopen,pfsockopen,stream_socket_client,exec,shell_exec,system,passthru,popen,proc_open'],input=probe.read_text(encoding='utf-8'),text=True,encoding='utf-8',capture_output=True,timeout=20)
 assert run.returncode==0 and not run.stderr,(case,run.stdout,run.stderr);results.append(json.loads(run.stdout))
(out/'raw-helper-results.json').write_text(json.dumps(results,ensure_ascii=False,indent=2),encoding='utf-8')
assert [r['webLang']for r in results[:7]]==['en','en','fr','de','he','en','en']
assert results[0]['ampm'] and not results[1]['ampm'] and results[4]['rtl']
assert results[2]['customLabel']=='Projecteur fran\u00e7ais' and results[4]['customLabel']=='\u05de\u05e7\u05e8\u05df'
assert results[7]['webLang']=='en' and results[8]['webLang']=='de' and results[9]['webLang']=='he'
assert results[10]['webLang']=='fr' and results[11]['webLang']=='nb' and results[12]['webLang']=='zh-Hant'
assert results[13]['forced24']=='15:05' and results[14]['forced24']=='14:05'
for r in results:
 if r['case'].get('kind')=='formats':assert r['forced24Ampm']is False and r['forced12Ampm']is True and r['nextDayClock']=='* 01:05' and r['overrideFirstDay']==1 and r['directCalendarOverrideWeek']==53 and r['overrideWeekNumber']==r['normalWeekNumberBeforeOverride']
assert [(r['elapsed'],r['crossDst'],r['nominal'],r['invalidLocal'])for r in results if r['case'].get('kind')=='dst']==[(82800,-3600,86400,True),(90000,3600,86400,False),(84600,-1800,86400,True)]
assert results[18]['newBookingLabel']==results[2]['newBookingLabel']
assert len(language_tags)==33
assert [(r['case']['accept'],r['webLang'])for r in results if r['case'].get('kind')=='languageInventory'and r['webLang'].lower()!=r['case']['accept'].lower()]==[('eu','en'),('zh-hans','en'),('zh-hant','en')]
assert all(r['missingTag']=='&lt;probe&gt;'for r in results)
http=[]
for accept in ['en-US','fr-FR','he-IL','af-ZA','ar-SA']:
 req=urllib.request.Request('http://127.0.0.1:8187/index.php?view=day&view_all=1&area=1&year=2030&month=1&day=14',headers={'Accept-Language':accept})
 with urllib.request.urlopen(req,timeout=20)as response:body=response.read().decode('utf-8');status=response.status
 tags=re.findall(r'<html\b[^>]*>',body);styles=re.findall(r'<link\b[^>]*href="([^"]+)"[^>]*>',body)
 http.append({'acceptLanguage':accept,'status':status,'htmlTags':tags,'rtlStyles':[s for s in styles if 'rtl' in s],'printStyles':[s for s in styles if 'print' in s],'bookingPresent':'Team Standup'in body,'localizedRoom':results[[c['accept']for c in cases].index(accept)]['room'] if accept in [c['accept']for c in cases]else None,'screenOnlyCount':body.count('screenonly'),'newBookingAria':re.findall(r'aria-label="([^"]+)"',body)[:20],'bodySha256':hashlib.sha256(body.encode()).hexdigest()})
 (out/('http-'+accept+'.html')).write_text(body,encoding='utf-8')
assert all(r['status']==200 and r['bookingPresent']and r['printStyles']for r in http)
assert http[2]['rtlStyles'] and 'lang="he"'in http[2]['htmlTags'][-1] and not http[0]['rtlStyles']
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
(out/'helper-results.json').write_text(json.dumps({'sourceCommit':pin,'cases':results,'checksPassed':len(results),'configSha256':hashlib.sha256(before).hexdigest(),'sourceConfigurationUnchanged':True,'databaseConnections':0},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
(out/'http-results.json').write_text(json.dumps({'sourceCommit':pin,'cases':http,'scope':'Read-only anonymous HTTP DOM; no browser/render/print workflow claim','checksPassed':len(http)},ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({'helperCases':len(results),'httpCases':len(http),'sourceConfigurationUnchanged':True}))

