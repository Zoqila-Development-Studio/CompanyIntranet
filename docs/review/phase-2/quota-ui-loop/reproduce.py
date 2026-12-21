from pathlib import Path
import os,json,subprocess,urllib.request,sys,hashlib
p=Path(__file__).parent;tree=p/'quota-parity';out=tree/'tmp/quota-ui-loop';f=json.loads((out/'private-fixture.json').read_text());palette,size=sys.argv[1:];assert(palette,size)in[('company','desktop'),('dark','phone')]
rows=[row for row in json.loads((out/'loops.json').read_text())if row['exitCode']==0]if(out/'loops.json').exists()else[]
if any(row['palette']==palette and row['size']==size for row in rows):raise SystemExit('Already qualified; preserve the existing batch')
ui='5637d171d087311857f9206fa642c4809e712974'
def git(*args):return subprocess.check_output(['git',*args],cwd=tree,text=True).strip()
assert not git('diff','--name-only',ui,'HEAD','--','src','vite.config.ts','package.json','package-lock.json');assert not git('diff','--name-only','HEAD','--','src')
files=git('ls-files','src','vite.config.ts','package.json','package-lock.json').splitlines();hashes=lambda:{file:hashlib.sha256((tree/file).read_bytes()).hexdigest()for file in files};before=hashes();head=git('rev-parse','HEAD')
def put(key,value):
 request=urllib.request.Request('http://127.0.0.1:3202/api/preferences/'+key,data=json.dumps({'value':value}).encode(),method='PUT',headers={'Content-Type':'application/json','Authorization':'Bearer '+f['admin']['token']})
 with urllib.request.urlopen(request)as response:
  assert response.status==200;return int(response.headers.get('X-RateLimit-Remaining','-1'))
remaining=put('use_admin_theme',palette=='company')
if palette=='dark':remaining=put('theme_colors',{'primary':'#3b82f6','secondary':'#6366f1','accent':'#8b5cf6','foreground':'#e2e8f0','background':'#0f172a','headerBg':'#1e293b','headerText':'#e2e8f0','sidebarBg':'#1e293b','sidebarText':'#e2e8f0'})
assert remaining>=200,'Wait for the existing rate-limit window before starting this batch'
f['palette']=palette;(out/'private-fixture.json').write_text(json.dumps(f,indent=2));old=set((tree/'tmp/screenshot-loop').glob('*'));env=os.environ.copy();env['PUPPETEER_EXECUTABLE_PATH']='C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';env['TEMP']=env['TMP']=str(out/'browser-temp');(out/'browser-temp').mkdir(exist_ok=True)
command=[str(p/'node-runtime/node-v22.12.0.exe'),str(out/'screenshot-loop-quota.mjs'),'--repo',str(tree),'--url','http://127.0.0.1:5202/admin?section=boardroom&view=rooms','--setup',str(tree/'scripts/review/quota-loop-setup.mjs'),'--loops','2','--viewport','1440x1050'if size=='desktop'else'390x844','--selector','body','--wait','300']
log=out/(palette+'-'+size+'.txt')
with log.open('w',encoding='utf-8')as stream:process=subprocess.run(command,cwd=tree,env=env,stdout=stream,stderr=subprocess.STDOUT)
new=set((tree/'tmp/screenshot-loop').glob('*'))-old;assert len(new)==1;after=hashes();assert before==after
row={'palette':palette,'size':size,'exitCode':process.returncode,'runRoot':str(new.pop()),'log':log.name,'remainingBefore':remaining,'uiCommit':ui,'loadedApiCommit':ui,'checkoutHeadBefore':head,'checkoutHeadAfter':git('rev-parse','HEAD'),'frontendHashesBefore':before,'frontendHashesAfter':after,'command':command};rows.append(row);(out/'loops.json').write_text(json.dumps(rows,indent=2));print(palette,size,'exit',process.returncode,flush=True);raise SystemExit(process.returncode)
