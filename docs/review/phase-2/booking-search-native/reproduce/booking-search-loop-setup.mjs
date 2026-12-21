import fs from 'node:fs';
const f=JSON.parse(fs.readFileSync('tmp/booking-search-fixture.json','utf8'));
export async function setup(page,context,{engine,index,runRoot,phase}){
 if(phase==='beforeNavigate'){
  if(index===1){if(engine==='playwright')await context.addInitScript(token=>localStorage.setItem('auth_token',token),f.employee.token);else await page.evaluateOnNewDocument(token=>localStorage.setItem('auth_token',token),f.employee.token);page.on('response',r=>{if(r.status()>=400)fs.appendFileSync(runRoot+'/http-errors.jsonl',JSON.stringify({engine,status:r.status(),path:new URL(r.url()).pathname})+'\n');});}return;
 }
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('nav[aria-label="Booking views"] button')).some(b=>b.textContent==='Search'));
 await page.evaluate(()=>Array.from(document.querySelectorAll('nav[aria-label="Booking views"] button')).find(b=>b.textContent==='Search').click());
 await page.waitForSelector('#global-booking-keyword');
 await page.evaluate(()=>{const input=document.querySelector('#global-booking-keyword');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'NeedleAlpha');input.dispatchEvent(new Event('input',{bubbles:true}));});
 await page.waitForFunction(()=>document.querySelector('#global-booking-keyword').value==='NeedleAlpha');
 await page.evaluate(()=>document.querySelector('#global-booking-keyword').closest('form').requestSubmit());
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('section[aria-label="Booking search results"] tbody tr')).length===25);
 await page.evaluate(()=>{const region=document.querySelector('section[aria-label="Booking search results"]');region.scrollIntoView({block:innerWidth<600?'start':'end'});});
 const valid=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('section[aria-label="Booking search results"]').innerText.includes('NeedleAlpha 01'));
 if(!valid)throw Error('Search results missing or viewport overflow');
}
