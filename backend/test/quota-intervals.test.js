const { test } = require("node:test");
const assert = require("node:assert/strict");
const { windows, usage } = require("../src/booking/quota-intervals");
const time = (value) => Date.parse(value);
const entry = (start, end, extra = {}) => ({
  start: time(start),
  end: time(end),
  type: "Internal",
  ...extra,
});

test("quota windows include each touched civil interval and exclude the exact ending boundary", () => {
  const rows = [entry("2030-12-31T23:00Z", "2031-01-02T00:00Z")];
  for (const interval of ["day", "week", "month", "year"])
    assert.equal(
      windows(rows, interval, "UTC", 0).length,
      interval === "week" ? 1 : 2,
    );
  const days = windows(rows, "day", "UTC");
  assert.deepEqual(
    days.map((window) => usage(rows, window)),
    [
      { count: 1, milliseconds: 3600000 },
      { count: 1, milliseconds: 86400000 },
    ],
  );
  assert.equal(
    usage([entry("2030-12-30T00:00Z", "2030-12-31T00:00Z")], days[0]).count,
    0,
  );
});
test("quota windows honor all seven configured week starts", () => {
  const rows = [entry("2030-01-06T12:00Z", "2030-01-06T13:00Z")];
  for (let start = 0; start < 7; start++) {
    const window = windows(rows, "week", "UTC", start)[0];
    assert.equal(new Date(window.start).getUTCDay(), start);
    assert.equal(window.end - window.start, 7 * 86400000);
  }
});
test("civil duration uses actual elapsed time across spring, fold and half-hour DST changes", () => {
  for (const [date, end, zone, hours] of [
    ["2030-03-31T00:00+00:00", "2030-04-01T00:00+01:00", "Europe/London", 23],
    ["2030-10-27T00:00+01:00", "2030-10-28T00:00+00:00", "Europe/London", 25],
    [
      "2030-10-06T00:00+10:30",
      "2030-10-07T00:00+11:00",
      "Australia/Lord_Howe",
      23.5,
    ],
  ]) {
    const rows = [entry(date, end)],
      result = windows(rows, "day", zone);
    assert.equal(result.length, 1);
    assert.equal(usage(rows, result[0]).milliseconds, hours * 3600000);
  }
});
test("future quotas include only remaining ongoing time and no historical proposal", () => {
  const rows = [entry("2030-01-01T11:00Z", "2030-01-01T13:00Z")],
    now = time("2030-01-01T12:00Z");
  const result = windows(rows, "future", "UTC", 0, now);
  assert.deepEqual(usage(rows, result[0]), { count: 1, milliseconds: 3600000 });
  assert.deepEqual(
    windows(
      [entry("2030-01-01T10:00Z", "2030-01-01T12:00Z")],
      "future",
      "UTC",
      0,
      now,
    ),
    [],
  );
});
test("independent type exemptions apply to each intersecting record; period entries only consume counts", () => {
  const rows = [
    entry("2030-01-01T09:00Z", "2030-01-01T10:00Z", { type: "Count exempt" }),
    entry("2030-01-01T10:00Z", "2030-01-01T11:00Z", {
      type: "Duration exempt",
    }),
    entry("2030-01-01T12:00Z", "2030-01-01T12:01Z", { period: true }),
  ];
  assert.deepEqual(
    usage(
      rows,
      windows(rows, "day", "UTC")[0],
      ["Count exempt"],
      ["Duration exempt"],
    ),
    { count: 2, milliseconds: 3600000 },
  );
});
test("overlapping recurrence proposals aggregate once per record and windows are unique and sorted", () => {
  const rows = [
    entry("2030-02-02T09:00Z", "2030-02-02T10:00Z"),
    entry("2030-02-01T09:00Z", "2030-02-01T10:00Z"),
  ];
  const result = windows(rows, "month", "Africa/Johannesburg");
  assert.equal(result.length, 1);
  assert.deepEqual(usage(rows, result[0]), { count: 2, milliseconds: 7200000 });
  assert.equal(
    new Date(
      windows(rows, "day", "Africa/Johannesburg")[0].start,
    ).toISOString(),
    "2030-01-31T22:00:00.000Z",
  );
});
