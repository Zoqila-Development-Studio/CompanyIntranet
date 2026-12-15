import { DateTime } from "luxon";
import type { BookingRoom } from "./booking-api";
import {
  initialCalendarSelection,
  visibleCalendarDay,
  type CalendarSelection,
  type CalendarSettings,
} from "./booking-calendar-settings.ts";

const dateValue = (value: string | undefined, zone: string) => {
  if (!value || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = DateTime.fromISO(value, { zone });
  return date.isValid && date.toISODate() === value ? date : null;
};

/** Explicit incoming fields override owner preferences, using current rooms only. */
export function linkedCalendarSelection(
  config: CalendarSettings,
  saved: CalendarSelection | null,
  rooms: BookingRoom[],
  search: string,
  now = DateTime.now(),
): CalendarSelection {
  const initial = initialCalendarSelection(config, saved, rooms, now);
  const params = new URLSearchParams(search);
  // Ignore ambiguous duplicate keys rather than trusting a first/last value.
  const one = (key: string) =>
    params.getAll(key).length === 1 ? params.get(key)! : undefined;
  const allowed = rooms.filter(
    (room) => room.active && room.area_active && room.permissions.availability,
  );
  const next = { ...initial };
  const requestedRoom = allowed.find((room) => room.id === one("room"));
  const area = one("area");
  const requestedArea =
    area === "" || allowed.some((room) => room.area_id === area)
      ? area
      : undefined;
  if (requestedRoom) {
    // Stable room links continue to work after a reviewed move to another area.
    next.areaId = requestedRoom.area_id;
    next.roomId = requestedRoom.id;
  } else if (requestedArea !== undefined) {
    next.areaId = requestedArea;
    const inArea = allowed.filter(
      (room) => !next.areaId || room.area_id === next.areaId,
    );
    if (!inArea.some((room) => room.id === next.roomId))
      next.roomId = config.defaultViewAll
        ? ""
        : inArea.find((room) => room.id === config.defaultRoomId)?.id ||
          inArea[0]?.id ||
          "";
  }
  const inArea = allowed.filter(
    (room) => !next.areaId || room.area_id === next.areaId,
  );
  if (one("view_all") === "1" || one("room") === "") next.roomId = "";
  if (one("view_all") === "0" && !next.roomId)
    next.roomId =
      inArea.find((room) => room.id === config.defaultRoomId)?.id ||
      inArea[0]?.id ||
      "";
  const view = one("view");
  if (["day", "week", "month", "year"].includes(view)) next.view = view;
  const zone =
    inArea.find((room) => room.id === next.roomId)?.timezone ||
    inArea[0]?.timezone ||
    "Africa/Johannesburg";
  const year = one("year"),
    month = one("month"),
    day = one("day");
  const numericDate = [year, month, day].every(
    (value) => value && /^\d{1,4}$/.test(value),
  )
    ? `${year.padStart(4, "0")}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`
    : undefined;
  const explicit =
    dateValue(one("date"), zone) ||
    dateValue(one("page_date"), zone) ||
    dateValue(numericDate, zone);
  if (explicit)
    next.date = visibleCalendarDay(explicit, config.hiddenDays).toISODate();
  else if (
    (requestedRoom || requestedArea !== undefined) &&
    !dateValue(config.rememberSelection ? saved?.date : undefined, zone)
  )
    next.date = visibleCalendarDay(
      now.setZone(zone),
      config.hiddenDays,
    ).toISODate();
  return next;
}
