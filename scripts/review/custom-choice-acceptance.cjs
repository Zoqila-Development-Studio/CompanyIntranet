// Independent current-auth route acceptance. Only this owned loopback database is writable.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { Readable } = require('node:stream');
const root = path.resolve(__dirname, '../..');
require(path.join(root, 'backend/node_modules/dotenv')).config({ path: path.join(root, 'tmp/custom-choices.env') });
assert.equal(process.env.DB_HOST, '127.0.0.1'); assert.equal(process.env.DB_PORT, '3317');
assert.equal(process.env.DB_NAME, 'company_intranet_custom_choice_acceptance');
assert.notEqual(process.env.NODE_ENV, 'production');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD');
assert.equal(commit, process.env.CANDIDATE_COMMIT || '998adc78312551fdf3445af79d03cf3d5c7f1ec3');
assert.equal(git('rev-parse', 'HEAD:backend/src'), '3990667e01bc11be8fa256e6e3cdfbdad46a8f44');
assert.equal(git('diff', '--name-only', 'HEAD', '--', 'backend/src'), '');
const fingerprint = () => Object.fromEntries(git('ls-files', 'backend/src').split(/\r?\n/).map(file => [file, createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex')]));
const beforeHashes = fingerprint();
const sourceRoot = path.join(root, '..', 'mrbs');
assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd:sourceRoot, encoding:'utf8' }).trim(), '87e8b90a77554915cf0386fae1abd343e01969b3');
const sourceFiles = ['web/functions.inc', 'web/search.php', 'web/report.php', 'web/edit_entry_handler.php', 'web/lib/MRBS/ICalendar/Event.php', 'web/import.php'];
const sourceHashes = Object.fromEntries(sourceFiles.map(file => [file,createHash('sha256').update(fs.readFileSync(path.join(sourceRoot,file))).digest('hex')]));
const express = require(path.join(root, 'backend/node_modules/express'));
const bcrypt = require(path.join(root, 'backend/node_modules/bcryptjs'));
const ExcelJS = require(path.join(root, 'backend/node_modules/exceljs'));
const { DateTime } = require(path.join(root, 'backend/node_modules/luxon'));
const { query, pool } = require(path.join(root, 'backend/src/database/connection'));
const service = require(path.join(root, 'backend/src/booking/service'));
const importer = require(path.join(root, 'backend/src/booking/importer'));
const out = path.join(root, 'tmp/custom-choice-acceptance'); fs.mkdirSync(out, { recursive: true });
const fixtureExpected = JSON.parse(fs.readFileSync(path.join(__dirname, 'custom-choice-expected.json'), 'utf8'));
const actors = ['admin', 'user', 'user', 'user', 'editor', 'editor'].map((role, i) => ({ id: randomUUID(), role, email: `choice-${randomUUID()}@example.invalid`, name: `Local choice actor ${i}` }));
const [admin, owner, detail, availability, manager, editor] = actors;
const areaIds = [], roomIds = [], observations = [], failures = [], requests = [];
const day = '2030-01-07', endDay = '2030-01-08';
const basePolicy = { open: '00:00', close: '24:00', minAdvanceMinutes: null, maxAdvanceDays: null, minCancelMinutes: null, maxCancelDays: null, maxDurationMinutes: null, privateEnabled: true, allowOwnChanges: true };
const defs = () => [
 { key: 'catering', label: 'Catering', required: true, type: 'select', options: fixtureExpected.mappedOptions, default: 'zzq', help: 'Local test only' },
 { key: 'suggestion', label: 'Suggestions', required: false, type: 'datalist', options: [{ value: 'known', label: 'Known suggestion' }] },
 { key: 'hidden_choice', label: 'Hidden choice', required: false, hidden: true, type: 'select', options: [{ value: 'HIDDEN_RAW_91', label: 'HIDDEN_LABEL_91' }] },
];
let server, base, groupId;
async function req(route, actor = owner, method = 'GET', body) {
 const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(actor?.token ? { Authorization: `Bearer ${actor.token}` } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
 requests.push({ method, route, role:actor?.role || 'anonymous', actor:actor?.id, status:response.status }); return response;
}
async function api(route, actor = owner, method = 'GET', body, expected = 200) {
 const response = await req(route, actor, method, body), value = await response.json();
 assert.equal(response.status, expected, `${method} ${route}: ${value.message || JSON.stringify(value)}`); return value.data;
}
async function grant(room, actor, permission, subject = 'user') {
 const id = randomUUID(); await query('INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)', [id, 'room', room, subject, actor.id, permission]); return id;
}
async function fixture(definitions = defs()) {
 const area = randomUUID(), room = randomUUID(); areaIds.push(area); roomIds.push(room);
 await query('INSERT INTO booking_areas(id,name,site,timezone,policy)VALUES(?,?,?,?,?)', [area, `Choice acceptance ${area}`, 'Local independent acceptance', 'Africa/Johannesburg', JSON.stringify(basePolicy)]);
 await query('INSERT INTO booking_rooms(id,area_id,name,equipment,restricted,policy)VALUES(?,?,?,?,?,?)', [room, area, `Choice room ${room}`, '[]', true, JSON.stringify({ customFields: definitions })]);
 for (const actor of [owner, detail, availability, manager]) await grant(room, actor, 'availability');
 await grant(room, owner, 'book'); await grant(room, manager, 'manage');
 await grant(room, { id: groupId }, 'details', 'group');
 return { area, room, definitions };
}
const input = (f, fields = {}, extra = {}) => ({ room_id: f.room, title: 'Ordinary booking', notes: 'Ordinary notes', start: day + 'T09:00', end: day + 'T10:00', private: true, fields, ...extra });
async function create(f, fields, extra = {}, expected = 200) {
 const data = await api('/booking/reservations', owner, 'POST', input(f, fields, extra), expected); return data?.ids?.[0];
}
const detailRow = (id, actor = owner) => api('/booking/reservations/' + id, actor);
const params = (f, extra = {}) => new URLSearchParams({ room: f.room, start_date: day, end_date: endDay, ...extra });
const list = (f, actor = owner, extra = {}) => api('/booking/reservations?' + params(f, extra), actor);
const reports = (f, actor = owner, extra = {}) => api('/booking/reports?' + params(f, { output: 'detail', columns: 'title,fields.catering,fields.hidden_choice,fields.suggestion', ...extra }), actor);
async function updatePolicy(f, definitions) {
 const future = await api('/booking/rooms/' + f.room + '/future', admin);
 await api('/booking/rooms/' + f.room, admin, 'PUT', { name: `Choice room ${f.room}`, restricted: true, policy: { customFields: definitions }, ack_future: future.map(row => row.id) }); f.definitions = definitions;
}
async function count(f) { return Number((await query('SELECT COUNT(*) n FROM booking_reservations WHERE room_id=?', [f.room]))[0].n); }
async function group(name, run) {
 const start = new Date().toISOString();
 try { const evidence = await run(); observations.push({ name, status: 'passed', start, end: new Date().toISOString(), evidence }); console.log('PASS ' + name); }
 catch (error) { failures.push({ name, message: error.message, stack: error.stack }); observations.push({ name, status: 'failed', start, end: new Date().toISOString(), message: error.message }); console.log('FAIL ' + name + ': ' + error.message); }
}
async function exportText(f, actor, format) {
 const response = await req('/booking/reports?' + params(f, { format, columns: 'title,fields.catering,fields.hidden_choice,fields.suggestion' }), actor);
 assert.equal(response.status, 200); const bytes = Buffer.from(await response.arrayBuffer());
 const filename = path.join(out, `${f.room}-${actor.role}-${actor.id}-${format}`); fs.writeFileSync(filename, bytes);
 if (format === 'xlsx') { const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(bytes); const cells = []; workbook.eachSheet(sheet => sheet.eachRow(row => cells.push(JSON.stringify(row.values)))); return cells.join('\n'); }
 if (format === 'csv') { const workbook = new ExcelJS.Workbook();const sheet=await workbook.csv.read(Readable.from([bytes]));const cells=[];sheet.eachRow(row=>cells.push(JSON.stringify(row.values)));return cells.join('\n'); }
 if (format === 'pdf') return execFileSync('python', ['-c', 'import fitz,sys; d=fitz.open(sys.argv[1]); print("\\n".join(p.get_text() for p in d))', filename], { encoding: 'utf8' });
 return bytes.toString('utf8');
}
const noPrivate = value => { const text = typeof value === 'string' ? value : JSON.stringify(value); for (const secret of ['zzq', 'Coffee', 'HIDDEN_RAW_91', 'HIDDEN_LABEL_91', 'unlisted suggestion', 'Ordinary booking', 'Ordinary notes']) assert.ok(!text.includes(secret), 'Forbidden private value: ' + secret); };
async function setup() {
 const database = (await query('SELECT VERSION() version,@@port port,DATABASE() databaseName'))[0]; assert.equal(database.port, 3317); assert.equal(database.databaseName, process.env.DB_NAME);
 const password = randomUUID() + 'Aa9!'; const passwordHash = await bcrypt.hash(password, 4);
 for (const actor of actors) await query("INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')", [actor.id, actor.email, actor.name, passwordHash, actor.role]);
 groupId = randomUUID(); await query('INSERT INTO `groups`(id,name,color)VALUES(?,?,?)', [groupId, 'Local choice detail group ' + groupId, '#112233']);
 await query('INSERT INTO user_groups(user_id,group_id)VALUES(?,?)', [detail.id, groupId]);
 const app = express(); app.use(express.json({ limit: '5mb' })); app.use('/api/auth', require(path.join(root, 'backend/src/routes/auth'))); app.use('/api/booking', require(path.join(root, 'backend/src/booking/routes')).router);
 app.use((error, request, response, next) => response.status(error.status || 500).json({ success: false, message: error.message }));
 server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}/api`;
 for (const actor of actors) { const login = await api('/auth/login', null, 'POST', { email: actor.email, password }); actor.token = login.token; assert.equal((await api('/auth/me', actor)).id, actor.id); }
 return database;
}
async function main() {
 const database = await setup();
 await group('strict persisted metadata through current-auth admin HTTP, with forbidden role writes', async () => {
  const f = await fixture(); await updatePolicy(f, defs());
  const persisted = (await api('/booking/rooms?include_inactive=true', admin)).find(row => row.id === f.room); assert.deepEqual(persisted.policy.customFields, defs());
  const invalid = [
   [{ ...defs()[0], unexpected: true }], [{ ...defs()[0], type: 'button' }], [{ ...defs()[0], default: 'unknown' }],
   [{ ...defs()[0], options: [{value:'same',label:'One'},{value:'same',label:'Two'}] }],
   [{key:'Foo',label:'One',required:false},{key:'foo',label:'Two',required:false}],
   [{key:'type',label:'Reserved',required:false}], [{key:'catering',label:'Missing choices',required:false,type:'select'}],
   [{key:'x',label:'Wrong type options',required:false,type:'text',options:[{value:'a',label:'A'}]}],
  ];
  for (const customFields of invalid) await api('/booking/rooms/' + f.room, admin, 'PUT', { name: 'Invalid mutation', restricted:true, policy:{customFields}}, 400);
  await api('/booking/rooms/' + f.room, editor, 'PUT', { name:'Forbidden', policy:{customFields:defs()}}, 403);
  assert.deepEqual((await api('/booking/rooms?include_inactive=true', admin)).find(row => row.id === f.room).policy.customFields, defs());
  return { invalidPolicies: invalid.length, persistedRoundTrip: true, editorRoleAloneDenied: true };
 });
 await group('required, default, strict select, constructor own-property, datalist and atomic recurring validation', async () => {
  const f = await fixture(), id = await create(f, { suggestion:'unlisted suggestion' });
  const row = await detailRow(id); assert.equal(row.fields.catering, 'zzq'); assert.equal(row.field_labels.catering, 'Coffee'); assert.equal(row.fields.suggestion, 'unlisted suggestion');
  const before = await count(f);
  for (const fields of [{catering:''},{catering:'unknown'}]) await create(f, fields, {start:day+'T10:00',end:day+'T11:00',recurrence:{frequency:'daily',count:3}}, 400);
  assert.equal(await count(f), before);
  const cf = await fixture([{key:'constructor',label:'Constructor required',required:true,type:'text'}]);
  await create(cf, {}, {}, 400); assert.equal(await count(cf), 0);
  return { rawDefault:'zzq', label:'Coffee', invalidRecurringWrites:0, inheritedConstructorRejected400:true };
 });
 await group('mapped search uses current labels, Unicode case without accent folding, never raw/empty placeholders', async () => {
  const f = await fixture(); const a = await create(f, {catering:'zzq'}), b = await create(f, {catering:'accent'}, {start:day+'T10:00',end:day+'T11:00'});
  assert.deepEqual((await list(f, owner, { search:'Coffee' })).map(r=>r.id), [a]); assert.equal((await list(f, owner, {search:'zzq'})).length, 0);
  assert.deepEqual((await list(f, owner, {search:'cafÉ'})).map(r=>r.id), [b]); assert.equal((await list(f, owner, {search:'cafe'})).length, 0);
  for(const [filter,expected] of [['Coffee',1],['zzq',0],['cafÉ',1],['cafe',0]])assert.equal((await reports(f,owner,{fields:JSON.stringify({catering:filter})})).rows.length,expected);
  const optional = defs(); optional[0].required=false; delete optional[0].default; const blank = await fixture(optional), id = await create(blank,{catering:''});
  const row = await detailRow(id); assert.equal(row.fields.catering,''); assert.equal(row.field_labels.catering,'Please select one option'); assert.equal(row.field_report_labels.catering,'');
  assert.equal((await list(blank,owner,{search:'Please select one option'})).length,0);
  const report = await reports(blank); assert.equal(report.rows[0].field_report_labels.catering,'');
  for (const format of ['csv','xlsx','pdf','html']) assert.ok(!(await exportText(blank,owner,format)).includes('Please select one option'));
  return { labelAndUnicodeQueries:4, blankReportFormats:4 };
 });
 await group('label rename and historical values preserve raw state and unrelated edits', async () => {
  const f = await fixture(), id = await create(f,{catering:'zzq'});
  const renamed = defs(); renamed[0].options = renamed[0].options.map(o=>o.value==='zzq'?{...o,label:'Tea and biscuits'}:o); await updatePolicy(f,renamed);
  const current=await detailRow(id); assert.equal(current.fields.catering,'zzq'); assert.equal(current.field_labels.catering,'Tea and biscuits');
  assert.equal((await list(f,owner,{search:'Coffee'})).length,0); assert.equal((await list(f,owner,{search:'Tea and biscuits'})).length,1);
  for(const format of ['csv','xlsx','pdf','html']){const text=await exportText(f,owner,format);assert.ok(text.includes('Tea and biscuits'));assert.ok(!text.includes('Coffee'));assert.ok(!text.includes('zzq'));}
  const retired = renamed.map(d=>({...d})); retired[0].options=retired[0].options.filter(o=>o.value!=='zzq'); retired[0].default='sand'; await updatePolicy(f,retired);
  assert.equal((await detailRow(id)).field_labels.catering,'zzq'); assert.equal((await list(f,owner,{search:'zzq'})).length,0);
  assert.equal((await reports(f,owner,{fields:JSON.stringify({catering:'zzq'})})).rows.length,0);
  for(const format of ['csv','xlsx','pdf','html'])assert.ok((await exportText(f,owner,format)).includes('zzq'));
  const edited = await api('/booking/reservations/'+id,owner,'PUT',input(f,{catering:'zzq'},{title:'Unrelated title revision',revision:(await detailRow(id)).revision}));
  const newId=edited.ids[0]; assert.equal((await detailRow(newId)).fields.catering,'zzq');
  await create(f,{catering:'zzq'},{start:day+'T10:00',end:day+'T11:00'},400);
  await updatePolicy(f,[]);
  assert.equal((await detailRow(newId,owner)).fields.catering,'zzq'); assert.equal((await detailRow(newId,manager)).fields.catering,'zzq'); assert.equal((await detailRow(newId,detail)).fields.catering,undefined);
  return { unchangedRaw:'zzq', currentLabelRename:true, preservedHistoricalEdit:true, removedDefinitionHidden:true };
 });
 await group('private and hidden values are redacted before details, queries and every report generator', async () => {
  const f=await fixture(), id=await create(f,{catering:'zzq',hidden_choice:'HIDDEN_RAW_91',suggestion:'unlisted suggestion'});
  for(const actor of [owner,manager,admin]) {const row=await detailRow(id,actor);assert.equal(row.fields.hidden_choice,'HIDDEN_RAW_91');assert.equal(row.field_labels.hidden_choice,'HIDDEN_LABEL_91');}
  const visible=await detailRow(id,detail);assert.equal(visible.fields.catering,'zzq');assert.equal(visible.fields.hidden_choice,undefined);assert.equal(visible.field_labels.hidden_choice,undefined);assert.equal(visible.field_search_values.hidden_choice,undefined);
  noPrivate(await detailRow(id,availability));
  for(const secret of ['HIDDEN_RAW_91','HIDDEN_LABEL_91']) { assert.equal((await list(f,detail,{search:secret})).length,0); assert.equal((await reports(f,detail,{fields:JSON.stringify({hidden_choice:secret})})).rows.length,0); }
  for(const format of ['json','csv','xlsx','pdf','html','ical']) {
   const text=await exportText(f,availability,format); noPrivate(text); assert.ok(text.includes('Busy'));
   const detailText=await exportText(f,detail,format); for(const secret of ['HIDDEN_RAW_91','HIDDEN_LABEL_91'])assert.ok(!detailText.includes(secret));
   const ownerText=await exportText(f,owner,format);
   if(format==='json') { const value=JSON.parse(ownerText).data.rows[0];assert.equal(value.fields.catering,'zzq');assert.equal(value.field_labels.catering,'Coffee'); }
   else if(format==='ical') {assert.ok(ownerText.includes('X-MRBS-CATERING:zzq'));assert.ok(ownerText.includes('X-MRBS-HIDDEN-CHOICE:HIDDEN_RAW_91'));}
   else {assert.ok(ownerText.includes('Coffee'));assert.ok(ownerText.includes('HIDDEN_LABEL_91'));assert.ok(!ownerText.includes('zzq'));}
  }
  return { formats:['json','csv','xlsx','pdf','html','ical'], authorisationActors:6, parsedBinaryFormats:['xlsx','pdf'] };
 });
 await group('same JWT resolves group removal and direct grant revocation before field and export access', async () => {
  const f=await fixture(),id=await create(f,{catering:'zzq',hidden_choice:'HIDDEN_RAW_91'}), sameToken=detail.token;
  assert.equal((await detailRow(id,detail)).fields.catering,'zzq');
  await query('DELETE FROM user_groups WHERE user_id=? AND group_id=?',[detail.id,groupId]);noPrivate(await detailRow(id,detail));
  assert.equal((await list(f,detail,{search:'Coffee'})).length,0);for(const format of ['json','csv','xlsx','pdf','html','ical'])noPrivate(await exportText(f,detail,format));
  const grantId=await grant(f.room,detail,'details');assert.equal((await detailRow(id,detail)).field_labels.catering,'Coffee');
  await query('DELETE FROM booking_grants WHERE id=?',[grantId]);noPrivate(await detailRow(id,detail));assert.equal(detail.token,sameToken);
  await query('INSERT INTO user_groups(user_id,group_id)VALUES(?,?)',[detail.id,groupId]);
  return { unchangedJWT:true, membershipRemovalEffective:true, directGrantRevocationEffective:true };
 });
 await group('raw custom and type iCalendar round trip, idempotence, unknown property rejection', async () => {
  const source=await fixture(),id=await create(source,{catering:'zzq',hidden_choice:'HIDDEN_RAW_91'});const ics=await exportText(source,owner,'ical');assert.ok(ics.includes('X-MRBS-TYPE:Internal'));
  const target=await fixture();const body={room_id:target.room,calendar:ics};
  const dry=await api('/booking/imports/ical/dry-run',manager,'POST',body);assert.deepEqual(dry.issues,[]);assert.deepEqual(dry.conflicts,[]);
  assert.equal(await count(target),0);await api('/booking/imports/ical/apply',manager,'POST',body);
  const rows=await list(target,manager);assert.equal(rows.length,1);assert.equal(rows[0].fields.catering,'zzq');assert.equal(rows[0].fields.hidden_choice,'HIDDEN_RAW_91');assert.equal(rows[0].type,'Internal');
  const repeated=await api('/booking/imports/ical/apply',manager,'POST',body);assert.equal(repeated.counts.skipped,1);assert.equal(await count(target),1);
  await api('/booking/imports/ical/dry-run',editor,'POST',body,403);
  for(const change of [s=>s.replace('END:VEVENT','X-MRBS-UNKNOWN:secret\r\nEND:VEVENT'),s=>s.replace('X-MRBS-TYPE:Internal','X-MRBS-TYPE:UNKNOWN_TYPE')]) {
   const blocked=await fixture();const invalid={room_id:blocked.room,calendar:change(ics)};const preview=await api('/booking/imports/ical/dry-run',manager,'POST',invalid);assert.ok(preview.issues.length);await api('/booking/imports/ical/apply',manager,'POST',invalid,409);assert.equal(await count(blocked),0);
  }
  const historical=await fixture();await api('/booking/imports/ical/apply',manager,'POST',{room_id:historical.room,calendar:ics.replace('X-MRBS-CATERING:zzq','X-MRBS-CATERING:historical_raw')});
  const historicalRow=(await list(historical,manager))[0];assert.equal(historicalRow.fields.catering,'historical_raw');assert.equal(historicalRow.field_labels.catering,'historical_raw');
  return { rawRoundTrip:true, duplicateWrites:0, unknownPropertyAndTypeAtomicReject:true };
 });
 await group('MRBS metadata sidecar HTTP dry run, guarded local apply, raw history and source-ID rerun', async () => {
  const source='choices-'+randomUUID();const start=DateTime.fromISO(day+'T12:00',{zone:'Africa/Johannesburg'}).toSeconds();
  const body={source,owners:{'source-owner':owner.id},entry_fields:{defaults:[{key:'catering',label:'Catering source',required:false,type:'select',source_options:[{key:'zzq',label:'Coffee'},{key:'retained',label:'Old menu'}]}]},data:{areas:[{id:1,area_name:'Source choice area',timezone:'Africa/Johannesburg'}],rooms:[{id:1,area_id:1,room_name:'Source choice room',capacity:6}],repeats:[],entries:[{id:1,room_id:1,create_by:'source-owner',name:'Source imported',type:'I',status:0,start_time:start,end_time:start+3600,catering:'historical_raw'}]}};
  const dry=await api('/booking/imports/mrbs/dry-run',admin,'POST',body);assert.deepEqual(dry.errors,[]);assert.deepEqual(dry.conflicts,[]);assert.deepEqual(dry.unmatched,[]);
  assert.equal((await query('SELECT id FROM booking_reservations WHERE source_id=?',[source+':entry:1'])).length,0);
  await api('/booking/imports/mrbs/dry-run',owner,'POST',body,403);
  const persisted=await api('/auth/me',admin);const applied=await importer.importExport(persisted,body,true);assert.equal(applied.applied,true);areaIds.push(applied.plan.areas[0].id);roomIds.push(applied.plan.rooms[0].id);
  const row=(await query('SELECT id,fields FROM booking_reservations WHERE source_id=?',[source+':entry:1']))[0];assert.equal(service.json(row.fields).catering,'historical_raw');assert.equal((await detailRow(row.id,admin)).field_labels.catering,'historical_raw');
  const repeated=await importer.importExport(await api('/auth/me',admin),body,true);assert.equal(repeated.counts.skipped,1);assert.equal((await query('SELECT id FROM booking_reservations WHERE source_id=?',[source+':entry:1'])).length,1);
  const malformed=structuredClone(body);malformed.entry_fields.areas={'999':defs()};await api('/booking/imports/mrbs/dry-run',admin,'POST',malformed,400);
  for(const change of [b=>b.entry_fields.unexpected=true,b=>b.data.users=[{password:'never-import'}],b=>b.entry_fields.defaults[0].unexpected=true]){const bad=structuredClone(body);change(bad);const response=await req('/booking/imports/mrbs/dry-run',admin,'POST',bad);assert.equal(response.status,400);}
  const unmapped=structuredClone(body);unmapped.source='unmatched-'+randomUUID();unmapped.owners={};const missing=await api('/booking/imports/mrbs/dry-run',admin,'POST',unmapped);assert.ok(missing.unmatched.length);await assert.rejects(importer.importExport(await api('/auth/me',admin),unmapped,true),e=>e.status===409);assert.equal((await query('SELECT id FROM booking_reservations WHERE source_id=?',[unmapped.source+':entry:1'])).length,0);
  const previousToken=admin.token;await query("UPDATE users SET role='user' WHERE id=?",[admin.id]);await api('/booking/imports/mrbs/dry-run',admin,'POST',body,403);assert.equal(admin.token,previousToken);await query("UPDATE users SET role='admin' WHERE id=?",[admin.id]);
  return { nativeHTTPDryRun:true, noHTTPApplyEndpointAdded:true, guardedServiceApply:true, historicalRawPreserved:true, rerunSkipped:1, unknownAreaRejected:true };
 });
 await group('PHP source-option numeric, leading-zero and mixed key normalization through MRBS HTTP sidecar', async () => {
  const cases=[{name:'numeric',input:[{key:'2',label:'Coffee'}],values:['Coffee']},{name:'leading-zero',input:[{key:'02',label:'Coffee'},{key:'+2',label:'Tea'}],values:['02','+2']},{name:'mixed',input:[{key:'zzq',label:'Coffee'},{key:2,label:'Tea'}],values:['Coffee','Tea']}];
  for(const item of cases){const body={source:'source-options-'+randomUUID(),entry_fields:{defaults:[{key:'catering',label:'Catering',required:false,type:'select',source_options:item.input}]},data:{areas:[{id:1,area_name:'Source options'}],rooms:[{id:1,area_id:1,room_name:'Source options room'}],entries:[],repeats:[]}};
   const result=await api('/booking/imports/mrbs/dry-run',admin,'POST',body);assert.deepEqual(result.errors,[]);assert.deepEqual(result.plan.areas[0].policy.customFields[0].options.map(o=>o.value),item.values);
  }return { cases:cases.map(c=>c.name) };
 });
 return database;
}
async function cleanup() {
 if(server)await new Promise(resolve=>server.close(resolve));
 for(const id of roomIds)await query('UPDATE booking_rooms SET restricted=TRUE,active=FALSE WHERE id=?',[id]);
 for(const id of areaIds)await query('UPDATE booking_areas SET restricted=TRUE,active=FALSE WHERE id=?',[id]);
 for(const actor of actors){await query("UPDATE users SET status='inactive' WHERE id=?",[actor.id]);await query('DELETE FROM user_groups WHERE user_id=?',[actor.id]);assert.equal((await query('SELECT status FROM users WHERE id=?',[actor.id]))[0].status,'inactive');assert.equal((await query('SELECT user_id FROM user_groups WHERE user_id=?',[actor.id])).length,0);}
 for(const id of roomIds){const row=(await query('SELECT active,restricted FROM booking_rooms WHERE id=?',[id]))[0];assert.equal(Number(row.active),0);assert.equal(Number(row.restricted),1);}
 for(const id of areaIds){const row=(await query('SELECT active,restricted FROM booking_areas WHERE id=?',[id]))[0];assert.equal(Number(row.active),0);assert.equal(Number(row.restricted),1);}
 const historyRows = Number((await query('SELECT COUNT(*) n FROM booking_reservations WHERE owner_id=?',[owner.id]))[0].n);assert.ok(historyRows>0);
 assert.deepEqual(fingerprint(),beforeHashes);
 return { actorsRetired:actors.length, membershipsRemoved:true, areasDeactivated:areaIds.length, roomsDeactivated:roomIds.length, cleanupReadbackConfirmed:true, historyRows, historyPreserved:true, productHashesUnchanged:true };
}
(async()=>{let database, fatal;try{database=await main();}catch(error){fatal={message:error.message,stack:error.stack};console.error(error);}let cleanupResult;try{cleanupResult=await cleanup();}catch(error){failures.push({name:'cleanup',message:error.message,stack:error.stack});}fs.writeFileSync(path.join(out,'results.json'),JSON.stringify({commit,upstreamCandidate:['ee45a6d','b9ea504'],sourcePin:'87e8b90a77554915cf0386fae1abd343e01969b3',sourceHashes,expectedFixtureHash:createHash('sha256').update(fs.readFileSync(path.join(__dirname,'custom-choice-expected.json'))).digest('hex'),scope:'Actual Express auth+booking routers and current persisted-user middleware, loopback MariaDB; excludes global server middleware/browser',database,observations,failures,fatal,cleanup:cleanupResult,requestCount:requests.length,requests,productHashes:beforeHashes},null,2)+'\n');await pool.end();process.exitCode=fatal||failures.length?1:0;})();
