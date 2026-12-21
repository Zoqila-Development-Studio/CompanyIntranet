import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "./booking-api";
import { yearDay, type YearDay, type YearRun } from "./booking-year.ts";

export type OverviewAction =
  | { kind: "day" }
  | { kind: "booking"; row: Reservation }
  | { kind: "create"; start: number; end: number };

export function overviewRoomVisible(room: BookingRoom) {
  return !!room.permissions.availability &&
    room.active !== false && Number(room.active) !== 0 &&
    room.area_active !== false && Number(room.area_active) !== 0;
}

/** Same compressed scheduling units as Year; no per-slot DOM allocation. */
export function overviewDay(room: BookingRoom, date: string, rows: Reservation[], verified = true) {
  return yearDay(room, date, rows, verified && overviewRoomVisible(room));
}

/** Occupancy proportions, independent of the number of scheduling slots. */
export function overviewRunWeight(day: YearDay, run: YearRun) {
  return run.units / Math.max(1, day.normalSlots);
}

/** MRBS CalendarMultidayMultiroom: a whole day is one keyboard/click target. */
export function overviewAction(room: BookingRoom, day: YearDay, alwaysDay = false): OverviewAction {
  if (alwaysDay || !day.verified || day.normalSlots !== 1) return { kind: "day" };
  const booked = day.runs.flatMap((run) => run.rows);
  if (booked.length) return { kind: "booking", row: booked[0] };
  if (!day.closed && room.permissions.book) {
    return { kind: "create", start: day.runs[0].start, end: day.runs[day.runs.length - 1].end };
  }
  // Native permissions and closed-day policy remain authoritative for empty cells.
  return { kind: "day" };
}

export function overviewRunClass(run: YearRun) {
  if (run.state !== "reserved") return `mrbs-overview-${run.state}`;
  const row = run.rows[0];
  return (run.rows.length > 1 || row.title === "Busy" ? "mrbs-private" :
    row.kind === "maintenance" ? "mrbs-maintenance" :
    /^(external|e)$/i.test(row.type || "") ? "mrbs-external" : "mrbs-internal") +
    (row.title !== "Busy" && (row.status === "pending" || row.confirmed === false) ? " mrbs-tentative" : "");
}

/** Copy only calendar-visible titles and reserved ranges, never notes or owners. */
export function overviewRunLabel(room: BookingRoom, date: string, run: YearRun) {
  if (run.state === "unknown") return `${date}: Availability unverified`;
  const time = (instant: number) => DateTime.fromMillis(instant, { zone: room.timezone }).toFormat("HH:mm:ss");
  const range = room.policy.periods?.length ? "Named scheduling units" : `${time(run.start)}–${time(run.end)} (${room.timezone})`;
  const state = run.state === "reserved" ? run.rows.map((row) => row.period_range ? `${row.title}, ${row.period_range}` : row.title).join("; ") :
    run.state === "closed" ? "Closed" : "Unreserved";
  return `${date}, ${range}: ${state}`;
}

export function overviewCellLabel(room: BookingRoom, day: YearDay, action: OverviewAction) {
  const summary = day.runs.map((run) => overviewRunLabel(room, day.date, run)).join("; ");
  const verb = action.kind === "booking" ? "Open reservation" : action.kind === "create" ? "Create booking" : "Open Day";
  return `${verb}, ${room.name}, ${summary}`;
}
