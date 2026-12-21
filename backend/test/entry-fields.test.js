const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (!/test|review/.test(process.env.DB_NAME || "") || process.env.DB_HOST !== "127.0.0.1")
  throw Error("Use an owned local entry-field review database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const report = require("../src/booking/report-options");
const { ical } = require("../src/booking/reports");
const { calendarEvents, importCalendar } = require("../src/booking/calendar-import");
const { importExport } = require("../src/booking/importer");
let admin, owner, viewer, area, room;
const choices = { key: "catering", label: "Catering", required: false, type: "select", default: "zzq", options: [{value:"",label:"Choose"},{value:"zzq",label:"CAFÉ and Coffee"},{value:"sand",label:"Sandwiches"}] };
const policy = async (definitions) => query("UPDATE booking_rooms SET policy=? WHERE id=?", [JSON.stringify({open:"00:00",close:"24:00",minAdvanceMinutes:null,maxAdvanceDays:null,maxDurationMinutes:null,customFields:definitions}), room]);
const input = (day, fields) => ({room_id:room,title:"Entry-field fixture",type:"Internal",start:`2034-01-${String(day).padStart(2,"0")}T09:00:00`,end:`2034-01-${String(day).padStart(2,"0")}T10:00:00`,...(fields === undefined ? {} : {fields})});
const raw = async (id) => (await query("SELECT * FROM booking_reservations WHERE id=?",[id]))[0];
const list = (user, search) => s.listBookings(pool,user,{room,start_date:"2034-01-01",end_date:"2034-02-01",...(search ? {search} : {})});
before(async () => {
  const users=[];
  for (const role of ["admin","user","user"]) {
    const user={id:randomUUID(),role}; users.push(user);
    await query("INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",[user.id,user.id+"@example.invalid","Entry field review","service-test-only",role]);
  }
  [admin,owner,viewer]=users; area=randomUUID();room=randomUUID();
  await query("INSERT INTO booking_areas(id,name,site,policy) VALUES(?,?,?,'{}')",[area,"Entry field area","Owned review"]);
  await query("INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,'[]','{}')",[room,area,"Entry field room"]);
  await query("INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'room',?,'user',?,'details')",[randomUUID(),room,viewer.id]);
});
after(async () => {
  for (const user of [admin,owner,viewer].filter(Boolean)) await query("UPDATE users SET status='inactive' WHERE id=?",[user.id]);
  if(area) await query("UPDATE booking_areas SET active=0,restricted=1 WHERE id=?",[area]);
  await pool.end();
});
test("real writes keep raw keys, confirmed defaults and current label-only searches",async()=>{
  await policy([choices]);
  const created=await s.writeBooking(owner,input(1));
  assert.equal(s.json((await raw(created.ids[0])).fields).catering,"zzq");
  assert.equal((await list(owner,"coffee")).length,1);
  assert.equal((await list(owner,"café")).length,1);
  assert.equal((await list(owner,"cafe")).length,0);
  assert.equal((await list(owner,"zzq")).length,0);
  const renamed={...choices,options:choices.options.map((option)=>option.value==="zzq"?{...option,label:"Tea and biscuits"}:option)};
  await policy([renamed]);
  assert.equal((await list(owner,"coffee")).length,0);
  const rows=await list(owner,"tea");assert.equal(rows.length,1);
  assert.equal(rows[0].fields.catering,"zzq");assert.equal(rows[0].field_labels.catering,"Tea and biscuits");
  const config=report.options({fields:JSON.stringify({catering:"biscuits"}),columns:"title,fields.catering"});
  assert.equal(report.filterRows(rows,config).length,1);
  assert.equal(report.cell(rows[0],"fields.catering"),"Tea and biscuits");
});
test("hidden and removed definitions cannot leak through mapped display, search or report filters",async()=>{
  await policy([{...choices,hidden:true}]);
  const visible=await list(viewer);assert.equal(visible.length,1);
  assert.deepEqual(visible[0].fields,{});assert.deepEqual(visible[0].field_labels,{});
  assert.equal((await list(viewer,"coffee")).length,0);
  assert.equal((await list(owner,"coffee")).length,1);
  const config=report.options({fields:JSON.stringify({catering:"coffee"})});
  assert.equal(report.filterRows(visible,config).length,0);
  await policy([]);assert.deepEqual((await list(viewer))[0].fields,{});
  assert.equal((await list(owner))[0].fields.catering,"zzq");
});
test("invalid new select values reject atomically, while retired values survive ordinary edits",async()=>{
  await policy([choices]);
  const before=(await list(owner)).length;
  await assert.rejects(s.writeBooking(owner,input(2,{catering:"retired"})),error=>error.status===400);
  assert.equal((await list(owner)).length,before);
  const created=await s.writeBooking(owner,input(2,{catering:"sand"}));
  await policy([{...choices,options:choices.options.filter((option)=>option.value!=="sand")}]);
  const edited=await s.writeBooking(owner,{...input(2,{catering:"sand"}),title:"Unrelated title edit",revision:1},created.ids[0]);
  assert.equal(s.json((await raw(edited.ids[0])).fields).catering,"sand");
  assert.equal((await list(owner,"Sandwiches")).length,0);
  assert.equal((await list(owner)).find(row=>row.id===edited.ids[0]).field_labels.catering,"sand");
});
test("preserved recurrence edits retain each occurrence's distinct historical choice",async()=>{
  await policy([choices]);
  const created=await s.writeBooking(owner,{...input(4,{catering:"zzq"}),recurrence:{frequency:"daily",count:2}});
  await query("UPDATE booking_reservations SET fields=? WHERE id=?",[JSON.stringify({catering:"old-second"}),created.ids[1]]);
  await policy([{...choices,options:[{value:"",label:"Choose"}]}]);
  const rows=await query("SELECT * FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms,id",[created.series_id]);
  await s.writeBooking(owner,{...input(4,{catering:"zzq"}),title:"Series title edit",scope:"series",preserve_schedule:true,revision:1,series_revision:s.seriesRevision(rows)},created.ids[0]);
  assert.deepEqual((await query("SELECT fields FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms,id",[created.series_id])).map(row=>s.json(row.fields).catering),["zzq","old-second"]);
});
test("raw MRBS calendar properties round-trip without replacing keys with labels",async()=>{
  await policy([choices]);
  const row=(await list(owner)).find(item=>item.fields.catering==="zzq");
  const text=ical([row]);assert.match(text,/X-MRBS-CATERING:zzq/);assert.doesNotMatch(text,/X-MRBS-CATERING:CAF/);
  const current=await s.room(pool,room), parsed=calendarEvents([text],current);
  assert.equal(parsed[0].occurrences[0].fields.catering,"zzq");assert.equal(parsed[0].occurrences[0].type,"Internal");
  const other=text.replace(row.id+"@company-intranet",randomUUID()+"@company-intranet").replace(/20340101T/g,"20340108T");
  const applied=await importCalendar(admin,{room_id:room,calendar:other},true);
  assert.equal(applied.applied,true);
  assert.equal((await list(admin)).filter(item=>item.fields.catering==="zzq").length,3);
});
test("unmapped MRBS custom calendar properties are reported and cannot be silently dropped on apply",async()=>{
  const calendar="BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:unknown-"+randomUUID()+"\r\nDTSTART:20340109T070000Z\r\nDTEND:20340109T080000Z\r\nSUMMARY:Unknown data\r\nX-MRBS-UNKNOWN:retain-me\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";
  const dry=await importCalendar(admin,{room_id:room,calendar});
  assert.match(dry.issues[0].error,/Unmapped MRBS/);
  await assert.rejects(importCalendar(admin,{room_id:room,calendar},true),error=>error.status===409);
});
test("data-only metadata sidecars normalize numeric MRBS keys and preserve raw source fields and IDs on rerun",async()=>{
  process.env.BOOKING_IMPORT_APPLY_ENABLED="true";
  const source="entry-choices-"+randomUUID();
  const payload={source,owners:{owner:owner.id},entry_fields:{defaults:[{key:"catering",label:"Catering",required:false,source_options:[{key:"2",label:"Coffee"},{key:"4",label:"Sandwiches"}]}]},data:{areas:[{id:1,area_name:"Imported choices",timezone:"Africa/Johannesburg"}],rooms:[{id:1,area_id:1,room_name:"Imported choice room"}],entries:[{id:1,room_id:1,create_by:"owner",name:"Imported choice",catering:"Coffee",type:"I",start_time:Date.parse("2034-02-01T07:00:00Z")/1000,end_time:Date.parse("2034-02-01T08:00:00Z")/1000}],repeats:[]}};
  const dry=await importExport(admin,payload);assert.equal(dry.errors.length,0);
  assert.deepEqual(dry.plan.areas[0].policy.customFields[0].options,[{value:"Coffee",label:"Coffee"},{value:"Sandwiches",label:"Sandwiches"}]);
  const applied=await importExport(admin,payload,true);assert.equal(applied.applied,true);
  await importExport(admin,payload,true);
  const rows=await query("SELECT fields FROM booking_reservations WHERE source_id=?",[source+":entry:1"]);
  assert.equal(rows.length,1);assert.equal(s.json(rows[0].fields).catering,"Coffee");
  await query("UPDATE booking_areas SET active=0,restricted=1 WHERE source_id=?",[source+":area:1"]);
});
