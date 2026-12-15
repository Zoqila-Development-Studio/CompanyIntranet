const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"), jwt = require("jsonwebtoken");
if (!/test|review/.test(process.env.DB_NAME || "") || !["localhost", "127.0.0.1"].includes(process.env.DB_HOST)) throw Error("Use an isolated local test database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const { effectivePolicy } = require("../src/booking/resolution");
const actors = ["admin", "user", "editor"].map(role => ({ id: randomUUID(), role }));
const [admin, user, editor] = actors, owned = [];
let server, base, original;
async function request(path, actor = admin, method = "GET", body) {
  const response = await fetch(base + path, { method, headers: { "Content-Type": "application/json", Authorization: "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  return { status: response.status, ...await response.json() };
}
async function settings(changes) {
  const current = await request("/calendar/configuration");assert.equal(current.status,200);
  const { revision, ...options } = current.data;
  return request("/calendar/configuration",admin,"PUT",{revision,options:{...options,...changes}});
}
async function fixture(policy = {}, restricted = false) {
  const area=randomUUID(),room=randomUUID();owned.push({area,room});
  await query("INSERT INTO booking_areas(id,name,site,timezone,policy,restricted) VALUES(?,?,?,?,?,?)",[area,"Resolution "+area,"Local resolution test","Africa/Johannesburg",JSON.stringify({open:"08:00",close:"16:30",slotMinutes:30,forceSlots:true,maxAdvanceDays:null,...policy}),restricted]);
  await query("INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)",[room,area,"Resolution room "+room,"[]","{}"]);
  return room;
}
const booking=(room,start="09:00",end="10:00",date="2030-03-18")=>({room_id:room,title:"Resolution booking",start:date+"T"+start,end:date+"T"+end});
before(async()=>{
  original=(await query("SELECT payload FROM booking_calendar_settings WHERE id=1"))[0].payload;
  for(const actor of actors)await query("INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",[actor.id,actor.id+"@example.invalid","Resolution test","test-only",actor.role]);
  const app=express();app.use(express.json());app.use("/booking",require("../src/booking/routes").router);app.use((err,req,res,next)=>res.status(err.status||500).json({success:false,message:err.message,conflicts:err.conflicts}));server=app.listen(0,"127.0.0.1");await new Promise(resolve=>server.once("listening",resolve));base="http://127.0.0.1:"+server.address().port+"/booking";
  assert.equal((await settings({forceResolution:false})).status,200);
});
after(async()=>{
  if(server)await new Promise(resolve=>server.close(resolve));
  await query("UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",[typeof original==="string"?original:JSON.stringify(original)]);
  for(const item of owned)await query("UPDATE booking_areas SET restricted=TRUE WHERE id=?",[item.area]);
  for(const actor of actors)await query("UPDATE users SET status='inactive' WHERE id=?",[actor.id]);
  await pool.end();
});
test("effective slot windows match pinned clock and overnight calendars, with period exclusion and unchanged raw policy",()=>{
  const options={forceResolution:true,newAreaPolicy:{slotMinutes:20}};
  for(const[policy,close,offset]of[[{open:"08:00",close:"16:30",slotMinutes:30},"16:20:00",0],[{open:"08:00",close:"17:00",slotMinutes:45},"16:20:00",0],[{open:"21:00",close:"02:00",slotMinutes:30},"01:40:00",1]]){
    const raw={...s.defaults,...policy},snapshot=JSON.stringify(raw),value=effectivePolicy(raw,options);assert.equal(value.slotMinutes,20);assert.equal(value.close,close);assert.equal(value._closingDayOffset,offset);assert.equal(JSON.stringify(raw),snapshot);assert.equal(effectivePolicy(raw,{...options,forceResolution:false}),raw);
  }
  const period={...s.defaults,periods:[{name:"First"},{name:"Last"}]};assert.equal(effectivePolicy(period,options),period);
  assert.throws(()=>effectivePolicy({...s.defaults,open:"08:00",close:"08:10",slotMinutes:30},options),/complete slot/);
});
test("shared resolution is admin-only, strictly validated, revision checked, and exposes no global payload in room responses",async()=>{
  const room=await fixture();const current=await request("/calendar/configuration");const{revision,...options}=current.data;
  assert.equal((await request("/calendar/configuration",editor,"PUT",{revision,options:{...options,forceResolution:true}})).status,403);
  assert.equal((await settings({forceResolution:"true"})).status,400);
  assert.equal((await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}})).status,200);
  assert.equal((await request("/calendar/configuration",admin,"PUT",{revision,options})).status,409);
  const value=(await request("/rooms",user)).data.find(r=>r.id===room);assert.equal(value.policy.slotMinutes,20);assert.equal(value.policy.close,"16:20:00");assert.equal(value.resolution_override.savedSlotMinutes,30);assert.equal(value.calendar_payload,undefined);assert.equal(value.room_policy.slotMinutes,undefined);
  assert.equal((await settings({forceResolution:false})).status,200);assert.equal((await request("/rooms",user)).data.find(r=>r.id===room).policy.slotMinutes,30);
});
test("title-only edits preserve off-grid confirmed times while changed ranges use the current shared schedule",async()=>{
  const room=await fixture();const created=await request("/reservations",user,"POST",booking(room,"15:30","16:30"));assert.equal(created.status,200);
  await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  const old=(await request("/reservations/"+created.data.ids[0],user)).data;
  const edited=await request("/reservations/"+old.id,user,"PUT",{...booking(room,"15:30","16:30"),title:"Renamed without rounding",revision:old.revision});assert.equal(edited.status,200,edited.message);
  const value=(await request("/reservations/"+edited.data.ids[0],user)).data;assert.equal(value.start,old.start);assert.equal(value.end,old.end);
  const changed=await request("/reservations/"+value.id,user,"PUT",{...booking(room,"15:40","16:40"),revision:value.revision});assert.equal(changed.status,400);assert.match(changed.message,/operating hours/);
  assert.equal((await request("/reservations/"+value.id,user)).data.end,old.end);
  await settings({forceResolution:false});
});
test("shared-resolution simultaneous singles, adjacency and conflicting recurrence retain room-locked atomicity",async()=>{
  const room=await fixture();await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  const simultaneous=await Promise.all([request("/reservations",user,"POST",booking(room)),request("/reservations",user,"POST",booking(room))]);assert.deepEqual(simultaneous.map(r=>r.status).sort(),[200,409]);
  assert.equal((await request("/reservations",user,"POST",booking(room,"10:00","11:00"))).status,200);
  const recurring=await request("/reservations",user,"POST",{...booking(room),recurrence:{frequency:"daily",count:3}});assert.equal(recurring.status,409);assert.ok(recurring.conflicts.length);
  const rows=await query("SELECT id FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending')",[room]);assert.equal(rows.length,2);await settings({forceResolution:false});
});
test("named periods and timezone-aware overnight windows retain their own bounds under the shared clock override",async()=>{
  const room=await fixture({open:"21:00",close:"02:00"});const period=await fixture({periods:[{name:"One"},{name:"Two"}]});await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  const rooms=(await request("/rooms",user)).data;const night=rooms.find(r=>r.id===room),named=rooms.find(r=>r.id===period);assert.equal(named.resolution_override,null);assert.equal(named.policy.slotMinutes,30);
  const window=s.operatingWindow(s.fromLocal("2030-03-19T01:00",night.timezone).toMillis(),night);assert.equal(window.start.toISODate(),"2030-03-18");assert.equal(window.end.toFormat("HH:mm"),"01:40");
  const response=await request("/reservations",user,"POST",{...booking(room,"23:00","01:40"),end:"2030-03-19T01:40"});assert.equal(response.status,200,response.message);
  const forbidden=await request("/reservations",user,"POST",{...booking(room,"01:40","02:00","2030-03-20")});assert.equal(forbidden.status,400);
  await settings({forceResolution:false});
});
test("configuration and room writers wait on the same global lock, then validate the committed settings",async()=>{
  const room=await fixture();const conn=await pool.getConnection();await conn.beginTransaction();await conn.query("SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE");
  let settled=false;const pending=request("/reservations",user,"POST",booking(room,"16:00","16:30")).then(value=>{settled=true;return value});
  try{
    await new Promise(resolve=>setTimeout(resolve,80));assert.equal(settled,false);
    const [current]=await conn.query("SELECT payload FROM booking_calendar_settings WHERE id=1 FOR UPDATE");const options=s.json(current.payload);await conn.query("UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",[JSON.stringify({...options,forceResolution:true,newAreaPolicy:{slotMinutes:20}})]);await conn.commit();
    const response=await pending;assert.equal(response.status,400);assert.match(response.message,/operating hours/);assert.equal((await query("SELECT COUNT(*) n FROM booking_reservations WHERE room_id=?",[room]))[0].n,0);
  }finally{await conn.rollback();conn.release();await settings({forceResolution:false});}
});
test("current group removal revokes shared-resolution reads and writes without editor-role bypass",async()=>{
  const room=await fixture({},true),group=randomUUID();await query("INSERT INTO `groups`(id,name) VALUES(?,?)",[group,"Resolution group "+group]);await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)",[editor.id,group]);
  const area=owned.find(item=>item.room===room).area;
  for(const permission of["availability","book"])await query("INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,?,?,?,?,?)",[randomUUID(),"area",area,"group",group,permission]);
  await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});assert.ok((await request("/rooms",editor)).data.some(r=>r.id===room));
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?",[editor.id,group]);assert.ok(!(await request("/rooms",editor)).data.some(r=>r.id===room));assert.equal((await request("/reservations",editor,"POST",booking(room))).status,403);assert.equal((await request("/rooms/"+room,editor,"PUT",{name:"Forbidden"})).status,403);await settings({forceResolution:false});
});
test("pending approvals preserve held off-grid times and require explicit current approval permission",async()=>{
  const room=await fixture({approvals:true});
  const made=await request('/reservations',user,'POST',{...booking(room,'15:30','16:30'),private:true});assert.equal(made.status,200,made.message);
  const pending=(await request('/reservations/'+made.data.ids[0],user)).data;assert.equal(pending.status,'pending');
  await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  assert.equal((await request('/reservations/'+pending.id+'/approve',editor,'POST',{revision:pending.revision})).status,403);
  assert.equal((await request('/reservations/'+pending.id+'/approve',admin,'POST',{revision:pending.revision})).status,200);
  const approved=(await request('/reservations/'+pending.id,user)).data;assert.equal(approved.status,'approved');assert.equal(approved.start,pending.start);assert.equal(approved.end,pending.end);
  await settings({forceResolution:false});
});
test("authorised maintenance may span outside shared hours but preserves exact times and serializes against employee reservations",async()=>{
  const room=await fixture();await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  assert.equal((await request('/reservations',user,'POST',{...booking(room,'16:00','16:30'),kind:'maintenance'})).status,403);
  const maintenance=await request('/reservations',admin,'POST',{...booking(room,'16:00','16:30'),kind:'maintenance'});assert.equal(maintenance.status,200);
  const saved=(await request('/reservations/'+maintenance.data.ids[0],admin)).data;assert.equal(saved.end,'2030-03-18T14:30:00.000Z');
  const attempts=await Promise.all([request('/reservations',admin,'POST',{...booking(room),kind:'maintenance'}),request('/reservations',user,'POST',booking(room))]);assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  await settings({forceResolution:false});
});
test("private reports retain Busy and confirmed timestamps; wall status uses effective bounds without meeting details",async()=>{
  const room=await fixture();await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  const made=await request('/reservations',user,'POST',{...booking(room),title:'PRIVATE RESOLUTION SECRET',notes:'HIDDEN RESOLUTION NOTES',private:true});assert.equal(made.status,200);
  const report=await fetch(base+'/reports?room='+room+'&start_date=2030-03-18&end_date=2030-03-19&format=ical',{headers:{Authorization:'Bearer '+jwt.sign({userId:editor.id},process.env.JWT_SECRET)}});assert.equal(report.status,200);const text=await report.text();assert.match(text,/SUMMARY:Busy/);assert.ok(!text.includes('PRIVATE RESOLUTION SECRET'));assert.ok(!text.includes('HIDDEN RESOLUTION NOTES'));assert.match(text,/20300318T070000Z/);
  const originalNow=Date.now;
  try{
    const status=require('../src/booking/routes').status;
    Date.now=()=>Date.parse('2030-03-18T16:19:00+02:00');const before=await s.transaction(async conn=>status(conn,await s.room(conn,room)));assert.equal(before.status,'Available');
    Date.now=()=>Date.parse('2030-03-18T16:20:00+02:00');const after=await s.transaction(async conn=>status(conn,await s.room(conn,room)));assert.equal(after.status,'Closed');assert.deepEqual(after.blocks,[{start:'2030-03-18T07:00:00.000Z',end:'2030-03-18T08:00:00.000Z'}]);assert.ok(!JSON.stringify(after).includes('PRIVATE RESOLUTION SECRET'));assert.ok(!JSON.stringify(after).includes(user.id));
  }finally{Date.now=originalNow;await settings({forceResolution:false});}
});
test("MRBS imports retain source slot policy and exact historical timestamps under shared slots",async()=>{
  await settings({forceResolution:true,newAreaPolicy:{slotMinutes:20}});
  const source='resolution-'+randomUUID(),start=Date.parse('2030-03-18T15:30:00+02:00')/1000,end=Date.parse('2030-03-18T16:30:00+02:00')/1000;
  const input={source,data:{areas:[{id:1,area_name:'Resolution imported history',timezone:'Africa/Johannesburg',resolution:1800,morningstarts:8,morningstarts_minutes:0,eveningends:16,eveningends_minutes:0}],rooms:[{id:1,area_id:1,room_name:'Resolution import room'}],entries:[{id:1,room_id:1,start_time:start,end_time:end,create_by:user.id+'@example.invalid',name:'Exact history'}]}};
  const {importExport}=require('../src/booking/importer');const dry=await importExport(admin,input);assert.deepEqual(dry.errors,[]);assert.equal(dry.plan.areas[0].policy.slotMinutes,30);assert.equal(dry.plan.bookings[0].start,start*1000);assert.equal(dry.plan.bookings[0].end,end*1000);
  const previous=process.env.BOOKING_IMPORT_APPLY_ENABLED;process.env.BOOKING_IMPORT_APPLY_ENABLED='true';
  try{
    await importExport(admin,input,true);const r=(await query('SELECT id,area_id FROM booking_rooms WHERE source_id=?',[source+':room:1']))[0];owned.push({area:r.area_id,room:r.id});
    const value=await s.transaction(conn=>s.room(conn,r.id));assert.equal(value.policy.slotMinutes,20);assert.equal(value.policy.close,'16:20:00');
    const history=(await query('SELECT start_utc_ms,end_utc_ms FROM booking_reservations WHERE source_id=?',[source+':entry:1']))[0];assert.equal(Number(history.start_utc_ms),start*1000);assert.equal(Number(history.end_utc_ms),end*1000);
    assert.equal((await importExport(admin,input)).counts.skipped,1);
  }finally{if(previous===undefined)delete process.env.BOOKING_IMPORT_APPLY_ENABLED;else process.env.BOOKING_IMPORT_APPLY_ENABLED=previous;await settings({forceResolution:false});}
});
test("simultaneous administrator setting changes allow one revision winner and preserve the winner's complete policy",async()=>{
  const current=await request('/calendar/configuration');const{revision,...options}=current.data;
  const changes=[20,25].map(slot=>({...options,forceResolution:true,newAreaPolicy:{slotMinutes:slot}}));
  const results=await Promise.all(changes.map(value=>request('/calendar/configuration',admin,'PUT',{revision,options:value})));
  assert.deepEqual(results.map(value=>value.status).sort(),[200,409]);
  const winner=results.findIndex(value=>value.status===200),saved=(await request('/calendar/configuration')).data;
  assert.equal(saved.revision,revision+1);assert.equal(saved.newAreaPolicy.slotMinutes,changes[winner].newAreaPolicy.slotMinutes);assert.equal(saved.forceResolution,true);
  await settings({forceResolution:false});
});
