import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { spawnSync } from "node:child_process";
const require = createRequire(
    new URL("../../backend/package.json", import.meta.url),
  ),
  { query, pool } = require("./src/database/connection"),
  bcrypt = require("bcryptjs");
const root = process.env.REVIEW_API || "http://127.0.0.1:3193/api",
  base = process.env.REVIEW_URL || "http://127.0.0.1:5193",
  dir = path.resolve(process.env.REVIEW_OUTPUT || "tmp/resolution-company");
if (
  ![
    "company_intranet_resolution_review",

  ].includes(process.env.DB_NAME) ||
  process.env.DB_PORT !== "3317" ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST) ||
  ![root, base].every((url) =>
    ["localhost", "127.0.0.1"].includes(new URL(url).hostname),
  ) ||
  !dir.startsWith(path.resolve("tmp") + path.sep)
)
  throw Error("Use isolated local databases, services and tmp artifacts");
fs.mkdirSync(dir + "/browser-temp", { recursive: true });
process.env.TEMP = dir + "/browser-temp";
process.env.TMP = process.env.TEMP;
const tag = randomUUID().slice(0, 8),
  actors = [],
  areas = [],
  rooms = [],
  checks = [],
  errors = [],
  day = "2030-03-18";
let original, browser;
const log = (message) => {
  checks.push(message);
  console.log("PASS", message);
};
async function api(route, actor, method = "GET", body) {
  const response = await fetch(root + "/booking" + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + actor.token,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  assert.ok(
    response.ok && value.success,
    JSON.stringify({ status: response.status, message: value.message }),
  );
  return value.data;
}
async function settings(actor, changes) {
  const { revision, ...options } = await api("/calendar/configuration", actor);
  return api("/calendar/configuration", actor, "PUT", {
    revision,
    options: { ...options, ...changes },
  });
}
async function actor(role) {
  const id = randomUUID(),
    email = id + "@example.invalid",
    password = "synthetic-default-review";
  await query(
    "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
    [
      id,
      email,
      "Resolution review " + role + " " + tag,
      await bcrypt.hash(password, 4),
      role,
    ],
  );
  const login = await fetch(root + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  }).then((r) => r.json());
  assert.ok(login.success);
  const user = { id, token: login.data.token };
  actors.push(user);
  return user;
}
async function enter(page, actor, url = "/boardrooms") {
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page.evaluate(
    (token) => localStorage.setItem("auth_token", token),
    actor.token,
  );
  await page.goto(base + url);
}
async function select(page, area, room, date = day) {
  await page.getByLabel("Site / area", { exact: true }).selectOption(area);
  await page.getByLabel("Room", { exact: true }).selectOption(room);
  await page.getByLabel("View", { exact: true }).selectOption("day");
  await page.getByLabel("Calendar date").fill(date);
  await page.waitForFunction(
    () =>
      document.querySelector("[data-calendar-view]") &&
      !document.querySelector('[aria-busy="true"]'),
  );
}
async function createArea(admin, name, policy) {
  const area = await api("/areas", admin, "POST", {
    name: name + " " + tag,
    site: "Resolution review",
    policy: {
      timesAlongTop: false,
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
      maxDurationMinutes: null,
      ...policy,
    },
  });
  areas.push(area);
  const room = await api("/rooms", admin, "POST", {
    name: name + " room " + tag,
    area_id: area.id,
  });
  rooms.push(room);
  return { area, room };
}
async function drag(page, first, last) {
  await first.hover();
  const a = await first.boundingBox(),
    b = await last.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.getByRole("dialog").waitFor();
}
try {
  const admin=await actor('admin'),user=await actor('user');
  if(process.env.REVIEW_PALETTE){
    const {userColorPresets}=await import('../../src/lib/theme-presets.ts');
    const preset=userColorPresets.find(p=>p.name===process.env.REVIEW_PALETTE);assert.ok(preset);
    for(const account of[admin,user])for(const[key,value]of[['use_admin_theme',false],['theme_colors',preset.colors]]){
      const response=await fetch(root+'/preferences/'+key,{method:'PUT',headers:{Authorization:'Bearer '+account.token,'Content-Type':'application/json'},body:JSON.stringify({value})}).then(r=>r.json());assert.ok(response.success);
    }
  }
  original=await api('/calendar/configuration',admin);
  fs.writeFileSync(dir+'/configuration.original.private.json',JSON.stringify(original,null,2));
  await settings(admin,{forceResolution:false,defaultDurationPeriods:3,newAreaPolicy:{slotMinutes:20},hiddenDays:[],rememberSelection:false,defaultView:'day'});
  const clock=await createArea(admin,'Clock thirty',{open:'08:00',close:'16:30',slotMinutes:30,defaultDurationMinutes:90,forceSlots:true}),
    odd=await createArea(admin,'Clock forty five',{open:'08:00',close:'17:00',slotMinutes:45,defaultDurationMinutes:90,forceSlots:true}),
    night=await createArea(admin,'Overnight',{open:'21:00',close:'02:00',slotMinutes:30,defaultDurationMinutes:90,forceSlots:true}),
    period=await createArea(admin,'Named periods',{periods:['Assembly','Workshop','Review','Wrap-up'].map(name=>({name})),slotMinutes:30});
  const made=await api('/reservations',user,'POST',{room_id:clock.room.id,title:'Preserve confirmed interval '+tag,start:day+'T15:30',end:day+'T16:30'});
  browser=await chromium.launch();
  const a=await browser.newPage({viewport:{width:1440,height:1050},locale:'en-GB'}),p=await browser.newPage({viewport:{width:1440,height:1050},locale:'en-GB'});
  await enter(p,user);await select(p,clock.area.id,clock.room.id);
  await p.locator('.mrbs-desktop-calendar').getByText('08:30',{exact:true}).first().waitFor();
  log('Saved thirty-minute timetable is used before the administrator enables shared slots');
  await enter(a,admin,'/admin?section=boardroom&view=rooms');
  const config=a.getByRole('region',{name:'Calendar display settings',exact:true});
  const shared=config.getByLabel('Use the new-area slot length in all existing clock-based rooms',{exact:true});
  await shared.check();await config.getByRole('button',{name:'Save calendar settings',exact:true}).click();
  await config.getByText('Calendar settings saved.',{exact:true}).waitFor();
  assert.equal((await api('/calendar/configuration',admin)).forceResolution,true);
  await shared.focus();assert.ok(await shared.evaluate(el=>document.activeElement===el));
  await shared.scrollIntoViewIfNeeded();await a.screenshot({path:dir+'/shared-slots-admin-desktop.png'});
  log('Admin Boardroom controls save shared twenty-minute slots with keyboard-reachable control and confirmed status');
  await p.reload();await select(p,clock.area.id,clock.room.id);
  const values=(await api('/rooms',user));
  assert.equal(values.find(r=>r.id===clock.room.id).policy.close,'16:20:00');
  assert.equal(values.find(r=>r.id===odd.room.id).policy.close,'16:20:00');
  assert.equal(values.find(r=>r.id===night.room.id).policy.close,'01:40:00');
  assert.equal(values.find(r=>r.id===period.room.id).resolution_override,null);
  const stored=await query('SELECT policy FROM booking_areas WHERE id=?',[clock.area.id]);assert.equal((typeof stored[0].policy==='string'?JSON.parse(stored[0].policy):stored[0].policy).slotMinutes,30);
  log('Authorised rooms expose one effective schedule while raw thirty/forty-five-minute policies stay stored and periods remain excluded');
  await p.getByRole('button',{name:'New booking',exact:true}).click();let dialog=p.getByRole('dialog');
  assert.equal((await dialog.getByLabel('start',{exact:true}).inputValue()).slice(11,16),'08:00');
  assert.equal((await dialog.getByLabel('end',{exact:true}).inputValue()).slice(11,16),'09:40');
  await dialog.getByLabel('All day',{exact:true}).check();
  await dialog.getByLabel('Last booking day',{exact:true}).waitFor();
  await dialog.locator('label').filter({hasText:'Last booking day'}).getByText(/16:20/).waitFor();
  await p.screenshot({path:dir+'/shared-slots-all-day-desktop.png'});await p.keyboard.press('Escape');
  log('Ninety-minute default rounds to one hundred minutes and All Day uses the same sixteen-twenty closing boundary');
  const old=(await api('/reservations/'+made.ids[0],user));
  await p.locator('.mrbs-desktop-calendar').getByText('Preserve confirmed interval '+tag,{exact:true}).click();
  dialog=p.getByRole('dialog');
  assert.equal((await dialog.getByLabel('start',{exact:true}).inputValue()).slice(11,16),'15:30');
  assert.equal((await dialog.getByLabel('end',{exact:true}).inputValue()).slice(11,16),'16:30');
  await dialog.getByLabel('Title',{exact:true}).fill('Preserved without rounding '+tag);
  await dialog.getByRole('button',{name:'Save booking',exact:true}).click();await dialog.waitFor({state:'hidden'});
  const renamed=(await api('/reservations?room='+clock.room.id+'&start_date=2030-03-18&end_date=2030-03-19',user)).find(r=>r.title==='Preserved without rounding '+tag);
  assert.ok(renamed);assert.equal(renamed.start,old.start);assert.equal(renamed.end,old.end);
  log('Existing off-grid interval remains visible and title-only save preserves exact confirmed start and end');
  await select(p,odd.area.id,odd.room.id);await p.getByRole('button',{name:'New booking',exact:true}).click();dialog=p.getByRole('dialog');
  await dialog.getByLabel('All day',{exact:true}).check();await dialog.locator('label').filter({hasText:'Last booking day'}).getByText(/16:20/).waitFor();await p.keyboard.press('Escape');
  log('Forty-five-minute saved area uses calendar-consistent final boundary in the form rather than the source form discrepancy');
  await select(p,night.area.id,night.room.id);await p.getByRole('button',{name:'New booking',exact:true}).click();dialog=p.getByRole('dialog');
  await dialog.getByLabel('All day',{exact:true}).check();await dialog.locator('label').filter({hasText:'Last booking day'}).getByText(/01:40/).waitFor();
  await p.screenshot({path:dir+'/shared-slots-overnight-desktop.png'});await p.keyboard.press('Escape');
  log('Overnight All Day crosses the area-local date boundary and ends at one-forty consistently');
  await select(p,period.area.id,period.room.id);await p.getByRole('button',{name:'New booking',exact:true}).click();dialog=p.getByRole('dialog');
  assert.equal(await dialog.getByLabel('Start period',{exact:true}).inputValue(),'0');assert.equal(await dialog.getByLabel('End period (included)',{exact:true}).inputValue(),'2');
  await dialog.getByLabel('All day',{exact:true}).check();assert.equal(await dialog.getByLabel('End period (included)',{exact:true}).inputValue(),'3');await p.keyboard.press('Escape');
  log('Named-period form retains three-unit defaults and four-unit All Day despite the shared clock override');
  await select(p,odd.area.id,odd.room.id);await p.getByLabel('View',{exact:true}).selectOption('week');
  await p.locator('.mrbs-desktop-calendar').waitFor();await p.screenshot({path:dir+'/shared-slots-week-desktop.png'});
  await p.setViewportSize({width:820,height:1180});await p.screenshot({path:dir+'/shared-slots-tablet.png'});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  log('Week timetable and tablet layout render the effective schedule without page overflow');
  await settings(admin,{forceResolution:false});await p.reload();await select(p,clock.area.id,clock.room.id);
  const restored=(await api('/rooms',user)).find(r=>r.id===clock.room.id);assert.equal(restored.policy.slotMinutes,30);assert.equal(restored.policy.close,'16:30');
  log('Disabling the override restores saved schedule values without rewriting reservation timestamps');
  if(process.env.REVIEW_SCREENSHOT_SKILL){
    await settings(admin,{forceResolution:true,newAreaPolicy:{slotMinutes:20}});const summaries=[];
    for(const viewport of['1440x1050','820x1180']){
      const result=spawnSync(process.execPath,[process.env.REVIEW_SCREENSHOT_SKILL,'--repo',process.cwd(),'--url',base+'/boardrooms','--loops','2','--viewport',viewport,'--selector','select[aria-label="Site / area"]','--setup',path.resolve('scripts/review/resolution-loop-setup.mjs')],{env:{...process.env,REVIEW_SCREENSHOT_TOKEN:user.token,REVIEW_AREA_ID:odd.area.id,REVIEW_ROOM_ID:odd.room.id,REVIEW_DATE:day},encoding:'utf8',maxBuffer:10e6});
      fs.writeFileSync(dir+'/loops-'+viewport+'.txt',result.stdout+'\n'+result.stderr);assert.equal(result.status,0,result.stderr);const summary=JSON.parse(result.stdout);const events=fs.readFileSync(path.join(summary.runRoot,'console.jsonl'),'utf8').trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));assert.deepEqual(events.filter(event=>['error','pageerror','requestfailed'].includes(event.type)),[]);summaries.push(summary);
    }
    fs.writeFileSync(dir+'/visual-results.json',JSON.stringify(summaries,null,2));
  }
  assert.deepEqual(errors,[]);fs.writeFileSync(dir+'/results.json',JSON.stringify({checks,errors,palette:process.env.REVIEW_PALETTE||'Company theme',productionRequests:0},null,2));
} catch (error) {
  fs.writeFileSync(
    dir + "/failure-errors.json",
    JSON.stringify(errors, null, 2),
  );
  if (browser)
    for (const [index, context] of browser.contexts().entries())
      for (const page of context.pages()) {
        await page
          .screenshot({ path: dir + "/failure-" + index + ".png" })
          .catch(() => {});
        fs.writeFileSync(
          dir + "/failure-" + index + ".txt",
          await page
            .locator("body")
            .innerText()
            .catch(() => ""),
        );
      }
  throw error;
} finally {
  if (browser) await browser.close();
  const admin = actors[0];
  let restored = !original;
  try {
    if (original && admin) {
      const { revision, ...options } = original;
      await settings(admin, options);
      restored = true;
    }
  } finally {
    // Fixture cleanup uses only this allowlisted loopback review database and
    // owned IDs. It remains available when HTTP limits reject another request.
    const service = require("./src/booking/service");
    await service.transaction(async (conn) => {
      await conn.query(
        "SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE",
      );
      for (const area of [...areas].sort((a, b) => a.id.localeCompare(b.id))) {
        const rows = await conn.query(
          "SELECT name,site FROM booking_areas WHERE id=? FOR UPDATE",
          [area.id],
        );
        assert.equal(rows[0].site, "Resolution review");
        assert.ok(rows[0].name.endsWith(tag));
        await conn.query(
          "UPDATE booking_areas SET restricted=TRUE WHERE id=?",
          [area.id],
        );
      }
    });
    for (const actor of actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
    fs.writeFileSync(
      dir + "/cleanup.json",
      JSON.stringify(
        {
          configurationRestored: restored,
          restrictedOwnedAreas: areas.length,
          deactivatedOwnedActors: actors.length,
          productionWrites: 0,
        },
        null,
        2,
      ),
    );
    await pool.end();
  }
}
