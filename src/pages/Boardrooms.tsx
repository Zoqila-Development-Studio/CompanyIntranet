import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { DateTime } from "luxon";
import {
  CalendarDays,
  Plus,
  RefreshCw,
  Settings,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import WorkspaceShell from "@/components/WorkspaceShell";
import BookingAdmin from "@/components/BookingAdmin";
import BookingRegister from "@/components/BookingRegister";
import BookingReports from "@/components/BookingReports";
import BookingSearch, { type BookingSearchRow } from "@/components/BookingSearch";
import BookingReportDetails, { type ReportDetailTarget } from "@/components/BookingReportDetails";
import { reportSessionIdentity } from "@/lib/booking-report-actions";
import BookingNotice from "@/components/BookingNotice";
import BookingCalendar from "@/components/BookingCalendar";
import BookingPeriodFields from "@/components/BookingPeriodFields";
import BookingEntryFields, { entryFieldDefaults, EntryFieldsDisplay } from "@/components/BookingEntryFields";
import BookingAllDayDates from "@/components/BookingAllDayDates";
import { periodRangeLabel } from "@/lib/booking-periods";
import {
  allDayAllowed,
  bookingDay,
  isWholeDay,
  newBookingRange,
  wholeDayRange,
  type BookingRange,
} from "@/lib/booking-defaults";
import { clockSeconds, weekStart } from "@/lib/booking-calendar";
import { yearViewNavigationAllowed } from "@/lib/booking-year";
import {
  calendarDefaults,
  calendarYearStart,
  visibleCalendarDay,
  type CalendarSettings,
  type CalendarSelection,
} from "@/lib/booking-calendar-settings";
import { linkedCalendarSelection } from "@/lib/booking-calendar-links";
import { RoomFieldsDisplay } from "@/components/BookingRoomFields";
import { useAuth } from "@/contexts/AuthContext";
import {
  bookingRequest as api,
  bookingBase,
  type BookingRoom,
  type Reservation,
} from "@/lib/booking-api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
const select = "h-10 rounded-md border bg-card px-3 text-sm text-foreground";
const isActive = (room: BookingRoom) => room.active && room.area_active;
const local = (iso: string, zone: string) =>
  DateTime.fromISO(iso, { zone }).toFormat("yyyy-MM-dd'T'HH:mm:ss");
const blank = (room?: BookingRoom) => ({
  room_id: room?.id || "",
  title: "",
  notes: "",
  start: DateTime.now()
    .setZone(room?.timezone || "Africa/Johannesburg")
    .plus({ hours: 1 })
    .startOf("hour")
    .toFormat("yyyy-MM-dd'T'HH:mm"),
  end: DateTime.now()
    .setZone(room?.timezone || "Africa/Johannesburg")
    .plus({ hours: 2 })
    .startOf("hour")
    .toFormat("yyyy-MM-dd'T'HH:mm"),
  type: room?.policy.types?.[0] || "Internal",
  private: !!room?.policy.privateDefault,
  confirmed: room?.policy.confirmedDefault !== false,
  fields: entryFieldDefaults(room?.policy.customFields),
  kind: "booking",
  scope: "occurrence",
});
export default function Boardrooms({
  adminView,
}: { adminView?: "rooms" | "reports" | "approvals" } = {}) {
  const { user, refreshUser } = useAuth();
  const bookingIdentity = reportSessionIdentity(user);
  const [searchSeed, setSearchSeed] = useState({key:0,search:"",fromDate:""});
  const [historicalRoom, setHistoricalRoom] = useState<{room: BookingRoom; identity: string}|null>(null);
  const [historicalDetail,setHistoricalDetail]=useState<{target: ReportDetailTarget; room: BookingRoom; identity: string}|null>(null);
  const historicalTrigger=useRef<HTMLButtonElement|null>(null);
  const entryDrafts = useRef<Record<string, Record<string, string>>>({});
  const location = useLocation();
  const calendarLinkKey = adminView ? "" : location.key;
  const calendarLinkSearch = adminView ? "" : location.search;
  const [rooms, setRooms] = useState<BookingRoom[]>([]),
    [rows, setRows] = useState<Reservation[]>([]),
    [area, setArea] = useState(""),
    [roomId, setRoomId] = useState("");
  const [date, setDate] = useState(DateTime.now().toISODate()),
    [view, setView] = useState("day"),
    [employeeTab, setTab] = useState("calendar"),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState("");
  const tab = adminView === "rooms" ? "admin" : adminView || employeeTab;
  const [busy, setBusy] = useState(false),
    [loadedKey, setLoadedKey] = useState(""),
    [dataError, setDataError] = useState(""),
    [error, setError] = useState(""),
    [dialog, setDialog] = useState(false),
    [editing, setEditing] = useState<Reservation | null>(null),
    [form, setForm] = useState<any>(blank()),
    [preserveSchedule, setPreserveSchedule] = useState(true),
    [recurring, setRecurring] = useState(false),
    [frequency, setFrequency] = useState("weekly"),
    [count, setCount] = useState(4),
    [interval, setIntervalValue] = useState(1),
    [weekdays, setWeekdays] = useState<number[]>([]),
    [exceptions, setExceptions] = useState(""),
    [preview, setPreview] = useState<any>(null),
    [saving, setSaving] = useState(false);
  const [allDay, setAllDay] = useState(false);
  const previousRange = useRef<BookingRange | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const [nth, setNth] = useState(""),
    [overflow, setOverflow] = useState("clamp"),
    [monthDay, setMonthDay] = useState(""),
    [nthDay, setNthDay] = useState("1"),
    [additionalRooms, setAdditionalRooms] = useState<string[]>([]),
    [until, setUntil] = useState("");
  const [subscription, setSubscription] = useState(""),
    [subscriptions, setSubscriptions] = useState<any[]>([]),
    [registration, setRegistration] = useState<any>(null);
  const [calendarConfig, setCalendarConfig] =
      useState<CalendarSettings>(calendarDefaults),
    [calendarReady, setCalendarReady] = useState(false),
    [calendarLoadVersion, setCalendarLoadVersion] = useState(0),
    [preferenceError, setPreferenceError] = useState("");
  const preferenceWrites = useRef<{
    running: boolean;
    next: CalendarSelection | null;
  }>({ running: false, next: null });
  const currentUser = useRef(user?.id);
  currentUser.current = user?.id;
  const historicalRoomId = historicalRoom?.identity === bookingIdentity ? historicalRoom.room.id : "";
  const visibleRooms = tab === "calendar" ? rooms.filter(room => isActive(room) || room.id === historicalRoomId) : rooms;
  const activeArea = visibleRooms.some((r) => r.area_id === area) ? area : "";
  const filteredRooms = visibleRooms.filter(
      (r) => !activeArea || r.area_id === activeArea,
    ),
    activeRoomId = filteredRooms.some((r) => r.id === roomId) ? roomId : "",
    selected =
      filteredRooms.find((r) => r.id === activeRoomId) || filteredRooms[0],
    formRoom = rooms.find((r) => r.id === form.room_id);
  const bookableRooms = rooms.filter((r) => isActive(r) && r.permissions.book);
  const calendarRooms = filteredRooms.filter(
    (room) => !activeRoomId || room.id === activeRoomId,
  );
  const allowYearNavigation = yearViewNavigationAllowed(
    calendarRooms,
    calendarConfig.maxSlotsForYearView,
  );
  const inactiveSelection =
    tab === "calendar" &&
    rooms.some(
      (r) =>
        (roomId ? r.id === roomId : !!area && r.area_id === area) &&
        !isActive(r),
    );
  const zone = selected?.timezone || "Africa/Johannesburg";
  const keepingSchedule =
    !!editing?.series_id && form.scope === "series" && preserveSchedule;
  const showAllDay =
    formRoom && allDayAllowed(formRoom, form.start.slice(0, 10), form.type);
  const usingAllDay = allDay && !!showAllDay;
  const anchor = DateTime.fromISO(date, { zone });
  const start =
    view === "week"
      ? weekStart(anchor, calendarConfig.weekStartsOn)
      : view === "year"
        ? calendarYearStart(anchor, calendarConfig.yearStartMonth)
        : anchor.startOf(
            view === "year"
              ? "year"
              : view === "month"
                ? "month"
                : view === "week"
                  ? "week"
                  : "day",
          );
  const end = start.plus(
    view === "year"
      ? { years: 1 }
      : view === "month"
        ? { months: 1 }
        : view === "week"
          ? { weeks: 1 }
          : { days: 1 },
  );
  const query = () =>
    new URLSearchParams({
      start_date: start.toISODate(),
      end_date: (tab === "calendar" &&
      calendarRooms.some(
        (room) =>
          room.policy._closingDayOffset !== undefined
            ? Number(room.policy._closingDayOffset) > 0
            : clockSeconds(room.policy.close || "19:00") <=
              clockSeconds(room.policy.open || "07:00"),
      )
        ? end.plus({ days: 1 })
        : end
      ).toISODate(),
      ...(activeRoomId ? { room: activeRoomId } : {}),
      ...(activeArea ? { area: activeArea } : {}),
      ...(tab === "mine" ? { mine: "true" } : {}),
      ...(tab === "calendar" && historicalRoomId && activeRoomId === historicalRoomId ? {include_history:"true"} : {}),
      ...(["mine", "reports"].includes(tab)
        ? { include_history: "true", ...(status ? { status } : {}) }
        : tab === "approvals"
          ? { status: "pending", include_history: "true" }
          : {}),
      ...(search ? { search } : {}),
    });
  const queryString = query().toString();
  const dataKey = JSON.stringify([
    user?.id,
    user?.role,
    date,
    view,
    tab,
    zone,
    queryString,
    calendarConfig.revision,
    historicalRoomId ? bookingIdentity : "",
  ]);
  const latestRequest = useRef({ key: dataKey, query: queryString });
  latestRequest.current = { key: dataKey, query: queryString };
  const requestVersion = useRef(0);
  useEffect(() => {
    if (!user?.id) return;
    let current = true;
    setCalendarReady(false);
    setLoadedKey("");
    preferenceWrites.current.next = null;
    preferenceWrites.current = { running: false, next: null };
    setBusy(true);
    setDataError("");
    setPreferenceError("");
    Promise.all([
      api<CalendarSettings>("/calendar/settings"),
      api<CalendarSelection | null>("/calendar/selection"),
      api<BookingRoom[]>("/rooms?include_inactive=true"),
    ])
      .then(([config, saved, currentRooms]) => {
        if (!current) return;
        const initial = linkedCalendarSelection(config, saved, currentRooms, calendarLinkSearch);
        setCalendarConfig(config);
        setRooms(currentRooms);
        setArea(initial.areaId);
        setRoomId(initial.roomId);
        setView(initial.view);
        setDate(initial.date);
        setCalendarReady(true);
      })
      .catch((e) => {
        if (current) {
          setError(e.message);
          setDataError(
            "Calendar settings could not be loaded. Refresh to retry.",
          );
        }
      })
      .finally(() => {
        if (current) setBusy(false);
      });
    return () => {
      current = false;
      preferenceWrites.current.next = null;
    };
  }, [user?.id, user?.role, calendarLoadVersion, calendarLinkKey, calendarLinkSearch]);
  const viewReady =
    calendarReady && !busy && loadedKey === dataKey && !dataError;
  const reconcileHistoricalRooms = (currentRooms: BookingRoom[], key: string) => {
    if (historicalRoomId && key === latestRequest.current.key && !currentRooms.some(room=>room.id===historicalRoomId&&room.permissions.availability)) {
      setRooms(currentRooms);setHistoricalRoom(null);setHistoricalDetail(null);setRows([]);setRoomId("");setArea("");setLoadedKey("");
      return false;
    }
    return true;
  };
  const load = async () => {
    if (!calendarReady) {
      setCalendarLoadVersion((v) => v + 1);
      return;
    }
    if (!anchor.isValid) {
      setBusy(false);
      setDataError("Choose a valid calendar date.");
      setError("Choose a valid calendar date.");
      return;
    }
    const target = latestRequest.current;
    const version = ++requestVersion.current;
    setBusy(true);
    setDataError("");
    setError("");
    try {
      const config = await api<CalendarSettings>("/calendar/settings");
      if (config.revision !== calendarConfig.revision) {
        setCalendarConfig(config);
        if (anchor.isValid)
          setDate(visibleCalendarDay(anchor, config.hiddenDays).toISODate());
        return;
      }
      const r = await api<BookingRoom[]>("/rooms?include_inactive=true");
      if (!reconcileHistoricalRooms(r, target.key)) return;
      const b = await api<Reservation[]>("/reservations?" + target.query);
      if (
        version === requestVersion.current &&
        target.key === latestRequest.current.key
      ) {
        setRooms(r);
        setRows(b);
        setLoadedKey(target.key);
      }
    } catch (e) {
      if (
        version === requestVersion.current &&
        target.key === latestRequest.current.key
      ) {
        setError(e.message);
        setDataError(e.message);
      }
    } finally {
      if (version === requestVersion.current) setBusy(false);
    }
  };
  useEffect(() => {
    if (!calendarReady || tab === "search") return;
    let current = true;
    const target = latestRequest.current;
    const version = ++requestVersion.current;
    setBusy(true);
    setDataError("");
    if (!anchor.isValid) {
      setBusy(false);
      setDataError("Choose a valid calendar date.");
      setError("Choose a valid calendar date.");
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const r = await api<BookingRoom[]>("/rooms?include_inactive=true");
        if (!reconcileHistoricalRooms(r, target.key)) return;
        const b = await api<Reservation[]>("/reservations?" + target.query);
        if (
          current &&
          version === requestVersion.current &&
          target.key === latestRequest.current.key
        ) {
          setRooms(r);
          setRows(b);
          setLoadedKey(target.key);
          setError("");
        }
      } catch (e) {
        if (
          current &&
          version === requestVersion.current &&
          target.key === latestRequest.current.key
        ) {
          setError(e.message);
          setDataError(e.message);
        }
      } finally {
        if (current && version === requestVersion.current) setBusy(false);
      }
    }, 150);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [dataKey, calendarReady]);
  useEffect(() => {
    if (
      !viewReady ||
      tab !== "calendar" ||
      !calendarConfig.rememberSelection ||
      !!historicalRoomId ||
      !user?.id
    )
      return;
    const owner = user.id;
    const timer = setTimeout(() => {
      const queue = preferenceWrites.current;
      queue.next = { areaId: activeArea, roomId: activeRoomId, date, view };
      if (queue.running) return;
      queue.running = true;
      void (async () => {
        try {
          while (queue.next && currentUser.current === owner) {
            const next = queue.next;
            queue.next = null;
            try {
              await api("/calendar/selection", "PUT", next);
              if (currentUser.current === owner) setPreferenceError("");
            } catch (e) {
              if (currentUser.current === owner && !queue.next)
                setPreferenceError(
                  "Your calendar choices could not be remembered. Refresh or choose a view to retry.",
                );
            }
          }
        } finally {
          queue.running = false;
        }
      })();
    }, 500);
    return () => clearTimeout(timer);
  }, [
    viewReady,
    tab,
    calendarConfig.rememberSelection,
    historicalRoomId,
    activeArea,
    activeRoomId,
    date,
    view,
    user?.id,
  ]);
  useEffect(() => {
    if (!calendarReady || !calendarConfig.refreshSeconds || tab === "search") return;
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      if (
        document.visibilityState === "visible" &&
        !busyRef.current &&
        !(navigator as any).connection?.saveData &&
        !dialog &&
        !saving
      )
        await load();
      // Wait after completion so slow requests cannot starve rendering or overlap.
      if (current)
        timer = setTimeout(refresh, calendarConfig.refreshSeconds * 1000);
    };
    timer = setTimeout(refresh, calendarConfig.refreshSeconds * 1000);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [calendarReady, calendarConfig.refreshSeconds, dataKey, dialog, saving]);
  useEffect(()=>{
    if (historicalRoom && historicalRoom.identity !== bookingIdentity) {
      setHistoricalRoom(null);setHistoricalDetail(null);setRows([]);setRoomId("");setArea("");setLoadedKey("");
    }
  },[bookingIdentity,historicalRoom]);
  useEffect(()=>{
    if(!historicalRoomId||tab!=="calendar")return;
    const resume=()=>{if(document.hidden){setLoadedKey("");setHistoricalDetail(null);}else void load();};
    window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume);
    return()=>{window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);};
  },[historicalRoomId,dataKey]);
  const openSearchCalendar = (row: BookingSearchRow, room: BookingRoom) => {
    setRooms(current=>[...current.filter(item=>item.id!==room.id),room]);
    setHistoricalRoom(isActive(room)?null:{room,identity:bookingIdentity});
    setHistoricalDetail(null);setArea(room.area_id);setRoomId(room.id);
    setDate(DateTime.fromISO(row.start).setZone(room.timezone).toISODate());setView("day");setSearch("");setError("");setTab("calendar");
  };
  const setCalendarDate = (value: string) => {
    const parsed = DateTime.fromISO(value, { zone });
    setDate(
      parsed.isValid
        ? visibleCalendarDay(parsed, calendarConfig.hiddenDays).toISODate()
        : value,
    );
  };
  const canManage =
      user?.role === "admin" || rooms.some((r) => r.permissions.manage),
    canApprove = rooms.some((r) => r.permissions.approve);
  const calendarWrite = useRef(false);
  const resizeBooking = async (row: Reservation, from: string, to: string) => {
    if (calendarWrite.current)
      throw Error("Wait for the current booking change to finish.");
    calendarWrite.current = true;
    const key = latestRequest.current.key;
    try {
      const detail = await api<Reservation>("/reservations/" + row.id);
      if (key !== latestRequest.current.key)
        throw Error("The calendar changed. No edit was sent.");
      if (!detail.can_edit || detail.revision !== row.revision)
        throw Error(
          "Booking or permissions changed. Review the refreshed calendar.",
        );
      await api("/reservations/" + row.id, "PUT", {
        room_id: detail.room_id,
        title: detail.title,
        notes: detail.notes,
        type: detail.type,
        private: detail.stored_private ?? detail.private,
        confirmed: detail.confirmed,
        kind: detail.kind,
        fields: detail.fields,
        registration: (detail as any).registration,
        start: from,
        end: to,
        revision: row.revision,
        scope: "occurrence",
      });
      await load();
    } catch (e) {
      await load();
      setError(
        e.message ||
          "The booking change could not be confirmed. Refresh before trying again.",
      );
      throw e;
    } finally {
      calendarWrite.current = false;
    }
  };
  const openNew = (
    target?: BookingRoom,
    from?: string,
    to?: string,
    selection?: { roomIds: string[]; days: number; explicitRange?: boolean },
  ) => {
    setPreserveSchedule(true);
    setEditing(null);
    entryDrafts.current = {};
    const room =
      target ||
      bookableRooms.find((r) => r.id === selected?.id) ||
      bookableRooms.find((r) => r.area_id === activeArea) ||
      bookableRooms[0];
    if (!room) return;
    const range = newBookingRange(
      room,
      date,
      calendarConfig.defaultDurationPeriods,
      from,
      to,
      !!selection && selection.explicitRange !== false,
    );
    previousRange.current = range.normal;
    setAllDay(range.allDay);
    setForm({
      ...blank(room),
      start: range.start,
      end: range.end,
    });
    setRecurring((selection?.days || 1) > 1);
    if ((selection?.days || 1) > 1) {
      setFrequency("daily");
      setIntervalValue(1);
      setCount(selection.days);
    }
    setPreview(null);
    setWeekdays([]);
    setExceptions("");
    setNth("");
    setMonthDay("");
    setOverflow("clamp");
    setUntil("");
    setAdditionalRooms(
      (selection?.roomIds || []).filter((id) => id !== room.id),
    );
    setDialog(true);
  };
  const openBooking = async (row: Reservation) => {
    if (historicalRoomId && row.room_id === historicalRoomId) {
      const currentRoom=rooms.find(room=>room.id===row.room_id);
      if(!currentRoom?.permissions.availability)return;
      historicalTrigger.current=document.activeElement instanceof HTMLButtonElement?document.activeElement:null;
      setHistoricalDetail({target:{id:row.id,room_id:row.room_id,revision:row.revision},room:currentRoom,identity:bookingIdentity});
      return;
    }
    try {
      const detail = await api<Reservation>("/reservations/" + row.id);
      const r = rooms.find((r) => r.id === row.room_id);
      setRegistration(null);
      if ((detail as any).registration?.enabled)
        api("/reservations/" + detail.id + "/registrations")
          .then(setRegistration)
          .catch((e) => setError(e.message));
      setEditing(detail);
      setPreserveSchedule(true);
      const range = {
        start: local(detail.start, r.timezone),
        end: local(detail.end, r.timezone),
      };
      previousRange.current = range;
      setAllDay(isWholeDay(r, range));
      setForm({
        ...blank(r),
        ...detail,
        private: detail.stored_private ?? detail.private,
        start: local(detail.start, r.timezone),
        end: local(detail.end, r.timezone),
        scope: "occurrence",
      });
      setRecurring(false);
      setPreview(null);
      setNth("");
      setMonthDay("");
      setOverflow("clamp");
      setUntil("");
      setAdditionalRooms([]);
      setDialog(true);
    } catch (e) {
      setError(e.message);
    }
  };
  const payload = () => {
    const {
      room_id,
      title,
      notes,
      start,
      end,
      type,
      private: privacy,
      confirmed,
      fields,
      kind,
      scope,
      registration,
    } = form;
    return {
      room_id,
      title,
      notes,
      start: keepingSchedule ? editing.start : start,
      end: keepingSchedule ? editing.end : end,
      type,
      private: privacy,
      confirmed,
      fields,
      kind,
      scope,
      ...(registration &&
      (!keepingSchedule ||
        JSON.stringify(registration) !==
          JSON.stringify((editing as any).registration))
        ? { registration }
        : {}),
      ...(editing
        ? {
            revision: editing.revision,
            ...(form.scope === "series"
              ? { series_revision: editing.series_revision }
              : {}),
          }
        : {}),
      ...(keepingSchedule ? { preserve_schedule: true } : {}),
      ...(recurring && !keepingSchedule
        ? {
            recurrence: {
              frequency,
              interval,
              count,
              ...(["monthly", "yearly"].includes(frequency)
                ? { overflow }
                : {}),
              ...(until ? { until } : {}),
              ...(frequency === "weekly" && weekdays.length
                ? { weekdays }
                : {}),
              ...(frequency === "monthly" && !nth && monthDay
                ? { monthDay: Number(monthDay) }
                : {}),
              ...(frequency === "monthly" && nth
                ? { nthWeekday: { day: Number(nthDay), nth: Number(nth) } }
                : {}),
              exceptions: exceptions
                .split(",")
                .map((x) => x.trim())
                .filter(Boolean),
            },
          }
        : {}),
    };
  };
  const save = async (previewOnly = false) => {
    setSaving(true);
    setError("");
    setPreview(null);
    try {
      const batch = !editing && additionalRooms.length > 0;
      const data = await api(
        batch
          ? previewOnly
            ? "/batch/preview"
            : "/batch"
          : previewOnly
            ? "/preview" + (editing ? "?id=" + editing.id : "")
            : editing
              ? "/reservations/" + editing.id
              : "/reservations",
        previewOnly || !editing ? "POST" : "PUT",
        batch
          ? {
              bookings: [form.room_id, ...additionalRooms].map((room_id) => ({
                ...payload(),
                room_id,
              })),
            }
          : payload(),
      );
      if (previewOnly) setPreview(data);
      else {
        await load();
        setDialog(false);
      }
    } catch (e) {
      setError(e.message);
      if (e.body?.conflicts) setPreview({ conflicts: e.body.conflicts });
    } finally {
      setSaving(false);
    }
  };
  const action = async (row: Reservation, action: string) => {
    let reason = "";
    if (["reject", "approve", "more_info", "respond"].includes(action)) {
      const note = window.prompt(
        ["more_info", "respond"].includes(action)
          ? "Approval message (required)"
          : "Decision note (optional)",
      );
      if (note === null) return;
      reason = note;
    }
    if (
      action === "cancel" &&
      !window.confirm(
        "Cancel " +
          (form.scope === "series" ? "this entire series" : "this booking") +
          "?",
      )
    )
      return;
    setSaving(true);
    try {
      await api("/reservations/" + row.id + "/" + action, "POST", {
        revision: row.revision,
        scope: form.scope || "occurrence",
        reason,
      });
      await load();
      setDialog(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  };
  const activeRows = rows.filter((r) =>
    tab === "approvals"
      ? r.status === "pending" &&
        rooms.find((x) => x.id === r.room_id)?.permissions.approve
      : true,
  );
  const time = (iso: string, timeZone = zone) => {
    const value = DateTime.fromISO(iso, { zone: timeZone });
    return value.toLocaleString(
      value.second
        ? { hour: "numeric", minute: "2-digit", second: "2-digit" }
        : DateTime.TIME_SIMPLE,
    );
  };
  const content = (
    <div
      className={
        adminView
          ? "w-full min-w-0"
          : "mx-auto w-full max-w-[1500px] flex-1 p-4 sm:p-6"
      }
    >
      {!adminView && (
        <>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Boardroom Booking</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Find a room and make time for your team.
            </p>
          </div>
          <Button onClick={() => openNew()} disabled={!bookableRooms.length || !!historicalRoomId}>
            <Plus className="mr-2 h-4 w-4" />
            New booking
          </Button>
        </div>
        {tab !== "admin" && (
          <BookingNotice area={activeArea || selected?.area_id || ""} />
        )}
        <nav
          aria-label="Booking views"
          className="mb-4 flex flex-wrap items-center gap-2"
        >
          {[
            ["calendar", "Availability"],
            ["mine", "My Bookings"],
            ["search", "Search"],
          ].map(([key, label]) => (
            <Button
              key={key}
              variant={tab === key ? "default" : "outline"}
              onClick={() => { if(key === "calendar") {setHistoricalRoom(null);setHistoricalDetail(null);if(historicalRoomId)setRoomId("");} setError("");setTab(key);}}
            >
              {label}
            </Button>
          ))}
            {(user?.role === "admin" || rooms.length > 0) && (
              <Button asChild variant="outline">
                <Link
                  to={`/admin?section=boardroom&view=${canManage ? "rooms" : canApprove ? "approvals" : "reports"}`}
                >
                  <Settings size={16} className="mr-2" />
                  Admin Panel
                </Link>
              </Button>
            )}
          {tab === "calendar" && <Button variant="outline" onClick={()=>{setSearchSeed(current=>({key:current.key+1,search,fromDate:date}));setError("");setTab("search");}}>Search all bookings from this date</Button>}
          {tab === "calendar" && (
            <Input
              aria-label="Search bookings"
              placeholder="Search bookings…"
              className="w-full sm:ml-auto sm:w-64"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          )}
        </nav>
        </>
      )}
        {error && tab !== "search" && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-destructive bg-card p-3 text-destructive"
          >
            {error}
            <Button variant="link" onClick={load}>
              Retry
            </Button>
          </div>
        )}
        {!adminView && <div hidden={tab !== "search"} className="min-w-0"><BookingSearch key={user?.id || "signed-out"} active={tab === "search"} seed={searchSeed} onCalendar={openSearchCalendar} /></div>}
        {tab === "search" ? null : tab === "admin" ? (
          <>
            {!viewReady && (
              <p role="status" className="text-sm">
                {dataError
                  ? "Room settings could not be loaded. Retry the current selection."
                  : "Loading room settings…"}
              </p>
            )}
            <div hidden={!viewReady || !canManage}>
              {calendarReady && canManage && (
                <BookingAdmin rooms={rooms} onChange={load} />
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mb-3 flex flex-wrap items-end gap-3 rounded-lg border bg-card p-3">
              <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium">
                Site / area
                <select
                  aria-label="Site / area"
                  disabled={!calendarReady}
                  className={select}
                  value={activeArea}
                  onChange={(e) => {
                    setHistoricalRoom(null);setHistoricalDetail(null);
                    setArea(e.target.value);
                    setRoomId("");
                  }}
                >
                  <option value="">All areas</option>
                  {Array.from(
                    new Map(visibleRooms.map((r) => [r.area_id, r])).values(),
                  ).map((r) => (
                    <option key={r.area_id} value={r.area_id}>
                      {r.site} · {r.area_name}
                      {!r.area_active ? " (inactive)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-40 flex-1 flex-col gap-1 text-xs font-medium">
                Room
                <select
                  aria-label="Room"
                  disabled={!calendarReady}
                  className={select}
                  value={activeRoomId}
                  onChange={(e) => {setHistoricalRoom(null);setHistoricalDetail(null);setRoomId(e.target.value);}}
                >
                  <option value="">All rooms</option>
                  {filteredRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                      {!isActive(r) ? " (inactive)" : ""}
                    </option>
                  ))}
                </select>
              </label>
              {tab !== "reports" && <><label className="flex flex-col gap-1 text-xs font-medium">
                Date
                <Input
                  aria-label="Calendar date"
                  disabled={!calendarReady}
                  type="date"
                  value={date}
                  onChange={(e) =>
                    tab === "calendar"
                      ? setCalendarDate(e.target.value)
                      : setDate(e.target.value)
                  }
                />
              </label>
              <label className="flex flex-col gap-1 text-xs font-medium">
                View
                <select
                  aria-label="View"
                  disabled={!calendarReady}
                  className={select}
                  value={view}
                  onChange={(e) => setView(e.target.value)}
                >
                  {["day", "week", "month", "year"].filter(
                    (value) => tab !== "calendar" || value !== "year" || allowYearNavigation || view === "year",
                  ).map((x) => (
                    <option key={x} value={x} className={tab === "calendar" && x === "year" && view !== "year" ? "hidden md:block" : undefined}>
                      {x[0].toUpperCase() + x.slice(1)}
                    </option>
                  ))}
                </select>
              </label></>}
              <Button
                variant="outline"
                size="icon"
                aria-label={tab === "reports" ? "Refresh rooms" : "Refresh availability"}
                onClick={load}
              >
                <RefreshCw className={busy ? "animate-spin" : ""} size={16} />
              </Button>
            </div>
            {preferenceError && (
              <p role="status" className="mb-3 text-sm text-muted-foreground">
                {preferenceError}
              </p>
            )}
            {inactiveSelection && (
              <p
                role="status"
                className="mb-4 rounded-lg border bg-card p-3 text-sm"
              >
                {historicalRoomId ? "Historical calendar for an inactive room or area. Reserved times are read-only. Choose Availability or another room to return to active rooms." : "The selected room or area is inactive. Availability shows active rooms. Use My Bookings or Boardroom reports in the Admin Panel for retained bookings."}
              </p>
            )}
            {tab !== "calendar" && (
              <div className="mb-4 flex flex-wrap items-center gap-3">
                {tab !== "calendar" && tab !== "reports" && (
                  <>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Previous dates"
                        onClick={() =>
                          setDate(
                            start
                              .minus(
                                view === "year"
                                  ? { years: 1 }
                                  : view === "month"
                                    ? { months: 1 }
                                    : view === "week"
                                      ? { weeks: 1 }
                                      : { days: 1 },
                              )
                              .toISODate(),
                          )
                        }
                      >
                        <ChevronLeft size={16} />
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() =>
                          setDate(DateTime.now().setZone(zone).toISODate())
                        }
                      >
                        Today
                      </Button>
                      <Button
                        variant="outline"
                        size="icon"
                        aria-label="Next dates"
                        onClick={() => setDate(end.toISODate())}
                      >
                        <ChevronRight size={16} />
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {start.toLocaleString(DateTime.DATE_MED)} –{" "}
                    {end.minus({ days: 1 }).toLocaleString(DateTime.DATE_MED)} ·{" "}
                    {zone}
                    </p>
                  </>
                )}
                <Input
                  aria-label="Search bookings"
                  placeholder="Search bookings…"
                  className="w-full md:ml-auto md:w-64"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
                {tab === "mine" && (
                  <label className="flex items-center gap-2 text-sm">
                    Status
                    <select
                      aria-label="Status"
                      className={select}
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                    >
                      <option value="">All history</option>
                      {["approved", "pending", "cancelled", "rejected"].map(
                        (value) => (
                          <option key={value}>{value}</option>
                        ),
                      )}
                    </select>
                  </label>
                )}
              </div>
            )}
            {selected && activeRoomId && (
              <div className="mb-5 flex flex-wrap gap-3 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">
                  {selected.name}
                </span>
                <span>Capacity {selected.capacity}</span>
                <span>
                  {selected.equipment.join(" · ") || "No equipment listed"}
                </span>
                <span>{isActive(selected) ? "Active" : "Inactive"}</span>
                {selected.resolution_override && (
                  <span>Shared {selected.resolution_override.slotMinutes}-minute slots</span>
                )}
                {selected.description && (
                  <p className="min-w-0 basis-full whitespace-pre-wrap break-words text-foreground">
                    {selected.description}
                  </p>
                )}
                <RoomFieldsDisplay
                  definitions={selected.room_field_definitions}
                  values={selected.custom_fields}
                />
                {!!selected.admin_emails?.length && (
                  <p className="min-w-0 basis-full break-words">
                    Room contacts: {selected.admin_emails.join(", ")}
                  </p>
                )}
                {!!selected.area_admin_emails?.length && (
                  <p className="min-w-0 basis-full break-words">
                    Area contacts: {selected.area_admin_emails.join(", ")}
                  </p>
                )}
              </div>
            )}
            {tab === "reports" && calendarReady && (
              <BookingReports rooms={visibleRooms} query={query} ownerId={user?.id || ""} />
            )}
            {!viewReady && !dataError && (
              <p role="status" className="mb-3 text-sm">
                Loading availability…
              </p>
            )}
            {dataError && (
              <p role="status" className="mb-3 text-sm">
                Availability could not be loaded. Retry the current selection.
              </p>
            )}
            {viewReady && !visibleRooms.length && (
              <div className="rounded-lg border bg-card p-8 text-center">
                <CalendarDays className="mx-auto mb-3 text-muted-foreground" />
                <h2 className="font-semibold">No rooms available</h2>
                <p className="mt-2 text-sm text-muted-foreground">
                  {user?.role === "admin"
                    ? "Add or activate an area and room in Admin Panel → Boardroom → Room setup."
                    : "No active rooms are available. Review authorised history in My Bookings or Admin Panel → Boardroom → Reports."}
                </p>
              </div>
            )}
            <div
              className={
                !viewReady || !visibleRooms.length ? "hidden" : undefined
              }
              aria-busy={!viewReady}
            >
              {tab === "reports" && (
                <>
                  <div className="mb-4 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      onClick={async () => {
                        try {
                          const r = await api("/subscriptions", "POST", {
                            room_id: activeRoomId || undefined,
                          });
                          setSubscription(
                            new URL(
                            bookingBase + r.path.replace(/^\/api\/booking/, ""),
                              window.location.origin,
                            ).href,
                          );
                          setSubscriptions(await api("/subscriptions"));
                        } catch (e) {
                          setError(e.message);
                        }
                      }}
                    >
                      Create calendar subscription
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() =>
                        api<any[]>("/subscriptions")
                          .then(setSubscriptions)
                          .catch((e) => setError(e.message))
                      }
                    >
                      Manage subscriptions
                    </Button>
                  </div>
                  {subscription && (
                    <label className="mb-4 block text-sm">
                      Private subscription URL (keep this link private)
                      <Input readOnly value={subscription} />
                    </label>
                  )}
                  {subscriptions.map((x) => (
                    <div
                      key={x.id}
                      className="mb-2 flex items-center justify-between rounded border p-2 text-sm"
                    >
                      <span>
                        {x.room_id
                          ? rooms.find((r) => r.id === x.room_id)?.name
                          : "All permitted rooms"}{" "}
                        · {x.revoked ? "Revoked" : "Active"}
                      </span>
                      {!x.revoked && (
                        <Button
                          variant="outline"
                          onClick={() =>
                            api("/subscriptions/" + x.id, "DELETE")
                              .then(() => api<any[]>("/subscriptions"))
                              .then(setSubscriptions)
                              .catch((e) => setError(e.message))
                          }
                        >
                          Revoke
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              )}
              {tab === "reports" ? null : tab !== "calendar" ? (
                <BookingRegister
                  rows={activeRows}
                  rooms={rooms}
                  onOpen={openBooking}
                  onRefresh={load}
                />
              ) : (
                <BookingCalendar
                  rooms={historicalRoomId ? filteredRooms.map(room=>room.id===historicalRoomId?{...room,permissions:{...room.permissions,book:false,manage:false}}:room) : filteredRooms}
                  rows={historicalRoomId ? activeRows.filter(row=>["approved","pending"].includes(row.status)).map(row=>({...row,can_edit:false})) : activeRows}
                  date={date}
                  view={view}
                  roomId={activeRoomId}
                  zone={zone}
                  search={search}
                  onDate={setCalendarDate}
                  onView={setView}
                  onRoom={(id)=>{setHistoricalRoom(null);setHistoricalDetail(null);setRoomId(id);}}
                  onOpen={openBooking}
                  onNew={(room,...range)=>{if(isActive(room))openNew(room,...range);}}
                  onResize={historicalRoomId ? undefined : resizeBooking}
                  options={calendarConfig}
                  isBookAdmin={
                    !historicalRoomId && (user?.role === "admin" || !!selected?.permissions.manage)
                  }
                />
              )}
            </div>
          </>
        )}
        {historicalDetail && historicalDetail.identity===bookingIdentity && historicalRoomId && <BookingReportDetails target={historicalDetail.target} room={historicalDetail.room} authority={bookingIdentity+":"+historicalRoomId} identity={bookingIdentity} contextName="calendar" returnLabel="Back to calendar" onClose={()=>setHistoricalDetail(null)} onAccessChanged={()=>{setHistoricalDetail(null);setHistoricalRoom(null);setRoomId("");setRows([]);void refreshUser();}} onRoomChanged={()=>{setHistoricalDetail(null);void load();}} onReturnFocus={()=>historicalTrigger.current?.isConnected && historicalTrigger.current.focus()} />}
      <Dialog
          open={dialog}
          onOpenChange={(open) => {
            if (!saving) setDialog(open);
          }}
        >
          <DialogContent className="max-h-[95dvh] overflow-y-auto sm:max-w-2xl">
            <DialogHeader>
              <DialogTitle>
                {editing ? "Booking details" : "New booking"}
              </DialogTitle>
              <DialogDescription>
                Times use {formRoom?.timezone || zone}. Conflicting changes are
                rejected together.
              </DialogDescription>
            </DialogHeader>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {formRoom && !isActive(formRoom) && (
              <p role="status" className="text-sm text-muted-foreground">
                This room or area is inactive. Its bookings are retained.
                Cancellation follows the room's current policy.
              </p>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
              className="space-y-4"
            >
              <label className="block text-sm font-medium">
                Room
                <select
                  disabled={!!editing}
                  aria-label="Booking room"
                  className={select + " mt-1 w-full"}
                  value={form.room_id}
                  onChange={(e) => {
                    const room = rooms.find((r) => r.id === e.target.value);
                    const range = room && newBookingRange(
                      room, form.start.slice(0, 10), calendarConfig.defaultDurationPeriods,
                    );
                    if (range) {
                      previousRange.current = range.normal;
                      setAllDay(range.allDay);
                    }
                    entryDrafts.current[form.room_id] = { ...form.fields };
                    setForm({
                      ...form,
                      room_id: e.target.value,
                      fields: entryDrafts.current[e.target.value] || entryFieldDefaults(room?.policy.customFields),
                      ...(range ? { start: range.start, end: range.end } : {}),
                    });
                    setAdditionalRooms([]);
                    setPreview(null);
                  }}
                >
                  {rooms
                    .filter((r) =>
                      editing
                        ? r.id === form.room_id
                        : isActive(r) && r.permissions.book,
                    )
                    .map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name} · {r.area_name}
                      </option>
                    ))}
                </select>
              </label>
              {!editing && formRoom?.policy.allowMultiRoom !== false && (
                <details className="rounded border p-3">
                  <summary className="cursor-pointer text-sm font-medium">
                    Include other rooms
                  </summary>
                  <p className="my-2 text-xs text-muted-foreground">
                  Reserve the same dates and times in other rooms in this area.
                  Every room and date must be available; the entire request is
                  saved together.
                  </p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {rooms
                      .filter(
                        (r) =>
                          r.id !== form.room_id &&
                          r.area_id === formRoom?.area_id &&
                          isActive(r) &&
                          r.permissions.book &&
                          r.policy.allowMultiRoom !== false,
                      )
                      .map((r) => (
                        <label
                          key={r.id}
                          className="flex items-center gap-2 text-sm"
                        >
                          <input
                            type="checkbox"
                            checked={additionalRooms.includes(r.id)}
                            onChange={(e) => {
                              setAdditionalRooms(
                                e.target.checked
                                  ? [...additionalRooms, r.id]
                                  : additionalRooms.filter((id) => id !== r.id),
                              );
                              setPreview(null);
                            }}
                          />
                          {r.name}
                        </label>
                      ))}
                  </div>
                </details>
              )}
              <label className="block text-sm font-medium">
                Title
                <Input
                  required
                  maxLength={200}
                  disabled={!!editing && !editing.can_edit}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </label>
            {formRoom?.policy.slotAlignment === "round" &&
              !formRoom.policy.forceSlots &&
              !formRoom.policy.periods?.length && (
                <p className="text-sm text-muted-foreground">
                  When times change, reservations round outwards to complete
                  slots. Preview shows the reserved start and end.
                </p>
              )}
            {showAllDay && (
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={usingAllDay}
                  disabled={(!!editing && !editing.can_edit) || keepingSchedule}
                  onChange={(event) => {
                    if (event.target.checked) {
                      previousRange.current = { start: form.start, end: form.end };
                      setForm({
                        ...form,
                        ...wholeDayRange(
                          formRoom,
                          bookingDay(formRoom, form.start),
                          bookingDay(formRoom, form.end, true),
                        ),
                      });
                    } else if (previousRange.current) {
                      setForm({ ...form, ...previousRange.current });
                    }
                    setAllDay(event.target.checked);
                    setPreview(null);
                  }}
                />
                All day
              </label>
            )}
            {formRoom?.policy.periods?.length ? (
              <BookingPeriodFields
                room={formRoom}
                start={form.start}
                end={form.end}
                disabled={(!!editing && !editing.can_edit) || keepingSchedule}
                allDay={usingAllDay}
                onChange={(value) => {
                  setForm({ ...form, ...value });
                  setPreview(null);
                }}
              />
            ) : usingAllDay && formRoom ? (
              <BookingAllDayDates
                room={formRoom}
                start={form.start}
                end={form.end}
                disabled={(!!editing && !editing.can_edit) || keepingSchedule}
                onChange={(range) => {
                  setForm({ ...form, ...range });
                  setPreview(null);
                }}
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {["start", "end"].map((key) => (
                  <label
                    key={key}
                    className="block text-sm font-medium capitalize"
                  >
                    {key}
                    <Input
                      className="[color-scheme:light] dark:[color-scheme:dark]"
                      type="datetime-local"
                      step="1"
                      required
                      value={form[key]}
                      disabled={
                        (!!editing && !editing.can_edit) || keepingSchedule
                      }
                      onChange={(e) =>
                        setForm({ ...form, [key]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
            )}
              {(editing?.notes !== undefined || !editing) && (
                <label className="block text-sm font-medium">
                  Notes
                  <Textarea
                    maxLength={20000}
                    value={form.notes}
                    disabled={!!editing && !editing.can_edit}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  />
                </label>
              )}
              {editing && !editing.can_edit && editing.fields && (
                <EntryFieldsDisplay
                  definitions={formRoom?.policy.customFields}
                  values={editing.fields}
                  labels={editing.field_labels}
                />
              )}
              {(!editing || editing.can_edit) && (
                <>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="text-sm">
                      Type{" "}
                      <select
                        className={select}
                        value={form.type}
                        onChange={(e) =>
                          setForm({ ...form, type: e.target.value })
                        }
                      >
                      {(formRoom?.policy.types || ["Internal", "External"]).map(
                        (x) => (
                          <option key={x}>{x}</option>
                        ),
                      )}
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        disabled={
                          formRoom?.policy.privateEnabled === false ||
                          (!!formRoom?.policy.privateMandatory &&
                            !formRoom?.permissions.manage)
                        }
                        checked={
                          formRoom?.policy.privateEnabled === false
                            ? !!(formRoom.policy.privateMandatory && formRoom.policy.privateDefault)
                            : formRoom?.policy.privateMandatory && !formRoom?.permissions.manage
                              ? !!formRoom.policy.privateDefault
                              : form.private
                        }
                        onChange={(e) =>
                          setForm({ ...form, private: e.target.checked })
                        }
                      />
                      Private booking
                      {formRoom?.policy.privateOverride !== "none" &&
                        formRoom?.policy.privateOverride && (
                          <span className="text-xs text-muted-foreground">
                            (room display override: {formRoom.policy.privateOverride})
                          </span>
                        )}
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={form.confirmed}
                        onChange={(e) =>
                          setForm({ ...form, confirmed: e.target.checked })
                        }
                      />
                      Confirmed
                    </label>
                  </div>
                  {formRoom?.permissions.manage && (
                    <label className="block text-sm">
                      Reservation kind{" "}
                      <select
                        className={select}
                        value={form.kind}
                        onChange={(e) =>
                          setForm({ ...form, kind: e.target.value })
                        }
                      >
                        <option value="booking">Booking</option>
                        <option value="maintenance">Maintenance closure</option>
                      </select>
                    </label>
                  )}
                  {formRoom?.permissions.manage && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={!!form.registration?.enabled}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            registration: {
                              enabled: e.target.checked,
                              limit: formRoom.capacity || 1,
                              opensMinutes: 20160,
                              closesMinutes: 0,
                            },
                          })
                        }
                      />
                      Allow employee registration (room capacity limit)
                    </label>
                  )}
                  <BookingEntryFields
                    definitions={formRoom?.policy.customFields}
                    values={form.fields || {}}
                    labels={editing?.field_labels}
                    disabled={!!editing && !editing.can_edit}
                    onChange={(fields) => { setForm({ ...form, fields }); setPreview(null); }}
                  />
                  {editing?.series_id && (
                    <label className="block text-sm">
                      Change{" "}
                      <select
                        aria-label="Change scope"
                        className={select}
                        value={form.scope}
                        onChange={(e) => {
                          setPreserveSchedule(true);
                          setForm({
                            ...form,
                            scope: e.target.value,
                            start: local(
                              editing.start,
                              formRoom?.timezone || zone,
                            ),
                            end: local(editing.end, formRoom?.timezone || zone),
                          });
                          if (
                            e.target.value === "series" &&
                            editing.recurrence?.frequency
                          ) {
                            setRecurring(true);
                            setFrequency(editing.recurrence.frequency);
                            setOverflow(editing.recurrence.overflow || "clamp");
                            setCount(editing.recurrence.count);
                            setIntervalValue(editing.recurrence.interval);
                            setWeekdays(editing.recurrence.weekdays || []);
                            setNth(
                              editing.recurrence.nthWeekday
                                ? String(editing.recurrence.nthWeekday.nth)
                                : "",
                            );
                            setNthDay(
                              String(editing.recurrence.nthWeekday?.day ?? 1),
                            );
                            setMonthDay(
                              editing.recurrence.monthDay
                                ? String(editing.recurrence.monthDay)
                                : "",
                            );
                            setUntil(editing.recurrence.until || "");
                            setExceptions(
                              (editing.recurrence.exceptions || []).join(","),
                            );
                          } else if (e.target.value === "occurrence")
                            setRecurring(false);
                        }}
                      >
                        <option value="occurrence">This occurrence</option>
                        <option
                          value="series"
                          disabled={editing.can_edit_series === false}
                        >
                          Whole series
                        </option>
                      </select>
                    </label>
                  )}
                  {editing?.series_id && form.scope === "series" && (
                    <div className="space-y-2 rounded-lg border p-3">
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          type="checkbox"
                          checked={preserveSchedule}
                          onChange={(e) => {
                            const keep = e.target.checked;
                            setPreserveSchedule(keep);
                            setForm({
                              ...form,
                              start: local(
                                keep
                                  ? editing.start
                                  : editing.series_start || editing.start,
                                formRoom?.timezone || zone,
                              ),
                              end: local(
                                keep
                                  ? editing.end
                                  : editing.series_end || editing.end,
                                formRoom?.timezone || zone,
                              ),
                            });
                            if (!keep) setRecurring(true);
                          }}
                        />
                        Keep existing dates and times
                      </label>
                      <p className="text-sm text-muted-foreground">
                        {preserveSchedule
                          ? "Update details while preserving each occurrence, its time and any recurrence exceptions. Only details you change are applied across the series."
                          : "Review the original start and recurrence below. Saving replaces the active schedule with this pattern and checks every date for conflicts."}
                      </p>
                    </div>
                  )}
                  {editing?.series_anchor_inferred &&
                    form.scope === "series" &&
                    !keepingSchedule && (
                      <p role="alert" className="text-sm text-muted-foreground">
                        The original start of this older series is unavailable.
                        Review the inferred start, duration and recurrence dates
                        before saving.
                      </p>
                    )}
                  {!keepingSchedule && (
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={recurring}
                        disabled={
                          formRoom?.policy.allowRepeats === false &&
                          !formRoom?.permissions.manage
                        }
                        onChange={(e) => setRecurring(e.target.checked)}
                      />
                      Repeat booking
                    </label>
                  )}
                  {recurring && !keepingSchedule && (
                    <fieldset className="space-y-3 rounded-lg border p-3">
                      <legend className="px-1 text-sm font-medium">
                        Recurrence
                      </legend>
                      <div className="flex flex-wrap gap-3">
                        <label className="text-sm">
                          Frequency{" "}
                          <select
                            aria-label="Frequency"
                            className={select}
                            value={frequency}
                            onChange={(e) => setFrequency(e.target.value)}
                          >
                          {["daily", "weekly", "monthly", "yearly"].map((x) => (
                                <option key={x}>{x}</option>
                          ))}
                          </select>
                        </label>
                        <label className="text-sm">
                          Every
                          <Input
                            aria-label="Recurrence interval"
                            type="number"
                            min="1"
                            max="365"
                            className="w-24"
                            value={interval}
                            onChange={(e) => setIntervalValue(+e.target.value)}
                          />
                        </label>
                        <label className="text-sm">
                          Maximum occurrences
                          <Input
                            aria-label="Occurrences"
                            type="number"
                            min="1"
                            max="366"
                            className="w-24"
                            value={count}
                            onChange={(e) => setCount(+e.target.value)}
                          />
                        </label>
                      </div>
                      <label className="block text-sm">
                        Stop by date (optional)
                        <Input
                          type="date"
                          value={until}
                          onChange={(e) => setUntil(e.target.value)}
                        />
                        <span className="text-xs text-muted-foreground">
                        Repeats stop at the first limit: maximum occurrences or
                        this date.
                        </span>
                      </label>
                      {frequency === "weekly" && (
                        <div className="flex flex-wrap gap-3">
                        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(
                          (name, i) => (
                            <label
                              key={name}
                              className="flex items-center gap-1 text-sm"
                            >
                              <input
                                type="checkbox"
                                checked={weekdays.includes(i)}
                                onChange={(e) =>
                                  setWeekdays(
                                    e.target.checked
                                      ? [...weekdays, i]
                                      : weekdays.filter((x) => x !== i),
                                  )
                                }
                              />
                              {name}
                            </label>
                          ),
                        )}
                        </div>
                      )}
                      {frequency === "monthly" && (
                        <div className="flex flex-wrap items-end gap-2">
                          <label className="text-sm">
                            Monthly pattern
                            <select
                              aria-label="Monthly pattern"
                              className={select}
                              value={nth}
                              onChange={(e) => setNth(e.target.value)}
                            >
                              <option value="">Day of month</option>
                              {[
                                ["1", "First"],
                                ["2", "Second"],
                                ["3", "Third"],
                                ["4", "Fourth"],
                                ["5", "Fifth"],
                                ["-1", "Last"],
                                ["-2", "Second last"],
                                ["-3", "Third last"],
                                ["-4", "Fourth last"],
                                ["-5", "Fifth last"],
                              ].map(([v, l]) => (
                                <option key={v} value={v}>
                                  {l}
                                </option>
                              ))}
                            </select>
                          </label>
                          {!nth && (
                            <label className="text-sm">
                              Day of month
                              <Input
                                aria-label="Monthly day of month"
                                type="number"
                                min={1}
                                max={31}
                                className="w-24"
                                placeholder={form.start?.slice(8, 10)}
                                value={monthDay}
                                onChange={(e) => setMonthDay(e.target.value)}
                              />
                              <span className="block text-xs text-muted-foreground">
                                Blank uses the start date.
                              </span>
                            </label>
                          )}
                          {nth && (
                            <select
                              aria-label="Monthly weekday"
                              className={select}
                              value={nthDay}
                              onChange={(e) => setNthDay(e.target.value)}
                            >
                              {[
                                "Sun",
                                "Mon",
                                "Tue",
                                "Wed",
                                "Thu",
                                "Fri",
                                "Sat",
                              ].map((n, i) => (
                                <option key={n} value={i}>
                                  {n}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}
                      {(frequency === "yearly" ||
                        (frequency === "monthly" && !nth)) && (
                        <label className="block text-sm">
                          Dates absent in a month or year
                          <select
                            aria-label="Missing calendar date"
                            className={select + " mt-1 block w-full"}
                            value={overflow}
                            onChange={(e) => setOverflow(e.target.value)}
                          >
                            <option value="clamp">
                              Use the last day of that month
                            </option>
                          <option value="skip">Skip that month or year</option>
                          </select>
                          <span className="block text-xs text-muted-foreground">
                            The chosen date is restored when it exists again,
                            including 29 February in a leap year.
                          </span>
                        </label>
                      )}
                      <label className="block text-sm">
                        Skip dates (YYYY-MM-DD, separated by commas)
                        <Input
                          value={exceptions}
                          onChange={(e) => setExceptions(e.target.value)}
                        />
                        {form.scope === "series" && (
                          <span className="block text-xs text-muted-foreground">
                            Remove a skipped date to restore that occurrence, or
                            clear all dates to restore every skipped occurrence.
                            Conflicts still prevent the whole change.
                          </span>
                        )}
                      </label>
                    </fieldset>
                  )}
                </>
              )}
              {editing?.can_edit_series === false && (
                <p role="status" className="text-sm text-muted-foreground">
                This series contains different owners or protected occurrences.
                Edit occurrences individually; authorised series approval and
                cancellation remain available.
                </p>
              )}
              {editing?.series_id &&
                !editing.can_edit &&
                formRoom?.permissions.approve && (
                  <label className="block text-sm">
                    Approval scope
                    <select
                      aria-label="Approval scope"
                      className={select}
                      value={form.scope}
                      onChange={(e) =>
                        setForm({ ...form, scope: e.target.value })
                      }
                    >
                      <option value="occurrence">This occurrence</option>
                      <option value="series">Whole series</option>
                    </select>
                  </label>
                )}
              {preview && (
                <div
                  role="status"
                  className="max-h-40 overflow-y-auto rounded border p-3 text-sm"
                >
                  {preview.conflicts?.length ? (
                    <>
                      <p className="font-medium text-destructive">
                        Conflicts — nothing was changed
                      </p>
                      {preview.conflicts.map((c, i) => (
                        <p key={i}>
                        {c.date}:{" "}
                        {formRoom?.policy.periods?.length
                          ? periodRangeLabel(
                              formRoom,
                              c.date,
                              Date.parse(c.start),
                              Date.parse(c.end),
                            )
                          : time(c.start) + " – " + time(c.end)}
                        </p>
                      ))}
                    </>
                  ) : (
                    <>
                      <p className="font-medium">
                      {preview.occurrences?.length} occurrence(s), no conflicts
                      </p>
                      {preview.occurrences?.map((x, i) => (
                        <p key={i}>
                        {formRoom?.policy.periods?.length
                          ? `${DateTime.fromISO(x.start, { zone: formRoom.timezone }).toISODate()} · ${periodRangeLabel(formRoom, DateTime.fromISO(x.start, { zone: formRoom.timezone }).toISODate(), Date.parse(x.start), Date.parse(x.end))}`
                          : local(x.start, formRoom?.timezone || zone) +
                            " – " + local(x.end, formRoom?.timezone || zone)}
                        </p>
                      ))}
                    </>
                  )}
                </div>
              )}
              {(editing as any)?.approval_messages?.length > 0 && (
                <section className="space-y-3 rounded border p-3">
                  <h3 className="font-medium">Approval conversation</h3>
                  {(editing as any).approval_messages.map((message) => (
                    <div key={message.id} className="border-t pt-2 text-sm">
                      <p className="font-medium">
                        {message.kind === "request"
                          ? "Information requested"
                          : "Booker response"}{" "}
                        · {message.author}
                      </p>
                      <time className="text-xs text-muted-foreground">
                        {DateTime.fromMillis(Number(message.created_ms), {
                          zone: formRoom?.timezone || zone,
                        }).toLocaleString(DateTime.DATETIME_MED)}
                      </time>
                      <p className="mt-1 whitespace-pre-wrap">{message.body}</p>
                    </div>
                  ))}
                </section>
              )}
            {editing?.owner_id === user?.id && editing.status === "pending" && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={saving}
                    onClick={() => action(editing, "respond")}
                  >
                    Respond to approver
                  </Button>
                )}
              {registration && editing && (
                <section className="space-y-2 rounded border p-3">
                  <h3 className="font-medium">
                    Registration · {registration.count} /{" "}
                    {registration.config.limit}
                  </h3>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={async () => {
                      try {
                        await api(
                          "/reservations/" + editing.id + "/registrations",
                          registration.registered ? "DELETE" : "POST",
                          {},
                        );
                        setRegistration(
                          await api(
                            "/reservations/" + editing.id + "/registrations",
                          ),
                        );
                      } catch (e) {
                        setError(e.message);
                      }
                    }}
                  >
                    {registration.registered
                      ? "Cancel my registration"
                      : "Register for this booking"}
                  </Button>
                  {registration.registrants?.map((x) => (
                    <p key={x.user_id} className="text-sm">
                      {x.name}
                    </p>
                  ))}
                </section>
              )}
              <div className="flex flex-wrap justify-end gap-2">
                {editing &&
                  editing.notes !== undefined &&
                  formRoom?.permissions.book &&
                  isActive(formRoom) && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        entryDrafts.current = {};
                        setEditing(null);
                        setForm({
                          ...form,
                          title: form.title + " (copy)",
                          scope: "occurrence",
                        });
                        setRecurring(false);
                      }}
                    >
                      Copy booking
                    </Button>
                  )}
                {editing?.can_edit && editing.confirmed === false && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => action(editing, "confirm")}
                  >
                    Confirm booking
                  </Button>
                )}
                {(editing as any)?.can_remind && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => action(editing, "remind")}
                  >
                    Remind approvers
                  </Button>
                )}
                {editing &&
                  formRoom?.permissions.approve &&
                  editing.status === "pending" && (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={saving}
                        onClick={() => action(editing, "more_info")}
                      >
                        Request more information
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={saving}
                        onClick={() => action(editing, "reject")}
                      >
                        Reject
                      </Button>
                      <Button
                        type="button"
                        disabled={saving || !isActive(formRoom)}
                        onClick={() => action(editing, "approve")}
                      >
                        Approve
                      </Button>
                    </>
                  )}
                {editing?.can_edit && (
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={saving}
                    onClick={() => action(editing, "cancel")}
                  >
                    Cancel booking
                  </Button>
                )}
                {(!editing || editing.can_edit) && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={
                        saving ||
                        !formRoom ||
                        !isActive(formRoom) ||
                        (form.scope === "series" &&
                          editing?.can_edit_series === false)
                      }
                      onClick={() => save(true)}
                    >
                      Preview conflicts
                    </Button>
                    <Button
                      disabled={
                        saving ||
                        !formRoom ||
                        !isActive(formRoom) ||
                        (form.scope === "series" &&
                          editing?.can_edit_series === false)
                      }
                    >
                      {saving ? "Saving…" : "Save booking"}
                    </Button>
                  </>
                )}
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
  );
  return adminView ? (
    content
  ) : (
    <WorkspaceShell title="Boardroom Booking">{content}</WorkspaceShell>
  );
}
