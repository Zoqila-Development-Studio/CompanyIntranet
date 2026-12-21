const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
const { DateTime } = require("luxon");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service"),
  { areaPolicy } = require("../src/booking/importer");
let admin, user, area, room;
before(async () => {
  const actors = [];
  for (const role of ["admin", "user"]) {
    const id = randomUUID();
    await query(
      "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
      [
        id,
        id + "@example.invalid",
        "Policy review",
        "policy-test-only",
        role,
        "active",
      ],
    );
    actors.push({ id, role });
  }
  [admin, user] = actors;
  area = randomUUID();
  room = randomUUID();
  await query(
    "INSERT INTO booking_areas (id,name,site,policy) VALUES (?,?,?,?)",
    [area, "Policy edge review", "Local review", "{}"],
  );
  await query(
    "INSERT INTO booking_rooms (id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [room, area, "Policy edge room", "[]", "{}"],
  );
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id IN (?,?)", [
    admin.id,
    user.id,
  ]);
  await pool.end();
});
const policy = (p) =>
  query("UPDATE booking_rooms SET policy=? WHERE id=?", [
    JSON.stringify(p),
    room,
  ]);
const input = (date, start = "09:00:00", end = "10:00:00") => ({
  room_id: room,
  title: "Policy edge example",
  start: date + "T" + start,
  end: date + "T" + end,
});
test("disabled and negative source limits preserve their exact values, including zero maximum deletion notice", () => {
  const p = areaPolicy(
    {
      morningstarts: 0,
      eveningends: 23,
      eveningends_minutes: 30,
      resolution: 1800,
      min_create_ahead_enabled: 0,
      max_create_ahead_enabled: 0,
      min_delete_ahead_enabled: 1,
      min_delete_ahead_secs: -300,
      max_delete_ahead_enabled: 1,
      max_delete_ahead_secs: 0,
      max_duration_enabled: 0,
    },
    ["I"],
    [],
  );
  assert.equal(p.close, "24:00");
  assert.equal(p.minAdvanceMinutes, null);
  assert.equal(p.maxAdvanceDays, null);
  assert.equal(p.maxDurationMinutes, null);
  assert.equal(p.minCancelMinutes, -5);
  assert.equal(p.maxCancelDays, 0);
});
test("disabled limits permit explicitly allowed historical bookings and second-resolution recurrence retains seconds", async () => {
  await policy({
    minAdvanceMinutes: null,
    maxAdvanceDays: null,
    minCancelMinutes: null,
    maxCancelDays: null,
    maxDurationMinutes: null,
    forceSlots: true,
    slotMinutes: 0.5,
  });
  const first = await s.writeBooking(user, {
    ...input("2025-01-06", "09:00:30", "09:01:00"),
    recurrence: { frequency: "daily", count: 2 },
  });
  const rows = await query(
    "SELECT start_utc_ms FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms",
    [first.series_id],
  );
  assert.equal(rows.length, 2);
  assert.ok(
    rows.every(
      (row) => new Date(Number(row.start_utc_ms)).getUTCSeconds() === 30,
    ),
  );
  await assert.rejects(
    s.writeBooking(user, input("2025-01-08", "09:00:15", "09:01:00")),
    (e) => e.status === 400,
  );
});
test("edit and cancel both enforce the old booking change window, including negative notice", async () => {
  const now = DateTime.now().setZone("Africa/Johannesburg"),
    past = now.minus({ days: 1 }).toISODate();
  await policy({
    minAdvanceMinutes: null,
    maxAdvanceDays: null,
    minCancelMinutes: 0,
    maxCancelDays: null,
  });
  const made = await s.writeBooking(user, input(past));
  await assert.rejects(
    s.writeBooking(
      user,
      { ...input(past, "10:00", "11:00"), revision: 1 },
      made.ids[0],
    ),
    (e) => e.status === 400 && e.message.includes("window"),
  );
  await assert.rejects(
    s.actionBooking(user, made.ids[0], "cancel", { revision: 1 }),
    (e) => e.status === 400,
  );
  await policy({
    minAdvanceMinutes: null,
    maxAdvanceDays: null,
    minCancelMinutes: -3 * 1440,
    maxCancelDays: null,
  });
  await s.actionBooking(user, made.ids[0], "cancel", { revision: 1 });
  await assert.rejects(
    s.writeBooking(user, { ...input(past), revision: 2 }, made.ids[0]),
    (e) => e.status === 409,
  );
});
test("overnight hours are one operating day, and a full-day closing boundary accepts midnight", async () => {
  await policy({
    open: "22:00",
    close: "06:00",
    maxDurationMinutes: null,
    minAdvanceMinutes: null,
    maxAdvanceDays: null,
    weekdays: [5],
    forceSlots: true,
    slotMinutes: 30,
  });
  const overnight = {
    room_id: room,
    title: "Friday overnight",
    start: "2030-01-11T23:00",
    end: "2030-01-12T05:00",
  };
  await s.writeBooking(user, overnight);
  await assert.rejects(
    s.writeBooking(user, {
      ...overnight,
      start: "2030-01-12T05:00",
      end: "2030-01-12T07:00",
    }),
    (e) => e.status === 400,
  );
  const r = {
    timezone: "Africa/Johannesburg",
    policy: { ...s.defaults, open: "22:00", close: "06:00" },
  };
  const window = s.operatingWindow(Date.parse("2030-01-12T05:00:00+02:00"), r);
  assert.equal(window.start.toISODate(), "2030-01-11");
  assert.equal(window.end.toISODate(), "2030-01-12");
  await policy({
    open: "00:00",
    close: "24:00",
    maxDurationMinutes: null,
    minAdvanceMinutes: null,
    maxAdvanceDays: null,
  });
  await s.writeBooking(user, {
    room_id: room,
    title: "Full day",
    start: "2030-01-14T00:00",
    end: "2030-01-15T00:00",
  });
});
test("maximum notice can be measured to start or end, independently of minimum notice", () => {
  const now = Date.now(),
    row = { start_utc_ms: now - 600000, end_utc_ms: now + 600000 },
    r = {
      timezone: "Africa/Johannesburg",
      policy: {
        ...s.defaults,
        minCancelMinutes: -60,
        maxCancelDays: 0,
        measureMaxToStart: false,
      },
    };
  assert.equal(s.withinChangeWindow(row, r, now), false);
  assert.equal(
    s.withinChangeWindow(
      row,
      { ...r, policy: { ...r.policy, measureMaxToStart: true } },
      now,
    ),
    true,
  );
  assert.equal(
    areaPolicy(
      { max_delete_ahead_enabled: 1, max_delete_ahead_secs: 0 },
      ["I"],
      [],
    ).measureMaxToStart,
    false,
  );
});
test("a booker loses reminder authority when current room booking access is removed", async () => {
  await policy({ approvals: true, reminderIntervalMinutes: 0 });
  const made = await s.writeBooking(user, input("2027-08-01"));
  await query("UPDATE booking_rooms SET restricted=TRUE WHERE id=?", [room]);
  await assert.rejects(
    s.actionBooking(user, made.ids[0], "remind", { revision: 1 }),
    (e) => e.status === 403,
  );
});
test("required custom fields never accept inherited object properties", async () => {
  await query("UPDATE booking_rooms SET restricted=FALSE WHERE id=?", [room]);
  await policy({
    maxAdvanceDays: 3660,
    customFields: [{ key: "toString", label: "Required code", required: true }],
  });
  await assert.rejects(
    s.writeBooking(user, input("2030-01-01")),
    (e) => e.status === 400 && /Required code is required/.test(e.message),
  );
  const result = await s.writeBooking(user, {
    ...input("2030-01-01"),
    fields: { toString: "Entered code" },
  });
  assert.equal(result.ids.length, 1);
});

test("repeat policy guards direct writes, previews and atomic multi-room batches", async () => {
  await policy({
    allowRepeats: false,
    maxAdvanceDays: null,
    minAdvanceMinutes: null,
  });
  const date = DateTime.now()
    .setZone("Africa/Johannesburg")
    .plus({ days: 40 })
    .toISODate();
  const repeating = {
    ...input(date),
    recurrence: { frequency: "daily", count: 2 },
  };
  for (const preview of [false, true])
    await assert.rejects(
      s.writeBooking(user, repeating, null, preview),
      (e) => e.status === 403,
    );
  const other = randomUUID();
  await query(
    "INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES (?,?,?,?,?)",
    [
      other,
      area,
      "Repeat batch peer",
      "[]",
      JSON.stringify({ maxAdvanceDays: null, minAdvanceMinutes: null }),
    ],
  );
  const before = (
    await query(
      "SELECT COUNT(*) AS n FROM booking_reservations WHERE room_id IN (?,?)",
      [room, other],
    )
  )[0].n;
  const { writeBatch } = require("../src/booking/batch");
  for (const preview of [false, true])
    await assert.rejects(
      writeBatch(
        user,
        { bookings: [{ ...input(date), room_id: other }, repeating] },
        preview,
      ),
      (e) => e.status === 403,
    );
  assert.equal(
    (
      await query(
        "SELECT COUNT(*) AS n FROM booking_reservations WHERE room_id IN (?,?)",
        [room, other],
      )
    )[0].n,
    before,
  );
  assert.equal((await s.writeBooking(user, input(date))).ids.length, 1);
  await policy({});
});
test("repeat policy uses explicit current room management rather than the editor role", async () => {
  await policy({
    allowRepeats: false,
    maxAdvanceDays: null,
    minAdvanceMinutes: null,
  });
  const editor = { id: randomUUID(), role: "editor" };
  await query(
    "INSERT INTO users(id,email,name,password,role,status) VALUES (?,?,?,?,?,'active')",
    [
      editor.id,
      editor.id + "@example.invalid",
      "Repeat policy editor",
      "local-review-only",
      editor.role,
    ],
  );
  const date = DateTime.now()
    .setZone("Africa/Johannesburg")
    .plus({ days: 50 })
    .toISODate();
  const repeating = {
    ...input(date),
    recurrence: { frequency: "daily", count: 2 },
  };
  await assert.rejects(
    s.writeBooking(editor, repeating),
    (e) => e.status === 403,
  );
  const grant = randomUUID();
  await query(
    "INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES (?,'room',?,'user',?,'manage')",
    [grant, room, editor.id],
  );
  const result = await s.writeBooking(editor, repeating);
  assert.equal(result.ids.length, 2);
  await query("DELETE FROM booking_grants WHERE id=?", [grant]);
  await assert.rejects(
    s.writeBooking(
      editor,
      {
        ...repeating,
        start: DateTime.fromISO(repeating.start).plus({ days: 10 }).toISO(),
        end: DateTime.fromISO(repeating.end).plus({ days: 10 }).toISO(),
      },
      null,
      true,
    ),
    (e) => e.status === 403,
  );
  await query("UPDATE users SET status='inactive' WHERE id=?", [editor.id]);
  await policy({});
});
