const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("crypto");
if (
  !/review|test/.test(process.env.DB_NAME || "") ||
  !["localhost", "127.0.0.1"].includes(process.env.DB_HOST || "localhost")
)
  throw Error("Use an isolated local review/test database");
const { query, pool } = require("../src/database/connection");
const {
  importExport,
  areaPolicy,
  recurrence,
} = require("../src/booking/importer");
let admin;
before(async () => {
  admin = { id: randomUUID(), role: "admin" };
  await query(
    "INSERT INTO users (id,email,name,password,role,status) VALUES (?,?,?,?,?,?)",
    [
      admin.id,
      admin.id + "@example.invalid",
      "Migration review",
      "test-only",
      "admin",
      "active",
    ],
  );
});
after(async () => {
  await query("UPDATE users SET status='inactive' WHERE id=?", [admin.id]);
  await pool.end();
});
const seconds = (s) => Date.parse(s) / 1000;
test("MRBS area settings and relative monthly exceptions map to native policy/rules", () => {
  const p = areaPolicy(
    {
      morningstarts: 7,
      eveningends: 17,
      resolution: 1800,
      approval_enabled: 1,
      max_per_week_enabled: 1,
      max_per_week: 5,
      confirmed_default: 1,
      times_along_top: 1,
    },
    ["I"],
    [{ key: "Department", label: "Department", hidden: true, required: false }],
  );
  assert.equal(p.open, "07:00");
  assert.equal(p.close, "17:30");
  assert.equal(p.approvals, true);
  assert.equal(p.timesAlongTop, true);
  assert.equal(areaPolicy({}, [], []).timesAlongTop, false);
  assert.equal(p.quotas.week.count, 5);
  assert.equal(p.customFields[0].key, "Department");
  const rep = {
    id: 1,
    rep_type: 3,
    rep_interval: 1,
    month_relative: "-1FR",
    start_time: seconds("2030-01-25T08:00:00Z"),
    end_time: seconds("2030-01-25T09:00:00Z"),
    end_date: seconds("2030-03-29T08:00:00Z"),
  };
  const rule = recurrence(rep, "Africa/Johannesburg", [
    { repeat_id: 1, start_time: rep.start_time },
    { repeat_id: 1, start_time: rep.end_date },
  ]);
  assert.equal(rule.frequency, "monthly");
  assert.deepEqual(rule.nthWeekday, { nth: -1, day: 5 });
  assert.equal(rule.count, 3);
  assert.deepEqual(rule.exceptions, ["2030-02-22"]);
  assert.deepEqual(rule.anchor, {
    start: "2030-01-25T08:00:00.000Z",
    end: "2030-01-25T09:00:00.000Z",
  });
});
test("data-only source import preserves custom fields/UTC/source IDs and reruns do not duplicate", async () => {
  process.env.BOOKING_IMPORT_APPLY_ENABLED = "true";
  const input = {
    source: "test-" + randomUUID(),
    owners: { "": admin.id },
    data: {
      areas: [
        { id: 1, area_name: "Migration test", timezone: "Africa/Johannesburg" },
      ],
      rooms: [{ id: 1, area_id: 1, room_name: "Imported test", capacity: 6 }],
      entries: [
        {
          id: 1,
          room_id: 1,
          create_by: "",
          name: "Imported",
          Department: "Review",
          type: "I",
          start_time: seconds("2030-01-01T07:00:00Z"),
          end_time: seconds("2030-01-01T08:00:00Z"),
        },
      ],
      repeats: [],
    },
  };
  const first = await importExport(admin, input, true);
  assert.equal(first.counts.bookings, 1);
  const row = (
    await query("SELECT * FROM booking_reservations WHERE source_id=?", [
      input.source + ":entry:1",
    ])
  )[0];
  assert.equal(Number(row.start_utc_ms), Date.parse("2030-01-01T07:00:00Z"));
  assert.equal(
    (typeof row.fields === "string" ? JSON.parse(row.fields) : row.fields)
      .Department,
    "Review",
  );
  const next = await importExport(admin, input, true);
  assert.equal(next.counts.skipped, 1);
  assert.equal(
    Number(
      (
        await query(
          "SELECT COUNT(*) n FROM booking_reservations WHERE source_id=?",
          [input.source + ":entry:1"],
        )
      )[0].n,
    ),
    1,
  );
});
test("missing owners and period exports report explicit blockers without writing", async () => {
  const source = "blocked-" + randomUUID();
  const report = await importExport(admin, {
    source,
    data: {
      areas: [{ id: 1, area_name: "Period room", enable_periods: 1 }],
      entries: [{ id: 1, create_by: "unknown" }],
    },
  });
  assert.equal(report.errors.length, 1);
  assert.equal(report.unmatched.length, 1);
  assert.equal(
    Number(
      (
        await query("SELECT COUNT(*) n FROM booking_areas WHERE source_id=?", [
          source + ":area:1",
        ])
      )[0].n,
    ),
    0,
  );
});

const fixture = () => ({
  source: "validation-" + randomUUID(),
  owners: { source: admin.id },
  data: {
    areas: [{ id: 1, area_name: "Validation" }],
    rooms: [{ id: 1, area_id: 1, room_name: "Validation" }],
    entries: [
      {
        id: 1,
        room_id: 1,
        create_by: "source",
        name: "Validation",
        start_time: seconds("2030-01-01T07:00Z"),
        end_time: seconds("2030-01-01T08:00Z"),
      },
    ],
    repeats: [],
  },
});
test("source validation rejects duplicate IDs and prototype-shaped identities before mapping or writes", async () => {
  for (const value of [
    "__proto__",
    "constructor",
    0,
    -1,
    "01",
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    const input = fixture();
    input.data.areas[0].id = value;
    const result = await importExport(admin, input);
    assert.equal(result.errors.length, 1);
    assert.equal(result.plan.areas.length, 0);
    await assert.rejects(
      importExport(admin, input, true),
      (e) => e.status === 409,
    );
  }
  const input = fixture();
  input.data.entries.push({ ...input.data.entries[0], id: "1" });
  const result = await importExport(admin, input);
  assert.match(result.errors[0].error, /Duplicate/);
  assert.equal(result.counts.bookings, 0);
  assert.equal(
    Number(
      (
        await query("SELECT COUNT(*) n FROM booking_areas WHERE source_id=?", [
          input.source + ":area:1",
        ])
      )[0].n,
    ),
    0,
  );
});
test("export envelopes reject unsupported tables, ambiguous aliases, malformed rows and truncated source namespaces", async () => {
  for (const input of [
    null,
    [],
    { data: [] },
    { data: null },
    { data: false },
    { data: { users: [] } },
    { data: { participants: [] } },
    { data: { areas: [], mrbs_area: [] } },
    { data: { areas: [null] } },
    { source: "x".repeat(61) },
    { owners: [] },
    { owners: { source: "" } },
    { passwords: [] },
  ])
    await assert.rejects(importExport(admin, input), (e) => e.status === 400);
});
test("dry run reports invalid metadata, text and timestamps instead of leaving database failures for apply", async () => {
  for (const change of [
    (x) => (x.data.rooms[0].capacity = -1),
    (x) => (x.data.rooms[0].room_name = "x".repeat(121)),
    (x) => (x.data.entries[0].name = "x".repeat(201)),
    (x) => (x.data.entries[0].description = { bad: true }),
    (x) => (x.data.entries[0].start_time = Infinity),
    (x) => (x.data.entries[0].start_time = 0.25),
    (x) => (x.data.entries[0].end_time = 1e13),
    (x) => (x.data.entries[0].Department = { nested: true }),
  ]) {
    const input = fixture();
    change(input);
    const result = await importExport(admin, input);
    assert.ok(result.errors.length);
    await assert.rejects(
      importExport(admin, input, true),
      (e) => e.status === 409,
    );
  }
});
test("series references must resolve to the same room and owner mapping never uses inherited keys", async () => {
  const input = fixture();
  input.data.rooms.push({ id: 2, area_id: 1, room_name: "Other" });
  input.data.repeats = [
    {
      id: 1,
      room_id: 2,
      create_by: "source",
      rep_type: 1,
      rep_interval: 1,
      start_time: input.data.entries[0].start_time,
      end_time: input.data.entries[0].end_time,
      end_date: seconds("2030-01-02T07:00Z"),
    },
  ];
  input.data.entries[0].repeat_id = 1;
  assert.ok(
    (await importExport(admin, input)).errors.some((e) =>
      /room differs/.test(e.error),
    ),
  );
  const inherited = fixture();
  inherited.data.entries[0].create_by = "constructor";
  assert.equal((await importExport(admin, inherited)).unmatched.length, 1);
  const mapped = fixture();
  mapped.data.entries[0].create_by = "constructor";
  mapped.owners = { constructor: admin.id };
  assert.equal((await importExport(admin, mapped)).counts.bookings, 1);
});
test("overlap sweep catches nested and unordered intervals while retaining exact adjacency", async () => {
  const input = fixture(),
    first = input.data.entries[0];
  input.data.entries = [
    {
      ...first,
      id: 3,
      start_time: first.start_time + 1800,
      end_time: first.start_time + 2400,
    },
    {
      ...first,
      id: 2,
      start_time: first.start_time + 600,
      end_time: first.start_time + 1200,
    },
    first,
    {
      ...first,
      id: 4,
      start_time: first.end_time,
      end_time: first.end_time + 3600,
    },
  ];
  const result = await importExport(admin, input);
  assert.equal(result.conflicts.length, 2);
  assert.ok(!result.conflicts.some((c) => c.source_id.endsWith(":4")));
  await assert.rejects(
    importExport(admin, input, true),
    (e) => e.status === 409,
  );
});
test("numeric flags in JSON string exports retain disabled values instead of treating zero as true", async () => {
  const p = areaPolicy(
    {
      approval_enabled: "0",
      private_default: "0",
      private_mandatory: "0",
      confirmation_enabled: "0",
      confirmed_default: "0",
      reminders_enabled: "0",
      max_per_week_enabled: "0",
      max_per_week: 5,
    },
    ["I"],
    [],
  );
  for (const key of [
    "approvals",
    "privateDefault",
    "privateMandatory",
    "confirmationEnabled",
    "confirmedDefault",
    "remindersEnabled",
  ])
    assert.equal(p[key], false);
  assert.deepEqual(p.quotas, {});
  const input = fixture();
  input.data.areas[0].enable_periods = "0";
  input.data.areas[0].disabled = "0";
  input.data.rooms[0].disabled = "0";
  const result = await importExport(admin, input);
  assert.equal(result.errors.length, 0);
  assert.equal(result.plan.areas[0].active, true);
  assert.equal(result.plan.rooms[0].active, true);
});
test("MRBS month-31 materialized dates reconcile with the original rule including short months", () => {
  const rep = {
    id: 1,
    rep_type: 3,
    rep_interval: 1,
    month_absolute: 31,
    start_time: seconds("2030-01-31T07:00Z"),
    end_time: seconds("2030-01-31T08:00Z"),
    end_date: seconds("2030-05-31T07:00Z"),
  };
  const rule = recurrence(
    rep,
    "Africa/Johannesburg",
    ["2030-01-31", "2030-02-28", "2030-03-31", "2030-04-30", "2030-05-31"].map(
      (day) => ({ repeat_id: 1, start_time: seconds(day + "T07:00Z") }),
    ),
  );
  assert.equal(rule.count, 5);
  assert.deepEqual(rule.exceptions, []);
  assert.equal(rule.overflow, "clamp");
});
