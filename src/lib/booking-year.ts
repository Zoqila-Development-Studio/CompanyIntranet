import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "./booking-api";
import { clockSeconds, reserved, roomWindow } from "./booking-calendar.ts";
import { periodWindows } from "./booking-periods.ts";

export type YearRun = {
  start: number;
  end: number;
  units: number;
  state: "unreserved" | "reserved" | "closed" | "unknown";
  rows: Reservation[];
};
export type YearDay = {
  date: string;
  slotCount: number;
  normalSlots: number;
  closed: boolean;
  verified: boolean;
  runs: YearRun[];
};

/** Source Year-navigation threshold uses a normal, non-DST local operating day. */
export function normalYearSlots(room: BookingRoom) {
  if (room.policy.periods?.length) return room.policy.periods.length;
  const start = clockSeconds(room.policy.open || "07:00");
  let end = clockSeconds(room.policy.close || "19:00");
  if (room.policy._closingDayOffset !== undefined)
    end += Number(room.policy._closingDayOffset) * 86400;
  else if (end <= start) end += 86400;
  const resolution = Math.round(Number(room.policy.slotMinutes ?? 30) * 60);
  return Number.isFinite(start) && Number.isFinite(end) && resolution > 0
    ? Math.max(0, Math.floor((end - start) / resolution))
    : 0;
}
export function yearViewNavigationAllowed(rooms: BookingRoom[], maximum = 4) {
  const current = rooms.filter(
    (room) =>
      room.permissions.availability &&
      room.active !== false &&
      Number(room.active) !== 0 &&
      room.area_active !== false &&
      Number(room.area_active) !== 0,
  );
  const counts = current.map(normalYearSlots);
  return (
    maximum > 0 &&
    counts.length > 0 &&
    counts.every((count) => count > 0 && count <= maximum)
  );
}

/**
 * One continuous operating-day strip. Runs are bounded by reservations, not the
 * number of slots: a second-resolution year must not allocate millions of nodes.
 * UTC intersections retain overnight and DST instants; named periods use their
 * stored logical units rather than optional real-clock mapping gaps.
 */
export function yearDay(
  room: BookingRoom,
  date: string,
  rows: Reservation[],
  verified = true,
): YearDay {
  const normalSlots = normalYearSlots(room);
  const value = roomWindow(room, date);
  const start = value.start.toMillis(),
    end = value.end.toMillis();
  const periods = periodWindows(room, date);
  const resolution = periods.length
    ? 60000
    : Math.round(Number(room.policy.slotMinutes ?? 30) * 60000);
  const valid =
    verified &&
    room.permissions.availability &&
    value.start.isValid &&
    value.end.isValid &&
    Number.isFinite(resolution) &&
    resolution >= 1000 &&
    end > start &&
    normalSlots > 0;
  if (!valid)
    return {
      date,
      normalSlots,
      slotCount: 0,
      closed: value.closed,
      verified: false,
      runs: [
        {
          start,
          end,
          units: Math.max(1, normalSlots),
          state: "unknown",
          rows: [],
        },
      ],
    };
  const slotCount = periods.length || Math.ceil((end - start) / resolution);
  const relevant = rows.filter(
    (row) =>
      row.room_id === room.id &&
      reserved(row) &&
      Date.parse(row.start) < end &&
      Date.parse(row.end) > start,
  );
  const spans = relevant
    .map((row) => ({
      row,
      from: Math.max(
        0,
        Math.floor((Date.parse(row.start) - start) / resolution),
      ),
      to: Math.min(
        slotCount,
        Math.ceil((Date.parse(row.end) - start) / resolution),
      ),
    }))
    .filter((span) => span.to > span.from);
  const edges = [
    ...new Set([
      0,
      slotCount,
      ...spans.flatMap((span) => [span.from, span.to]),
    ]),
  ].sort((a, b) => a - b);
  const runs: YearRun[] = [];
  for (let index = 0; index < edges.length - 1; index++) {
    const from = edges[index],
      to = edges[index + 1];
    const booked = spans
      .filter((span) => span.from < to && span.to > from)
      .map((span) => span.row);
    runs.push({
      start: start + from * resolution,
      end: Math.min(end, start + to * resolution),
      units: ((to - from) / slotCount) * normalSlots,
      state: booked.length
        ? "reserved"
        : value.closed
          ? "closed"
          : "unreserved",
      rows: booked,
    });
  }
  return {
    date,
    slotCount,
    normalSlots,
    closed: value.closed,
    verified: true,
    runs,
  };
}
export function yearMonths(start: DateTime) {
  return Array.from({ length: 12 }, (_, index) =>
    start.startOf("month").plus({ months: index }),
  );
}
/** Source Year includes every date, even if its weekday is hidden in Week/Month. */
export function yearMonthDays(
  room: BookingRoom,
  month: DateTime,
  rows: Reservation[],
  verified = true,
) {
  return Array.from({ length: month.daysInMonth }, (_, index) =>
    yearDay(room, month.set({ day: index + 1 }).toISODate(), rows, verified),
  );
}
