const { test, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["127.0.0.1", "localhost"].includes(process.env.DB_HOST)
)
  throw Error("Use an isolated loopback test database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const actors = ["admin", "user", "editor"].map((role) => ({
  id: randomUUID(),
  role,
}));
const [admin, user, editor] = actors,
  owned = [];
let base, server, savedGlobal, savedCalendar;
// Retain the same token while membership changes to prove current server lookup.
const tokens = new Map(
  actors.map((actor) => [
    actor.id,
    jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
  ]),
);
async function request(path, actor = user, method = "GET", body) {
  const response = await fetch(base + path, {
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
  const area = randomUUID(),
    room = randomUUID();
  owned.push({ area, room });
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,policy) VALUES(?,?,?,?,?)",
    [
      area,
      "Quota " + area,
      "Local quota review",
      zone,
      JSON.stringify({
        open: "00:00",
        close: "24:00",
        maxDurationMinutes: null,
        minAdvanceMinutes: null,
        maxAdvanceDays: null,
        minCancelMinutes: null,
        maxCancelDays: null,
        allowMultiDay: true,
        ...policy,
      }),
    ],
  );
  await query(
    "INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)",
    [room, area, "Quota room " + room, "[]", "{}"],
  );
  return { area, room };
}
const input = (
  room,
  start = "2030-03-18T09:00",
  end = "2030-03-18T10:00",
  extra = {},
) => ({
  room_id: room,
  title: "Quota private title",
  private: true,
  start,
  end,
  ...extra,
});
const policy = (area, value) =>
  query(
    "UPDATE booking_areas SET policy=JSON_MERGE_PATCH(policy,?) WHERE id=?",
    [JSON.stringify(value), area],
  );
const globalPolicy = async (value) => {
  const result = await request("/global-policy", admin, "PUT", value);
  assert.equal(result.status, 200, result.message);
};
const count = (room) =>
  query(
    "SELECT id FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending')",
    [room],
  ).then((rows) => rows.length);
async function create(body, actor = user) {
  const result = await request("/reservations", actor, "POST", body);
  assert.equal(result.status, 200, result.message);
  return result.data.ids;
}
const quotaError = (result) => {
  assert.equal(result.status, 409, result.message);
  assert.match(result.message, /quota exceeded/);
  assert.ok(!JSON.stringify(result).includes("Quota private title"));
};
before(async () => {
  savedGlobal = (
    await query("SELECT policy FROM booking_global_policy WHERE id=1")
  )[0].policy;
  savedCalendar = (
    await query("SELECT payload FROM booking_calendar_settings WHERE id=1")
  )[0].payload;
  for (const actor of actors)
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        "Quota review",
        "local-test-only",
        actor.role,
      ],
    );
  const app = express();
  app.use(express.json());
  app.use("/booking", require("../src/booking/routes").router);
  app.use((error, req, res, next) =>
    res
      .status(error.status || 500)
      .json({ success: false, message: error.message }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/booking";
});
beforeEach(async () => {
  for (const { area } of owned)
    await query("UPDATE booking_areas SET active=FALSE WHERE id=?", [area]);
  await query("UPDATE booking_global_policy SET policy='{}' WHERE id=1");
  await query("UPDATE booking_calendar_settings SET payload=? WHERE id=1", [
    JSON.stringify({
      ...s.json(savedCalendar),
      forceResolution: false,
      weekStartsOn: 0,
    }),
  ]);
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  for (const [table, field, value] of [
    ["booking_global_policy", "policy", savedGlobal],
    ["booking_calendar_settings", "payload", savedCalendar],
  ])
    if (value !== undefined)
      await query(`UPDATE ${table} SET ${field}=? WHERE id=1`, [
        typeof value === "string" ? value : JSON.stringify(value),
      ]);
  for (const { area } of owned)
    await query("UPDATE booking_areas SET restricted=TRUE WHERE id=?", [area]);
  for (const actor of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  await pool.end();
});

test("enabled zero and whole-second quota settings persist; invalid precision is rejected and editors cannot configure global quotas", async () => {
  await globalPolicy({
    quotas: { day: { count: 0, minutes: 0 }, week: { minutes: 1 / 60 } },
    quotaCountExemptTypes: [],
    quotaDurationExemptTypes: ["External"],
  });
  const actual = (await request("/global-policy", admin)).data;
  assert.equal(actual.quotas.day.count, 0);
  assert.equal(actual.quotas.week.minutes, 1 / 60);
  assert.deepEqual(actual.quotaDurationExemptTypes, ["External"]);
  assert.equal(
    (await request("/global-policy", editor, "PUT", {})).status,
    403,
  );
  for (const value of [-1, 0.001, Infinity])
    assert.equal(
      s.policySchema.safeParse({ quotas: { day: { minutes: value } } }).success,
      false,
    );
  const { room } = await fixture();
  quotaError(await request("/preview", user, "POST", input(room)));
  assert.equal(await count(room), 0);
  const { areaPolicy } = require("../src/booking/importer");
  const imported = areaPolicy(
    {
      max_per_day_enabled: 1,
      max_per_day: 0,
      max_secs_per_day_enabled: 1,
      max_secs_per_day: 1,
    },
    ["Internal"],
    [],
  );
  assert.deepEqual(imported.quotas.day, { count: 0, minutes: 1 / 60 });
});
test("overnight reservations consume each overlapped day's count and adjacent midnight is excluded", async () => {
  const { area, room } = await fixture();
  await create(input(room, "2030-03-18T23:00", "2030-03-19T01:00"));
  await policy(area, { quotas: { day: { count: 1 } } });
  quotaError(
    await request(
      "/reservations",
      user,
      "POST",
      input(room, "2030-03-19T02:00", "2030-03-19T03:00"),
    ),
  );
  await create(input(room, "2030-03-20T00:00", "2030-03-20T01:00"));
  assert.equal(await count(room), 2);
});
test("cross-day/month/year duration is clipped; exact-second equality passes and one second over rejects atomically", async () => {
  for (const interval of ["day", "month", "year"]) {
    const { area, room } = await fixture({
      quotas: { [interval]: { minutes: 60 } },
    });
    await create(input(room, "2030-12-31T23:00", "2031-01-01T01:00"));
    quotaError(
      await request(
        "/reservations",
        user,
        "POST",
        input(room, "2031-01-01T02:00", "2031-01-01T02:00:01"),
      ),
    );
    assert.equal(await count(room), 1);
    await policy(area, { quotas: { [interval]: { minutes: 60 + 1 / 60 } } });
    await create(input(room, "2031-01-01T02:00", "2031-01-01T02:00:01"));
  }
});
test("configured Sunday versus Monday week boundaries change real quota decisions", async () => {
  const { area, room } = await fixture();
  await create(input(room, "2030-01-07T09:00", "2030-01-07T10:00"));
  await policy(area, { quotas: { week: { count: 1 } } });
  await query(
    "UPDATE booking_calendar_settings SET payload=JSON_SET(payload,'$.weekStartsOn',1) WHERE id=1",
  );
  quotaError(
    await request(
      "/preview",
      user,
      "POST",
      input(room, "2030-01-13T09:00", "2030-01-13T10:00"),
    ),
  );
  await query(
    "UPDATE booking_calendar_settings SET payload=JSON_SET(payload,'$.weekStartsOn',0) WHERE id=1",
  );
  await create(input(room, "2030-01-13T09:00", "2030-01-13T10:00"));
});
test("recurring quota failure rolls back every occurrence; edit exclusions do not double count original records", async () => {
  const { room } = await fixture({ quotas: { month: { count: 2 } } });
  quotaError(
    await request(
      "/reservations",
      user,
      "POST",
      input(room, undefined, undefined, {
        recurrence: { frequency: "daily", count: 3 },
      }),
    ),
  );
  assert.equal(await count(room), 0);
  const ids = await create(
    input(room, undefined, undefined, {
      recurrence: { frequency: "daily", count: 2 },
    }),
  );
  const saved = (await request("/reservations/" + ids[0])).data;
  const updated = await request(
    "/reservations/" + ids[0],
    user,
    "PUT",
    input(room, undefined, undefined, {
      title: "Revised",
      revision: saved.revision,
    }),
  );
  assert.equal(updated.status, 200, updated.message);
  assert.equal(await count(room), 2);
});
test("preserving series dates cannot bypass area or global quotas by changing an exempt type; previews and writes are atomic", async () => {
  for (const global of [false, true]) {
    const limits = {
      quotas: { future: { count: 0, minutes: 0 } },
      quotaCountExemptTypes: ["External"],
      quotaDurationExemptTypes: ["External"],
    };
    const { room } = await fixture(global ? {} : limits);
    if (global) await globalPolicy(limits);
    const ids = await create(
      input(room, undefined, undefined, {
        type: "External",
        recurrence: { frequency: "daily", count: 2 },
      }),
    );
    const saved = (await request("/reservations/" + ids[0])).data;
    const body = input(room, saved.start, saved.end, {
      type: "Internal",
      revision: saved.revision,
      series_revision: saved.series_revision,
      scope: "series",
      preserve_schedule: true,
    });
    const before = await query(
      "SELECT id,type,revision,start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? ORDER BY id",
      [room],
    );
    quotaError(await request("/preview?id=" + ids[0], user, "POST", body));
    quotaError(await request("/reservations/" + ids[0], user, "PUT", body));
    const after = await query(
      "SELECT id,type,revision,start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? ORDER BY id",
      [room],
    );
    assert.deepEqual(after, before);
    assert.ok(
      after.every((row) => row.type === "External" && row.revision === 1),
    );
  }
});
test("notes-only preserved series edits account for each materialized occurrence's own type", async () => {
  const { room } = await fixture({
    quotas: { month: { count: 1 } },
    quotaCountExemptTypes: ["External"],
  });
  const ids = await create(
    input(room, undefined, undefined, {
      type: "External",
      recurrence: { frequency: "daily", count: 2 },
    }),
  );
  let second = (await request("/reservations/" + ids[1])).data;
  const converted = await request(
    "/reservations/" + ids[1],
    user,
    "PUT",
    input(room, second.start, second.end, {
      type: "Internal",
      revision: second.revision,
      preserve_schedule: true,
    }),
  );
  assert.equal(converted.status, 200, converted.message);
  const first = (await request("/reservations/" + ids[0])).data;
  const body = input(room, first.start, first.end, {
    type: "External",
    notes: "Updated without moving dates",
    revision: first.revision,
    series_revision: first.series_revision,
    scope: "series",
    preserve_schedule: true,
  });
  const result = await request("/reservations/" + ids[0], user, "PUT", body);
  assert.equal(result.status, 200, result.message);
  const rows = await query(
    "SELECT type,notes FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [room],
  );
  assert.deepEqual(
    rows.map((row) => row.type),
    ["External", "Internal"],
  );
  assert.ok(rows.every((row) => row.notes === body.notes));
});
test("area quotas serialize simultaneous writes in different rooms and global quotas serialize different areas", async () => {
  for (const global of [false, true]) {
    for (const { area } of owned)
      await query("UPDATE booking_areas SET active=FALSE WHERE id=?", [area]);
    const first = await fixture(
      global ? {} : { quotas: { day: { count: 1 } } },
    );
    let second;
    if (global) {
      second = await fixture();
      await globalPolicy({ quotas: { day: { count: 1 } } });
    } else {
      second = { room: randomUUID() };
      await query(
        "INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)",
        [second.room, first.area, "Adjacent quota room", "[]", "{}"],
      );
    }
    const results = await Promise.all([
      request("/reservations", user, "POST", input(first.room)),
      request("/reservations", user, "POST", input(second.room)),
    ]);
    assert.equal(results.filter((row) => row.status === 200).length, 1);
    quotaError(results.find((row) => row.status !== 200));
    assert.equal((await count(first.room)) + (await count(second.room)), 1);
  }
});
test("separate count and duration exemptions filter both prior and proposed types; explicit global lists override inherited exemptions", async () => {
  const { area, room } = await fixture();
  await create(input(room, undefined, undefined, { type: "External" }));
  await policy(area, {
    quotas: { day: { count: 1, minutes: 60 } },
    quotaCountExemptTypes: ["External"],
    quotaDurationExemptTypes: [],
  });
  quotaError(
    await request(
      "/preview",
      user,
      "POST",
      input(room, "2030-03-18T11:00", "2030-03-18T12:00"),
    ),
  );
  await policy(area, { quotaDurationExemptTypes: ["External"] });
  await create(input(room, "2030-03-18T11:00", "2030-03-18T12:00"));
  await globalPolicy({
    quotas: { day: { count: 0 } },
    quotaCountExemptTypes: [],
  });
  quotaError(
    await request(
      "/preview",
      user,
      "POST",
      input(room, "2030-03-18T13:00", "2030-03-18T14:00", { type: "External" }),
    ),
  );
});
test("an exempt proposed type bypasses only its own quota even when earlier nonexempt use already exceeds a lowered limit", async () => {
  const { area, room } = await fixture();
  await create(input(room));
  await policy(area, {
    quotas: { day: { count: 0, minutes: 0 } },
    quotaCountExemptTypes: ["External"],
    quotaDurationExemptTypes: [],
  });
  quotaError(
    await request(
      "/preview",
      user,
      "POST",
      input(room, "2030-03-18T11:00", "2030-03-18T12:00", { type: "External" }),
    ),
  );
  await policy(area, { quotaDurationExemptTypes: ["External"] });
  await create(
    input(room, "2030-03-18T11:00", "2030-03-18T12:00", { type: "External" }),
  );
});
test("pending/private/tentative bookings consume quota; cancelled and disabled resources do not", async () => {
  const { area, room } = await fixture({ approvals: true });
  const [id] = await create(
    input(room, undefined, undefined, { confirmed: false }),
  );
  await policy(area, { quotas: { day: { count: 1 } } });
  quotaError(
    await request(
      "/preview",
      user,
      "POST",
      input(room, "2030-03-18T11:00", "2030-03-18T12:00"),
    ),
  );
  const cancelled = await request(
    "/reservations/" + id + "/cancel",
    user,
    "POST",
    { revision: 1 },
  );
  assert.equal(cancelled.status, 200, cancelled.message);
  await create(input(room, "2030-03-18T11:00", "2030-03-18T12:00"));
  const other = await fixture();
  await query("UPDATE booking_rooms SET active=FALSE WHERE id=?", [room]);
  await globalPolicy({ quotas: { day: { count: 1 } } });
  await create(input(other.room));
});
test("future quotas count existing ongoing reservations and clip elapsed time", async () => {
  const { area, room } = await fixture();
  const now = Date.now();
  await create(
    input(
      room,
      new Date(now - 3600000).toISOString(),
      new Date(now + 45 * 60000).toISOString(),
    ),
  );
  await policy(area, { quotas: { future: { minutes: 55 } } });
  const body = input(
    room,
    new Date(now + 60 * 60000).toISOString(),
    new Date(now + 75 * 60000).toISOString(),
  );
  quotaError(await request("/preview", user, "POST", body));
  await policy(area, { quotas: { future: { minutes: 65 } } });
  await create(body);
});
test("global interval boundaries use the proposal area's timezone across rooms in different zones", async () => {
  const west = await fixture({}, "America/New_York"),
    east = await fixture();
  await create(
    input(west.room, "2030-03-18T19:30-04:00", "2030-03-18T20:30-04:00"),
  );
  await globalPolicy({ quotas: { day: { count: 1 } } });
  quotaError(
    await request(
      "/preview",
      user,
      "POST",
      input(east.room, "2030-03-19T03:00", "2030-03-19T03:30"),
    ),
  );
  assert.equal(await count(east.room), 0);
});
test("actual spring and fall civil-day quotas use elapsed 23/25 hour durations without charging adjacent days", async () => {
  for (const [start, end, minutes] of [
    ["2030-03-31T00:00+00:00", "2030-04-01T00:00+01:00", 1380],
    ["2030-10-27T00:00+01:00", "2030-10-28T00:00+00:00", 1500],
  ]) {
    const { area, room } = await fixture(
      { quotas: { day: { minutes: minutes - 1 / 60 } } },
      "Europe/London",
    );
    quotaError(
      await request("/preview", user, "POST", input(room, start, end)),
    );
    await policy(area, { quotas: { day: { minutes } } });
    await create(input(room, start, end));
  }
});
test("rejected and maintenance history are excluded, and deactivating an area excludes its active reservations", async () => {
  const first = await fixture({ approvals: true }),
    second = await fixture();
  const [pending] = await create(input(first.room));
  const rejected = await request(
    "/reservations/" + pending + "/reject",
    admin,
    "POST",
    { revision: 1, reason: "Local review" },
  );
  assert.equal(rejected.status, 200, rejected.message);
  const [maintenance] = await create(
    input(first.room, "2030-03-18T11:00", "2030-03-18T12:00"),
  );
  const changed = await request(
    "/reservations/" + maintenance,
    admin,
    "PUT",
    input(first.room, "2030-03-18T11:00", "2030-03-18T12:00", {
      kind: "maintenance",
      revision: 1,
    }),
  );
  assert.equal(changed.status, 200, changed.message);
  const retained = (
    await query("SELECT owner_id,kind FROM booking_reservations WHERE id=?", [
      changed.data.ids[0],
    ])
  )[0];
  assert.equal(retained.owner_id, user.id);
  assert.equal(retained.kind, "maintenance");
  await globalPolicy({ quotas: { day: { count: 1 } } });
  await create(input(second.room));
  const third = await fixture();
  await query("UPDATE booking_areas SET active=FALSE WHERE id=?", [
    second.area,
  ]);
  await create(input(third.room));
});
test("global count includes named periods; clock duration excludes both untimed and mapped period coordinates", async () => {
  for (const periods of [
    [{ name: "Session" }],
    [{ name: "Session", start: "09:00", end: "10:00" }],
  ]) {
    await globalPolicy({});
    const period = await fixture({ periods }),
      clock = await fixture();
    await create(input(period.room, "2030-03-18T12:00", "2030-03-18T12:01"));
    await globalPolicy({ quotas: { day: { minutes: 60 } } });
    await create(input(clock.room));
    await globalPolicy({ quotas: { day: { count: 2 } } });
    quotaError(
      await request(
        "/preview",
        user,
        "POST",
        input(clock.room, "2030-03-18T11:00", "2030-03-18T12:00"),
      ),
    );
    // Retire only this case's resources so the second independent period mode
    // is evaluated against its own two active reservations.
    await query("UPDATE booking_areas SET active=FALSE WHERE id IN (?,?)", [
      period.area,
      clock.area,
    ]);
  }
});
test("restricted-room membership is re-resolved for the same token and editor role does not bypass booking quotas", async () => {
  const { area, room } = await fixture({ quotas: { day: { count: 0 } } });
  await query("UPDATE booking_rooms SET restricted=TRUE WHERE id=?", [room]);
  const group = randomUUID();
  await query("INSERT INTO `groups`(id,name) VALUES(?,?)", [
    group,
    "Quota group " + group,
  ]);
  for (const permission of ["availability", "book"])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'room',?,'group',?,?)",
      [randomUUID(), room, group, permission],
    );
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    editor.id,
    group,
  ]);
  quotaError(await request("/preview", editor, "POST", input(room)));
  await policy(area, { quotas: {} });
  await query(
    "UPDATE booking_areas SET policy=JSON_REMOVE(policy,'$.quotas.day') WHERE id=?",
    [area],
  );
  assert.equal(
    (await request("/preview", editor, "POST", input(room))).status,
    200,
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    editor.id,
    group,
  ]);
  assert.equal(
    (await request("/preview", editor, "POST", input(room))).status,
    403,
  );
});
