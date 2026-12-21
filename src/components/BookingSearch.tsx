import { useEffect, useRef, useState } from "react";
import { DateTime } from "luxon";
import { useAuth } from "@/contexts/AuthContext";
import { authAPI, getAuthToken } from "@/lib/api";
import {
  bookingBase,
  bookingRequest,
  type BookingRoom,
  type Reservation,
} from "@/lib/booking-api";
import {
  reportDetailMatches,
  reportRoomAuthority,
  reportSessionIdentity,
} from "@/lib/booking-report-actions";
import {
  reportClipboard,
  reportPrintDocument,
  reportTableQuery,
  reportTableRows,
  type ReportTableState,
} from "@/lib/booking-report-table";
import BookingReportTable, {
  type ReportFileSettings,
} from "./BookingReportTable";
import BookingReportDetails, {
  type ReportDetailTarget,
} from "./BookingReportDetails";
import { Button } from "./ui/button";
import { Input } from "./ui/input";

export type BookingSearchRow = Reservation & {
  area_id: string;
  area_name: string;
  room_name: string;
  timezone: string;
  room_active: boolean;
  local_start: string;
  local_end: string;
};
type SearchData = {
  rows: BookingSearchRow[];
  query: { search: string; from_date?: string };
  presentation: { columns: string[] };
};
type Completed = { query: string; request: number; identity: string };
const columns = ["title", "owner_name", "local_start", "notes"];
const authorityKey = (rooms: BookingRoom[]) =>
  JSON.stringify(
    rooms
      .map((room) => [reportRoomAuthority(room), room.active, room.area_active])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
const labels = {
  title: "Brief description",
  owner_name: "Created by",
  local_start: "Start time",
  notes: "Description",
};

/** Global, permission-scoped history search, independent of the calendar selection. */
export default function BookingSearch({
  active,
  seed,
  onCalendar,
}: {
  active: boolean;
  seed: { key: number; search: string; fromDate: string };
  onCalendar: (row: BookingSearchRow, room: BookingRoom) => void;
}) {
  const { user, refreshUser } = useAuth();
  const identity = reportSessionIdentity(user),
    latest = useRef({ identity, active });
  latest.current = { identity, active };
  const [keyword, setKeyword] = useState(seed.search),
    [from, setFrom] = useState(seed.fromDate);
  const [result, setResult] = useState<SearchData | null>(null),
    [rooms, setRooms] = useState<BookingRoom[]>([]);
  const [completed, setCompleted] = useState<Completed | null>(null),
    [loading, setLoading] = useState(false),
    [exporting, setExporting] = useState("");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [selected, setSelected] = useState<{
    target: ReportDetailTarget;
    request: number;
    identity: string;
  } | null>(null);
  const sequence = useRef(0),
    completedRef = useRef<Completed | null>(null),
    trigger = useRef<HTMLButtonElement | null>(null),
    runButton = useRef<HTMLButtonElement | null>(null),
    keywordInput = useRef<HTMLInputElement | null>(null),
    printWindow = useRef<Window | null>(null),
    printRequest = useRef<number | null>(null);
  completedRef.current = completed;
  function invalidate() {
    sequence.current++;
    setResult(null);
    setCompleted(null);
    setSelected(null);
    setLoading(false);
    setExporting("");
    setNotice("");
    printWindow.current?.close();
    printWindow.current = null;
    printRequest.current = null;
  }
  useEffect(() => {
    invalidate();
    setError("");
    if (active) keywordInput.current?.focus();
  }, [identity, active]);
  useEffect(() => {
    invalidate();
    setError("");
    setKeyword(seed.search);
    setFrom(seed.fromDate);
    if (active) keywordInput.current?.focus();
  }, [seed.key]);
  useEffect(
    () => () => {
      sequence.current++;
      printWindow.current?.close();
    },
    [],
  );
  function guardFor(
    request: number,
    token: string | null,
    requestedIdentity = identity,
  ) {
    return () =>
      request === sequence.current &&
      token === getAuthToken() &&
      latest.current.identity === requestedIdentity &&
      latest.current.active &&
      (!document.hidden ||
        (printRequest.current === request &&
          !!printWindow.current &&
          !printWindow.current.closed));
  }
  async function confirmIdentity(guard: () => boolean) {
    const me = await authAPI.getCurrentUser();
    if (!guard()) return false;
    if (!me.success || !me.data)
      throw Error(
        "Current booking access could not be verified. Retry to check again.",
      );
    if (reportSessionIdentity(me.data) !== identity) {
      invalidate();
      setError(
        "Your access changed. Run Search again with your current permissions.",
      );
      void refreshUser();
      return false;
    }
    return true;
  }
  async function fresh(params: URLSearchParams, guard: () => boolean) {
    const currentRooms = await bookingRequest<BookingRoom[]>(
      "/rooms?include_inactive=true",
    );
    if (!guard()) return null;
    const data = await bookingRequest<SearchData>("/search?" + params);
    if (!guard()) return null;
    const verifiedRooms = await bookingRequest<BookingRoom[]>(
      "/rooms?include_inactive=true",
    );
    if (!guard()) return null;
    if (authorityKey(currentRooms) !== authorityKey(verifiedRooms))
      throw Error(
        "Room access or settings changed. Run Search again for current results.",
      );
    if (!(await confirmIdentity(guard))) return null;
    if (
      data.rows.some(
        (row) =>
          !verifiedRooms.some(
            (room) => room.id === row.room_id && room.permissions.availability,
          ),
      )
    )
      throw Error(
        "Room access changed. Run Search again to refresh the results.",
      );
    setRooms(verifiedRooms);
    return data;
  }
  async function run(existing?: string) {
    const request = ++sequence.current,
      token = getAuthToken(),
      guard = guardFor(request, token);
    setLoading(true);
    setExporting("");
    setError("");
    setNotice("");
    setResult(null);
    setCompleted(null);
    setSelected(null);
    try {
      if (!keyword.trim() && !existing)
        throw Error("Enter a keyword to search bookings.");
      const params = existing
        ? new URLSearchParams(existing)
        : new URLSearchParams({
            search: keyword,
            ...(from ? { from_date: from } : {}),
          });
      const data = await fresh(params, guard);
      if (!data || !guard()) return;
      const normalized = new URLSearchParams({
        search: data.query.search,
        ...(data.query.from_date ? { from_date: data.query.from_date } : {}),
      });
      setFrom(data.query.from_date || "");
      setResult(data);
      setCompleted({ query: normalized.toString(), request, identity });
    } catch (e) {
      if (guard())
        setError(
          e.message || "Booking search failed. Retry to check current access.",
        );
    } finally {
      if (request === sequence.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (!active) return;
    const resume = () => {
      if (
        printRequest.current === sequence.current &&
        printWindow.current &&
        !printWindow.current.closed
      )
        return;
      if (document.hidden) {
        invalidate();
        return;
      }
      const previous = completedRef.current;
      if (previous && previous.identity === identity) void run(previous.query);
    };
    window.addEventListener("focus", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      window.removeEventListener("focus", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [active, identity]);
  function operation() {
    const value = completedRef.current;
    if (
      !value ||
      value.identity !== identity ||
      value.request !== sequence.current
    )
      return null;
    const token = getAuthToken(),
      baseGuard = guardFor(value.request, token);
    return {
      value,
      token,
      guard: () =>
        baseGuard() && completedRef.current?.request === value.request,
    };
  }
  async function file(
    params: URLSearchParams,
    format: string,
    token: string | null,
    guard: () => boolean,
  ) {
    params.set("format", format);
    params.set("locale", navigator.language);
    const before = await bookingRequest<BookingRoom[]>(
      "/rooms?include_inactive=true",
    );
    if (!guard()) return;
    const response = await fetch(bookingBase + "/search?" + params, {
      headers: { Authorization: "Bearer " + token },
    });
    if (!response.ok)
      throw Error("Search export failed. Retry to recheck access.");
    const blob = await response.blob();
    if (!guard()) return;
    const after = await bookingRequest<BookingRoom[]>(
      "/rooms?include_inactive=true",
    );
    if (!guard()) return;
    if (authorityKey(before) !== authorityKey(after))
      throw Error(
        "Room access or settings changed. Run Search again before exporting.",
      );
    if (!(await confirmIdentity(guard))) return;
    const url = URL.createObjectURL(blob),
      anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      "boardroom-search." + (format === "ical" ? "ics" : format);
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportTable(
    format: string,
    state: ReportTableState,
    search: string,
    settings: ReportFileSettings,
  ) {
    const operationState = operation();
    if (!operationState) return;
    const { value, token, guard } = operationState,
      popup = format === "print" ? window.open("", "_blank") : null;
    if (popup) {
      printWindow.current = popup;
      printRequest.current = value.request;
    }
    setExporting(format);
    setError("");
    setNotice("");
    try {
      if (format === "print" && !popup)
        throw Error("Allow a Search window to print, then retry.");
      const params = new URLSearchParams(value.query),
        data = await fresh(params, guard);
      if (!data || !guard()) {
        popup?.close();
        return;
      }
      setResult(data);
      const visible = state.columns.filter(
        (column) =>
          state.visible.includes(column) &&
          data.presentation.columns.includes(column),
      );
      if (!visible.length)
        throw Error("No permitted columns remain. Run Search again.");
      const matching = reportTableRows(
        data.rows,
        data.presentation.columns,
        search,
        state.order,
        navigator.language,
      );
      if (format === "copy") {
        if (!guard()) return;
        await navigator.clipboard.writeText(
          reportClipboard(matching, visible, labels),
        );
        if (guard())
          setNotice(
            `Copied ${matching.length} matching bookings across all filtered pages.`,
          );
      } else if (format === "print") {
        if (!guard()) {
          popup?.close();
          return;
        }
        popup.document.open();
        popup.document.write(
          reportPrintDocument(matching, visible, {
            title: "Boardroom booking search",
            labels,
          }),
        );
        popup.document.close();
        popup.focus();
        popup.print();
      } else {
        const query = reportTableQuery(params, { ...state, visible }, search);
        query.set("csv_charset", "utf-8");
        query.set("csv_bom", "false");
        query.set("csv_separator", ",");
        query.set("csv_rows", /^Win/i.test(navigator.platform) ? "crlf" : "lf");
        query.set("paper", settings.paper);
        query.set("orientation", settings.orientation);
        await file(query, format, token, guard);
      }
    } catch (e) {
      popup?.close();
      if (guard()) {
        invalidate();
        setError(
          e.message || "Search export failed. Retry to check current access.",
        );
      }
    } finally {
      if (printRequest.current === value.request) {
        printRequest.current = null;
        printWindow.current = null;
      }
      if (value.request === sequence.current) setExporting("");
    }
  }
  async function downloadIcs() {
    const current = operation();
    if (!current) return;
    setExporting("ical");
    setError("");
    try {
      await file(
        new URLSearchParams(current.value.query),
        "ical",
        current.token,
        current.guard,
      );
    } catch (e) {
      if (current.guard()) {
        invalidate();
        setError(
          e.message || "Calendar export failed. Retry to check current access.",
        );
      }
    } finally {
      if (current.value.request === sequence.current) setExporting("");
    }
  }
  async function openCalendar(row: BookingSearchRow) {
    const current = operation();
    if (!current) return;
    setExporting("calendar");
    setError("");
    try {
      const currentRooms = await bookingRequest<BookingRoom[]>(
        "/rooms?include_inactive=true",
      );
      if (!current.guard()) return;
      const detail = await bookingRequest<Reservation>(
        "/reservations/" + encodeURIComponent(row.id),
      );
      if (!current.guard()) return;
      const verifiedRooms = await bookingRequest<BookingRoom[]>(
        "/rooms?include_inactive=true",
      );
      if (!current.guard()) return;
      if (authorityKey(currentRooms) !== authorityKey(verifiedRooms))
        throw Error(
          "Room access or settings changed. Run Search again before opening the calendar.",
        );
      const room = verifiedRooms.find(
        (room) => room.id === row.room_id && room.permissions.availability,
      );
      if (
        !room ||
        !Object.prototype.hasOwnProperty.call(detail, "owner_id") ||
        !reportDetailMatches(row, detail)
      )
        throw Error(
          "Booking or room access changed. Run Search again before opening its calendar.",
        );
      if (!(await confirmIdentity(current.guard))) return;
      onCalendar(
        {
          ...row,
          ...detail,
          timezone: room.timezone,
          area_id: room.area_id,
          room_name: room.name,
          area_name: room.area_name,
          room_active: room.active && room.area_active,
          local_start: DateTime.fromISO(detail.start)
            .setZone(room.timezone)
            .toISO(),
          local_end: DateTime.fromISO(detail.end)
            .setZone(room.timezone)
            .toISO(),
        },
        room,
      );
    } catch (e) {
      if (current.guard()) {
        invalidate();
        setError(e.message || "The booking calendar could not be opened.");
      }
    } finally {
      if (current.value.request === sequence.current) setExporting("");
    }
  }
  return (
    <section
      aria-labelledby="booking-search-heading"
      className="min-w-0 space-y-4 rounded-lg border bg-card p-4 sm:p-6"
    >
      <div>
        <h2 id="booking-search-heading" className="text-lg font-semibold">
          Search all bookings
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Search titles, descriptions, organisers and searchable booking fields
          across all rooms you can access, including retained inactive rooms.
          Leave From blank to search every date. Cancelled and rejected audit
          versions are excluded.
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label
          className="min-w-0 flex-1 basis-56 space-y-1 text-sm"
          htmlFor="global-booking-keyword"
        >
          Keyword
          <Input
            ref={keywordInput}
            id="global-booking-keyword"
            type="search"
            required
            maxLength={500}
            value={keyword}
            onChange={(event) => {
              invalidate();
              setError("");
              setKeyword(event.target.value);
            }}
          />
        </label>
        <label
          className="min-w-0 space-y-1 text-sm"
          htmlFor="global-booking-from"
        >
          From (optional)
          <Input
            id="global-booking-from"
            type="date"
            value={from}
            onChange={(event) => {
              invalidate();
              setError("");
              setFrom(event.target.value);
            }}
          />
        </label>
        <Button ref={runButton} type="submit" disabled={loading || !!exporting}>
          {loading ? "Searching…" : "Search all bookings"}
        </Button>
      </form>
      <p className="text-xs text-muted-foreground">
        From includes bookings that end after midnight in their area's timezone.
        Room and area filters in Availability do not restrict this Search.
      </p>
      {error && (
        <div role="alert" className="space-y-2 text-sm text-destructive">
          <p>{error}</p>
          <Button
            variant="outline"
            disabled={loading || !!exporting}
            onClick={() => void run()}
          >
            Retry Search
          </Button>
        </div>
      )}
      {loading && (
        <p role="status">Checking current booking access and searching…</p>
      )}
      {notice && (
        <p role="status" className="text-sm">
          {notice}
        </p>
      )}
      {result && completed && completed.identity === identity && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm">
              {result.rows.length} primary Search matches.
            </p>
            <Button
              variant="outline"
              disabled={!!exporting}
              onClick={() => void downloadIcs()}
            >
              Download .ics (all Search matches)
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Open a title for current booking details or its start time for the
            correct room and local calendar date. Each start time includes its
            area's UTC offset. Table downloads use all secondary-filtered pages;
            .ics uses every primary match.
          </p>
          <BookingReportTable
            key={identity + ":" + completed.request}
            rows={result.rows}
            columns={result.presentation.columns || columns}
            sortby="title"
            defaultOrder={[{ column: "title", direction: "asc" }]}
            columnLabels={labels}
            ownerId={user?.id || ""}
            preferenceNamespace="search"
            persistSearch
            tableKind="search"
            exporting={!!exporting}
            onExport={exportTable}
            onOpenDetails={(row, button) => {
              trigger.current = button;
              setSelected({
                target: {
                  id: row.id,
                  room_id: row.room_id,
                  revision: row.revision,
                },
                request: completed.request,
                identity,
              });
            }}
            onOpenCalendar={(row) => void openCalendar(row as BookingSearchRow)}
          />
        </>
      )}
      {selected &&
        selected.identity === identity &&
        selected.request === completed?.request && (
          <BookingReportDetails
            returnLabel="Back to Search"
            contextName="Search"
            target={selected.target}
            room={rooms.find((room) => room.id === selected.target.room_id)}
            authority={identity + ":" + selected.request}
            identity={identity}
            onClose={() => setSelected(null)}
            onAccessChanged={() => {
              invalidate();
              void refreshUser();
            }}
            onRoomChanged={() => {
              invalidate();
              setError(
                "Room access or settings changed. Run Search again for current results.",
              );
            }}
            onReturnFocus={() => {
              (trigger.current?.isConnected
                ? trigger.current
                : runButton.current
              )?.focus();
            }}
          />
        )}
    </section>
  );
}
