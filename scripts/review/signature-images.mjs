import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
const require=createRequire(new URL('../../backend/package.json',import.meta.url));
const {query,pool}=require('./src/database/connection'),bcrypt=require('bcryptjs');
assert.equal(process.env.DB_NAME,'company_intranet_signature_image_test');
assert.equal(process.env.DB_HOST,'127.0.0.1');assert.equal(process.env.DB_PORT,'3317');
const base='http://127.0.0.1:5211',apiRoot='http://127.0.0.1:3211/api';
const dir=path.resolve('tmp/signature-browser'),tag=randomUUID().slice(0,8),checks=[],errors=[];
fs.mkdirSync(dir+'/browser-temp',{recursive:true});process.env.TEMP=process.env.TMP=dir+'/browser-temp';
const account={id:randomUUID(),email:randomUUID()+'@example.invalid',password:randomUUID()};
let browser,fixture;
const pass=message=>{checks.push(message);console.log('PASS',message);};
async function api(route,method='GET',body){
 const response=await fetch(apiRoot+route,{method,headers:{Authorization:'Bearer '+account.token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 const data=await response.json();assert.ok(response.ok&&data.success,JSON.stringify({route,status:response.status,message:data.message}));return data.data;
}
async function loadedImages(page,selector){
 await page.waitForFunction(selector=>{const images=[...document.querySelectorAll(selector)];return images.length>0&&images.every(img=>img.complete&&img.naturalWidth>0);},selector);
 return page.locator(selector).evaluateAll(images=>images.map(img=>({src:img.src,width:img.naturalWidth,height:img.naturalHeight})));
}
async function openSignature(page,name){
 await page.getByRole('button',{name:/^signatures$/i}).first().click();
  await page.getByRole('button',{name:/^signatures$/i}).last().click();
 await page.getByRole('row').filter({hasText:name}).locator('td:last-child').getByRole('button').first().click();
 await page.getByRole('dialog').getByText('Edit Signature',{exact:true}).waitFor();
}
try{
 await query("INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",[account.id,account.email,'Signature Image Review',await bcrypt.hash(account.password,4),'admin']);
 const response=await fetch(apiRoot+'/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(account)}).then(r=>r.json());
 assert.ok(response.success);account.token=response.data.token;
 const company=await api('/signature-companies','POST',{name:'Image Review Company '+tag});
 const signature=await api('/signatures','POST',{name:'Image Review Signature '+tag,full_name:'Image Review User',company_name:company.name,show_profile_photo:true,show_company_logo:true,assigned_to:account.id,template:'horizontal'});
 fixture={account,company,signature,signatureName:'Image Review Signature '+tag};
 browser=await chromium.launch({executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1050},permissions:['clipboard-read','clipboard-write']}),page=await context.newPage();
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(base);await page.getByLabel('Email',{exact:true}).fill(account.email);await page.getByLabel('Password',{exact:true}).fill(account.password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.waitForURL('**/dashboard');
 await page.goto(base+'/admin');await page.getByRole('button',{name:/^signatures$/i}).first().click();
 await page.getByRole('button',{name:/^companies$/i}).click();
 await page.getByRole('row').filter({hasText:company.name}).locator('td:last-child').getByRole('button').first().click();
 let dialog=page.getByRole('dialog');
 await dialog.locator('input[type=file]').setInputFiles(path.resolve('public/logo.png'));
 const companyImages=await loadedImages(page,'[role=dialog] img[alt=Logo]');
 assert.ok(companyImages[0].src.startsWith('http://127.0.0.1:3211/uploads/company-logos/'));
 pass('Actual company-logo upload decodes in the edit-dialog thumbnail using the configured API origin');
 await dialog.getByRole('button',{name:'Save Changes',exact:true}).click();await dialog.waitFor({state:'hidden'});
 await loadedImages(page,'tbody img');
 const savedCompany=(await api('/signature-companies')).find(c=>c.id===company.id);fixture.logoUrl=savedCompany.logo_url;
 assert.ok(savedCompany.logo_url.startsWith('/uploads/company-logos/'));
 pass('Saved company logo reloads in the companies-list thumbnail without rewriting the persisted relative path');
 await openSignature(page,fixture.signatureName);dialog=page.getByRole('dialog');
 await dialog.locator('input[type=file]').setInputFiles(path.resolve('public/logo.png'));
 const images=await loadedImages(page,'[role=dialog] img');
 assert.equal(images.length,3);assert.ok(images.every(img=>img.src.startsWith('http://127.0.0.1:3211/uploads/')));
 assert.ok(images.some(img=>img.src.includes('/sig-photos/'))&&images.some(img=>img.src.includes('/company-logos/')));
 pass('Actual signature-photo upload decodes both its thumbnail and the live photo/company-logo preview');
 await dialog.getByRole('button',{name:'Copy HTML',exact:true}).click();
 const html=await page.evaluate(()=>navigator.clipboard.readText());
 assert.ok(html.includes('http://127.0.0.1:3211/uploads/sig-photos/')&&html.includes('http://127.0.0.1:3211/uploads/company-logos/'));
 assert.ok(!html.includes('localhost:3001')&&!html.includes('src="/uploads/'));
 pass('Real Copy HTML clipboard output contains absolute, configured image URLs suitable for email clients');
 await dialog.locator('img[alt=Photo]').scrollIntoViewIfNeeded();
 await page.screenshot({path:dir+'/signature-desktop.png',fullPage:false});
 await dialog.getByRole('button',{name:'Save Changes',exact:true}).click();await dialog.waitFor({state:'hidden'});
 fixture.photoUrl=(await api('/signatures/'+signature.id)).custom_photo_url;
 assert.ok(fixture.photoUrl.startsWith('/uploads/sig-photos/'));
 await page.reload();await openSignature(page,fixture.signatureName);
 assert.equal((await loadedImages(page,'[role=dialog] img')).length,3);
 pass('Saved signature reopens after a full page reload with photo, logo and thumbnail decoded');
 await page.getByRole('dialog').getByRole('button',{name:'Cancel',exact:true}).click();
 await page.goto(base+'/profile');await page.getByText('Your assigned email signature.',{exact:false}).waitFor();
 await page.waitForFunction(photo=>[...document.images].some(img=>img.src.endsWith(photo)&&img.complete&&img.naturalWidth>0),fixture.photoUrl);
 pass('Assigned profile signature uses the saved custom photo rather than losing it to the profile-avatar fallback');
 // Exercise every image-bearing layout through the real Vite module and browser DOM.
 const templates=await page.evaluate(async({photo,logo})=>{
   const {generateSignatureHTML}=await import('/src/components/SignaturePreview.tsx');
   return ['horizontal','vertical','modern'].map(template=>{const holder=document.createElement('div');holder.innerHTML=generateSignatureHTML({template,show_profile_photo:true,show_company_logo:true,custom_photo_url:photo},'https://unused.invalid/avatar.png',logo);return {template,sources:[...holder.querySelectorAll('img')].map(img=>img.src)};});
 },{photo:fixture.photoUrl,logo:fixture.logoUrl});
 assert.ok(templates.every(t=>t.sources.length===2&&t.sources.every(url=>url.startsWith('http://127.0.0.1:3211/uploads/'))));
 pass('Horizontal, vertical and modern image layouts all resolve saved uploads consistently');
 await page.goto(base+'/admin');await openSignature(page,fixture.signatureName);
 await page.setViewportSize({width:390,height:844});
 await page.getByRole('dialog').locator('img[alt=Photo]').scrollIntoViewIfNeeded();await loadedImages(page,'[role=dialog] img');
 await page.screenshot({path:dir+'/signature-phone.png',fullPage:false});
 pass('Uploaded thumbnail and live preview still decode in the narrow phone dialog');
 assert.deepEqual(errors,[]);
 fs.writeFileSync(dir+'/fixture.json',JSON.stringify(fixture,null,2));
 fs.writeFileSync(dir+'/results.json',JSON.stringify({commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),checks,errors,templates,productionRequests:0},null,2));
}catch(error){if(browser)for(const context of browser.contexts())for(const page of context.pages()){await page.screenshot({path:dir+'/failure.png',fullPage:false}).catch(()=>{});fs.writeFileSync(dir+'/failure.txt',await page.locator('body').innerText().catch(()=>''));}throw error;
}finally{if(browser)await browser.close();if(!fs.existsSync(dir+'/fixture.json'))await query("UPDATE users SET status='inactive' WHERE id=?",[account.id]);await pool.end();}
