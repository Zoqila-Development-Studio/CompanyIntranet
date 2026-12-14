const { test, before, after } = require("node:test");
const assert = require("node:assert/strict"),
  { randomUUID } = require("node:crypto");
const express = require("express"),
  jwt = require("jsonwebtoken"),
  { DateTime } = require("luxon");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection"),
  s = require("../src/booking/service"),
  periods = require("../src/booking/periods"),
  reports = require("../src/booking/reports"),
  { importExport, areaPolicy } = require("../src/booking/importer");
const names = ["Assembly", "Workshop", "Review", "Wrap-up"];
const timed = [
  { name: names[0], start: "08:10", end: "08:45" },
  { name: names[1], start: "09:00", end: "10:20" },
  { name: names[2], start: "10:40", end: "11:00" },
  { name: names[3], start: "13:00", end: "14:10" },
];
const date = "2030-03-18",
  zone = "Africa/Johannesburg";
let admin, user, other, editor, base, server;
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "user", "editor"]) {
    const id = randomUUID(),
      email = id + "@example.invalid";
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [id, email, "Period review", "local-review-only", role, "active"],
    );
    actors.push({ id, email, role });
  }
  [admin, user, other, editor] = actors;
  const app = express();
  app.use(express.json());
  app.use("/api/booking", require("../src/booking/routes").router);
  server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  base = "http://127.0.0.1:" + server.address().port + "/api/booking";
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?,?,?)", [
    admin.id,
    user.id,
    other.id,
    editor.id,
  ]);
  await new Promise((r) => server.close(r));
  await pool.end();
});
async function request(path, actor = admin, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Authorization:
        "Bearer " + jwt.sign({ userId: actor.id }, process.env.JWT_SECRET),
      "Content-Type": "application/json",
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    value = text;
  }
  return { status: response.status, value, text };
}
async function api(...args) {
  const r = await request(...args);
  assert.equal(r.status, 200, r.text);
  return r.value.data;
}
async function fixture(overrides = {}) {
  const area = await api("/areas", admin, "POST", {
    name: "Periods " + randomUUID(),
    site: "Local period review",
    policy: {
      periods: timed,
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
      ...overrides,
    },
  });
  const room = await api("/rooms", admin, "POST", {
    name: "Period room",
    area_id: area.id,
  });
  return { area, room };
}
const input = (room, first = 0, last = first, day = date) => ({
  room_id: room.id,
  title: "Named unit reservation",
  start: day + "T12:" + String(first).padStart(2, "0") + ":00",
  end: day + "T12:" + String(last + 1).padStart(2, "0") + ":00",
});
const list = (room, actor = user) =>
  api(
    "/reservations?room=" +
      room.id +
      "&start_date=2030-03-01&end_date=2030-04-01",
    actor,
  );

const transition = (type, entity, target, choices = {}, actor = admin) =>
  api(`/${type}/${entity.id}/period-remap-preview`, actor, "POST", {
    target,
    choices,
  });
const approval = (preview) => ({
  rooms: preview.rooms.map(({ room_id, revision, choices }) => ({
    room_id,
    revision,
    choices,
  })),
});
const reviewedUpdate = async (type, entity, target, preview, actor = admin) => {
  const future = await api(`/${type}/${entity.id}/future`, actor);
  const current = (
    await query(`SELECT name FROM booking_${type} WHERE id=?`, [entity.id])
  )[0];
  return request(`/${type}/${entity.id}`, actor, "PUT", {
    name: current.name,
    ...target,
    ack_future: future.map((row) => row.id),
    period_remap: approval(preview),
  });
};

test("reviewed period insertion remaps history, repeat anchors and exceptions without changing ownership or source IDs", async () => {
  const { area, room } = await fixture({
    periods: names.map((name) => ({ name })),
  });
  await api("/reservations", user, "POST", {
    ...input(room, 1, 2),
    private: true,
    recurrence: { frequency: "daily", count: 3, exceptions: ["2030-03-19"] },
  });
  const old = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [room.id],
  );
  old[0].source_id = "remap-review:entry:" + randomUUID();
  await query("UPDATE booking_reservations SET source_id=? WHERE id=?", [
    old[0].source_id,
    old[0].id,
  ]);
  await query("UPDATE booking_series SET source_id=? WHERE id=?", [
    "remap-review:repeat:" + randomUUID(),
    old[0].series_id,
  ]);
  await api(`/reservations/${old[0].id}/cancel`, user, "POST", {
    revision: old[0].revision,
    scope: "occurrence",
  });
  const group = (
    await query("SELECT * FROM booking_series WHERE id=?", [old[0].series_id])
  )[0];
  const target = {
    policy: {
      periods: [{ name: "Opening" }, ...names.map((name) => ({ name }))],
    },
  };
  const preview = await transition("areas", area, target);
  assert.equal(preview.rooms[0].count, 2);
  assert.equal(preview.rooms[0].series_count, 1);
  assert.equal(preview.can_apply, true);
  assert.equal(
    (await reviewedUpdate("areas", area, target, preview)).status,
    200,
  );
  const after = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY start_utc_ms",
    [room.id],
  );
  assert.deepEqual(
    after.map((row) => [
      row.id,
      row.owner_id,
      row.series_id,
      row.status,
      row.private,
      row.source_id,
    ]),
    old.map((row, i) => [
      row.id,
      row.owner_id,
      row.series_id,
      i === 0 ? "cancelled" : row.status,
      row.private,
      row.source_id,
    ]),
  );
  assert.ok(
    after.every(
      (row, i) =>
        Number(row.start_utc_ms) === Number(old[i].start_utc_ms) + 60000 &&
        Number(row.end_utc_ms) === Number(old[i].end_utc_ms) + 60000,
    ),
  );
  const rule = s.json(
    (await query("SELECT rule FROM booking_series WHERE id=?", [group.id]))[0]
      .rule,
  );
  assert.equal(
    (
      await query("SELECT source_id FROM booking_series WHERE id=?", [group.id])
    )[0].source_id,
    group.source_id,
  );
  assert.deepEqual(rule.exceptions, s.json(group.rule).exceptions);
  assert.equal(
    DateTime.fromISO(rule.anchor.start).toMillis(),
    DateTime.fromISO(s.json(group.rule).anchor.start).toMillis() + 60000,
  );
  assert.equal(
    (await api(`/reservations/${after[1].id}`, user)).period_range,
    "Workshop–Review",
  );
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_audit WHERE room_id=? AND action='period-remapped'",
          [room.id],
        )
      )[0].n,
    ),
    2,
  );
});

test("a conflicting period remap rolls back every room and lists dates; cancelled overlaps are retained", async () => {
  const { area, room } = await fixture({
    periods: names.map((name) => ({ name })),
  });
  const second = await api("/rooms", admin, "POST", {
    name: "Second",
    area_id: area.id,
  });
  for (const r of [room, second])
    for (const i of [0, 1])
      await api("/reservations", user, "POST", input(r, i));
  const target = {
    policy: {
      periods: [
        { name: "Merged" },
        ...names.slice(2).map((name) => ({ name })),
      ],
    },
  };
  const initial = await transition("areas", area, target),
    choices = {};
  for (const plan of initial.rooms)
    choices[plan.room_id] = Object.fromEntries(
      plan.items.map((item) => [
        item.key,
        { start: date + "T12:00:00", end: date + "T12:01:00" },
      ]),
    );
  const review = await transition("areas", area, target, choices);
  assert.equal(review.can_apply, false);
  assert.ok(review.rooms.every((plan) => plan.conflicts[0].date === date));
  const original = await query(
    "SELECT id,start_utc_ms,end_utc_ms,revision FROM booking_reservations WHERE room_id IN (?,?) ORDER BY id",
    [room.id, second.id],
  );
  const failed = await reviewedUpdate("areas", area, target, review);
  assert.equal(failed.status, 409);
  assert.ok(failed.value.conflicts.length);
  assert.deepEqual(
    await query(
      "SELECT id,start_utc_ms,end_utc_ms,revision FROM booking_reservations WHERE room_id IN (?,?) ORDER BY id",
      [room.id, second.id],
    ),
    original,
  );
  assert.equal(
    s.json(
      (await query("SELECT policy FROM booking_areas WHERE id=?", [area.id]))[0]
        .policy,
    ).periods[0].name,
    names[0],
  );
  for (const r of [room, second]) {
    const row = (await list(r)).find((row) => row.period_start === names[1]);
    await api(`/reservations/${row.id}/cancel`, user, "POST", {
      revision: row.revision,
      scope: "occurrence",
    });
  }
  const valid = await transition("areas", area, target, choices);
  assert.equal(valid.can_apply, true);
  assert.equal(
    (await reviewedUpdate("areas", area, target, valid)).status,
    200,
  );
});

test("period preview revisions reject changed bookings, changed choices and concurrent writers", async () => {
  const { area, room } = await fixture({
    periods: names.map((name) => ({ name })),
  });
  await api("/reservations", user, "POST", input(room, 0));
  const target = {
    policy: {
      periods: [{ name: "Opening" }, ...names.map((name) => ({ name }))],
    },
  };
  let review = await transition("areas", area, target);
  await api("/reservations", user, "POST", input(room, 2));
  assert.equal(
    (await reviewedUpdate("areas", area, target, review)).status,
    409,
  );
  review = await transition("areas", area, target);
  const tampered = structuredClone(review);
  tampered.rooms[0].choices[tampered.rooms[0].items[0].key].end =
    date + "T12:03:00";
  assert.equal(
    (await reviewedUpdate("areas", area, target, tampered)).status,
    409,
  );
  const [change, booking] = await Promise.all([
    reviewedUpdate("areas", area, target, review),
    request("/reservations", admin, "POST", input(room, 1)),
  ]);
  assert.equal(booking.status, 200);
  assert.ok([200, 409].includes(change.status));
  const active = await query(
    "SELECT start_utc_ms,end_utc_ms FROM booking_reservations WHERE room_id=? AND status='approved' ORDER BY start_utc_ms",
    [room.id],
  );
  assert.ok(
    active.every(
      (row, i) =>
        !i || Number(active[i - 1].end_utc_ms) <= Number(row.start_utc_ms),
    ),
  );
});

test("period timezone and schedule-mode transitions require explicit boundaries and retain local dates", async () => {
  const { area, room } = await fixture({
    periods: names.map((name) => ({ name })),
  });
  await api("/reservations", user, "POST", input(room, 1, 2));
  const target = {
    timezone: "Europe/London",
    policy: { periods: names.map((name) => ({ name })) },
  };
  const timezone = await transition("areas", area, target);
  assert.equal(
    (await reviewedUpdate("areas", area, target, timezone)).status,
    200,
  );
  assert.equal(
    (await api(`/reservations/${timezone.rooms[0].items[0].id}`, user))
      .period_start_date,
    date,
  );
  const clockTarget = {
    policy: { periods: [], open: "00:00", close: "24:00" },
  };
  const missing = await transition("areas", area, clockTarget);
  assert.equal(missing.can_apply, false);
  const key = missing.rooms[0].items[0].key;
  const choices = {
    [room.id]: {
      [key]: { start: date + "T09:00:00", end: date + "T10:00:00" },
    },
  };
  const clock = await transition("areas", area, clockTarget, choices);
  assert.equal(
    (await reviewedUpdate("areas", area, clockTarget, clock)).status,
    200,
  );
  const toPeriods = { policy: { periods: names.map((name) => ({ name })) } };
  const unchosen = await transition("areas", area, toPeriods);
  assert.equal(unchosen.can_apply, false);
  const back = await transition("areas", area, toPeriods, {
    [room.id]: {
      [key]: { start: date + "T12:01:00", end: date + "T12:03:00" },
    },
  });
  assert.equal(
    (await reviewedUpdate("areas", area, toPeriods, back)).status,
    200,
  );
  assert.equal(
    (await api(`/reservations/${timezone.rooms[0].items[0].id}`, user))
      .period_range,
    "Workshop–Review",
  );
});

test("only current room managers may preview/apply room remaps, including group removal", async () => {
  const { room } = await fixture({ periods: names.map((name) => ({ name })) });
  await api("/reservations", user, "POST", {
    ...input(room),
    private: true,
    title: "Private remap test",
  });
  const target = {
    policy: {
      periods: [{ name: "Opening" }, ...names.map((name) => ({ name }))],
    },
  };
  assert.equal(
    (
      await request(`/rooms/${room.id}/period-remap-preview`, editor, "POST", {
        target,
      })
    ).status,
    403,
  );
  const group = randomUUID();
  await query("INSERT INTO `groups` (id,name) VALUES (?,?)", [
    group,
    "Period manager " + group,
  ]);
  await query("INSERT INTO user_groups (user_id,group_id) VALUES (?,?)", [
    editor.id,
    group,
  ]);
  await api(`/rooms/${room.id}/grants`, admin, "PUT", {
    grants: [
      { subject_type: "group", subject_id: group, permission: "manage" },
    ],
  });
  const review = await transition("rooms", room, target, {}, editor);
  assert.equal(review.rooms[0].items[0].title, "Private remap test");
  await query("DELETE FROM user_groups WHERE user_id=? AND group_id=?", [
    editor.id,
    group,
  ]);
  assert.equal(
    (
      await request(`/rooms/${room.id}`, editor, "PUT", {
        name: "Period room",
        policy: target.policy,
        period_remap: approval(review),
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await request(`/rooms/${room.id}/period-remap-preview`, editor, "POST", {
        target,
      })
    ).status,
    403,
  );
});

test("period definitions require unique names, consistent mappings, positive ordered times and at most sixty units", () => {
  for (const definition of [
    [{ name: "One", start: "09:00" }],
    [{ name: "One" }, { name: "one" }],
    [{ name: "A", start: "09:00", end: "09:00" }],
    [{ name: "A", start: "10:00", end: "09:00" }],
    [
      { name: "A", start: "09:00", end: "10:00" },
      { name: "B", start: "09:30", end: "11:00" },
    ],
    Array.from({ length: 61 }, (_, i) => ({ name: "Unit " + i })),
  ])
    assert.throws(() => s.parse(s.policySchema, { periods: definition }));
  assert.equal(s.parse(s.policySchema, { periods: timed }).periods.length, 4);
  assert.equal(
    s.parse(s.policySchema, { periods: names.map((name) => ({ name })) })
      .periods.length,
    4,
  );
});

test("room reordering retains pending approvals, maintenance and private visibility with stable IDs", async () => {
  const { room } = await fixture({
    periods: names.map((name) => ({ name })),
    approvals: true,
  });
  await api("/reservations", user, "POST", {
    ...input(room, 0),
    private: true,
    title: "Private pending",
  });
  await api("/reservations", admin, "POST", {
    ...input(room, 2),
    kind: "maintenance",
    title: "Maintenance",
  });
  const original = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY id",
    [room.id],
  );
  const target = {
    policy: {
      periods: [...names].reverse().map((name) => ({ name })),
      approvals: true,
    },
  };
  const preview = await transition("rooms", room, target);
  assert.equal(preview.can_apply, true);
  assert.equal(
    (await reviewedUpdate("rooms", room, target, preview)).status,
    200,
  );
  const after = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY id",
    [room.id],
  );
  assert.deepEqual(
    after.map((row) => [row.id, row.status, row.kind, row.owner_id]),
    original.map((row) => [row.id, row.status, row.kind, row.owner_id]),
  );
  const pending = after.find((row) => row.status === "pending");
  assert.equal((await api(`/reservations/${pending.id}`, other)).title, "Busy");
  assert.equal(
    (await api(`/reservations/${pending.id}`, other)).period_range,
    "Assembly",
  );
  await api(`/reservations/${pending.id}/approve`, admin, "POST", {
    revision: pending.revision,
  });
  assert.equal(
    (await api(`/reservations/${pending.id}`, user)).status,
    "approved",
  );
});

test("a failure after remap writes rolls back metadata, history, series anchors and audit together", async () => {
  const { area, room } = await fixture({
    periods: names.map((name) => ({ name })),
  });
  await api("/reservations", user, "POST", {
    ...input(room, 0),
    recurrence: { frequency: "daily", count: 2 },
  });
  const target = {
    policy: {
      periods: [{ name: "Opening" }, ...names.map((name) => ({ name }))],
    },
  };
  const preview = await transition("areas", area, target);
  const rows = await query(
    "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY id",
    [room.id],
  );
  const anchors = await query("SELECT * FROM booking_series WHERE id=?", [
    rows[0].series_id,
  ]);
  const audit = await query(
    "SELECT * FROM booking_audit WHERE room_id=? ORDER BY id",
    [room.id],
  );
  const original = s.audit;
  let reached = false;
  s.audit = async (...args) => {
    if (args[4] === "period-remapped") {
      reached = true;
      throw new Error("Synthetic post-write failure");
    }
    return original(...args);
  };
  try {
    assert.equal(
      (await reviewedUpdate("areas", area, target, preview)).status,
      500,
    );
  } finally {
    s.audit = original;
  }
  assert.ok(reached);
  assert.deepEqual(
    await query(
      "SELECT * FROM booking_reservations WHERE room_id=? ORDER BY id",
      [room.id],
    ),
    rows,
  );
  assert.deepEqual(
    await query("SELECT * FROM booking_series WHERE id=?", [rows[0].series_id]),
    anchors,
  );
  assert.deepEqual(
    await query("SELECT * FROM booking_audit WHERE room_id=? ORDER BY id", [
      room.id,
    ]),
    audit,
  );
  assert.equal(
    s.json(
      (await query("SELECT policy FROM booking_areas WHERE id=?", [area.id]))[0]
        .policy,
    ).periods[0].name,
    names[0],
  );
});
test("timed and untimed periods retain identical logical UTC boundaries while actual mappings remain separate", () => {
  const a = periods.windows({ periods: timed }, date, zone),
    b = periods.windows(
      { periods: names.map((name) => ({ name })) },
      date,
      zone,
    );
  assert.deepEqual(
    a.map((p) => [p.start.toUTC().toISO(), p.end.toUTC().toISO()]),
    b.map((p) => [p.start.toUTC().toISO(), p.end.toUTC().toISO()]),
  );
  assert.equal(a[0].start.toUTC().toISO(), "2030-03-18T10:00:00.000Z");
  assert.equal(a[1].end.diff(a[0].start, "minutes").minutes, 2);
  const actual = periods.realWindows({ periods: timed }, date, zone);
  assert.equal(actual[1].start.toUTC().toISO(), "2030-03-18T07:00:00.000Z");
});
test("period notice clocks use the configured booking-day opening and wall-date arithmetic across DST", () => {
  const instant = DateTime.fromISO("2030-03-18T12:00", { zone }).toMillis(),
    now = DateTime.fromISO("2030-03-17T23:59", { zone }).toMillis();
  assert.equal(periods.aheadMinutes({}, instant, now, zone), 1);
  assert.equal(
    periods.aheadMinutes({ periodBookingOpens: "08:00" }, instant, now, zone),
    481,
  );
  const dst = DateTime.fromISO("2027-03-29T12:00", {
      zone: "Europe/London",
    }).toMillis(),
    prior = DateTime.fromISO("2027-03-28T00:00", {
      zone: "Europe/London",
    }).toMillis();
  assert.equal(periods.aheadMinutes({}, dst, prior, "Europe/London"), 1440);
});
test("source period arrays and associative mappings import as logical periods with their duration limit", () => {
  const a = areaPolicy(
    {
      enable_periods: 1,
      periods: JSON.stringify(names),
      max_duration_enabled: 1,
      max_duration_periods: 3,
    },
    [],
    [],
  );
  assert.deepEqual(
    a.periods,
    names.map((name) => ({ name })),
  );
  assert.equal(a.maxDurationPeriods, 3);
  const b = areaPolicy(
    {
      enable_periods: 1,
      periods: JSON.stringify(
        Object.fromEntries(timed.map((p) => [p.name, [p.start, p.end]])),
      ),
    },
    [],
    [],
  );
  assert.deepEqual(b.periods, timed);
  assert.throws(() =>
    areaPolicy(
      { enable_periods: 1, periods: '{"Broken":["09:00",null]}' },
      [],
      [],
    ),
  );
});
test("period calendars split mapped clock gaps, merge adjacent units and refuse untimed iCalendar events", () => {
  const room = {
    policy: {
      periods: [
        { name: "A", start: "08:00", end: "09:00" },
        { name: "B", start: "09:00", end: "09:30" },
        { name: "C", start: "10:00", end: "11:00" },
      ],
    },
    timezone: zone,
  };
  const a = periods.windows(room.policy, date, zone),
    events = periods.calendarIntervals(
      room,
      a[0].start.toMillis(),
      a[2].end.toMillis(),
    );
  assert.equal(events.length, 2);
  assert.equal(events[0].start, "2030-03-18T06:00:00.000Z");
  assert.equal(events[0].end, "2030-03-18T07:30:00.000Z");
  const output = reports.ical([
    {
      id: "unit",
      start: a[0].start.toUTC().toISO(),
      end: a[2].end.toUTC().toISO(),
      period_mode: "timed",
      _calendar_intervals: events,
      title: "Busy",
      room_name: "Room",
      revision: 1,
    },
  ]);
  assert.equal((output.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(!output.includes("DTSTART:20300318T100000Z"));
  assert.throws(
    () => reports.ical([{ period_mode: "untimed" }]),
    (e) => e.status === 400,
  );
});
test("admin area controls persist period definitions and editors gain no area management", async () => {
  const { area, room } = await fixture();
  assert.deepEqual(
    (await api("/rooms", user)).find((r) => r.id === room.id).policy.periods,
    timed,
  );
  assert.equal(
    (
      await request("/areas/" + area.id, editor, "PUT", {
        name: "Denied",
        policy: { periods: [] },
      })
    ).status,
    403,
  );
  const invalid = await request("/areas", admin, "POST", {
    name: "Bad units",
    site: "Review",
    policy: { periods: [{ name: "Bad", start: "10:00", end: "09:00" }] },
  });
  assert.equal(invalid.status, 400);
});
test("one-period writes use complete logical units, ignore clock slot alignment and allow adjacency", async () => {
  const { room } = await fixture({
    forceSlots: true,
    slotMinutes: 30,
    maxDurationMinutes: 1,
    maxDurationPeriods: 2,
  });
  await api("/reservations", user, "POST", input(room, 1));
  await api("/reservations", other, "POST", input(room, 2));
  const rows = await list(room);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].period_range, "Workshop");
  assert.equal(rows[0].period_count, 1);
  assert.equal(rows[0].period_clock_start, "2030-03-18T07:00:00.000Z");
  assert.equal(
    (
      await request("/reservations", user, "POST", {
        ...input(room),
        start: date + "T08:10",
        end: date + "T08:45",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await request("/reservations", user, "POST", {
        ...input(room),
        start: date + "T12:00:30",
      })
    ).status,
    400,
  );
});
test("period maximum duration counts named units and an enabled limit rejects a whole recurring request", async () => {
  const { room } = await fixture({ maxDurationPeriods: 2 });
  const response = await request("/reservations", user, "POST", {
    ...input(room, 0, 2),
    recurrence: { frequency: "daily", count: 3 },
  });
  assert.equal(response.status, 400);
  assert.match(response.text, /maximum number of periods/);
  assert.equal((await list(room)).length, 0);
});
test("period maintenance shares the room lock, rejects partial units and cannot race an employee booking", async () => {
  const { room } = await fixture();
  const malformed = await request("/reservations", admin, "POST", {
    ...input(room),
    start: date + "T12:00:30",
    kind: "maintenance",
  });
  assert.equal(malformed.status, 400);
  const race = await Promise.all([
    request("/reservations", admin, "POST", {
      ...input(room),
      kind: "maintenance",
    }),
    request("/reservations", user, "POST", input(room)),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await list(room)).length, 1);
});
test("period approval uses an explicit grant and the pending reservation continues blocking concurrent writes", async () => {
  const { room } = await fixture({ approvals: true });
  await api("/reservations", user, "POST", input(room, 1));
  const pending = (await list(room))[0];
  assert.equal(pending.status, "pending");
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
  await api("/rooms/" + room.id + "/grants", admin, "PUT", {
    grants: [
      { subject_type: "user", subject_id: other.id, permission: "approve" },
    ],
  });
  const race = await Promise.all([
    request("/reservations/" + pending.id + "/approve", other, "POST", {
      revision: pending.revision,
    }),
    request("/reservations", user, "POST", input(room, 1)),
  ]);
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await list(room))[0].status, "approved");
});
test("simultaneous named-period requests serialize and a recurring conflict lists the date without partial writes", async () => {
  const { room } = await fixture();
  const attempts = await Promise.all([
    request("/reservations", user, "POST", input(room)),
    request("/reservations", other, "POST", input(room)),
  ]);
  assert.deepEqual(attempts.map((x) => x.status).sort(), [200, 409]);
  await api("/reservations", other, "POST", input(room, 1, 1, "2030-03-19"));
  const blocked = await request("/preview", user, "POST", {
    ...input(room, 1),
    recurrence: { frequency: "daily", count: 3 },
  });
  assert.equal(blocked.status, 409, blocked.text);
  assert.ok(blocked.value.conflicts.some((c) => c.date === "2030-03-19"));
  const failed = await request("/reservations", user, "POST", {
    ...input(room, 1),
    recurrence: { frequency: "daily", count: 3 },
  });
  assert.equal(failed.status, 409);
  assert.equal((await list(room)).length, 2);
});
test("period occurrence edits keep other dates and server revision checks reject a stale writer", async () => {
  const { room } = await fixture();
  await api("/reservations", user, "POST", {
    ...input(room, 0),
    recurrence: { frequency: "daily", count: 3 },
  });
  const initial = await list(room);
  const changed = await api("/reservations/" + initial[1].id, user, "PUT", {
    ...input(room, 0, 1, "2030-03-19"),
    revision: initial[1].revision,
    scope: "occurrence",
  });
  const after = await list(room);
  assert.equal(after.length, 3);
  assert.equal(after.filter((x) => x.period_count === 1).length, 2);
  assert.equal(after.filter((x) => x.period_count === 2).length, 1);
  assert.equal(
    (
      await request("/reservations/" + initial[1].id, user, "PUT", {
        ...input(room, 0, 2, "2030-03-19"),
        revision: initial[1].revision,
        scope: "occurrence",
      })
    ).status,
    409,
  );
});
test("private period calendars and exports reveal reserved units while withholding meeting and owner details", async () => {
  const { room } = await fixture();
  await api("/reservations", user, "POST", {
    ...input(room, 0, 1),
    title: "Secret period subject",
    notes: "Private period notes",
    private: true,
  });
  const visible = await list(room, other);
  assert.equal(visible[0].title, "Busy");
  assert.equal(visible[0].period_range, "Assembly–Workshop");
  assert.equal(visible[0].notes, undefined);
  assert.equal(visible[0].owner_id, undefined);
  const csv = await request(
    "/reports?room=" +
      room.id +
      "&start_date=2030-03-18&end_date=2030-03-19&format=csv",
    other,
  );
  assert.equal(csv.status, 200);
  assert.ok(csv.text.includes("Assembly") && csv.text.includes("Workshop"));
  assert.ok(!/Secret period subject|Private period notes/.test(csv.text));
  const ical = await request(
    "/reports?room=" +
      room.id +
      "&start_date=2030-03-18&end_date=2030-03-19&format=ical",
    other,
  );
  assert.equal(ical.status, 200);
  assert.equal((ical.text.match(/BEGIN:VEVENT/g) || []).length, 2);
  assert.ok(ical.text.includes("SUMMARY:Busy"));
  assert.ok(!ical.text.includes("Secret period subject"));
});
test("timed display previews use mapped clocks and untimed displays never claim Available", async (t) => {
  const { room } = await fixture(),
    untimedRoom = await fixture({ periods: names.map((name) => ({ name })) });
  await api("/reservations", user, "POST", {
    ...input(room, 1),
    private: true,
    title: "Do not display",
    notes: "Omit details",
  });
  await api("/reservations", user, "POST", {
    ...input(untimedRoom.room, 1),
    private: true,
    title: "Untimed private title",
  });
  t.mock.timers.enable({
    apis: ["Date"],
    now: Date.parse("2030-03-18T07:15:00Z"),
  });
  try {
    const preview = await request("/rooms/" + room.id + "/display-preview");
    assert.equal(preview.status, 200, preview.text);
    assert.equal(preview.value.data.status, "Busy");
    assert.equal(
      preview.value.data.blocks[0].start,
      "2030-03-18T07:00:00.000Z",
    );
    assert.ok(!/Do not display|Omit details|owner/.test(preview.text));
    const unverified = await request(
      "/rooms/" + untimedRoom.room.id + "/display-preview",
    );
    assert.equal(unverified.status, 200);
    assert.equal(unverified.value.data.status, "Unknown");
    assert.deepEqual(unverified.value.data.blocks, [
      { period_start: "Workshop", period_end: "Workshop" },
    ]);
    assert.equal(unverified.value.data.room, "Period room");
    assert.ok(!unverified.text.includes("Untimed private title"));
    assert.match(unverified.text, /clock times/);
  } finally {
    t.mock.timers.reset();
  }
});
test("updating clock mappings preserves logical reservations and immediately changes timed exports", async () => {
  const { area, room } = await fixture();
  await api("/reservations", user, "POST", input(room, 0));
  const before = (await list(room))[0];
  const future = await api("/areas/" + area.id + "/future");
  assert.equal(future[0].period_range, "Assembly");
  assert.equal(future[0].period_start_date, date);
  const moved = timed.map((p, i) =>
    i ? p : { ...p, start: "07:10", end: "07:45" },
  );
  await api("/areas/" + area.id, admin, "PUT", {
    name: "Remapped periods",
    policy: {
      periods: moved,
      minAdvanceMinutes: null,
      maxAdvanceDays: null,
      minCancelMinutes: null,
      maxCancelDays: null,
    },
    ack_future: future.map((x) => x.id),
  });
  const after = (await list(room))[0];
  assert.equal(after.start, before.start);
  assert.equal(after.end, before.end);
  assert.equal(after.revision, before.revision);
  assert.equal(after.period_clock_start, "2030-03-18T05:10:00.000Z");
});
test("area period reindexing, mode changes and timezone changes cannot bypass booking history with a future acknowledgement", async () => {
  const { area, room } = await fixture();
  await api("/reservations", user, "POST", input(room, 1));
  const initial = (await list(room))[0],
    future = await api("/areas/" + area.id + "/future");
  for (const changes of [
    {
      policy: {
        periods: [
          { name: "New first period", start: "07:00", end: "08:00" },
          ...timed,
        ],
      },
    },
    { policy: { periods: [] } },
    { timezone: "Europe/London" },
  ]) {
    const result = await request("/areas/" + area.id, admin, "PUT", {
      name: "Protected period area",
      ...changes,
      ack_future: future.map((x) => x.id),
    });
    assert.equal(result.status, 409, result.text);
    assert.equal(result.value.period_transition, true);
    const unchanged = (await list(room))[0];
    assert.equal(unchanged.start, initial.start);
    assert.equal(unchanged.period_range, "Workshop");
  }
  await api("/areas/" + area.id, admin, "PUT", {
    name: "Appended period",
    policy: {
      periods: [
        ...timed,
        { name: "Late period", start: "15:00", end: "16:00" },
      ],
    },
    ack_future: future.map((x) => x.id),
  });
  assert.equal((await list(room))[0].start, initial.start);
  assert.equal((await list(room))[0].period_range, "Workshop");
  const cancelled = await api(
    "/reservations/" + initial.id + "/cancel",
    user,
    "POST",
    { revision: initial.revision },
  );
  const history = await request("/areas/" + area.id, admin, "PUT", {
    name: "Retained history",
    policy: { periods: [] },
    ack_future: [],
  });
  assert.equal(history.status, 409);
  assert.equal(history.value.period_transition, true);
});
test("room transitions reject incompatible indexed schedules, permit empty rooms and preserve compatible moves", async () => {
  const { room } = await fixture();
  await api("/reservations", user, "POST", input(room, 1));
  const future = await api("/rooms/" + room.id + "/future"),
    initial = (await list(room))[0];
  const incompatible = await fixture({ periods: [{ name: "Different unit" }] });
  const blocked = await request("/rooms/" + room.id, admin, "PUT", {
    name: "No reindex",
    area_id: incompatible.area.id,
    ack_future: future.map((x) => x.id),
  });
  assert.equal(blocked.status, 409);
  assert.equal(blocked.value.period_transition, true);
  const override = await request("/rooms/" + room.id, admin, "PUT", {
    name: "No bypass",
    policy: { periods: [] },
    ack_future: future.map((x) => x.id),
  });
  assert.equal(override.status, 409);
  const compatible = await fixture();
  await api("/rooms/" + room.id, admin, "PUT", {
    name: "Compatible move",
    area_id: compatible.area.id,
    ack_future: future.map((x) => x.id),
  });
  const moved = (await list(room))[0];
  assert.equal(moved.start, initial.start);
  assert.equal(moved.period_range, "Workshop");
  await api("/rooms/" + incompatible.room.id, admin, "PUT", {
    name: "Empty clock room",
    policy: { periods: [] },
  });
  assert.deepEqual(
    (await api("/rooms", admin)).find((r) => r.id === incompatible.room.id)
      .policy.periods,
    [],
  );
});
test("MRBS period migration rehearses names, owners and source IDs with an idempotent local apply", async () => {
  const source = "period-review-" + randomUUID(),
    start = DateTime.fromISO(date + "T12:01", { zone }).toSeconds(),
    data = {
      source,
      data: {
        areas: [
          {
            id: 1,
            area_name: "Imported period area",
            timezone: zone,
            enable_periods: 1,
            periods: JSON.stringify(names),
          },
        ],
        rooms: [{ id: 1, area_id: 1, room_name: "Imported period room" }],
        entries: [
          {
            id: 1,
            room_id: 1,
            start_time: start,
            end_time: start + 60,
            name: "Imported Workshop",
            create_by: user.email,
            status: 0,
          },
        ],
      },
    };
  const dry = await importExport(admin, data);
  assert.equal(dry.errors.length, 0, JSON.stringify(dry.errors));
  assert.equal(dry.conflicts.length, 0);
  assert.equal(dry.plan.areas[0].policy.periods.length, 4);
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_reservations WHERE source_id=?",
          [source + ":entry:1"],
        )
      )[0].n,
    ),
    0,
  );
  const prior = process.env.BOOKING_IMPORT_APPLY_ENABLED;
  process.env.BOOKING_IMPORT_APPLY_ENABLED = "true";
  try {
    await importExport(admin, data, true);
    await importExport(admin, data, true);
    const repeat = await importExport(admin, data);
    assert.equal(repeat.counts.skipped, 1);
    const row = (
      await s.transaction((conn) =>
        s.listBookings(conn, user, {
          room: repeat.plan.rooms[0].id,
          start_date: date,
          end_date: "2030-03-19",
        }),
      )
    )[0];
    assert.equal(row.period_range, "Workshop");
    assert.equal(row.period_mode, "untimed");
    assert.equal(
      (
        await request(
          "/reports?room=" +
            row.room_id +
            "&start_date=" +
            date +
            "&end_date=2030-03-19&format=ical",
          user,
        )
      ).status,
      400,
    );
  } finally {
    if (prior === undefined) delete process.env.BOOKING_IMPORT_APPLY_ENABLED;
    else process.env.BOOKING_IMPORT_APPLY_ENABLED = prior;
  }
});
test("period mail preserves private Busy text and sends untimed notices without a fictitious calendar attachment", async () => {
  const mapped = await fixture(),
    untimedRoom = await fixture({ periods: names.map((name) => ({ name })) });
  await api("/reservations", user, "POST", {
    ...input(mapped.room, 0, 1),
    title: "Secret mapped mail",
    private: true,
  });
  await api("/reservations", user, "POST", {
    ...input(untimedRoom.room, 2),
    title: "Secret untimed mail",
    private: true,
  });
  const ids = [];
  for (const { room } of [mapped, untimedRoom]) {
    const reservation = (await list(room))[0],
      id = randomUUID();
    ids.push(id);
    await query(
      "INSERT INTO booking_mail_outbox (id,recipient_id,event,reservation_id,created_at) VALUES (?,?,?,?,?)",
      [
        id,
        other.id,
        "period-mail-review",
        reservation.id,
        "2000-01-01 00:00:00",
      ],
    );
  }
  const captured = [];
  await require("../src/booking/mail").deliver({
    sendMail: async (message) => {
      captured.push(message);
      return { accepted: [message.to] };
    },
  });
  const messages = captured.filter(
    (message) =>
      message.to === other.email &&
      message.subject === "Boardroom booking: period-mail-review",
  );
  assert.equal(messages.length, 2);
  for (const message of messages) {
    assert.ok(message.text.startsWith("Busy\n"));
    assert.ok(!/Secret mapped|Secret untimed|T10:0/.test(message.text));
  }
  const plain = messages.find((message) => message.text.includes("Review\n")),
    mappedMessage = messages.find((message) =>
      message.text.includes("Assembly–Workshop"),
    );
  assert.deepEqual(plain.attachments, []);
  assert.equal(
    (mappedMessage.attachments[0].content.match(/BEGIN:VEVENT/g) || []).length,
    2,
  );
  assert.ok(
    !mappedMessage.attachments[0].content.includes("Secret mapped mail"),
  );
  const delivered = await query(
    "SELECT sent_at,attempts FROM booking_mail_outbox WHERE id IN (?,?)",
    ids,
  );
  assert.ok(delivered.every((row) => row.sent_at && row.attempts === 0));
});
