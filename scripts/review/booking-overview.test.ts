import { test } from "node:test";
import assert from "node:assert/strict";
import type { BookingRoom, Reservation } from "../../src/lib/booking-api.ts";
import { overviewDay, overviewAction, overviewRoomVisible, overviewRunClass, overviewRunLabel, overviewCellLabel, overviewRunWeight } from "../../src/lib/booking-overview.ts";
const room = (policy = {}, extra = {}) => ({ id: "r", name: "North", area_id: "a", active: true, area_active: true,
  timezone: "Africa/Johannesburg", permissions: { availability: true, book: true },
  policy: { open: "08:00", close: "10:00", slotMinutes: 30, ...policy }, ...extra }) as BookingRoom;
const row = (start = "2030-01-07T06:30Z", end = "2030-01-07T07:00Z", extra = {}) => ({ id: "b", room_id: "r", title: "Planning", status: "approved", start, end, ...extra }) as Reservation;
const date = "2030-01-07";
test("multi-slot overview compresses occupied and free slots into scheduling runs and always drills down", () => {
  const r = room(), d = overviewDay(r, date, [row()]);
  assert.deepEqual(d.runs.map((v) => [v.state, v.units]), [["unreserved", 1], ["reserved", 1], ["unreserved", 2]]);
  assert.deepEqual(overviewAction(r, d), { kind: "day" });
});
test("single-slot free and occupied dates open creation or the exact reservation; force-Day overrides both", () => {
  const r = room({ slotMinutes: 120 }), booking = row("2030-01-07T06:00Z", "2030-01-07T08:00Z");
  const empty = overviewDay(r, date, []), busy = overviewDay(r, date, [booking]);
  assert.deepEqual(overviewAction(r, empty), { kind: "create", start: Date.parse(booking.start), end: Date.parse(booking.end) });
  assert.deepEqual(overviewAction(r, busy), { kind: "booking", row: booking });
  assert.equal(overviewAction(r, empty, true).kind, "day");
  assert.equal(overviewAction(r, busy, true).kind, "day");
});
test("single-slot no-book and closed dates never offer creation, while retained reservations remain openable", () => {
  const r = room({ slotMinutes: 120, holidays: [date] });
  assert.equal(overviewAction(r, overviewDay(r, date, [])).kind, "day");
  assert.equal(overviewAction(r, overviewDay(r, date, [row()])).kind, "booking");
  const noBook = room({ slotMinutes: 120 }, { permissions: { availability: true, book: false } });
  assert.equal(overviewAction(noBook, overviewDay(noBook, date, [])).kind, "day");
});
test("current room/area activation and availability grants govern overview visibility; unverifiable input is never free", () => {
  for (const extra of [{ active: false }, { active: 0 }, { area_active: false }, { area_active: 0 }, { permissions: { availability: false, book: true } }]) {
    const r = room({}, extra); assert.equal(overviewRoomVisible(r), false);
    const d = overviewDay(r, date, [row()]); assert.equal(d.verified, false);
    assert.equal(d.runs[0].state, "unknown"); assert.equal(overviewAction(r, d).kind, "day");
  }
  assert.equal(overviewDay(room(), date, [], false).runs[0].state, "unknown");
});
test("Busy occupancy copies only reserved time and Busy even if the input includes hidden fields/status metadata", () => {
  const r = room(), d = overviewDay(r, date, [row(undefined, undefined, { title: "Busy", notes: "SECRET", owner_id: "SECRET", type: "SECRET", status: "pending", confirmed: false })]);
  const booked = d.runs.find((v) => v.state === "reserved");
  assert.equal(overviewRunClass(booked), "mrbs-private");
  const label = overviewCellLabel(r, d, overviewAction(r, d));
  assert.match(label, /Busy/); assert.doesNotMatch(label, /SECRET|pending|Tentative/);
});
test("adjacent bookings, partial display slots and cancelled states preserve occupied geometry without merging distinct IDs", () => {
  const d = overviewDay(room(), date, [row("2030-01-07T06:01Z", "2030-01-07T06:30Z"), row("2030-01-07T06:30Z", "2030-01-07T07:00Z", { id: "next" }), row("2030-01-07T07:00Z", "2030-01-07T08:00Z", { status: "cancelled" })]);
  assert.deepEqual(d.runs.map((v) => [v.state, v.units]), [["reserved", 1], ["reserved", 1], ["unreserved", 2]]);
  assert.equal(d.runs[1].rows[0].id, "next");
});
test("overnight strips belong to the starting local operating date", () => {
  const r = room({ open: "22:00", close: "02:00", slotMinutes: 60 });
  const d = overviewDay(r, date, [row("2030-01-07T23:00Z", "2030-01-08T00:00Z")]);
  assert.deepEqual(d.runs.map((v) => [v.state, v.units]), [["unreserved", 3], ["reserved", 1]]);
});
test("named periods use equal logical scheduling units rather than optional real-clock gaps", () => {
  const r = room({ periods: [{ name: "Assembly", start: "07:00", end: "08:00" }, { name: "Workshop", start: "11:00", end: "17:00" }] });
  const d = overviewDay(r, date, [row("2030-01-07T10:01Z", "2030-01-07T10:02Z", { period_range: "Workshop" })]);
  assert.deepEqual(d.runs.map((v) => [v.state, v.units]), [["unreserved", 1], ["reserved", 1]]);
  assert.match(overviewRunLabel(r, date, d.runs[1]), /Workshop/);
  const one = room({ periods: [{ name: "All day" }] });
  assert.equal(overviewAction(one, overviewDay(one, date, [])).kind, "create");
});
test("fractional-minute and second resolutions compress by bookings, retaining exact units", () => {
  for (const slotMinutes of [0.5, 1 / 60]) {
    const r = room({ open: "00:00", close: "00:00", slotMinutes });
    const d = overviewDay(r, date, [row("2030-01-07T06:00:01Z", "2030-01-07T06:00:02Z")]);
    assert.equal(d.normalSlots, 1440 / slotMinutes); assert.ok(d.runs.length <= 3);
    assert.equal(d.runs.reduce((n, v) => n + v.units, 0), d.normalSlots);
  }
});
test("DST UTC intersections retain both repeated local hours and do not collapse reservations", () => {
  const r = room({ open: "00:00", close: "04:00", slotMinutes: 60 }, { timezone: "America/New_York" });
  const d = overviewDay(r, "2030-11-03", [row("2030-11-03T05:00Z", "2030-11-03T06:00Z"), row("2030-11-03T06:00Z", "2030-11-03T07:00Z", { id: "second" })]);
  assert.equal(d.slotCount, 5); assert.equal(d.runs.filter((v) => v.state === "reserved").length, 2);
  assert.equal(d.runs.reduce((n, v) => n + v.units, 0), 4);
});
test("full-day fine-slot schedules preserve a late three-hour reservation as one eighth of a bounded strip", () => {
  for (const slotMinutes of [1 / 60, 0.5, 30]) {
    const r = room({ open: "00:00", close: "00:00", slotMinutes });
    const d = overviewDay(r, date, [row("2030-01-07T19:00Z", "2030-01-07T22:00Z")]);
    assert.equal(d.runs.length, 2);
    assert.deepEqual(d.runs.map((run) => overviewRunWeight(d, run)), [7 / 8, 1 / 8]);
    assert.equal(d.runs[1].end, Date.parse("2030-01-07T22:00Z"));
  }
});
