import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "./booking-api";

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
  if (end <= start) end = end.plus({ days: 1 });
  return {
    start,
    end,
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
  const slot = Math.max(
    1000,
    Math.round((room.policy.slotMinutes || 30) * 60000),
  );
  const origin = roomWindow(room, date).start.toMillis();
  const first = room.policy.forceSlots
    ? origin + Math.ceil((gap.start - origin) / slot) * slot
    : gap.start;
  if (first >= gap.end || (room.policy.forceSlots && first + slot > gap.end))
    return null;
  const desired =
    gap.start + Math.max(0, Math.min(1, fraction)) * (gap.end - gap.start);
  const last = Math.max(first, gap.end - slot);
  let start = Math.max(
    first,
    Math.min(last, origin + Math.floor((desired - origin) / slot) * slot),
  );
  if (room.policy.forceSlots)
    start = origin + Math.floor((start - origin) / slot) * slot;
  return { start, end: Math.min(start + slot, gap.end) };
}
export const calendarDays = (start: DateTime, count: number) =>
  Array.from({ length: count }, (_, i) => start.plus({ days: i }));
