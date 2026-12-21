import fs from 'node:fs';
const fixture=JSON.parse(fs.readFileSync('tmp/entry-fields-fixture.json','utf8'));
export async function setup(page,context,{engine,index,runRoot,phase}) {
 if(phase==='beforeNavigate') {
  if(index===1) {
   if(engine==='playwright') await context.addInitScript(token=>localStorage.setItem('auth_token',token),fixture.actor.token);
   else await page.evaluateOnNewDocument(token=>localStorage.setItem('auth_token',token),fixture.actor.token);
   page.on('response',r=>{if(r.status()>=400)fs.appendFileSync(runRoot+'/http-errors.jsonl',JSON.stringify({engine,status:r.status(),path:new URL(r.url()).pathname})+'\n');});
  }
  return;
 }
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(el=>el.textContent.includes('Entry field acceptance')&&el.textContent.includes('Field settings area')));
 await page.evaluate(()=>Array.from(document.querySelectorAll('button')).find(el=>el.textContent.includes('Entry field acceptance')&&el.textContent.includes('Field settings area')).click());
 await page.waitForSelector('[role="dialog"]');
 await page.evaluate(()=>Array.from(document.querySelectorAll('summary')).find(el=>el.textContent.trim()==='Custom booking fields').click());
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('summary')).find(el=>el.textContent.trim()==='Custom booking fields').parentElement.open);
 await page.evaluate(()=>Array.from(document.querySelectorAll('summary')).find(el=>el.textContent.trim()==='Custom booking fields').scrollIntoView({block:'start'}));
 const valid=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&Array.from(document.querySelectorAll('summary')).find(el=>el.textContent.trim()==='Custom booking fields').parentElement.scrollWidth<=Array.from(document.querySelectorAll('summary')).find(el=>el.textContent.trim()==='Custom booking fields').parentElement.clientWidth+2);
 if(!valid)throw Error('Structured custom fields overflow viewport');
}
