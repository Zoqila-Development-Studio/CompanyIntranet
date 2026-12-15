import fs from 'node:fs';
import path from 'node:path';
const fixture=JSON.parse(fs.readFileSync(path.resolve('tmp/year-rounding-browser/private-fixture.json'),'utf8'));
export async function setup(page,context,{phase,engine,index}){
 if(phase==='beforeNavigate'){
  const init=token=>{if(location.origin==='http://127.0.0.1:5201')localStorage.setItem('auth_token',token);};
  if(engine==='playwright')await context.addInitScript(init,fixture.owner.token);else await page.evaluateOnNewDocument(init,fixture.owner.token);
  return;
 }
 const wait=fn=>engine==='playwright'?page.waitForFunction(fn,null,{timeout:20000}):page.waitForFunction(fn,{timeout:20000});
 await page.goto('http://127.0.0.1:5201/whiteboards/'+fixture.board.id);
 await page.waitForSelector('[data-testid="toolbar-freedraw"]');await page.waitForSelector('[data-save-status="saved"]');
 await page.evaluate(()=>{history.pushState({},'','/boardrooms');dispatchEvent(new PopStateEvent('popstate'));});await page.waitForSelector('[data-calendar-view]');
 const select=(label,value)=>engine==='playwright'?page.selectOption(`select[aria-label="${label}"]`,value):page.select(`select[aria-label="${label}"]`,value);
 await select('Site / area',fixture.periodArea.id);await select('Room',fixture.north.id);await select('View','year');
 await page.evaluate(()=>{const input=document.querySelector('input[aria-label="Calendar date"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'2030-03-18');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));});
 await wait(()=>document.querySelector('[data-year-day="2030-03-18"]')&&!document.querySelector('[aria-busy="true"]'));
 if(index%2===0){await select('Room','');await wait(()=>document.querySelector('[data-year-layout="all"]'));}
 await wait(()=>!document.querySelector('[aria-busy="true"]')&&document.querySelector('[data-year-state="reserved"]')&&(innerWidth>=768||document.querySelector('[aria-label="Mobile booking agenda"]').getBoundingClientRect().height>0));
 const value=await page.evaluate(()=>({styles:!!document.querySelector('style[data-vite-dev-id*="excalidraw"]'),overflow:document.documentElement.scrollWidth>innerWidth+1,reserved:document.querySelectorAll('[data-year-state="reserved"]').length,mobileAgenda:innerWidth>=640||document.querySelector('[aria-label="Mobile booking agenda"]').getBoundingClientRect().height>0}));
 if(!value.styles||value.overflow||!value.reserved||!value.mobileAgenda)throw Error('Combined canvas/Year screenshot contract failed: '+JSON.stringify(value));
}
