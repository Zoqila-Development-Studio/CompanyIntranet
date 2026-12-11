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
after(() => pool.end());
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
    },
    ["I"],
    [{ key: "Department", label: "Department", hidden: true, required: false }],
  );
  assert.equal(p.open, "07:00");
  assert.equal(p.close, "17:00");
  assert.equal(p.approvals, true);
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
