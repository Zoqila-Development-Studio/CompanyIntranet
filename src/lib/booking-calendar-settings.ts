import { DateTime, Info } from "luxon";
import type { BookingRoom } from "./booking-api";
export type CalendarSelection = {
  areaId: string;
  roomId: string;
  date: string;
  view: string;
  locationChanged?: boolean;
};
export const calendarDefaults = {
  defaultView: "day",
  defaultAreaId: "",
  defaultRoomId: "",
  defaultViewAll: true,
  viewAllAlwaysGoToDayView: false,
  rememberSelection: true,
  weekStartsOn: 0,
  hiddenDays: [] as number[],
  yearStartMonth: 1,
  maxSlotsForYearView: 4,
  showMiniCalendars: true,
  miniCalendarsAbove: false,
  showWeekNumbers: false,
  miniCalendarWeekNumbers: false,
  showTimezone: false,
  showTimeline: true,
  defaultTimesAlongTop: false,
  defaultDurationPeriods: 1,
  forceResolution: false,
  newAreaPolicy: {} as Record<string, any>,
  showSlotEndTime: false,
  rowLabelsBothSides: false,
  columnLabelsBothEnds: false,
  refreshSeconds: 0,
  revision: 1,
};
export type CalendarSettings = typeof calendarDefaults;
export function visibleCalendarDay(
  day: DateTime,
  hidden: number[],
  direction = 1,
) {
  if (new Set(hidden).size >= 7) return day;
  let result = day;
  for (
    let n = 0;
    n < 7 && result.isValid && hidden.includes(result.weekday % 7);
    n++
  )
    result = result.plus({ days: direction });
  return result;
}
export function calendarYearStart(anchor: DateTime, month: number) {
  if (!month) return anchor.startOf("month");
  const result = anchor.set({ month, day: 1 }).startOf("day");
  return result > anchor ? result.minus({ years: 1 }) : result;
}
export function initialCalendarSelection(
  config: CalendarSettings,
  saved: CalendarSelection | null,
  rooms: BookingRoom[],
  now = DateTime.now(),
): CalendarSelection {
  const allowed = rooms.filter(
    (r) => r.active && r.area_active && r.permissions.availability,
  );
  const remembered = config.rememberSelection ? saved : null;
  const defaultRoom = allowed.find((r) => r.id === config.defaultRoomId);
  const areaId =
    remembered?.areaId === "" && !remembered.locationChanged
      ? ""
      : allowed.some((r) => r.area_id === remembered?.areaId)
        ? remembered.areaId
        : allowed.some((r) => r.area_id === config.defaultAreaId)
          ? config.defaultAreaId
          : defaultRoom?.area_id || allowed[0]?.area_id || "";
  const inArea = allowed.filter((r) => !areaId || r.area_id === areaId);
  const roomId =
    remembered &&
    !remembered.locationChanged &&
    (!remembered.roomId || inArea.some((r) => r.id === remembered.roomId))
      ? remembered.roomId
      : config.defaultViewAll
        ? ""
        : inArea.find((r) => r.id === config.defaultRoomId)?.id ||
          inArea[0]?.id ||
          "";
  const zone =
    inArea.find((r) => r.id === roomId)?.timezone ||
    inArea[0]?.timezone ||
    "Africa/Johannesburg";
  const savedDate = remembered && DateTime.fromISO(remembered.date, { zone });
  const date = visibleCalendarDay(
    savedDate?.isValid ? savedDate : now.setZone(zone),
    config.hiddenDays,
  ).toISODate();
  return {
    areaId,
    roomId,
    date,
    view:
      remembered && ["day", "week", "month", "year"].includes(remembered.view)
        ? remembered.view
        : config.defaultView,
  };
}
export const calendarWeekNumber = (day: DateTime) => day.localWeekNumber;
export const calendarFirstWeekContainsDate = (
  locale = DateTime.local().locale,
): 1 | 4 => (Info.getMinimumDaysInFirstWeek({ locale }) === 4 ? 4 : 1);
export const calendarWeekNumbersAllowed = (
  config: CalendarSettings,
  locale = DateTime.local().locale,
) => Info.getStartOfWeek({ locale }) % 7 === config.weekStartsOn;
