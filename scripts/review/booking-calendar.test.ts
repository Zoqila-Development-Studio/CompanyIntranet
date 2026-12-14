import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import {
  weekStart,
  roomWindow,
  freeIntervals,
  slotInGap,
  windowBookings,
} from "../../src/lib/booking-calendar.ts";
import type { BookingRoom, Reservation } from "../../src/lib/booking-api.ts";
const room = (policy = {}, timezone = "Africa/Johannesburg") =>
  ({
    id: "room",
    timezone,
    policy: { open: "07:00", close: "17:30", slotMinutes: 30, ...policy },
  }) as BookingRoom;
const booking = (start: string, end: string, status = "approved") =>
  ({ id: start, room_id: "room", start, end, status }) as Reservation;
test("source-style Sunday weeks preserve calendar dates across year boundaries", () => {
  assert.equal(
    weekStart(
      DateTime.fromISO("2026-12-14", { zone: "Africa/Johannesburg" }),
    ).toISODate(),
    "2026-12-13",
  );
  assert.equal(
    weekStart(DateTime.fromISO("2027-01-01")).toISODate(),
    "2026-12-27",
  );
  assert.equal(
    weekStart(DateTime.fromISO("2026-12-13")).toISODate(),
    "2026-12-13",
  );
});
test("free intervals merge blocking reservations, allow adjacency and ignore cancelled history", () => {
  const r = room(),
    date = "2027-01-18";
  const rows = [
    booking("2027-01-18T06:00:00Z", "2027-01-18T07:00:00Z"),
    booking("2027-01-18T07:00:00Z", "2027-01-18T08:00:00Z"),
    booking("2027-01-18T08:30:00Z", "2027-01-18T09:00:00Z", "pending"),
    booking("2027-01-18T10:00:00Z", "2027-01-18T11:00:00Z", "cancelled"),
  ];
  const gaps = freeIntervals(r, date, rows).map((gap) => [
    new Date(gap.start).toISOString(),
    new Date(gap.end).toISOString(),
  ]);
  assert.deepEqual(gaps, [
    ["2027-01-18T05:00:00.000Z", "2027-01-18T06:00:00.000Z"],
    ["2027-01-18T08:00:00.000Z", "2027-01-18T08:30:00.000Z"],
    ["2027-01-18T09:00:00.000Z", "2027-01-18T15:30:00.000Z"],
  ]);
});
test("overnight reservations after midnight belong to the preceding operating day", () => {
  const r = room({ open: "22:00", close: "03:00" }),
    date = "2027-01-18";
  const row = booking("2027-01-18T23:00:00Z", "2027-01-19T00:00:00Z");
  assert.equal(windowBookings([row], r, date).length, 1);
  assert.equal(windowBookings([row], r, "2027-01-19").length, 0);
  assert.equal(roomWindow(r, date).end.toISODate(), "2027-01-19");
});
test("DST dates use local opening times and real elapsed ranges", () => {
  const r = room({ open: "00:00", close: "04:00" }, "America/New_York");
  const spring = roomWindow(r, "2027-03-14"),
    autumn = roomWindow(r, "2027-11-07");
  assert.equal(spring.end.diff(spring.start, "hours").hours, 3);
  assert.equal(autumn.end.diff(autumn.start, "hours").hours, 5);
  const daytime = roomWindow(room({}, "America/New_York"), "2027-03-14");
  assert.equal(daytime.start.hour, 7);
});
test("closed dates never offer a free-booking target; precise slot snapping stays within gaps", () => {
  const date = "2027-01-18",
    r = room({ forceSlots: true });
  assert.deepEqual(freeIntervals(room({ holidays: [date] }), date, []), []);
  assert.deepEqual(freeIntervals(room({ weekdays: [0] }), date, []), []);
  const gap = {
    start: Date.parse("2027-01-18T08:15:00Z"),
    end: Date.parse("2027-01-18T09:15:00Z"),
  };
  assert.deepEqual(slotInGap(r, date, gap, 0.99), {
    start: Date.parse("2027-01-18T08:30:00Z"),
    end: Date.parse("2027-01-18T09:00:00Z"),
  });
  assert.equal(
    slotInGap(r, date, { start: gap.start, end: gap.start + 600000 }),
    null,
  );
});
