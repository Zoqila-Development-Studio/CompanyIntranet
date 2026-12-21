import fs from 'node:fs';import assert from 'node:assert/strict';
const f=JSON.parse(fs.readFileSync('tmp/custom-choice-ui-private.json'));const base='http://127.0.0.1:5215';const scene=process.env.CHOICE_LOOP_SCENE;assert.ok(['employee','report'].includes(scene));
export async function setup(page,context,info){
 if(info.phase==='beforeNavigate'){
  if(page.url().startsWith(base)&&await page.evaluate(()=>!!localStorage.getItem('auth_token')))return;
  await page.goto(base);await page.evaluate(token=>localStorage.setItem('auth_token',token),f.actors[scene==='employee'?'owner':'admin'].token);return;
 }
 if(scene==='employee'){
  await page.waitForFunction(()=>[...document.querySelectorAll('button[aria-label^="Choice planning session,"]')].some(button=>button.getClientRects().length));await page.evaluate(()=>[...document.querySelectorAll('button[aria-label^="Choice planning session,"]')].find(button=>button.getClientRects().length).click());
  await page.waitForFunction(()=>[...document.querySelectorAll('[role="dialog"] select')].some(s=>s.value==='zzq'&&[...s.options].some(o=>o.textContent==='Coffee')));
  await page.evaluate(()=>{const select=[...document.querySelectorAll('[role="dialog"] select')].find(s=>s.value==='zzq');select.scrollIntoView({block:'center'});select.focus();});await page.keyboard.press('Tab');
 }else{
  await page.waitForSelector('[aria-label="Booking reports"]');await page.evaluate(()=>{const form=document.querySelector('[aria-label="Booking reports"] form'),set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;for(const input of form.querySelectorAll('input[type="date"]')){set.call(input,'2030-01-07');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));}});
  await page.evaluate(()=>document.querySelector('[aria-label="Booking reports"] button[type="submit"]').click());await page.waitForSelector('button[aria-label="Open booking details: Choice planning session"]');await page.evaluate(()=>document.querySelector('button[aria-label="Open booking details: Choice planning session"]').click());
  await page.waitForFunction(()=>{const d=document.querySelector('[role="dialog"]');return d&&d.textContent.includes('Coffee')&&!d.textContent.includes('Checking current booking access');});
  await page.evaluate(()=>[...document.querySelector('[role="dialog"]').querySelectorAll('button')].find(b=>b.textContent.trim()==='Back to report').focus());await page.keyboard.press('Tab');
 }
 const geometry=await page.evaluate(()=>{const d=document.querySelector('[role="dialog"]'),r=d.getBoundingClientRect();return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight,scrollWidth:d.scrollWidth,clientWidth:d.clientWidth,focusInside:d.contains(document.activeElement),labels:d.textContent.includes('Coffee'),raw:d.textContent.includes('zzq')};});
 assert.ok(geometry.left>=-1&&geometry.right<=geometry.width+1&&geometry.top>=-1&&geometry.bottom<=geometry.height+1);assert.ok(geometry.scrollWidth<=geometry.clientWidth+1);assert.ok(geometry.focusInside);assert.ok(geometry.labels);if(scene==='report')assert.equal(geometry.raw,false);
}
