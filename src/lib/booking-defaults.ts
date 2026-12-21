import { DateTime } from "luxon";
import type { BookingRoom } from "./booking-api";
import { roomWindow } from "./booking-calendar.ts";
import { periodWindows } from "./booking-periods.ts";

export type BookingRange = { start: string; end: string };
const format = (time: DateTime) => time.toFormat("yyyy-MM-dd'T'HH:mm:ss");
export function bookingDay(room: BookingRoom, instant: string, end = false) {
  const time = DateTime.fromISO(instant, { zone: room.timezone }).minus({
    milliseconds: end ? 1 : 0,
  });
  const date = time.toISODate(),
    current = roomWindow(room, date);
  return time < current.start ? time.minus({ days: 1 }).toISODate() : date;
}
export function wholeDayRange(
  room: BookingRoom,
  first: string,
  last = first,
): BookingRange {
  return {
    start: format(roomWindow(room, first).start),
    end: format(roomWindow(room, last).end),
  };
}
export function isWholeDay(room: BookingRoom, range: BookingRange) {
  const from = DateTime.fromISO(range.start, { zone: room.timezone }),
    to = DateTime.fromISO(range.end, { zone: room.timezone });
  if (!from.isValid || !to.isValid || to <= from) return false;
  const full = wholeDayRange(
    room,
    bookingDay(room, range.start),
    bookingDay(room, range.end, true),
  );
  return (
    DateTime.fromISO(full.start, { zone: room.timezone }).toMillis() ===
      from.toMillis() &&
    DateTime.fromISO(full.end, { zone: room.timezone }).toMillis() ===
      to.toMillis()
  );
}
export function allDayAllowed(room: BookingRoom, date: string, type?: string) {
  if (
    (room.policy.exemptTypes || []).includes(
      type || room.policy.types?.[0] || "Internal",
    )
  )
    return true;
  if (room.policy.periods?.length)
    return (
      room.policy.maxDurationPeriods == null ||
      room.policy.maxDurationPeriods >= room.policy.periods.length
    );
  const window = roomWindow(room, date);
  return (
    room.policy.maxDurationMinutes == null ||
    window.end.diff(window.start, "minutes").minutes <=
      room.policy.maxDurationMinutes
  );
}
export function newBookingRange(
  room: BookingRoom,
  date: string,
  defaultPeriods = 1,
  from?: string,
  to?: string,
  explicit = false,
) {
  if (from) date = bookingDay(room, from);
  const window = roomWindow(room, date);
  const autoAllDay =
    !explicit && !!room.policy.defaultAllDay && allDayAllowed(room, date);
  const requested =
    from && !autoAllDay
      ? DateTime.fromISO(from, { zone: room.timezone })
      : window.start;
  const start = DateTime.fromMillis(
    Math.min(
      Math.max(requested.toMillis(), window.start.toMillis()),
      window.end.toMillis() - 1000,
    ),
    { zone: room.timezone },
  );
  const exempt = (room.policy.exemptTypes || []).includes(
    room.policy.types?.[0] || "Internal",
  );
  let end: DateTime;
  if (explicit && to) end = DateTime.fromISO(to, { zone: room.timezone });
  else if (room.policy.periods?.length) {
    const units = periodWindows(room, date),
      index = Math.max(
        0,
        units.findIndex((unit) => unit.start === start.toMillis()),
      );
    const count = Math.min(
      defaultPeriods,
      exempt || room.policy.maxDurationPeriods == null
        ? Infinity
        : room.policy.maxDurationPeriods,
    );
    end = DateTime.fromMillis(
      units[Math.min(units.length - 1, index + Math.max(1, count) - 1)].end,
      { zone: room.timezone },
    );
  } else {
    const slot = Math.max(1, Math.round((room.policy.slotMinutes || 30) * 60));
    const duration = Math.min(
      Math.max(
        slot,
        Math.round(((room.policy.defaultDurationMinutes || 60) * 60) / slot) *
          slot,
      ),
      exempt || room.policy.maxDurationMinutes == null
        ? Infinity
        : room.policy.maxDurationMinutes * 60,
    );
    end = DateTime.fromMillis(
      Math.min(
        start.plus({ seconds: duration }).toMillis(),
        window.end.toMillis(),
      ),
      { zone: room.timezone },
    );
  }
  const normal = { start: format(start), end: format(end) },
    range = autoAllDay ? wholeDayRange(room, date) : normal;
  return { ...range, allDay: autoAllDay || isWholeDay(room, range), normal };
}
