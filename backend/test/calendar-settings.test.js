const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated loopback review database");
const { query, pool } = require("../src/database/connection");
const { optionsSchema } = require("../src/booking/calendar-settings");
const admin = { id: randomUUID(), role: "admin" },
  user = { id: randomUUID(), role: "user" },
  editor = { id: randomUUID(), role: "editor" },
  area = randomUUID(),
  otherArea = randomUUID(),
  room = randomUUID(),
  otherRoom = randomUUID(),
  group = randomUUID();
let server, base, original;
async function request(path, actor = admin, method = "GET", body) {
  const r = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(actor
        ? {
            Authorization:
              "Bearer " +
              jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
          }
        : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: r.status, ...(await r.json()) };
}
async function config() {
  const r = await request("/calendar/configuration");
  assert.equal(r.status, 200);
  return r.data;
}
const selection = (extra = {}) => ({
  areaId: area,
  roomId: room,
  view: "week",
  date: "2027-03-09",
  ...extra,
});
async function save(options) {
  const { revision } = await config();
  return request("/calendar/configuration", admin, "PUT", {
    revision,
    options,
  });
}
before(async () => {
  for (const actor of [admin, user, editor])
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        "Calendar settings review",
        "review-only",
        actor.role,
      ],
    );
  for (const id of [area, otherArea])
    await query(
      "INSERT INTO booking_areas(id,name,site,policy,restricted) VALUES(?,?,?,?,TRUE)",
      [id, "Calendar settings " + id, "Local review", "{}"],
    );
  for (const [id, a] of [
    [room, area],
    [otherRoom, otherArea],
  ])
    await query(
      "INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)",
      [id, a, "Calendar default room " + id, "[]", "{}"],
    );
  await query("INSERT INTO `groups`(id,name) VALUES(?,?)", [
    group,
    "Calendar settings users " + group,
  ]);
  await query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,?,?,?,?,?)",
    [randomUUID(), "area", area, "group", group, "availability"],
  );
  original = (
    await query("SELECT payload FROM booking_calendar_settings WHERE id=1")
  )[0].payload;
  const app = express();
  app.use(express.json());
  app.use("/api/booking", require("../src/booking/routes").router);
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  await query(
    "UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",
    [typeof original === "string" ? original : JSON.stringify(original)],
  );
  await query("DELETE FROM booking_calendar_settings_audit WHERE actor_id=?", [
    admin.id,
  ]);
  await query("DELETE FROM user_groups WHERE group_id=?", [group]);
  for (const actor of [admin, user, editor]) {
    await query("DELETE FROM user_preferences WHERE user_id=?", [actor.id]);
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  }
  await new Promise((r) => server.close(r));
  await pool.end();
});
test("calendar defaults are explicit and settings require administrators with atomic revision/audit checks", async () => {
  assert.equal(optionsSchema.parse({}).weekStartsOn, 0);
  assert.equal(optionsSchema.parse({}).showMiniCalendars, true);
  assert.equal((await request("/calendar/settings", null)).status, 401);
  for (const actor of [user, editor]) {
    assert.equal((await request("/calendar/configuration", actor)).status, 403);
    assert.equal(
      (
        await request("/calendar/configuration", actor, "PUT", {
          revision: 1,
          options: {},
        })
      ).status,
      403,
    );
  }
  const first = await config(),
    options = {
      ...optionsSchema.parse({}),
      defaultAreaId: area,
      defaultRoomId: room,
      defaultView: "week",
      defaultViewAll: false,
      weekStartsOn: 1,
      hiddenDays: [6, 0],
      yearStartMonth: 4,
      showWeekNumbers: true,
      showSlotEndTime: true,
      rowLabelsBothSides: true,
      columnLabelsBothEnds: true,
    };
  const results = await Promise.all([
    request("/calendar/configuration", admin, "PUT", {
      revision: first.revision,
      options,
    }),
    request("/calendar/configuration", admin, "PUT", {
      revision: first.revision,
      options: { ...options, defaultView: "month" },
    }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const current = await config();
  assert.equal(current.revision, first.revision + 1);
  assert.deepEqual(current.hiddenDays, [0, 6]);
  for (const field of [
    "showSlotEndTime",
    "rowLabelsBothSides",
    "columnLabelsBothEnds",
  ])
    assert.equal(current[field], true);
  const audit = await query(
    "SELECT revision,payload FROM booking_calendar_settings_audit WHERE actor_id=?",
    [admin.id],
  );
  assert.equal(audit.length, 1);
  assert.equal(audit[0].revision, current.revision);
});
test("restricted defaults and remembered choices resolve current group membership without exposing revoked identifiers", async () => {
  let visible = await request("/calendar/settings", user);
  assert.equal(visible.data.defaultAreaId, "");
  assert.equal(visible.data.defaultRoomId, "");
  assert.equal(
    (await request("/calendar/selection", user, "PUT", selection())).status,
    403,
  );
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    user.id,
    group,
  ]);
  visible = await request("/calendar/settings", user);
  assert.equal(visible.data.defaultAreaId, area);
  assert.equal(visible.data.defaultRoomId, room);
  assert.equal(
    (await request("/calendar/selection", user, "PUT", selection())).status,
    200,
  );
  assert.deepEqual(
    (await request("/calendar/selection", user)).data,
    selection(),
  );
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    user.id,
    group,
  ]);
  const stripped = (await request("/calendar/selection", user)).data;
  assert.equal(stripped.areaId, "");
  assert.equal(stripped.roomId, "");
  assert.equal(stripped.view, "week");
  assert.equal(JSON.stringify(stripped).includes(room), false);
  assert.equal(
    (await request("/calendar/settings", user)).data.defaultRoomId,
    "",
  );
  assert.equal(
    (await request("/calendar/selection", user, "PUT", selection())).status,
    403,
  );
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    user.id,
    group,
  ]);
});
test("calendar selections are owner-scoped for employees and administrators and survive independent sessions", async () => {
  await request("/calendar/selection", user, "PUT", selection());
  assert.equal((await request("/calendar/selection", admin)).data, null);
  assert.equal(
    (await request("/calendar/selection?userId=" + user.id, admin)).data,
    null,
  );
  assert.equal(
    (
      await request("/calendar/selection", admin, "PUT", {
        ...selection(),
        userId: user.id,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request(
        "/calendar/selection",
        admin,
        "PUT",
        selection({ view: "month", date: "2027-04-12" }),
      )
    ).status,
    200,
  );
  assert.equal((await request("/calendar/selection", user)).data.view, "week");
  assert.equal(
    (await request("/calendar/selection", admin)).data.view,
    "month",
  );
  assert.equal(
    (await request("/calendar/selection", admin, "DELETE")).status,
    200,
  );
  assert.equal((await request("/calendar/selection", admin)).data, null);
  assert.equal(
    (await request("/calendar/selection", user)).data.date,
    "2027-03-09",
  );
});
test("invalid settings and selections preserve all persisted configuration and audit data", async () => {
  const previous = await config(),
    { revision, ...options } = previous;
  const auditCount = async () =>
      Number(
        (
          await query(
            "SELECT COUNT(*) n FROM booking_calendar_settings_audit WHERE actor_id=?",
            [admin.id],
          )
        )[0].n,
      ),
    count = await auditCount();
  for (const extra of [
    { hiddenDays: [0, 1, 2, 3, 4, 5, 6, 7] },
    { weekStartsOn: 7 },
    { yearStartMonth: 13 },
    { refreshSeconds: -1 },
    { defaultAreaId: randomUUID() },
    { defaultAreaId: otherArea, defaultRoomId: room },
    { timesAlongTop: true },
  ])
    assert.equal(
      (
        await request("/calendar/configuration", admin, "PUT", {
          revision,
          options: { ...options, ...extra },
        })
      ).status,
      400,
    );
  assert.deepEqual(await config(), previous);
  assert.equal(await auditCount(), count);
  for (const extra of [
    { date: "2027-02-30" },
    { view: "agenda" },
    { areaId: otherArea },
    { roomId: otherRoom },
  ])
    assert.ok(
      [400, 403].includes(
        (await request("/calendar/selection", user, "PUT", selection(extra)))
          .status,
      ),
    );
  assert.deepEqual(
    (await request("/calendar/selection", user)).data,
    selection(),
  );
});
test("malformed data written through legacy preferences is ignored before querying room identifiers", async () => {
  await query(
    "UPDATE user_preferences SET pref_value=? WHERE user_id=? AND pref_key=?",
    [
      JSON.stringify({ areaId: { invalid: true } }),
      user.id,
      "booking_calendar_selection",
    ],
  );
  assert.equal((await request("/calendar/selection", user)).data, null);
  assert.equal(
    (await request("/calendar/selection", user, "PUT", selection())).status,
    200,
  );
  const { revision, ...options } = await config();
  const edge = await save({
    ...options,
    hiddenDays: [0, 1, 2, 3, 4, 5, 6],
    refreshSeconds: 1,
  });
  assert.equal(edge.status, 200);
  assert.equal(edge.data.hiddenDays.length, 7);
  assert.equal(edge.data.refreshSeconds, 1);
  assert.equal((await save(options)).status, 200);
});
test("disabled remembering prevents reads/writes while reset only clears the authenticated user", async () => {
  const { revision, ...options } = await config();
  assert.equal(
    (await save({ ...options, rememberSelection: false })).status,
    200,
  );
  assert.equal((await request("/calendar/selection", user)).data, null);
  assert.equal(
    (await request("/calendar/selection", user, "PUT", selection())).status,
    403,
  );
  assert.equal(
    (await request("/calendar/selection", admin, "DELETE")).status,
    200,
  );
  assert.equal(
    (await save({ ...options, rememberSelection: true })).status,
    200,
  );
  assert.deepEqual(
    (await request("/calendar/selection", user)).data,
    selection(),
  );
  assert.equal(
    (await request("/calendar/selection", user, "DELETE")).status,
    200,
  );
  assert.equal((await request("/calendar/selection", user)).data, null);
});
