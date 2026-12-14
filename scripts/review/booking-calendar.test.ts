import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import {
  weekStart,
  roomWindow,
  freeIntervals,
  slotInGap,
  windowBookings,
  calendarRange,
  resizedInterval,
} from "../../src/lib/booking-calendar.ts";
import type { BookingRoom, Reservation } from "../../src/lib/booking-api.ts";
const room = (policy = {}, timezone = "Africa/Johannesburg") =>
  ({
    id: "room",
    timezone,
    permissions: { availability: true, book: true, manage: false },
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

const column = (r: BookingRoom, date: string) => ({
  room: r,
  date,
  origin: roomWindow(r, date).start.toMillis(),
});
test("drag rectangles select complete slots in either direction across bookable rooms", () => {
  const a = room(),
    b = { ...room(), id: "other" },
    cols = [column(a, "2027-01-18"), column(b, "2027-01-18")];
  const from = { column: 0, offset: 6 * 3600000 + 100 },
    to = { column: 1, offset: 7 * 3600000 + 100 };
  const selected = calendarRange(cols, [], from, to)!;
  assert.equal(selected.error, "");
  assert.deepEqual(selected.roomIds, ["room", "other"]);
  assert.equal(selected.days, 1);
  assert.equal(
    DateTime.fromMillis(selected.start, { zone: a.timezone }).toFormat("HH:mm"),
    "13:00",
  );
  assert.equal(
    DateTime.fromMillis(selected.end, { zone: a.timezone }).toFormat("HH:mm"),
    "14:30",
  );
  assert.deepEqual(calendarRange(cols, [], to, from), selected);
  assert.equal(
    calendarRange(
      cols,
      [booking("2027-01-18T11:30:00Z", "2027-01-18T12:00:00Z")],
      from,
      to,
    )?.error,
    "The selected range is not free or bookable in every cell.",
  );
  assert.deepEqual(
    calendarRange(
      [
        cols[0],
        column(
          { ...b, policy: { ...b.policy, allowMultiRoom: false } },
          "2027-01-18",
        ),
      ],
      [],
      from,
      to,
    )?.roomIds,
    ["room"],
  );
  assert.equal(calendarRange(cols, [], from, { column: 99, offset: 0 }), null);
});
test("week rectangles create daily wall-time occurrences and obey current repeat permission", () => {
  const r = room(),
    dates = ["2027-01-18", "2027-01-19", "2027-01-20"];
  const from = { column: 0, offset: 6 * 3600000 },
    to = { column: 2, offset: 7 * 3600000 };
  const result = calendarRange(
    dates.map((d) => column(r, d)),
    [],
    from,
    to,
  )!;
  assert.equal(result.days, 3);
  assert.deepEqual(result.roomIds, ["room"]);
  assert.equal(result.error, "");
  const limited = { ...r, policy: { ...r.policy, allowRepeats: false } };
  assert.equal(
    calendarRange(
      dates.map((d) => column(limited, d)),
      [],
      from,
      to,
    )?.days,
    1,
  );
  const manager = {
    ...limited,
    permissions: { ...limited.permissions, manage: true },
  };
  assert.equal(
    calendarRange(
      dates.map((d) => column(manager, d)),
      [],
      from,
      to,
    )?.days,
    3,
  );
  const closed = { ...r, policy: { ...r.policy, holidays: ["2027-01-19"] } };
  assert.ok(
    calendarRange(
      dates.map((d) => column(closed, d)),
      [],
      from,
      to,
    )?.error,
  );
});
test("time-edge resizing snaps, preserves the other edge, clamps at neighbours and permits adjacency", () => {
  const r = room({ forceSlots: true }),
    date = "2027-01-18";
  const row = {
    ...booking(date + "T07:00:00Z", date + "T08:00:00Z"),
    can_edit: true,
  };
  const next = booking(date + "T09:00:00Z", date + "T10:00:00Z");
  const interval = resizedInterval(
    r,
    date,
    [row, next],
    row,
    "end",
    Date.parse(date + "T09:30:00Z"),
  )!;
  assert.equal(interval.start, Date.parse(row.start));
  assert.equal(interval.end, Date.parse(next.start));
  const start = resizedInterval(
    r,
    date,
    [row, next],
    row,
    "start",
    Date.parse(date + "T06:17:00Z"),
  )!;
  assert.equal(start.start, Date.parse(date + "T06:30:00Z"));
  assert.equal(start.end, Date.parse(row.end));
  assert.equal(
    resizedInterval(
      r,
      date,
      [row],
      { ...row, can_edit: false },
      "end",
      Date.now(),
    ),
    null,
  );
  assert.equal(resizedInterval(r, date, [row], row, "end", NaN), null);
});
test("overnight and DST edge changes retain actual instants and disallow joined or period-mode edges", () => {
  const r = room({ open: "22:00", close: "03:00" }),
    date = "2027-01-18";
  const row = {
    ...booking(date + "T20:30:00Z", "2027-01-19T00:00:00Z"),
    can_edit: true,
  };
  assert.equal(
    resizedInterval(
      r,
      date,
      [row],
      row,
      "end",
      Date.parse("2027-01-19T00:30:00Z"),
    )?.end,
    Date.parse("2027-01-19T00:30:00Z"),
  );
  assert.equal(
    resizedInterval(
      r,
      date,
      [row],
      { ...row, start: date + "T19:00:00Z" },
      "start",
      Date.parse(date + "T21:00:00Z"),
    ),
    null,
  );
  assert.equal(
    resizedInterval(
      {
        ...r,
        policy: {
          ...r.policy,
          periods: [{ name: "Morning", start: "07:00", end: "10:00" }],
        },
      },
      date,
      [row],
      row,
      "end",
      Date.now(),
    ),
    null,
  );
  const dst = room({ open: "00:00", close: "04:00" }, "America/New_York");
  const dstRow = {
    ...booking("2027-03-14T06:00:00Z", "2027-03-14T07:30:00Z"),
    can_edit: true,
  };
  assert.equal(
    resizedInterval(
      dst,
      "2027-03-14",
      [dstRow],
      dstRow,
      "end",
      Date.parse("2027-03-14T07:00:00Z"),
    )?.end,
    Date.parse("2027-03-14T07:00:00Z"),
  );
});
