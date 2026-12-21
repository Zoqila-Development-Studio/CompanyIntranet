import fs from 'node:fs';
import path from 'node:path';
const fixture=JSON.parse(fs.readFileSync(path.resolve('tmp/quota-ui-loop/private-fixture.json'),'utf8'));
export async function setup(page,context,{phase,engine,index,runRoot}){
 if(phase==='beforeNavigate'){
  const init=token=>{if(location.origin==='http://127.0.0.1:5202')localStorage.setItem('auth_token',token);};
  if(engine==='playwright')await context.addInitScript(init,fixture.admin.token);else await page.evaluateOnNewDocument(init,fixture.admin.token);
  return;
 }
 const wait=fn=>engine==='playwright'?page.waitForFunction(fn,null,{timeout:20000}):page.waitForFunction(fn,{timeout:20000});
 const areaName=fixture.area.name;
 await (engine==='playwright'?page.waitForFunction(name=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes(name)),areaName,{timeout:20000}):page.waitForFunction(name=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes(name)),{timeout:20000},areaName));
 await page.evaluate(name=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes(name)).focus(),areaName);await page.keyboard.press('Enter');
 await page.waitForSelector('[role="dialog"]');
 await page.evaluate(()=>[...document.querySelector('[role="dialog"]').querySelectorAll('summary')].find(s=>s.textContent.trim()==='Booking quotas').focus());await page.keyboard.press('Enter');
 await wait(()=>{const label=[...document.querySelector('[role="dialog"]').querySelectorAll('label')].find(l=>l.textContent.trim()==='day Clock time (seconds)');const field=label&&document.getElementById(label.htmlFor);return field&&!field.disabled&&field.value==='90';});
 await page.evaluate(()=>{const label=[...document.querySelector('[role="dialog"]').querySelectorAll('label')].find(l=>l.textContent.trim()==='day Clock time (seconds)');const field=document.getElementById(label.htmlFor);field.scrollIntoView({block:'center'});field.focus();});
 await new Promise(resolve=>setTimeout(resolve,300));
 await page.keyboard.press('ArrowUp');await wait(()=>document.activeElement.value==='91');await page.keyboard.press('ArrowDown');await wait(()=>document.activeElement.value==='90');
 const geometry=await page.evaluate(()=>{const dialog=document.querySelector('[role="dialog"]'),box=dialog.getBoundingClientRect(),field=document.activeElement,f=field.getBoundingClientRect();const countLabel=[...dialog.querySelectorAll('label')].find(l=>l.textContent.trim()==='day Booking count');return{top:box.top,bottom:box.bottom,width:box.width,height:box.height,viewportHeight:innerHeight,viewportWidth:innerWidth,documentWidth:document.documentElement.scrollWidth,fieldTop:f.top,fieldBottom:f.bottom,seconds:field.value,count:document.getElementById(countLabel.htmlFor).value,background:getComputedStyle(dialog).backgroundColor,focusedField:field.type==='number'};});
 if(geometry.seconds!=='90'||geometry.count!=='2'||!geometry.focusedField||geometry.top< -1||geometry.bottom>geometry.viewportHeight+1||geometry.documentWidth>geometry.viewportWidth+1||geometry.fieldTop<geometry.top||geometry.fieldBottom>geometry.bottom)throw Error('Quota controls or stable viewport geometry failed: '+JSON.stringify(geometry));
 if(fixture.palette==='dark'&&geometry.background!=='rgb(15, 23, 42)')throw Error('Saved dark theme was not applied');
 fs.appendFileSync(path.join(runRoot,'quota-geometry.jsonl'),JSON.stringify({engine,index,palette:fixture.palette,...geometry})+'\n');
}
