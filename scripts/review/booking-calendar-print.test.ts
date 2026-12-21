import { test } from "node:test";
import assert from "node:assert/strict";
import { calendarPrintEntries } from "../../src/components/booking-calendar-print.ts";
import type { BookingRoom, Reservation } from "../../src/lib/booking-api.ts";
const room = (id = "r", extra = {}) =>
  ({
    id,
    name: "North",
    site: "Main",
    area_name: "Offices",
    timezone: "Africa/Johannesburg",
    permissions: { availability: true },
    policy: { open: "08:00", close: "18:00" },
    ...extra,
  }) as BookingRoom;
const row = (id: string, extra = {}) =>
  ({
    id,
    room_id: "r",
    title: "Planning",
    start: "2030-03-18T07:00:00Z",
    end: "2030-03-18T08:00:00Z",
    status: "approved",
    type: "Internal",
    ...extra,
  }) as Reservation;
test("print projection respects room access, current activation, reserved status and exact selection", () => {
  const rows = [
    row("yes"),
    row("cancelled", { status: "cancelled" }),
    row("rejected", { status: "rejected" }),
    row("old", { status: "superseded" }),
    row("other-room", { room_id: "other" }),
    row("other-date", { start: "2030-03-19T07:00Z", end: "2030-03-19T08:00Z" }),
  ];
  assert.equal(calendarPrintEntries([room()], rows, ["2030-03-18"]).length, 1);
  for (const extra of [
    { permissions: { availability: false } },
    { active: false },
    { active: 0 },
    { area_active: false },
    { area_active: 0 },
  ])
    assert.deepEqual(
      calendarPrintEntries([room("r", extra)], rows, ["2030-03-18"]),
      [],
    );
});
test("Busy projection contains reserved time only and never copies owner, notes or hidden states", () => {
  const value = calendarPrintEntries(
    [room()],
    [
      row("private", {
        title: "Busy",
        notes: "SECRET",
        owner_id: "SECRET",
        type: "SECRET",
        status: "pending",
        confirmed: false,
        series_id: "SECRET",
      }),
    ],
    ["2030-03-18"],
  )[0];
  assert.equal(value.title, "Busy");
  assert.equal(value.type, "Reserved");
  assert.equal(value.state, "");
  assert.ok(value.range.includes("9:00"));
  assert.equal(JSON.stringify(value).includes("SECRET"), false);
  assert.deepEqual(
    Object.keys(value).sort(),
    [
      "date",
      "room",
      "area",
      "timezone",
      "range",
      "title",
      "type",
      "state",
    ].sort(),
  );
});
test("multi-day rows are printed once, use their room timezone and preserve visible pending type text", () => {
  const values = calendarPrintEntries(
    [room()],
    [
      row("multi", {
        start: "2030-03-18T07:00Z",
        end: "2030-03-19T10:00Z",
        status: "pending",
        confirmed: false,
        series_id: "series",
        type: "External",
      }),
    ],
    ["2030-03-18", "2030-03-19"],
  );
  assert.equal(values.length, 1);
  assert.equal(values[0].timezone, "Africa/Johannesburg");
  assert.equal(values[0].type, "External");
  assert.equal(values[0].state, "Pending approval / Tentative / Recurring");
  assert.ok(values[0].range.includes("19"));
});
test("ordinary print follows operating windows; search prints the matched civil day", () => {
  const outside = row("late", {
    start: "2030-03-18T20:00Z",
    end: "2030-03-18T21:00Z",
  });
  assert.deepEqual(
    calendarPrintEntries([room()], [outside], ["2030-03-18"]),
    [],
  );
  assert.equal(
    calendarPrintEntries([room()], [outside], ["2030-03-18"], true).length,
    1,
  );
  const boundary = row("boundary", {
    start: "2030-03-18T16:00Z",
    end: "2030-03-18T17:00Z",
  });
  assert.deepEqual(
    calendarPrintEntries([room()], [boundary], ["2030-03-18"]),
    [],
  );
});
test("periods keep their named range and maintenance labels without exposing metadata", () => {
  const v = calendarPrintEntries(
    [room()],
    [
      row("period", {
        period_mode: "untimed",
        period_range: "Assembly - Review",
        kind: "maintenance",
      }),
    ],
    ["2030-03-18"],
  )[0];
  assert.equal(v.range, "Assembly - Review");
  assert.equal(v.type, "Maintenance");
  assert.equal(
    calendarPrintEntries(
      [room()],
      [row("missing", { period_mode: "untimed" })],
      ["2030-03-18"],
    )[0].range,
    "Period boundaries changed",
  );
});
