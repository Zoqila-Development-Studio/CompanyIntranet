import fs from 'node:fs';
import assert from 'node:assert/strict';
const fixture=JSON.parse(fs.readFileSync('tmp/signature-browser/fixture.json','utf8'));
const base='http://127.0.0.1:5211';
export async function setup(page,context,{phase,index,runRoot,engine}){
 if(phase==='beforeNavigate'){
  if(index!==1)return;
  await page.goto(base);await page.waitForSelector('input[type=email]');
  await page.evaluate(({email,password})=>{
   const set=(selector,value)=>{const input=document.querySelector(selector);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));};
   set('input[type=email]',email);set('input[type=password]',password);
   document.querySelector('button[type=submit]').click();
  },fixture.account);
  await page.waitForFunction(()=>location.pathname==='/dashboard');return;
 }
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.trim().toLowerCase()==='signatures'));
 await page.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim().toLowerCase()==='signatures').click());
 await page.waitForFunction(()=>[...document.querySelectorAll('button')].filter(b=>b.textContent.trim().toLowerCase()==='signatures').length>=2);
 await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.textContent.trim().toLowerCase()==='signatures').at(-1).click());
 await page.evaluate(name=>{window.__signatureReviewName=name;},fixture.signatureName);
 await page.waitForFunction(()=>[...document.querySelectorAll('tbody tr')].some(row=>row.textContent.includes(window.__signatureReviewName)));
 await page.evaluate(()=>[...document.querySelectorAll('tbody tr')].find(row=>row.textContent.includes(window.__signatureReviewName)).querySelector('td:last-child button').click());
 await page.waitForFunction(()=>{const images=[...document.querySelectorAll('[role=dialog] img')];return images.length===3&&images.every(image=>image.complete&&image.naturalWidth>0);});
 const geometry=await page.evaluate(()=>{document.querySelector('[role=dialog] img[alt=Photo]').scrollIntoView({block:'start'});const dialog=document.querySelector('[role=dialog]').getBoundingClientRect();return {viewport:innerWidth,page:document.documentElement.scrollWidth,dialog:dialog.width,images:[...document.querySelectorAll('[role=dialog] img')].map(image=>({width:image.naturalWidth,height:image.naturalHeight,host:new URL(image.src).host}))};});
 assert.ok(geometry.page<=geometry.viewport&&geometry.dialog<=geometry.viewport+1);
 assert.ok(geometry.images.every(image=>image.host==='127.0.0.1:3211'&&image.width>0&&image.height>0));
 fs.appendFileSync(runRoot+'/signature-geometry.jsonl',JSON.stringify({engine,index,...geometry})+'\n');
}
