const express=require('express');
const {randomUUID}=require('crypto');
const {DateTime}=require('luxon');
const ICAL=require('ical.js');
const s=require('./service');
const router=express.Router();

// Accept data-only exports, never SQL or MRBS user/password tables.
async function dryRun(conn,user,input) {
  if(user.role!=='admin')throw new s.BookingError(403,'Administrator required');
  const source=String(input.source||'mrbs').slice(0,60);
  const data=input.data||{};const areas=data.areas||data.mrbs_area||[],rooms=data.rooms||data.mrbs_room||[],entries=data.entries||data.mrbs_entry||[],repeats=data.repeats||data.mrbs_repeat||[];
  if(![areas,rooms,entries,repeats].every(Array.isArray)||entries.length>50000)throw new s.BookingError(400,'Invalid or oversized export');
  if(data.users||data.mrbs_users||input.passwords)throw new s.BookingError(400,'Remove accounts and passwords from the export');
  const users=await conn.query('SELECT id,email,name FROM users WHERE status=\'active\'');
  const unmatched=[],errors=[],conflicts=[],plan={areas:[],rooms:[],series:[],bookings:[]},mapping={areas:{},rooms:{},series:{}};
  const key=(kind,id)=>`${source}:${kind}:${id}`;
  for(const a of areas){const zone=a.timezone||input.timezone||'Africa/Johannesburg';if(!DateTime.now().setZone(zone).isValid){errors.push({area:a.id,error:'Invalid timezone'});continue;}
    const existing=await conn.query('SELECT id FROM booking_areas WHERE source_id=?',[key('area',a.id)]);const id=existing[0]?.id||randomUUID();mapping.areas[a.id]=id;
    plan.areas.push({id,source_id:key('area',a.id),exists:!!existing.length,name:a.area_name||a.name,site:a.site||input.site||'MRBS import',timezone:zone,active:!a.disabled,policy:{}});
  }
  for(const r of rooms){if(!mapping.areas[r.area_id]){errors.push({room:r.id,error:'Unmapped area'});continue;}
    const existing=await conn.query('SELECT id FROM booking_rooms WHERE source_id=?',[key('room',r.id)]);const id=existing[0]?.id||randomUUID();mapping.rooms[r.id]=id;
    plan.rooms.push({id,area_id:mapping.areas[r.area_id],source_id:key('room',r.id),exists:!!existing.length,name:r.room_name||r.name,capacity:Number(r.capacity)||0,equipment:r.equipment||[],active:!r.disabled});
  }
  const ownerFor=e=>{const mapped=input.owners?.[e.create_by];return users.find(u=>u.id===mapped||u.email.toLowerCase()===String(mapped||e.create_by||'').toLowerCase());};
  for(const rep of repeats){const owner=ownerFor(rep);if(!owner){unmatched.push({owner:rep.create_by,series:rep.id});continue;}
    const existing=await conn.query('SELECT id FROM booking_series WHERE source_id=?',[key('series',rep.id)]);const id=existing[0]?.id||randomUUID();mapping.series[rep.id]=id;
    plan.series.push({id,source_id:key('series',rep.id),exists:!!existing.length,owner_id:owner.id,rule:{source:'mrbs',source_rule:rep}});
  }
  for(const entry of entries){const owner=ownerFor(entry);if(!owner){unmatched.push({owner:entry.create_by,entry:entry.id});continue;}
    const r=plan.rooms.find(r=>r.id===mapping.rooms[entry.room_id]);if(!r){errors.push({entry:entry.id,error:'Unmapped room'});continue;}
    if(entry.repeat_id&&!mapping.series[entry.repeat_id]){errors.push({entry:entry.id,error:'Unmapped recurring series'});continue;}
    const start=Number(entry.start_time)*1000,end=Number(entry.end_time)*1000;if(!Number.isFinite(start)||end<=start){errors.push({entry:entry.id,error:'Invalid time range'});continue;}
    const existing=await conn.query('SELECT id FROM booking_reservations WHERE source_id=?',[key('entry',entry.id)]);
    const item={id:existing[0]?.id||randomUUID(),source_id:key('entry',entry.id),exists:!!existing.length,room_id:r.id,owner_id:owner.id,series_id:mapping.series[entry.repeat_id]||null,start,end,title:entry.name||'Imported booking',notes:entry.description||'',type:entry.type||'Internal',private:!!(Number(entry.status)&1),confirmed:!(Number(entry.status)&4),status:Number(entry.status)&2?'pending':'approved'};
    if(!item.exists){if(r.exists){const overlap=await s.conflicts(conn,{id:r.id,timezone:plan.areas.find(a=>a.id===r.area_id).timezone},[{start,end}]);if(overlap.length)conflicts.push({source_id:item.source_id,dates:overlap});}
      for(const prior of plan.bookings.filter(b=>!b.exists&&b.room_id===item.room_id))if(prior.start<end&&prior.end>start)conflicts.push({source_id:item.source_id,other:prior.source_id,date:new Date(start).toISOString()});}
    plan.bookings.push(item);
  }
  return {source,counts:{areas:plan.areas.length,rooms:plan.rooms.length,series:plan.series.length,bookings:plan.bookings.length,skipped:plan.bookings.filter(x=>x.exists).length},unmatched,errors,conflicts,plan};
}
async function importExport(user,input,apply=false) {
  if(apply&&(process.env.BOOKING_IMPORT_APPLY_ENABLED!=='true'||process.env.NODE_ENV==='production'))throw new s.BookingError(403,'Import apply is disabled. Dry run only');
  return s.transaction(async conn=>{
    // Lock existing areas and rooms before planning, then use the same lock invariant
    // for every insert. Import is all-or-nothing and repeat source IDs are unique.
    if(apply){await conn.query('SELECT id FROM booking_global_policy WHERE id=1 FOR UPDATE');await conn.query('SELECT id FROM booking_areas ORDER BY id FOR UPDATE');await conn.query('SELECT id FROM booking_rooms ORDER BY id FOR UPDATE');}
    const result=await dryRun(conn,user,input);
    if(!apply)return result;
    if(result.unmatched.length||result.errors.length||result.conflicts.length)throw new s.BookingError(409,'Import rejected atomically; resolve the dry-run findings',{conflicts:result.conflicts});
    const p=result.plan;
    for(const a of p.areas.filter(x=>!x.exists))await conn.query('INSERT INTO booking_areas (id,name,site,timezone,active,policy,source_id) VALUES (?,?,?,?,?,?,?)',[a.id,a.name,a.site,a.timezone,a.active,'{}',a.source_id]);
    for(const r of p.rooms.filter(x=>!x.exists))await conn.query('INSERT INTO booking_rooms (id,area_id,name,capacity,equipment,active,policy,source_id) VALUES (?,?,?,?,?,?,?,?)',[r.id,r.area_id,r.name,r.capacity,JSON.stringify(r.equipment),r.active,'{}',r.source_id]);
    for(const rep of p.series.filter(x=>!x.exists))await conn.query('INSERT INTO booking_series (id,owner_id,rule,source_id) VALUES (?,?,?,?)',[rep.id,rep.owner_id,JSON.stringify(rep.rule),rep.source_id]);
    for(const b of p.bookings.filter(x=>!x.exists)){
      const r=await s.room(conn,b.room_id,true);const overlap=await s.conflicts(conn,r,[{start:b.start,end:b.end}]);if(overlap.length)throw new s.BookingError(409,'Concurrent import conflict',{conflicts:overlap});
      await conn.query(`INSERT INTO booking_reservations (id,room_id,owner_id,series_id,start_utc_ms,end_utc_ms,title,notes,type,private,confirmed,status,fields,source_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,[b.id,b.room_id,b.owner_id,b.series_id,b.start,b.end,b.title,b.notes,b.type,b.private,b.confirmed,b.status,'{}',b.source_id]);
      await s.audit(conn,user,b.room_id,b.id,'imported',{source_id:b.source_id});
    }
    return {...result,applied:true};
  });
}
router.post('/imports/mrbs/dry-run',async(req,res,next)=>{try{res.json({success:true,data:await importExport(req.user,req.body)});}catch(e){next(e);}});
router.post('/imports/ical/dry-run',async(req,res,next)=>{
  try{
    const r=await s.transaction(async conn=>{const r=await s.room(conn,req.body.room_id);s.requirePermission(await s.permissions(conn,req.user,r),'manage');return r;});
    const component=new ICAL.Component(ICAL.parse(String(req.body.calendar||'')));
    const events=component.getAllSubcomponents('vevent').map(c=>{const e=new ICAL.Event(c);return {uid:e.uid,title:e.summary,start:e.startDate.toJSDate().toISOString(),end:e.endDate.toJSDate().toISOString(),recurring:e.isRecurring(),exceptions:e.isRecurrenceException()};});
    if(events.length>10000)throw new s.BookingError(400,'Too many calendar events');
    res.json({success:true,data:{room_id:r.id,events,apply_enabled:false,warning:'Review recurrence, owner mapping and exceptions before an import can be applied'}});
  }catch(e){next(e);}
});
module.exports={router,dryRun,importExport};
