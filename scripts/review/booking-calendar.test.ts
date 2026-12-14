import { test } from "node:test";
import assert from "node:assert/strict";
import { DateTime } from "luxon";
import {
  newBookingRange,
  wholeDayRange,
  bookingDay,
  isWholeDay,
  allDayAllowed,
} from "../../src/lib/booking-defaults.ts";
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
import {
  periodWindows,
  periodPosition,
  periodBoundary,
  periodDate,
} from "../../src/lib/booking-periods.ts";
import {
  calendarDefaults,
  calendarYearStart,
  initialCalendarSelection,
  visibleCalendarDay,
  calendarWeekNumbersAllowed,
  calendarWeekNumber,
} from "../../src/lib/booking-calendar-settings.ts";
const room = (policy = {}, timezone = "Africa/Johannesburg") =>
  ({
    id: "room",
    timezone,
    permissions: { availability: true, book: true, manage: false },
    policy: { open: "07:00", close: "17:30", slotMinutes: 30, ...policy },
  }) as BookingRoom;
const booking = (start: string, end: string, status = "approved") =>
  ({ id: start, room_id: "room", start, end, status }) as Reservation;

const periodDefinitions = [
  { name: "Assembly", start: "08:10", end: "08:45" },
  { name: "Workshop", start: "09:00", end: "10:20" },
  { name: "Review", start: "10:40", end: "11:00" },
  { name: "Wrap-up", start: "13:00", end: "14:10" },
];

test("period defaults count units, clamp at closing and retain explicit drag ranges", () => {
  const r = room({ periods: periodDefinitions });
  let value = newBookingRange(r, "2030-03-18", 3);
  assert.equal(value.start, "2030-03-18T12:00:00");
  assert.equal(value.end, "2030-03-18T12:03:00");
  value = newBookingRange(r, "2030-03-18", 3, "2030-03-19T12:03:00");
  assert.equal(value.start, "2030-03-19T12:03:00");
  assert.equal(value.end, "2030-03-19T12:04:00");
  value = newBookingRange(
    r,
    "2030-03-18",
    3,
    "2030-03-19T12:01:00",
    "2030-03-19T12:02:00",
    true,
  );
  assert.equal(value.end, "2030-03-19T12:02:00");
});
test("default All Day restores its ordinary duration and explicit selections ignore automatic All Day", () => {
  const r = room({ periods: periodDefinitions, defaultAllDay: true });
  const auto = newBookingRange(r, "2030-03-18", 3, "2030-03-18T12:01:00");
  assert.equal(auto.start, "2030-03-18T12:00:00");
  assert.equal(auto.end, "2030-03-18T12:04:00");
  assert.equal(auto.normal.end, "2030-03-18T12:03:00");
  assert.ok(auto.allDay);
  const drag = newBookingRange(
    r,
    "2030-03-18",
    3,
    "2030-03-18T12:01:00",
    "2030-03-18T12:02:00",
    true,
  );
  assert.equal(drag.end, "2030-03-18T12:02:00");
  assert.equal(drag.allDay, false);
});
test("period limits use counts consistently and forbidden All Day defaults fall back to a legal range", () => {
  const r = room({
    periods: periodDefinitions,
    defaultAllDay: true,
    maxDurationPeriods: 2,
  });
  assert.equal(allDayAllowed(r, "2030-03-18"), false);
  const value = newBookingRange(r, "2030-03-18", 3);
  assert.equal(value.end, "2030-03-18T12:02:00");
  assert.equal(value.allDay, false);
  r.policy.exemptTypes = ["Internal"];
  assert.ok(allDayAllowed(r, "2030-03-18"));
  assert.equal(newBookingRange(r, "2030-03-18", 3).end, "2030-03-18T12:04:00");
});
test("clock defaults round to area slots, clamp at closing and obey maximum duration", () => {
  const r = room({ defaultDurationMinutes: 75 });
  let value = newBookingRange(r, "2030-03-18", 1, "2030-03-18T09:00:00");
  assert.equal(value.end, "2030-03-18T10:30:00");
  value = newBookingRange(r, "2030-03-18", 1, "2030-03-18T17:00:00");
  assert.equal(value.end, "2030-03-18T17:30:00");
  r.policy.maxDurationMinutes = 30;
  assert.equal(
    newBookingRange(r, "2030-03-18", 1, "2030-03-18T09:00:00").end,
    "2030-03-18T09:30:00",
  );
});
test("All Day covers overnight operating days and recognises exclusive midnight boundaries", () => {
  const r = room({ open: "22:00", close: "06:00" }),
    full = wholeDayRange(r, "2030-03-18");
  assert.equal(full.end, "2030-03-19T06:00:00");
  assert.equal(bookingDay(r, "2030-03-19T05:00:00"), "2030-03-18");
  assert.ok(isWholeDay(r, full));
  const midnight = room({ open: "00:00", close: "24:00" });
  assert.ok(isWholeDay(midnight, wholeDayRange(midnight, "2030-03-18")));
  assert.equal(bookingDay(midnight, "2030-03-19T00:00:00", true), "2030-03-18");
});
test("All Day preserves local boundaries across daylight-saving and multi-day dates", () => {
  const r = room({ open: "00:00", close: "24:00" }, "Europe/London"),
    full = wholeDayRange(r, "2030-03-31");
  assert.equal(
    DateTime.fromISO(full.end, { zone: r.timezone }).diff(
      DateTime.fromISO(full.start, { zone: r.timezone }),
      "hours",
    ).hours,
    23,
  );
  assert.ok(isWholeDay(r, full));
  const days = wholeDayRange(r, "2030-03-30", "2030-04-01");
  assert.ok(isWholeDay(r, days));
  assert.equal(days.end, "2030-04-02T00:00:00");
});
test("named units override clock hours/slots and preserve uniform positions independently of real clock mappings", () => {
  const r = room({
    periods: periodDefinitions,
    forceSlots: true,
    slotMinutes: 30,
  });
  const units = periodWindows(r, "2030-03-18"),
    window = roomWindow(r, "2030-03-18");
  assert.equal(window.start.toISO(), "2030-03-18T12:00:00.000+02:00");
  assert.equal(window.end.diff(window.start, "minutes").minutes, 4);
  assert.deepEqual(
    units.map((p) => periodPosition(units, p.start)),
    [0, 1, 2, 3],
  );
  assert.deepEqual(
    units.map((p) => periodPosition(units, p.end, "end")),
    [1, 2, 3, 4],
  );
  const gap = { start: units[0].start, end: units[3].end };
  assert.deepEqual(slotInGap(r, "2030-03-18", gap, 0.3), {
    start: units[1].start,
    end: units[1].end,
  });
  assert.equal(periodBoundary(units, 2.1, "end"), units[1].end);
});
test("period rectangles include the full named endpoints and every selected room", () => {
  const r = room({ periods: periodDefinitions }),
    other = { ...r, id: "other" };
  const units = periodWindows(r, "2030-03-18"),
    columns = [r, other].map((room) => ({
      room,
      date: "2030-03-18",
      origin: units[0].start,
    }));
  const value = calendarRange(
    columns,
    [],
    { column: 0, offset: 60000, periodIndex: 1 },
    { column: 1, offset: 120000, periodIndex: 2 },
  );
  assert.equal(value.error, "");
  assert.equal(value.spans.length, 2);
  assert.equal(value.start, units[1].start);
  assert.equal(value.end, units[2].end);
  const busy = {
    ...booking(
      new Date(units[2].start).toISOString(),
      new Date(units[2].end).toISOString(),
    ),
    room_id: other.id,
  };
  assert.match(
    calendarRange(
      columns,
      [busy],
      { column: 0, offset: 60000, periodIndex: 1 },
      { column: 1, offset: 120000, periodIndex: 2 },
    ).error,
    /not free/,
  );
});
test("period resize snaps to whole units and clamps adjacent bookings despite an unrelated forced clock slot", () => {
  const r = room({
      periods: periodDefinitions,
      forceSlots: true,
      slotMinutes: 30,
    }),
    date = "2030-03-18",
    units = periodWindows(r, date);
  const row = {
    ...booking(
      new Date(units[0].start).toISOString(),
      new Date(units[0].end).toISOString(),
    ),
    can_edit: true,
  };
  const neighbour = booking(
    new Date(units[2].start).toISOString(),
    new Date(units[2].end).toISOString(),
  );
  assert.deepEqual(
    resizedInterval(r, date, [row, neighbour], row, "end", units[3].end),
    { start: units[0].start, end: units[1].end },
  );
  assert.deepEqual(resizedInterval(r, date, [row], row, "end", units[2].end), {
    start: units[0].start,
    end: units[2].end,
  });
});
test("untimed and mapped period forms resolve the same inclusive start/end dates without exposing placeholder clock times", () => {
  const mapped = room({ periods: periodDefinitions }),
    untimed = room({
      periods: periodDefinitions.map((p) => ({ name: p.name })),
    });
  const values = periodWindows(mapped, "2030-03-18");
  assert.deepEqual(periodWindows(untimed, "2030-03-18"), values);
  assert.equal(
    periodDate(mapped, new Date(values[3].end).toISOString(), "end"),
    "2030-03-18",
  );
});
test("period Week rectangles preserve local noon indices across DST rather than adding elapsed days", () => {
  const r = room({ periods: periodDefinitions }, "Europe/London"),
    days = ["2027-03-27", "2027-03-28", "2027-03-29"];
  const columns = days.map((date) => ({
    room: r,
    date,
    origin: periodWindows(r, date)[0].start,
  }));
  const selected = calendarRange(
    columns,
    [],
    { column: 0, offset: 0, periodIndex: 0 },
    { column: 2, offset: 60000, periodIndex: 1 },
  );
  assert.equal(selected.error, "");
  assert.equal(selected.days, 3);
  assert.deepEqual(
    selected.spans.map((p) => DateTime.fromMillis(p.start).toUTC().hour),
    [12, 11, 11],
  );
});
test("all sixty named units remain individually selectable at the end of the operating day", () => {
  const r = room({
      periods: Array.from({ length: 60 }, (_, i) => ({
        name: "Period " + (i + 1),
      })),
    }),
    date = "2030-03-18",
    units = periodWindows(r, date);
  const slot = slotInGap(
    r,
    date,
    { start: units[0].start, end: units[59].end },
    1,
  );
  assert.deepEqual(slot, { start: units[59].start, end: units[59].end });
  assert.equal(periodPosition(units, units[59].end, "end"), 60);
});

test("configured defaults and remembered all-room/all-area selections use only current active grants and the area-local date", () => {
  const r = {
      ...room(),
      id: "a-room",
      area_id: "a",
      active: true,
      area_active: true,
    },
    other = {
      ...room({}, "Pacific/Kiritimati"),
      id: "b-room",
      area_id: "b",
      active: true,
      area_active: true,
    },
    inactive = { ...r, id: "inactive", active: false };
  const now = DateTime.fromISO("2027-03-07T22:30:00Z");
  const config = {
    ...calendarDefaults,
    defaultRoomId: other.id,
    defaultView: "week",
    defaultViewAll: false,
  };
  assert.deepEqual(
    initialCalendarSelection(config, null, [r, inactive, other], now),
    { areaId: "b", roomId: "b-room", view: "week", date: "2027-03-08" },
  );
  const all = { areaId: "", roomId: "", date: "2027-04-12", view: "month" };
  assert.deepEqual(initialCalendarSelection(config, all, [r, other], now), all);
  const revoked = initialCalendarSelection(
    config,
    { ...all, areaId: "unavailable", roomId: "unavailable" },
    [r, inactive],
    now,
  );
  assert.equal(revoked.areaId, "a");
  assert.equal(revoked.roomId, r.id);
  assert.equal(revoked.view, "month");
  assert.equal(
    initialCalendarSelection(
      { ...config, rememberSelection: false },
      all,
      [r, other],
      now,
    ).view,
    "week",
  );
});
test("fiscal and rolling year windows follow MRBS month selection and retain complete leap-year boundaries", () => {
  const zone = "Africa/Johannesburg",
    anchor = DateTime.fromISO("2028-02-29", { zone });
  assert.equal(calendarYearStart(anchor, 4).toISODate(), "2027-04-01");
  assert.equal(
    calendarYearStart(anchor, 4)
      .plus({ years: 1 })
      .diff(calendarYearStart(anchor, 4), "days").days,
    366,
  );
  assert.equal(calendarYearStart(anchor, 0).toISODate(), "2028-02-01");
  assert.equal(
    calendarYearStart(DateTime.fromISO("2028-04-01", { zone }), 4).toISODate(),
    "2028-04-01",
  );
  assert.equal(
    visibleCalendarDay(
      DateTime.fromISO("2027-03-06", { zone }),
      [0, 6],
    ).toISODate(),
    "2027-03-08",
  );
  assert.equal(
    visibleCalendarDay(
      DateTime.fromISO("2027-03-06", { zone }),
      [0, 1, 2, 3, 4, 5, 6],
    ).toISODate(),
    "2027-03-06",
  );
  assert.equal(
    visibleCalendarDay(
      DateTime.fromISO("2027-03-07", { zone }),
      [0, 6],
      -1,
    ).toISODate(),
    "2027-03-05",
  );
  assert.equal(
    calendarWeekNumbersAllowed(
      { ...calendarDefaults, weekStartsOn: 1 },
      "en-GB",
    ),
    true,
  );
  assert.equal(
    calendarWeekNumbersAllowed(
      { ...calendarDefaults, weekStartsOn: 1 },
      "en-US",
    ),
    false,
  );
  assert.equal(
    calendarWeekNumber(DateTime.fromISO("2027-01-04", { locale: "en-GB" })),
    1,
  );
});
test("a rectangle across hidden week dates previews the complete daily recurrence, including hidden conflicts", () => {
  const r = room(),
    zone = r.timezone;
  const cols = ["2027-03-08", "2027-03-09", "2027-03-11"].map((date) => ({
    room: r,
    date,
    origin: DateTime.fromISO(date + "T07:00", { zone }).toMillis(),
  }));
  const range = calendarRange(
    cols,
    [],
    { column: 0, offset: 6 * 3600000 },
    { column: 2, offset: 7 * 3600000 },
  );
  assert.equal(range.days, 4);
  assert.equal(range.spans.length, 4);
  assert.equal(range.spans[2].date, "2027-03-10");
  const busy = booking("2027-03-10T11:00:00Z", "2027-03-10T12:00:00Z");
  assert.ok(
    calendarRange(
      cols,
      [busy],
      { column: 0, offset: 6 * 3600000 },
      { column: 2, offset: 7 * 3600000 },
    ).error,
  );
});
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
