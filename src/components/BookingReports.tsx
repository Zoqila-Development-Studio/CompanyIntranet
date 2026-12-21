import { useEffect, useMemo, useRef, useState } from "react";
import { DateTime } from "luxon";
import { Download, RefreshCw } from "lucide-react";
import { Button } from "./ui/button";
import {
  bookingRequest,
  bookingBase,
  type BookingRoom,
} from "@/lib/booking-api";
import { authAPI, getAuthToken } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import {
  reportOrganiserEmails,
  reportSessionIdentity,
} from "@/lib/booking-report-actions";
import BookingReportDetails, {
  type ReportDetailTarget,
} from "./BookingReportDetails";
import BookingReportTable, {
  type ReportFileSettings,
} from "./BookingReportTable";
import {
  reportClipboard,
  reportPrintDocument,
  reportTableQuery,
  reportTableRows,
  type ReportTableState,
} from "@/lib/booking-report-table";

type Metric = { count: number; minutes: number; periods: number };
type Report = {
  rows: Record<string, any>[];
  summary: Record<string, Metric>;
  report_rows: Record<string, any>[];
  presentation: { columns: string[]; output: string; sortby?: string };
  grouped_summary: {
    rooms: {
      id: string;
      name: string;
      area_name: string;
      period_mode?: string;
    }[];
    groups: (Metric & {
      key: string;
      label: string;
      cells: Record<string, Metric>;
    })[];
    totals: Metric;
  };
};
const input =
  "mt-1 block min-h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
const detailColumns = [
  "title",
  "area_name",
  "room_name",
  "local_start",
  "local_end",
  "duration_minutes",
  "period_count",
  "timezone",
  "type",
  "status",
  "owner_name",
  "owner_email",
  "notes",
  "private",
  "confirmed",
];
const summaryColumns = [
  "group",
  "area_name",
  "room_name",
  "count",
  "minutes",
  "periods",
];
const label = (key: string) => key.replace(/^fields\./, "").replace(/_/g, " ");
const metric = (value: Metric | undefined) =>
  value
    ? `${value.count} booking${value.count === 1 ? "" : "s"} · ${Number(value.minutes.toFixed(2))} min · ${Number(value.periods.toFixed(2))} periods`
    : "0 bookings · 0 min · 0 periods";

/** Standalone reporting surface. The enclosing page supplies only its authorised scope. */
export default function BookingReports({
  rooms,
  query,
  ownerId = "",
}: {
  rooms: BookingRoom[];
  query: () => URLSearchParams;
  ownerId?: string;
}) {
  const { user, refreshUser } = useAuth();
  const identity = reportSessionIdentity(user);
  const base = query();
  const scope = new URLSearchParams();
  for (const key of ["room", "area", "search", "status"])
    if (base.get(key)) scope.set(key, base.get(key)!);
  const scopeKey = scope.toString();
  const accessKey = JSON.stringify(
    rooms
      .map((room) => [
        room.id,
        room.permissions.availability,
        room.permissions.details,
        room.permissions.manage,
        room.timezone,
        room.area_name,
        room.name,
        room.policy,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  );
  const latestScope = useRef("");
  latestScope.current =
    ownerId + ":" + identity + ":" + scopeKey + ":" + accessKey;
  const [from, setFrom] = useState(
    () =>
      base.get("start_date") || DateTime.local().startOf("month").toISODate()!,
  );
  const [through, setThrough] = useState(() =>
    base.get("end_date")
      ? DateTime.fromISO(base.get("end_date")!).minus({ days: 1 }).toISODate()!
      : DateTime.local().endOf("month").toISODate()!,
  );
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [output, setOutput] = useState("detail");
  const [sortby, setSortby] = useState("room");
  const [sumby, setSumby] = useState("title");
  const [columns, setColumns] = useState<string[]>(detailColumns);
  const [charset, setCharset] = useState("utf-8"),
    [separator, setSeparator] = useState(",");
  const [rowSeparator, setRowSeparator] = useState("lf"),
    [bom, setBom] = useState(false);
  const [paper, setPaper] = useState("A4"),
    [orientation, setOrientation] = useState("portrait");
  const [result, setResult] = useState<Report | null>(null),
    [error, setError] = useState("");
  const [loading, setLoading] = useState(false),
    [exporting, setExporting] = useState("");
  const sequence = useRef(0);
  const [completed, setCompleted] = useState<{
      query: string;
      scope: string;
      request: number;
    } | null>(null),
    [tableNotice, setTableNotice] = useState("");
  const [emailError, setEmailError] = useState("");
  const [selected, setSelected] = useState<{
    target: ReportDetailTarget;
    authority: string;
    request: number;
  } | null>(null);
  const detailTrigger = useRef<HTMLButtonElement | null>(null),
    runButton = useRef<HTMLButtonElement | null>(null);
  const latestForm = useRef("");
  latestForm.current = JSON.stringify([
    from,
    through,
    filters,
    custom,
    output,
    sortby,
    sumby,
    columns,
    charset,
    separator,
    rowSeparator,
    bom,
    paper,
    orientation,
  ]);
  const definitions = useMemo(() => {
    const found = new Map<string, { key: string; name: string; suggestions: Set<string> }>();
    for (const room of rooms)
      for (const field of room.policy.customFields || []) {
        if (field.hidden && !room.permissions.manage) continue;
        const item = found.get(field.key) || { key: field.key, name: field.label || field.key, suggestions: new Set<string>() };
        for (const option of field.options || [])
          if (option.value !== "") item.suggestions.add(field.type === "select" ? option.label : option.value);
        found.set(field.key, item);
      }
    return [...found.values()];
  }, [rooms]);
  const availableColumns =
    output === "summary"
      ? summaryColumns
      : [
          ...detailColumns,
          ...definitions.map((field) => `fields.${field.key}`),
        ];
  useEffect(() => {
    sequence.current++;
    setResult(null);
    setError("");
    setLoading(false);
    setExporting("");
    setCompleted(null);
    setTableNotice("");
    setEmailError("");
    setSelected(null);
  }, [scopeKey, accessKey, ownerId, identity]);
  useEffect(
    () => () => {
      sequence.current++;
    },
    [],
  );
  function reportQuery() {
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(through) ||
      through < from
    )
      throw new Error("Choose a valid first and last date.");
    if (!columns.length) throw new Error("Select at least one report column.");
    const params = new URLSearchParams(scopeKey);
    params.set("start_date", from);
    params.set(
      "end_date",
      DateTime.fromISO(through).plus({ days: 1 }).toISODate()!,
    );
    params.set("output", output);
    params.set("sortby", sortby);
    params.set("sumby", sumby);
    params.set("columns", columns.join(","));
    params.set("csv_charset", charset);
    params.set("csv_separator", separator);
    params.set("csv_rows", rowSeparator);
    params.set("csv_bom", String(bom));
    params.set("paper", paper);
    params.set("orientation", orientation);
    params.set("locale", navigator.language);
    for (const [key, value] of Object.entries(filters))
      if (value) params.set(key, value);
      else params.delete(key);
    params.set("fields", JSON.stringify(custom));
    return params;
  }
  async function run() {
    const current = ++sequence.current;
    const requestedScope = latestScope.current;
    const auth = getAuthToken();
    const guard = () =>
      current === sequence.current &&
      requestedScope === latestScope.current &&
      auth === getAuthToken();
    setLoading(true);
    setExporting("");
    setError("");
    setResult(null);
    setTableNotice("");
    setEmailError("");
    setSelected(null);
    try {
      const params = reportQuery();
      const data = await bookingRequest<Report>("/reports?" + params);
      if (guard()) {
        setResult(data);
        setCompleted({
          query: params.toString(),
          scope: requestedScope,
          request: current,
        });
      }
    } catch (e) {
      if (guard()) {
        setError(e.message);
        setResult(null);
      }
    } finally {
      if (
        current === sequence.current &&
        requestedScope === latestScope.current
      )
        setLoading(false);
    }
  }
  async function copyOrganiserEmails() {
    if (!completed || !result || user?.role !== "admin" || user.id !== ownerId)
      return;
    const requestedScope = latestScope.current,
      current = sequence.current,
      form = latestForm.current,
      auth = getAuthToken(),
      completedQuery = completed.query;
    const guard = () =>
      requestedScope === latestScope.current &&
      current === sequence.current &&
      form === latestForm.current &&
      auth === getAuthToken() &&
      !document.hidden;
    setExporting("emails");
    setEmailError("");
    setTableNotice("");
    try {
      // The unpaged form query deliberately excludes local table search/order/visibility.
      const fresh = await bookingRequest<Report>("/reports?" + completedQuery);
      if (!guard()) return;
      // Resolve persisted role/membership last, immediately before clipboard access.
      const me = await authAPI.getCurrentUser();
      if (!guard()) return;
      if (!me.success || !me.data)
        throw Error(
          me.message ||
            "Current organiser access could not be verified. Retry to check again.",
        );
      if (
        me.data.role !== "admin" ||
        me.data.id !== ownerId ||
        reportSessionIdentity(me.data) !== identity
      ) {
        setResult(null);
        setSelected(null);
        void refreshUser();
        throw Error(
          "Your access changed. Refresh the report before copying organiser emails.",
        );
      }
      if (fresh.presentation.output !== "detail")
        throw Error("Run a detailed report before copying organiser emails.");
      const emails = reportOrganiserEmails(fresh.rows);
      if (!guard()) return;
      setResult(fresh);
      await navigator.clipboard.writeText(emails.join(", "));
      if (guard()) {
        setTableNotice(
          `Copied ${emails.length} unique organiser email${emails.length === 1 ? "" : "s"} from all ${fresh.rows.length} authorised report records.`,
        );
      }
    } catch (error) {
      if (guard())
        setEmailError(
          error.message ||
            "Email copy failed. Check clipboard permission and retry.",
        );
    } finally {
      if (
        current === sequence.current &&
        requestedScope === latestScope.current
      )
        setExporting("");
    }
  }
  async function download(format: string) {
    const requestedScope = latestScope.current,
      current = sequence.current,
      auth = getAuthToken();
    const guard = () =>
      requestedScope === latestScope.current &&
      current === sequence.current &&
      auth === getAuthToken();
    setExporting(format);
    setError("");
    try {
      await downloadFile(reportQuery(), format, guard, auth);
    } catch (e) {
      if (guard()) setError(e.message);
    } finally {
      if (
        current === sequence.current &&
        requestedScope === latestScope.current
      )
        setExporting("");
    }
  }
  async function downloadFile(
    params: URLSearchParams,
    format: string,
    guard: () => boolean,
    auth: string | null,
  ) {
    params.set("format", format);
    params.set("locale", navigator.language);
    const response = await fetch(bookingBase + "/reports?" + params, {
      headers: { Authorization: "Bearer " + auth },
    });
    if (!response.ok)
      throw Error("Report export failed. Retry to recheck access.");
    const blob = await response.blob();
    if (!guard()) return;
    const url = URL.createObjectURL(blob),
      anchor = document.createElement("a");
    anchor.href = url;
    anchor.download =
      "boardroom-report." + (format === "ical" ? "ics" : format);
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function exportTable(
    format: string,
    state: ReportTableState,
    search: string,
    file: ReportFileSettings,
  ) {
    if (!completed || completed.scope !== latestScope.current) return;
    const requestedScope = latestScope.current,
      current = sequence.current,
      auth = getAuthToken();
    const guard = () =>
      requestedScope === latestScope.current &&
      current === sequence.current &&
      auth === getAuthToken();
    const popup = format === "print" ? window.open("", "_blank") : null;
    setExporting("table-" + format);
    setError("");
    setTableNotice("");
    try {
      if (format === "print" && !popup)
        throw Error("Allow a report window to print, then retry.");
      const params = new URLSearchParams(completed.query);
      const fresh = await bookingRequest<Report>("/reports?" + params);
      if (!guard()) {
        popup?.close();
        return;
      }
      setResult(fresh);
      const visible = state.columns.filter(
        (column) =>
          state.visible.includes(column) &&
          fresh.presentation.columns.includes(column),
      );
      if (!visible.length)
        throw Error(
          "No permitted report columns remain. Run the report again.",
        );
      const matching = reportTableRows(
        fresh.report_rows,
        fresh.presentation.columns,
        search,
        state.order,
        navigator.language,
      );
      if (format === "copy") {
        await navigator.clipboard.writeText(reportClipboard(matching, visible));
        if (guard())
          setTableNotice(`Copied ${matching.length} matching report records.`);
      } else if (format === "print") {
        if (!guard()) {
          popup?.close();
          return;
        }
        popup.document.open();
        popup.document.write(reportPrintDocument(matching, visible));
        popup.document.close();
        popup.focus();
        popup.print();
      } else {
        const table = reportTableQuery(params, { ...state, visible }, search);
        table.set("csv_charset", "utf-8");
        table.set("csv_bom", "false");
        table.set("csv_separator", ",");
        table.set("csv_rows", /^Win/i.test(navigator.platform) ? "crlf" : "lf");
        table.set("paper", file.paper);
        table.set("orientation", file.orientation);
        await downloadFile(table, format, guard, auth);
      }
    } catch (e) {
      popup?.close();
      if (guard()) setError(e.message);
    } finally {
      if (
        current === sequence.current &&
        requestedScope === latestScope.current
      )
        setExporting("");
    }
  }
  const field = (key: string, title: string) => (
    <label className="text-sm" key={key}>
      {title}
      <input
        className={input}
        value={filters[key] || ""}
        onChange={(event) =>
          setFilters({ ...filters, [key]: event.target.value })
        }
      />
    </label>
  );
  return (
    <section
      aria-label="Booking reports"
      className="mb-6 space-y-4 rounded-lg border bg-card p-4 sm:p-6"
    >
      <div>
        <h2 className="text-lg font-semibold">Booking reports</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose an inclusive date range. Each area uses its own timezone.
          Summaries clip reserved time to these dates; detailed records retain
          their original times.
        </p>
      </div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void run();
        }}
        className="space-y-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">
            First date
            <input
              type="date"
              required
              className={`${input} [color-scheme:light] dark:[color-scheme:dark]`}
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="text-sm">
            Last date
            <input
              type="date"
              required
              className={`${input} [color-scheme:light] dark:[color-scheme:dark]`}
              value={through}
              min={from}
              onChange={(event) => setThrough(event.target.value)}
            />
          </label>
          <label className="text-sm">
            Output
            <select
              aria-label="Output"
              className={input}
              value={output}
              onChange={(event) => {
                setOutput(event.target.value);
                setColumns(
                  event.target.value === "summary"
                    ? summaryColumns
                    : detailColumns,
                );
                setResult(null);
              }}
            >
              <option value="detail">Detailed report</option>
              <option value="summary">Grouped summary</option>
            </select>
          </label>
          {output === "summary" ? (
            <label className="text-sm">
              Group by
              <select
                aria-label="Group by"
                className={input}
                value={sumby}
                onChange={(event) => setSumby(event.target.value)}
              >
                <option value="title">Booking title</option>
                <option value="creator">Organiser</option>
                <option value="type">Booking type</option>
              </select>
            </label>
          ) : (
            <label className="text-sm">
              Sort by
              <select
                aria-label="Sort by"
                className={input}
                value={sortby}
                onChange={(event) => setSortby(event.target.value)}
              >
                <option value="room">Area, room and start</option>
                <option value="start">Start, area and room</option>
              </select>
            </label>
          )}
        </div>
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium">Filters</summary>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {field("area_name", "Area name contains")}
            {field("room_name", "Room name contains")}
            {field("title", "Title contains")}
            {field("notes", "Notes contain")}
            {field("creator", "Organiser contains")}
            {field("type", "Booking type (exact)")}
            <label className="text-sm">
              Status
              <select
                className={input}
                value={filters.status ?? scope.get("status") ?? ""}
                onChange={(event) =>
                  setFilters({ ...filters, status: event.target.value })
                }
              >
                <option value="">All history</option>
                {["approved", "pending", "cancelled", "rejected"].map(
                  (value) => (
                    <option key={value}>{value}</option>
                  ),
                )}
              </select>
            </label>
            {[
              { key: "private", name: "Privacy", yes: "Private", no: "Public" },
              {
                key: "confirmed",
                name: "Confirmation",
                yes: "Confirmed",
                no: "Tentative",
              },
              {
                key: "approved",
                name: "Approval",
                yes: "Approved",
                no: "Not approved",
              },
            ].map((filter) => (
              <label key={filter.key} className="text-sm">
                {filter.name}
                <select
                  aria-label={filter.name}
                  className={input}
                  value={filters[filter.key] || ""}
                  onChange={(event) =>
                    setFilters({ ...filters, [filter.key]: event.target.value })
                  }
                >
                  <option value="">Both</option>
                  <option value="true">{filter.yes}</option>
                  <option value="false">{filter.no}</option>
                </select>
              </label>
            ))}
            {definitions.map((definition) => (
              <label className="text-sm" key={definition.key}>
                {definition.name} contains
                <input
                  className={input}
                  value={Object.prototype.hasOwnProperty.call(custom, definition.key) ? custom[definition.key] : ""}
                  list={"report-custom-" + definition.key}
                  onChange={(event) =>
                    setCustom({
                      ...custom,
                      [definition.key]: event.target.value,
                    })
                  }
                />
                <datalist id={"report-custom-" + definition.key}>{[...definition.suggestions].map((value) => <option key={value} value={value} />)}</datalist>
              </label>
            ))}
          </div>
          <p className="mt-3 text-sm text-muted-foreground">
            Only details you are allowed to see can match content, organiser,
            privacy, confirmation or custom-field filters.
          </p>
        </details>
        <details className="rounded-md border p-3">
          <summary className="cursor-pointer font-medium">
            Columns and file settings
          </summary>
          <fieldset className="mt-3">
            <legend className="text-sm font-medium">
              Columns (in selected order)
            </legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-3">
              {availableColumns.map((key) => (
                <label className="flex items-center gap-2 text-sm" key={key}>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                    checked={columns.includes(key)}
                    onChange={(event) =>
                      setColumns(
                        event.target.checked
                          ? [...columns, key]
                          : columns.filter((column) => column !== key),
                      )
                    }
                  />
                  {label(key)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-sm">
              CSV encoding
              <select
                aria-label="CSV encoding"
                className={input}
                value={charset}
                onChange={(event) => setCharset(event.target.value)}
              >
                <option value="utf-8">UTF-8</option>
                <option value="utf-16le">UTF-16 little endian</option>
                <option value="utf-16be">UTF-16 big endian</option>
              </select>
            </label>
            <label className="text-sm">
              CSV separator
              <select
                aria-label="CSV separator"
                className={input}
                value={separator}
                onChange={(event) => setSeparator(event.target.value)}
              >
                <option value=",">Comma</option>
                <option value=";">Semicolon</option>
                <option value={"\t"}>Tab</option>
                <option value="|">Pipe</option>
              </select>
            </label>
            <label className="text-sm">
              CSV line endings
              <select
                aria-label="CSV line endings"
                className={input}
                value={rowSeparator}
                onChange={(event) => setRowSeparator(event.target.value)}
              >
                <option value="crlf">CRLF</option>
                <option value="lf">LF</option>
                <option value="cr">CR</option>
              </select>
            </label>
            <label className="flex items-center gap-2 self-end py-2 text-sm">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={bom}
                onChange={(event) => setBom(event.target.checked)}
              />
              CSV byte order mark
            </label>
            <label className="text-sm">
              Paper size
              <select
                aria-label="Paper size"
                className={input}
                value={paper}
                onChange={(event) => setPaper(event.target.value)}
              >
                {["A3", "A4", "LETTER", "LEGAL"].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              Orientation
              <select
                aria-label="Orientation"
                className={input}
                value={orientation}
                onChange={(event) => setOrientation(event.target.value)}
              >
                <option value="portrait">Portrait</option>
                <option value="landscape">Landscape</option>
              </select>
            </label>
          </div>
        </details>
        <div className="flex flex-wrap gap-2">
          <Button ref={runButton} type="submit" disabled={loading}>
            <RefreshCw
              size={15}
              className={`mr-2 ${loading ? "animate-spin" : ""}`}
            />
            {loading ? "Running report…" : "Run report"}
          </Button>
          {[
            "csv",
            "xlsx",
            "pdf",
            "html",
            ...(output === "detail" ? ["ical"] : []),
          ].map((format) => (
            <Button
              key={format}
              type="button"
              variant="outline"
              disabled={!!exporting}
              onClick={() => void download(format)}
            >
              <Download size={15} className="mr-2" />
              {exporting === format ? "Exporting…" : format.toUpperCase()}
            </Button>
          ))}
        </div>
      </form>
      {error && (
        <p
          role="alert"
          className="rounded-md border border-destructive p-3 text-sm text-destructive"
        >
          {error}{" "}
          <button
            type="button"
            className="underline focus-visible:outline focus-visible:outline-2"
            onClick={() => void run()}
          >
            Retry report
          </button>
        </p>
      )}
      {loading && (
        <p role="status" className="text-sm">
          Loading authorised report records…
        </p>
      )}
      {tableNotice && (
        <p role="status" className="text-sm">
          {tableNotice}
        </p>
      )}
      {result && completed?.scope === latestScope.current && (
        <div aria-live="polite">
          <p className="mb-2 text-sm text-muted-foreground">
            Results show the last completed report. Run the report again after
            changing its settings.
          </p>
          <p className="mb-3 text-sm text-muted-foreground">
            {result.rows.length} report records. Active report totals:{" "}
            {metric(result.grouped_summary.totals)}. Cancelled and rejected
            records remain in detailed history and are excluded from active
            summaries.
          </p>
          {result.presentation.output === "detail" ? (
            <>
              {user?.role === "admin" && user.id === ownerId && (
                <div className="mb-3 space-y-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!!exporting}
                    onClick={() => void copyOrganiserEmails()}
                  >
                    {exporting === "emails"
                      ? "Checking organiser access…"
                      : "Copy organiser emails (all report results)"}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    Uses all authorised records from the last completed report,
                    across pages and hidden columns. Local table search does not
                    narrow recipients; use the report form filters and Run
                    report to change them.
                  </p>
                  {emailError && (
                    <div role="alert" className="text-sm">
                      <p>{emailError}</p>
                      <Button
                        type="button"
                        variant="outline"
                        className="mt-2"
                        disabled={!!exporting}
                        onClick={() => void copyOrganiserEmails()}
                      >
                        Retry email copy
                      </Button>
                    </div>
                  )}
                </div>
              )}
              <BookingReportTable
                key={completed.request}
                rows={result.report_rows}
                columns={result.presentation.columns}
                sortby={result.presentation.sortby || sortby}
                ownerId={ownerId}
                exporting={!!exporting}
                onExport={exportTable}
                onOpenDetails={(row, trigger) => {
                  detailTrigger.current = trigger;
                  setSelected({
                    target: {
                      id: row.id,
                      room_id: row.room_id,
                      revision: row.revision,
                    },
                    authority: latestScope.current,
                    request: completed.request,
                  });
                }}
              />
            </>
          ) : (
            <div className="overflow-auto rounded-md border">
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">
                  Grouped booking summary by room
                </caption>
                <>
                  <thead>
                    <tr>
                      <th scope="col" className="border-b bg-muted p-3">
                        Group
                      </th>
                      {result.grouped_summary.rooms.map((room) => (
                        <th
                          scope="col"
                          key={room.id}
                          className="border-b bg-muted p-3"
                        >
                          {room.area_name} / {room.name}
                        </th>
                      ))}
                      <th scope="col" className="border-b bg-muted p-3">
                        Total
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.grouped_summary.groups.map((group) => (
                      <tr key={group.key}>
                        <th scope="row" className="border-b p-3 font-medium">
                          {group.label}
                        </th>
                        {result.grouped_summary.rooms.map((room) => (
                          <td key={room.id} className="border-b p-3">
                            {metric(group.cells[room.id])}
                          </td>
                        ))}
                        <td className="border-b p-3">{metric(group)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th scope="row" className="p-3">
                        Total
                      </th>
                      {result.grouped_summary.rooms.map((room) => (
                        <td key={room.id} className="p-3">
                          {metric(result.summary[room.id])}
                        </td>
                      ))}
                      <td className="p-3">
                        {metric(result.grouped_summary.totals)}
                      </td>
                    </tr>
                  </tfoot>
                </>
              </table>
            </div>
          )}
          {!result.rows.length && (
            <p className="mt-3 text-sm">
              No bookings match the current scope and filters.
            </p>
          )}
        </div>
      )}
      {selected &&
        selected.authority === latestScope.current &&
        selected.request === completed?.request && (
          <BookingReportDetails
            target={selected.target}
            room={rooms.find((room) => room.id === selected.target.room_id)}
            authority={selected.authority}
            identity={identity}
            onClose={() => setSelected(null)}
            onAccessChanged={() => {
              setSelected(null);
              setResult(null);
              void refreshUser();
            }}
            onRoomChanged={() => setResult(null)}
            onReturnFocus={() =>
              (detailTrigger.current?.isConnected
                ? detailTrigger.current
                : runButton.current
              )?.focus()
            }
          />
        )}
    </section>
  );
}
