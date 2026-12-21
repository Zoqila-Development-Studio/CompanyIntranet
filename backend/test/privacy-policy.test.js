const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
if (
  !/test|review/.test(process.env.DB_NAME || "") ||
  !["127.0.0.1", "localhost"].includes(process.env.DB_HOST)
) throw Error("Use an isolated local privacy-policy database");
const { query, pool } = require("../src/database/connection");
const s = require("../src/booking/service");
const { areaPolicy } = require("../src/booking/importer");
let admin, employee, manager, viewer, area, room;
const basePolicy = {
  open: "00:00", close: "24:00", minAdvanceMinutes: null,
  maxAdvanceDays: null, maxDurationMinutes: null,
};
const policy = (value) => query("UPDATE booking_rooms SET policy=? WHERE id=?", [
  JSON.stringify({ ...basePolicy, ...value }), room,
]);
const input = (day = 1) => ({
  room_id: room, title: "Privacy policy reservation", type: "Internal",
  start: `2032-01-${String(day).padStart(2, "0")}T09:00:00`,
  end: `2032-01-${String(day).padStart(2, "0")}T10:00:00`,
});
const raw = async (id) => (await query("SELECT * FROM booking_reservations WHERE id=?", [id]))[0];
before(async () => {
  const actors = [];
  for (const role of ["admin", "user", "editor", "user"]) {
    const actor = { id: randomUUID(), role };
    await query("INSERT INTO users(id,email,name,password,role,status) VALUES(?,?,?,?,?,'active')", [
      actor.id, actor.id + "@example.invalid", "Privacy policy fixture", "test-only", role,
    ]);
    actors.push(actor);
  }
  [admin, employee, manager, viewer] = actors;
  area = randomUUID(); room = randomUUID();
  await query("INSERT INTO booking_areas(id,name,site,policy) VALUES(?,?,?,?)", [area, "Privacy policy area", "Owned test", "{}"]);
  await query("INSERT INTO booking_rooms(id,area_id,name,equipment,policy) VALUES(?,?,?,?,?)", [room, area, "Privacy policy room", "[]", "{}"]);
  await query("INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'room',?,'user',?,'manage')", [randomUUID(), room, manager.id]);
});
after(async () => {
  for (const actor of [admin, employee, manager, viewer].filter(Boolean))
    await query("UPDATE users SET status='inactive' WHERE id=?", [actor.id]);
  if (area) await query("UPDATE booking_areas SET active=0,restricted=1 WHERE id=?", [area]);
  await pool.end();
});

// Explicit source handler oracle: enabled, mandatory, default, administrator,
// submitted, expected. This includes mandatory-public and disabled-private.
const cases = [
  [1,0,0,0,0,0],[1,0,0,0,1,1],[1,0,1,0,0,0],[1,0,1,0,1,1],
  [1,0,0,1,0,0],[1,0,0,1,1,1],[1,0,1,1,0,0],[1,0,1,1,1,1],
  [1,1,0,0,0,0],[1,1,0,0,1,0],[1,1,1,0,0,1],[1,1,1,0,1,1],
  [1,1,0,1,0,0],[1,1,0,1,1,1],[1,1,1,1,0,0],[1,1,1,1,1,1],
  [0,0,0,0,0,0],[0,0,0,0,1,0],[0,0,1,0,0,0],[0,0,1,0,1,0],
  [0,0,0,1,0,0],[0,0,0,1,1,0],[0,0,1,1,0,0],[0,0,1,1,1,0],
  [0,1,0,0,0,0],[0,1,0,0,1,0],[0,1,1,0,0,1],[0,1,1,0,1,1],
  [0,1,0,1,0,0],[0,1,0,1,1,0],[0,1,1,1,0,1],[0,1,1,1,1,1],
];
test("all 32 MRBS enabled/mandatory/default/administrator/submission cases persist the source flag", async () => {
  for (const [enabled, mandatory, defaultValue, administrator, submitted, expected] of cases) {
    await policy({ privateEnabled: !!enabled, privateMandatory: !!mandatory, privateDefault: !!defaultValue });
    const created = await s.writeBooking(administrator ? admin : employee, { ...input(), private: !!submitted });
    assert.equal(!!(await raw(created.ids[0])).private, !!expected,
      JSON.stringify({ enabled, mandatory, defaultValue, administrator, submitted }));
    await query("UPDATE booking_reservations SET status='cancelled' WHERE id=?", [created.ids[0]]);
  }
});

test("native omitted settings retain employee choice and an explicit manager can override the mandatory default", async () => {
  await policy({ privateMandatory: true, privateDefault: false });
  const managed = await s.writeBooking(manager, { ...input(2), private: true });
  assert.equal(!!(await raw(managed.ids[0])).private, true);
  await policy({ privateDefault: true });
  const omitted = await s.writeBooking(employee, input(3));
  assert.equal(!!(await raw(omitted.ids[0])).private, true);
});

test("changing an effective override preserves raw privacy and does not grant booking detail access", async () => {
  await policy({});
  const created = await s.writeBooking(employee, { ...input(4), private: true });
  for (const [override, expected] of [["public", false], ["private", true], ["none", true]]) {
    await policy({ privateOverride: override });
    const r = await s.room(pool, room), row = await raw(created.ids[0]);
    assert.equal(!!row.private, true);
    const owner = s.redacted(row, await s.permissions(pool, employee, r), employee, r);
    assert.equal(owner.private, expected);
    assert.equal(owner.stored_private, true);
    const busy = s.redacted(row, await s.permissions(pool, viewer, r), viewer, r);
    assert.equal(busy.title, "Busy");
    assert.equal(Object.hasOwn(busy, "stored_private"), false);
    assert.equal(Object.hasOwn(busy, "notes"), false);
  }
});

test("preserved recurrence edits apply the current mandatory-public rule to all occurrences", async () => {
  await policy({});
  const created = await s.writeBooking(employee, {
    ...input(5), private: true, recurrence: { frequency: "daily", count: 2 },
  });
  const rows = await query("SELECT * FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms,id", [created.series_id]);
  await policy({ privateMandatory: true, privateDefault: false });
  await s.writeBooking(employee, {
    ...input(5), private: true, title: "Updated without replacing dates",
    revision: rows[0].revision, scope: "series", preserve_schedule: true,
    series_revision: s.seriesRevision(rows),
  }, rows[0].id);
  const after = await query("SELECT * FROM booking_reservations WHERE series_id=? ORDER BY start_utc_ms,id", [created.series_id]);
  assert.equal(after.length, 2);
  assert.deepEqual(after.map(row => !!row.private), [false, false]);
  assert.deepEqual(after.map(row => String(row.start_utc_ms)), rows.map(row => String(row.start_utc_ms)));
});

test("employee search includes permitted custom values after redaction and excludes hidden/internal values", async () => {
  await policy({ customFields: [
    { key: "public_note", label: "Project", required: false },
    { key: "hidden_note", label: "Hidden", required: false, hidden: true },
  ] });
  await query("INSERT INTO booking_grants(id,scope_type,scope_id,subject_type,subject_id,permission) VALUES(?,'room',?,'user',?,'details')", [randomUUID(), room, viewer.id]);
  const created = await s.writeBooking(employee, { ...input(7), fields: {
    public_note: "VISIBLE_PROJECT_NEEDLE", hidden_note: "HIDDEN_PROJECT_NEEDLE",
  } });
  // Internal calendar metadata must never become a search oracle.
  await query("UPDATE booking_reservations SET fields=JSON_SET(fields,'$.__source_marker',?) WHERE id=?", ["INTERNAL_NEEDLE", created.ids[0]]);
  const search = async (actor, term) => s.listBookings(pool, actor, {
    room_id: room, start: "2032-01-01T00:00:00Z", end: "2032-02-01T00:00:00Z", search: term,
  });
  assert.equal((await search(viewer, "VISIBLE_PROJECT_NEEDLE")).length, 1);
  assert.equal((await search(viewer, "HIDDEN_PROJECT_NEEDLE")).length, 0);
  assert.equal((await search(viewer, "INTERNAL_NEEDLE")).length, 0);
  assert.equal((await search(employee, "HIDDEN_PROJECT_NEEDLE")).length, 1);
  await query("DELETE FROM booking_grants WHERE scope_type='room' AND scope_id=? AND subject_id=? AND permission='details'", [room, viewer.id]);
  assert.equal((await search(viewer, "VISIBLE_PROJECT_NEEDLE")).length, 0);
});

test("MRBS area import maps privacy enabled explicitly, including string zero and the source disabled default", () => {
  for (const [source, expected] of [[undefined,false],["0",false],[0,false],["1",true],[1,true]]) {
    const mapped = areaPolicy({ private_enabled: source }, [], []);
    assert.equal(mapped.privateEnabled, expected);
    assert.equal(s.policySchema.safeParse(mapped).success, true);
  }
});
