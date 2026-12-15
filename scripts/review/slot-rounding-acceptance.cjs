// Independent acceptance; candidate checkout remains read-only. Run with Node22,
// the private loopback review env, CANDIDATE_ROOT and CANDIDATE_COMMIT.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const root = process.env.CANDIDATE_ROOT;
if (!root || !/^[a-f0-9]{40}$/.test(process.env.CANDIDATE_COMMIT || '')) throw Error('Supply the approved candidate checkout and exact commit');
if (process.env.DB_HOST !== '127.0.0.1' || process.env.DB_PORT !== '3317' || process.env.DB_NAME !== 'company_intranet_slot_rounding_acceptance_test') throw Error('Only the dedicated loopback rounding acceptance database is allowed');
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], {cwd:root, encoding:'utf8'}).trim(), process.env.CANDIDATE_COMMIT);
assert.equal(execFileSync('git', ['diff', '--name-only', 'HEAD', '--', 'backend/src', 'backend/test', 'backend/package.json'], {cwd:root, encoding:'utf8'}).trim(), '');
const express = require(path.join(root, 'backend/node_modules/express'));
const jwt = require(path.join(root, 'backend/node_modules/jsonwebtoken'));
const { query, pool } = require(path.join(root, 'backend/src/database/connection'));
const s = require(path.join(root, 'backend/src/booking/service'));
const { importExport } = require(path.join(root, 'backend/src/booking/importer'));
const actors = ['admin', 'user', 'editor'].map(role => ({id:randomUUID(), role}));
const [admin, owner, other] = actors, owned = [];
const tokens = new Map();
let server, base, configuration;
async function request(route, actor=owner, method='GET', body) {
  if (!tokens.has(actor.id)) tokens.set(actor.id,jwt.sign({userId:actor.id},process.env.JWT_SECRET));
  const response = await fetch(base + route, {method, headers:{'Content-Type':'application/json', Authorization:'Bearer '+tokens.get(actor.id)}, ...(body ? {body:JSON.stringify(body)} : {})});
  return {status:response.status, ...await response.json()};
}
async function fixture(policy={}, timezone='Africa/Johannesburg', restricted=false) {
  const area=randomUUID(), room=randomUUID(); owned.push({area,room});
  await query('INSERT INTO booking_areas(id,name,site,timezone,policy,restricted) VALUES(?,?,?,?,?,?)',[area,'Independent slot '+area,'Local acceptance',timezone,JSON.stringify({open:'08:00',close:'18:00',slotMinutes:20,slotAlignment:'round',maxAdvanceDays:null,minCancelMinutes:null,maxCancelDays:null,...policy}),restricted]);
  await query('INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)',[room,area,'Independent slot room','[]','{}']);
  return {area,room};
}
const body = (room,start='09:07',end='09:33',date='2030-03-18') => ({room_id:room,title:'Independent private title',notes:'Independent private notes',private:true,start:date+'T'+start,end:date+'T'+end});
const rows = room => query("SELECT * FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') ORDER BY start_utc_ms,id",[room]);
async function create(room,start,end,date,extra={},actor=owner) {
  const result=await request('/reservations',actor,'POST',{...body(room,start,end,date),...extra});
  assert.equal(result.status,200,result.message);
  return (await request('/reservations/'+result.data.ids[0],actor)).data;
}
const wrap = event => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Independent Native Acceptance//EN\r\n'+event+'END:VCALENDAR\r\n';
const event = (uid,start='20300318T070700Z',end='20300318T073300Z',sequence=0,extra='',title='Imported private title') => `BEGIN:VEVENT\r\nUID:${uid}\r\nSEQUENCE:${sequence}\r\nDTSTART:${start}\r\nDTEND:${end}\r\nSUMMARY:${title}\r\nCLASS:PRIVATE\r\n${extra}END:VEVENT\r\n`;
async function imported(room, calendar) {
  const result=await request('/imports/ical/apply',admin,'POST',{room_id:room,calendar}); assert.equal(result.status,200,JSON.stringify(result)); return result.data;
}
const fingerprint = values => values.map(row=>[row.id,String(row.start_utc_ms),String(row.end_utc_ms),row.series_id]);
before(async()=>{
  configuration=(await query('SELECT payload FROM booking_calendar_settings WHERE id=1'))[0].payload;
  await query('UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1',[JSON.stringify({...s.json(configuration),forceResolution:false})]);
  for(const actor of actors)await query("INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",[actor.id,actor.id+'@example.invalid','Independent rounding actor','local-test-only',actor.role]);
  const app=express(); app.use(express.json()); app.use('/booking',require(path.join(root,'backend/src/booking/routes')).router);
  app.use((error,req,res,next)=>res.status(error.status||500).json({message:error.message,conflicts:error.conflicts,issues:error.issues}));
  server=app.listen(0,'127.0.0.1'); await new Promise(resolve=>server.once('listening',resolve)); base='http://127.0.0.1:'+server.address().port+'/booking';
});
after(async()=>{
  const cleanup={commit:process.env.CANDIDATE_COMMIT,privateDatabase:process.env.DB_NAME,configurationRestored:false,restrictedAreas:0,deactivatedActors:0,productionRequests:0};
  try {
    if(server)await new Promise(resolve=>server.close(resolve));
    if(configuration!==undefined){await query('UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1',[typeof configuration==='string'?configuration:JSON.stringify(configuration)]);cleanup.configurationRestored=true;}
    for(const {area}of owned){await query('UPDATE booking_areas SET restricted=TRUE WHERE id=?',[area]);cleanup.restrictedAreas++;}
    for(const actor of actors){await query("UPDATE users SET status='inactive' WHERE id=?",[actor.id]);cleanup.deactivatedActors++;}
    assert.equal(execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),process.env.CANDIDATE_COMMIT);
    cleanup.scriptSha256=createHash('sha256').update(readFileSync(__filename)).digest('hex');
    if(process.env.SLOT_ACCEPTANCE_CLEANUP)writeFileSync(process.env.SLOT_ACCEPTANCE_CLEANUP,JSON.stringify(cleanup,null,2));
  }finally{await pool.end();}
});
test('off-grid series exceptions survive a moved occurrence and whole-series metadata edits after enabling rounding',async()=>{
  const {room}=await fixture({slotAlignment:'free'});
  const first=await create(room,undefined,undefined,undefined,{recurrence:{frequency:'daily',count:4,exceptions:['2030-03-19']}});
  const before=await rows(room); assert.equal(before.length,3);
  const moved=before[1];
  const response=await request('/reservations/'+moved.id,owner,'PUT',{...body(room,'11:07','11:33','2030-03-20'),revision:moved.revision,scope:'occurrence'});
  assert.equal(response.status,200,response.message);
  await query('UPDATE booking_rooms SET policy=? WHERE id=?',[JSON.stringify({slotAlignment:'round',slotMinutes:45}),room]);
  const old=await rows(room),detail=(await request('/reservations/'+first.id)).data;
  const update=await request('/reservations/'+first.id,owner,'PUT',{...body(room),start:detail.start,end:detail.end,title:'Metadata keeps exact dates',revision:detail.revision,series_revision:detail.series_revision,scope:'series',preserve_schedule:true});
  assert.equal(update.status,200,update.message); assert.equal(update.data.preserved_schedule,true);
  const current=await rows(room); assert.deepEqual(fingerprint(current),fingerprint(old));
  const rule=s.json((await query('SELECT rule FROM booking_series WHERE id=?',[first.series_id]))[0].rule);
  assert.deepEqual(rule.exceptions.sort(),['2030-03-19','2030-03-20']);
});
test('approval preserves held off-grid time after entry policy changes and competing rounded writes stay blocked',async()=>{
  const {room}=await fixture({slotAlignment:'free',approvals:true});
  const pending=await create(room); assert.equal(pending.status,'pending');
  await query('UPDATE booking_rooms SET policy=? WHERE id=?',[JSON.stringify({slotAlignment:'round'}),room]);
  const result=await Promise.all([request('/reservations/'+pending.id+'/approve',admin,'POST',{revision:pending.revision}),request('/reservations',other,'POST',body(room,'09:01','09:19'))]);
  assert.deepEqual(result.map(x=>x.status),[200,409]); const saved=await rows(room); assert.equal(saved.length,1);assert.equal(saved[0].status,'approved');assert.equal(Number(saved[0].start_utc_ms),Date.parse(pending.start));assert.equal(Number(saved[0].end_utc_ms),Date.parse(pending.end));
});
test('current group removal blocks manage imports and approval using the same editor JWT',async()=>{
  const {area,room}=await fixture({approvals:true},'Africa/Johannesburg',true),group=randomUUID();
  await query('INSERT INTO `groups`(id,name) VALUES(?,?)',[group,'Independent rounding '+group]);
  await query('INSERT INTO user_groups(user_id,group_id) VALUES(?,?)',[other.id,group]);
  for(const permission of ['availability','book','approve','manage'])await query("INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'area',?,'group',?,?)",[randomUUID(),area,group,permission]);
  const importedFirst=await request('/imports/ical/dry-run',other,'POST',{room_id:room,calendar:wrap(event(randomUUID()))});assert.equal(importedFirst.status,200);
  // Grant owner booking separately so removing the editor's group doesn't remove this fixture.
  for(const permission of ['availability','book'])await query("INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'area',?,'user',?,?)",[randomUUID(),area,owner.id,permission]);
  const pending=await create(room);assert.equal(pending.status,'pending');
  await query('DELETE FROM user_groups WHERE user_id=? AND group_id=?',[other.id,group]);
  for(const [route,method,data]of [['/imports/ical/dry-run','POST',{room_id:room,calendar:wrap(event(randomUUID()))}],['/reservations/'+pending.id+'/approve','POST',{revision:pending.revision}],['/reservations','POST',body(room,'10:07','10:33')],['/reservations/'+pending.id,'GET',undefined]])assert.equal((await request(route,other,method,data)).status,403,route);
});
test('calendar RRULE EXDATE and moved RECURRENCE-ID keep source keys after rounding and higher-sequence reconciliation',async()=>{
  const {room}=await fixture(),uid=randomUUID();
  const calendar=sequence=>wrap(event(uid,undefined,undefined,sequence,'RRULE:FREQ=DAILY;COUNT=3\r\nEXDATE:20300319T070700Z\r\n')+event(uid,'20300320T080700Z','20300320T083300Z',sequence,'RECURRENCE-ID:20300320T070700Z\r\n'));
  await imported(room,calendar(1));
  const source=(await query('SELECT * FROM booking_ical_sources WHERE room_id=? AND uid=?',[room,uid]))[0];
  const keys=await query('SELECT recurrence_key FROM booking_ical_occurrences WHERE source_id=? ORDER BY recurrence_key',[source.id]);
  assert.equal(keys.length,2);const initial=await rows(room);assert.deepEqual(initial.map(row=>new Date(Number(row.start_utc_ms)).toISOString()),['2030-03-18T07:00:00.000Z','2030-03-20T08:00:00.000Z']);
  const replacement=calendar(2).replaceAll('Imported private title','Changed source metadata');await imported(room,replacement);
  assert.equal((await query('SELECT id FROM booking_ical_sources WHERE room_id=? AND uid=?',[room,uid]))[0].id,source.id);
  assert.deepEqual(await query('SELECT recurrence_key FROM booking_ical_occurrences WHERE source_id=? ORDER BY recurrence_key',[source.id]),keys);
  assert.equal((await imported(room,replacement)).counts.skipped,1);
  const before=fingerprint(await rows(room));await imported(room,replacement.replaceAll('SEQUENCE:2','SEQUENCE:3'));assert.deepEqual(fingerprint(await rows(room)),before);
});
test('unchanged historical calendar times stay exact while a changed occurrence alone follows the new entry grid',async()=>{
  const {room}=await fixture({slotAlignment:'free'}),uid=randomUUID();
  const calendar=sequence=>wrap(event(uid,undefined,undefined,sequence,'RRULE:FREQ=DAILY;COUNT=2\r\n'));
  await imported(room,calendar(1));await query('UPDATE booking_rooms SET policy=? WHERE id=?',[JSON.stringify({slotAlignment:'round'}),room]);
  const changed=wrap(event(uid,undefined,undefined,2,'RRULE:FREQ=DAILY;COUNT=2\r\n','New source title')+event(uid,'20300319T080700Z','20300319T083300Z',2,'RECURRENCE-ID:20300319T070700Z\r\n'));
  await imported(room,changed);const saved=await rows(room);assert.equal(saved.length,2);assert.deepEqual(saved.map(row=>[new Date(Number(row.start_utc_ms)).toISOString(),new Date(Number(row.end_utc_ms)).toISOString()]),[['2030-03-18T07:07:00.000Z','2030-03-18T07:33:00.000Z'],['2030-03-19T08:00:00.000Z','2030-03-19T08:40:00.000Z']]);
});
test('simultaneous independent calendar UIDs rounding into the same slot write exactly one source and reservation',async()=>{
  const {room}=await fixture();
  const result=await Promise.all([['20300318T070100Z','20300318T070500Z'],['20300318T071200Z','20300318T071900Z']].map(([start,end])=>request('/imports/ical/apply',admin,'POST',{room_id:room,calendar:wrap(event(randomUUID(),start,end))})));
  assert.deepEqual(result.map(x=>x.status).sort(),[200,409]);assert.equal((await rows(room)).length,1);assert.equal((await query('SELECT id FROM booking_ical_sources WHERE room_id=?',[room])).length,1);
});
test('simultaneous rounded edit and exact maintenance closure cannot overlap or lose the old booking',async()=>{
  const {room}=await fixture(),old=await create(room,'11:00','11:20');
  const result=await Promise.all([request('/reservations/'+old.id,owner,'PUT',{...body(room,'09:01','09:19'),revision:old.revision}),request('/reservations',admin,'POST',{...body(room,'09:15','09:18'),kind:'maintenance'})]);
  assert.deepEqual(result.map(x=>x.status).sort(),[200,409]);const saved=await rows(room);
  assert.equal(saved.length,result[0].status===200?1:2);
  for(let i=1;i<saved.length;i++)assert.ok(Number(saved[i-1].end_utc_ms)<=Number(saved[i].start_utc_ms));
  if(result[0].status!==200)assert.equal(saved.find(row=>row.id===old.id).revision,old.revision);
});
test('simultaneous rounded recurring import and series edit are atomic across every date',async()=>{
  const {room}=await fixture(),old=await create(room,'11:00','11:20',undefined,{recurrence:{frequency:'daily',count:3}});
  const result=await Promise.all([request('/reservations/'+old.id,owner,'PUT',{...body(room,'09:01','09:19'),revision:old.revision,series_revision:old.series_revision,scope:'series',recurrence:{frequency:'daily',count:3}}),request('/imports/ical/apply',admin,'POST',{room_id:room,calendar:wrap(event(randomUUID(),'20300318T071200Z','20300318T071900Z',0,'RRULE:FREQ=DAILY;COUNT=3\r\n'))})]);
  assert.deepEqual(result.map(x=>x.status).sort(),[200,409]);const saved=await rows(room);assert.equal(saved.length,result[0].status===200?3:6);
  for(const day of ['18','19','20'])assert.equal(saved.filter(row=>Number(row.start_utc_ms)===Date.parse('2030-03-'+day+'T07:00Z')).length,1);
});
test('MRBS historical import retains off-grid UTC timestamps and source IDs while enabling rounding for future entries',async()=>{
  process.env.BOOKING_IMPORT_APPLY_ENABLED='true';const source='independent-rounding-'+randomUUID();
  const data={source,owners:{source:admin.id},data:{areas:[{id:1,area_name:'Independent MRBS import',timezone:'Africa/Johannesburg',resolution:1200}],rooms:[{id:1,area_id:1,room_name:'Imported historical room'}],repeats:[],entries:[{id:1,room_id:1,create_by:'source',name:'History stays exact',type:'I',start_time:Date.parse('2030-03-18T07:07Z')/1000,end_time:Date.parse('2030-03-18T07:33Z')/1000}]}};
  const review=await importExport(admin,data,false);assert.equal(review.counts.bookings,1);await importExport(admin,data,true);const room=(await query('SELECT id,area_id FROM booking_rooms WHERE source_id=?',[source+':room:1']))[0];owned.push({area:room.area_id,room:room.id});
  const saved=await rows(room.id);assert.equal(saved.length,1);assert.equal(Number(saved[0].start_utc_ms),Date.parse('2030-03-18T07:07Z'));assert.equal(Number(saved[0].end_utc_ms),Date.parse('2030-03-18T07:33Z'));assert.equal(saved[0].source_id,source+':entry:1');
  assert.equal((await importExport(admin,data,true)).counts.skipped,1);assert.equal((await rows(room.id)).length,1);
  assert.equal(s.json((await query('SELECT policy FROM booking_areas WHERE id=?',[room.area_id]))[0].policy).slotAlignment,'round');
});
test('an explicit repeated-hour offset remains the selected UTC fold for a recurring anchor',async()=>{
  const {room}=await fixture({open:'00:00',close:'04:00'},'Europe/London');
  for(const [offset,utc]of [['+01:00','00'],['+00:00','01']]){
    const result=await request('/preview',owner,'POST',{...body(room),start:'2030-10-27T01:07'+offset,end:'2030-10-27T01:33'+offset,recurrence:{frequency:'daily',count:1}});
    assert.equal(result.status,200,result.message);assert.deepEqual(result.data.occurrences,[{start:'2030-10-27T'+utc+':00:00.000Z',end:'2030-10-27T'+utc+':40:00.000Z'}]);
  }
});
test('rounding-induced conflicts roll back an entire batch while adjacent rounded entries remain legal',async()=>{
  const {room}=await fixture();
  const bookings=[body(room,'09:01','09:05'),body(room,'09:12','09:19')];
  for(const endpoint of ['/batch/preview','/batch']){
    const rejected=await request(endpoint,owner,'POST',{bookings});assert.equal(rejected.status,409,JSON.stringify(rejected));
    assert.equal((await query('SELECT id FROM booking_reservations WHERE room_id=?',[room])).length,0);
  }
  const adjacent=await request('/batch',owner,'POST',{bookings:[body(room,'09:01','09:19'),body(room,'09:21','09:33')]});
  assert.equal(adjacent.status,200,adjacent.message);const saved=await rows(room);assert.equal(saved.length,2);assert.equal(Number(saved[0].end_utc_ms),Number(saved[1].start_utc_ms));
});
test('one normalized conflict rejects every UID in a multi-event calendar without partial source identities',async()=>{
  const {room}=await fixture();await create(room,'09:01','09:19');
  const uids=[randomUUID(),randomUUID()],calendar=wrap(event(uids[0],'20300318T120700Z','20300318T123300Z')+event(uids[1],'20300318T071200Z','20300318T071900Z'));
  const preview=await request('/imports/ical/dry-run',admin,'POST',{room_id:room,calendar});assert.equal(preview.status,200);assert.ok(preview.data.conflicts.length>0);assert.equal(preview.data.events.length,2);
  const rejected=await request('/imports/ical/apply',admin,'POST',{room_id:room,calendar});assert.equal(rejected.status,409);assert.equal((await rows(room)).length,1);
  assert.equal((await query('SELECT id FROM booking_ical_sources WHERE room_id=?',[room])).length,0);
});
