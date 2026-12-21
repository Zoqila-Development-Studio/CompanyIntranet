import { useMemo } from "react";
import type { DateTime } from "luxon";
import type { BookingRoom, Reservation } from "@/lib/booking-api";
import type { CalendarSettings } from "@/lib/booking-calendar-settings";
import {
  overviewAction, overviewCellLabel, overviewDay, overviewRoomVisible,
  overviewRunClass, overviewRunLabel, overviewRunWeight,
} from "@/lib/booking-overview";
import "./booking-overview.css";

type Props = {
  rooms: BookingRoom[];
  days: DateTime[];
  rows: Reservation[];
  onOpen: (row: Reservation) => void;
  onNew: (room: BookingRoom, start: string, end: string, selection?: { roomIds: string[]; days: number; explicitRange?: boolean }) => void;
  onRoom: (id: string) => void;
  onDate: (date: string) => void;
  month?: boolean;
  options: CalendarSettings & { viewAllAlwaysGoToDayView?: boolean };
  verified?: boolean;
};

/** MRBS all-room Week/Month: room rows, date columns and compressed slot strips. */
export default function BookingRoomOverview({ rooms, days, rows, onOpen, onNew, onRoom, onDate, month, options, verified = true }: Props) {
  const visible = rooms.filter(overviewRoomVisible);
  const dates = days.filter((day) => !options.hiddenDays.includes(day.weekday % 7));
  const data = useMemo(() => new Map(rooms.filter(overviewRoomVisible).map((room) => [room.id,
    days.map((day) => overviewDay(room, day.toISODate(), rows, verified)),
  ])), [rooms, days, rows, verified]);
  if (!visible.length) return <p role="status">No rooms are available for this selection.</p>;
  // Source FlexDiv imposes one pixel per slot. Keep the same proportions in
  // bounded date columns so second-resolution schedules remain usable.
  const dateWidth = month ? 36 : 95;
  const roomLabel = (room: BookingRoom) => <button type="button" onClick={() => onRoom(room.id)}
    aria-label={`Open ${room.name} single-room ${month ? "Month" : "Week"}`}>
    {room.name}{room.capacity ? ` (${room.capacity})` : ""}
  </button>;
  const header = () => <tr>
    <th scope="col">Room</th>
    {dates.map((day) => <th key={day.toISODate()} scope="col"><button type="button"
      onClick={() => onDate(day.toISODate())} aria-label={`Open ${day.toFormat("cccc, d MMMM yyyy")} all rooms Day`}>
      {day.toFormat(month ? "ccc" : "cccc")}<span>{day.toFormat(month ? "d" : "MMM d")}</span>
    </button></th>)}
    {options.rowLabelsBothSides && <th scope="col" className="mrbs-last-label">Room</th>}
  </tr>;
  return <div className="mrbs-overview"><div className="mrbs-scroll" role="region"
    aria-label={`All rooms ${month ? "month" : "week"} calendar`} tabIndex={0}>
    <table className={`mrbs-room-matrix mrbs-occupancy-matrix ${month ? "mrbs-month-matrix" : ""}`}
      aria-label={`All rooms ${month ? "Month" : "Week"} occupancy`}
      style={{ minWidth: 145 * (options.rowLabelsBothSides ? 2 : 1) + dates.length * dateWidth }}>
      <colgroup><col style={{ width: 145 }} />{dates.map((day) => <col key={day.toISODate()} style={{ width: dateWidth }} />)}
        {options.rowLabelsBothSides && <col style={{ width: 145 }} />}</colgroup>
      <thead>{header()}</thead><tbody>{visible.map((room) => <tr key={room.id}>
        <th scope="row">{roomLabel(room)}</th>{dates.map((date) => {
          const day = data.get(room.id).find((value) => value.date === date.toISODate());
          const action = overviewAction(room, day, options.viewAllAlwaysGoToDayView);
          return <td key={day.date}><button type="button" className="mrbs-overview-cell"
            data-overview-date={day.date} data-overview-room={room.id} data-overview-action={action.kind}
            aria-label={overviewCellLabel(room, day, action)} onClick={() => {
              if (action.kind === "booking") onOpen(action.row);
              else if (action.kind === "create") onNew(room, new Date(action.start).toISOString(), new Date(action.end).toISOString(), { roomIds: [room.id], days: 1, explicitRange: true });
              else onDate(day.date);
            }}><span className="mrbs-overview-strip" aria-hidden="true">{day.runs.map((run, index) => <span
              key={index} className={`mrbs-overview-run ${overviewRunClass(run)}`}
              style={{ flexGrow: overviewRunWeight(day, run), flexShrink: 1, flexBasis: 0 }}
              title={overviewRunLabel(room, day.date, run)} data-overview-state={run.state} data-overview-units={run.units}>
              {run.state === "reserved" ? run.rows.map((row) => row.title).join(" / ") : run.state === "closed" ? "×" : run.state === "unknown" ? "?" : ""}
            </span>)}</span></button></td>;
        })}{options.rowLabelsBothSides && <th scope="row" className="mrbs-last-label">{roomLabel(room)}</th>}
      </tr>)}</tbody>{options.columnLabelsBothEnds && <tfoot>{header()}</tfoot>}
    </table>
  </div><p className="mrbs-overview-key"><span className="mrbs-internal">Reserved</span><span className="mrbs-private">Busy</span>
    <span className="mrbs-overview-closed">Closed</span><span>Unshaded: unreserved. Open a day for individual times.</span></p></div>;
}
