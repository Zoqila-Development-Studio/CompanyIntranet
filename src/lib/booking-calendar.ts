import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "./booking-api";
import { periodWindows } from "./booking-periods.ts";

export const usesSlotBoundaries = (room: BookingRoom) =>
  !!room.policy.forceSlots ||
  ["round", "strict"].includes(room.policy.slotAlignment);

export const weekStart = (date: DateTime, first = 0) =>
  date.startOf("day").minus({ days: ((date.weekday % 7) - first + 7) % 7 });
export const clockSeconds = (value: string) =>
  String(value)
    .split(":")
    .reduce(
      (total, part, index) => total + Number(part) * [3600, 60, 1][index],
      0,
    );
export function roomWindow(room: BookingRoom, date: string) {
  const day = DateTime.fromISO(date, { zone: room.timezone }).startOf("day");
  const open = room.policy.open || "07:00",
    close = room.policy.close || "19:00";
  const start = DateTime.fromISO(date + "T" + open, { zone: room.timezone });
  let end = DateTime.fromISO(date + "T" + close, { zone: room.timezone });
  if (room.policy._closingDayOffset !== undefined)
    end = end.plus({ days: room.policy._closingDayOffset });
  else if (end <= start) end = end.plus({ days: 1 });
  const periods = periodWindows(room, date);
  return {
    start: periods.length
      ? DateTime.fromMillis(periods[0].start, { zone: room.timezone })
      : start,
    end: periods.length
      ? DateTime.fromMillis(periods[periods.length - 1].end, {
          zone: room.timezone,
        })
      : end,
    closed:
      !(room.policy.weekdays || [0, 1, 2, 3, 4, 5, 6]).includes(
        day.weekday % 7,
      ) || (room.policy.holidays || []).includes(date),
  };
}
export const reserved = (row: Reservation) =>
  !["cancelled", "rejected", "superseded"].includes(row.status);
export function windowBookings(
  rows: Reservation[],
  room: BookingRoom,
  date: string,
) {
  const { start, end } = roomWindow(room, date);
  return rows
    .filter(
      (row) =>
        row.room_id === room.id &&
        reserved(row) &&
        Date.parse(row.start) < end.toMillis() &&
        Date.parse(row.end) > start.toMillis(),
    )
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
export function freeIntervals(
  room: BookingRoom,
  date: string,
  rows: Reservation[],
) {
  const window = roomWindow(room, date);
  if (window.closed) return [];
  let cursor = window.start.toMillis();
  const end = window.end.toMillis(),
    gaps: { start: number; end: number }[] = [];
  for (const row of windowBookings(rows, room, date)) {
    const start = Math.max(Date.parse(row.start), window.start.toMillis());
    if (start > cursor) gaps.push({ start: cursor, end: start });
    cursor = Math.max(cursor, Math.min(Date.parse(row.end), end));
  }
  if (cursor < end) gaps.push({ start: cursor, end });
  return gaps;
}
export function slotInGap(
  room: BookingRoom,
  date: string,
  gap: { start: number; end: number },
  fraction = 0,
) {
  const periods = periodWindows(room, date).filter(
    (p) => p.start >= gap.start && p.end <= gap.end,
  );
  if (room.policy.periods?.length) {
    const selected =
      periods[
        Math.min(
          periods.length - 1,
          Math.floor(Math.max(0, Math.min(1, fraction)) * periods.length),
        )
      ];
    return selected ? { start: selected.start, end: selected.end } : null;
  }
  const slot = Math.max(
    1000,
    Math.round((room.policy.slotMinutes || 30) * 60000),
  );
  const origin = roomWindow(room, date).start.toMillis();
  const first = usesSlotBoundaries(room)
    ? origin + Math.ceil((gap.start - origin) / slot) * slot
    : gap.start;
  if (first >= gap.end || (usesSlotBoundaries(room) && first + slot > gap.end))
    return null;
  const desired =
    gap.start + Math.max(0, Math.min(1, fraction)) * (gap.end - gap.start);
  const last = Math.max(first, gap.end - slot);
  let start = Math.max(
    first,
    Math.min(last, origin + Math.floor((desired - origin) / slot) * slot),
  );
  if (usesSlotBoundaries(room))
    start = origin + Math.floor((start - origin) / slot) * slot;
  return { start, end: Math.min(start + slot, gap.end) };
}
export const calendarDays = (start: DateTime, count: number) =>
  Array.from({ length: count }, (_, i) => start.plus({ days: i }));

export type CalendarColumn = {
  room: BookingRoom;
  date: string;
  origin: number;
};
export type CalendarPoint = {
  column: number;
  offset: number;
  periodIndex?: number;
};
export function calendarRange(
  columns: CalendarColumn[],
  rows: Reservation[],
  from: CalendarPoint,
  to: CalendarPoint,
) {
  const anchor = columns[from.column];
  if (
    !anchor ||
    !columns[to.column] ||
    !Number.isFinite(from.offset) ||
    !Number.isFinite(to.offset)
  )
    return null;
  const isWeek = columns.every((c) => c.room.id === anchor.room.id);
  const requested = columns.slice(
    Math.min(from.column, to.column),
    Math.max(from.column, to.column) + 1,
  );
  const confined = isWeek
    ? anchor.room.policy.allowRepeats === false &&
      !anchor.room.permissions.manage
    : requested.some((c) => c.room.policy.allowMultiRoom === false);
  const last = confined ? from.column : to.column;
  const visibleColumns = columns.slice(
    Math.min(from.column, last),
    Math.max(from.column, last) + 1,
  );
  // A week rectangle means a daily series through the last selected date.
  // Hidden display days still belong to that series and must participate in
  // conflict preview; removing a visual column must never shift its end date.
  const firstColumn = visibleColumns[0],
    lastColumn = visibleColumns[visibleColumns.length - 1];
  const selectedDate = DateTime.fromISO(firstColumn.date, {
    zone: firstColumn.room.timezone,
  });
  const dayCount =
    Math.round(
      DateTime.fromISO(lastColumn.date, {
        zone: firstColumn.room.timezone,
      }).diff(selectedDate, "days").days,
    ) + 1;
  const chosen = isWeek
    ? calendarDays(selectedDate, dayCount).map((day) => ({
        room: firstColumn.room,
        date: day.toISODate(),
        origin: DateTime.fromISO(
          day.toISODate() +
            "T" +
            DateTime.fromMillis(firstColumn.origin, {
              zone: firstColumn.room.timezone,
            }).toFormat("HH:mm:ss"),
          { zone: firstColumn.room.timezone },
        ).toMillis(),
      }))
    : visibleColumns;
  const spans = chosen.map((c) => {
    const window = roomWindow(c.room, c.date);
    const periods = periodWindows(c.room, c.date);
    if (periods.length) {
      const index = (point: CalendarPoint) =>
        point.periodIndex ??
        periods.findIndex(
          (p) =>
            p.start <= c.origin + point.offset &&
            p.end > c.origin + point.offset,
        );
      const a = periods[Math.min(index(from), index(to))],
        b = periods[Math.max(index(from), index(to))];
      return {
        ...c,
        start: a?.start ?? NaN,
        end: b?.end ?? NaN,
        closed: window.closed,
      };
    }
    const slot = Math.max(
      1000,
      Math.round((c.room.policy.slotMinutes || 30) * 60000),
    );
    const origin = window.start.toMillis();
    const start =
      origin +
      Math.floor(
        (c.origin + Math.min(from.offset, to.offset) - origin) / slot,
      ) *
        slot;
    const end =
      origin +
      (Math.floor(
        (c.origin + Math.max(from.offset, to.offset) - origin) / slot,
      ) +
        1) *
        slot;
    return { ...c, start, end, closed: window.closed };
  });
  const invalid = spans.some(
    (s) =>
      !s.room.permissions.book ||
      s.closed ||
      !freeIntervals(s.room, s.date, rows).some(
        (gap) => s.start >= gap.start && s.end <= gap.end,
      ),
  );
  const first = spans[0];
  const clock = (n: number, zone: string) =>
    DateTime.fromMillis(n, { zone }).toFormat("HH:mm:ss");
  const mismatched = spans.some(
    (s) =>
      clock(s.start, s.room.timezone) !==
        clock(first.start, first.room.timezone) ||
      clock(s.end, s.room.timezone) !== clock(first.end, first.room.timezone),
  );
  return {
    spans,
    room: first.room,
    start: first.start,
    end: first.end,
    roomIds: [...new Set(spans.map((s) => s.room.id))],
    days: isWeek ? spans.length : 1,
    confined,
    error:
      chosen.length > 25
        ? "Choose up to 25 rooms at a time."
        : invalid
          ? "The selected range is not free or bookable in every cell."
          : mismatched
            ? "These rooms use different slot boundaries. Select one room or matching intervals."
            : "",
  };
}

export function resizedInterval(
  room: BookingRoom,
  date: string,
  rows: Reservation[],
  row: Reservation,
  edge: "start" | "end",
  instant: number,
) {
  if (!row.can_edit || !reserved(row) || !Number.isFinite(instant)) return null;
  const window = roomWindow(room, date);
  if (window.closed) return null;
  const start = Date.parse(row.start),
    end = Date.parse(row.end);
  if (
    (edge === "start" && start < window.start.toMillis()) ||
    (edge === "end" && end > window.end.toMillis())
  )
    return null;
  const slot = Math.max(
    1000,
    Math.round((room.policy.slotMinutes || 30) * 60000),
  );
  const minimum =
    usesSlotBoundaries(room) && !room.policy.periods?.length ? slot : 1000;
  const neighbours = windowBookings(rows, room, date).filter(
    (r) => r.id !== row.id,
  );
  let lower =
    edge === "start"
      ? Math.max(
          window.start.toMillis(),
          ...neighbours
            .filter((r) => Date.parse(r.end) <= start)
            .map((r) => Date.parse(r.end)),
        )
      : start + minimum;
  let upper =
    edge === "end"
      ? Math.min(
          window.end.toMillis(),
          ...neighbours
            .filter((r) => Date.parse(r.start) >= end)
            .map((r) => Date.parse(r.start)),
        )
      : end - minimum;
  const origin = window.start.toMillis();
  const periods = periodWindows(room, date);
  if (periods.length) {
    const boundaries = periods
      .map((p) => p[edge])
      .filter((n) => n >= lower && n <= upper);
    if (!boundaries.length) return null;
    const value = boundaries.reduce((best, at) =>
      Math.abs(at - instant) < Math.abs(best - instant) ? at : best,
    );
    return {
      start: edge === "start" ? value : start,
      end: edge === "end" ? value : end,
    };
  }
  if (usesSlotBoundaries(room)) {
    lower = origin + Math.ceil((lower - origin) / slot) * slot;
    upper = origin + Math.floor((upper - origin) / slot) * slot;
  }
  if (lower > upper) return null;
  const value = Math.max(
    lower,
    Math.min(upper, origin + Math.round((instant - origin) / slot) * slot),
  );
  return {
    start: edge === "start" ? value : start,
    end: edge === "end" ? value : end,
  };
}
