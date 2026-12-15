const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST)
)
  throw Error("Use an isolated local test database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const { areaPolicy } = require("../src/booking/importer");
const actors = ["admin", "user", "editor"].map((role) => ({
  id: randomUUID(),
  role,
}));
const [admin, user, editor] = actors,
  owned = [];
let server, base, configuration;
async function request(path, actor = user, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, ...(await response.json()) };
}
async function fixture(
  policy = {},
  timezone = "Africa/Johannesburg",
  restricted = false,
) {
  const area = randomUUID(),
    room = randomUUID();
  owned.push({ area, room });
  await query(
    "INSERT INTO booking_areas(id,name,site,timezone,policy,restricted) VALUES(?,?,?,?,?,?)",
    [
      area,
      "Slot rounding " + area,
      "Local slot review",
      timezone,
      JSON.stringify({
        open: "08:00",
        close: "18:00",
        slotMinutes: 20,
        slotAlignment: "round",
        maxAdvanceDays: null,
        minCancelMinutes: null,
        maxCancelDays: null,
        ...policy,
      }),
      restricted,
    ],
  );
  await query(
    "INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)",
    [room, area, "Slot room " + room, "[]", "{}"],
  );
  return { area, room };
}
const input = (room, start = "09:07", end = "09:33", date = "2030-03-18") => ({
  room_id: room,
  title: "Private rounded meeting",
  notes: "Private rounded notes",
  private: true,
  start: date + "T" + start,
  end: date + "T" + end,
});
const active = (room) =>
  query(
    "SELECT * FROM booking_reservations WHERE room_id=? AND status IN ('approved','pending') ORDER BY start_utc_ms",
    [room],
  );
const interval = (date, start, end) => ({
  start: date + "T" + start + ":00.000Z",
  end: date + "T" + end + ":00.000Z",
});
async function create(room, start, end, date, actor = user, extra = {}) {
  const response = await request("/reservations", actor, "POST", {
    ...input(room, start, end, date),
    ...extra,
  });
  assert.equal(response.status, 200, response.message);
  return (await request("/reservations/" + response.data.ids[0], actor)).data;
}
const ics = (
  uid,
  start = "20300318T070700Z",
  end = "20300318T073300Z",
  sequence = 0,
  extra = "",
) =>
  `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Native Slot Review//EN\r\nBEGIN:VEVENT\r\nUID:${uid}\r\nSEQUENCE:${sequence}\r\nDTSTART:${start}\r\nDTEND:${end}\r\nSUMMARY:Calendar rounded booking\r\nCLASS:PRIVATE\r\n${extra}END:VEVENT\r\nEND:VCALENDAR\r\n`;
before(async () => {
  configuration = (
    await query("SELECT payload FROM booking_calendar_settings WHERE id=1")
  )[0].payload;
  const saved = s.json(configuration);
  await query(
    "UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",
    [JSON.stringify({ ...saved, forceResolution: false })],
  );
  for (const actor of actors)
    await query(
      "INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')",
      [
        actor.id,
        actor.id + "@example.invalid",
        "Rounding review",
        "local-test-only",
        actor.role,
      ],
    );
  const app = express();
  app.use(express.json());
  app.use("/booking", require("../src/booking/routes").router);
  app.use((error, req, res, next) =>
    res.status(error.status || 500).json({
      success: false,
      message: error.message,
      conflicts: error.conflicts,
      issues: error.issues,
    }),
  );
  server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  base = "http://127.0.0.1:" + server.address().port + "/booking";
});
after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  if (configuration !== undefined)
    await query(
      "UPDATE booking_calendar_settings SET payload=?,revision=revision+1 WHERE id=1",
      [
        typeof configuration === "string"
          ? configuration
          : JSON.stringify(configuration),
      ],
    );
  for (const { area } of owned)
    await query("UPDATE booking_areas SET restricted=TRUE WHERE id=?", [area]);
  for (const actor of actors)
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  await pool.end();
});
test("slot-entry policy is strictly validated and MRBS migration maps future entry rules without rewriting history", () => {
  assert.equal(
    s.policySchema.safeParse({ slotAlignment: "round" }).success,
    true,
  );
  assert.equal(
    s.policySchema.safeParse({ slotAlignment: "nearest" }).success,
    false,
  );
  assert.equal(areaPolicy({}, [], []).slotAlignment, "round");
  assert.equal(s.defaults.slotAlignment, "free");
});
test("HTTP preview reserves nothing and returns the exact outward-rounded interval subsequently saved", async () => {
  const { room } = await fixture();
  const preview = await request("/preview", user, "POST", input(room));
  assert.equal(preview.status, 200, preview.message);
  assert.deepEqual(preview.data.occurrences, [
    interval("2030-03-18", "07:00", "07:40"),
  ]);
  assert.equal((await active(room)).length, 0);
  const saved = await create(room);
  assert.equal(saved.start, preview.data.occurrences[0].start);
  assert.equal(saved.end, preview.data.occurrences[0].end);
});
test("rounded zero duration becomes one slot; inverted, strict and legacy zero requests are rejected", async () => {
  const { room } = await fixture();
  const zero = await create(room, "09:20", "09:20");
  assert.equal(zero.end, "2030-03-18T07:40:00.000Z");
  assert.equal(
    (
      await request(
        "/reservations",
        user,
        "POST",
        input(room, "10:33", "10:07"),
      )
    ).status,
    400,
  );
  for (const policy of [
    { slotAlignment: "free" },
    { slotAlignment: "strict" },
    { slotAlignment: "round", forceSlots: true },
  ]) {
    const other = await fixture(policy);
    assert.equal(
      (
        await request(
          "/reservations",
          user,
          "POST",
          input(other.room, "09:20", "09:20"),
        )
      ).status,
      400,
    );
    if (policy.slotAlignment !== "free")
      assert.equal(
        (await request("/reservations", user, "POST", input(other.room)))
          .status,
        400,
      );
  }
});
test("duration and opening-hour policy checks use rounded intervals before any write", async () => {
  const limited = await fixture({ maxDurationMinutes: 30 });
  assert.equal(
    (
      await request(
        "/reservations",
        user,
        "POST",
        input(limited.room, "09:01", "09:21"),
      )
    ).status,
    400,
  );
  assert.equal((await active(limited.room)).length, 0);
  const closing = await fixture({ close: "17:30" });
  const rejected = await request(
    "/reservations",
    user,
    "POST",
    input(closing.room, "17:07", "17:29"),
  );
  assert.equal(rejected.status, 400);
  assert.match(rejected.message, /operating hours/);
  assert.equal((await active(closing.room)).length, 0);
});
test("overlaps introduced by rounding reject atomically while adjacent rounded bookings remain allowed", async () => {
  const { room } = await fixture();
  await create(room, "09:40", "10:00");
  const rejected = await request(
    "/preview",
    user,
    "POST",
    input(room, "09:33", "09:45"),
  );
  assert.equal(rejected.status, 409);
  assert.equal(rejected.conflicts[0].date, "2030-03-18");
  await create(room, "09:07", "09:33");
  assert.equal((await active(room)).length, 2);
});
test("simultaneous different raw requests rounding into one slot yield exactly one reservation", async () => {
  const { room } = await fixture();
  const raced = await Promise.all([
    request("/reservations", user, "POST", input(room, "09:01", "09:05")),
    request("/reservations", editor, "POST", input(room, "09:12", "09:19")),
  ]);
  assert.deepEqual(raced.map((result) => result.status).sort(), [200, 409]);
  assert.equal((await active(room)).length, 1);
});
test("recurring previews and writes reject all dates on a rounded conflict, with no partial series", async () => {
  const { room } = await fixture();
  await create(room, "09:40", "10:00", "2030-03-19");
  const body = {
    ...input(room, "09:33", "09:45"),
    recurrence: { frequency: "daily", count: 3 },
  };
  for (const endpoint of ["/preview", "/reservations"]) {
    const rejected = await request(endpoint, user, "POST", body);
    assert.equal(rejected.status, 409);
    assert.ok(
      rejected.conflicts.some((conflict) => conflict.date === "2030-03-19"),
    );
  }
  assert.equal((await active(room)).length, 1);
  const rows = await query(
    "SELECT COUNT(*) count FROM booking_series WHERE owner_id=?",
    [user.id],
  );
  assert.equal(Number(rows[0].count), 0);
});
test("recurrence exceptions and canonical series anchors preserve the normalized local schedule", async () => {
  const { room } = await fixture();
  const first = await create(room, "09:07", "09:33", "2030-03-18", user, {
    recurrence: { frequency: "daily", count: 3, exceptions: ["2030-03-19"] },
  });
  const rows = await active(room);
  assert.equal(rows.length, 2);
  assert.equal(first.series_start, "2030-03-18T07:00:00.000Z");
  assert.equal(first.series_end, "2030-03-18T07:40:00.000Z");
  assert.deepEqual(
    rows.map((row) => new Date(Number(row.start_utc_ms)).toISOString()),
    ["2030-03-18T07:00:00.000Z", "2030-03-20T07:00:00.000Z"],
  );
});
test("title-only edits preserve existing off-grid times and changed times use rounding", async () => {
  const { room } = await fixture({ slotAlignment: "free" });
  const old = await create(room);
  await query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    JSON.stringify({ slotAlignment: "round" }),
    room,
  ]);
  const renamed = await request("/reservations/" + old.id, user, "PUT", {
    ...input(room),
    title: "Renamed existing meeting",
    revision: old.revision,
  });
  assert.equal(renamed.status, 200, renamed.message);
  const preserved = (await request("/reservations/" + renamed.data.ids[0]))
    .data;
  assert.equal(preserved.start, old.start);
  assert.equal(preserved.end, old.end);
  const changed = await request("/reservations/" + preserved.id, user, "PUT", {
    ...input(room, "10:07", "10:33"),
    revision: preserved.revision,
  });
  assert.equal(changed.status, 200, changed.message);
  const value = (await request("/reservations/" + changed.data.ids[0])).data;
  assert.equal(value.start, "2030-03-18T08:00:00.000Z");
  assert.equal(value.end, "2030-03-18T08:40:00.000Z");
});
test("competing rounded edits retain room-locked atomicity and preserve the losing reservation", async () => {
  const { room } = await fixture();
  const first = await create(room, "11:00", "11:20"),
    second = await create(room, "12:00", "12:20");
  const raced = await Promise.all(
    [first, second].map((old) =>
      request("/reservations/" + old.id, user, "PUT", {
        ...input(room, "09:07", "09:19"),
        revision: old.revision,
      }),
    ),
  );
  assert.deepEqual(raced.map((result) => result.status).sort(), [200, 409]);
  const rows = await active(room);
  assert.equal(rows.length, 2);
  assert.equal(
    rows.filter(
      (row) => Number(row.start_utc_ms) === Date.parse("2030-03-18T07:00Z"),
    ).length,
    1,
  );
});
test("pending rounded bookings hold their exact approved interval and private viewers receive only Busy", async () => {
  const { room } = await fixture({ approvals: true });
  const pending = await create(room);
  assert.equal(pending.status, "pending");
  assert.equal(
    (
      await request(
        "/reservations",
        editor,
        "POST",
        input(room, "09:01", "09:19"),
      )
    ).status,
    409,
  );
  assert.equal(
    (
      await request(
        "/reservations/" + pending.id + "/approve",
        editor,
        "POST",
        { revision: pending.revision },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/reservations/" + pending.id + "/approve", admin, "POST", {
        revision: pending.revision,
      })
    ).status,
    200,
  );
  const hidden = (await request("/reservations/" + pending.id, editor)).data;
  assert.equal(hidden.title, "Busy");
  assert.equal(hidden.start, pending.start);
  assert.equal(hidden.end, pending.end);
  assert.equal(hidden.notes, undefined);
  assert.equal(hidden.owner_id, undefined);
});
test("maintenance stays exact, named periods bypass clock rounding, and overnight times use the operating date", async () => {
  const clock = await fixture();
  const closure = await create(
    clock.room,
    "06:07",
    "06:33",
    "2030-03-18",
    admin,
    { kind: "maintenance" },
  );
  assert.equal(closure.start, "2030-03-18T04:07:00.000Z");
  assert.equal(closure.end, "2030-03-18T04:33:00.000Z");
  const period = await fixture({
    periods: [{ name: "First" }, { name: "Second" }],
  });
  const periodBooking = await create(period.room, "12:00", "12:01");
  assert.equal(periodBooking.period_count, 1);
  assert.equal(periodBooking.start, "2030-03-18T10:00:00.000Z");
  const overnight = await fixture({ open: "21:00", close: "02:00" });
  const night = await create(overnight.room, "01:07", "01:33", "2030-03-19");
  assert.equal(night.start, "2030-03-18T23:00:00.000Z");
  assert.equal(night.end, "2030-03-18T23:40:00.000Z");
});
test("group removal takes effect on the next rounded booking request, with no editor-role administration", async () => {
  const { area, room } = await fixture({}, "Africa/Johannesburg", true);
  const group = randomUUID();
  await query("INSERT INTO `groups`(id,name) VALUES(?,?)", [
    group,
    "Slot access " + group,
  ]);
  await query("INSERT INTO user_groups(user_id,group_id) VALUES(?,?)", [
    editor.id,
    group,
  ]);
  for (const permission of ["book", "availability"])
    await query(
      "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'area',?,'group',?,?)",
      [randomUUID(), area, group, permission],
    );
  await create(room, "09:07", "09:33", "2030-03-18", editor);
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    editor.id,
    group,
  ]);
  assert.equal(
    (
      await request(
        "/reservations",
        editor,
        "POST",
        input(room, "10:07", "10:33"),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await request("/imports/ical/dry-run", editor, "POST", {
        room_id: room,
        calendar: ics(randomUUID()),
      })
    ).status,
    403,
  );
});
test("calendar dry run and import round new intervals, retain UID idempotence, and reject normalized conflicts atomically", async () => {
  const { room } = await fixture();
  const uid = randomUUID(),
    body = { room_id: room, calendar: ics(uid) };
  const preview = await request("/imports/ical/dry-run", admin, "POST", body);
  assert.equal(preview.status, 200, preview.message);
  assert.equal(
    preview.data.events[0].occurrences[0].start,
    "2030-03-18T07:00:00.000Z",
  );
  assert.equal(
    preview.data.events[0].occurrences[0].end,
    "2030-03-18T07:40:00.000Z",
  );
  assert.equal((await active(room)).length, 0);
  const applied = await request("/imports/ical/apply", admin, "POST", body);
  assert.equal(applied.status, 200, applied.message);
  const rerun = await request("/imports/ical/apply", admin, "POST", body);
  assert.equal(rerun.status, 200);
  assert.equal(rerun.data.counts.skipped, 1);
  assert.equal((await active(room)).length, 1);
  const rejected = await request("/imports/ical/apply", admin, "POST", {
    room_id: room,
    calendar: ics(randomUUID(), "20300318T073300Z", "20300318T074500Z"),
  });
  assert.equal(rejected.status, 409);
  assert.equal((await active(room)).length, 1);
});
test("simultaneous calendar imports and employee writes share the same rounded overlap invariant", async () => {
  const { room } = await fixture();
  const raced = await Promise.all([
    request("/imports/ical/apply", admin, "POST", {
      room_id: room,
      calendar: ics(randomUUID()),
    }),
    request("/reservations", user, "POST", input(room, "09:01", "09:19")),
  ]);
  assert.deepEqual(raced.map((result) => result.status).sort(), [200, 409]);
  assert.equal((await active(room)).length, 1);
});
test("actual clock writes preserve explicit repeated-hour identity and use the native non-hour transition grid", async () => {
  const london = await fixture(
    { open: "00:00", close: "04:00" },
    "Europe/London",
  );
  for (const [offset, start, end] of [
    ["+01:00", "00:00", "00:40"],
    ["+00:00", "01:00", "01:40"],
  ]) {
    const response = await request("/reservations", user, "POST", {
      ...input(london.room),
      start: "2030-10-27T01:07" + offset,
      end: "2030-10-27T01:33" + offset,
    });
    assert.equal(response.status, 200, response.message);
    const value = (await request("/reservations/" + response.data.ids[0])).data;
    assert.equal(value.start, interval("2030-10-27", start, end).start);
    assert.equal(value.end, interval("2030-10-27", start, end).end);
  }
  const island = await fixture(
    { open: "00:00", close: "04:00" },
    "Australia/Lord_Howe",
  );
  const response = await request("/reservations", user, "POST", {
    ...input(island.room),
    start: "2030-10-06T02:37+11:00",
    end: "2030-10-06T03:03+11:00",
  });
  assert.equal(response.status, 200, response.message);
  const saved = (await request("/reservations/" + response.data.ids[0])).data;
  assert.equal(saved.start, "2030-10-05T15:30:00.000Z");
  assert.equal(saved.end, "2030-10-05T16:10:00.000Z");
});
test("recurring previews and stored occurrences retain the explicit anchor fold", async () => {
  for (const [offset, hour] of [
    ["+01:00", "00"],
    ["+00:00", "01"],
  ]) {
    const { room } = await fixture(
      { open: "00:00", close: "04:00" },
      "Europe/London",
    );
    const body = {
      ...input(room),
      start: "2030-10-27T01:07" + offset,
      end: "2030-10-27T01:33" + offset,
      recurrence: { frequency: "daily", count: 1 },
    };
    const expected = [
      {
        start: `2030-10-27T${hour}:00:00.000Z`,
        end: `2030-10-27T${hour}:40:00.000Z`,
      },
    ];
    const preview = await request("/preview", user, "POST", body);
    assert.equal(preview.status, 200, preview.message);
    assert.deepEqual(preview.data.occurrences, expected);
    const created = await request("/reservations", user, "POST", body);
    assert.equal(created.status, 200, created.message);
    const saved = (await request("/reservations/" + created.data.ids[0])).data;
    assert.equal(saved.start, expected[0].start);
    assert.equal(saved.end, expected[0].end);
    assert.equal(saved.series_start, expected[0].start);
  }
  const { room } = await fixture(
    { open: "00:00", close: "04:00" },
    "Europe/London",
  );
  const weekly = await request("/preview", user, "POST", {
    ...input(room),
    start: "2030-10-20T01:07+01:00",
    end: "2030-10-20T01:33+01:00",
    recurrence: { frequency: "weekly", count: 2 },
  });
  assert.equal(weekly.status, 200, weekly.message);
  assert.equal(weekly.data.occurrences[1].start, "2030-10-27T00:00:00.000Z");
});
