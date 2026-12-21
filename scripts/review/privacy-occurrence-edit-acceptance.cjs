// Independent ordinary-occurrence privacy edit extension; frozen19 packet unchanged.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const root = process.env.CANDIDATE_ROOT;
const commit = process.env.CANDIDATE_COMMIT;
if (!root || !/^[a-f0-9]{40}$/.test(commit || ""))
  throw Error("Exact candidate required");
if (
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317" ||
  process.env.DB_NAME !== "company_intranet_privacy_fix_acceptance_test"
)
  throw Error("Dedicated owned local database required");
const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
assert.equal(git("rev-parse", "HEAD"), commit);
assert.equal(
  git(
    "diff",
    "--name-only",
    "HEAD",
    "--",
    "backend/src",
    "backend/test",
    "backend/package.json",
  ),
  "",
);
const names = git(
  "ls-files",
  "backend/src",
  "backend/test",
  "backend/package.json",
  "backend/package-lock.json",
).split(/\r?\n/);
const hash = (file) =>
  createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const fingerprints = () =>
  Object.fromEntries(names.map((name) => [name, hash(path.join(root, name))]));
const beforeHashes = fingerprints();
const sourceRoot = path.join(root, "..", "mrbs");
const sourcePin = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: sourceRoot,
  encoding: "utf8",
}).trim();
assert.equal(sourcePin, "87e8b90a77554915cf0386fae1abd343e01969b3");
const sourceNames = [
  "web/areadefaults.inc.php",
  "web/import.php",
  "web/mrbs_sql.inc",
  "web/edit_entry_handler.php",
  "web/edit_entry.php",
  "web/functions.inc",
  "web/search.php",
  "web/view_entry.php",
  "web/lib/MRBS/ICalendar/Event.php",
];
const sourceHashes = () =>
  Object.fromEntries(
    sourceNames.map((name) => [name, hash(path.join(sourceRoot, name))]),
  );
const sourceBefore = sourceHashes();
const express = require(path.join(root, "backend/node_modules/express"));
const jwt = require(path.join(root, "backend/node_modules/jsonwebtoken"));
const ExcelJS = require(path.join(root, "backend/node_modules/exceljs"));
const PDFDocument = require(path.join(root, "backend/node_modules/pdfkit"));
const { DateTime } = require(path.join(root, "backend/node_modules/luxon"));
const { query, pool } = require(
  path.join(root, "backend/src/database/connection"),
);
const s = require(path.join(root, "backend/src/booking/service"));
const actors = ["admin", "user", "user", "editor", "user", "user"].map(
  (role, index) => ({ id: randomUUID(), role, name: "Privacy actor " + index }),
);
const [admin, owner, viewer, editor, detail, manager] = actors;
const tokens = new Map(
  actors.map((actor) => [
    actor.id,
    jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
  ]),
);
const areas = [],
  observations = [],
  truthTable = [];
const day = DateTime.now()
  .setZone("Africa/Johannesburg")
  .plus({ days: 14 })
  .toISODate();
const endDay = DateTime.fromISO(day).plus({ days: 1 }).toISODate();
let server, base, originalGlobal, databaseRuntime;
async function request(route, actor = viewer, method = "GET", body) {
  return fetch(base + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(actor ? { Authorization: "Bearer " + tokens.get(actor.id) } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function json(
  route,
  actor = viewer,
  method = "GET",
  body,
  expected = 200,
) {
  const r = await request(route, actor, method, body),
    value = await r.json();
  assert.equal(r.status, expected, value.message || JSON.stringify(value));
  return value.data;
}
async function grant(f, actor, permission, scope = "room", subject = "user") {
  const id = randomUUID();
  await query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission)VALUES(?,?,?,?,?,?)",
    [
      id,
      scope,
      scope === "area" ? f.area : f.room,
      subject,
      actor.id,
      permission,
    ],
  );
  return id;
}
async function fixture(policy = {}, options = {}) {
  const area = randomUUID(),
    room = randomUUID();
  areas.push(area);
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,restricted,policy)VALUES(?,?,?,?,?,?)",
    [
      area,
      "Privacy area " + area,
      "Local acceptance",
      "Africa/Johannesburg",
      !!options.areaRestricted,
      JSON.stringify({
        open: "00:00",
        close: "24:00",
        minAdvanceMinutes: null,
        maxAdvanceDays: null,
        minCancelMinutes: null,
        maxCancelDays: null,
        maxDurationMinutes: null,
        privateEnabled: true,
        customFields: [
          { key: "public_text", label: "Visible custom text", required: false },
          {
            key: "hidden_text",
            label: "Hidden custom text",
            required: false,
            hidden: true,
          },
        ],
        ...policy,
      }),
    ],
  );
  await query(
    "INSERT INTO booking_rooms(id,area_id,name,equipment,restricted,policy)VALUES(?,?,?,?,?,?)",
    [room, area, "Privacy room " + room, "[]", !!options.roomRestricted, "{}"],
  );
  return {
    area,
    room,
    title: "PVS_SECRET_TITLE_" + area,
    notes: "PVS_SECRET_NOTES_" + area,
  };
}
const input = (f, extra = {}) => ({
  room_id: f.room,
  start: day + "T09:00",
  end: day + "T10:00",
  title: f.title,
  notes: f.notes,
  private: true,
  fields: {
    public_text: "PVS_VISIBLE_CUSTOM_VALUE",
    hidden_text: "PVS_HIDDEN_CUSTOM_VALUE",
  },
  ...extra,
});
async function create(f, actor = owner, extra = {}) {
  return (await json("/reservations", actor, "POST", input(f, extra))).ids[0];
}
const params = (f, extra = {}) =>
  new URLSearchParams({
    area: f.area,
    room: f.room,
    start_date: day,
    end_date: endDay,
    ...extra,
  });
const list = (f, actor, extra) =>
  json("/reservations?" + params(f, extra), actor);
const columns =
  "title,notes,type,owner_email,fields.public_text,fields.hidden_text,local_start,local_end";
const report = (f, actor, extra) =>
  json("/reports?" + params(f, { columns, ...extra }), actor);
function noSecrets(value, f) {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  for (const secret of [
    f.title,
    f.notes,
    owner.id,
    owner.id + "@example.invalid",
    "PVS_VISIBLE_CUSTOM_VALUE",
    "PVS_HIDDEN_CUSTOM_VALUE",
  ])
    assert.ok(!text.includes(secret), "Private detail leaked: " + secret);
}
before(async () => {
  databaseRuntime = (
    await query("SELECT VERSION() version,@@port port,DATABASE() databaseName")
  )[0];
  assert.equal(databaseRuntime.port, 3317);
  assert.equal(databaseRuntime.databaseName, process.env.DB_NAME);
  originalGlobal = (
    await query("SELECT policy FROM booking_global_policy WHERE id=1")
  )[0].policy;
  for (const actor of actors)
    await query(
      "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        actor.name,
        "synthetic-local-only",
        actor.role,
      ],
    );
  const app = express();
  app.use(express.json());
  app.use(
    "/api/booking",
    require(path.join(root, "backend/src/booking/routes")).router,
  );
  app.use((error, req, res, next) =>
    res
      .status(error.status || 500)
      .json({ success: false, message: error.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    if (originalGlobal !== undefined)
      await query("UPDATE booking_global_policy SET policy=? WHERE id=1", [
        typeof originalGlobal === "string"
          ? originalGlobal
          : JSON.stringify(originalGlobal),
      ]);
    for (const area of areas)
      await query(
        "UPDATE booking_areas SET active=FALSE,restricted=TRUE WHERE id=?",
        [area],
      );
    for (const actor of actors) {
      await query("UPDATE users SET status='inactive',role=? WHERE id=?", [
        actor.role,
        actor.id,
      ]);
      await query(
        "UPDATE booking_calendar_tokens SET revoked=TRUE WHERE owner_id=?",
        [actor.id],
      );
      await query("DELETE FROM user_groups WHERE user_id=?", [actor.id]);
      await query("DELETE FROM booking_grants WHERE subject_type='user' AND subject_id=?", [actor.id]);
      assert.equal(
        (await query("SELECT status FROM users WHERE id=?", [actor.id]))[0]
          .status,
        "inactive",
      );
    }
    assert.deepEqual(
      s.json(
        (await query("SELECT policy FROM booking_global_policy WHERE id=1"))[0]
          .policy,
      ),
      s.json(originalGlobal),
    );
    for (const area of areas) {
      const row = (
        await query("SELECT active,restricted FROM booking_areas WHERE id=?", [
          area,
        ])
      )[0];
      assert.equal(Number(row.active), 0);
      assert.equal(Number(row.restricted), 1);
    }
    assert.equal(git("rev-parse", "HEAD"), commit);
    const afterHashes = fingerprints();
    assert.deepEqual(afterHashes, beforeHashes);
    assert.deepEqual(sourceHashes(), sourceBefore);
    if (process.env.PRIVACY_ACCEPTANCE_OUTPUT)
      fs.writeFileSync(
        process.env.PRIVACY_ACCEPTANCE_OUTPUT,
        JSON.stringify(
          {
            commit,
            node: process.version,
            databaseRuntime,
            beforeHashes,
            afterHashes,
            sourcePin,
            sourceHashes: sourceBefore,
            scriptSha256: hash(__filename),
            day,
            observations,
            truthTable,
            cleanup: {
              originalGlobalRestored: true,
              inactiveRestrictedAreas: areas.length,
              deactivatedActors: actors.length,
              subscriptionsRevoked: true,
              groupMembershipsRemoved: true,
              historyRetained: true,
              productionRequests: 0,
            },
          },
          null,
          2,
        ),
      );
  } finally {
    await pool.end();
  }
});

async function areaPolicy(f, changes) {
  const row = (
    await query("SELECT name,policy FROM booking_areas WHERE id=?", [f.area])
  )[0];
  const policy = { ...s.json(row.policy), ...changes };
  const future = await json("/areas/" + f.area + "/future", admin);
  await json("/areas/" + f.area, admin, "PUT", {
    name: row.name,
    policy,
    ack_future: future.map((entry) => entry.id),
  });
  return policy;
}


const raw = async id => (await query("SELECT * FROM booking_reservations WHERE id=?", [id]))[0];
const cases = [
  {name:'owner enabled mandatory-public', actor:owner, enabled:true, mandatory:true, fallback:false, submitted:true, expected:false},
  {name:'owner enabled mandatory-private', actor:owner, enabled:true, mandatory:true, fallback:true, submitted:false, expected:true},
  ...[owner,manager].flatMap(actor => [
    {name:(actor===owner?'owner':'manager')+' disabled optional', actor, enabled:false, mandatory:false, fallback:true, submitted:true, expected:false},
    ...[false,true].map(fallback=>({name:(actor===owner?'owner':'manager')+' disabled mandatory '+fallback,actor,enabled:false,mandatory:true,fallback,submitted:!fallback,expected:fallback}))
  ]),
  ...[false,true].map(submitted=>({name:'explicit manager enabled choice '+submitted,actor:manager,enabled:true,mandatory:true,fallback:!submitted,submitted,expected:submitted}))
];
for (const c of cases) test('ordinary occurrence PUT: '+c.name, async()=>{
  const f=await fixture({privateEnabled:true,privateMandatory:false,privateDefault:false});
  const id=await create(f,owner,{private:!c.expected});
  const neighborId=await create(f,owner,{title:'Untouched conflicting neighbor',start:day+'T11:00',end:day+'T12:00',private:true});
  const neighbor=await raw(neighborId), initial=await raw(id);
  if(c.actor===manager) await grant(f,manager,'manage');
  await areaPolicy(f,{privateEnabled:c.enabled,privateMandatory:c.mandatory,privateDefault:c.fallback});
  const current=await json('/reservations/'+id,c.actor);
  assert.equal(current.revision,initial.revision);
  const response=await json('/reservations/'+id,c.actor,'PUT',{...input(f,{private:c.submitted,title:'Ordinary updated '+c.name}),scope:'occurrence',revision:current.revision});
  const nextId=response.ids[0], updated=await raw(nextId), historical=await raw(id);
  assert.notEqual(nextId,id); assert.equal(historical.status,'cancelled'); assert.equal(historical.revision,initial.revision+1);
  assert.equal(!!updated.private,c.expected,c.name);
  assert.equal(updated.revision,1);
  const refreshed=await json('/reservations/'+nextId,c.actor); assert.equal(refreshed.revision,updated.revision); assert.equal(refreshed.stored_private,c.expected);
  assert.equal(updated.owner_id,owner.id);
  assert.equal(String(updated.start_utc_ms),String(initial.start_utc_ms));
  assert.equal(String(updated.end_utc_ms),String(initial.end_utc_ms));
  assert.deepEqual(await raw(neighborId),neighbor);
  const denied=await request('/reservations/'+nextId,c.actor,'PUT',{...input(f,{private:!c.expected,start:day+'T11:30',end:day+'T12:30'}),scope:'occurrence',revision:updated.revision});
  assert.equal(denied.status,409,await denied.text());
  assert.deepEqual(await raw(nextId),updated); assert.deepEqual(await raw(id),historical);
  assert.deepEqual(await raw(neighborId),neighbor);
  observations.push({case:c.name,storedPrivacy:!!updated.private,historicalRevisionBefore:initial.revision,historicalRevisionAfter:historical.revision,newRevision:updated.revision,newIdReturned:true,ownerUnchanged:true,conflictingEditAtomic:true,neighborUnchanged:true});
});
test('ordinary occurrence PUT re-resolves explicit manager grant for the same JWT',async()=>{
  const f=await fixture({privateEnabled:true,privateMandatory:true,privateDefault:true});
  const id=await create(f,owner,{private:true}), neighborId=await create(f,owner,{start:day+'T11:00',end:day+'T12:00'});
  const permission=await grant(f,manager,'manage'), tokenBefore=tokens.get(manager.id), neighbor=await raw(neighborId);
  let selected=await json('/reservations/'+id,manager);
  const response=await json('/reservations/'+id,manager,'PUT',{...input(f,{private:false}),scope:'occurrence',revision:selected.revision});
  const nextId=response.ids[0], updated=await raw(nextId), historical=await raw(id); assert.equal(!!updated.private,false); assert.equal(historical.status,'cancelled');
  await query('DELETE FROM booking_grants WHERE id=?',[permission]);
  const denied=await request('/reservations/'+nextId,manager,'PUT',{...input(f,{private:true}),scope:'occurrence',revision:updated.revision});
  assert.equal(denied.status,403,await denied.text());
  assert.equal(tokens.get(manager.id),tokenBefore);
  assert.deepEqual(await raw(nextId),updated); assert.deepEqual(await raw(id),historical); assert.deepEqual(await raw(neighborId),neighbor);
  observations.push({case:'same-JWT manager grant removal',deniedStatus:403,tokenUnchanged:true,reservationUnchanged:true,neighborUnchanged:true});
});
