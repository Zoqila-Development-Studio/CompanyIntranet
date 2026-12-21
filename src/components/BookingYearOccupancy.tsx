import { useMemo } from "react";
import { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "@/lib/booking-api";
import type { CalendarSettings } from "@/lib/booking-calendar-settings";
import {
  yearMonths,
  yearMonthDays,
  normalYearSlots,
  type YearDay,
  type YearRun,
} from "@/lib/booking-year";
import "./booking-year.css";

function runClass(run: YearRun) {
  if (run.state !== "reserved") return `mrbs-year-${run.state}`;
  const row = run.rows[0];
  return (
    (run.rows.length > 1 || row.title === "Busy"
      ? "mrbs-private"
      : row.kind === "maintenance"
        ? "mrbs-maintenance"
        : /^(external|e)$/i.test(row.type || "")
          ? "mrbs-external"
          : "mrbs-internal") +
    (row.title !== "Busy" &&
    (row.status === "pending" || row.confirmed === false)
      ? " mrbs-tentative"
      : "")
  );
}
function runLabel(room: BookingRoom, day: YearDay, run: YearRun) {
  if (run.state === "unknown") return `${day.date}: Availability unverified`;
  const time = (instant: number) =>
    DateTime.fromMillis(instant, { zone: room.timezone }).toLocaleString(
      DateTime.TIME_WITH_SECONDS,
    );
  const range = room.policy.periods?.length
    ? "Named scheduling units"
    : `${time(run.start)}–${time(run.end)} (${room.timezone})`;
  return `${day.date}, ${range}: ${run.state === "reserved" ? run.rows.map((row) => (row.period_range ? `${row.title}, ${row.period_range}` : row.title)).join("; ") : run.state === "closed" ? "Closed" : "Unreserved"}`;
}
function Strip({ room, days }: { room: BookingRoom; days: YearDay[] }) {
  return (
    <span className="mrbs-year-strip" aria-hidden="true">
      {days.flatMap((day) =>
        day.runs.map((run, index) => (
          <span
            key={`${day.date}-${index}`}
            className={`mrbs-year-run ${runClass(run)}`}
            style={{ flexGrow: run.units, flexBasis: 0 }}
            title={runLabel(room, day, run)}
            data-year-date={day.date}
            data-year-state={run.state}
            data-year-units={run.units}
          >
            {run.state === "reserved"
              ? run.rows.map((row) => row.title).join(" / ")
              : run.state === "unknown"
                ? "?"
                : run.state === "closed"
                  ? "×"
                  : ""}
          </span>
        )),
      )}
    </span>
  );
}
function monthSummary(days: YearDay[]) {
  if (days.some((day) => !day.verified)) return "Availability unverified";
  const dates = days.filter((day) =>
    day.runs.some((run) => run.state === "reserved"),
  );
  const ids = new Set(
    dates.flatMap((day) =>
      day.runs.flatMap((run) => run.rows.map((row) => row.id)),
    ),
  );
  const closed = days.filter((day) => day.closed).length;
  return `${ids.size} reservations across ${dates.length} operating dates${closed ? `; ${closed} closed dates` : ""}. Open the month for individual reserved times.`;
}
export default function BookingYearOccupancy({
  rooms,
  rows,
  start,
  singleRoom,
  options,
  onDay,
  onMonth,
  onRoom,
  verified = true,
}: {
  rooms: BookingRoom[];
  rows: Reservation[];
  start: DateTime;
  singleRoom: boolean;
  options: CalendarSettings;
  onDay: (date: string) => void;
  onMonth: (date: string, roomId?: string) => void;
  onRoom: (roomId: string) => void;
  verified?: boolean;
}) {
  const visible = rooms.filter(
    (room) =>
      room.permissions.availability &&
      room.active !== false &&
      Number(room.active) !== 0 &&
      room.area_active !== false &&
      Number(room.area_active) !== 0,
  );
  const months = yearMonths(start);
  const data = useMemo(
    () =>
      new Map(
        visible.map((room) => [
          room.id,
          months.map((month) => yearMonthDays(room, month, rows, verified)),
        ]),
      ),
    [rooms, rows, start.toISODate(), verified],
  );
  if (!visible.length)
    return <p role="status">No rooms are available for this selection.</p>;
  const one = visible[0];
  // One pixel per normal scheduling unit matches the source strips. Fine-slot
  // schedules remain horizontal scroll content; every date still has a labelled link.
  const widths = months.map((month) =>
    Math.max(60, month.daysInMonth * Math.max(...visible.map(normalYearSlots))),
  );
  const roomLabel = (room: BookingRoom) => (
    <button
      type="button"
      onClick={() => onRoom(room.id)}
      aria-label={`Open ${room.name} single-room Year`}
    >
      {room.name}
      {room.capacity ? ` (${room.capacity})` : ""}
    </button>
  );
  const monthLabel = (month: DateTime) => (
    <button
      type="button"
      onClick={() => onMonth(month.toISODate())}
      aria-label={`Open ${month.toFormat("MMMM yyyy")} ${singleRoom ? one.name : "all rooms"} Month`}
    >
      {month.toFormat("MMM")}
    </button>
  );
  const header = () => (
    <tr>
      <th scope="col">{singleRoom ? "Month / day" : "Room / month"}</th>
      {singleRoom
        ? Array.from({ length: 31 }, (_, i) => (
            <th scope="col" key={i}>
              {i + 1}
            </th>
          ))
        : months.map((month) => (
            <th scope="col" key={month.toISODate()}>
              {monthLabel(month)}
            </th>
          ))}
      {options.rowLabelsBothSides && (
        <th scope="col">{singleRoom ? "Month" : "Room"}</th>
      )}
    </tr>
  );
  return (
    <div
      className="mrbs-year-occupancy"
      data-year-layout={singleRoom ? "single" : "all"}
    >
      <p className="sr-only">
        Year occupancy by operating slot. Unreserved and reserved time are
        separate. Open a day or month for its full schedule. Hidden weekdays
        remain visible in Year.
      </p>
      <div
        className="mrbs-scroll mrbs-year-scroll"
        tabIndex={0}
        aria-label="Scrollable Year occupancy timetable"
      >
        <table
          className="mrbs-year-table"
          aria-label={
            singleRoom
              ? `${one.name} Year occupancy by month and day`
              : "All-room Year occupancy by room and month"
          }
          style={{
            minWidth: singleRoom
              ? 110 +
                31 * Math.max(24, normalYearSlots(one)) +
                (options.rowLabelsBothSides ? 110 : 0)
              : 145 +
                widths.reduce((sum, width) => sum + width, 0) +
                (options.rowLabelsBothSides ? 145 : 0),
          }}
        >
          <colgroup>
            <col style={{ width: singleRoom ? 110 : 145 }} />
            {singleRoom
              ? Array.from({ length: 31 }, (_, i) => <col key={i} />)
              : widths.map((width, index) => (
                  <col key={index} style={{ width }} />
                ))}
            {options.rowLabelsBothSides && (
              <col style={{ width: singleRoom ? 110 : 145 }} />
            )}
          </colgroup>
          <thead>{header()}</thead>
          <tbody>
            {singleRoom
              ? months.map((month, index) => (
                  <tr key={month.toISODate()}>
                    <th scope="row">{monthLabel(month)}</th>
                    {Array.from({ length: 31 }, (_, dayIndex) => {
                      const day = data.get(one.id)[index][dayIndex];
                      return day ? (
                        <td key={day.date}>
                          <button
                            type="button"
                            className="mrbs-year-cell"
                            data-year-day={day.date}
                            onClick={() => onDay(day.date)}
                            aria-label={`Open ${one.name} ${day.date} Day; ${day.runs.map((run) => runLabel(one, day, run)).join(". ")}`}
                          >
                            <Strip room={one} days={[day]} />
                          </button>
                        </td>
                      ) : (
                        <td
                          key={dayIndex}
                          className="mrbs-year-invalid"
                          aria-label={`Invalid day ${dayIndex + 1} in ${month.toFormat("MMMM yyyy")}`}
                        />
                      );
                    })}
                    {options.rowLabelsBothSides && (
                      <th scope="row">{monthLabel(month)}</th>
                    )}
                  </tr>
                ))
              : visible.map((room) => (
                  <tr key={room.id}>
                    <th scope="row">{roomLabel(room)}</th>
                    {months.map((month, index) => (
                      <td key={month.toISODate()}>
                        <button
                          type="button"
                          className="mrbs-year-cell"
                          data-year-month={month.toISODate()}
                          data-year-room={room.id}
                          onClick={() => onMonth(month.toISODate(), room.id)}
                          aria-label={`Open ${room.name} ${month.toFormat("MMMM yyyy")} Month; ${monthSummary(data.get(room.id)[index])}`}
                        >
                          <Strip room={room} days={data.get(room.id)[index]} />
                        </button>
                      </td>
                    ))}
                    {options.rowLabelsBothSides && (
                      <th scope="row">{roomLabel(room)}</th>
                    )}
                  </tr>
                ))}
          </tbody>
          {options.columnLabelsBothEnds && <tfoot>{header()}</tfoot>}
        </table>
      </div>
      <p className="mrbs-year-key">
        <span className="mrbs-year-key-free">Unreserved</span>
        <span className="mrbs-internal">Reserved · title or Busy</span>
        <span className="mrbs-year-closed">× Closed</span>
        <span className="mrbs-year-unknown">? Unverified</span>
        <span>All dates shown; strips follow each room’s operating slots.</span>
      </p>
    </div>
  );
}
