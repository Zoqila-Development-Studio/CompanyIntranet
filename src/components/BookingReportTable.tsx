import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "./ui/button";
import {
  defaultReportTable,
  moveReportColumn,
  readReportLayout,
  reportCell,
  reportLayoutKey,
  reportPageSizes,
  reportTableRows,
  serializeReportLayout,
  toggleReportOrder,
  type ReportRow,
  type ReportOrder,
  type ReportTableState,
} from "@/lib/booking-report-table";
export type ReportFileSettings = { paper: string; orientation: string };
const label = (key: string) => key.replace(/^fields\./, "").replace(/_/g, " ");
const control =
  "rounded-md border border-input bg-background p-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export default function BookingReportTable({
  rows,
  columns,
  sortby,
  ownerId = "",
  exporting,
  onExport,
  onOpenDetails,
  onOpenCalendar,
  defaultOrder,
  columnLabels,
  preferenceNamespace = "",
  persistSearch = false,
  tableKind = "report",
}: {
  rows: ReportRow[];
  columns: string[];
  sortby: string;
  ownerId?: string;
  exporting: boolean;
  onOpenDetails?: (row: ReportRow, trigger: HTMLButtonElement) => void;
  onOpenCalendar?: (row: ReportRow, trigger: HTMLButtonElement) => void;
  defaultOrder?: ReportOrder[];
  columnLabels?: Record<string, string>;
  preferenceNamespace?: string;
  persistSearch?: boolean;
  tableKind?: "report" | "search";
  onExport: (
    format: string,
    state: ReportTableState,
    search: string,
    file: ReportFileSettings,
  ) => Promise<void>;
}) {
  const preferenceKey =
    reportLayoutKey(ownerId) +
    (preferenceNamespace ? ":" + encodeURIComponent(preferenceNamespace) : "");
  const filterKey = preferenceKey + ":filter";
  const columnLabel = (key: string) => columnLabels?.[key] || label(key);
  const defaults = () => ({
    ...defaultReportTable(columns, sortby),
    ...(defaultOrder
      ? { order: defaultOrder.map((item) => ({ ...item })) }
      : {}),
  });
  const [initial] = useState(() => {
    try {
      const raw = ownerId ? localStorage.getItem(preferenceKey) : null;
      const saved = readReportLayout(raw, columns, sortby);
      const optedOut =
        persistSearch && raw && JSON.parse(raw)?.enabled === false;
      const remember = !!saved || (persistSearch && !!ownerId && !optedOut);
      const storedSearch =
        persistSearch && remember
          ? JSON.parse(localStorage.getItem(filterKey) || '""')
          : "";
      return {
        state: saved || defaults(),
        remember,
        search:
          typeof storedSearch === "string" && storedSearch.length <= 2000
            ? storedSearch
            : "",
        error: "",
      };
    } catch {
      return {
        state: defaults(),
        remember: false,
        search: "",
        error: "Table preferences are unavailable on this device.",
      };
    }
  });
  const [state, setState] = useState(initial.state),
    [remember, setRemember] = useState(initial.remember),
    [preferenceError, setPreferenceError] = useState(initial.error);
  const [search, setSearch] = useState(initial.search),
    [page, setPage] = useState(0);
  const [excel, setExcel] = useState<ReportFileSettings>({
      paper: "A4",
      orientation: "portrait",
    }),
    [pdf, setPdf] = useState<ReportFileSettings>({
      paper: "A4",
      orientation: "portrait",
    });
  const drag = useRef("");
  useEffect(() => {
    if (!ownerId) return;
    try {
      if (remember) {
        localStorage.setItem(
          preferenceKey,
          serializeReportLayout(state, sortby),
        );
        if (persistSearch)
          localStorage.setItem(filterKey, JSON.stringify(search));
      } else {
        if (persistSearch)
          localStorage.setItem(
            preferenceKey,
            JSON.stringify({ version: 1, enabled: false }),
          );
        else localStorage.removeItem(preferenceKey);
        if (persistSearch) localStorage.removeItem(filterKey);
      }
      setPreferenceError("");
    } catch {
      setPreferenceError(
        "Table preferences could not be saved on this device.",
      );
    }
  }, [
    state,
    remember,
    ownerId,
    sortby,
    search,
    preferenceKey,
    filterKey,
    persistSearch,
  ]);
  const matching = useMemo(
    () =>
      reportTableRows(rows, columns, search, state.order, navigator.language),
    [rows, columns, search, state.order],
  );
  const last = Math.max(
      0,
      Math.ceil(
        matching.length /
          (state.pageSize < 0 ? Math.max(1, matching.length) : state.pageSize),
      ) - 1,
    ),
    current = Math.min(page, last);
  const start = state.pageSize < 0 ? 0 : current * state.pageSize,
    pageRows =
      state.pageSize < 0
        ? matching
        : matching.slice(start, start + state.pageSize);
  const visible = state.columns.filter((column) =>
    state.visible.includes(column),
  );
  useEffect(() => setPage(0), [search, state.pageSize]);
  useEffect(() => setPage((value) => Math.min(value, last)), [last]);
  const reset = () => {
    setState(defaults());
    setSearch("");
    setPage(0);
  };
  const move = (source: string, target: string) =>
    setState((value) => ({
      ...value,
      columns: moveReportColumn(value.columns, source, target),
    }));
  const fileSettings = (
    kind: string,
    value: ReportFileSettings,
    update: (next: ReportFileSettings) => void,
  ) => (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-1 text-sm font-medium">{kind} table export</legend>
      <label className="text-sm">
        Paper
        <select
          aria-label={`${kind} table paper`}
          className={control}
          value={value.paper}
          onChange={(event) => update({ ...value, paper: event.target.value })}
        >
          {["A3", "A4", "LETTER", "LEGAL"].map((paper) => (
            <option key={paper}>{paper}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Orientation
        <select
          aria-label={`${kind} table orientation`}
          className={control}
          value={value.orientation}
          onChange={(event) =>
            update({ ...value, orientation: event.target.value })
          }
        >
          <option value="portrait">Portrait</option>
          <option value="landscape">Landscape</option>
        </select>
      </label>
    </fieldset>
  );
  return (
    <section
      aria-label={
        tableKind === "search"
          ? "Booking search results"
          : "Detailed report table"
      }
      className="space-y-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="flex items-center gap-2 text-sm">
          Rows per page
          <select
            aria-label={
              tableKind === "search"
                ? "Search rows per page"
                : "Report rows per page"
            }
            className={control}
            value={state.pageSize}
            onChange={(event) =>
              setState({ ...state, pageSize: Number(event.target.value) })
            }
          >
            {reportPageSizes.map((size) => (
              <option key={size} value={size}>
                {size < 0 ? "All" : size}
              </option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm sm:max-w-sm">
          {tableKind === "search"
            ? "Filter search results"
            : "Search report results"}
          <input
            type="search"
            maxLength={2000}
            className={`${control} min-w-0 w-full`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        Search all {tableKind === "search" ? "search" : "report"} columns,
        including hidden columns. Use quoted phrases or !words to exclude text.
        Shift-click a heading to sort by more than one column.
      </p>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer font-medium">
          Table columns and layout
        </summary>
        <p className="my-2 text-xs text-muted-foreground">
          Drag headings, or use the move buttons. The first report field stays
          visible.
        </p>
        <ul className="space-y-2">
          {state.columns.map((column, index) => (
            <li key={column} className="flex flex-wrap items-center gap-2">
              <label className="mr-auto flex min-w-0 flex-1 items-center gap-2 text-sm capitalize">
                <input
                  type="checkbox"
                  className="shrink-0"
                  disabled={column === columns[0]}
                  checked={state.visible.includes(column)}
                  onChange={(event) =>
                    setState((value) => ({
                      ...value,
                      visible: event.target.checked
                        ? [...value.visible, column]
                        : value.visible.filter((key) => key !== column),
                    }))
                  }
                />
                <span className="min-w-0 break-all">{columnLabel(column)}</span>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={index === 0}
                aria-label={`Move ${columnLabel(column)} left`}
                onClick={() => move(column, state.columns[index - 1])}
              >
                ←
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={index === state.columns.length - 1}
                aria-label={`Move ${columnLabel(column)} right`}
                onClick={() => move(column, state.columns[index + 1])}
              >
                →
              </Button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={reset}>
            Reset table layout
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              disabled={!ownerId}
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
            />
            {persistSearch
              ? "Remember table layout and secondary filter on this device"
              : "Remember table layout on this device"}
          </label>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {persistSearch
            ? "Column, sorting, page-size and secondary filter preferences are remembered for your account's Search view on this device. Primary queries and booking data are never stored."
            : "Off by default. Only column, sorting and page-size preferences are remembered for your account. Search text and booking data are never stored."}
        </p>
        {preferenceError && (
          <p role="status" className="mt-2 text-sm">
            {preferenceError}
          </p>
        )}
      </details>
      <details className="rounded-md border p-3">
        <summary className="cursor-pointer font-medium">
          Table export settings
        </summary>
        <div className="mt-3 flex flex-wrap gap-6">
          {fileSettings("Excel", excel, setExcel)}
          {fileSettings("PDF", pdf, setPdf)}
        </div>
      </details>
      <div
        className="flex flex-wrap gap-2"
        aria-label="Export matching table results"
      >
        {["copy", "csv", "xlsx", "pdf", "print"].map((format) => (
          <Button
            type="button"
            key={format}
            variant="outline"
            disabled={exporting}
            aria-label={`Export table ${format}`}
            onClick={() =>
              void onExport(
                format,
                state,
                search,
                format === "xlsx" ? excel : pdf,
              )
            }
          >
            {format === "copy"
              ? "Copy"
              : format === "xlsx"
                ? "Excel"
                : format === "print"
                  ? "Print"
                  : format.toUpperCase()}
          </Button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Table exports recheck access and include all matching pages in the
        current order and visible columns.{" "}
        {tableKind === "search"
          ? "The .ics download uses all primary Search matches independently."
          : "Form exports above use the report form independently."}
      </p>
      <div
        className="max-w-full overflow-auto rounded-md border"
        tabIndex={0}
        aria-label={
          tableKind === "search"
            ? "Scrollable booking search results"
            : "Scrollable detailed report table"
        }
      >
        <table className="w-full border-collapse text-left text-sm">
          <caption className="sr-only">
            {tableKind === "search"
              ? "Matching bookings"
              : "Detailed booking report"}
          </caption>
          <thead>
            <tr>
              {visible.map((column) => {
                const index = state.order.findIndex(
                    (value) => value.column === column,
                  ),
                  order = state.order[index];
                return (
                  <th
                    key={column}
                    scope="col"
                    aria-sort={
                      index === 0
                        ? order.direction === "asc"
                          ? "ascending"
                          : "descending"
                        : index > 0
                          ? "other"
                          : "none"
                    }
                    className="border-b bg-muted p-3 capitalize first:sticky first:left-0 first:z-10"
                    draggable
                    onDragStart={(event) => {
                      drag.current = column;
                      event.dataTransfer.setData("text/plain", column);
                    }}
                    onDragEnd={() => {
                      drag.current = "";
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      move(drag.current, column);
                      drag.current = "";
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`Sort by ${columnLabel(column)}`}
                      className="rounded text-left capitalize focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                      onClick={(event) => {
                        setState((value) => ({
                          ...value,
                          order: toggleReportOrder(
                            value.order,
                            column,
                            event.shiftKey,
                          ),
                        }));
                        setPage(0);
                      }}
                    >
                      {columnLabel(column)}
                      {order
                        ? ` ${order.direction === "asc" ? "↑" : "↓"}${state.order.length > 1 ? index + 1 : ""}`
                        : ""}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {pageRows.map((row, index) => (
              <tr key={row.id || index}>
                {visible.map((column) => (
                  <td
                    key={column}
                    className="max-w-80 whitespace-pre-wrap break-words border-b p-3 first:sticky first:left-0 first:bg-card"
                  >
                    {onOpenDetails &&
                    (column === "title" ||
                      (!columns.includes("title") && column === columns[0])) ? (
                      <button
                        type="button"
                        className="rounded text-left text-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                        aria-label={`Open booking details: ${String(reportCell(row, column)) || "Booking"}`}
                        onClick={(event) =>
                          onOpenDetails(row, event.currentTarget)
                        }
                      >
                        {String(reportCell(row, column)) || "View booking"}
                      </button>
                    ) : onOpenCalendar && column === "local_start" ? (
                      <button
                        type="button"
                        className="rounded text-left text-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                        aria-label={`Open booking calendar: ${String(reportCell(row, column))}`}
                        onClick={(event) =>
                          onOpenCalendar(row, event.currentTarget)
                        }
                      >
                        {String(reportCell(row, column))}
                      </button>
                    ) : (
                      String(reportCell(row, column))
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-sm">
          Showing {matching.length ? start + 1 : 0}–{start + pageRows.length} of{" "}
          {matching.length} matching records
          {matching.length !== rows.length
            ? ` (filtered from ${rows.length} ${tableKind === "search" ? "search" : "report"} records)`
            : ""}
          .
        </p>
        <nav
          aria-label={tableKind === "search" ? "Search pages" : "Report pages"}
          className="flex flex-wrap gap-1"
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={"First " + tableKind + " page"}
            disabled={current === 0}
            onClick={() => setPage(0)}
          >
            First
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={"Previous " + tableKind + " page"}
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
          >
            Previous
          </Button>
          {Array.from(
            { length: Math.min(7, last + 1) },
            (_, index) => Math.max(0, Math.min(current - 3, last - 6)) + index,
          ).map((index) => (
            <Button
              type="button"
              key={index}
              variant={index === current ? "default" : "outline"}
              size="sm"
              aria-label={`${tableKind === "search" ? "Search" : "Report"} page ${index + 1}`}
              aria-current={index === current ? "page" : undefined}
              onClick={() => setPage(index)}
            >
              {index + 1}
            </Button>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={"Next " + tableKind + " page"}
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            Next
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={"Last " + tableKind + " page"}
            disabled={current === last}
            onClick={() => setPage(last)}
          >
            Last
          </Button>
        </nav>
      </div>
      {!matching.length && (
        <p className="text-sm">
          {tableKind === "search"
            ? "No bookings match this secondary filter."
            : "No report records match this table search."}
        </p>
      )}
    </section>
  );
}
