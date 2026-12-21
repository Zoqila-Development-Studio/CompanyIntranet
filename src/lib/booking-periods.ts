import { DateTime } from "luxon";
import type { BookingRoom } from "./booking-api";

export type PeriodWindow = { name: string; start: number; end: number };
export function periodWindows(room: BookingRoom, date: string): PeriodWindow[] {
  const day = DateTime.fromISO(date, { zone: room.timezone }).startOf("day");
  return (room.policy.periods || []).map((period, index) => {
    const start = day.set({ hour: 12 }).plus({ minutes: index });
    const end = start.plus({ minutes: 1 });
    return { name: period.name, start: start.toMillis(), end: end.toMillis() };
  });
}
/** Equal named units; clock gaps have no display width. */
export function periodPosition(
  periods: PeriodWindow[],
  instant: number,
  edge: "start" | "end" = "start",
) {
  if (edge === "end") {
    for (let index = periods.length - 1; index >= 0; index--) {
      const period = periods[index];
      if (instant > period.start)
        return (
          index +
          Math.min(1, (instant - period.start) / (period.end - period.start))
        );
    }
    return 0;
  }
  const index = periods.findIndex((p) => instant < p.end);
  if (index < 0) return periods.length;
  const period = periods[index];
  return (
    index + Math.max(0, (instant - period.start) / (period.end - period.start))
  );
}
export function periodBoundary(
  periods: PeriodWindow[],
  position: number,
  edge: "start" | "end",
) {
  const index = Math.max(
    0,
    Math.min(
      periods.length - 1,
      Math.round(position) - (edge === "end" ? 1 : 0),
    ),
  );
  return periods[index]?.[edge];
}
export function periodDate(
  room: BookingRoom,
  instant: string,
  edge: "start" | "end",
) {
  const value = DateTime.fromISO(instant, { zone: room.timezone });
  for (const date of [value.toISODate(), value.minus({ days: 1 }).toISODate()])
    if (periodWindows(room, date).some((p) => p[edge] === value.toMillis()))
      return date;
  return value.toISODate();
}
export function periodRangeLabel(
  room: BookingRoom,
  date: string,
  start: number,
  end: number,
) {
  const units = periodWindows(room, date);
  const a = units.findIndex((p) => p.start === start),
    b = units.findIndex((p) => p.end === end);
  return a >= 0 && b >= a
    ? units[a].name + (a === b ? "" : "–" + units[b].name)
    : "Select complete periods";
}
