import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from "react";
import { DateTime } from "luxon";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import type { BookingRoom, Reservation } from "@/lib/booking-api";
import {
  calendarDefaults,
  calendarYearStart,
  calendarWeekNumber,
  calendarFirstWeekContainsDate,
  calendarWeekNumbersAllowed,
  visibleCalendarDay,
  type CalendarSettings,
} from "@/lib/booking-calendar-settings";
import {
  calendarDays,
  clockSeconds,
  freeIntervals,
  reserved,
  roomWindow,
  slotInGap,
  weekStart,
  windowBookings,
  calendarRange,
  resizedInterval,
  type CalendarPoint,
} from "@/lib/booking-calendar";
import { Button } from "./ui/button";
import { Calendar } from "./ui/calendar";
import "./booking-calendar.css";
import BookingTimetableFrame from "./BookingTimetableFrame";
import {
  periodWindows,
  periodPosition,
  periodBoundary,
  periodRangeLabel,
} from "@/lib/booking-periods";

type Props = {
  rooms: BookingRoom[];
  rows: Reservation[];
  date: string;
  view: string;
  roomId: string;
  zone: string;
  search: string;
  onDate: (date: string) => void;
  onView: (view: string) => void;
  onRoom: (id: string) => void;
  onOpen: (row: Reservation) => void;
  onNew: (
    room: BookingRoom,
    start: string,
    end: string,
    selection?: { roomIds: string[]; days: number; explicitRange?: boolean },
  ) => void;
  onResize?: (row: Reservation, start: string, end: string) => Promise<void>;
  options?: CalendarSettings;
  isBookAdmin?: boolean;
};
type Gesture = {
  version: string;
  pointer: number;
  mode: "new" | "start" | "end";
  from: CalendarPoint;
  to: CalendarPoint;
  row?: Reservation;
  outside: boolean;
};
const time = (instant: string | number, zone: string) =>
  (typeof instant === "number"
    ? DateTime.fromMillis(instant, { zone })
    : DateTime.fromISO(instant, { zone })
  ).toLocaleString(DateTime.TIME_SIMPLE);
const localISO = (instant: number, zone: string) =>
  DateTime.fromMillis(instant, { zone }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
function bookingClass(row: Reservation) {
  return (
    "mrbs-reservation " +
    (row.title === "Busy"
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
function Booking({
  row,
  zone,
  onOpen,
  style,
  compact = false,
}: {
  row: Reservation;
  zone: string;
  onOpen: (row: Reservation) => void;
  style?: CSSProperties;
  compact?: boolean;
}) {
  const range =
    row.period_range ||
    (row.period_mode === "untimed"
      ? "Period boundaries changed"
      : time(row.start, zone) + "–" + time(row.end, zone));
  return (
    <button
      type="button"
      style={style}
      className={bookingClass(row)}
      onClick={() => onOpen(row)}
      title={`${range} ${row.title}`}
      aria-label={`${row.title}, ${DateTime.fromISO(row.start, { zone }).toLocaleString(DateTime.DATE_FULL)}, ${range}, ${row.room_name}${row.title !== "Busy" && row.status === "pending" ? ", pending approval" : ""}`}
    >
      {row.title !== "Busy" && row.status === "pending" && (
        <span aria-label="Pending approval">? </span>
      )}
      {row.title !== "Busy" && row.series_id && (
        <span aria-label="Recurring">↻ </span>
      )}
      {compact && <span className="mrbs-booking-time">{range} </span>}
      <span>{row.title}</span>
      {row.title !== "Busy" && row.confirmed === false && (
        <span className="sr-only"> · Tentative</span>
      )}
    </button>
  );
}
function RoomDay({
  room,
  date,
  rows,
  onOpen,
  onNew,
  minimumHeight = false,
}: {
  room: BookingRoom;
  date: string;
  rows: Reservation[];
  onOpen: Props["onOpen"];
  onNew: Props["onNew"];
  minimumHeight?: boolean;
}) {
  const bookings = windowBookings(rows, room, date),
    window = roomWindow(room, date);
  const slot = freeIntervals(room, date, rows)
    .map((gap) => slotInGap(room, date, gap))
    .find(Boolean);
  return (
    <div
      className={`mrbs-date-cell ${window.closed ? "mrbs-closed" : ""} ${minimumHeight ? "mrbs-month-cell" : ""}`}
    >
      {slot && room.permissions.book && (
        <button
          className="mrbs-empty-day"
          type="button"
          aria-label={`Book ${room.name} on ${date}`}
          onClick={() =>
            onNew(
              room,
              localISO(slot.start, room.timezone),
              localISO(slot.end, room.timezone),
            )
          }
        >
          <span className="sr-only">Add booking</span>
        </button>
      )}
      {window.closed && <span className="mrbs-closed-label">Closed</span>}
      <div className="mrbs-cell-bookings">
        {bookings.map((row) => (
          <Booking
            key={row.id}
            row={row}
            zone={room.timezone}
            onOpen={onOpen}
            compact
          />
        ))}
      </div>
    </div>
  );
}
function Timetable({
  columns,
  rows,
  onOpen,
  onNew,
  onRoom,
  onDate,
  onResize,
  showTimeline = true,
  options = calendarDefaults,
}: {
  columns: {
    room: BookingRoom;
    date: string;
    label: string;
    sublabel?: string;
  }[];
  rows: Reservation[];
  onOpen: Props["onOpen"];
  onNew: Props["onNew"];
  onRoom?: Props["onRoom"];
  onDate?: Props["onDate"];
  onResize?: Props["onResize"];
  showTimeline?: boolean;
  options?: CalendarSettings;
}) {
  const horizontal = !!columns[0]?.room.policy.timesAlongTop;
  const periodLanes = columns.map((c) => periodWindows(c.room, c.date));
  const namedPeriods = periodLanes[0]?.length > 0;
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!showTimeline) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [showTimeline]);
  const windows = columns.map((column) => roomWindow(column.room, column.date));
  const base = Math.min(
    ...columns.map((column) =>
      clockSeconds(column.room.policy.open || "07:00"),
    ),
  );
  const clock = `${String(Math.floor(base / 3600)).padStart(2, "0")}:${String(Math.floor(base / 60) % 60).padStart(2, "0")}:${String(base % 60).padStart(2, "0")}`;
  // Construct each local start independently. Adding elapsed hours to midnight
  // shifts wall-clock opening times on daylight-saving transition dates.
  const origins = columns.map(
    (column, index) =>
      periodLanes[index][0]?.start ??
      DateTime.fromISO(column.date + "T" + clock, {
        zone: column.room.timezone,
      }).toMillis(),
  );
  const duration = Math.max(
    ...windows.map((window, i) => (window.end.toMillis() - origins[i]) / 1000),
  );
  const configuredSlot = Math.min(
    ...columns.map((column) =>
      Math.max(1, Math.round((column.room.policy.slotMinutes || 30) * 60)),
    ),
  );
  const slot =
    configuredSlot * Math.max(1, Math.ceil(duration / configuredSlot / 120));
  const count = namedPeriods
      ? periodLanes[0].length
      : Math.ceil(duration / slot),
    unitSize = horizontal
      ? namedPeriods || options.showSlotEndTime
        ? 132
        : 84
      : 27,
    extent = count * unitSize;
  const axisPosition = (
    instant: number,
    index: number,
    edge: "start" | "end" = "start",
  ) =>
    namedPeriods
      ? periodPosition(periodLanes[index], instant, edge) * unitSize
      : ((instant - origins[index]) / (slot * 1000)) * unitSize;
  const spanStyle = (
    start: number,
    end: number,
    index: number,
    minimum = 0,
  ): CSSProperties => {
    const position = Math.max(0, axisPosition(start, index));
    const length = Math.max(
      minimum,
      axisPosition(end, index, "end") - axisPosition(start, index),
    );
    return horizontal
      ? { left: position, width: length }
      : { top: position, height: length };
  };
  const grid = useRef<HTMLDivElement>(null);
  const currentGesture = useRef<Gesture | null>(null);
  const suppressClick = useRef(0);
  const discardClick = useRef(false);
  const [gesture, setGesture] = useState<Gesture | null>(null);
  const [pending, setPending] = useState("");
  const [notice, setNotice] = useState("");
  const model = columns.map((c, index) => ({ ...c, origin: origins[index] }));
  const version = JSON.stringify([
    columns.map((c) => [c.room.id, c.date, c.room.policy, c.room.permissions]),
    rows.map((r) => [r.id, r.revision, r.can_edit]),
  ]);
  const location = JSON.stringify(columns.map((c) => [c.room.id, c.date]));
  const paint = (value: Gesture | null) => {
    currentGesture.current = value;
    setGesture(value);
  };
  const cancelChanged = () => {
    const active = currentGesture.current;
    discardClick.current = true;
    suppressClick.current = Date.now() + 350;
    paint(null);
    setNotice("The calendar changed. Start your selection again.");
    if (active && grid.current?.hasPointerCapture(active.pointer))
      grid.current.releasePointerCapture(active.pointer);
  };
  useLayoutEffect(() => {
    if (currentGesture.current && currentGesture.current.version !== version)
      cancelChanged();
  }, [version]);
  useEffect(() => {
    setNotice("");
  }, [location]);
  useEffect(() => {
    const cancel = (event: KeyboardEvent) => {
      if (event.key === "Escape" && currentGesture.current) {
        suppressClick.current = Date.now() + 350;
        paint(null);
        setNotice("Calendar change cancelled.");
      }
    };
    window.addEventListener("keydown", cancel);
    return () => {
      window.removeEventListener("keydown", cancel);
      currentGesture.current = null;
    };
  }, []);
  const point = (
    event: PointerEvent<HTMLDivElement>,
    fixed?: number,
    edge?: "start" | "end",
  ): CalendarPoint | null => {
    const container = grid.current?.getBoundingClientRect();
    if (
      !container ||
      event.clientX < container.left ||
      event.clientX > container.right ||
      event.clientY < container.top ||
      event.clientY > container.bottom
    )
      return null;
    const elements = [
      ...grid.current.querySelectorAll<HTMLElement>("[data-calendar-column]"),
    ];
    const index =
      fixed ??
      elements.findIndex((el) => {
        const b = el.getBoundingClientRect();
        return (
          event.clientX >= b.left &&
          event.clientX < b.right &&
          event.clientY >= b.top &&
          event.clientY <= b.bottom
        );
      });
    if (index < 0 || !elements[index]) return null;
    const bounds = elements[index].getBoundingClientRect();
    if (
      horizontal
        ? event.clientX < bounds.left || event.clientX > bounds.right
        : event.clientY < bounds.top || event.clientY > bounds.bottom
    )
      return null;
    const position = Math.max(
      0,
      Math.min(
        count - 0.00001,
        (horizontal
          ? (event.clientX - bounds.left) / bounds.width
          : (event.clientY - bounds.top) / bounds.height) * count,
      ),
    );
    if (namedPeriods)
      return {
        column: index,
        offset:
          (edge
            ? periodBoundary(periodLanes[index], position, edge)
            : periodLanes[index][Math.floor(position)].start) - origins[index],
        periodIndex: Math.floor(position),
      };
    return {
      column: index,
      offset:
        (horizontal
          ? (event.clientX - bounds.left) / bounds.width
          : (event.clientY - bounds.top) / bounds.height) *
        count *
        slot *
        1000,
    };
  };
  const proposal = (value: Gesture) =>
    value.mode === "new"
      ? calendarRange(model, rows, value.from, value.to)
      : null;
  const resize = (value: Gesture) =>
    value.row && value.mode !== "new"
      ? resizedInterval(
          columns[value.from.column].room,
          columns[value.from.column].date,
          rows,
          value.row,
          value.mode,
          origins[value.from.column] + value.to.offset,
        )
      : null;
  const commitResize = async (
    row: Reservation,
    value: { start: number; end: number } | null,
  ) => {
    if (
      !onResize ||
      !value ||
      pending ||
      (value.start === Date.parse(row.start) &&
        value.end === Date.parse(row.end))
    )
      return;
    setPending(row.id);
    setNotice("Saving booking time…");
    try {
      await onResize(
        row,
        new Date(value.start).toISOString(),
        new Date(value.end).toISOString(),
      );
      setNotice("Booking time saved.");
    } catch (e) {
      setNotice(
        e.message ||
          "Booking time could not be saved. The original reservation is unchanged.",
      );
    } finally {
      setPending("");
    }
  };
  const begin = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button === 0) {
      discardClick.current = false;
      suppressClick.current = 0;
    }
    if (event.button !== 0 || event.pointerType === "touch" || pending) return;
    const target = event.target as HTMLElement;
    const handle = target.closest<HTMLElement>("[data-calendar-resize]");
    const free = target.closest<HTMLElement>(".mrbs-free-space");
    if (!handle && !free) return;
    const first = point(
      event,
      undefined,
      handle?.dataset.calendarResize as "start" | "end" | undefined,
    );
    if (!first) return;
    const row = handle
      ? rows.find((r) => r.id === handle.dataset.bookingId && r.can_edit)
      : undefined;
    if (handle && (!row || !onResize)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setNotice("");
    paint({
      version,
      pointer: event.pointerId,
      from: first,
      to: first,
      mode: handle ? (handle.dataset.calendarResize as "start" | "end") : "new",
      row,
      outside: false,
    });
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const active = currentGesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    if (active.version !== version) {
      cancelChanged();
      return;
    }
    const next = point(
      event,
      active.mode === "new" ? undefined : active.from.column,
      active.mode === "new" ? undefined : active.mode,
    );
    paint({ ...active, to: next || active.to, outside: !next });
  };
  const finish = (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const active = currentGesture.current;
    if (!active || active.pointer !== event.pointerId) return;
    if (active.version !== version) {
      event.preventDefault();
      cancelChanged();
      return;
    }
    event.preventDefault();
    suppressClick.current = Date.now() + 350;
    const end = point(
      event,
      active.mode === "new" ? undefined : active.from.column,
      active.mode === "new" ? undefined : active.mode,
    );
    paint(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (cancelled || !end) {
      setNotice("Calendar change cancelled.");
      return;
    }
    const value = { ...active, to: end, outside: false };
    if (active.mode === "new") {
      const selected = proposal(value);
      if (selected?.error) {
        setNotice(selected.error);
        return;
      }
      if (selected)
        onNew(
          selected.room,
          localISO(selected.start, selected.room.timezone),
          localISO(selected.end, selected.room.timezone),
          {
            roomIds: selected.roomIds,
            days: selected.days,
            explicitRange:
              active.from.column !== end.column ||
              (active.from.periodIndex ?? active.from.offset) !==
                (end.periodIndex ?? end.offset),
          },
        );
    } else if (active.row) void commitResize(active.row, resize(value));
  };
  const selection = gesture && !gesture.outside ? proposal(gesture) : null;
  const changedTime = gesture && !gesture.outside ? resize(gesture) : null;
  const renderLane = (index: number) => {
    const column = columns[index];
    const window = windows[index],
      origin = origins[index];
    const bookings = windowBookings(rows, column.room, column.date);
    const newSlot = (
      gap: { start: number; end: number },
      event: MouseEvent<HTMLButtonElement>,
    ) => {
      const bounds = event.currentTarget.getBoundingClientRect();
      const selected = slotInGap(
        column.room,
        column.date,
        gap,
        event.detail
          ? horizontal
            ? (event.clientX - bounds.left) / bounds.width
            : (event.clientY - bounds.top) / bounds.height
          : 0,
      );
      if (selected)
        onNew(
          column.room,
          localISO(selected.start, column.room.timezone),
          localISO(selected.end, column.room.timezone),
        );
    };
    return (
      <div
        data-calendar-column={index}
        className={`mrbs-time-column ${window.closed ? "mrbs-closed" : ""}`}
        style={
          {
            ...(horizontal
              ? { width: extent, height: 56 }
              : { height: extent }),
            "--slot-height": `${unitSize}px`,
          } as CSSProperties & { "--slot-height": string }
        }
      >
        {window.start.toMillis() > origin && (
          <div
            className="mrbs-outside-hours"
            style={spanStyle(origin, window.start.toMillis(), index)}
          />
        )}
        {!namedPeriods &&
          window.end.toMillis() < origin + count * slot * 1000 && (
            <div
              className="mrbs-outside-hours"
              style={spanStyle(
                window.end.toMillis(),
                origin + count * slot * 1000,
                index,
              )}
            />
          )}
        {window.closed && <span className="mrbs-closed-label">Closed</span>}
        {column.room.permissions.book &&
          freeIntervals(column.room, column.date, rows)
            .flatMap((gap) =>
              namedPeriods
                ? periodLanes[index].filter(
                    (p) => p.start >= gap.start && p.end <= gap.end,
                  )
                : [gap],
            )
            .filter((gap) => slotInGap(column.room, column.date, gap))
            .map((gap) => (
              <button
                key={gap.start}
                type="button"
                disabled={!!pending}
                className="mrbs-free-space"
                style={spanStyle(gap.start, gap.end, index)}
                onClick={(event) => newSlot(gap, event)}
                aria-label={`Book ${column.room.name}, ${column.date}, free ${namedPeriods ? periodLanes[index].find((p) => p.start === gap.start)?.name : time(gap.start, column.room.timezone) + "–" + time(gap.end, column.room.timezone)}`}
              />
            ))}
        {bookings.map((row) => (
          <div
            key={row.id}
            className="mrbs-reservation-position"
            style={spanStyle(
              Math.max(Date.parse(row.start), window.start.toMillis()),
              Math.min(Date.parse(row.end), window.end.toMillis()),
              index,
              9,
            )}
          >
            <Booking
              row={row}
              zone={column.room.timezone}
              onOpen={onOpen}
              style={{ height: "100%" }}
            />
            {onResize &&
              row.can_edit &&
              (["start", "end"] as const)
                .filter((edge) =>
                  edge === "start"
                    ? Date.parse(row.start) >= window.start.toMillis()
                    : Date.parse(row.end) <= window.end.toMillis(),
                )
                .map((edge) => (
                  <button
                    key={edge}
                    type="button"
                    className={`mrbs-resize-handle mrbs-resize-${edge}`}
                    data-calendar-resize={edge}
                    data-booking-id={row.id}
                    disabled={!!pending}
                    aria-label={`Adjust ${edge} ${namedPeriods ? "period" : "time"} for ${row.title}`}
                    title={`Drag to resize; use ${horizontal ? "Left/Right" : "Up/Down"} for one ${namedPeriods ? "period" : "slot"}, Enter for booking details`}
                    onClick={() => onOpen(row)}
                    onKeyDown={(event) => {
                      if (
                        !(
                          horizontal
                            ? ["ArrowLeft", "ArrowRight"]
                            : ["ArrowUp", "ArrowDown"]
                        ).includes(event.key)
                      )
                        return;
                      event.preventDefault();
                      event.stopPropagation();
                      const direction = ["ArrowUp", "ArrowLeft"].includes(
                        event.key,
                      )
                        ? -1
                        : 1;
                      const periodIndex = periodLanes[index].findIndex(
                        (p) => p[edge] === Date.parse(row[edge]),
                      );
                      const at = namedPeriods
                        ? periodLanes[index][
                            Math.max(
                              0,
                              Math.min(count - 1, periodIndex + direction),
                            )
                          ]?.[edge]
                        : Date.parse(row[edge]) +
                          (["ArrowUp", "ArrowLeft"].includes(event.key)
                            ? -1
                            : 1) *
                            (column.room.policy.slotMinutes || 30) *
                            60000;
                      void commitResize(
                        row,
                        resizedInterval(
                          column.room,
                          column.date,
                          rows,
                          row,
                          edge,
                          at,
                        ),
                      );
                    }}
                  />
                ))}
          </div>
        ))}
        {selection?.spans
          .filter((s) => s.room.id === column.room.id && s.date === column.date)
          .map((s) => (
            <div
              key="selection"
              aria-hidden="true"
              className={`mrbs-drag-preview ${selection.error ? "mrbs-drag-invalid" : ""}`}
              style={spanStyle(s.start, s.end, index)}
            />
          ))}
        {changedTime && gesture?.from.column === index && (
          <div
            aria-hidden="true"
            className="mrbs-drag-preview"
            style={spanStyle(changedTime.start, changedTime.end, index)}
          />
        )}
        {showTimeline &&
          !column.room.policy.periods?.length &&
          now >= window.start.toMillis() &&
          now < window.end.toMillis() && (
            <div
              className="mrbs-now-line"
              data-calendar-now
              title={`Current time: ${time(now, column.room.timezone)}`}
              style={
                horizontal
                  ? { left: axisPosition(now, index) }
                  : { top: axisPosition(now, index) }
              }
            >
              <span className="sr-only">
                Current time {time(now, column.room.timezone)}
              </span>
            </div>
          )}
      </div>
    );
  };
  return (
    <>
      <p className="mrbs-gesture-help">
        Drag free {namedPeriods ? "periods" : "time"} to select a range. Drag a
        booking's {horizontal ? "left or right" : "top or bottom"} edge to
        adjust its time; changes apply to that occurrence. Use booking details
        for series changes.
      </p>
      <p
        role="status"
        className="mrbs-gesture-status"
        title={notice || selection?.error || undefined}
      >
        {notice ||
          selection?.error ||
          (selection
            ? `${namedPeriods ? periodRangeLabel(selection.room, selection.spans[0].date, selection.start, selection.end) : time(selection.start, selection.room.timezone) + "–" + time(selection.end, selection.room.timezone)} · ${selection.roomIds.length > 1 ? selection.roomIds.length + " rooms" : selection.days > 1 ? selection.days + " daily occurrences" : selection.room.name}${selection.confined ? " · Room policy limits selection to this column" : ""}`
            : changedTime
              ? namedPeriods
                ? periodRangeLabel(
                    columns[gesture.from.column].room,
                    columns[gesture.from.column].date,
                    changedTime.start,
                    changedTime.end,
                  )
                : `${time(changedTime.start, columns[gesture.from.column].room.timezone)}–${time(changedTime.end, columns[gesture.from.column].room.timezone)}`
              : "\u00a0")}
      </p>
      {windows.some((window) => window.start.offset !== window.end.offset) && (
        <p className="mrbs-scale-note">
          Daylight saving time changes within this schedule. Booking details and
          free-space controls show the exact local times.
        </p>
      )}
      {!namedPeriods && slot !== configuredSlot && (
        <p className="mrbs-scale-note">
          Time scale: {slot / 60} minutes. Booking details retain exact times;
          click free space to choose a configured slot.
        </p>
      )}
      <div
        ref={grid}
        className="mrbs-scroll"
        role="region"
        aria-label="Booking timetable"
        tabIndex={0}
        aria-busy={!!pending}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={(event) => finish(event)}
        onPointerCancel={(event) => finish(event, true)}
        onClickCapture={(event) => {
          if (
            event.detail &&
            (discardClick.current || Date.now() < suppressClick.current)
          ) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
      >
        <BookingTimetableFrame
          horizontal={horizontal}
          count={count}
          extent={extent}
          unitSize={unitSize}
          labelWidth={
            horizontal || namedPeriods
              ? 176
              : options.showSlotEndTime
                ? 132
                : 64
          }
          laneCount={columns.length}
          labelName={onDate ? "Date" : "Room"}
          axisName={namedPeriods ? "Period" : "Time"}
          rowLabelsBothSides={options.rowLabelsBothSides}
          columnLabelsBothEnds={options.columnLabelsBothEnds}
          labels={Array.from({ length: count }, (_, index) => {
            if (namedPeriods) return periodLanes[0][index].name;
            const start = origins[0] + index * slot * 1000;
            return (
              time(start, columns[0].room.timezone) +
              (options.showSlotEndTime
                ? "–" + time(start + slot * 1000, columns[0].room.timezone)
                : "")
            );
          })}
          renderLabel={(index) => {
            const column = columns[index];
            return (
              <button
                type="button"
                onClick={() => {
                  if (onRoom) onRoom(column.room.id);
                  if (onDate) onDate(column.date);
                }}
              >
                {column.label}
                {column.sublabel && <span>{column.sublabel}</span>}
              </button>
            );
          }}
          renderLane={renderLane}
        />
      </div>
    </>
  );
}

function RoomMatrix({
  rooms,
  days,
  rows,
  onOpen,
  onNew,
  onRoom,
  onDate,
  month,
  options = calendarDefaults,
}: {
  rooms: BookingRoom[];
  days: DateTime[];
  rows: Reservation[];
  onOpen: Props["onOpen"];
  onNew: Props["onNew"];
  onRoom: Props["onRoom"];
  onDate: Props["onDate"];
  month?: boolean;
  options?: CalendarSettings;
}) {
  const roomLabel = (room: BookingRoom) => (
    <button type="button" onClick={() => onRoom(room.id)}>
      {room.name}
    </button>
  );
  const header = () => (
    <tr>
      <th scope="col">Room</th>
      {days.map((day) => (
        <th key={day.toISODate()} scope="col">
          <button type="button" onClick={() => onDate(day.toISODate())}>
            {day.toFormat(month ? "ccc" : "cccc")}
            <span>{day.toFormat(month ? "d" : "MMM d")}</span>
          </button>
        </th>
      ))}
      {options.rowLabelsBothSides && (
        <th scope="col" className="mrbs-last-label">
          Room
        </th>
      )}
    </tr>
  );
  return (
    <div
      className="mrbs-scroll"
      role="region"
      aria-label={
        month ? "All rooms month calendar" : "All rooms week calendar"
      }
      tabIndex={0}
    >
      <table className={`mrbs-room-matrix ${month ? "mrbs-month-matrix" : ""}`}>
        <thead>{header()}</thead>
        <tbody>
          {rooms.map((room) => (
            <tr key={room.id}>
              <th scope="row">{roomLabel(room)}</th>
              {days.map((day) => (
                <td key={day.toISODate()}>
                  <RoomDay
                    room={room}
                    date={day.toISODate()}
                    rows={rows}
                    onOpen={onOpen}
                    onNew={onNew}
                  />
                </td>
              ))}
              {options.rowLabelsBothSides && (
                <th scope="row" className="mrbs-last-label">
                  {roomLabel(room)}
                </th>
              )}
            </tr>
          ))}
        </tbody>
        {options.columnLabelsBothEnds && <tfoot>{header()}</tfoot>}
      </table>
    </div>
  );
}
function Month({
  room,
  anchor,
  rows,
  onOpen,
  onNew,
  onDate,
  options,
}: {
  room: BookingRoom;
  anchor: DateTime;
  rows: Reservation[];
  onOpen: Props["onOpen"];
  onNew: Props["onNew"];
  onDate: Props["onDate"];
  options: CalendarSettings;
}) {
  const first = weekStart(anchor.startOf("month"), options.weekStartsOn),
    last = anchor.endOf("month"),
    count = Math.ceil(last.diff(first, "days").days / 7) * 7;
  const days = calendarDays(first, count),
    showWeekNumbers =
      options.showWeekNumbers && calendarWeekNumbersAllowed(options);
  return (
    <div
      className="mrbs-scroll"
      role="region"
      aria-label="Month calendar"
      tabIndex={0}
    >
      <table className="mrbs-month">
        <thead>
          <tr>
            {showWeekNumbers && (
              <th scope="col" className="mrbs-week-number">
                Week
              </th>
            )}
            {calendarDays(first, 7)
              .filter((day) => !options.hiddenDays.includes(day.weekday % 7))
              .map((day) => (
                <th scope="col" key={day.weekday}>
                  {day.toFormat("cccc")}
                </th>
              ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: count / 7 }, (_, week) => (
            <tr key={week}>
              {showWeekNumbers && (
                <th scope="row" className="mrbs-week-number">
                  {calendarWeekNumber(days[week * 7])}
                </th>
              )}
              {days
                .slice(week * 7, week * 7 + 7)
                .filter((day) => !options.hiddenDays.includes(day.weekday % 7))
                .map((day) => (
                  <td
                    key={day.toISODate()}
                    className={
                      day.month !== anchor.month ? "mrbs-other-month" : ""
                    }
                  >
                    {day.month === anchor.month && (
                      <>
                        <button
                          className="mrbs-day-number"
                          type="button"
                          onClick={() => onDate(day.toISODate())}
                        >
                          {day.day}
                        </button>
                        <RoomDay
                          room={room}
                          date={day.toISODate()}
                          rows={rows}
                          onOpen={onOpen}
                          onNew={onNew}
                          minimumHeight
                        />
                      </>
                    )}
                  </td>
                ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function BookingCalendar(props: Props) {
  const {
    rooms,
    rows,
    date,
    view,
    roomId,
    zone,
    search,
    onDate,
    onView,
    onRoom,
    onOpen,
    onNew,
    onResize,
    options = calendarDefaults,
    isBookAdmin = false,
  } = props;
  const anchor = DateTime.fromISO(date, { zone }),
    week = weekStart(anchor, options.weekStartsOn),
    yearStart = calendarYearStart(anchor, options.yearStartMonth);
  const [miniMonth, setMiniMonth] = useState(
    anchor.startOf("month").toISODate(),
  );
  useEffect(
    () => setMiniMonth(anchor.startOf("month").toISODate()),
    [date, zone],
  );
  if (!anchor.isValid)
    return <p role="status">Choose a valid calendar date.</p>;
  const visible = rooms.filter(
    (room) => (!roomId || room.id === roomId) && room.permissions.availability,
  );
  const groupKey = (room: BookingRoom) =>
    room.area_id +
    (view === "day" ? JSON.stringify(room.policy.periods || []) : "");
  const groups = [...new Set(visible.map(groupKey))].map((id) =>
    visible.filter((room) => groupKey(room) === id),
  );
  const period =
    view === "year"
      ? { years: 1 }
      : view === "month"
        ? { months: 1 }
        : view === "week"
          ? { weeks: 1 }
          : { days: 1 };
  const dates = calendarDays(
    view === "week"
      ? week
      : view === "month"
        ? anchor.startOf("month")
        : view === "year"
          ? yearStart
          : anchor.startOf("day"),
    view === "week"
      ? 7
      : view === "month"
        ? anchor.daysInMonth
        : view === "year"
          ? Math.round(
              yearStart.plus({ years: 1 }).diff(yearStart, "days").days,
            )
          : 1,
  ).filter(
    (day) =>
      view === "day" ||
      !!search ||
      !options.hiddenDays.includes(day.weekday % 7),
  );
  const weekDays = calendarDays(week, 7).filter(
    (day) => !options.hiddenDays.includes(day.weekday % 7),
  );
  const header =
    view === "day"
      ? anchor.toLocaleString(DateTime.DATE_HUGE)
      : view === "week"
        ? `${week.toFormat("MMMM d")} – ${week.plus({ days: 6 }).toFormat("MMMM d, yyyy")}`
        : view === "year"
          ? `${yearStart.toFormat("MMM yyyy")} – ${yearStart.plus({ years: 1 }).minus({ days: 1 }).toFormat("MMM yyyy")}`
          : anchor.toFormat("MMMM yyyy");
  const calendarDate = (value: DateTime) =>
    new Date(value.year, value.month - 1, value.day);
  const highlighted = dates.length
    ? {
        from: calendarDate(dates[0]),
        to: calendarDate(dates[dates.length - 1]),
      }
    : undefined;
  const allDaysHidden =
    options.hiddenDays.length === 7 && view !== "day" && !search;
  const changeDay = (date: string) => {
    onDate(date);
    onView("day");
  };
  const changeRoom = (id: string) => {
    onRoom(id);
    onView("week");
  };
  return (
    <div
      className={`mrbs-calendar ${!options.showMiniCalendars ? "mrbs-without-minis" : ""} ${options.miniCalendarsAbove ? "mrbs-minis-above" : ""} ${options.showMiniCalendars && options.miniCalendarWeekNumbers && calendarWeekNumbersAllowed(options) ? "mrbs-minis-week-numbers" : ""}`}
      data-calendar-view={view}
    >
      {options.showMiniCalendars && (
        <aside className="mrbs-mini-calendars" aria-label="Date navigation">
          {[0, 1].map((offset) => {
            const month = DateTime.fromISO(
              miniMonth || anchor.startOf("month").toISODate(),
            ).plus({ months: offset });
            return (
              <Calendar
                key={offset}
                mode="range"
                weekStartsOn={options.weekStartsOn as 0 | 1 | 2 | 3 | 4 | 5 | 6}
                firstWeekContainsDate={calendarFirstWeekContainsDate()}
                showWeekNumber={
                  options.miniCalendarWeekNumbers &&
                  calendarWeekNumbersAllowed(options)
                }
                disabled={
                  isBookAdmin ? undefined : { dayOfWeek: options.hiddenDays }
                }
                modifiers={{
                  hiddenNavigationDay: { dayOfWeek: options.hiddenDays },
                }}
                modifiersClassNames={{
                  hiddenNavigationDay: "mrbs-hidden-date",
                }}
                month={month.toJSDate()}
                selected={highlighted}
                onMonthChange={(value) =>
                  setMiniMonth(
                    DateTime.fromJSDate(value)
                      .minus({ months: offset })
                      .toISODate(),
                  )
                }
                onDayClick={(value) =>
                  onDate(DateTime.fromJSDate(value).toISODate())
                }
                className="mrbs-mini-calendar"
                classNames={{
                  months: "flex flex-col",
                  month: "space-y-1",
                  caption: "flex justify-center relative items-center mb-2",
                  caption_label: "text-xs font-medium",
                  head_cell:
                    "w-6 text-[10px] font-normal text-muted-foreground",
                  day: "h-6 w-6 p-0 text-[11px] rounded-full",
                  day_range_middle:
                    "aria-selected:bg-muted aria-selected:text-foreground rounded-none",
                  row: "flex w-full",
                  cell: "relative p-0 text-center",
                  nav_button: "h-6 w-6 p-0 text-muted-foreground",
                  nav_button_previous: "absolute left-0",
                  nav_button_next: "absolute right-0",
                }}
              />
            );
          })}
        </aside>
      )}
      <div className="mrbs-main-calendar">
        <h2 className="mrbs-calendar-title">{header}</h2>
        {options.showTimezone && <p className="mrbs-calendar-zone">{zone}</p>}
        {view === "week" &&
          options.showWeekNumbers &&
          calendarWeekNumbersAllowed(options) && (
            <p className="mrbs-calendar-zone">
              Week {calendarWeekNumber(week)}
            </p>
          )}
        <div className="mrbs-calendar-navigation">
          <div className="mrbs-nav-buttons">
            {view === "day" && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Previous week"
                onClick={() => onDate(anchor.minus({ weeks: 1 }).toISODate())}
              >
                <ChevronsLeft size={14} />
              </Button>
            )}
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous dates"
              onClick={() =>
                onDate(
                  visibleCalendarDay(
                    anchor.minus(period),
                    options.hiddenDays,
                    -1,
                  ).toISODate(),
                )
              }
            >
              <ChevronLeft size={14} />
            </Button>
            <Button
              variant="outline"
              onClick={() => onDate(DateTime.now().setZone(zone).toISODate())}
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next dates"
              onClick={() =>
                onDate(
                  visibleCalendarDay(
                    anchor.plus(period),
                    options.hiddenDays,
                  ).toISODate(),
                )
              }
            >
              <ChevronRight size={14} />
            </Button>
            {view === "day" && (
              <Button
                variant="outline"
                size="icon"
                aria-label="Next week"
                onClick={() => onDate(anchor.plus({ weeks: 1 }).toISODate())}
              >
                <ChevronsRight size={14} />
              </Button>
            )}
          </div>
          <div className="mrbs-view-tabs" aria-label="Calendar timescale">
            {["day", "week", "month", "year"].map((value) => (
              <Button
                key={value}
                size="sm"
                variant={view === value ? "default" : "outline"}
                aria-pressed={view === value}
                onClick={() => onView(value)}
              >
                {value[0].toUpperCase() + value.slice(1)}
              </Button>
            ))}
          </div>
        </div>
        {!!search && (
          <p className="mb-3 rounded-md border p-3 text-sm" role="status">
            Search results are shown below. Clear search to see full
            availability.
          </p>
        )}
        {allDaysHidden && (
          <div role="status" className="rounded-lg border bg-card p-4 text-sm">
            <p>
              All days are hidden in this calendar view. Open a day to see its
              schedule.
            </p>
            <Button
              className="mt-3"
              variant="outline"
              onClick={() => onView("day")}
            >
              Open Day view
            </Button>
          </div>
        )}
        {!search && !allDaysHidden && (
          <div className="mrbs-desktop-calendar">
            {groups.map((group) => (
              <section key={groupKey(group[0])} className="mrbs-area-calendar">
                {groups.length > 1 && (
                  <h3 className="mb-2 text-sm font-semibold">
                    {group[0].site} · {group[0].area_name} · {group[0].timezone}
                  </h3>
                )}
                {view === "day" ? (
                  <Timetable
                    key={options.revision}
                    options={options}
                    showTimeline={options.showTimeline}
                    onResize={onResize}
                    columns={group.map((room) => ({
                      room,
                      date,
                      label: room.name,
                    }))}
                    rows={rows}
                    onOpen={onOpen}
                    onNew={onNew}
                    onRoom={changeRoom}
                  />
                ) : view === "week" ? (
                  roomId ? (
                    <Timetable
                      key={options.revision}
                      options={options}
                      showTimeline={options.showTimeline}
                      onResize={onResize}
                      columns={weekDays.map((day) => ({
                        room: group[0],
                        date: day.toISODate(),
                        label: day.toFormat("ccc"),
                        sublabel: day.toFormat("MMM d"),
                      }))}
                      rows={rows}
                      onOpen={onOpen}
                      onNew={onNew}
                      onDate={changeDay}
                    />
                  ) : (
                    <RoomMatrix
                      options={options}
                      rooms={group}
                      days={weekDays}
                      rows={rows}
                      onOpen={onOpen}
                      onNew={onNew}
                      onRoom={changeRoom}
                      onDate={changeDay}
                    />
                  )
                ) : view === "month" ? (
                  roomId ? (
                    <Month
                      options={options}
                      room={group[0]}
                      anchor={anchor}
                      rows={rows}
                      onOpen={onOpen}
                      onNew={onNew}
                      onDate={changeDay}
                    />
                  ) : (
                    <RoomMatrix
                      options={options}
                      month
                      rooms={group}
                      days={calendarDays(
                        anchor.startOf("month"),
                        anchor.daysInMonth,
                      ).filter(
                        (day) => !options.hiddenDays.includes(day.weekday % 7),
                      )}
                      rows={rows}
                      onOpen={onOpen}
                      onNew={onNew}
                      onRoom={changeRoom}
                      onDate={changeDay}
                    />
                  )
                ) : (
                  <div className="mrbs-year">
                    {Array.from({ length: 12 }, (_, index) => {
                      const month = yearStart.plus({ months: index });
                      return (
                        <section key={index}>
                          <button
                            className="font-semibold"
                            type="button"
                            onClick={() => {
                              onDate(month.toISODate());
                              onView("month");
                            }}
                          >
                            {month.toFormat("MMMM")}
                          </button>
                          <div
                            className="mrbs-year-days"
                            style={{
                              gridTemplateColumns: `repeat(${7 - options.hiddenDays.length},minmax(0,1fr))`,
                            }}
                          >
                            {calendarDays(
                              weekStart(month, options.weekStartsOn),
                              42,
                            )
                              .filter(
                                (day) =>
                                  !options.hiddenDays.includes(day.weekday % 7),
                              )
                              .map((day) => {
                                const count = group.reduce(
                                  (sum, room) =>
                                    sum +
                                    windowBookings(rows, room, day.toISODate())
                                      .length,
                                  0,
                                );
                                return (
                                  <button
                                    key={day.toISODate()}
                                    disabled={day.month !== month.month}
                                    type="button"
                                    className={count ? "mrbs-year-busy" : ""}
                                    aria-label={`${day.toISODate()}, ${count} reservations`}
                                    onClick={() => changeDay(day.toISODate())}
                                  >
                                    {day.day}
                                  </button>
                                );
                              })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </section>
            ))}
          </div>
        )}
        <div
          className={`mrbs-agenda ${search ? "mrbs-search-results" : ""}`}
          aria-label={
            search ? "Booking search results" : "Mobile booking agenda"
          }
        >
          {dates
            .filter(
              (day) =>
                view !== "year" ||
                visible.some(
                  (room) => windowBookings(rows, room, day.toISODate()).length,
                ),
            )
            .map((day) => {
              const bookings = rows.filter(
                (row) =>
                  reserved(row) &&
                  visible.some(
                    (room) =>
                      room.id === row.room_id &&
                      (search
                        ? Date.parse(row.start) <
                            DateTime.fromISO(day.toISODate(), {
                              zone: room.timezone,
                            })
                              .plus({ days: 1 })
                              .toMillis() &&
                          Date.parse(row.end) >
                            DateTime.fromISO(day.toISODate(), {
                              zone: room.timezone,
                            }).toMillis()
                        : windowBookings([row], room, day.toISODate()).length),
                  ),
              );
              const room = visible.length === 1 ? visible[0] : null;
              const gap =
                room && !search
                  ? freeIntervals(room, day.toISODate(), rows)
                      .map((gap) => slotInGap(room, day.toISODate(), gap))
                      .find(Boolean)
                  : null;
              return (
                <section
                  key={day.toISODate()}
                  className="rounded-lg border bg-card p-3"
                >
                  <h3 className="mb-2 text-sm font-semibold">
                    {day.toLocaleString(DateTime.DATE_FULL)}
                  </h3>
                  {bookings.length ? (
                    bookings.map((row) => (
                      <div className="mrbs-agenda-booking" key={row.id}>
                        <span className="text-xs text-muted-foreground">
                          {row.room_name} ·{" "}
                          {row.period_range ||
                            (row.period_mode === "untimed"
                              ? "Period boundaries changed"
                              : time(row.start, row.timezone || zone) +
                                "–" +
                                time(row.end, row.timezone || zone))}
                        </span>
                        <Booking
                          row={row}
                          zone={row.timezone || zone}
                          onOpen={onOpen}
                        />
                      </div>
                    ))
                  ) : view !== "day" || search ? (
                    <p className="text-xs text-muted-foreground">
                      No reservations
                    </p>
                  ) : null}
                  {room && room.permissions.book && gap && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-2"
                      onClick={() =>
                        onNew(
                          room,
                          localISO(gap.start, room.timezone),
                          localISO(gap.end, room.timezone),
                        )
                      }
                    >
                      Add booking
                    </Button>
                  )}
                  {room && roomWindow(room, day.toISODate()).closed && (
                    <p className="text-xs text-muted-foreground">Closed</p>
                  )}
                </section>
              );
            })}
        </div>
        {view === "day" &&
          !visible.some((room) => windowBookings(rows, room, date).length) &&
          !search && (
            <p className="my-3 text-xs text-muted-foreground">
              No reservations
            </p>
          )}
        <div className="mrbs-legend" aria-label="Booking types">
          <span className="mrbs-external">External</span>
          <span className="mrbs-internal">Internal</span>
          <span className="mrbs-private">Busy</span>
          <span className="mrbs-pending-key">? Pending / tentative</span>
        </div>
      </div>
    </div>
  );
}
