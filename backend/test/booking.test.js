const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('crypto');
if(!/review|test/.test(process.env.DB_NAME||''))throw Error('Tests require a dedicated review/test database');
const {query,pool}=require('../src/database/connection');
const s=require('../src/booking/service');
const {importExport}=require('../src/booking/importer');
let admin,user,editor,area,room,restricted,group;
const at=(day,hour=9)=>`2027-02-${String(day).padStart(2,'0')}T${String(hour).padStart(2,'0')}:00`;
const input=(day,extra={})=>({room_id:room,title:'Test meeting',start:at(day),end:at(day,10),...extra});
const booking=id=>query('SELECT * FROM booking_reservations WHERE id=?',[id]).then(r=>r[0]);
before(async()=>{
  const actors=[];
  for(const role of ['admin','user','editor']){const id=randomUUID();const actor={id,role,email:`booking-${id}@example.invalid`,status:'active',name:'Booking test '+role};await query('INSERT INTO users (id,email,password,name,role,status) VALUES (?,?,?,?,?,?)',[id,actor.email,'test-service-only',actor.name,role,'active']);actors.push(actor);}
  [admin,user,editor]=actors;
  await query("UPDATE booking_global_policy SET policy='{}' WHERE id=1");
  area=randomUUID();room=randomUUID();restricted=randomUUID();group=randomUUID();
  await query('INSERT INTO booking_areas (id,name,site,policy) VALUES (?,?,?,?)',[area,'Review area','Local test','{}']);
  for(const [id,name,restrict] of [[room,'Review boardroom',false],[restricted,'Restricted review room',true]])await query('INSERT INTO booking_rooms (id,area_id,name,equipment,policy,restricted) VALUES (?,?,?,?,?,?)',[id,area,name,'["Screen","Video conference"]','{}',restrict]);
  await query('INSERT INTO `groups` (id,name) VALUES (?,?)',[group,'Booking test '+group]);
});
after(async()=>{await query("UPDATE booking_global_policy SET policy='{}' WHERE id=1");await pool.end();});
test('simultaneous reservations cannot double-book; adjacency remains legal',async()=>{
  const results=await Promise.allSettled([s.writeBooking(user,input(1)),s.writeBooking(user,input(1))]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
  await s.writeBooking(user,input(1,{start:at(1,10),end:at(1,11)}));
});
test('recurring conflict rejection is atomic and lists the conflicting date',async()=>{
  await s.writeBooking(user,input(3));
  await assert.rejects(s.writeBooking(user,input(2,{recurrence:{frequency:'daily',count:3}})),e=>e.status===409&&e.conflicts[0].date==='2027-02-03');
  const rows=await query('SELECT id FROM booking_reservations WHERE room_id=? AND start_utc_ms=?',[room,Date.parse(at(2)+'+02:00')]);assert.equal(rows.length,0);
});
test('two recurring series serialize against the same room',async()=>{
  const body=input(4,{recurrence:{frequency:'daily',count:2}});
  const results=await Promise.allSettled([s.writeBooking(user,body),s.writeBooking(user,body)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('maintenance and employee creation share the overlap invariant',async()=>{
  const results=await Promise.allSettled([s.writeBooking(admin,input(6,{kind:'maintenance'})),s.writeBooking(user,input(6))]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('edit conflict leaves the original booking intact and concurrent edits use revision',async()=>{
  const a=await s.writeBooking(user,input(7));await s.writeBooking(user,input(7,{start:at(7,10),end:at(7,11)}));
  await assert.rejects(s.writeBooking(user,input(7,{start:at(7,10),end:at(7,11),revision:1}),a.ids[0]),e=>e.status===409);
  assert.equal((await booking(a.ids[0])).status,'approved');
  const results=await Promise.allSettled([s.writeBooking(user,input(7,{start:at(7,11),end:at(7,12),revision:1}),a.ids[0]),s.writeBooking(user,input(7,{start:at(7,12),end:at(7,13),revision:1}),a.ids[0])]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
});
test('private entries redact details, search and reports before filtering',async()=>{
  const a=await s.writeBooking(user,input(8,{private:true,title:'PRIVATE SECRET',notes:'Hidden notes',fields:{project:'Hidden'}}));
  await s.transaction(async conn=>{
    const rows=await s.listBookings(conn,editor,{room,start:'2027-02-08T00:00:00Z',end:'2027-02-09T00:00:00Z'});assert.equal(rows[0].title,'Busy');assert.equal(rows[0].notes,undefined);assert.equal(rows[0].owner_id,undefined);
    assert.equal((await s.listBookings(conn,editor,{room,start:'2027-02-08T00:00:00Z',end:'2027-02-09T00:00:00Z',search:'SECRET'})).length,0);
    const owner=await s.listBookings(conn,user,{room,start:'2027-02-08T00:00:00Z',end:'2027-02-09T00:00:00Z'});assert.equal(owner[0].title,'PRIVATE SECRET');
    const calendar=require('../src/booking/reports').ical(rows);assert.ok(!calendar.includes('SECRET'));assert.ok(calendar.includes('SUMMARY:Busy'));
  });
});
test('restricted room access follows current group membership; editor role is not management',async()=>{
  await s.transaction(async conn=>{const r=await s.room(conn,restricted);assert.equal((await s.permissions(conn,editor,r)).manage,false);assert.equal((await s.permissions(conn,user,r)).availability,false);});
  for(const permission of ['availability','book'])await query('INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,\'room\',?,\'group\',?,?)',[randomUUID(),restricted,group,permission]);
  await query('INSERT INTO user_groups (user_id,group_id) VALUES (?,?)',[user.id,group]);
  await s.writeBooking(user,input(9,{room_id:restricted}));
  await query('DELETE FROM user_groups WHERE user_id=? AND group_id=?',[user.id,group]);
  await assert.rejects(s.writeBooking(user,input(10,{room_id:restricted})),e=>e.status===403);
  await s.transaction(async conn=>assert.equal((await s.listRooms(conn,user)).some(r=>r.id===restricted),false));
});
test('room-scoped approvals require grants and reserve pending intervals',async()=>{
  await query('UPDATE booking_rooms SET policy=? WHERE id=?',['{"approvals":true}',room]);
  const a=await s.writeBooking(user,input(11));assert.equal((await booking(a.ids[0])).status,'pending');
  await assert.rejects(s.actionBooking(editor,a.ids[0],'approve',{revision:1}),e=>e.status===403);
  await query('INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,\'room\',?,\'user\',?,\'approve\')',[randomUUID(),room,editor.id]);
  const result=await Promise.allSettled([s.actionBooking(editor,a.ids[0],'approve',{revision:1}),s.writeBooking(user,input(11))]);assert.equal(result[0].status,'fulfilled');assert.equal(result[1].status,'rejected');
  assert.equal((await booking(a.ids[0])).status,'approved');await query('UPDATE booking_rooms SET policy=\'{}\' WHERE id=?',[room]);
});
test('occurrence cancellation preserves remaining series and audit',async()=>{
  const a=await s.writeBooking(user,input(12,{recurrence:{frequency:'daily',count:3}}));
  await s.actionBooking(user,a.ids[1],'cancel',{revision:1});
  assert.equal((await booking(a.ids[0])).status,'approved');assert.equal((await booking(a.ids[1])).status,'cancelled');assert.equal((await booking(a.ids[2])).status,'approved');
  assert.ok((await query('SELECT id FROM booking_audit WHERE reservation_id=? AND action=\'cancel\'',[a.ids[1]])).length);
});
test('DST recurrence retains local wall time and supports exceptions',()=>{
  const body=s.parse(s.bookingSchema,{room_id:room,title:'DST',start:'2027-03-21T09:00',end:'2027-03-21T10:00',recurrence:{frequency:'weekly',count:3,exceptions:['2027-04-04']}});
  const result=s.expand(body,'Europe/London');assert.equal(result.length,2);assert.equal(new Date(result[0].start).getUTCHours(),9);assert.equal(new Date(result[1].start).getUTCHours(),8);
});
test('slots, periods, duration, custom fields and quotas enforce server policies',async()=>{
  await query('UPDATE booking_rooms SET policy=? WHERE id=?',[JSON.stringify({forceSlots:true,slotMinutes:30,maxDurationMinutes:90,quotas:{day:{count:1}},customFields:[{key:'purpose',label:'Purpose',required:true}]}),room]);
  await assert.rejects(s.writeBooking(user,input(16)),e=>e.status===400);
  await assert.rejects(s.writeBooking(user,input(16,{start:'2027-02-16T09:15',fields:{purpose:'Test'}})),e=>e.status===400);
  await s.writeBooking(user,input(16,{fields:{purpose:'Test'}}));
  await assert.rejects(s.writeBooking(user,input(16,{start:at(16,11),end:at(16,12),fields:{purpose:'Test'}})),e=>e.status===409);
  await query('UPDATE booking_rooms SET policy=? WHERE id=?',['{"periods":[{"name":"Morning","start":"09:00","end":"10:00"}]}',room]);
  await assert.rejects(s.writeBooking(user,input(17,{end:at(17,11)})),e=>e.status===400);await assert.rejects(s.writeBooking(user,input(17)),e=>e.status===400);await s.writeBooking(user,input(17,{start:at(17,12),end:at(17,12).replace(':00',':01')}));
  await query('UPDATE booking_rooms SET policy=\'{}\' WHERE id=?',[room]);
});
test('inactive rooms keep history and reject new bookings',async()=>{
  await query('UPDATE booking_rooms SET active=FALSE WHERE id=?',[room]);
  await assert.rejects(s.writeBooking(admin,input(18)),e=>e.status===409);
  assert.ok((await query('SELECT id FROM booking_reservations WHERE room_id=?',[room])).length);await query('UPDATE booking_rooms SET active=TRUE WHERE id=?',[room]);
});
test('MRBS dry run maps status bits and owners; reruns are idempotent',async()=>{
  const data={source:'test-'+area,data:{areas:[{id:1,area_name:'Imported',timezone:'Africa/Johannesburg'}],rooms:[{id:1,area_id:1,room_name:'Imported room',capacity:6}],entries:[{id:1,room_id:1,start_time:1801551600,end_time:1801555200,create_by:user.email,name:'Imported private pending tentative',status:7}]}};
  const dry=await importExport(admin,data);assert.equal(dry.counts.bookings,1);assert.equal(dry.plan.bookings[0].private,true);assert.equal(dry.plan.bookings[0].confirmed,false);assert.equal(dry.plan.bookings[0].status,'pending');
  process.env.BOOKING_IMPORT_APPLY_ENABLED='true';await importExport(admin,data,true);const again=await importExport(admin,data);assert.equal(again.counts.skipped,1);await importExport(admin,data,true);
  const count=await query('SELECT COUNT(*) n FROM booking_reservations WHERE source_id=?',[data.source+':entry:1']);assert.equal(Number(count[0].n),1);
  const unmatched=await importExport(admin,{...data,source:data.source+'x',data:{...data.data,entries:[{...data.data.entries[0],create_by:'unmatched@example.invalid'}]}});assert.equal(unmatched.unmatched.length,1);
});
test('area restrictions cannot be bypassed by a room-only grant',async()=>{
  await query('UPDATE booking_areas SET restricted=TRUE WHERE id=?',[area]);
  await query('INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,\'room\',?,\'user\',?,\'manage\')',[randomUUID(),room,editor.id]);
  await s.transaction(async conn=>assert.equal((await s.permissions(conn,editor,await s.room(conn,room))).manage,false));
  await query('INSERT INTO booking_grants (id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,\'area\',?,\'user\',?,\'manage\')',[randomUUID(),area,editor.id]);
  await s.transaction(async conn=>assert.equal((await s.permissions(conn,editor,await s.room(conn,room))).manage,true));
  await query('UPDATE booking_areas SET restricted=FALSE WHERE id=?',[area]);
});
test('global quotas serialize writes across different rooms',async()=>{
  await query('UPDATE booking_global_policy SET policy=? WHERE id=1',['{"quotas":{"day":{"count":1}}}']);
  const other=randomUUID();await query('INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)',[other,area,'Global quota room','[]','{}']);
  const attempts=await Promise.allSettled([s.writeBooking(user,input(19)),s.writeBooking(user,input(19,{room_id:other,start:at(19,11),end:at(19,12)}))]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
  await query('UPDATE booking_global_policy SET policy=\'{}\' WHERE id=1');
});
test('concurrent identical imports remain idempotent',async()=>{
  const data={source:'parallel-'+area,data:{areas:[{id:1,area_name:'Concurrent import'}],rooms:[{id:1,area_id:1,room_name:'Import room'}],entries:[{id:1,room_id:1,start_time:1801638000,end_time:1801641600,create_by:user.email,name:'Import'}]}};
  process.env.BOOKING_IMPORT_APPLY_ENABLED='true';const result=await Promise.all([importExport(admin,data,true),importExport(admin,data,true)]);assert.equal(result.length,2);
  assert.equal(Number((await query('SELECT COUNT(*) n FROM booking_reservations WHERE source_id=?',[data.source+':entry:1']))[0].n),1);
  const nativeRoom=(await query('SELECT id FROM booking_rooms WHERE source_id=?',[data.source+':room:1']))[0].id;
  const second={...data,data:{...data.data,entries:[{...data.data.entries[0],id:2,start_time:1801724400,end_time:1801728000}]}};
  const attempts=await Promise.allSettled([importExport(admin,second,true),s.writeBooking(admin,{room_id:nativeRoom,title:'Concurrent native/import',start:new Date(1801724400000).toISOString(),end:new Date(1801728000000).toISOString()})]);
  assert.equal(attempts.filter(x=>x.status==='fulfilled').length,1);
});
test('mail delivery uses current permissions and privacy-safe calendar attachments',async()=>{
  await query('DELETE FROM booking_mail_outbox WHERE sent_at IS NULL');
  const b=await s.writeBooking(user,input(20,{private:true,title:'Private email fixture'}));
  await query('DELETE FROM booking_grants WHERE subject_id=?',[editor.id]);
  await query('INSERT INTO booking_mail_outbox (id,recipient_id,event,reservation_id) VALUES (?,?,?,?)',[randomUUID(),editor.id,'changed',b.ids[0]]);
  const messages=[];await require('../src/booking/mail').deliver({sendMail:async message=>{messages.push(message);return {accepted:[message.to]};}});
  const toEditor=messages.find(m=>m.to===editor.email);assert.ok(toEditor);assert.ok(!JSON.stringify(toEditor).includes('Private email fixture'));assert.ok(toEditor.text.includes('Busy'));
  assert.ok(messages.find(m=>m.to===user.email).text.includes('Private email fixture'));
});
