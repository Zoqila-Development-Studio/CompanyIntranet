export type ReportRow = Record<string, any>;
export type ReportOrder = { column: string; direction: "asc" | "desc" };
export type ReportTableState = {
  columns: string[];
  visible: string[];
  order: ReportOrder[];
  pageSize: number;
};
export const reportPageSizes = [10, 25, 50, 100, -1];
export const reportCell = (row: ReportRow, column: string): unknown =>
  column.startsWith("fields.")
    ? row.fields &&
      Object.prototype.hasOwnProperty.call(row.fields, column.slice(7))
      ? ((row.field_report_labels || row.fields)[column.slice(7)] ?? "")
      : ""
    : (row[column] ?? "");
const normalize = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
/** Literal source-style smart terms: any order, phrases and !exclusions. */
export function reportSearchTerms(search: string) {
  return (
    normalize(search).match(/!?["\u201c][^"\u201d]+["\u201d]|[^ ]+/g) || []
  )
    .map((term) => {
      const negative = term.startsWith("!");
      if (negative) term = term.slice(1);
      term = term
        .replace(/^"(.*)"$/, "$1")
        .replace(/^\u201c(.*)\u201d$/, "$1")
        .replace(/"/g, "");
      return { term, negative };
    })
    .filter((value) => (value.negative ? value.term.length > 1 : !!value.term));
}
export function reportTableRows(
  rows: ReportRow[],
  originalColumns: string[],
  search: string,
  order: ReportOrder[],
  locale = "en-ZA",
) {
  const terms = reportSearchTerms(search);
  const collator = new Intl.Collator(locale);
  const numeric = new Set([
    "duration_minutes",
    "period_count",
    "private",
    "confirmed",
  ]);
  for (const column of originalColumns) {
    if (
      [
        "title",
        "area_name",
        "room_name",
        "notes",
        "owner_name",
        "owner_email",
      ].includes(column)
    )
      continue;
    const values = rows
      .map((row) => reportCell(row, column))
      .filter((value) => value !== "");
    if (
      values.length &&
      values.every(
        (value) =>
          typeof value === "number" ||
          typeof value === "boolean" ||
          /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(String(value)),
      )
    )
      numeric.add(column);
  }
  const value = (row: ReportRow, column: string) => {
    if (["start", "local_start"].includes(column))
      return Date.parse(row.start) || 0;
    if (["end", "local_end"].includes(column)) return Date.parse(row.end) || 0;
    return reportCell(row, column);
  };
  return rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => {
      const text = originalColumns
        .map((column) =>
          normalize(reportCell(row, column)).replace(/[\r\n\u2028]/g, ""),
        )
        .join("  ");
      return terms.every(({ term, negative }) =>
        negative ? !text.includes(term) : text.includes(term),
      );
    })
    .sort((a, b) => {
      for (const item of order) {
        const av = value(a.row, item.column),
          bv = value(b.row, item.column);
        const number =
          numeric.has(item.column) ||
          ["start", "end", "local_start", "local_end"].includes(item.column);
        const difference = number
          ? (av === "" ? -Infinity : Number(av)) -
            (bv === "" ? -Infinity : Number(bv))
          : collator.compare(String(av), String(bv));
        if (difference)
          return item.direction === "desc" ? -difference : difference;
      }
      return a.index - b.index;
    })
    .map((value) => value.row);
}
export function defaultReportOrder(
  sortby: string,
  columns: string[],
): ReportOrder[] {
  return (
    sortby === "start"
      ? ["local_start", "area_name", "room_name"]
      : ["area_name", "room_name", "local_start"]
  )
    .filter((column) => columns.includes(column))
    .map((column) => ({ column, direction: "asc" }));
}
export function defaultReportTable(
  columns: string[],
  sortby: string,
): ReportTableState {
  return {
    columns: [...columns],
    visible: [...columns],
    order: defaultReportOrder(sortby, columns),
    pageSize: 25,
  };
}
export function toggleReportOrder(
  order: ReportOrder[],
  column: string,
  multiple: boolean,
): ReportOrder[] {
  const previous = order.find((value) => value.column === column);
  const direction = !previous
    ? "asc"
    : previous.direction === "asc"
      ? "desc"
      : null;
  const remaining = multiple
    ? order.filter((value) => value.column !== column)
    : [];
  if (direction) {
    const index = multiple
      ? order.findIndex((value) => value.column === column)
      : -1;
    remaining.splice(index < 0 ? remaining.length : index, 0, {
      column,
      direction,
    });
  }
  return remaining;
}
export function moveReportColumn(
  columns: string[],
  source: string,
  target: string,
) {
  if (
    source === target ||
    !columns.includes(source) ||
    !columns.includes(target)
  )
    return columns;
  const next = columns.filter((column) => column !== source);
  next.splice(columns.indexOf(target), 0, source);
  return next;
}
export const reportLayoutKey = (ownerId: string) =>
  "companyintranet:booking-report-table:v1:" + encodeURIComponent(ownerId);
/** Preferences only: never serialize rows, search text, credentials or page offsets. */
export function readReportLayout(
  raw: string | null,
  columns: string[],
  sortby: string,
): ReportTableState | null {
  if (!raw || raw.length > 16000) return null;
  try {
    const data = JSON.parse(raw);
    if (
      data?.version !== 1 ||
      data?.enabled !== true ||
      !reportPageSizes.includes(data.pageSize)
    )
      return null;
    if (
      !Array.isArray(data.columns) ||
      !Array.isArray(data.visible) ||
      !Array.isArray(data.order) ||
      [data.columns, data.visible, data.order].some(
        (value) => value.length > 64,
      )
    )
      return null;
    const clean = (values: unknown[]) => [
      ...new Set(
        values.filter(
          (value): value is string =>
            typeof value === "string" && columns.includes(value),
        ),
      ),
    ];
    const ordered = [
      ...clean(data.columns),
      ...columns.filter((column) => !data.columns.includes(column)),
    ];
    const visible = clean(data.visible);
    if (columns[0] && !visible.includes(columns[0]))
      visible.unshift(columns[0]);
    const seen = new Set();
    const order: ReportOrder[] =
      data.sortby === sortby
        ? data.order
            .filter((value) => {
              if (
                !value ||
                !columns.includes(value.column) ||
                !["asc", "desc"].includes(value.direction) ||
                seen.has(value.column)
              )
                return false;
              seen.add(value.column);
              return true;
            })
            .map(({ column, direction }) => ({ column, direction }))
        : defaultReportOrder(sortby, columns);
    return { columns: ordered, visible, pageSize: data.pageSize, order };
  } catch {
    return null;
  }
}
export function serializeReportLayout(state: ReportTableState, sortby: string) {
  return JSON.stringify({
    version: 1,
    enabled: true,
    sortby,
    columns: state.columns,
    visible: state.visible,
    order: state.order.map(({ column, direction }) => ({ column, direction })),
    pageSize: state.pageSize,
  });
}
export function reportTableQuery(
  base: URLSearchParams,
  state: ReportTableState,
  search: string,
) {
  const params = new URLSearchParams(base);
  params.set("table_search", search);
  params.set("table_order", JSON.stringify(state.order));
  params.set(
    "table_columns",
    state.columns.filter((column) => state.visible.includes(column)).join(","),
  );
  return params;
}
export function reportClipboard(
  rows: ReportRow[],
  columns: string[],
  labels?: Record<string, string>,
) {
  const cell = (value: unknown) => {
    let text = String(value ?? "");
    if (/^[\s]*[=+@-]|^[\t\r\n]/u.test(text)) text = "'" + text;
    return /["\t\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  };
  return [
    columns.map((column) => cell(labels?.[column] ?? column)).join("\t"),
    ...rows.map((row) =>
      columns.map((column) => cell(reportCell(row, column))).join("\t"),
    ),
  ].join("\n");
}
export function reportPrintDocument(
  rows: ReportRow[],
  columns: string[],
  { title, labels }: { title?: string; labels?: Record<string, string> } = {},
) {
  const esc = (value: unknown) =>
    String(value ?? "").replace(
      /[&<>"']/g,
      (char) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[char],
    );
  return (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    esc(title ?? "Boardroom report") +
    "</title><style>body{font:14px system-ui,sans-serif;margin:24px;color:#17202a}table{border-collapse:collapse;width:100%}th,td{border:1px solid #aab2bd;padding:8px;text-align:left;vertical-align:top;overflow-wrap:anywhere;white-space:pre-wrap}thead{display:table-header-group}tr{break-inside:avoid}@page{margin:15mm}@media print{button{display:none}}@media screen{.scroll{overflow:auto}}</style></head><body><h1>" +
    esc(title ?? "Boardroom booking report") +
    '</h1><p>All matching records; current access and visible columns.</p><button onclick="window.print()">' +
    (title ? "Print" : "Print report") +
    '</button><div class="scroll"><table><thead><tr>' +
    columns
      .map(
        (column) =>
          '<th scope="col">' +
          esc(
            labels?.[column] ??
              column.replace(/^fields\./, "").replace(/_/g, " "),
          ) +
          "</th>",
      )
      .join("") +
    "</tr></thead><tbody>" +
    rows
      .map(
        (row) =>
          "<tr>" +
          columns
            .map((column) => "<td>" + esc(reportCell(row, column)) + "</td>")
            .join("") +
          "</tr>",
      )
      .join("") +
    "</tbody></table></div></body></html>"
  );
}
