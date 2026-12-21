import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "../../src/lib/booking-api.ts";
import {
  yearDay,
  yearMonths,
  yearMonthDays,
  normalYearSlots,
  yearViewNavigationAllowed,
} from "../../src/lib/booking-year.ts";
const room = (policy = {}, timezone = "Africa/Johannesburg") =>
  ({
    id: "room",
    name: "Review room",
    area_id: "area",
    active: true,
    area_active: true,
    timezone,
    permissions: {
      availability: true,
      details: false,
      book: true,
      manage: false,
      approve: false,
    },
    policy: {
      open: "08:00",
      close: "10:00",
      slotMinutes: 30,
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      ...policy,
    },
  }) as BookingRoom;
const booking = (start: string, end: string, extras = {}) =>
  ({
    id: start,
    room_id: "room",
    room_name: "Review room",
    title: "Busy",
    status: "approved",
    start,
    end,
    ...extras,
  }) as Reservation;
const booked = (day: ReturnType<typeof yearDay>) =>
  day.runs.filter((run) => run.state === "reserved");
test("Year navigation uses normal local slots, global effective boundaries, period counts and current active grants", () => {
  const r = room();
  assert.equal(normalYearSlots(r), 4);
  assert.equal(yearViewNavigationAllowed([r], 4), true);
  assert.equal(yearViewNavigationAllowed([r], 0), false);
  assert.equal(yearViewNavigationAllowed([r], 3), false);
  assert.equal(
    normalYearSlots(
      room({ open: "08:00", close: "16:20:00", slotMinutes: 20 }),
    ),
    25,
  );
  assert.equal(
    normalYearSlots(
      room({
        open: "21:00",
        close: "01:40:00",
        slotMinutes: 20,
        _closingDayOffset: 1,
      }),
    ),
    14,
  );
  assert.equal(
    normalYearSlots(
      room({ periods: [{ name: "A" }, { name: "B" }, { name: "C" }] }),
    ),
    3,
  );
  assert.equal(yearViewNavigationAllowed([{ ...r, active: false }], 4), false);
  assert.equal(
    yearViewNavigationAllowed([{ ...r, area_active: false }], 4),
    false,
  );
  assert.equal(
    yearViewNavigationAllowed(
      [{ ...r, permissions: { ...r.permissions, availability: false } }],
      4,
    ),
    false,
  );
  assert.equal(
    yearViewNavigationAllowed([r, room({ slotMinutes: 15 })], 4),
    false,
  );
});
test("Clock strips retain occupied within-day slots and do not become reservation-count widgets", () => {
  const r = room(),
    first = booking("2030-01-07T06:30:00Z", "2030-01-07T07:00:00Z"),
    second = booking("2030-01-07T07:30:00Z", "2030-01-07T08:00:00Z");
  const value = yearDay(r, "2030-01-07", [first, second]);
  assert.equal(value.slotCount, 4);
  assert.deepEqual(
    value.runs.map((run) => [run.state, run.units]),
    [
      ["unreserved", 1],
      ["reserved", 1],
      ["unreserved", 1],
      ["reserved", 1],
    ],
  );
  assert.deepEqual(
    booked(value).map((run) => run.rows[0].id),
    [first.id, second.id],
  );
});
test("Slot strips round partial occupancy outward and disclose adjacent meetings sharing a display slot", () => {
  const a = booking("2030-01-07T06:10:00Z", "2030-01-07T06:20:00Z", {
      title: "First",
    }),
    b = booking("2030-01-07T06:20:00Z", "2030-01-07T06:30:00Z", {
      title: "Second",
    });
  const value = yearDay(room(), "2030-01-07", [a, b]);
  assert.equal(booked(value).length, 1);
  assert.equal(booked(value)[0].units, 1);
  assert.equal(booked(value)[0].rows.length, 2);
  assert.equal(value.runs.at(-1).units, 3);
});
test("Cancelled, rejected, superseded, other-room and merely adjacent intervals never paint occupied slots", () => {
  const rows = [
    booking("2030-01-07T05:00:00Z", "2030-01-07T06:00:00Z"),
    booking("2030-01-07T08:00:00Z", "2030-01-07T09:00:00Z"),
    ...["cancelled", "rejected", "superseded"].map((status) =>
      booking("2030-01-07T06:00:00Z", "2030-01-07T08:00:00Z", { status }),
    ),
    booking("2030-01-07T06:00:00Z", "2030-01-07T08:00:00Z", {
      room_id: "another",
    }),
  ];
  assert.deepEqual(
    yearDay(room(), "2030-01-07", rows).runs.map((run) => [
      run.state,
      run.units,
    ]),
    [["unreserved", 4]],
  );
});
test("A second-resolution operating year allocates runs proportional to bookings rather than millions of slots", () => {
  const r = room({ open: "00:00", close: "00:00", slotMinutes: 1 / 60 }),
    row = booking("2030-01-07T10:00:00Z", "2030-01-07T10:00:01Z");
  assert.equal(normalYearSlots(r), 86400);
  const days = yearMonthDays(r, DateTime.fromISO("2030-01-01"), [row]);
  assert.equal(days.length, 31);
  assert.equal(
    days.reduce((sum, day) => sum + day.runs.length, 0),
    33,
  );
  assert.equal(
    days.reduce(
      (sum, day) => sum + day.runs.reduce((total, run) => total + run.units, 0),
      0,
    ),
    31 * 86400,
  );
});
test("Named periods retain ordinal geometry regardless of optional real-clock gaps", () => {
  const periods = [
    { name: "A", start: "08:00", end: "08:30" },
    { name: "B", start: "09:00", end: "10:30" },
    { name: "C", start: "14:00", end: "15:00" },
    { name: "D", start: "16:00", end: "17:00" },
  ];
  const row = booking("2030-01-15T10:01:00Z", "2030-01-15T10:02:00Z", {
    period_mode: "timed",
    period_range: "B",
  });
  const mapped = yearDay(room({ periods }), "2030-01-15", [row]),
    untimed = yearDay(
      room({ periods: periods.map(({ name }) => ({ name })) }),
      "2030-01-15",
      [row],
    );
  assert.deepEqual(
    mapped.runs.map((run) => [run.state, run.units]),
    [
      ["unreserved", 1],
      ["reserved", 1],
      ["unreserved", 2],
    ],
  );
  assert.deepEqual(
    untimed.runs.map((run) => [run.state, run.units]),
    mapped.runs.map((run) => [run.state, run.units]),
  );
});
test("Multi-day named reservations fill each day's logical units without painting overnight wall-time gaps", () => {
  const r = room({
      periods: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }],
    }),
    row = booking("2030-01-15T10:02:00Z", "2030-01-17T10:01:00Z");
  assert.equal(
    booked(yearDay(r, "2030-01-15", [row])).reduce(
      (sum, run) => sum + run.units,
      0,
    ),
    2,
  );
  assert.equal(
    booked(yearDay(r, "2030-01-16", [row])).reduce(
      (sum, run) => sum + run.units,
      0,
    ),
    4,
  );
  assert.equal(
    booked(yearDay(r, "2030-01-17", [row])).reduce(
      (sum, run) => sum + run.units,
      0,
    ),
    1,
  );
});
test("Overnight reservations belong to the preceding local operating date, including a Year boundary", () => {
  const r = room({ open: "22:00", close: "03:00" }),
    row = booking("2030-12-31T22:30:00Z", "2030-12-31T23:30:00Z");
  const value = yearDay(r, "2030-12-31", [row]);
  assert.equal(value.slotCount, 10);
  assert.equal(
    booked(value).reduce((sum, run) => sum + run.units, 0),
    2,
  );
  assert.equal(booked(yearDay(r, "2031-01-01", [row])).length, 0);
});
test("DST spring and fall days preserve real UTC occupancy and distinguish both repeated local hours", () => {
  const r = room({ open: "00:00", close: "04:00" }, "America/New_York");
  const spring = yearDay(r, "2030-03-10", [
    booking("2030-03-10T06:30:00Z", "2030-03-10T07:30:00Z"),
  ]);
  assert.equal(spring.normalSlots, 8);
  assert.equal(spring.slotCount, 6);
  assert.ok(
    Math.abs(spring.runs.reduce((sum, run) => sum + run.units, 0) - 8) < 1e-9,
  );
  const a = booking("2030-11-03T05:00:00Z", "2030-11-03T05:30:00Z"),
    b = booking("2030-11-03T06:00:00Z", "2030-11-03T06:30:00Z");
  const fall = yearDay(r, "2030-11-03", [a, b]);
  assert.equal(fall.slotCount, 10);
  assert.equal(booked(fall).length, 2);
  assert.ok(booked(fall)[1].start > booked(fall)[0].end);
  assert.equal(
    booked(fall)
      .map((run) => run.rows[0].id)
      .join(","),
    [a.id, b.id].join(","),
  );
});
test("Fiscal and rolling Year months include leap day and every weekday without invalid-date spillover", () => {
  const months = yearMonths(DateTime.fromISO("2027-03-01"));
  assert.equal(months.length, 12);
  assert.equal(months.at(-1).toISODate(), "2028-02-01");
  const leap = yearMonthDays(room(), months.at(-1), []);
  assert.equal(leap.length, 29);
  assert.equal(leap.at(-1).date, "2028-02-29");
  assert.equal(
    new Set(leap.map((day) => DateTime.fromISO(day.date).weekday)).size,
    7,
  );
  const rolling = yearMonths(DateTime.fromISO("2030-07-23"));
  assert.equal(rolling[0].toISODate(), "2030-07-01");
  assert.equal(rolling.at(-1).toISODate(), "2031-06-01");
});
test("Unverified/forbidden data and invalid schedules never become unreserved time", () => {
  const r = room();
  for (const value of [
    yearDay(r, "2030-01-07", [], false),
    yearDay(
      { ...r, permissions: { ...r.permissions, availability: false } },
      "2030-01-07",
      [],
    ),
    yearDay(room({ slotMinutes: 0 }), "2030-01-07", []),
  ]) {
    assert.equal(value.verified, false);
    assert.ok(value.runs.every((run) => run.state === "unknown"));
  }
});
test("Closed policy dates remain closed while retained reservations remain visible as reserved", () => {
  const r = room({ holidays: ["2030-01-07"] }),
    row = booking("2030-01-07T06:30:00Z", "2030-01-07T07:00:00Z");
  const value = yearDay(r, "2030-01-07", [row]);
  assert.equal(value.closed, true);
  assert.deepEqual(
    value.runs.map((run) => [run.state, run.units]),
    [
      ["closed", 1],
      ["reserved", 1],
      ["closed", 2],
    ],
  );
});
