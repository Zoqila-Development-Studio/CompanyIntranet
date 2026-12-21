const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { DateTime } = require("luxon");
const s = require("../src/booking/service");
const { pool } = require("../src/database/connection");
const { alignmentMode, roundRange } = require("../src/booking/slot-rounding");
after(() => pool.end());
const room = (policy = {}, timezone = "Africa/Johannesburg") => ({
  timezone,
  policy: { ...s.defaults, ...policy },
});
const range = (r, start, end) => ({
  start: DateTime.fromISO(start, { zone: r.timezone }).toMillis(),
  end: DateTime.fromISO(end, { zone: r.timezone }).toMillis(),
});
const normalize = (r, start, end) =>
  roundRange(range(r, start, end), r, s.operatingWindow);
const local = (r, value) =>
  [value.start, value.end].map((time) =>
    DateTime.fromMillis(time, { zone: r.timezone }).toFormat(
      "yyyy-MM-dd HH:mm:ss ZZ",
    ),
  );
test("alignment modes preserve existing free entry and explicit legacy strict policy", () => {
  assert.equal(alignmentMode({}), "free");
  assert.equal(alignmentMode({ slotAlignment: "round" }), "round");
  assert.equal(alignmentMode({ slotAlignment: "strict" }), "strict");
  assert.equal(
    alignmentMode({ forceSlots: true, slotAlignment: "round" }),
    "strict",
  );
});
test("outward rounding follows the configured opening phase without mutating the original interval", () => {
  const r = room({ open: "08:10", close: "16:30", slotMinutes: 20 });
  const original = Object.freeze(
    range(r, "2030-03-18T09:07", "2030-03-18T09:33"),
  );
  assert.deepEqual(local(r, roundRange(original, r, s.operatingWindow)), [
    "2030-03-18 08:50:00 +02:00",
    "2030-03-18 09:50:00 +02:00",
  ]);
  assert.equal(
    DateTime.fromMillis(original.start, { zone: r.timezone }).minute,
    7,
  );
});
test("aligned intervals remain exact and an aligned zero duration becomes one whole slot", () => {
  const r = room({ open: "08:00", slotMinutes: 20 });
  assert.deepEqual(
    normalize(r, "2030-03-18T09:20", "2030-03-18T09:40"),
    range(r, "2030-03-18T09:20", "2030-03-18T09:40"),
  );
  assert.deepEqual(
    normalize(r, "2030-03-18T09:20", "2030-03-18T09:20"),
    range(r, "2030-03-18T09:20", "2030-03-18T09:40"),
  );
});
test("whole-second and sub-minute slots retain their exact UTC boundaries", () => {
  const r = room({ open: "08:00", slotMinutes: 0.5 });
  assert.deepEqual(
    normalize(r, "2030-03-18T09:00:31", "2030-03-18T09:00:59"),
    range(r, "2030-03-18T09:00:30", "2030-03-18T09:01:00"),
  );
});
test("overnight post-midnight ranges use the previous operating date", () => {
  const r = room({ open: "21:00", close: "02:00", slotMinutes: 20 });
  assert.deepEqual(
    local(r, normalize(r, "2030-03-19T01:07", "2030-03-19T01:33")),
    ["2030-03-19 01:00:00 +02:00", "2030-03-19 01:40:00 +02:00"],
  );
});
test("repeated local hours keep the requested UTC fold instead of silently switching offsets", () => {
  const r = room(
    { open: "00:00", close: "04:00", slotMinutes: 20 },
    "Europe/London",
  );
  for (const offset of ["+01:00", "+00:00"]) {
    const result = normalize(
      r,
      "2030-10-27T01:07" + offset,
      "2030-10-27T01:33" + offset,
    );
    assert.deepEqual(local(r, result), [
      "2030-10-27 01:00:00 " + offset,
      "2030-10-27 01:40:00 " + offset,
    ]);
  }
});
test("inverted or invalid timestamps are rejected before quantization", () => {
  const r = room();
  assert.throws(
    () => normalize(r, "2030-03-18T09:33", "2030-03-18T09:07"),
    /valid timestamps/,
  );
  assert.throws(
    () => roundRange({ start: NaN, end: Date.now() }, r, s.operatingWindow),
    /valid timestamps/,
  );
});
test("spring and non-hour DST transitions follow the same elapsed UTC slots as the native calendar", () => {
  const london = room(
    { open: "00:00", close: "04:00", slotMinutes: 20 },
    "Europe/London",
  );
  assert.deepEqual(
    local(
      london,
      normalize(london, "2030-03-31T00:47+00:00", "2030-03-31T02:07+01:00"),
    ),
    ["2030-03-31 00:40:00 +00:00", "2030-03-31 02:20:00 +01:00"],
  );
  const lordHowe = room(
    { open: "00:00", close: "04:00", slotMinutes: 20 },
    "Australia/Lord_Howe",
  );
  assert.deepEqual(
    local(
      lordHowe,
      normalize(lordHowe, "2030-10-06T02:37+11:00", "2030-10-06T03:03+11:00"),
    ),
    ["2030-10-06 02:30:00 +11:00", "2030-10-06 03:10:00 +11:00"],
  );
});
