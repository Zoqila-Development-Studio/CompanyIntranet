// Independent native API acceptance. Global application middleware is excluded;
// the real booking router and persisted-current-user verifyToken remain enabled.
const { test, before, beforeEach, after } = require("node:test"),
  assert = require("node:assert/strict");
const { randomUUID, createHash } = require("node:crypto"),
  { execFileSync } = require("node:child_process"),
  fs = require("node:fs"),
  path = require("node:path");
const root = process.env.CANDIDATE_ROOT,
  commit = process.env.CANDIDATE_COMMIT;
if (!root || !/^[a-f0-9]{40}$/.test(commit || ""))
  throw Error("Exact candidate required");
if (
  process.env.DB_HOST !== "127.0.0.1" ||
  process.env.DB_PORT !== "3317" ||
  process.env.DB_NAME !== "company_intranet_quota_reports_acceptance_test"
)
  throw Error("Dedicated local quota DB required");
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
const tracked = git(
    "ls-files",
    "backend/src",
    "backend/test",
    "backend/package.json",
    "backend/package-lock.json",
  ).split(/\r?\n/),
  hashes = () =>
    Object.fromEntries(
      tracked.map((name) => [
        name,
        createHash("sha256")
          .update(fs.readFileSync(path.join(root, name)))
          .digest("hex"),
      ]),
    );
const beforeHashes = hashes(),
  express = require(path.join(root, "backend/node_modules/express")),
  jwt = require(path.join(root, "backend/node_modules/jsonwebtoken"));
const { query, pool } = require(
    path.join(root, "backend/src/database/connection"),
  ),
  s = require(path.join(root, "backend/src/booking/service"));
const actors = ["admin", "user", "editor"].map((role) => ({
    id: randomUUID(),
    role,
  })),
  [admin, owner, editor] = actors,
  tokens = new Map(
    actors.map((actor) => [
      actor.id,
      jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
    ]),
  ),
  areas = [];
let server, base, originalGlobal, originalCalendar, databaseRuntime;
async function request(route, actor = owner, method = "GET", body) {
  const response = await fetch(base + route, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + tokens.get(actor.id),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, ...(await response.json()) };
}
async function fixture(policy = {}, zone = "Africa/Johannesburg") {
  const area = randomUUID();
  areas.push(area);
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,policy)VALUES(?,?,?,?,?)",
    [
      area,
      "Quota report policy " + area,
      "Local quota acceptance",
      zone,
      JSON.stringify({
        open: "00:00",
        close: "24:00",
        allowMultiDay: true,
        maxDurationMinutes: null,
        minAdvanceMinutes: null,
        maxAdvanceDays: null,
        minCancelMinutes: null,
        maxCancelDays: null,
        ...policy,
      }),
    ],
  );
  return { area, room: await addRoom(area) };
}
async function addRoom(area) {
  const room = randomUUID();
  await query(
    "INSERT INTO booking_rooms(id,area_id,name,equipment,policy)VALUES(?,?,?,?,?)",
    [room, area, "Quota report policy room " + room, "[]", "{}"],
  );
  return room;
}
const input = (
  room,
  start = "2030-03-18T09:00",
  end = "2030-03-18T10:00",
  extra = {},
) => ({
  room_id: room,
  start,
  end,
  title: "PRIVATE QUOTA ACCEPTANCE SECRET",
  notes: "PRIVATE QUOTA NOTES",
  private: true,
  ...extra,
});
const active = (room) =>
  query(
    "SELECT * FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') ORDER BY start_utc_ms,id",
    [room],
  );
async function create(body, actor = owner) {
  const r = await request("/reservations", actor, "POST", body);
  assert.equal(r.status, 200, r.message);
  return r.data;
}
async function detail(id, actor = owner) {
  const r = await request("/reservations/" + id, actor);
  assert.equal(r.status, 200, r.message);
  return r.data;
}
const policy = (area, value) =>
  query(
    "UPDATE booking_areas SET policy=JSON_MERGE_PATCH(policy,?) WHERE id=?",
    [JSON.stringify(value), area],
  );
async function globalPolicy(value) {
  const r = await request("/global-policy", admin, "PUT", value);
  assert.equal(r.status, 200, r.message);
}
async function weekStart(value) {
  const first = (await request("/calendar/configuration", admin)).data;
  const { revision, ...options } = first;
  const result = await request("/calendar/configuration", admin, "PUT", {
    revision,
    options: { ...options, weekStartsOn: value },
  });
  assert.equal(result.status, 200, result.message);
}
function quotaError(r) {
  assert.equal(r.status, 409, r.message);
  assert.match(r.message, /quota exceeded/);
  assert.ok(!JSON.stringify(r).includes("PRIVATE QUOTA"));
}
before(async () => {
  databaseRuntime = (
    await query("SELECT VERSION() version,@@port port,DATABASE() databaseName")
  )[0];
  assert.equal(databaseRuntime.port, 3317);
  assert.equal(
    databaseRuntime.databaseName,
    "company_intranet_quota_reports_acceptance_test",
  );
  originalGlobal = (
    await query("SELECT policy FROM booking_global_policy WHERE id=1")
  )[0].policy;
  originalCalendar = (
    await query("SELECT payload FROM booking_calendar_settings WHERE id=1")
  )[0].payload;
  for (const actor of actors)
    await query(
      "INSERT INTO users(id,email,name,password,role,status)VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        "Quota report policy actor",
        "local-test-only",
        actor.role,
      ],
    );
  const app = express();
  app.use(express.json());
  app.use(
    "/booking",
    require(path.join(root, "backend/src/booking/routes")).router,
  );
  app.use((e, req, res, next) =>
    res
      .status(e.status || 500)
      .json({ message: e.message, conflicts: e.conflicts, issues: e.issues }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/booking";
});
beforeEach(async () => {
  for (const area of areas)
    await query("UPDATE booking_areas SET active=FALSE WHERE id=?", [area]);
  await query("UPDATE booking_global_policy SET policy='{}' WHERE id=1");
  await query("UPDATE booking_calendar_settings SET payload=? WHERE id=1", [
    JSON.stringify({
      ...s.json(originalCalendar),
      weekStartsOn: 0,
      forceResolution: false,
    }),
  ]);
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  try {
    for (const [table, column, value] of [
      ["booking_global_policy", "policy", originalGlobal],
      ["booking_calendar_settings", "payload", originalCalendar],
    ])
      if (value !== undefined)
        await query(`UPDATE ${table} SET ${column}=? WHERE id=1`, [
          typeof value === "string" ? value : JSON.stringify(value),
        ]);
    for (const area of areas)
      await query("UPDATE booking_areas SET restricted=TRUE WHERE id=?", [
        area,
      ]);
    for (const actor of actors)
      await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
    for (const [table, column, value] of [
      ["booking_global_policy", "policy", originalGlobal],
      ["booking_calendar_settings", "payload", originalCalendar],
    ])
      assert.deepEqual(
        s.json(
          (await query(`SELECT ${column} AS value FROM ${table} WHERE id=1`))[0]
            .value,
        ),
        s.json(value),
      );
    for (const area of areas)
      assert.equal(
        Number(
          (
            await query("SELECT restricted FROM booking_areas WHERE id=?", [
              area,
            ])
          )[0].restricted,
        ),
        1,
      );
    for (const actor of actors)
      assert.equal(
        (await query("SELECT status FROM users WHERE id=?", [actor.id]))[0]
          .status,
        "inactive",
      );
    assert.equal(git("rev-parse", "HEAD"), commit);
    const afterHashes = hashes();
    assert.deepEqual(afterHashes, beforeHashes);
    if (process.env.QUOTA_ACCEPTANCE_OUTPUT)
      fs.writeFileSync(
        process.env.QUOTA_ACCEPTANCE_OUTPUT,
        JSON.stringify(
          {
            commit,
            beforeHashes,
            afterHashes,
            databaseRuntime,
            scriptSha256: createHash("sha256")
              .update(fs.readFileSync(__filename))
              .digest("hex"),
            cleanup: {
              originalPoliciesRestored: true,
              restrictedAreas: areas.length,
              deactivatedActors: actors.length,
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

async function grant(room, actor, permission, subjectType = "user") {
  const id = randomUUID();
  await query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'room',?,?,?,?)",
    [id, room, subjectType, actor.id, permission],
  );
  return id;
}

test("explicit manager bypasses area/global zero quotas, but editor does not; revocation is immediate and overlap stays forbidden", async () => {
  const { room } = await fixture({ quotas: { day: { count: 0, minutes: 0 } } });
  await globalPolicy({ quotas: { day: { count: 0, minutes: 0 } } });
  quotaError(await request("/reservations", editor, "POST", input(room)));
  assert.equal((await active(room)).length, 0);
  const permission = await grant(room, editor, "manage");
  const created = await create(input(room), editor);
  assert.equal(created.ids.length, 1);
  assert.equal((await active(room)).length, 1);
  const overlap = await request("/reservations", editor, "POST", input(room));
  assert.equal(overlap.status, 409);
  assert.match(overlap.message, /Conflicting dates/);
  await query("DELETE FROM booking_grants WHERE id=?", [permission]);
  quotaError(
    await request(
      "/reservations",
      editor,
      "POST",
      input(room, "2030-03-18T10:00", "2030-03-18T11:00"),
    ),
  );
  assert.equal((await active(room)).length, 1);
  const adminCreated = await create(
    input(room, "2030-03-18T11:00", "2030-03-18T12:00"),
    admin,
  );
  assert.equal(adminCreated.ids.length, 1);
});

test("approval-only permission does not bypass quotas; lowering quota does not charge a reserved pending slot twice on approval", async () => {
  const { area, room } = await fixture({
    approvals: true,
    quotas: { day: { count: 1, minutes: 60 } },
  });
  const created = await create(input(room));
  let first = await detail(created.ids[0]);
  assert.equal(first.status, "pending");
  quotaError(
    await request(
      "/reservations",
      owner,
      "POST",
      input(room, "2030-03-18T10:00", "2030-03-18T11:00"),
    ),
  );
  assert.equal(
    (
      await request("/reservations/" + first.id + "/approve", editor, "POST", {
        revision: first.revision,
      })
    ).status,
    403,
  );
  await grant(room, editor, "approve");
  await policy(area, { quotas: { day: { count: 0, minutes: 0 } } });
  quotaError(
    await request(
      "/reservations",
      editor,
      "POST",
      input(room, "2030-03-18T10:00", "2030-03-18T11:00"),
    ),
  );
  const approved = await request(
    "/reservations/" + first.id + "/approve",
    editor,
    "POST",
    { revision: first.revision },
  );
  assert.equal(approved.status, 200, approved.message);
  first = await detail(first.id);
  assert.equal(first.status, "approved");
  assert.equal((await active(room)).length, 1);
  assert.equal(
    (
      await request("/reservations/" + first.id + "/cancel", owner, "POST", {
        revision: first.revision,
      })
    ).status,
    200,
  );
  await policy(area, { quotas: { day: { count: 1, minutes: 60 } } });
  assert.equal(
    (await create(input(room, "2030-03-18T10:00", "2030-03-18T11:00"))).ids
      .length,
    1,
  );
});

const calendar = (uid) =>
  "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Quota Acceptance//EN\r\nBEGIN:VEVENT\r\nUID:" +
  uid +
  "\r\nSEQUENCE:0\r\nDTSTART;TZID=Africa/Johannesburg:20300318T090000\r\nDTEND;TZID=Africa/Johannesburg:20300318T100000\r\nRRULE:FREQ=DAILY;COUNT=3\r\nSUMMARY:PRIVATE QUOTA ACCEPTANCE SECRET\r\nDESCRIPTION:PRIVATE QUOTA NOTES\r\nCLASS:PRIVATE\r\nORGANIZER:mailto:quota-owner@example.invalid\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n";

test("manager calendar import bypass is explicit, dry run is read-only, imported recurrence charges mapped stable owner and current group removal denies more imports", async () => {
  const { area, room } = await fixture({
    quotas: { month: { count: 0, minutes: 0 } },
  });
  await globalPolicy({ quotas: { month: { count: 0, minutes: 0 } } });
  const body = {
    room_id: room,
    calendar: calendar(randomUUID()),
    owners: { "quota-owner@example.invalid": owner.id },
  };
  assert.equal(
    (await request("/imports/ical/dry-run", editor, "POST", body)).status,
    403,
  );
  assert.equal(
    (await request("/imports/ical/apply", editor, "POST", body)).status,
    403,
  );
  const group = { id: randomUUID() };
  await query("INSERT INTO `groups`(id,name)VALUES(?,?)", [
    group.id,
    "Quota policy managers " + group.id,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id)VALUES(?,?)", [
    editor.id,
    group.id,
  ]);
  await grant(room, group, "manage", "group");
  const preview = await request("/imports/ical/dry-run", editor, "POST", body);
  assert.equal(preview.status, 200, preview.message);
  assert.equal(preview.data.counts.occurrences, 3);
  assert.equal((await active(room)).length, 0);
  const imported = await request("/imports/ical/apply", editor, "POST", body);
  assert.equal(imported.status, 200, imported.message);
  let rows = await active(room);
  assert.equal(rows.length, 3);
  assert.ok(
    rows.every(
      (row) =>
        row.owner_id === owner.id && row.private && row.status === "approved",
    ),
  );
  assert.equal(new Set(rows.map((row) => row.series_id)).size, 1);
  assert.ok(rows[0].series_id);
  const rerun = await request("/imports/ical/apply", editor, "POST", body);
  assert.equal(rerun.status, 200, rerun.message);
  assert.equal(rerun.data.counts.skipped, 1);
  assert.equal((await active(room)).length, 3);
  await policy(area, { quotas: { month: { count: 3, minutes: 180 } } });
  await globalPolicy({ quotas: { month: { count: 3, minutes: 180 } } });
  quotaError(
    await request(
      "/reservations",
      owner,
      "POST",
      input(room, "2030-03-21T09:00", "2030-03-21T10:00"),
    ),
  );
  const params = new URLSearchParams({
    area,
    start_date: "2030-03-18",
    end_date: "2030-03-22",
    columns: "title,notes,owner_email,local_start,local_end",
  });
  const privileged = await request("/reports?" + params, editor);
  assert.equal(privileged.status, 200, privileged.message);
  assert.match(
    JSON.stringify(privileged.data),
    /PRIVATE QUOTA ACCEPTANCE SECRET/,
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    editor.id,
    group.id,
  ]);
  const redacted = await request("/reports?" + params, editor);
  assert.equal(redacted.status, 200, redacted.message);
  assert.ok(!JSON.stringify(redacted.data).includes("PRIVATE QUOTA"));
  assert.match(JSON.stringify(redacted.data), /Busy/);
  assert.equal(
    (
      await request("/imports/ical/apply", editor, "POST", {
        ...body,
        calendar: calendar(randomUUID()),
      })
    ).status,
    403,
  );
  assert.equal((await active(room)).length, 3);
});

test("MRBS migration is admin-only, dry-run never writes, isolated opt-in apply preserves source IDs and migrated owner usage consumes quotas", async () => {
  const source = "quota-acceptance-" + randomUUID();
  const body = {
    source,
    owners: { "mapped-owner": owner.id },
    data: {
      areas: [
        {
          id: 1,
          area_name: "Quota migration " + source,
          timezone: "Africa/Johannesburg",
          max_per_month_enabled: 1,
          max_per_month: 0,
          min_create_ahead_enabled: 0,
          max_create_ahead_enabled: 0,
          max_duration_enabled: 0,
          min_delete_ahead_enabled: 0,
          max_delete_ahead_enabled: 0,
        },
      ],
      rooms: [
        { id: 1, area_id: 1, room_name: "Quota migration room", capacity: 4 },
      ],
      repeats: [],
      entries: [
        {
          id: 1,
          room_id: 1,
          create_by: "mapped-owner",
          name: "Migration quota history",
          type: "I",
          start_time: Date.parse("2030-03-18T07:00Z") / 1000,
          end_time: Date.parse("2030-03-18T08:00Z") / 1000,
        },
      ],
    },
  };
  const importer = require(path.join(root, "backend/src/booking/importer"));
  assert.equal(
    (await request("/imports/mrbs/dry-run", editor, "POST", body)).status,
    403,
  );
  const dry = await request("/imports/mrbs/dry-run", admin, "POST", body);
  assert.equal(dry.status, 200, dry.message);
  assert.deepEqual(dry.data.errors, []);
  assert.deepEqual(dry.data.unmatched, []);
  assert.equal(
    (
      await query("SELECT id FROM booking_reservations WHERE source_id=?", [
        source + ":entry:1",
      ])
    ).length,
    0,
  );
  const oldEnable = process.env.BOOKING_IMPORT_APPLY_ENABLED,
    oldEnv = process.env.NODE_ENV;
  try {
    process.env.BOOKING_IMPORT_APPLY_ENABLED = "false";
    await assert.rejects(
      importer.importExport(admin, body, true),
      (error) => error.status === 403,
    );
    process.env.BOOKING_IMPORT_APPLY_ENABLED = "true";
    process.env.NODE_ENV = "production";
    await assert.rejects(
      importer.importExport(admin, body, true),
      (error) => error.status === 403,
    );
    process.env.NODE_ENV = "test";
    await assert.rejects(
      importer.importExport(editor, body, true),
      (error) => error.status === 403,
    );
    const applied = await importer.importExport(admin, body, true);
    assert.equal(applied.applied, true);
    const area = applied.plan.areas[0].id,
      room = applied.plan.rooms[0].id;
    areas.push(area);
    const rows = await active(room);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].owner_id, owner.id);
    assert.equal(rows[0].source_id, source + ":entry:1");
    assert.deepEqual(
      s.json(
        (await query("SELECT policy FROM booking_areas WHERE id=?", [area]))[0]
          .policy,
      ).quotas.month,
      { count: 0 },
    );
    const rerun = await importer.importExport(admin, body, true);
    assert.equal(rerun.counts.skipped, 1);
    assert.equal((await active(room)).length, 1);
    quotaError(
      await request(
        "/reservations",
        owner,
        "POST",
        input(room, "2030-03-19T09:00", "2030-03-19T10:00", { type: "I" }),
      ),
    );
  } finally {
    if (oldEnable === undefined)
      delete process.env.BOOKING_IMPORT_APPLY_ENABLED;
    else process.env.BOOKING_IMPORT_APPLY_ENABLED = oldEnable;
    if (oldEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = oldEnv;
  }
});
