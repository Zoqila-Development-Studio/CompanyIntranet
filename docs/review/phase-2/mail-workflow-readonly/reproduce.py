from pathlib import Path
import subprocess,json,hashlib,email,email.policy
root=Path.cwd();out=root/'tmp/phase-review/mail-workflow-readonly';out.mkdir(parents=True,exist_ok=True);pin='87e8b90a77554915cf0386fae1abd343e01969b3'
assert subprocess.check_output(['git','rev-parse','HEAD'],cwd=root/'tmp/phase-review/mrbs',text=True).strip()==pin
before=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);blocked='mail,fsockopen,pfsockopen,stream_socket_client,exec,shell_exec,system,passthru,popen,proc_open';payloads={}
for name,output in [('helper-probe.php','helper-results.json'),('mime-transport-stub.php','mime-results.json')]:
 source=Path(__file__).with_name(name)
 if not source.exists():source=root/'tmp/phase-review'/({'helper-probe.php':'mail-workflow-probe.php','mime-transport-stub.php':'mail-mime-transport-stub.php'}[name])
 php=source.read_text(encoding='utf-8');run=subprocess.run(['docker','exec','-i','-w','/var/www/html','mrbs-review-app','php','-d','disable_functions='+blocked],input=php,text=True,capture_output=True,timeout=30)
 assert run.returncode==0,(name,run.stdout,run.stderr);assert not run.stderr,run.stderr;d=json.loads(run.stdout);assert d['sentMessages']==0 and d['mailQueueCleared'];d['sourceCommit']=pin;d['configurationSha256']=hashlib.sha256(before).hexdigest();(out/output).write_text(json.dumps(d,indent=2)+'\n',encoding='utf-8');payloads[output]=d
mime=payloads['mime-results.json'];parsed=[]
for i,s in enumerate(mime['messages']):
 raw=s.encode('utf-8');m=email.message_from_bytes(raw,policy=email.policy.default);(out/f'message-{i+1}.eml').write_bytes(raw);parsed.append({'subject':m['Subject'],'to':m['To'],'cc':m['Cc'],'replyTo':m['Reply-To'],'autoSubmitted':m['Auto-Submitted'],'mimeType':m.get_content_type(),'parts':[{'type':p.get_content_type(),'method':p.get_param('method'),'filename':p.get_filename(),'disposition':p.get_content_disposition(),'content':p.get_payload(decode=True).decode('utf-8',errors='replace')if not p.is_multipart()else None}for p in m.walk()]})
assert parsed[0]['autoSubmitted']=='auto-generated' and 'actor@example.invalid' in parsed[0]['replyTo']
assert parsed[1]['mimeType']=='multipart/mixed'
parts=parsed[1]['parts'];assert {'text/plain','text/html','text/calendar','application/ics'}.issubset({p['type'] for p in parts})
assert next(p for p in parts if p['type']=='text/calendar')['method']=='REQUEST'
assert any(p['filename']=='custom-booking.ics' for p in parts)
assert parsed[2]['cc']is None and all(x in parsed[2]['to'] for x in ['owner@example.invalid','admin@example.invalid'])
(out/'mime-inspection.json').write_text(json.dumps({'sourceCommit':pin,'scope':'Decoded actual MIME produced through transport stub; no delivery','messages':parsed,'sentMessages':0},indent=2)+'\n',encoding='utf-8')
after=subprocess.check_output(['docker','exec','mrbs-review-app','cat','/var/www/html/config.inc.php']);assert before==after
print(json.dumps({'helperChecks':len(payloads['helper-results.json']['checks']),'mimeCaptureCases':len(mime['checks']),'mimeInspectionsPassed':True,'sourceConfigurationUnchanged':True,'sentMessages':0}))
